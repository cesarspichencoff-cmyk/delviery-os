package br.com.tata.entregas.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import br.com.tata.entregas.BuildConfig
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.data.GpsPointEntity
import br.com.tata.entregas.location.ConsentWithdrawal
import br.com.tata.entregas.location.PolicyStore
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal fun shouldRetryFast(runAttemptCount: Int): Boolean =
    runAttemptCount < SyncWorker.FAST_RETRY_RUNS - 1

/**
 * Recusas do termo que nova tentativa não muda: o termo é outro, a autorização
 * foi retirada, já há resposta diferente, ou o aceite é de outra pessoa. O
 * registro continua no aparelho; a página pede o termo de agora.
 */
private val FINAL_TERM_REFUSALS = setOf(
    "term_changed",
    "withdrawn_requires_new_authorization",
    "ack_conflict_requires_review",
    "wrong_term_identity",
)

/** O que o lote de GPS deixa para o fim do `doWork`. */
internal data class GpsBatchOutcome(
    val retryable: Boolean = false,
    val credentialRefused: Boolean = false,
    // Um HTTP 4xx de lote nao identifica a recusa individual de cada ponto.
    val unreceiptedBatchBlocked: Boolean = false,
)

/** Limita cada execução sem abandonar o saldo de uma fila offline. */
internal data class GpsDrainOutcome(
    val retryable: Boolean = false,
    val credentialRefused: Boolean = false,
    val remaining: Boolean = false,
    val unreceiptedBatchBlocked: Boolean = false,
)

internal suspend fun drainGpsQueue(
    db: EntregasDatabase,
    send: suspend (List<GpsPointEntity>) -> ApiResult<JSONObject>,
): GpsDrainOutcome {
    repeat(3) {
        val batch = db.gpsPoints().nextBatch(100)
        if (batch.isEmpty()) return GpsDrainOutcome()
        val outcome = applyGpsBatchResponse(db, batch, send(batch))
        if (outcome.retryable || outcome.credentialRefused || outcome.unreceiptedBatchBlocked) {
            return GpsDrainOutcome(
                retryable = outcome.retryable,
                credentialRefused = outcome.credentialRefused,
                unreceiptedBatchBlocked = outcome.unreceiptedBatchBlocked,
            )
        }
    }
    return GpsDrainOutcome(remaining = db.gpsPoints().nextBatch(1).isNotEmpty())
}

/**
 * Aplica à fila Room a resposta da plataforma para UM lote de GPS.
 *
 * Fora do `doWork` para o teste exercitar o Room real com a resposta HTTP já
 * classificada, sem rede e sem `BuildConfig`. Nenhuma coordenada sai daqui.
 */
