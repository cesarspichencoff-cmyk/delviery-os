package br.com.tata.entregas

import android.view.View
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.testing.WorkManagerTestInitHelper
import br.com.tata.entregas.ui.MainActivity
import br.com.tata.entregas.ui.OriginLockedClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * O aplicativo aberto sem a loja, com o navegador de verdade: ninguém atende em
 * 10.0.2.2. Só aqui se prova que a página de erro dele, que também "chega" e com
 * o mesmo endereço, não tira a nossa tela da frente.
 */
@RunWith(AndroidJUnit4::class)
class StoreConnectionInstrumentedTest {
    private class OpenStore : OriginLockedClient(BuildConfig.ENTREGAS_BASE_URL) {
        override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?) =
            WebResourceResponse("text/html", "UTF-8", "<!doctype html><title>loja</title><p>aberta".byteInputStream())
    }

    private fun evaluate(scenario: ActivityScenario<MainActivity>, js: String): String? {
        val value = AtomicReference<String?>()
        val answered = CountDownLatch(1)
        scenario.onActivity { it.riderWeb.evaluateJavascript(js) { result -> value.set(result); answered.countDown() } }
        return if (answered.await(5, TimeUnit.SECONDS)) value.get() else null
    }

    @Test fun ourScreenStaysUntilTheStoreAnswersAndNobodyTouchesAnything() {
        WorkManagerTestInitHelper.initializeTestWorkManager(ApplicationProvider.getApplicationContext())
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.waitUntil("LAB_LOST_CONNECTION_NOT_SHOWN") {
                val title = it.findViewById<TextView>(R.id.connection_title)
                title.isShown && title.text == it.getString(R.string.connection_lost_title)
            }
            var browserError = false
            for (attempt in 0 until 50) {
                browserError = evaluate(scenario, "location.protocol") == "\"chrome-error:\""
                if (browserError) break
                Thread.sleep(200)
            }
            assertTrue("LAB_BROWSER_ERROR_PAGE_NOT_LOADED", browserError)
            Thread.sleep(1_000)
            scenario.onActivity { assertEquals("LAB_BROWSER_ERROR_PAGE_ON_SCREEN", View.VISIBLE, it.connectionScreen.visibility) }

            scenario.onActivity { it.riderWeb.webViewClient = OpenStore() }
            scenario.waitUntil("LAB_DID_NOT_TRY_AGAIN_BY_ITSELF") { it.connectionScreen.visibility == View.GONE }
            assertEquals("\"loja\"", evaluate(scenario, "document.title"))
        }
    }
}
