package br.com.tata.entregas.location

import androidx.room.withTransaction
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.data.GpsPointEntity

/**
 * Decisão pura: um ponto só pode ser exibido como atual depois que o Room
 * confirmou uma nova linha E a identidade da viagem ainda é a mesma.
 *
 * Uma duplicata (-1L), inserção sem identidade (0L) ou sessão já encerrada
 * não autoriza nova publicação. Localização mock tampouco pode aparecer como real. Falhas do Room devem propagar como erro;
 * nunca são convertidas em confirmação fictícia.
 */
internal object DurableLocationPublication {
    fun mayPublish(insertedRowId: Long, sameActiveSession: Boolean, isMock: Boolean = false): Boolean =
        insertedRowId > 0L && sameActiveSession && !isMock

    /**
     * Grava o ponto, a não ser que o motoboy já tenha dito não.
     *
     * A pergunta e a escrita são uma transação só: depois da retirada da
     * autorização, ou do "Encerrar localização", nem o ponto que já estava a
     * caminho entra na fila. Recusado devolve -1, como o repetido.
     */
    suspend fun store(db: EntregasDatabase, point: GpsPointEntity, nowMs: Long): Long = db.withTransaction {
        if (ConsentWithdrawal.isWithdrawn(db) || TripLocalEnd.isEnded(db, point.tripId)) -1L
        else db.insertGpsSequenced(point, nowMs)
    }
}
