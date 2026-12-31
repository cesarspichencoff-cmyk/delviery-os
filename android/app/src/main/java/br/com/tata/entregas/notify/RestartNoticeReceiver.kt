package br.com.tata.entregas.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.sync.SyncScheduler
import br.com.tata.entregas.update.UpdateScheduler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Celular reiniciado, ou aplicativo atualizado, com viagem aberta.
 *
 * O Android não deixa um serviço de localização subir de trás: o GPS só volta
 * com o aplicativo aberto. Sem este aviso a viagem seguiria sem ponto nenhum e
 * ninguém saberia. Sem viagem aberta, silêncio.
 */
class RestartNoticeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != Intent.ACTION_MY_PACKAGE_REPLACED
        ) return
        val app = context.applicationContext
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
                    EntregasNotices.clear(app, EntregasNotices.UPDATE_READY_ID)
                    // A fila e a próxima atualização não esperam alguém abrir o app.
                    SyncScheduler.ensurePeriodic(app)
                    UpdateScheduler.ensurePeriodic(app)
                }
                val trip = EntregasDatabase.get(app).deviceState().get(EntregasDatabase.KEY_ACTIVE_TRIP)
                if (!trip.isNullOrBlank()) EntregasNotices.locationPaused(app)
            } finally {
                pending.finish()
            }
        }
    }
}
