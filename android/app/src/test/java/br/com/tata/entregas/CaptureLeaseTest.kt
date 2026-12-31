package br.com.tata.entregas

import br.com.tata.entregas.location.CaptureLease
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** O prazo da captura sem a loja confirmar: quando vence, e o que não o estica. */
class CaptureLeaseTest {
    private val minute = 60_000L
    private val start = CaptureLease.Clock(nowMs = 1_800_000_000_000L, elapsedMs = 90 * minute)
    private val stored = "v1|${start.nowMs}|${start.elapsedMs}|${30 * minute}"

    /** `wallShift`: quanto o relógio de parede foi mexido desde o início. */
    private fun after(ms: Long, wallShift: Long = 0L) =
        CaptureLease.Clock(start.nowMs + ms + wallShift, start.elapsedMs + ms)

    @Test fun expiresExactlyAtTheEnd() {
        assertTrue(CaptureLease.isValid(stored, after(0)))
        assertTrue(CaptureLease.isValid(stored, after(30 * minute - 1)))
        assertFalse(CaptureLease.isValid(stored, after(30 * minute)))
    }

    @Test fun changingTheClockDoesNotStretchIt() {
        assertFalse(CaptureLease.isValid(stored, after(40 * minute, wallShift = -20 * minute)))
        assertFalse(CaptureLease.isValid(stored, after(minute, wallShift = 60 * minute)))
        // Acerto automático de poucos segundos não pausa a captura.
        assertTrue(CaptureLease.isValid(stored, after(minute, wallShift = 30_000L)))
    }

    @Test fun aRebootedPhoneAsksTheStoreAgain() {
        assertFalse(CaptureLease.isValid(stored, CaptureLease.Clock(start.nowMs + 5 * minute, minute)))
    }

    @Test fun anUnreadableOrAbsurdRecordIsNotALease() {
        listOf(
            null, "", "v1", "v2|1|1|60000", "v1|a|b|c",
            "v1|${start.nowMs}|${start.elapsedMs}|0",
            "v1|${start.nowMs}|${start.elapsedMs}|${CaptureLease.MAX_MS + 1}",
        ).forEach { assertFalse("$it", CaptureLease.isValid(it, after(0))) }
    }
}