internal suspend fun applyGpsBatchResponse(
    db: EntregasDatabase,
    points: List<GpsPointEntity>,
    response: ApiResult<JSONObject>,
): GpsBatchOutcome {
    // Autorização retirada não é recusa do ponto: a fila fica como está, sem
    // gastar tentativa. Quem bloqueia o aparelho é o recibo (`ConsentWithdrawal`).
    if (response is ApiResult.Rejected && response.refusalClass == CONSENT_WITHDRAWN_CLASS) {
        return GpsBatchOutcome(unreceiptedBatchBlocked = true)
    }
    val ids = points.map { it.pointId }
    return when (val r = asPlatformDataResult(response)) {
        is ApiResult.Ok -> {
            val body = r.value
            val array = body.optJSONArray("rejections")
            val rejections = buildList {
                if (array != null) {
                    for (i in 0 until array.length()) {
                        val item = array.optJSONObject(i) ?: continue
                        add(
                            GpsReceiptRejection(
                                idempotencyKey = item.optString("idempotency_key"),
                                reason = item.optString("motivo"),
                            ),
                        )
                    }
                }
            }
            val decision = decideGpsReceipt(
                items = points.map { GpsReceiptItem(it.pointId, it.idempotencyKey) },
                accepted = body.optInt("accepted", -1),
                duplicate = if (body.has("duplicate")) {
                    body.optInt("duplicate", -1)
                } else {
                    body.optInt("duplicados", -1)
                },
                rejected = body.optInt("rejected", -1),
                rejections = rejections,
            )
            when (decision) {
                is GpsReceiptDecision.Apply -> {
                    if (decision.sentIds.isNotEmpty()) {
                        db.gpsPoints().markSent(decision.sentIds)
                    }
                    // O recibo identifica o ponto recusado, mas o "motivo"
                    // remoto e texto nao confiavel e pode conter PII/segredo.
                    // Persistir APENAS um codigo local estavel no Room; a
                    // auditoria remota exige consulta autenticada separada.
                    if (decision.rejected.isNotEmpty()) {
                        db.gpsPoints().markRejected(
                            decision.rejected.map { it.pointId },
                            "gps_recusa_individual_recebida",
                        )
                    }
                    GpsBatchOutcome()
                }
                is GpsReceiptDecision.Invalid -> {
                    db.gpsPoints().markFailed(ids, "recibo_invalido:${decision.reason}")
                    GpsBatchOutcome(retryable = true)
                }
            }
        }
        is ApiResult.Retryable -> {
            db.gpsPoints().markFailed(ids, r.reason)
            GpsBatchOutcome(retryable = true)
        }
        is ApiResult.Unauthorized -> {
            db.gpsPoints().markFailed(ids, r.reason)
            GpsBatchOutcome(credentialRefused = true)
        }
        is ApiResult.Rejected -> {
            // Compatibilidade com contrato existente: HTTP 400 invalida o
            // lote e HTTP 403 NAO classificado como recusa da credencial e
            // definitivo. A autenticacao 403 ja foi separada acima por
            // asPlatformDataResult e preserva os pontos para renovacao.
            // Nao copiar motivo remoto livre para o banco local.
            if (r.status == 400 || r.status == 403) {
                db.gpsPoints().markRejected(ids, "lote_gps_rejeitado_http_${r.status}")
                GpsBatchOutcome()
            } else {
                // 409/422 e demais 4xx sem recibo por point_id nao provam
                // quais pontos foram aceitos ou recusados individualmente.
                // Preservar IDs e chaves, sinalizar HOLD, sem sucesso falso.
                db.gpsPoints().markFailed(ids, "lote_gps_sem_recibo_http_${r.status}")
                GpsBatchOutcome(unreceiptedBatchBlocked = true)
            }
        }
    }
}

/**
 * Sincronização em lote.
 *
 * Regras que este worker respeita, e que existem porque a alternativa perde
 * dado ou duplica evento:
 *  - só marca `sent` quando o servidor confirmou. Falha deixa em `failed`,
 *    que volta ao lote na próxima tentativa;
 *  - recusa definitiva (4xx) não vira retentativa infinita — o item fica
 *    visível com o erro, para alguém olhar;
 *  - 403 da autenticação do aparelho na plataforma é recusa de QUEM mandou,
 *    não do lote: o lote fica na fila e o bootstrap decide (ver
 *    [asPlatformDataResult]);
 *  - o lote é ordenado por `sequenceLocal`, então o servidor recebe na ordem
 *    em que o aparelho observou, mesmo que a rede tenha ido e voltado;
 *  - reenviar o mesmo lote é seguro: a chave de idempotência é a mesma.
 *
 * Nenhuma coordenada entra em log.
 */
class SyncWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {

    companion object {
        const val UNIQUE_PERIODIC = "entregas-sync-periodic-v2"
        const val UNIQUE_NOW = "entregas-sync-now-v2"
        private const val BATCH_SIZE = 100
        internal const val FAST_RETRY_RUNS = 3
    }

    /**
     * No máximo três execuções rápidas para uma falha transitória.
     * Depois disso o item continua em `failed` no Room e o worker termina:
     * o periódico de 15 min ou um novo fato abre uma janela fresca, sem herdar
     * horas de backoff de uma indisponibilidade antiga.
     */
    private fun retryOrYield(): Result =
        if (shouldRetryFast(runAttemptCount)) Result.retry() else Result.success()

