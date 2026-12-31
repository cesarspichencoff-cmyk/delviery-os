package br.com.tata.entregas.location

import android.os.SystemClock
import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import kotlin.math.abs

/**
 * Por quanto tempo a captura segue sem a loja confirmar que a viagem continua.
 *
 * Sem prazo, uma viagem encerrada na loja enquanto o celular estava sem
 * internet deixaria o GPS ligado até alguém abrir o aplicativo. Vencer o prazo
 * PAUSA; não encerra. Quando a loja volta a confirmar, a captura volta sozinha.
 */
object CaptureLease {
    const val DEFAULT_MS = 30L * 60_000L
    const val MIN_MS = 5L * 60_000L
    const val MAX_MS = 2L * 60L * 60_000L

    /** Pausada por mais do que isto, a captura para e o celular avisa. */
    const val PAUSE_LIMIT_MS = 2L * 60L * 60_000L

    private const val PREFIX = "capture_lease:"
    private const val VERSION = "v1"
    private const val CLOCK_TOLERANCE_MS = 60_000L

    /** Os dois relógios, lidos juntos: o de parede e o que só anda com o aparelho ligado. */
    data class Clock(val nowMs: Long, val elapsedMs: Long) {
        companion object {
            fun read() = Clock(System.currentTimeMillis(), SystemClock.elapsedRealtime())
        }
    }

    suspend fun renew(db: EntregasDatabase, tripId: String, clock: Clock, durationMs: Long) {
        val duration = durationMs.coerceIn(MIN_MS, MAX_MS)
        db.deviceState().put(
            DeviceStateEntity(PREFIX + tripId, "$VERSION|${clock.nowMs}|${clock.elapsedMs}|$duration", clock.nowMs),
        )
    }

    suspend fun isValid(db: EntregasDatabase, tripId: String, clock: Clock): Boolean =
        isValid(db.deviceState().get(PREFIX + tripId), clock)

    suspend fun clear(db: EntregasDatabase, tripId: String) = db.deviceState().clear(PREFIX + tripId)

    internal fun isValid(raw: String?, clock: Clock): Boolean {
        val parts = raw?.split('|') ?: return false
        if (parts.size != 4 || parts[0] != VERSION) return false
        val at = parts[1].toLongOrNull() ?: return false
        val up = parts[2].toLongOrNull() ?: return false
        val duration = parts[3].toLongOrNull()?.takeIf { it in 1..MAX_MS } ?: return false
        val elapsed = clock.elapsedMs - up
        // Aparelho reiniciado: o relógio de atividade voltou, ou não bate com o de parede.
        if (elapsed < 0 || abs((clock.nowMs - at) - elapsed) > CLOCK_TOLERANCE_MS) return false
        return elapsed < duration
    }
}
