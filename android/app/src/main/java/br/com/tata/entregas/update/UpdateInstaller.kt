package br.com.tata.entregas.update

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import androidx.core.content.IntentCompat
import br.com.tata.entregas.notify.EntregasNotices
import br.com.tata.entregas.ui.AppVisibility
import java.io.File
import java.io.IOException

/** Entrega o APK ao Android. Quem instala, e quem pode dizer não, é ele. */
internal object UpdateInstaller {

    /** Do Android 12 em diante um aplicativo pode atualizar a si mesmo sem perguntar. */
    val canBeSilent: Boolean get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

    /** ...desde que o motoboy tenha ligado, uma vez, "Permitir desta fonte" para ele. */
    fun isSilent(context: Context): Boolean =
        canBeSilent && context.packageManager.canRequestPackageInstalls()

    fun install(context: Context, apk: File, silent: Boolean): Boolean {
        val installer = context.packageManager.packageInstaller
        // Tentativa que ficou pela metade não segura espaço nem confunde a nova.
        installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }
        return try {
            val id = installer.createSession(sessionParams(context, apk.length(), silent))
            installer.openSession(id).use { session ->
                session.openWrite("entregas.apk", 0, apk.length()).use { out ->
                    apk.inputStream().use { it.copyTo(out) }
                    session.fsync(out)
                }
                session.commit(resultIntent(context, id).intentSender)
            }
            true
        } catch (_: IOException) {
            false
        } catch (_: SecurityException) {
            false
        } catch (_: IllegalStateException) {
            false
        }
    }

    internal fun sessionParams(context: Context, size: Long, silent: Boolean) =
        PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(size)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                setRequireUserAction(
                    if (silent) PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED
                    else PackageInstaller.SessionParams.USER_ACTION_REQUIRED,
                )
            }
        }

    private fun resultIntent(context: Context, sessionId: Int): PendingIntent = PendingIntent.getBroadcast(
        context,
        sessionId,
        Intent(context, InstallResultReceiver::class.java),
        // Mutável porque é o Android que escreve o resultado dentro dele.
        PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0,
    )
}

/**
 * O que o Android respondeu. Instalou: o aplicativo já é outro e isto nem roda.
 * Quer a confirmação do motoboy: abre a tela do sistema se o aplicativo está à
 * vista, senão deixa um aviso. Recusou: a próxima tentativa espera, e o
 * aplicativo de agora continua funcionando.
 *
 * Não exportado: só o Android, pelo PendingIntent daqui, chega neste receptor.
 */
class InstallResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) return
        val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java) ?: return
        confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (AppVisibility.visible) {
            context.startActivity(confirm)
        } else {
            EntregasNotices.updateReady(
                context,
                PendingIntent.getActivity(
                    context,
                    3,
                    confirm,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                ),
            )
        }
    }
}