    override suspend fun doWork(): Result {
        val db = EntregasDatabase.get(applicationContext)
        val agoraMs = System.currentTimeMillis()
        val correlationId = "sync-$agoraMs"

        // Aparelho desligado pela loja: os dados locais FICAM, e ele pergunta de
        // novo com folga. Religado, a fila volta a subir de onde parou.
        if (DeviceSession.aguardandoDepoisDeRevogado(db, agoraMs)) return Result.success()

        // A credencial e obtida ANTES de qualquer envio, e renovada com folga.
        // Antes disto, `KEY_SESSION_TOKEN` era lida e nunca escrita: o header
        // nunca ia, tudo respondia 401, e o metodo ainda retornava sucesso.
        //
        // A credencial e da PLATAFORMA (runtime critico): e la que o fato de
        // campo entra. O piloto nunca emitiu token de aparelho — respondia 200
        // sem `device_token`, e este worker ficava em laco para sempre.
        var sessao = DeviceSession.sessaoAtual(db)
        val riderConhecido = !db.deviceState()
            .get(EntregasDatabase.KEY_RIDER_ID)
            .isNullOrBlank()
        if (!riderConhecido || DeviceSession.precisaAutenticar(sessao, agoraMs)) {
            val deviceId = br.com.tata.entregas.location.DeviceId.ensure(db)
            val semCredencial = EntregasApi(BuildConfig.ENTREGAS_PLATFORM_URL, { null })
            when (val a = DeviceSession.autenticar(
                db, semCredencial, deviceId, BuildConfig.VERSION_NAME, agoraMs,
            )) {
                is DeviceSession.ResultadoAutenticacao.Autenticado ->
                    sessao = DeviceSession.sessaoAtual(db)
                is DeviceSession.ResultadoAutenticacao.Revogado -> return Result.success()
                is DeviceSession.ResultadoAutenticacao.FalhouTemporariamente -> {
                    // Sem rede nao ha o que fazer agora, e nada se perde:
                    // a fila local continua intacta esperando a proxima janela.
                    if (sessao == null) return retryOrYield()
                }
                is DeviceSession.ResultadoAutenticacao.PrecisaDeHumano -> {
                    if (sessao == null) return retryOrYield()
                }
            }
        }

        val tokenAtual = sessao?.token
        // O token da plataforma vai SO para a plataforma. Mandar a credencial
        // de um servidor para outro e como ela vaza — e o piloto nem a entende.
        val api = EntregasApi(BuildConfig.ENTREGAS_PLATFORM_URL, { tokenAtual })
        // O piloto recebe só credencial curta, emitida pela plataforma para este
        // motoboy e este aparelho: uma para o termo, outra para os eventos. A
        // recusa dele NAO e recusa da credencial da plataforma.
        val localActor = db.deviceState().get(EntregasDatabase.KEY_RIDER_ID)
        // Nao basta o actor: a delegacao pt1 deve nomear ESTE device_id.
        // Falta de identidade local recusa fail-closed antes de contatar o piloto.
        val localDevice = db.deviceState().get(EntregasDatabase.KEY_DEVICE_ID)
        val sendTerm = { send: (EntregasApi) -> ApiResult<JSONObject> ->
            sendWithPilotDelegation(
                exchangeAtPlatform = { api.requestPilotTermToken(localActor, localDevice) },
                sendToPilot = { termToken -> send(EntregasApi(BuildConfig.ENTREGAS_BASE_URL, { termToken })) },
            )
        }

        var retryable = false
        // Pilot 401 is an authorization block, not a successful transfer.
        // Keep Room data; do not clear the separate platform session.
        var pilotAuthorizationBlocked = false
        // Um HTTP 4xx sem recibo por event_id nao e aceite remoto, nem
        // recusa individual definitiva. Exibir falha, preservando a fila Room.
        var unreceiptedBatchBlocked = false
        // Acknowledgements without a matching durable server receipt remain
        // PENDING in Room. Even after fast retries, WorkManager must NOT
        // report the entire job as successful.
        var unconfirmedTermAck = false
        // Houve 401 da PLATAFORMA depois de ja termos autenticado? Entao o
        // token nao serve, e o lote precisa voltar para a fila — nunca ser
        // descartado.
        var credencialRecusada = false

        // 1. O termo primeiro: é a autorização de tudo o mais. E, dele, a
        // retirada antes do aceite. O aparelho já está bloqueado desde o toque;
        // aqui a loja fica sabendo, e devolve o recibo.
        if (ConsentWithdrawal.pendingToSend(db) != null) {
            val dispatch = sendTerm { it.withdrawConsent() }
            val r = dispatch.result
            val confirmed = r is ApiResult.Ok &&
                ConsentWithdrawal.applyReceipt(db, r.value, reportedDeviceId = null, nowMs = agoraMs)
            if (dispatch.platformUnauthorized) credencialRecusada = true
            if (!confirmed) {
                unconfirmedTermAck = true
                if (r is ApiResult.Ok || r is ApiResult.Retryable) retryable = true
            }
        }
        val acks = if (ConsentWithdrawal.isWithdrawn(db)) emptyList() else db.termAcks().pending()
        for (ack in acks) {
            val dispatch = sendTerm { it.acknowledgeTerm(termAckWireJson(ack)) }
            val r = dispatch.result
            // The local HTTP fixture exercises this EXACT verification and
            // Room transition; do not split the critical receipt logic again.
            val verified = persistTermAckOnVerifiedReceipt(db, ack, r)
            when (r) {
                is ApiResult.Ok -> {
                    // HTTP 200 alone cannot attest THIS actor, device, term or
                    // choice. A partial response leaves the local record pending.
                    if (!verified) {
                        unconfirmedTermAck = true
                        retryable = true
                    }
                }
                is ApiResult.Retryable -> {
                    unconfirmedTermAck = true
                    retryable = true
                }
                is ApiResult.Unauthorized -> {
                    unconfirmedTermAck = true
                    // Only a PLATFORM 401 invalidates the platform session.
                    if (dispatch.platformUnauthorized) credencialRecusada = true
                    else pilotAuthorizationBlocked = true
                }
                is ApiResult.Rejected -> {
                    if (!dispatch.delegationDenied && r.code in FINAL_TERM_REFUSALS) {
                        db.termAcks().markRejected(ack.acknowledgementId)
                    } else {
                        // An HTTP 4xx without THIS acknowledgement's receipt
                        // is not a terminal per-record refusal or success.
                        // Preserve the append-only Room record pending.
                        unconfirmedTermAck = true
                        if (r.status == 403) pilotAuthorizationBlocked = true
                    }
                }
            }
        }

        // 2. Eventos operacionais.
        val events = db.outbox().nextBatch(BATCH_SIZE)
        if (events.isNotEmpty()) {
            val ids = events.map { it.eventId }
            val payloads = events.map { e ->
                JSONObject().apply {
                    put("event_id", e.eventId)
                    put("idempotency_key", e.idempotencyKey)
                    put("kind", e.kind)
                    put("occurred_at", e.occurredAt)
                    put("sequence_local", e.sequenceLocal)
                    put("command", JSONObject(e.payload))
                }
            }
            // The platform token NEVER reaches the pilot. Exchange it at the
            // platform endpoint and use the pilot-only result for this batch.
            // No pilot credential is persisted or exposed to WebView.
            val dispatch = sendWithPilotDelegation(
                exchangeAtPlatform = { api.requestPilotWriteToken(localActor, localDevice) },
                sendToPilot = { writeToken ->
                    EntregasApi(BuildConfig.ENTREGAS_BASE_URL, { writeToken })
                        .sendEvents(payloads, correlationId)
                },
            )
            val platformDelegationUnauthorized = dispatch.platformUnauthorized
            val eventResponse = dispatch.result
            if (dispatch.delegationDenied) pilotAuthorizationBlocked = true
            when (val r = eventResponse) {
                is ApiResult.Ok -> {
                    // O piloto retorna HTTP 200 inclusive quando uma parte do
                    // lote foi recusada pelo dominio. Ler o recibo POR EVENTO.
                    when (val decision = decideEventReceipt(
                        events.map { EventReceiptItem(it.eventId) },
                        r.value,
                    )) {
                        is EventReceiptDecision.Apply -> {
                            if (decision.sentIds.isNotEmpty()) {
                                db.outbox().markSent(decision.sentIds)
                            }
                            decision.rejected.groupBy { it.reason }.forEach { (reason, rejected) ->
                                db.outbox().markRejected(
                                    rejected.map { it.eventId },
                                    "dominio_recusou: $reason",
                                )
                            }
                            // Um COMMIT de resultado incerto nao prova recusa
                            // terminal. Mantem a mesma identidade no Room.
                            if (decision.retryable.isNotEmpty()) {
                                decision.retryable.groupBy { it.reason }.forEach { (reason, pending) ->
                                    db.outbox().markFailed(
                                        pending.map { it.eventId },
                                        "recibo_recuperavel: $reason",
                                    )
                                }
                                retryable = true
                            }
                        }
                        is EventReceiptDecision.Invalid -> {
                            db.outbox().markFailed(ids, "recibo_invalido:${decision.reason}")
                            retryable = true
                        }
                    }
                }
                is ApiResult.Retryable -> {
                    db.outbox().markFailed(ids, r.reason)
                    retryable = true
                }
                is ApiResult.Unauthorized -> {
                    // The pilot denied authorization. Keep the original Room event.
                    db.outbox().markFailed(ids, r.reason)
                    if (platformDelegationUnauthorized) {
                        // Only a PLATFORM 401 invalidates the platform session.
                        credencialRecusada = true
                    } else {
                        pilotAuthorizationBlocked = true
                    }
                }
                is ApiResult.Rejected -> {
                    // A rejeicao do LOTE nao identifica o resultado por evento.
                    // Nao usar markRejected nem markSent aqui: ambos exigem
                    // recibo por event_id validado pelo dominio.
                    when (retainUnreceiptedEventBatch(
                        db = db,
                        eventIds = ids,
                        rejection = r,
                        delegationDenied = dispatch.delegationDenied,
                    )) {
                        EventBatchHttpRejectionHold.PILOT_AUTHORIZATION_BLOCKED ->
                            pilotAuthorizationBlocked = true
                        EventBatchHttpRejectionHold.UNATTESTED_BATCH_REJECTION ->
                            unreceiptedBatchBlocked = true
                    }
                }
            }
        }

        // 3. Pontos de GPS. Com a autorização retirada, os que ficaram no
        // aparelho não saem dele: a loja recusaria, e a pessoa disse não.
        val gpsDrain = if (ConsentWithdrawal.isWithdrawn(db)) GpsDrainOutcome() else drainGpsQueue(db) { points ->
            val payloads = points.map { p ->
                JSONObject().apply {
                    put("point_id", p.pointId)
                    put("idempotency_key", p.idempotencyKey)
                    put("trip_id", p.tripId)
                    put("device_id", p.deviceId)
                    put("latitude", p.latitude)
                    put("longitude", p.longitude)
                    put("accuracy_m", p.accuracyM)
                    p.speedMps?.let { put("speed_mps", it) }
                    p.headingDeg?.let { put("heading_deg", it) }
                    p.altitudeM?.let { put("altitude_m", it) }
                    put("occurred_at", p.occurredAt)
                    put("elapsed_realtime_ns", p.elapsedRealtimeNanos)
                    put("provider", p.provider)
                    put("is_mock", p.isMock)
                    put("captured_offline", p.capturedOffline)
                    put("sequence_local", p.sequenceLocal)
                    put("source", "device")
                }
            }
            // X1: concessão de cada viagem do lote. A guardada (do serviço de
            // localização) basta quando cobre os pontos; senão o piloto é
            // perguntado pela credencial DELEGADA — o token da plataforma nunca
            // vai ao piloto. Sem resposta, o lote espera e nada é descartado.
            val plano = TripGrants.plan(db, points, System.currentTimeMillis()) { trips ->
                sendWithPilotDelegation(
                    exchangeAtPlatform = { api.requestPilotWriteToken(localActor, localDevice) },
                    sendToPilot = { writeToken ->
                        EntregasApi(BuildConfig.ENTREGAS_BASE_URL, { writeToken }).tripGrants(trips)
                    },
                ).result
            }
            when (plano) {
                is TripGrants.Plan.Hold -> ApiResult.Retryable(plano.reason)
                is TripGrants.Plan.Send -> api.sendPoints(payloads, correlationId, plano.grants).also { r ->
                    // A loja já registrou a retirada deste motoboy por outro
                    // caminho: conferido o recibo, este aparelho para também.
                    (r as? ApiResult.Rejected)?.withdrawal?.let {
                        ConsentWithdrawal.applyReceipt(db, it.receipt, it.deviceId, System.currentTimeMillis())
                    }
                }
            }
        }
        if (gpsDrain.retryable) retryable = true
        if (gpsDrain.credentialRefused) credencialRecusada = true
        // Sem recibo individual, nenhum ponto recebe estado terminal.
        val gpsBatchUnreceipted = gpsDrain.unreceiptedBatchBlocked

        // 4. B5 — somente contagens agregadas; sem coordenada, payload ou PII.
        // Um 403 de autorização aqui também é aviso de credencial: revogação
        // descoberta pela fila leva ao bootstrap, que decide.
        when (val r = asPlatformDataResult(api.sendQueueDepth(
            db.gpsPoints().pendingCount(),
            db.outbox().pendingCount(),
        ))) {
            is ApiResult.Ok -> Unit
            is ApiResult.Retryable -> retryable = true
            is ApiResult.Unauthorized -> credencialRecusada = true
            is ApiResult.Rejected -> Unit
        }

        // 5. Retenção local, com a política que a página repassou. O piloto só
        // responde políticas a quem tem sessão, e a sessão é da página: pedir
        // daqui era 401 a cada envio, e a limpeza, que esperava essa resposta,
        // nunca rodava — os pontos já enviados ficavam no celular para sempre.
        //
        // Continua fail-preserve: só existe corte quando o servidor publicou um
        // termo, o mesmo hash foi aceito neste aparelho e o prazo é válido.
        // Nunca usa o default de código.
        val policyStore = PolicyStore
        val cutoff = LocalRetentionPolicy.cutoffMs(agoraMs, policyStore.localRetentionDays(db))
        if (cutoff != null) {
            val activeTrip = db.deviceState()
                .get(EntregasDatabase.KEY_ACTIVE_TRIP)
                ?.takeIf { it.isNotBlank() }
            if (activeTrip == null) {
                db.gpsPoints().purgeSyncedBefore(cutoff)
            } else {
                db.gpsPoints().purgeSyncedBeforeExcludingTrip(cutoff, activeTrip)
            }
        }

        // Credencial recusada e RETENTAVEL. Retornar sucesso aqui foi o coracao
        // do P0: o WorkManager dava a sincronizacao por concluida e os pontos
        // ficavam `failed` para sempre, sem nada sinalizar.
        // O token da PLATAFORMA pode ser renovado sem mexer nos dados Room.
        // Nao retornar aqui: uma recusa simultanea do lote PILOTO precisa
        // continuar visivel mesmo apos esgotar o backoff rapido.
        if (credencialRecusada) DeviceSession.limparCredencial(db)
        // Saldo de GPS ja coletado precisa continuar: nao atrasar o GPS
        // porque uma rota operacional distinta devolveu 4xx.
        if (gpsDrain.remaining) return Result.retry()
        // Falhas transitorias ainda recebem somente tentativas rapidas limitadas.
        // Depois do limite, nao transformar em sucesso uma recusa nao atestada.
        if ((credencialRecusada || retryable) && shouldRetryFast(runAttemptCount)) {
            return Result.retry()
        }
        // Lotes GPS 409/422 retidos apos tres tentativas totais nao voltam
        // automaticamente ao proximo envio. O WorkManager nao pode anunciar
        // sucesso enquanto houver ponto aguardando revisao, mesmo quando
        // a fila de GPS elegivel estiver vazia.
        val gpsReviewRequired = db.gpsPoints().reviewRequiredCount() > 0
        // Sem recibo por evento, dar Result.success() seria falso positivo.
        // O evento segue elegivel na fila Room com eventId/idempotencyKey intactos.
        if (pilotAuthorizationBlocked || unreceiptedBatchBlocked || gpsBatchUnreceipted ||
            gpsReviewRequired || unconfirmedTermAck) return Result.failure()
        return Result.success()
    }

}

