package br.com.tata.entregas

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import br.com.tata.entregas.ui.MainActivity
import br.com.tata.entregas.ui.OriginLockedClient
import java.util.concurrent.atomic.AtomicBoolean

internal val MainActivity.riderWeb: WebView
    get() = findViewById<ViewGroup>(android.R.id.content).getChildAt(0) as WebView

internal val MainActivity.connectionScreen: View
    get() = findViewById<ViewGroup>(android.R.id.content).getChildAt(1)

internal val MainActivity.retryButton: View get() = findViewById(R.id.connection_retry)

internal fun ActivityScenario<MainActivity>.waitUntil(what: String, seconds: Int = 60, condition: (MainActivity) -> Boolean) {
    val met = AtomicBoolean()
    repeat(seconds * 5) {
        onActivity { met.set(condition(it)) }
        if (met.get()) return
        Thread.sleep(200)
    }
    throw AssertionError(what)
}

/**
 * Põe uma loja de laboratório no lugar da verdadeira e toca em "Tentar agora".
 *
 * A primeira carga é do próprio aplicativo e tem de ter terminado: o resultado
 * dela, atrasado, valeria pelo da nossa, e a página recarregaria no meio da prova.
 */
internal fun ActivityScenario<MainActivity>.openFrom(store: OriginLockedClient, prepare: (WebView) -> Unit = {}) {
    waitUntil("LAB_FIRST_LOAD_NEVER_SETTLED") { it.retryButton.isShown || !it.connectionScreen.isShown }
    onActivity {
        it.riderWeb.webViewClient = store
        prepare(it.riderWeb)
        it.retryButton.performClick()
    }
}
