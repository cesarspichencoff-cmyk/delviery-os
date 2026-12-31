package br.com.tata.entregas.update

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import br.com.tata.entregas.R
import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.location.GateBlock
import br.com.tata.entregas.location.GateSnapshot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * As duas perguntas da atualização, com o aplicativo à vista.
 *
 * Nunca em viagem, e nunca antes de o celular estar pronto para trabalhar: o
 * termo e a permissão de localização vêm primeiro, uma coisa de cada vez.
 */
internal class UpdatePrompts(private val activity: AppCompatActivity, private val db: EntregasDatabase) {
    private var open: AlertDialog? = null
    private var installOffered = false

    suspend fun offer() {
        if (open != null || hasActiveTrip(db) || !phoneIsReady()) return
        val silent = UpdateInstaller.isSilent(activity)
        if (!silent && UpdateInstaller.canBeSilent && mayAskPermission()) {
            askPermission()
            return
        }
        if (installOffered) return
        val apk = withContext(Dispatchers.IO) { UpdateFiles.ready(activity) } ?: return
        // Onde o Android instala sozinho não há o que perguntar: acontece com o
        // aplicativo fechado. Se ele já recusou assim, o toque é pedido aqui.
        if (silent && !UpdateAttempts.of(db, UpdateFiles.versionOf(apk) ?: return).needsTouch) return
        installOffered = true
        show(
            AlertDialog.Builder(activity)
                .setTitle(R.string.update_ready_title)
                .setMessage(R.string.update_ready_message)
                .setNegativeButton(R.string.update_later, null)
                .setPositiveButton(R.string.update_install) { _, _ ->
                    Thread { UpdateInstaller.install(activity.applicationContext, apk, silent = false) }.start()
                },
        )
    }

    fun dismiss() {
        open?.dismiss()
        open = null
    }

    private suspend fun phoneIsReady(): Boolean =
        GateSnapshot.evaluate(activity, db, null).blocks.all { it == GateBlock.NO_ACTIVE_TRIP }

    /** No máximo três vezes, uma por semana. Quem não quer, instala com um toque. */
    private suspend fun mayAskPermission(): Boolean {
        val asked = db.deviceState().get(KEY_ASKED)?.split('|')?.mapNotNull { it.toLongOrNull() }.orEmpty()
        val nowMs = System.currentTimeMillis()
        val count = asked.getOrElse(0) { 0L }
        if (count >= 3 || nowMs - asked.getOrElse(1) { 0L } < WEEK_MS) return false
        db.deviceState().put(DeviceStateEntity(KEY_ASKED, "${count + 1}|$nowMs", nowMs))
        return true
    }

    private fun askPermission() = show(
        AlertDialog.Builder(activity)
            .setTitle(R.string.update_permission_title)
            .setMessage(R.string.update_permission_message)
            .setNegativeButton(R.string.update_later, null)
            .setPositiveButton(R.string.update_permission_open) { _, _ ->
                try {
                    activity.startActivity(
                        Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.fromParts("package", activity.packageName, null),
                        ),
                    )
                } catch (_: ActivityNotFoundException) {
                    // Aparelho sem essa tela: a atualização segue por toque.
                }
            },
    )

    private fun show(builder: AlertDialog.Builder) {
        if (activity.isFinishing || activity.isDestroyed) return
        open = builder.setOnDismissListener { open = null }.show()
    }

    private companion object {
        const val KEY_ASKED = "app_update_permission_asked"
        const val WEEK_MS = 7L * 24L * 60L * 60L * 1000L
    }
}
