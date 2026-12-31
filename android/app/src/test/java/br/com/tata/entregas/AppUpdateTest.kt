package br.com.tata.entregas

import android.app.Application
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.Signature
import androidx.room.Room
import androidx.work.testing.TestListenableWorkerBuilder
import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import br.com.tata.entregas.notify.EntregasNotices
import br.com.tata.entregas.ui.AppVisibility
import br.com.tata.entregas.update.AppRelease
import br.com.tata.entregas.update.InstallResultReceiver
import br.com.tata.entregas.update.ReleaseSource
import br.com.tata.entregas.update.UpdateAttempts
import br.com.tata.entregas.update.UpdateFiles
import br.com.tata.entregas.update.UpdateInstaller
import br.com.tata.entregas.update.UpdateWorker
import br.com.tata.entregas.update.toHex
import io.mockk.every
import io.mockk.mockkConstructor
import io.mockk.mockkObject
import io.mockk.unmockkAll
import io.mockk.verify
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.util.ReflectionHelpers
import java.io.File
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread
import kotlin.random.Random

/**
 * O aplicativo se atualiza sozinho: o que ele aceita baixar, quando instala e
 * quando fica quieto. O "APK" é um arquivo de bytes sorteados; quem instala de
 * verdade é o Android, e isso só um celular prova.
 */
@RunWith(RobolectricTestRunner::class)
class AppUpdateTest {
    private lateinit var app: Application
    private lateinit var db: EntregasDatabase
    private val apk = Random(7).nextBytes(150_000)
    private val release = AppRelease(
        versionCode = 2026123101L, versionName = "1.0.0-teste", sha256 = sha256(apk),
        sizeBytes = apk.size.toLong(), fileName = "tata-entregas-teste.apk", minSdk = 26,
    )

    private fun sha256(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).toHex()

    @Before fun setup() {
        app = RuntimeEnvironment.getApplication()
        db = Room.inMemoryDatabaseBuilder(app, EntregasDatabase::class.java).build()
        AppVisibility.visible = false
    }

    @After fun teardown() {
        unmockkAll()
        db.close()
    }

    /* ---------------------------------------------- o que a loja oferece */

    private fun manifest(change: JSONObject.() -> Unit = {}) = JSONObject()
        .put("schema", AppRelease.SCHEMA).put("package", app.packageName)
        .put("version_code", release.versionCode).put("version_name", release.versionName)
        .put("sha256", release.sha256).put("size", release.sizeBytes)
        .put("apk", release.fileName).put("min_sdk", release.minSdk)
        .apply(change).toString()

    @Test fun onlyAWholeManifestForThisAppIsAVersion() {
        assertEquals(release, AppRelease.parse(manifest(), app.packageName))
        val wrong = listOf<JSONObject.() -> Unit>(
            { put("schema", "entregas-app@2") }, { put("package", "outro.app") }, { put("version_code", 0) },
            { remove("version_code") }, { put("sha256", "00") }, { put("size", 0) },
            { put("size", AppRelease.MAX_APK_BYTES + 1) }, { put("apk", "../fora.apk") },
            { put("apk", "https://evil.test/x.apk") }, { put("apk", "x.zip") },
        )
        wrong.forEach { assertNull(manifest(it), AppRelease.parse(manifest(it), app.packageName)) }
        listOf("", "[]", "{", "nada").forEach { assertNull(AppRelease.parse(it, app.packageName)) }
    }

    /** A loja, só o suficiente: um caminho, uma resposta. */
    private class Store(private val answer: (String) -> Pair<Int, ByteArray>) : AutoCloseable {
        private val socket = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
        val asked = CopyOnWriteArrayList<String>()
        val source = ReleaseSource("http://127.0.0.1:${socket.localPort}", timeoutMs = 20_000)
        private val serving = thread(isDaemon = true) {
            while (true) {
                val client = try { socket.accept() } catch (_: IOException) { return@thread }
                client.use {
                    val reader = it.getInputStream().bufferedReader()
                    val path = reader.readLine().split(" ")[1]
                    while (!reader.readLine().isNullOrEmpty()) Unit
                    asked += path
                    val (status, body) = answer(path)
                    it.getOutputStream().apply {
                        write("HTTP/1.1 $status X\r\nLocation: /outro\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n".toByteArray())
                        write(body)
                        flush()
                    }
                }
            }
        }

        /** Um `accept` já em curso ainda atende quem chega logo depois do `close`. */
        override fun close() {
            socket.close()
            serving.join()
        }
    }

