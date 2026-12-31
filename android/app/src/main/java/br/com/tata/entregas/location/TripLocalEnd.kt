package br.com.tata.entregas.location

import androidx.room.withTransaction
import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.sync.OperationalEventRecorder
import org.json.JSONObject
import java.time.Instant

/**
 * "Encerrar localização", o botão da notificação.
 *
 * Existe para o motoboy desligar o GPS desta viagem com o celular na mão, sem
 * internet e sem abrir o aplicativo. Vale para UMA viagem e não a encerra na
 * loja: quem encerra viagem é o domínio. O que ele deixa é uma ocorrência na
 * fila, na mesma transação — parada sem registro não existe.
 *
 * Só a mão do motoboy desfaz o que a mão dele fez: [undo] atende o botão
 * "Ligar a localização de novo", e também fica registrado.
 */
object TripLocalEnd {
    private const val PREFIX = "trip_local_end:"
    const val ENDED = "localizacao_encerrada_no_aparelho"
    const val RESUMED = "localizacao_religada_no_aparelho"

    suspend fun isEnded(db: EntregasDatabase, tripId: String?): Boolean =
        !tripId.isNullOrBlank() && db.deviceState().get(PREFIX + tripId) != null

    /** Idempotente: o segundo toque não muda o horário nem repete a ocorrência. */
    suspend fun end(db: EntregasDatabase, tripId: String, nowMs: Long) = db.withTransaction {
        if (isEnded(db, tripId)) return@withTransaction
        db.deviceState().put(DeviceStateEntity(PREFIX + tripId, nowMs.toString(), nowMs))
        if (db.deviceState().get(EntregasDatabase.KEY_ACTIVE_TRIP) == tripId) {
            db.deviceState().clear(EntregasDatabase.KEY_ACTIVE_TRIP)
        }
        CaptureLease.clear(db, tripId)
        report(db, tripId, ENDED, "Motoboy encerrou a localização no aparelho.", nowMs)
    }

    suspend fun undo(db: EntregasDatabase, tripId: String, nowMs: Long) = db.withTransaction {
        if (!isEnded(db, tripId)) return@withTransaction
        db.deviceState().clear(PREFIX + tripId)
        report(db, tripId, RESUMED, "Motoboy ligou a localização de novo no aparelho.", nowMs)
    }

    private suspend fun report(db: EntregasDatabase, tripId: String, type: String, text: String, nowMs: Long) {
        val rider = db.deviceState().get(EntregasDatabase.KEY_RIDER_ID) ?: return
        val unit = RiderUnit.current(db, rider) ?: return
        val id = "gpslocal-" + sha256Hex("$type|$tripId|$nowMs").take(32)
        val command = JSONObject()
            .put("type", "CreateOccurrence")
            .put("command_id", id)
            .put("occurrence_id", id)
            .put("occurrence_type", type)
            .put("report", text)
            .put("blocks_availability", false)
            .put("related_trip_id", tripId)
            .put("occurred_at", Instant.ofEpochMilli(nowMs).toString())
            .put("unit_id", unit)
            .put("actor", JSONObject().put("actor_id", rider).put("role", "motoboy_interno"))
        val event = JSONObject().put("event_id", id).put("idempotency_key", id).put("command", command)
        OperationalEventRecorder.record(db, event.toString(), nowMs)
    }
}
