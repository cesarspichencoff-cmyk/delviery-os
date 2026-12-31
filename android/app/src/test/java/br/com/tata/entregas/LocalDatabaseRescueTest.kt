package br.com.tata.entregas

import android.database.sqlite.SQLiteDatabase
import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.data.GpsPointEntity
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/**
 * Instalar por cima de uma versão cujo banco não é igual: a identidade que a loja
 * autorizou e a fila de GPS continuam no celular, e o aplicativo abre.
 */
@RunWith(RobolectricTestRunner::class)
class LocalDatabaseRescueTest {
    private val app get() = RuntimeEnvironment.getApplication()
    private val file get() = app.getDatabasePath(EntregasDatabase.FILE_NAME)
    private val kept get() = file.parentFile!!.listFiles().orEmpty().filter { ".anterior-" in it.name }

    /** Um terço não cabe em texto curto: se passasse por texto, mudaria. */
    private val latitude = 1.0 / 3.0

    private fun usedPhone() = runBlocking {
        EntregasDatabase.open(app).apply {
            deviceState().put(DeviceStateEntity(EntregasDatabase.KEY_DEVICE_ID, "dev-autorizado", 1L))
            insertGpsSequenced(
                GpsPointEntity(
                    pointId = "p1", idempotencyKey = "k1", tripId = "T-1", deviceId = "dev-autorizado",
                    latitude = latitude, longitude = 0.0, accuracyM = 5.0, speedMps = null, headingDeg = null,
                    altitudeM = null, occurredAt = "2026-11-08T12:30:00Z", elapsedRealtimeNanos = 1L,
                    provider = "fixture", isMock = false, capturedOffline = true, sequenceLocal = 0L,
                    syncState = "pending", attempts = 0, lastError = null, createdAtMs = 1L,
                ),
                1L,
            )
            close()
        }
        Unit
    }

    private fun changeStructure(vararg sql: String) =
        SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READWRITE).use { old ->
            sql.forEach(old::execSQL)
        }

    private fun assertNothingWasLost() = runBlocking {
        val db = EntregasDatabase.open(app)
        assertEquals("dev-autorizado", db.deviceState().get(EntregasDatabase.KEY_DEVICE_ID))
        val point = db.gpsPoints().nextBatch(10).single()
        assertEquals("p1", point.pointId)
        assertEquals(latitude, point.latitude, 0.0)
        assertEquals(1L, point.sequenceLocal)
        db.close()
    }

    @Test fun theSameStructureOpensAsItIs() {
        usedPhone()
        assertNothingWasLost()
        assertTrue(kept.isEmpty())
    }

    @Test fun anotherStructureKeepsTheIdentityAndTheQueue() {
        usedPhone()
        changeStructure(
            "ALTER TABLE gps_point ADD COLUMN outra_coluna TEXT",
            "CREATE TABLE outra_tabela (x INTEGER)",
            "UPDATE room_master_table SET identity_hash = 'outra'",
        )
        assertNothingWasLost()
        assertTrue("o arquivo antigo fica ao lado", kept.any { it.length() > 0L })
        val files = kept.size
        assertNothingWasLost()
        assertEquals("a segunda abertura já é a normal", files, kept.size)
    }

    @Test fun anotherVersionNumberKeepsThemToo() {
        usedPhone()
        changeStructure("PRAGMA user_version = 7")
        assertNothingWasLost()
        assertTrue(kept.isNotEmpty())
    }
}