    @Test fun theVersionComesOnlyFromTheStoreAddress() {
        Store { 200 to manifest().toByteArray() }.use {
            assertEquals(ReleaseSource.Latest.Offered(release), it.source.latest(app.packageName))
            assertEquals(listOf("/rider-mobile/app/versao.json"), it.asked)
        }
        for ((status, expected) in listOf(
            404 to ReleaseSource.Latest.None, 200 to ReleaseSource.Latest.None,
            302 to ReleaseSource.Latest.Unavailable, 502 to ReleaseSource.Latest.Unavailable,
        )) Store { status to "não é uma ficha".toByteArray() }.use {
            assertEquals("$status", expected, it.source.latest(app.packageName))
            assertEquals("não segue desvio", 1, it.asked.size)
        }
        val closed = Store { 200 to ByteArray(0) }.also { it.close() }
        assertEquals(ReleaseSource.Latest.Unavailable, closed.source.latest(app.packageName))
    }

    @Test fun onlyTheExactFileBecomesAnApk() {
        val target = File(app.cacheDir, "alvo.apk")
        Store { 200 to apk }.use {
            assertTrue(it.source.download(release, target))
            assertEquals(listOf("/rider-mobile/app/tata-entregas-teste.apk"), it.asked)
        }
        assertArrayEquals(apk, target.readBytes())
        target.delete()

        val swapped = apk.copyOf().also { it[0] = (it[0] + 1).toByte() }
        for ((status, body) in listOf(200 to swapped, 200 to apk.copyOf(1_000), 200 to apk + 1, 404 to ByteArray(0))) {
            Store { status to body }.use { assertFalse(it.source.download(release, target)) }
            assertEquals("nada pela metade no aparelho", emptyList<String>(), app.cacheDir.list().orEmpty().filter { "alvo" in it })
        }
    }

    /* --------------------------------------------- o que pode ser instalado */

    @Test fun onlyANewerVersionWithTheSameKeyCanBeInstalled() {
        val packages = shadowOf(app.packageManager)
        val key = Signature("aa11")
        packages.getInternalMutablePackageInfo(app.packageName).signatures = arrayOf(key)
        val file = UpdateFiles.target(app, release).apply { writeBytes(apk) }

        fun offer(
            name: String = app.packageName, code: Long = release.versionCode, signature: Signature = key, minSdk: Int = 26,
        ) = packages.setPackageArchiveInfo(
            file.path,
            PackageInfo().apply {
                packageName = name
                longVersionCode = code
                @Suppress("DEPRECATION")
                signatures = arrayOf(signature)
                applicationInfo = ApplicationInfo().apply { minSdkVersion = minSdk }
            },
        )

        offer()
        assertNull(UpdateFiles.problem(app, file))
        assertEquals(file, UpdateFiles.ready(app))
        offer(name = "outro.app")
        assertEquals("outro_aplicativo", UpdateFiles.problem(app, file))
        offer(code = release.versionCode + 1)
        assertEquals("outra_versao", UpdateFiles.problem(app, file))
        offer(minSdk = 99)
        assertEquals("android_antigo", UpdateFiles.problem(app, file))
        offer(signature = Signature("bb22"))
        assertEquals("assinatura", UpdateFiles.problem(app, file))
        assertNull(UpdateFiles.ready(app))

        packages.getInternalMutablePackageInfo(app.packageName).longVersionCode = release.versionCode
        offer()
        assertEquals("nao_e_nova", UpdateFiles.problem(app, file))
        assertNull(UpdateFiles.ready(app))
    }

    /* ------------------------------------------------------- quando instala */

    private var silent = true
    private var problem: String? = null

    private fun worker(): UpdateWorker {
        mockkObject(EntregasDatabase.Companion)
        every { EntregasDatabase.get(any()) } answers { db }
        mockkConstructor(ReleaseSource::class)
        every { anyConstructed<ReleaseSource>().latest(any()) } returns ReleaseSource.Latest.Offered(release)
        every { anyConstructed<ReleaseSource>().download(any(), any()) } answers {
            secondArg<File>().writeBytes(apk)
            true
        }
        mockkObject(UpdateFiles)
        every { UpdateFiles.problem(any(), any()) } answers { problem }
        mockkObject(UpdateInstaller)
        every { UpdateInstaller.isSilent(any()) } answers { silent }
        every { UpdateInstaller.install(any(), any(), any()) } returns true
        return TestListenableWorkerBuilder<UpdateWorker>(app).build()
    }

