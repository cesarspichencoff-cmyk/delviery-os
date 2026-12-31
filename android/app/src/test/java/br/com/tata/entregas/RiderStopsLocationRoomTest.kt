package br.com.tata.entregas

import androidx.room.Room
import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.data.GpsPointEntity
import br.com.tata.entregas.data.TermAckEntity
import br.com.tata.entregas.location.ConsentWithdrawal
import br.com.tata.entregas.location.DurableLocationPublication
import br.com.tata.entregas.location.TripLocalEnd
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/** Os dois "não" do motoboy, com o banco Room de verdade: retirar a autorização e encerrar a viagem. */
@RunWith(RobolectricTestRunner::class)
class RiderStopsLocationRoomTest {
    private lateinit var db: EntregasDatabase

    @Before fun setup() = runBlocking {
        db = Room.inMemoryDatabaseBuilder(RuntimeEnvironment.getApplication(), EntregasDatabase::class.java).build()
        put(EntregasDatabase.KEY_RIDER_ID, "actor-fixture")
        put(EntregasDatabase.KEY_DEVICE_ID, "device-fixture")
        put(EntregasDatabase.KEY_ACTIVE_TRIP, "T-1")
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

    @After fun close() = db.close()

    private suspend fun put(key: String, value: String) = db.deviceState().put(DeviceStateEntity(key, value, 1L))
    private suspend fun activeTrip() = db.deviceState().get(EntregasDatabase.KEY_ACTIVE_TRIP)

    private fun point(id: String, trip: String) = GpsPointEntity(
        pointId = id, idempotencyKey = "key-$id", tripId = trip, deviceId = "device-fixture",
        latitude = 0.0, longitude = 0.0, accuracyM = 5.0, speedMps = null, headingDeg = null, altitudeM = null,
        occurredAt = "2026-11-08T12:30:00Z", elapsedRealtimeNanos = 1L, provider = "fixture", isMock = false,
        capturedOffline = true, sequenceLocal = 0L, syncState = "pending", attempts = 0, lastError = null,
        createdAtMs = 1L,
    )

    private fun receipt(change: JSONObject.() -> Unit = {}) = JSONObject()
        .put("ok", true).put("capture", false).put("unit_id", "ITAIM").put("rider_id", "actor-fixture")
        .put("withdrawal_id", ID_ON_THE_SERVER).put("recorded_at", "2026-11-08T12:31:00.000Z")
        .apply(change)

    @Test fun theWithdrawalBlocksAtOnceAndOnlyTheStoreConfirmsIt() = runBlocking {
        assertTrue(ConsentWithdrawal.request(db, 1_000L))
        assertTrue(ConsentWithdrawal.isWithdrawn(db))
        assertNull(activeTrip())
        assertEquals("actor-fixture", ConsentWithdrawal.pendingToSend(db)?.riderId)

        assertTrue(ConsentWithdrawal.applyReceipt(db, receipt(), reportedDeviceId = null, nowMs = 2_000L))
        assertEquals(true, ConsentWithdrawal.read(db)?.confirmed)
        assertNull(ConsentWithdrawal.pendingToSend(db))
        // Tocar de novo não transforma o confirmado em pedido outra vez.
        assertTrue(ConsentWithdrawal.request(db, 3_000L))
        assertNull(ConsentWithdrawal.pendingToSend(db))
    }

    @Test fun theIdentifierIsTheOneTheServerCalculates() {
        assertEquals(ID_ON_THE_SERVER, ConsentWithdrawal.withdrawalId("ITAIM", "actor-fixture"))
        assertNull(ConsentWithdrawal.withdrawalId("ITAIM", "com espaço"))
        assertNull(ConsentWithdrawal.withdrawalId("", "actor-fixture"))
    }

    @Test fun aReceiptThatIsNotForThisRiderAndPhoneChangesNothing() = runBlocking {
        val wrong = listOf<JSONObject.() -> Unit>(
            { put("rider_id", "outro") }, { put("unit_id", "MOOCA") }, { put("capture", true) },
            { put("ok", false) }, { put("withdrawal_id", "0".repeat(64)) }, { put("recorded_at", "ontem") },
        )
        wrong.forEach { assertFalse(ConsentWithdrawal.applyReceipt(db, receipt(it), "device-fixture", 1L)) }
        assertFalse(ConsentWithdrawal.applyReceipt(db, receipt(), "outro-aparelho", 1L))
        assertFalse(ConsentWithdrawal.isWithdrawn(db))
        assertEquals("T-1", activeTrip())
    }

    @Test fun anUnreadableRecordStillBlocks() = runBlocking {
        put(EntregasDatabase.KEY_CONSENT_WITHDRAWAL, "ilegível")
        assertTrue(ConsentWithdrawal.isWithdrawn(db))
        assertEquals(-1L, DurableLocationPublication.store(db, point("p", "T-1"), 1L))
    }

    @Test fun aRequestMadeBeforeThePhoneKnowsTheRiderIsSentWhenItDoes() = runBlocking {
        db.deviceState().clear(EntregasDatabase.KEY_RIDER_ID)
        assertTrue(ConsentWithdrawal.request(db, 1L))
        assertNull(ConsentWithdrawal.pendingToSend(db))
        put(EntregasDatabase.KEY_RIDER_ID, "actor-fixture")
        assertEquals("actor-fixture", ConsentWithdrawal.pendingToSend(db)?.riderId)
    }

    @Test fun noPointEntersTheQueueAfterEitherNo() = runBlocking {
        assertTrue(DurableLocationPublication.store(db, point("a", "T-1"), 1L) > 0L)
        TripLocalEnd.end(db, "T-1", 2L)
        assertEquals(-1L, DurableLocationPublication.store(db, point("b", "T-1"), 3L))
        assertTrue("outra viagem não foi encerrada", DurableLocationPublication.store(db, point("c", "T-2"), 4L) > 0L)
        ConsentWithdrawal.request(db, 5L)
        assertEquals(-1L, DurableLocationPublication.store(db, point("d", "T-2"), 6L))
        assertEquals(2, db.gpsPoints().pendingCount())
    }

    @Test fun endingTheTripLocationIsRecordedOnceAndOnlyTheRiderUndoesIt() = runBlocking {
        TripLocalEnd.end(db, "T-1", 5_000L)
        TripLocalEnd.end(db, "T-1", 9_000L)
        assertTrue(TripLocalEnd.isEnded(db, "T-1"))
        assertNull(activeTrip())
        val command = JSONObject(db.outbox().nextBatch(10).single().payload)
        assertEquals("CreateOccurrence", command.getString("type"))
        assertEquals("T-1", command.getString("related_trip_id"))
        assertEquals("ITAIM", command.getString("unit_id"))
        assertEquals("1970-01-01T00:00:05Z", command.getString("occurred_at"))
        assertEquals("actor-fixture", command.getJSONObject("actor").getString("actor_id"))

        TripLocalEnd.undo(db, "T-1", 12_000L)
        TripLocalEnd.undo(db, "T-1", 13_000L)
        assertFalse(TripLocalEnd.isEnded(db, "T-1"))
        TripLocalEnd.end(db, "T-1", 20_000L)
        val events = db.outbox().nextBatch(10)
        assertEquals(
            listOf(TripLocalEnd.ENDED, TripLocalEnd.RESUMED, TripLocalEnd.ENDED),
            events.map { JSONObject(it.payload).getString("occurrence_type") },
        )
        assertEquals("cada toque é um fato", 3, events.map { it.eventId }.toSet().size)
    }

    @Test fun anOldNotificationDoesNotTouchTheTripOfNow() = runBlocking {
        put(EntregasDatabase.KEY_ACTIVE_TRIP, "T-2")
        TripLocalEnd.end(db, "T-1", 1L)
        assertEquals("T-2", activeTrip())
        assertFalse(TripLocalEnd.isEnded(db, "T-2"))
    }

    private companion object {
        /** `withdrawalId("ITAIM","actor-fixture")` de `location-withdrawal.ts`. */
        const val ID_ON_THE_SERVER = "b7d13d04c3d478b95e4a428656e31579644ab3f0fec43427bc246b8e00ee0466"
    }
}
