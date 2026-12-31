package br.com.tata.entregas

import android.Manifest
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.location.Location
import android.location.LocationManager
import android.os.Looper
import android.os.SystemClock
import androidx.core.app.ServiceCompat
import androidx.room.Room
import androidx.work.testing.WorkManagerTestInitHelper
import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.data.TermAckEntity
import br.com.tata.entregas.location.CaptureLease
import br.com.tata.entregas.location.NetworkState
import br.com.tata.entregas.location.PolicyStore
import br.com.tata.entregas.location.TripLocalEnd
import br.com.tata.entregas.location.TripLocationService
import br.com.tata.entregas.notify.EntregasNotices
import br.com.tata.entregas.notify.TripNotification
import br.com.tata.entregas.sync.ApiResult
import br.com.tata.entregas.sync.DeviceSession
import br.com.tata.entregas.sync.EntregasApi
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockkConstructor
import io.mockk.mockkObject
import io.mockk.mockkStatic
import io.mockk.unmockkAll
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import java.time.Duration

/**
 * O serviço de localização inteiro, do pedido da página até a linha no banco:
 * serviço, portão, Room e notificação de verdade; GPS, relógio e loja simulados.
 */
@RunWith(RobolectricTestRunner::class)
class TripLocationServiceTest {
    private lateinit var app: Application
    private lateinit var db: EntregasDatabase
    private val services = mutableListOf<TripLocationService>()
    private var online = false
    private var storeSays: ApiResult<JSONObject> = ApiResult.Ok(JSONObject().put("capture", true))

    private val looper get() = shadowOf(Looper.getMainLooper())
    private val gps get() = shadowOf(app.getSystemService(LocationManager::class.java))
    private val notifications get() = shadowOf(app.getSystemService(NotificationManager::class.java))

    @Before fun setup() = runBlocking {
        app = RuntimeEnvironment.getApplication()
        WorkManagerTestInitHelper.initializeTestWorkManager(app)
        db = Room.inMemoryDatabaseBuilder(app, EntregasDatabase::class.java).build()
        mockkObject(EntregasDatabase.Companion)
        every { EntregasDatabase.get(any()) } answers { db }
        mockkObject(NetworkState)
        every { NetworkState.isOnline(any()) } answers { online }
        mockkObject(DeviceSession)
        coEvery { DeviceSession.sessaoAtual(any()) } returns DeviceSession.Sessao("FICTICIO", Long.MAX_VALUE)
        mockkConstructor(EntregasApi::class)
        every { anyConstructed<EntregasApi>().captureState(any()) } answers { storeSays }

        // Celular pronto: permissão, localização ligada, motoboy conhecido, termo de agora aceito.
        shadowOf(app).grantPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        gps.setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        db.deviceState().put(DeviceStateEntity(EntregasDatabase.KEY_RIDER_ID, "actor-fixture", 1L))
        db.deviceState().put(DeviceStateEntity(EntregasDatabase.KEY_DEVICE_ID, "device-fixture", 1L))
        PolicyStore.applyServerPolicies(
            db,
            JSONObject(
                """{"flags":{"gps_capture_enabled":true},
                    "term":{"hash":"h1","material_version":"m1","publishable":true}}""",
            ),
        )
        db.termAcks().insert(
            TermAckEntity(
                acknowledgementId = "ACK-1", riderId = "actor-fixture", unitId = "ITAIM", termVersion = "v1",
                termMaterialVersion = "m1", termHash = "h1", status = "accepted",
                acceptedAt = "2026-11-08T12:30:00Z", deviceId = "device-fixture", appVersion = "debug",
                language = "pt-BR", origin = "rider_app", correlationId = "c1",
                schemaVersion = "consent@1.0.0", syncState = "sent",
            ),
        )
        Unit
    }

    @After fun teardown() {
        services.forEach { it.onDestroy() }
        looper.idle()
        db.close()
        unmockkAll()
    }

    private fun deliver(intent: Intent, flags: Int = 0): TripLocationService {
        val service = Robolectric.buildService(TripLocationService::class.java).create().get()
        services += service
        service.onStartCommand(intent, flags, 1)
        return service
    }

    /** O pedido como a página faz, e como o Android o entrega ao serviço. */
    private fun start(trip: String = "T-1"): TripLocationService {
        TripLocationService.start(app, trip)
        return deliver(shadowOf(app).nextStartedService)
    }

    /** O banco responde em outra linha de execução: espera por ele, sem correr o relógio. */
    private fun waitFor(what: String, done: suspend () -> Boolean) {
        repeat(300) {
            looper.idle()
            if (runBlocking { done() }) return
            Thread.sleep(10)
        }
        fail(what)
    }

    private fun pass(time: Duration) = looper.idleFor(time)
    private fun points() = runBlocking { db.gpsPoints().countForTrip("T-1") }
    private fun activeTrip() = runBlocking { db.deviceState().get(EntregasDatabase.KEY_ACTIVE_TRIP) }
    private fun occurrences() = runBlocking {
        db.outbox().nextBatch(10).map { JSONObject(it.payload).getString("occurrence_type") }
    }

    private fun title(id: Int = TripNotification.NOTIFICATION_ID): String? =
        notifications.getNotification(id)?.extras?.getString(Notification.EXTRA_TITLE)

    private var moves = 0
    private fun move() {
        moves += 1
        gps.simulateLocation(
            Location(LocationManager.GPS_PROVIDER).apply {
                latitude = moves / 100.0
                longitude = 0.0
                accuracy = 5f
                time = System.currentTimeMillis() + moves
                elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos() + moves
            },
        )
        looper.idle()
    }

