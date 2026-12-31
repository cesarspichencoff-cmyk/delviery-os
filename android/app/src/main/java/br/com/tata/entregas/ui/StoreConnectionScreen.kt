package br.com.tata.entregas.ui

import android.app.Activity
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import br.com.tata.entregas.R

/**
 * O que o motoboy vê enquanto a página da loja não chega, e quem tenta de novo.
 *
 * Sem isto, abrir o aplicativo sem sinal mostraria a página de erro do
 * navegador, com endereço e código em inglês, e ela não sairia dali nem com a
 * internet de volta. Sem página, ninguém liga o GPS da viagem.
 *
 * Só na linha principal, como toda tela.
 */
internal class StoreConnectionScreen(private val activity: Activity, private val load: () -> Unit) {
    private val handler = Handler(Looper.getMainLooper())
    private val networks = activity.getSystemService(ConnectivityManager::class.java)
    private val view = View.inflate(activity, R.layout.store_connection, null)
    private val title = view.findViewById<TextView>(R.id.connection_title)
    private val message = view.findViewById<TextView>(R.id.connection_message)
    private val retry = view.findViewById<View>(R.id.connection_retry)

    private var started = false
    private var failed = false
    private var failures = 0

    private val tryAgain = Runnable { request() }
    private val admitSlow = Runnable { say(R.string.connection_slow_title, R.string.connection_slow_message) }
    private val networkBack = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            if (failed) request()
        }
    }

    init {
        retry.setOnClickListener { open() }
    }

    /** Por cima do WebView que acabou de entrar na tela; tudo recomeça com ele. */
    fun cover() {
        handler.removeCallbacksAndMessages(null)
        failed = false
        say(R.string.connection_opening_title)
        activity.addContentView(
            view, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
        )
    }

    fun open() {
        say(R.string.connection_opening_title)
        request()
    }

    /** Lenta não é parada: recomeçar uma carga que ainda anda só atrasaria. */
    private fun request() {
        handler.removeCallbacksAndMessages(null)
        failed = false
        handler.postDelayed(admitSlow, SLOW_MS)
        load()
    }

    fun onArrived() {
        // Depois de uma falha, quem "chega" é a página de erro do navegador.
        if (failed) return
        handler.removeCallbacksAndMessages(null)
        failures = 0
        view.visibility = View.GONE
    }

    fun onFailed() {
        if (failed) return
        handler.removeCallbacksAndMessages(null)
        failed = true
        say(R.string.connection_lost_title, R.string.connection_lost_message)
        if (started) handler.postDelayed(tryAgain, RETRY_MS[minOf(failures, RETRY_MS.lastIndex)])
        failures += 1
    }

    fun start() {
        started = true
        networks?.registerDefaultNetworkCallback(networkBack, handler)
        if (failed) request()
    }

    fun stop() {
        started = false
        networks?.unregisterNetworkCallback(networkBack)
        handler.removeCallbacks(tryAgain)
    }

    fun close() = handler.removeCallbacksAndMessages(null)

    private fun say(titleText: Int, messageText: Int? = null) {
        title.setText(titleText)
        if (messageText != null) message.setText(messageText)
        val withMessage = if (messageText != null) View.VISIBLE else View.GONE
        message.visibility = withMessage
        retry.visibility = withMessage
        view.visibility = View.VISIBLE
    }

    private companion object {
        const val SLOW_MS = 15_000L
        val RETRY_MS = longArrayOf(5_000L, 10_000L, 20_000L, 30_000L)
    }
}
