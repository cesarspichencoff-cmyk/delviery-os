package br.com.tata.entregas.update

import org.json.JSONObject

/**
 * Uma versão do aplicativo que a loja oferece, como está em
 * `/rider-mobile/app/versao.json`.
 *
 * O arquivo diz só o NOME do APK, nunca um endereço: o programa baixa do mesmo
 * lugar de onde veio a informação, e de nenhum outro.
 */
internal data class AppRelease(
    val versionCode: Long,
    val versionName: String,
    val sha256: String,
    val sizeBytes: Long,
    val fileName: String,
    val minSdk: Int,
) {
    companion object {
        const val SCHEMA = "entregas-app@1"
        const val MAX_APK_BYTES = 60L * 1024L * 1024L
        private val SHA256 = Regex("^[0-9a-f]{64}$")
        private val FILE_NAME = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\\.apk$")

        /** `null` = não serve para este aplicativo, ou não está inteiro. */
        fun parse(text: String, packageName: String): AppRelease? {
            val o = runCatching { JSONObject(text) }.getOrNull() ?: return null
            if (o.optString("schema") != SCHEMA || o.optString("package") != packageName) return null
            val release = AppRelease(
                versionCode = o.optLong("version_code", -1L),
                versionName = o.optString("version_name").take(80),
                sha256 = o.optString("sha256"),
                sizeBytes = o.optLong("size", -1L),
                fileName = o.optString("apk"),
                minSdk = o.optInt("min_sdk", Int.MAX_VALUE),
            )
            return release.takeIf {
                it.versionCode > 0L &&
                    it.sizeBytes in 1L..MAX_APK_BYTES &&
                    SHA256.matches(it.sha256) &&
                    FILE_NAME.matches(it.fileName)
            }
        }
    }
}
