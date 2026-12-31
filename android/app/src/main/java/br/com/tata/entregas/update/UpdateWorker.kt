package br.com.tata.entregas.update

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import br.com.tata.entregas.BuildConfig
import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.notify.EntregasNotices
import br.com.tata.entregas.ui.AppVisibility
import br.com.tata.entregas.ui.MainActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/** Viagem aberta neste aparelho: nada de atualizar, nem de perguntar. */
internal suspend fun hasActiveTrip(db: EntregasDatabase): Boolean =
    !db.deviceState().get(EntregasDatabase.KEY_ACTIVE_TRIP).isNullOrBlank()

/**
 * As tentativas da MESMA versão. Instalada, a versão muda e isto perde o efeito;
 * recusada, a espera cresce até um dia — o aparelho não fica insistindo.
 */
internal class UpdateAttempts private constructor(private val versionCode: Long, val count: Long, private val lastMs: Long) {

    fun mayTry(nowMs: Long): Boolean {
        val since = nowMs - lastMs
        return count == 0L || since < 0 || since >= (STEP_MS * count).coerceIn(STEP_MS, MAX_WAIT_MS)
    }

    /** Duas recusas seguidas: daí em diante quem instala é o motoboy, com um toque. */
    val needsTouch: Boolean get() = count >= 2

    suspend fun record(db: EntregasDatabase, nowMs: Long) =
        db.deviceState().put(DeviceStateEntity(KEY, "$versionCode|${count + 1}|$nowMs", nowMs))

    companion object {
        private const val KEY = "app_update_attempt"
        private const val STEP_MS = 6L * 60L * 60L * 1000L
        private const val MAX_WAIT_MS = 24L * 60L * 60L * 1000L

        suspend fun of(db: EntregasDatabase, versionCode: Long) = parse(db.deviceState().get(KEY), versionCode)

        fun parse(raw: String?, versionCode: Long): UpdateAttempts {
            val parts = raw?.split('|')?.mapNotNull { it.toLongOrNull() }.orEmpty()
            return if (parts.size == 3 && parts[0] == versionCode) UpdateAttempts(versionCode, parts[1], parts[2])
            else UpdateAttempts(versionCode, 0L, 0L)
        }
    }
}

/**
 * O aplicativo se atualiza sozinho: descobre a versão da loja, baixa, confere e
 * entrega ao Android — sempre fora de viagem e com o aplicativo fechado.
 *
 * A tela do motoboy já se atualizava, porque vem da loja. O que não chegava aos
 * celulares era o programa: GPS, notificação e permissões.
 */
class UpdateWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    /** A checagem periódica e a de quando o aplicativo fecha não baixam por cima uma da outra. */
    override suspend fun doWork(): Result = turn.withLock { update() }

    private suspend fun update(): Result {
        val context = applicationContext
        val db = EntregasDatabase.get(context)
        if (hasActiveTrip(db)) return Result.success()

        val source = ReleaseSource(BuildConfig.ENTREGAS_BASE_URL)
        val release = when (val latest = withContext(Dispatchers.IO) { source.latest(context.packageName) }) {
            is ReleaseSource.Latest.Offered -> latest.release
            ReleaseSource.Latest.None -> return Result.success()
            ReleaseSource.Latest.Unavailable -> return retryOrYield()
        }
        if (release.versionCode <= UpdateFiles.installedVersion(context)) {
            UpdateFiles.cleanUp(context)
            EntregasNotices.clear(context, EntregasNotices.UPDATE_READY_ID)
            return Result.success()
        }
        if (release.minSdk > android.os.Build.VERSION.SDK_INT) return Result.success()

        val apk = UpdateFiles.target(context, release)
        UpdateFiles.cleanUp(context, keep = apk)
        val downloaded = withContext(Dispatchers.IO) { apk.isFile || source.download(release, apk) }
        if (!downloaded) return retryOrYield()
        if (withContext(Dispatchers.IO) { UpdateFiles.problem(context, apk) } != null) {
            apk.delete()
            return Result.success()
        }

        val nowMs = System.currentTimeMillis()
        val attempts = UpdateAttempts.of(db, release.versionCode)
        // Reler agora: o download pode ter levado minutos, e a viagem começado.
        if (AppVisibility.visible || hasActiveTrip(db) || !attempts.mayTry(nowMs)) return Result.success()
        attempts.record(db, nowMs)
        if (UpdateInstaller.isSilent(context) && !attempts.needsTouch) {
            withContext(Dispatchers.IO) { UpdateInstaller.install(context, apk, silent = true) }
        } else {
            EntregasNotices.updateReady(context, openApp(context))
        }
        return Result.success()
    }

    private fun retryOrYield(): Result = if (runAttemptCount < 2) Result.retry() else Result.success()

    private fun openApp(context: Context): PendingIntent = PendingIntent.getActivity(
        context,
        4,
        Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private companion object {
        val turn = Mutex()
    }
}

object UpdateScheduler {
    internal const val UNIQUE_PERIODIC = "entregas-update-periodic"
    internal const val UNIQUE_SOON = "entregas-update-soon"

    private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    fun ensurePeriodic(context: Context) {
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            UNIQUE_PERIODIC,
            ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<UpdateWorker>(6, TimeUnit.HOURS).setConstraints(online).build(),
        )
    }

    /** O aplicativo saiu da frente: se continuar assim, é uma boa hora. */
    fun afterClosing(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork(
            UNIQUE_SOON,
            ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<UpdateWorker>()
                .setInitialDelay(2, TimeUnit.MINUTES)
                .setConstraints(online)
                .build(),
        )
    }
}