object SyncScheduler {

    private const val LEGACY_UNIQUE_PERIODIC = "entregas-sync-periodic"
    private const val LEGACY_UNIQUE_NOW = "entregas-sync-now"

    private val constraints = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()

    /**
     * Sincronização periódica de segurança. 15 min é o mínimo do WorkManager;
     * o caminho normal é `requestNow`, disparado quando o ponto é gravado.
     * Este aqui existe para o caso do app ficar fechado com fila pendente.
     */
    fun ensurePeriodic(context: Context) {
        val manager = WorkManager.getInstance(context)
        // A v1 podia acumular backoff exponencial por horas. Os nomes v2
        // impedem herdar esse atraso; cancelar o legado nao toca na fila Room.
        manager.cancelUniqueWork(LEGACY_UNIQUE_PERIODIC)
        manager.cancelUniqueWork(LEGACY_UNIQUE_NOW)
        val request = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS)
            .build()
        manager.enqueueUniquePeriodicWork(
            SyncWorker.UNIQUE_PERIODIC,
            ExistingPeriodicWorkPolicy.KEEP,
            request,
        )
    }

    /**
     * Tentativa imediata assim que houver rede. `KEEP` evita empilhar um
     * trabalho por ponto capturado — um lote pendente já cobre todos.
     */
    fun requestNow(context: Context) {
        val manager = WorkManager.getInstance(context)
        manager.cancelUniqueWork(LEGACY_UNIQUE_NOW)
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.LINEAR, 15, TimeUnit.SECONDS)
            .build()
        manager.enqueueUniqueWork(
            SyncWorker.UNIQUE_NOW,
            ExistingWorkPolicy.KEEP,
            request,
        )
    }
}
