package br.com.tata.entregas.notify

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import br.com.tata.entregas.R
import br.com.tata.entregas.ui.MainActivity

/**
 * Os dois avisos que pedem a mão do motoboy. Aparecem na tela de bloqueio,
 * então valem as mesmas regras da notificação da viagem: nenhum endereço,
 * cliente ou valor — por isso o texto é fixo e não recebe parâmetro.
 */
object EntregasNotices {
    const val CHANNEL_ID = "entregas_aviso"
    const val LOCATION_PAUSED_ID = 4202
    const val UPDATE_READY_ID = 4203

    /** A captura parou sozinha com viagem aberta: só abrir o aplicativo resolve. */
    fun locationPaused(context: Context) = show(
        context,
        LOCATION_PAUSED_ID,
        R.string.notice_location_paused,
        PendingIntent.getActivity(
            context,
            2,
            Intent(context, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        ),
    )

    fun updateReady(context: Context, open: PendingIntent) =
        show(context, UPDATE_READY_ID, R.string.notice_update_ready, open)

    fun clear(context: Context, id: Int) {
        context.getSystemService(NotificationManager::class.java)?.cancel(id)
    }

    private fun show(context: Context, id: Int, text: Int, open: PendingIntent) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.notice_channel_name),
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = context.getString(R.string.notice_channel_description) },
        )
        manager.notify(
            id,
            NotificationCompat.Builder(context, CHANNEL_ID)
                .setContentTitle(context.getString(R.string.app_name))
                .setContentText(context.getString(text))
                .setSmallIcon(R.drawable.ic_stat_entregas)
                .setContentIntent(open)
                .setAutoCancel(true)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .build(),
        )
    }
}
