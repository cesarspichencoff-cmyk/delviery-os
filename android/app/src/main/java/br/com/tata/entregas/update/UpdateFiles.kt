package br.com.tata.entregas.update

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.pm.PackageInfoCompat
import java.io.File
import java.security.MessageDigest

/** O APK já baixado, esperando a hora. Mora no cache: o sistema pode apagar, e tudo bem. */
internal object UpdateFiles {

    private fun folder(context: Context) = File(context.cacheDir, "atualizacao")

    fun target(context: Context, release: AppRelease): File =
        File(folder(context).apply { mkdirs() }, "entregas-${release.versionCode}.apk")

    /** A versão nova mais recente que está inteira no aparelho, ou `null`. */
    fun ready(context: Context): File? {
        val installed = installedVersion(context)
        return folder(context).listFiles().orEmpty()
            .filter { it.name.endsWith(".apk") && (versionOf(it) ?: 0L) > installed }
            .maxByOrNull { versionOf(it) ?: 0L }
            ?.takeIf { problem(context, it) == null }
    }

    fun versionOf(apk: File): Long? =
        apk.name.removePrefix("entregas-").removeSuffix(".apk").toLongOrNull()

    /** Fica só o que ainda pode ser instalado. */
    fun cleanUp(context: Context, keep: File? = null) {
        folder(context).listFiles().orEmpty().filter { it != keep }.forEach { it.delete() }
    }

    fun installedVersion(context: Context): Long =
        PackageInfoCompat.getLongVersionCode(context.packageManager.getPackageInfo(context.packageName, 0))

    /**
     * Por que este arquivo não pode ser instalado; `null` = pode.
     *
     * O Android recusaria sozinho um APK de outra chave. Conferir antes evita
     * mostrar ao motoboy uma instalação que só pode dar errado.
     */
    fun problem(context: Context, apk: File): String? {
        val packages = context.packageManager
        val offered = packages.getPackageArchiveInfo(apk.path, SIGNATURES) ?: return "ilegivel"
        val installed = packages.getPackageInfo(context.packageName, SIGNATURES)
        return when {
            offered.packageName != context.packageName -> "outro_aplicativo"
            PackageInfoCompat.getLongVersionCode(offered) != versionOf(apk) -> "outra_versao"
            PackageInfoCompat.getLongVersionCode(offered) <= PackageInfoCompat.getLongVersionCode(installed) ->
                "nao_e_nova"
            (offered.applicationInfo?.minSdkVersion ?: 0) > Build.VERSION.SDK_INT -> "android_antigo"
            signers(installed).isEmpty() || signers(offered) != signers(installed) -> "assinatura"
            else -> null
        }
    }

    // GET_SIGNATURES, e não GET_SIGNING_CERTIFICATES: no Android 9 a segunda
    // volta vazia para um APK ainda não instalado. Aqui ela só poupa uma
    // tentativa; quem garante a assinatura é o próprio Android, ao instalar.
    @Suppress("DEPRECATION")
    @SuppressLint("PackageManagerGetSignatures")
    private const val SIGNATURES = PackageManager.GET_SIGNATURES

    @Suppress("DEPRECATION")
    private fun signers(info: PackageInfo): Set<String> =
        info.signatures.orEmpty()
            .map { MessageDigest.getInstance("SHA-256").digest(it.toByteArray()).toHex() }
            .toSet()
}
