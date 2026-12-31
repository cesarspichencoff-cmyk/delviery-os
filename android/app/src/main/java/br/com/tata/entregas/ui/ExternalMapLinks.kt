package br.com.tata.entregas.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri

/**
 * Os únicos endereços que saem do aplicativo: a rota no Google Maps e no Waze,
 * como a tela do motoboy monta. Todo o resto continua trancado na origem.
 *
 * O WebView nunca navega para eles. O link vira um pedido ao Android, que abre
 * o aplicativo de mapa — ou o navegador, se não houver mapa instalado.
 */
internal object ExternalMapLinks {

    fun isAllowed(target: Uri?): Boolean {
        if (target == null || !target.scheme.equals("https", ignoreCase = true)) return false
        if (target.userInfo != null || target.port !in setOf(-1, 443)) return false
        val path = target.encodedPath.orEmpty()
        return when (target.host?.lowercase()) {
            "www.google.com" -> path.startsWith("/maps/")
            "waze.com", "www.waze.com" -> path == "/ul"
            else -> false
        }
    }

    /** Sem aplicativo que abra, a página fica à vista e oferece o endereço copiado. */
    fun open(context: Context, target: Uri): Boolean = try {
        context.startActivity(
            Intent(Intent.ACTION_VIEW, target)
                .addCategory(Intent.CATEGORY_BROWSABLE)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        true
    } catch (_: ActivityNotFoundException) {
        false
    } catch (_: SecurityException) {
        false
    }
}
