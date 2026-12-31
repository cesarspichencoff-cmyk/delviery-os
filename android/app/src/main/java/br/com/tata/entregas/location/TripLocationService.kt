package br.com.tata.entregas.location

import android.Manifest
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.BatteryManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import br.com.tata.entregas.BuildConfig
import br.com.tata.entregas.bridge.Bridge
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.data.GpsPointEntity
import br.com.tata.entregas.notify.EntregasNotices
import br.com.tata.entregas.notify.TripNotification
import br.com.tata.entregas.sync.ApiResult
import br.com.tata.entregas.sync.DeviceSession
import br.com.tata.entregas.sync.EntregasApi
import br.com.tata.entregas.sync.SyncScheduler
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationAvailability
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Serviço de localização da viagem.
 *
 * É AQUI que mora a trava estrutural de privacidade no Android: o serviço só
 * sobe com `trip_id`, e antes de qualquer `requestLocationUpdates` ele passa
 * pelo `CaptureGate`. Sem viagem, sem termo, sem permissão ou com a flag
 * desligada, ele **não inicia** — e se já estava rodando, se desliga sozinho.
 *
 * Fora de uma viagem ativa este serviço não existe. Não há caminho no código
 * que ligue o Fused Location Provider sem `trip_id`.
 */
class TripLocationService : Service() {

    companion object {
        const val ACTION_START = "br.com.tata.entregas.START_TRIP_CAPTURE"
        const val ACTION_STOP = "br.com.tata.entregas.STOP_TRIP_CAPTURE"
        /** O botão da notificação: desliga o GPS desta viagem, aqui e agora. */
        const val ACTION_END_LOCAL = "br.com.tata.entregas.END_TRIP_CAPTURE_LOCAL"
        const val EXTRA_TRIP_ID = "trip_id"
        /** `falha_`: a página entende como obstáculo do aparelho e liga de novo quando dá. */
        const val STOP_START_FAILED = "falha_inicio_localizacao"
        const val STOP_LEASE_EXPIRED = "falha_sem_contato_com_a_loja"
        const val STOP_ENDED_ON_DEVICE = "encerrada_no_aparelho"
        private const val CAPTURE_CONTROL_INTERVAL_MS = 15_000L
        private const val CAPTURE_CONTROL_TIMEOUT_MS = 5_000

        /** Só existe um caminho para ligar, e ele exige trip_id. */
        fun start(context: Context, tripId: String) {
            require(tripId.isNotBlank()) { "serviço de localização exige viagem ativa" }
            val intent = Intent(context, TripLocationService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_TRIP_ID, tripId)
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            context.startService(
                Intent(context, TripLocationService::class.java).apply { action = ACTION_STOP },
            )
        }

        fun endLocallyIntent(context: Context, tripId: String): Intent =
            Intent(context, TripLocationService::class.java)
                .setAction(ACTION_END_LOCAL)
                .putExtra(EXTRA_TRIP_ID, tripId)
    }

    // Android sem Google não deve nem criar o cliente GMS ao iniciar o serviço.
    private val fused: FusedLocationProviderClient by lazy(LazyThreadSafetyMode.NONE) {
        LocationServices.getFusedLocationProviderClient(this)
    }
    private lateinit var db: EntregasDatabase
    // Lifecycle, callbacks e conclusões de Tasks compartilham o main thread.
    // Room suspende sem bloquear; apenas o HTTP bloqueante vai para IO.
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val persistMutex = Mutex()
    private val sessions = CaptureSessionLifecycle()

    private val tripId: String? get() = sessions.current?.tripId
    private var deviceId: String = ""
    private var policy: AdaptivePolicy = AdaptivePolicy.FALLBACK
    private var currentDecision: CaptureDecision? = null
    private var lastAccuracyM: Double? = null
    private var freshness: String = "unknown"
    private var pendingSync: Int = 0
    private var recoveredAfterRestart: Boolean = false
    private var captureControlJob: Job? = null
    /** Desde quando a captura está pausada por falta da loja; `null` = capturando. */
    private var pausedSinceMs: Long? = null

