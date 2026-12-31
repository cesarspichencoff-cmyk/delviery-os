package br.com.tata.entregas.update

import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Lê a versão oferecida pela loja e baixa o APK. Sem credencial: o arquivo não é segredo. */
internal class ReleaseSource(private val baseUrl: String, private val timeoutMs: Int = 20_000) {

    sealed interface Latest {
        data class Offered(val release: AppRelease) : Latest
        /** A loja respondeu, e não há versão para este aplicativo. */
        object None : Latest
        /** Sem resposta que se possa usar agora. */
        object Unavailable : Latest
    }

    fun latest(packageName: String): Latest = try {
        open("versao.json") { status, body ->
            when (status) {
                200 -> AppRelease.parse(body.readBytesUpTo(MAX_MANIFEST_BYTES).toString(Charsets.UTF_8), packageName)
                    ?.let { Latest.Offered(it) } ?: Latest.None
                404 -> Latest.None
                else -> Latest.Unavailable
            }
        }
    } catch (_: IOException) {
        Latest.Unavailable
    }

    /**
     * Baixa para um arquivo ao lado e só dá o nome definitivo depois de conferir
     * tamanho e conteúdo. Download interrompido nunca vira APK pela metade.
     */
    fun download(release: AppRelease, target: File): Boolean {
        val partial = File(target.path + ".part")
        val complete = try {
            open(release.fileName) { status, body -> status == 200 && copyVerified(body, partial, release) }
        } catch (_: IOException) {
            false
        }
        if (complete && partial.renameTo(target)) return true
        partial.delete()
        return false
    }

    private fun copyVerified(body: InputStream, partial: File, release: AppRelease): Boolean {
        val digest = MessageDigest.getInstance("SHA-256")
        var total = 0L
        partial.outputStream().use { out ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = body.read(buffer)
                if (read < 0) break
                total += read
                if (total > release.sizeBytes) return false
                digest.update(buffer, 0, read)
                out.write(buffer, 0, read)
            }
        }
        return total == release.sizeBytes && digest.digest().toHex() == release.sha256
    }

    private fun <T> open(name: String, read: (Int, InputStream) -> T): T {
        val connection = URL("$baseUrl/rider-mobile/app/$name").openConnection() as HttpURLConnection
        return try {
            connection.connectTimeout = timeoutMs
            connection.readTimeout = timeoutMs
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            val status = connection.responseCode
            val body = if (status == 200) connection.inputStream else ByteArray(0).inputStream()
            body.use { read(status, it) }
        } finally {
            connection.disconnect()
        }
    }

    private fun InputStream.readBytesUpTo(limit: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(4096)
        while (true) {
            val read = read(buffer)
            if (read < 0) return out.toByteArray()
            if (out.size() + read > limit) throw IOException("versao.json grande demais")
            out.write(buffer, 0, read)
        }
    }

    private companion object {
        const val MAX_MANIFEST_BYTES = 16 * 1024
    }
}

internal fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }
