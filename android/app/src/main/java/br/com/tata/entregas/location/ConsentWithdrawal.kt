package br.com.tata.entregas.location

import androidx.room.withTransaction
import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import org.json.JSONObject
import java.security.MessageDigest
import java.time.Instant
import kotlin.coroutines.cancellation.CancellationException

/**
 * Retirada da autorização de localização, guardada neste aparelho.
 *
 * Quem bloqueia é a PRESENÇA do registro, não a confirmação da loja: a partir
 * do toque nenhum ponto novo entra na fila, com ou sem internet. A loja
 * confirma depois, e a confirmação só completa o registro — nunca libera.
 *
 * Nada neste arquivo apaga um registro. Hoje não existe, nem no servidor,
 * caminho para desfazer uma retirada; inventar um aqui religaria a localização
 * de quem disse não.
 */
object ConsentWithdrawal {

    private const val LOCAL_REQUEST = "local_request"
    private const val REMOTE_AUTHORITY = "remote_authority"
    private val ID = Regex("^[A-Za-z0-9_.:-]{1,128}$")

    data class Record(
        /** Vazio quando o aparelho ainda não conhecia o motoboy no momento do toque. */
        val riderId: String,
        val deviceId: String,
        val confirmed: Boolean,
        val origin: String,
    )

    /** Registro ilegível também bloqueia: na dúvida, a localização fica desligada. */
    suspend fun isWithdrawn(db: EntregasDatabase): Boolean =
        db.deviceState().get(EntregasDatabase.KEY_CONSENT_WITHDRAWAL) != null

    suspend fun read(db: EntregasDatabase): Record? {
        val raw = db.deviceState().get(EntregasDatabase.KEY_CONSENT_WITHDRAWAL) ?: return null
        val o = runCatching { JSONObject(raw) }.getOrNull() ?: return null
        return Record(
            riderId = if (o.isNull("rider")) "" else o.optString("rider", "").trim(),
            deviceId = o.optString("device", "").trim(),
            confirmed = o.optBoolean("confirmed", false),
            origin = o.optString("origin", LOCAL_REQUEST),
        )
    }

    /**
     * O motoboy retirou a autorização neste aparelho. `true` só com o registro
     * gravado: a tela não pode dizer "bloqueado" sem isto.
     */
    suspend fun request(db: EntregasDatabase, nowMs: Long): Boolean = try {
        val deviceId = DeviceId.ensure(db)
        db.withTransaction {
            if (!isWithdrawn(db)) {
                val rider = db.deviceState().get(EntregasDatabase.KEY_RIDER_ID).orEmpty()
                write(db, Record(rider, deviceId, confirmed = false, origin = LOCAL_REQUEST), null, nowMs)
            }
            db.deviceState().clear(EntregasDatabase.KEY_ACTIVE_TRIP)
        }
        true
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        false
    }

    /** Pedido que a loja ainda não confirmou; `null` quando não há o que enviar. */
    suspend fun pendingToSend(db: EntregasDatabase): Record? {
        val record = read(db) ?: return null
        if (record.confirmed) return null
        val rider = record.riderId.ifBlank { db.deviceState().get(EntregasDatabase.KEY_RIDER_ID).orEmpty() }
        return if (rider.isBlank()) null else record.copy(riderId = rider)
    }

    /**
     * A loja diz que a autorização deste motoboy está retirada: é a confirmação
     * do pedido feito aqui, ou uma retirada registrada por outro caminho.
     *
     * Só vale recibo deste motoboy e deste aparelho. Recibo que não confere não
     * muda nada — nem bloqueia, nem confirma.
     */
    suspend fun applyReceipt(
        db: EntregasDatabase,
        receipt: JSONObject,
        reportedDeviceId: String?,
        nowMs: Long,
    ): Boolean = db.withTransaction {
        val rider = db.deviceState().get(EntregasDatabase.KEY_RIDER_ID).orEmpty()
        val device = db.deviceState().get(EntregasDatabase.KEY_DEVICE_ID).orEmpty()
        val known = read(db)
        val valid = rider.isNotBlank() && device.isNotBlank() &&
            (reportedDeviceId == null || reportedDeviceId == device) &&
            isValidReceipt(receipt, rider, RiderUnit.current(db, rider)) &&
            (known == null || known.deviceId == device && (known.riderId.isBlank() || known.riderId == rider))
        if (valid && known?.confirmed != true) {
            write(
                db,
                Record(rider, device, confirmed = true, origin = known?.origin ?: REMOTE_AUTHORITY),
                receipt,
                nowMs,
            )
        }
        if (valid) db.deviceState().clear(EntregasDatabase.KEY_ACTIVE_TRIP)
        valid
    }

    /**
     * O mesmo identificador que `withdrawalId` calcula em `location-withdrawal.ts`.
     * `null` para unidade ou motoboy fora do formato que a loja aceita.
     */
    internal fun withdrawalId(unitId: String, riderId: String): String? =
        if (!ID.matches(unitId) || !ID.matches(riderId)) null
        else sha256Hex("[\"location-withdrawal@1\",\"$unitId\",\"$riderId\"]")

    internal fun isValidReceipt(receipt: JSONObject, riderId: String, unitId: String?): Boolean {
        val unit = receipt.optString("unit_id", "")
        val id = withdrawalId(unit, riderId) ?: return false
        return receipt.opt("ok") == true &&
            receipt.opt("capture") == false &&
            (unitId == null || unit == unitId) &&
            receipt.optString("rider_id", "") == riderId &&
            receipt.optString("withdrawal_id", "") == id &&
            runCatching { Instant.parse(receipt.optString("recorded_at", "")) }.isSuccess
    }

    private suspend fun write(db: EntregasDatabase, record: Record, receipt: JSONObject?, nowMs: Long) {
        val json = JSONObject()
            .put("rider", record.riderId)
            .put("device", record.deviceId)
            .put("confirmed", record.confirmed)
            .put("receipt", receipt ?: JSONObject.NULL)
            .put("origin", record.origin)
        db.deviceState().put(
            DeviceStateEntity(EntregasDatabase.KEY_CONSENT_WITHDRAWAL, json.toString(), nowMs),
        )
    }
}

internal fun sha256Hex(text: String): String =
    MessageDigest.getInstance("SHA-256")
        .digest(text.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