    private fun assertNoNewPoint(before: Int = points()) {
        move()
        Thread.sleep(150)
        looper.idle()
        assertEquals("entrou ponto que não devia", before, points())
    }

    @Test fun startsWithTheTripAndKeepsEveryPoint() {
        val service = start()
        assertNotNull(shadowOf(service).lastForegroundNotification)
        assertEquals("T-1", activeTrip())
        repeat(3) { n ->
            move()
            waitFor("ponto ${n + 1} no banco") { points() == n + 1 }
        }
        assertFalse(shadowOf(service).isStoppedBySelf)
    }

    @Test fun theButtonOnTheNotificationTurnsTheGpsOffUntilTheRiderAsksAgain() {
        val service = start()
        move()
        waitFor("primeiro ponto") { points() == 1 }

        val button = shadowOf(service).lastForegroundNotification.actions.single().actionIntent
        service.onStartCommand(shadowOf(button).savedIntent, 0, 2)
        assertTrue(shadowOf(service).isStoppedBySelf)
        assertNull(activeTrip())
        assertEquals(listOf(TripLocalEnd.ENDED), occurrences())
        assertNoNewPoint()

        // A página pede de novo a mesma viagem: continua desligado.
        assertTrue(shadowOf(start()).isStoppedBySelf)
        assertNoNewPoint()

        runBlocking { TripLocalEnd.undo(db, "T-1", System.currentTimeMillis()) }
        start()
        move()
        waitFor("ponto depois de ligar de novo") { points() == 2 }
    }

    @Test fun withoutTheStoreItPausesAndComesBackByItself() {
        val service = start()
        move()
        waitFor("primeiro ponto") { points() == 1 }

        pass(Duration.ofMinutes(31))
        waitFor("pausou") { title() == TripNotification.PAUSED_TEXT }
        assertNoNewPoint()
        assertEquals("a viagem continua", "T-1", activeTrip())

        online = true
        pass(Duration.ofSeconds(20))
        waitFor("voltou") { title() == TripNotification.TEXT }
        move()
        waitFor("ponto depois da volta") { points() == 2 }
        assertFalse(shadowOf(service).isStoppedBySelf)
    }

    @Test fun pausedForHoursItStopsAndTellsTheRider() {
        val service = start()
        waitFor("captura no ar") { title() == TripNotification.TEXT || shadowOf(service).lastForegroundNotification != null }
        pass(Duration.ofMinutes(31))
        waitFor("pausou") { title() == TripNotification.PAUSED_TEXT }
        pass(Duration.ofMillis(CaptureLease.PAUSE_LIMIT_MS))
        waitFor("parou") { shadowOf(service).isStoppedBySelf }
        assertNotNull(notifications.getNotification(EntregasNotices.LOCATION_PAUSED_ID))
        assertNull(activeTrip())
    }

    @Test fun theStoreSayingItIsOverTurnsTheGpsOff() {
        online = true
        storeSays = ApiResult.Ok(JSONObject().put("capture", false))
        val service = start()
        waitFor("parou") { shadowOf(service).isStoppedBySelf }
        assertNull(activeTrip())
        assertNoNewPoint()
    }

    @Test fun aSilentOrBrokenStoreNeverEndsTheTrip() {
        online = true
        for (answer in listOf(
            ApiResult.Retryable("fora", 503), ApiResult.Ok(JSONObject()), ApiResult.Rejected("estranho", 422),
        )) {
            storeSays = answer
            pass(Duration.ofSeconds(15))
        }
        val service = start()
        pass(Duration.ofSeconds(45))
        move()
        waitFor("segue gravando") { points() == 1 }
        assertFalse(shadowOf(service).isStoppedBySelf)
    }

    /** O Android matou o aplicativo e devolveu o pedido: o prazo é o que já corria. */
    @Test fun aRecreatedServiceDoesNotGainANewDeadline() {
        runBlocking {
            db.deviceState().put(DeviceStateEntity(EntregasDatabase.KEY_ACTIVE_TRIP, "T-1", 1L))
        }
        TripLocationService.start(app, "T-1")
        val service = deliver(shadowOf(app).nextStartedService, Service.START_FLAG_REDELIVERY)
        waitFor("começa pausado") { title() == TripNotification.PAUSED_TEXT }
        assertNoNewPoint()
        online = true
        pass(Duration.ofSeconds(20))
        waitFor("a loja confirmou") { title() == TripNotification.TEXT }
        move()
        waitFor("grava") { points() == 1 }
        assertFalse(shadowOf(service).isStoppedBySelf)
    }

    @Test fun losingThePermissionOnTheRoadStopsInsteadOfCrashing() {
        val service = start()
        shadowOf(app).denyPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        pass(Duration.ofSeconds(20))
        waitFor("parou") { shadowOf(service).isStoppedBySelf }
        assertNoNewPoint()
    }

    /** Pedido que chega com o aplicativo atrás: o Android recusa, e ninguém perde a tela. */
    @Test fun aRefusedStartLeavesANoticeInsteadOfCrashing() {
        val service = Robolectric.buildService(TripLocationService::class.java).create().get()
        services += service
        mockkStatic(ServiceCompat::class)
        every { ServiceCompat.startForeground(any(), any(), any(), any()) } throws IllegalStateException("de trás não pode")
        TripLocationService.start(app, "T-1")
        service.onStartCommand(shadowOf(app).nextStartedService, 0, 1)
        assertTrue(shadowOf(service).isStoppedBySelf)
        assertNotNull(notifications.getNotification(EntregasNotices.LOCATION_PAUSED_ID))
    }
}