    private fun installs(times: Int) = verify(exactly = times) { UpdateInstaller.install(any(), any(), silent = true) }
    private fun notice() = shadowOf(app.getSystemService(NotificationManager::class.java))
        .getNotification(EntregasNotices.UPDATE_READY_ID)

    @Test fun installsByItselfOnceAndDoesNotInsist() = runBlocking {
        worker().doWork()
        installs(1)
        worker().doWork()
        installs(0) // mocks refeitos: a segunda rodada não instalou
        assertNull(notice())
        assertTrue(UpdateFiles.target(app, release).isFile)
    }

    @Test fun neverDuringATripNorWithTheAppOnScreen() = runBlocking {
        db.deviceState().put(DeviceStateEntity(EntregasDatabase.KEY_ACTIVE_TRIP, "T-1", 1L))
        worker().doWork()
        verify(exactly = 0) { anyConstructed<ReleaseSource>().latest(any()) }
        installs(0)

        db.deviceState().clear(EntregasDatabase.KEY_ACTIVE_TRIP)
        AppVisibility.visible = true
        worker().doWork()
        installs(0)

        AppVisibility.visible = false
        worker().doWork()
        installs(1)
    }

    /** O que o aplicativo pede ao Android; que ele obedece, só um celular prova. */
    @Test fun onlyTheSilentInstallDispensesTheTouch() {
        fun touch(silent: Boolean): Int =
            ReflectionHelpers.getField(UpdateInstaller.sessionParams(app, 1L, silent), "requireUserAction")
        assertEquals(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED, touch(silent = true))
        assertEquals(PackageInstaller.SessionParams.USER_ACTION_REQUIRED, touch(silent = false))
    }

    /** O Android quer o toque: a tela dele só abre com o aplicativo à vista, senão fica o aviso. */
    @Test fun theSystemScreenNeverOpensFromBehind() {
        val answer = Intent().putExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_PENDING_USER_ACTION)
            .putExtra(Intent.EXTRA_INTENT, Intent("confirmar"))
        InstallResultReceiver().onReceive(app, answer)
        assertNull(shadowOf(app).nextStartedActivity)
        assertNotNull(notice())

        EntregasNotices.clear(app, EntregasNotices.UPDATE_READY_ID)
        AppVisibility.visible = true
        InstallResultReceiver().onReceive(app, answer)
        assertEquals("confirmar", shadowOf(app).nextStartedActivity.action)
        assertNull(notice())
    }

    @Test fun withoutTheAndroidPermissionItOnlyLeavesANotice() = runBlocking {
        silent = false
        worker().doWork()
        installs(0)
        assertNotNull(notice())
    }

    @Test fun aFileThatCannotBeInstalledIsThrownAway() = runBlocking {
        problem = "assinatura"
        worker().doWork()
        installs(0)
        assertFalse(UpdateFiles.target(app, release).exists())
        assertNull(notice())
    }

    @Test fun anUpToDatePhoneCleansUpAndStaysQuiet() = runBlocking {
        val old = UpdateFiles.target(app, release).apply { writeBytes(apk) }
        shadowOf(app.packageManager).getInternalMutablePackageInfo(app.packageName).longVersionCode = release.versionCode
        worker().doWork()
        installs(0)
        assertFalse(old.exists())
    }

    @Test fun aRefusedVersionWaitsLongerEachTimeUpToADay() {
        val hour = 3_600_000L
        val at = 1_800_000_000_000L
        fun may(raw: String?, nowMs: Long) = UpdateAttempts.parse(raw, 5L).mayTry(nowMs)
        assertTrue(may(null, at))
        assertTrue(may("lixo", at))
        assertTrue("outra versão não espera", may("4|3|$at", at))
        for ((count, hours) in listOf(1 to 6, 2 to 12, 4 to 24, 9 to 24)) {
            assertFalse(may("5|$count|$at", at + hours * hour - 1))
            assertTrue(may("5|$count|$at", at + hours * hour))
        }
        assertTrue("relógio que andou para trás não prende", may("5|9|$at", at - hour))
    }

    @Test fun refusedTwiceByAndroidTheRiderInstallsWithATouch() = runBlocking {
        val old = System.currentTimeMillis() - 30L * 3_600_000L
        db.deviceState().put(DeviceStateEntity("app_update_attempt", "${release.versionCode}|2|$old", old))
        worker().doWork()
        installs(0)
        assertNotNull(notice())
        assertFalse("versão nova recomeça do silencioso", UpdateAttempts.of(db, release.versionCode + 1).needsTouch)
    }
}