    private var callback: LocationCallback? = null
    private var systemListener: LocationListener? = null

    private fun selectBackend(manager: LocationManager?, nativeOnly: Boolean = false): LocationBackend {
        if (manager == null) return LocationBackend.UNAVAILABLE
        val play = !nativeOnly && runCatching {
            GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(this) ==
                ConnectionResult.SUCCESS
        }.getOrDefault(false)
        val gps = runCatching { manager.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)
        val net = runCatching { manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) }.getOrDefault(false)
        val capabilities = LocationCapabilities(
            playServicesAvailable = play,
            gpsEnabled = gps,
            networkEnabled = net,
            fineGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED,
            coarseGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED,
        )
        return if (nativeOnly) LocationBackendSelector.afterFusedFailure(capabilities)
            else LocationBackendSelector.select(capabilities)
    }

    private fun requestSystemUpdates(
        manager: LocationManager,
        backend: LocationBackend,
        decision: CaptureDecision,
        session: CaptureSessionLifecycle.Session,
    ) {
        val previousFused = callback
        val previousSystem = systemListener
        val registration = sessions.register(session) ?: return
        val provider = if (backend == LocationBackend.SYSTEM_GPS) LocationManager.GPS_PROVIDER
            else LocationManager.NETWORK_PROVIDER
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                if (!sessions.isCurrent(registration)) return
                val point = CanonicalPoint.fromLocation(
                    location = location,
                    tripId = registration.session.tripId,
                    deviceId = deviceId,
                    capturedOffline = !NetworkState.isOnline(this@TripLocationService),
                )
                persist(point, registration.session, location.time)
                reevaluateCadence()
            }
            override fun onProviderDisabled(disabledProvider: String) {
                if (sessions.isCurrent(registration)) {
                    stopBecause("provedor_localizacao_desativado", registration.session)
                }
            }
        }
        callback = null
        systemListener = listener
        currentDecision = decision
        fun subscribe() {
            if (!sessions.isCurrent(registration)) return
            try {
                // Framework nativo; mesma fila e contrato que o Fused.
                manager.requestLocationUpdates(
                    provider,
                    decision.intervalS.toLong().coerceAtLeast(1L) * 1000L,
                    0f,
                    listener,
                    mainLooper,
                )
                if (sessions.isCurrent(registration)) {
                    Bridge.publishServiceState(serviceStateJson())
                    updateNotification()
                } else manager.removeUpdates(listener)
            } catch (e: SecurityException) {
                stopBecause("permissao_revogada", session)
            } catch (e: IllegalArgumentException) {
                stopBecause("provedor_localizacao_indisponivel", session)
            }
        }
        if (previousSystem != null) {
            try { manager.removeUpdates(previousSystem) }
            catch (e: SecurityException) {
                stopBecause("falha_remocao_localizacao", session)
                return
            }
        }
        if (previousFused == null) subscribe()
        else fused.removeLocationUpdates(previousFused).addOnCompleteListener { removed ->
            if (sessions.isCurrent(registration)) {
                if (removed.isSuccessful) subscribe()
                else stopBecause("falha_remocao_localizacao", session)
            }
        }
    }


    private fun createCallback(registration: CaptureSessionLifecycle.Registration) = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            if (!sessions.isCurrent(registration)) return
            val session = registration.session
            // Lote: o Fused pode entregar várias de uma vez quando agrupa.
            result.locations.forEach { location ->
                val point = CanonicalPoint.fromLocation(
                    location = location,
                    tripId = session.tripId,
                    deviceId = deviceId,
                    capturedOffline = !NetworkState.isOnline(this@TripLocationService),
                )
                // Só a escrita Room confirmada autoriza exibir o ponto como atual.
                // A publicação dentro do mutex não atravessa STOP nem troca de viagem.
                persist(point, session, location.time)
            }
            reevaluateCadence()
        }

        override fun onLocationAvailability(availability: LocationAvailability) {
            if (!sessions.isCurrent(registration)) return
            // Provider disponível NÃO é evidência de ponto persistido. Só Room confirma "current".
            if (!availability.isLocationAvailable) freshness = "unavailable"
            Bridge.publishServiceState(serviceStateJson())
            updateNotification()
        }
    }

    override fun onCreate() {
        super.onCreate()
        db = EntregasDatabase.get(this)
        TripNotification.ensureChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopBecause("encerramento solicitado")
                return START_NOT_STICKY
            }
            ACTION_END_LOCAL -> {
                endLocally(intent.getStringExtra(EXTRA_TRIP_ID))
                return if (tripId == null) START_NOT_STICKY else START_REDELIVER_INTENT
            }
            ACTION_START -> {
                val trip = intent.getStringExtra(EXTRA_TRIP_ID)
                if (trip.isNullOrBlank()) {
                    stopBecause("intent sem trip_id")
                    return START_NOT_STICKY
                }
                // O sistema matou o processo e devolveu o mesmo pedido: é
                // recuperação, não um "ligar" novo de quem está com o app aberto.
                recoveredAfterRestart = flags and START_FLAG_REDELIVERY != 0
                beginTrip(trip, recovered = recoveredAfterRestart)
            }
            null -> {
                // Processo recriado pelo sistema. Recupera a viagem do Room —
                // e se não houver viagem ativa, NÃO volta a rastrear.
                recoveredAfterRestart = true
                val stored = runBlocking { db.deviceState().get(EntregasDatabase.KEY_ACTIVE_TRIP) }
                if (stored.isNullOrBlank()) {
                    stopBecause("recriado sem viagem ativa")
                    return START_NOT_STICKY
                }
                beginTrip(stored, recovered = true)
            }
        }
        // START_REDELIVER_INTENT: se o sistema matar, volta com o mesmo
        // trip_id — nunca com um estado inventado.
        return START_REDELIVER_INTENT
    }

    /**
     * O registro sai antes da parada: se o processo morrer no meio, a viagem já
     * está encerrada neste aparelho e a ocorrência já está na fila.
     */
    private fun endLocally(requested: String?) {
        val trip = requested?.takeIf { it.isNotBlank() } ?: tripId
            ?: runBlocking { db.deviceState().get(EntregasDatabase.KEY_ACTIVE_TRIP) }
        if (!trip.isNullOrBlank()) {
            val gate = runBlocking {
                TripLocalEnd.end(db, trip, System.currentTimeMillis())
                GateSnapshot.evaluate(this@TripLocationService, db, trip)
            }
            Bridge.publishGateBlocked(gate)
            SyncScheduler.requestNow(this)
        }
        // Botão de uma notificação velha não derruba a viagem de agora.
        if (tripId == null || tripId == trip) stopBecause(STOP_ENDED_ON_DEVICE)
    }

    private fun beginTrip(trip: String, recovered: Boolean) {
        // Sobe em primeiro plano antes de qualquer coisa: o Android exige, e
        // o motoboy precisa ver que a captura começou.
        if (!startInForeground(trip)) {
            // O Android recusou (aplicativo atrás, ou sem permissão). A viagem
            // continua guardada; só o motoboy, abrindo o aplicativo, resolve.
            EntregasNotices.locationPaused(this)
            Bridge.publishStopped(STOP_START_FAILED)
            stopSelf()
            return
        }

        val gate = runBlocking { GateSnapshot.evaluate(this@TripLocationService, db, trip) }
        if (!gate.allowed) {
            // Falha fechada: portão bloqueado não vira captura silenciosa.
            Bridge.publishGateBlocked(gate)
            stopBecause(gate.primaryBlock?.code ?: "portao_bloqueado")
            return
        }

        captureControlJob?.cancel()
        // Não há startup solto em IO. START só devolve depois da escrita local;
        // STOP é serializado com ela e não pode ser desfeito por uma continuação.
        val session = sessions.begin(trip) {
            runBlocking {
                deviceId = db.deviceState().get(EntregasDatabase.KEY_DEVICE_ID) ?: DeviceId.ensure(db)
                policy = PolicyStore.load(db)
                // Quem liga com a página à vista acabou de ouvir a loja: prazo
                // cheio. Recuperação herda o prazo que tinha — ou pergunta antes.
                if (!recovered) renewLease(trip)
                db.deviceState().put(
                    br.com.tata.entregas.data.DeviceStateEntity(
                        key = EntregasDatabase.KEY_ACTIVE_TRIP,
                        value = trip,
                        updatedAtMs = System.currentTimeMillis(),
                    ),
                )
            }
        }
        currentDecision = null
        lastAccuracyM = null
        freshness = "unknown"
        pausedSinceMs = null
        EntregasNotices.clear(this, EntregasNotices.LOCATION_PAUSED_ID)
        if (runBlocking { leaseValid(trip) }) requestUpdates(decideNow()) else pauseCapture(session)
        if (!sessions.isCurrent(session)) return
        Bridge.publishServiceState(serviceStateJson())
        startCaptureControlLoop(session)
        SyncScheduler.ensurePeriodic(this)
    }

    /**
     * Continua funcionando com WebView e processo da UI ausentes.
     *
     * A rede nunca decide que a viagem acabou: timeout/5xx/credencial renovável
     * preservam a captura. Só uma resposta autoritativa do piloto ou uma
     * revogação terminal encerram o foreground service.
     */
    private fun startCaptureControlLoop(session: CaptureSessionLifecycle.Session) {
        captureControlJob?.cancel()
        captureControlJob = scope.launch {
            while (isActive && sessions.isCurrent(session)) {
                verifyCaptureState(session)
                if (!sessions.isCurrent(session)) break
                delay(CAPTURE_CONTROL_INTERVAL_MS)
            }
        }
    }

    private suspend fun verifyCaptureState(captureSession: CaptureSessionLifecycle.Session) {
        // O portão local não vale só no início. Permissão revogada, localização
        // desligada, flag atualizada ou termo local invalidado durante a viagem
        // precisam derrubar a captura mesmo sem callback do Fused ou WebView.
        val localGate = GateSnapshot.evaluate(this@TripLocationService, db, captureSession.tripId)
        if (!sessions.isCurrent(captureSession)) return
        if (!localGate.allowed) {
            Bridge.publishGateBlocked(localGate)
            stopBecause(localGate.primaryBlock?.code ?: "portao_bloqueado", captureSession)
            return
        }

        if (!leaseValid(captureSession.tripId)) {
            if (!sessions.isCurrent(captureSession)) return
            pauseCapture(captureSession)
            val pausedFor = SystemClock.elapsedRealtime() - (pausedSinceMs ?: SystemClock.elapsedRealtime())
            if (pausedFor >= CaptureLease.PAUSE_LIMIT_MS) {
                stopBecause(STOP_LEASE_EXPIRED, captureSession)
                EntregasNotices.locationPaused(this@TripLocationService)
                return
            }
        }

        if (!NetworkState.isOnline(this@TripLocationService)) return

        val session = DeviceSession.sessaoAtual(db)
        if (!sessions.isCurrent(captureSession)) return
        if (session == null) {
            SyncScheduler.requestNow(this@TripLocationService)
            return
        }

        val pilot = EntregasApi(
            BuildConfig.ENTREGAS_BASE_URL,
            { session.token },
            CAPTURE_CONTROL_TIMEOUT_MS,
        )
        val result = withContext(Dispatchers.IO) { pilot.captureState(captureSession.tripId) }
        if (!sessions.isCurrent(captureSession)) return
        // X1: guarda a concessão mais nova da viagem; é ela que a plataforma confere.
        if (result is ApiResult.Ok) {
            br.com.tata.entregas.sync.TripGrants.grantIn(result.value)?.let {
                br.com.tata.entregas.sync.TripGrants.save(db, captureSession.tripId, it)
            }
        }
        val action = when (result) {
            is ApiResult.Ok -> RemoteCaptureControl.success(
                hasCapture = result.value.has("capture"),
                capture = result.value.optBoolean("capture", true),
            )
            is ApiResult.Unauthorized -> RemoteCaptureControl.unauthorized()
            is ApiResult.Rejected -> RemoteCaptureControl.rejected(result.status)
            is ApiResult.Retryable -> RemoteCaptureControl.retryable()
        }

        when (action) {
            is RemoteCaptureAction.Keep -> {
                // Rede/5xx/4xx não terminal/200 incompleto: UNKNOWN nunca vira
                // fim — e também não vira confirmação: só `capture: true` renova.
                if (result is ApiResult.Ok && result.value.opt("capture") == true) {
                    renewLease(captureSession.tripId)
                    if (sessions.isCurrent(captureSession)) resumeCapture()
                }
            }
            is RemoteCaptureAction.RenewCredential -> {
                DeviceSession.limparCredencial(db)
                SyncScheduler.requestNow(this@TripLocationService)
            }
            is RemoteCaptureAction.Stop -> {
                stopBecause(action.reason, captureSession)
            }
        }
    }

    private suspend fun leaseValid(trip: String): Boolean =
        CaptureLease.isValid(db, trip, CaptureLease.Clock.read())

    private suspend fun renewLease(trip: String) =
        CaptureLease.renew(db, trip, CaptureLease.Clock.read(), PolicyStore.offlineLeaseMs(db))

    /** Tira o GPS e mantém o serviço: é ele que vai ouvir a loja de novo. */
    private fun pauseCapture(session: CaptureSessionLifecycle.Session) {
        if (pausedSinceMs != null || !sessions.isCurrent(session)) return
        pausedSinceMs = SystemClock.elapsedRealtime()
        sessions.release(session)
        dropLocationCallbacks()
        currentDecision = null
        freshness = "paused"
        Bridge.publishServiceState(serviceStateJson())
        updateNotification()
    }

    private fun resumeCapture() {
        if (pausedSinceMs == null) return
        pausedSinceMs = null
        freshness = "unknown"
        requestUpdates(decideNow())
    }

    /** `false` quando o Android não deixa: sem permissão, ou com o aplicativo atrás. */
    private fun startInForeground(trip: String): Boolean = try {
        ServiceCompat.startForeground(
            this,
            TripNotification.NOTIFICATION_ID,
            notificationFor(trip),
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            } else {
                0
            },
        )
        true
    } catch (_: SecurityException) {
        false
    } catch (_: IllegalStateException) {
        false
    }

    private fun notificationFor(trip: String?) = TripNotification.build(
        this,
        TripNotification.statusLine(pendingSync, freshness),
        tripId = trip,
        paused = pausedSinceMs != null,
    )

    private fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED

    private fun requestUpdates(decision: CaptureDecision) {
        val session = sessions.current ?: return
        if (!hasLocationPermission()) {
            stopBecause("permissao_revogada", session)
            return
        }

        val manager = getSystemService(LocationManager::class.java)
        when (val backend = selectBackend(manager)) {
            LocationBackend.UNAVAILABLE -> {
                stopBecause("provedor_localizacao_indisponivel", session)
                return
            }
            LocationBackend.SYSTEM_GPS, LocationBackend.SYSTEM_NETWORK -> {
                requestSystemUpdates(manager!!, backend, decision, session)
                return
            }
            LocationBackend.GOOGLE_FUSED -> Unit
        }

        // Se o provider anterior era Android nativo, retire somente aquele
        // listener antes de iniciar o callback Fused desta inscrição.
        systemListener?.let { old ->
            try { manager?.removeUpdates(old) }
            catch (e: SecurityException) {
                stopBecause("falha_remocao_localizacao", session)
                return
            }
        }
        systemListener = null
        val previous = callback
        val registration = sessions.register(session) ?: return
        // Cada inscrição tem callback próprio: remover A depois de iniciar B
        // jamais remove B, inclusive numa simples troca de cadência.
        val callback = createCallback(registration)
        this.callback = callback
        currentDecision = decision

        fun register() {
            if (!sessions.isCurrent(registration)) return
            try {
                // A Task é assíncrona. Só tratamos a inscrição como válida
                // depois do sucesso; falha não pode deixar um FGS "ativo"
                // sem callback registrado no Fused Location Provider.
                fused.requestLocationUpdates(
                    CapturePolicy.buildRequest(decision),
                    callback,
                    mainLooper,
                ).addOnSuccessListener {
                    if (sessions.isCurrent(registration)) {
                        Bridge.publishServiceState(serviceStateJson())
                        updateNotification()
                    } else {
                        // STOP pode ter ocorrido enquanto a Task estava pendente.
                        fused.removeLocationUpdates(callback)
                    }
                }.addOnFailureListener {
                    if (!sessions.isCurrent(registration)) return@addOnFailureListener
                    // O GMS foi encontrado, mas falhou ao inscrever o callback.
                    // Tentar apenas o backend nativo com permissão vigente.
                    // A remoção do Fused anterior deve terminar primeiro.
                    val manager = getSystemService(LocationManager::class.java)
                    val native = selectBackend(manager, nativeOnly = true)
                    if (manager != null &&
                        (native == LocationBackend.SYSTEM_GPS ||
                         native == LocationBackend.SYSTEM_NETWORK)) {
                        requestSystemUpdates(manager, native, decision, session)
                    } else {
                        stopBecause("falha_inscricao_localizacao", session)
                    }
                }
            } catch (e: SecurityException) {
                stopBecause("permissao_revogada", session)
            }
        }

        if (previous == null) {
            // Primeira inscrição: remover antes cria uma corrida assíncrona em
            // que o remove pode concluir DEPOIS do request e apagar a inscrição.
            register()
        } else {
            // Mudança de cadência: só registra a nova política depois que a
            // remoção anterior terminou de verdade.
            fused.removeLocationUpdates(previous).addOnCompleteListener { removed ->
                if (sessions.isCurrent(registration)) {
                    if (removed.isSuccessful) register()
                    else stopBecause("falha_remocao_localizacao", session)
                }
            }
        }
    }

    private fun decideNow(): CaptureDecision {
        val power = getSystemService(PowerManager::class.java)
        val battery = getSystemService(BatteryManager::class.java)
        val level = battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            ?.takeIf { it in 0..100 }?.let { it / 100f }
        return CapturePolicy.decide(
            policy = policy,
            batterySaverActive = power?.isPowerSaveMode == true,
            batteryLevel = level,
            lastAccuracyM = lastAccuracyM,
            stillForS = null,
            nearUnit = false,
            nearStop = false,
            returning = false,
            moving = true,
        )
    }

    /** Recalcula a cadência; só reprograma quando o contexto realmente mudou. */
    private fun reevaluateCadence() {
        val next = decideNow()
        if (next.context != currentDecision?.context) requestUpdates(next)
    }

    private fun persist(point: CanonicalGpsPoint, session: CaptureSessionLifecycle.Session, timeMs: Long) {
        // Localização simulada nunca entra na outbox e nunca se apresenta como real.
        if (point.isMock) {
            if (sessions.isCurrent(session)) {
                freshness = "unavailable"
                updateNotification()
            }
            return
        }
        // O callback chega no mainLooper em ordem. UNDISPATCHED entra na fila
        // do mutex nessa mesma ordem antes de devolver o controle ao callback.
        // O mutex preserva a ordem observada; o Room, por sua vez, reserva a
        // sequência e grava o ponto na mesma transação, sobrevivendo a restart
        // e a futuro expurgo de linhas antigas.
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            persistMutex.withLock {
                val nowMs = System.currentTimeMillis()
                val inserted = DurableLocationPublication.store(
                    db,
                    GpsPointEntity(
                        pointId = point.pointId,
                        idempotencyKey = point.idempotencyKey,
                        tripId = point.tripId,
                        deviceId = point.deviceId,
                        latitude = point.latitude,
                        longitude = point.longitude,
                        accuracyM = point.accuracyM,
                        speedMps = point.speedMps,
                        headingDeg = point.headingDeg,
                        altitudeM = point.altitudeM,
                        occurredAt = point.occurredAt,
                        elapsedRealtimeNanos = point.elapsedRealtimeNanos,
                        provider = point.provider,
                        isMock = point.isMock,
                        capturedOffline = point.capturedOffline,
                        sequenceLocal = 0L,
                        syncState = "pending",
                        attempts = 0,
                        lastError = null,
                        createdAtMs = nowMs,
                    ),
                    nowMs,
                )
                // IGNORE de pointId repetido não consome número da sequência.
                if (inserted <= 0L) return@withLock
                val pending = db.gpsPoints().pendingCount()
                // Pontos já observados continuam duráveis após STOP, mas sua
                // conclusão não pode ressuscitar notificação nem alterar B.
                if (DurableLocationPublication.mayPublish(inserted, sessions.isCurrent(session), point.isMock)) {
                    lastAccuracyM = point.accuracyM
                    // Ponto que já vinha a caminho quando a captura pausou.
                    if (pausedSinceMs == null) freshness = "current"
                    pendingSync = pending
                    Bridge.publishLocation(point, timeMs)
                    updateNotification()
                }
                SyncScheduler.requestNow(this@TripLocationService)
            }
        }
    }

    private fun updateNotification() {
        val manager = getSystemService(android.app.NotificationManager::class.java) ?: return
        manager.notify(TripNotification.NOTIFICATION_ID, notificationFor(tripId))
    }

    private fun serviceStateJson() = org.json.JSONObject().apply {
        put("type", "service_state")
        put("foreground_service_running", tripId != null)
        put("notification_visible", tripId != null)
        put("bound_trip_id", tripId)
        put("battery_saver_active", getSystemService(PowerManager::class.java)?.isPowerSaveMode == true)
        put("recovered_after_restart", recoveredAfterRestart)
        put("capture_paused", pausedSinceMs != null)
        put("location_services_enabled", locationServicesEnabled(this@TripLocationService))
        currentDecision?.let {
            put("capture_context", it.context.key)
            put("capture_interval_s", it.intervalS)
            put("capture_degraded", it.degraded)
            put("capture_reason", it.reason)
            put("policy_version", it.policyVersion)
        }
    }

    /**
     * Para de verdade: remove o callback do Fused, limpa a viagem ativa do
     * Room e derruba o serviço. Depois disto nenhum ponto novo é possível.
     */
    private fun stopBecause(reason: String, expected: CaptureSessionLifecycle.Session? = null) {
        val stopping = tripId
        if (!sessions.stop(expected) {
            runBlocking {
                db.deviceState().clear(EntregasDatabase.KEY_ACTIVE_TRIP)
                stopping?.let { CaptureLease.clear(db, it) }
            }
        }) return
        captureControlJob?.cancel()
        captureControlJob = null
        dropLocationCallbacks()
        pausedSinceMs = null
        currentDecision = null
        Bridge.publishStopped(reason)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun dropLocationCallbacks() {
        callback?.let { fused.removeLocationUpdates(it) }
        callback = null
        systemListener?.let { listener ->
            runCatching { getSystemService(LocationManager::class.java)?.removeUpdates(listener) }
        }
        systemListener = null
    }

    override fun onDestroy() {
        sessions.invalidate()
        dropLocationCallbacks()
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}

/** Estado do serviço de localização do sistema — desligado é motivo de bloqueio. */
internal fun locationServicesEnabled(context: Context): Boolean {
    val lm = context.getSystemService(LocationManager::class.java) ?: return false
    return lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
        lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
}
