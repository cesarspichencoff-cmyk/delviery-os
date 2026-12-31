package br.com.tata.entregas

import android.app.Activity
import android.net.ConnectivityManager
import android.net.Uri
import android.net.http.SslError
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.widget.TextView
import br.com.tata.entregas.ui.OriginLockedClient
import br.com.tata.entregas.ui.RiderPageHost
import br.com.tata.entregas.ui.StoreConnectionScreen
import io.mockk.every
import io.mockk.mockk
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowNetwork
import java.time.Duration

/** Abrir o aplicativo sem a loja: o que aparece, quando tenta de novo e quando sai da frente. */
@RunWith(RobolectricTestRunner::class)
class StoreConnectionScreenTest {
    private class Page : Activity(), RiderPageHost {
        var screen: StoreConnectionScreen? = null
        var loads = 0
        override fun onRiderPageArrived() = screen!!.onArrived()
        override fun onRiderPageFailed() = screen!!.onFailed()
    }

    private lateinit var page: Page
    private lateinit var web: WebView
    private val client = OriginLockedClient(STORE)

    @Before fun open() {
        page = Robolectric.buildActivity(Page::class.java).setup().get()
        web = WebView(page)
        page.setContentView(web)
        page.screen = StoreConnectionScreen(page) { page.loads += 1 }.apply { cover(); start(); open() }
    }

    private val cover get() = page.findViewById<ViewGroup>(android.R.id.content).getChildAt(1)
    private val shows get() = cover.visibility == View.VISIBLE
    private val title get() = cover.findViewById<TextView>(R.id.connection_title).text.toString()
    private val retry get() = cover.findViewById<View>(R.id.connection_retry)
    private fun text(id: Int) = page.getString(id)
    private fun pass(seconds: Long) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(seconds))

    private fun request(mainFrame: Boolean = true): WebResourceRequest = mockk {
        every { isForMainFrame } returns mainFrame
        every { url } returns Uri.parse("$STORE/rider-mobile/")
    }
    private fun fail() = client.onReceivedError(web, request(), mockk<WebResourceError>())
    private fun commit(url: String = "$STORE/rider-mobile/") = client.onPageCommitVisible(web, url)

    @Test fun theRiderNeverSeesTheBrowserErrorPage() {
        assertTrue(shows)
        assertEquals(text(R.string.connection_opening_title), title)
        assertEquals("nada a tocar enquanto só está abrindo", View.GONE, retry.visibility)
        fail()
        commit() // a página de erro do navegador também "chega", com o mesmo endereço
        assertTrue(shows)
        assertEquals(text(R.string.connection_lost_title), title)
        assertEquals(View.VISIBLE, retry.visibility)
    }

    @Test fun itTriesAgainByItselfAndLeavesWhenThePageArrives() {
        var expected = 1
        for (wait in listOf(5L, 10L, 20L, 30L, 30L)) {
            fail()
            pass(wait - 1)
            assertEquals("cedo demais", expected, page.loads)
            pass(1)
            expected += 1
            assertEquals(expected, page.loads)
            assertEquals("tentar sozinho não pisca a tela", text(R.string.connection_lost_title), title)
        }
        commit()
        assertFalse(shows)
        pass(600)
        assertFalse("nada volta a cobrir a página aberta", shows)
        assertEquals("nem a recarrega", expected, page.loads)

        // Caiu outra vez, horas depois: recomeça da espera curta. O navegador
        // pode contar a mesma falha duas vezes, e ela vale por uma.
        fail()
        client.onReceivedHttpError(web, request(), mockk<WebResourceResponse>())
        assertTrue(shows)
        pass(5)
        assertEquals(expected + 1, page.loads)
        fail()
        pass(10)
        assertEquals(expected + 2, page.loads)
    }

    @Test fun theNetworkComingBackDoesNotWait() {
        val networks = shadowOf(page.getSystemService(ConnectivityManager::class.java))
        fun back() = networks.networkCallbacks.forEach { it.onAvailable(ShadowNetwork.newInstance(7)) }
        back()
        assertEquals("rede que já estava lá não recomeça a carga", 1, page.loads)
        fail()
        back()
        assertEquals(2, page.loads)
    }

    @Test fun behindOtherAppsItWaitsAndTriesOnTheWayBack() {
        fail()
        page.screen!!.stop()
        assertTrue(shadowOf(page.getSystemService(ConnectivityManager::class.java)).networkCallbacks.isEmpty())
        pass(3_600)
        assertEquals(1, page.loads)
        page.screen!!.start()
        assertEquals(2, page.loads)
    }

    @Test fun aSlowPageIsNotAbandoned() {
        pass(15)
        assertEquals(text(R.string.connection_slow_title), title)
        pass(600)
        assertEquals("recomeçar do zero só atrasaria", 1, page.loads)
        commit()
        assertFalse(shows)
    }

    /** O navegador interno morreu e outro entrou no lugar, com a tela por cima. */
    @Test fun aNewWebViewStartsOver() {
        fail()
        val fresh = WebView(page)
        page.setContentView(fresh)
        page.screen!!.cover()
        assertTrue(shows)
        assertEquals(text(R.string.connection_opening_title), title)
        pass(600)
        page.screen!!.stop()
        page.screen!!.start()
        assertEquals("quem manda carregar agora é a volta do navegador", 1, page.loads)
        page.screen!!.open()
        assertEquals(2, page.loads)
        client.onPageCommitVisible(fresh, "$STORE/rider-mobile/")
        assertFalse(shows)
    }

    @Test fun theRiderCanAskForItNow() {
        fail()
        retry.performClick()
        assertEquals(2, page.loads)
        assertEquals("o toque responde na hora", text(R.string.connection_opening_title), title)
        pass(5)
        assertEquals("e vale no lugar da espera", 2, page.loads)
    }

    @Test fun onlyThePageItselfCounts() {
        commit()
        client.onReceivedError(web, request(mainFrame = false), mockk<WebResourceError>())
        client.onReceivedHttpError(web, request(mainFrame = false), mockk<WebResourceResponse>())
        client.onReceivedSslError(web, mockk<SslErrorHandler>(relaxed = true), certificateOf("https://fontes.example/a.css"))
        assertFalse("uma imagem que faltou não cobre a página", shows)

        client.onReceivedHttpError(web, request(), mockk<WebResourceResponse>())
        assertTrue("loja fora do ar", shows)
        page.screen!!.open()
        commit("$STORE/console/")
        assertTrue("só a página do motoboy libera a tela", shows)
        commit()
        assertFalse(shows)
        client.onReceivedSslError(web, mockk<SslErrorHandler>(relaxed = true), certificateOf("$STORE/rider-mobile/"))
        assertTrue("celular com a data errada recusa o certificado da loja", shows)
    }

    private fun certificateOf(url: String): SslError = mockk { every { this@mockk.url } returns url }

    private companion object {
        const val STORE = "https://loja.example"
    }
}
