package br.com.tata.entregas

import android.content.Intent
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebView
import br.com.tata.entregas.ui.OriginLockedClient
import io.mockk.every
import io.mockk.mockk
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/** Tocar em Maps ou Waze abre o aplicativo de mapa; nada mais sai da página do motoboy. */
@RunWith(RobolectricTestRunner::class)
class ExternalMapLinksTest {
    private val app = RuntimeEnvironment.getApplication()
    private val maps = "https://www.google.com/maps/dir/?api=1&destination=lab"

    private fun tap(url: String, page: String = "https://pilot.example/rider-mobile/", mainFrame: Boolean = true): Intent? {
        val request = mockk<WebResourceRequest>()
        every { request.url } returns Uri.parse(url)
        every { request.isForMainFrame } returns mainFrame
        val view = object : WebView(app) {
            override fun getUrl(): String = page
        }
        assertTrue(
            "a página do motoboy continua no lugar",
            OriginLockedClient("https://pilot.example").shouldOverrideUrlLoading(view, request),
        )
        return shadowOf(app).nextStartedActivity
    }

    @Test fun mapsAndWazeOpenOutsideThePage() {
        for (url in listOf(maps, "https://waze.com/ul?q=lab&navigate=yes", "https://www.waze.com/ul?q=lab")) {
            val opened = tap(url)
            assertEquals(Intent.ACTION_VIEW, opened?.action)
            assertEquals(Uri.parse(url), opened?.data)
        }
    }

    @Test fun nothingElseLeaves() {
        for (url in listOf(
            "http://www.google.com/maps/dir/", "https://www.google.com/search?q=lab", "https://www.google.com/mapsx",
            "https://www.google.com.evil.test/maps/dir/", "https://lab@www.google.com/maps/dir/",
            "https://www.google.com:8443/maps/dir/", "https://waze.com/ul/outra", "https://evil.test/ul",
            "intent://maps/#Intent;scheme=https;end", "geo:0,0", "market://details?id=lab",
        )) assertNull(url, tap(url))
    }

    @Test fun onlyTheRiderPageCanAsk() {
        assertNull(tap(maps, page = "https://pilot.example/console/"))
        assertNull(tap(maps, page = "about:blank"))
        assertNull(tap(maps, mainFrame = false))
    }

    @Test fun aPhoneWithoutAnyMapDoesNotCrash() {
        shadowOf(app).checkActivities(true)
        assertNull(tap(maps))
    }
}
