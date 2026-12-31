package br.com.tata.entregas.sync

import br.com.tata.entregas.data.DeviceStateEntity
import br.com.tata.entregas.data.EntregasDatabase
import org.json.JSONObject
import java.security.SecureRandom

/**
 * Credencial do aparelho: obter, guardar, usar, limpar.
 *
 * Antes disto, `KEY_SESSION_TOKEN` era declarada e lida e **nunca escrita**.
 * `tokenProvider()` devolvia `null`, o header `Authorization` não ia, e todo
 * envio recebia 401 — que o `SyncWorker` classificava como rejeição definitiva.
 * O motoboy via o app funcionando, o GPS capturando, e nada chegava. Em
 * silêncio, para sempre.
 *
 * Duas regras que este objeto existe para garantir:
 *
 *  1. **falha de credencial nunca apaga dado de campo.** Um ponto de GPS é
 *     insubstituível; um token se pede de novo;
 *  2. **renovar antes de vencer.** Esperar o token expirar deixa o aparelho sem
 *     credencial no meio da rua, que é exatamente onde não dá para resolver.
 */
object DeviceSession {

    /** Renova com folga, para não vencer em campo. */
    private const val FOLGA_DE_RENOVACAO_MS = 60L * 60L * 1000L

    /** Quando o token vence, em epoch ms. Guardado junto para não precisar decodificá-lo. */
    const val KEY_TOKEN_EXPIRA_EM = "session_token_expires_at"

    /** Aparelho desligado pela loja: a hora da última recusa. */
    const val KEY_REVOGADO_EM = "device_revoked_at"

    /**
     * De quanto em quanto tempo um aparelho desligado pergunta de novo. Antes a
     * marca era para sempre: a loja religava o celular e ele nunca descobria.
     */
    internal const val FOLGA_DEPOIS_DE_REVOGADO_MS = 10L * 60L * 1000L

    /**
     * O segredo PRÓPRIO do aparelho: gerado aqui, guardado no Room, e a única
     * coisa que sai dele é no bootstrap (`POST /api/device/session`).
     *
     * É o que faz o `device_id` — que aparece em log, no event log e na tela —
     * deixar de valer como credencial. O servidor guarda só o hash, vinculado
     * no primeiro contato de um aparelho que o responsável autorizou; daí em
     * diante, só quem apresenta o mesmo segredo recebe token para este id.
     *
     * Nunca é o segredo de assinatura do servidor, e nunca é credencial
     * humana. Não há nada aqui que um APK vazado entregue além da identidade
     * DESTE aparelho — que o responsável revoga com uma linha.
     */
    const val KEY_DEVICE_SECRET = "device_secret"
    private const val PURPOSE_DEVICE_SECRET = "device_secret"
    private const val PURPOSE_SESSION_TOKEN = "session_token"

    /** 128 bits do gerador criptográfico, em hexadecimal: 32 caracteres. */
    fun gerarSegredo(): String {
        val bytes = ByteArray(16)
        SecureRandom().nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
    }

    suspend fun segredoDoAparelho(db: EntregasDatabase, agoraMs: Long): String {
        val stored = db.deviceState().get(KEY_DEVICE_SECRET)
        if (stored != null) {
            if (LocalSecretCipher.isSealed(stored)) {
                return LocalSecretCipher.open(PURPOSE_DEVICE_SECRET, stored)
            }
            if (stored.length < 32) {
                // Valor existente mas inválido não é substituído em silêncio:
                // trocar o segredo criaria outra identidade diante do servidor.
                throw SecureCredentialStorageException("segredo existente inválido")
            }
            val sealed = LocalSecretCipher.seal(PURPOSE_DEVICE_SECRET, stored)
            db.deviceState().put(DeviceStateEntity(KEY_DEVICE_SECRET, sealed, agoraMs))
            return stored
        }

        val clear = gerarSegredo()
        val sealed = LocalSecretCipher.seal(PURPOSE_DEVICE_SECRET, clear)
        db.deviceState().put(DeviceStateEntity(KEY_DEVICE_SECRET, sealed, agoraMs))
        return clear
    }

    /**
     * Prova pública de vínculo para a autorização humana.
     *
     * É o mesmo SHA-256 que a plataforma guarda em identity.device.secret_hash.
     * O segredo bruto continua cifrado no Keystore/Room e nunca vai à WebView.
     */
    suspend fun provaDeVinculo(db: EntregasDatabase, agoraMs: Long): String =
        enrollmentProofSha256(segredoDoAparelho(db, agoraMs))

    data class Sessao(val token: String, val expiraEmMs: Long)

    /* -------------------------------------------------------------- */

    suspend fun sessaoAtual(db: EntregasDatabase): Sessao? {
        val stored = db.deviceState().get(EntregasDatabase.KEY_SESSION_TOKEN) ?: return null
        if (stored.isBlank()) return null
        val token = try {
            if (LocalSecretCipher.isSealed(stored)) {
                LocalSecretCipher.open(PURPOSE_SESSION_TOKEN, stored)
            } else {
                // Migração automática: o próximo acesso tira o token legado do
                // SQLite em claro antes de usá-lo.
                val sealed = LocalSecretCipher.seal(PURPOSE_SESSION_TOKEN, stored)
                db.deviceState().put(
                    DeviceStateEntity(
                        EntregasDatabase.KEY_SESSION_TOKEN,
                        sealed,
                        System.currentTimeMillis(),
                    ),
                )
                stored
            }
        } catch (_: SecureCredentialStorageException) {
            // Token é substituível; se a chave local se perdeu, remove só a
            // credencial e força bootstrap. Filas e segredo do aparelho ficam.
            limparCredencial(db)
            return null
        }
        if (token.isBlank()) return null
        val expira = db.deviceState().get(KEY_TOKEN_EXPIRA_EM)?.toLongOrNull() ?: 0L
        return Sessao(token, expira)
    }

    suspend fun estaRevogado(db: EntregasDatabase): Boolean =
        db.deviceState().get(KEY_REVOGADO_EM) != null

    /** Desligado há pouco: ainda não é hora de perguntar. Marca ilegível não prende ninguém. */
    suspend fun aguardandoDepoisDeRevogado(db: EntregasDatabase, agoraMs: Long): Boolean {
        val desde = db.deviceState().get(KEY_REVOGADO_EM)?.toLongOrNull() ?: return false
        return agoraMs - desde in 0 until FOLGA_DEPOIS_DE_REVOGADO_MS
    }

    /**
     * Precisa autenticar?
     *
     * Sim quando não há token, e sim quando ele está perto de vencer. O
     * `agoraMs` é parâmetro para o teste conseguir andar no tempo sem esperar.
     */
    fun precisaAutenticar(sessao: Sessao?, agoraMs: Long): Boolean {
        if (sessao == null) return true
        return agoraMs >= sessao.expiraEmMs - FOLGA_DE_RENOVACAO_MS
    }

    /* -------------------------------------------------------------- */

    /**
     * Autentica e persiste.
     *
     * Idempotente: chamar duas vezes com o mesmo aparelho produz a mesma
     * associação. O servidor decide a identidade a partir do `device_id`, e não
     * de nada que a tela tenha informado — a interface nunca é fonte de
     * autenticação.
     */
    suspend fun autenticar(
        db: EntregasDatabase,
        api: EntregasApi,
        deviceId: String,
        appVersion: String,
        agoraMs: Long,
    ): ResultadoAutenticacao {
        val segredo = try {
            segredoDoAparelho(db, agoraMs)
        } catch (_: SecureCredentialStorageException) {
            return ResultadoAutenticacao.FalhouTemporariamente(
                "armazenamento seguro do aparelho indisponível",
            )
        }
        return when (val r = api.authenticateDevice(deviceId, segredo, appVersion)) {
            is ApiResult.Ok -> {
                val token = r.value.optString("device_token", "")
                if (token.isBlank()) {
                    // Servidor respondeu 200 sem credencial. Não é sucesso, e
                    // tratar como tal deixaria o aparelho num laço de tentativas
                    // que sempre "dão certo" e nunca autenticam.
                    ResultadoAutenticacao.FalhouTemporariamente("resposta sem device_token")
                } else {
                    val validadeS = r.value.optLong("expires_in_s", 0L)
                    val expiraEm =
                        if (validadeS > 0) agoraMs + validadeS * 1000L
                        else r.value.optString("expires_at").let { iso ->
                            runCatching { java.time.Instant.parse(iso).toEpochMilli() }.getOrDefault(0L)
                        }
                    // A identidade humana também vem do cadastro da
                    // plataforma. Nunca aceitar rider_id da tela/payload.
                    val actorId = r.value.optString("actor_id", "")
                        .trim()
                        .takeIf { it.isNotBlank() }
                    try {
                        gravar(db, token, expiraEm, actorId, agoraMs)
                        ResultadoAutenticacao.Autenticado
                    } catch (_: SecureCredentialStorageException) {
                        ResultadoAutenticacao.FalhouTemporariamente(
                            "armazenamento seguro do aparelho indisponível",
                        )
                    }
                }
            }

            is ApiResult.Unauthorized ->
                // 401 no bootstrap: o aparelho ainda não foi autorizado pelo
                // responsável (ou o app está velho e não apresentou o segredo).
                // Não é o aparelho que está errado, e insistir não resolve —
                // mas o servidor manda continuar tentando com folga, porque a
                // autorização pode chegar a qualquer momento.
                ResultadoAutenticacao.PrecisaDeHumano(r.reason)

            is ApiResult.Rejected -> {
                if (r.status == 403) {
                    marcarRevogado(db, agoraMs)
                    ResultadoAutenticacao.Revogado(r.reason)
                } else {
                    ResultadoAutenticacao.PrecisaDeHumano(r.reason)
                }
            }

            is ApiResult.Retryable -> ResultadoAutenticacao.FalhouTemporariamente(r.reason)
        }
    }

    sealed class ResultadoAutenticacao {
        object Autenticado : ResultadoAutenticacao()
        /** Rede, servidor fora, timeout. Tentar de novo depois resolve. */
        data class FalhouTemporariamente(val motivo: String) : ResultadoAutenticacao()
        /** Aparelho desligado pela loja. Os dados locais FICAM, e ele pergunta de novo com folga. */
        data class Revogado(val motivo: String) : ResultadoAutenticacao()
        /** Exige alguém: cadastro, autorização, configuração. */
        data class PrecisaDeHumano(val motivo: String) : ResultadoAutenticacao()
    }

    /* -------------------------------------------------------------- */

    internal suspend fun gravar(
        db: EntregasDatabase,
        token: String,
        expiraEmMs: Long,
        actorId: String?,
        agoraMs: Long,
    ) {
        // Cifra ANTES de qualquer escrita: falha do Keystore não deixa uma
        // credencial nova parcialmente persistida em texto puro.
        val sealedToken = LocalSecretCipher.seal(PURPOSE_SESSION_TOKEN, token)
        db.deviceState().put(
            DeviceStateEntity(
                EntregasDatabase.KEY_SESSION_TOKEN,
                sealedToken,
                agoraMs,
            ),
        )
        db.deviceState().put(DeviceStateEntity(KEY_TOKEN_EXPIRA_EM, expiraEmMs.toString(), agoraMs))
        if (actorId.isNullOrBlank()) {
            db.deviceState().clear(EntregasDatabase.KEY_RIDER_ID)
        } else {
            db.deviceState().put(DeviceStateEntity(EntregasDatabase.KEY_RIDER_ID, actorId, agoraMs))
        }
        db.deviceState().clear(KEY_REVOGADO_EM)
    }

    private suspend fun marcarRevogado(db: EntregasDatabase, agoraMs: Long) {
        db.deviceState().put(DeviceStateEntity(KEY_REVOGADO_EM, agoraMs.toString(), agoraMs))
        limparCredencial(db)
    }

    /**
     * Apaga a credencial — e SOMENTE a credencial.
     *
     * O segredo do aparelho FICA: ele é identidade, não sessão. Apagá-lo
     * faria o aparelho voltar como outro e cair em `segredo_divergente`.
     * Nada aqui toca `gps_point`, `outbox_event` ou `term_ack`. É a diferença
     * entre "perdi o crachá" e "perdi o trabalho do dia": a fila local
     * sobrevive à revogação, e volta a sincronizar se o aparelho for
     * reautorizado.
     */
    suspend fun limparCredencial(db: EntregasDatabase) {
        db.deviceState().clear(EntregasDatabase.KEY_SESSION_TOKEN)
        db.deviceState().clear(KEY_TOKEN_EXPIRA_EM)
    }

    /** Troca de usuário ou logout: some a credencial e a identidade do motoboy. */
    suspend fun encerrarSessaoHumana(db: EntregasDatabase) {
        limparCredencial(db)
        db.deviceState().clear(EntregasDatabase.KEY_RIDER_ID)
    }

    /* -------------------------------------------------------------- */

    /**
     * Texto seguro para log ou mensagem de erro.
     *
     * O vazamento comum não é alguém logar o token de propósito: é o token vir
     * dentro do corpo de uma resposta de erro repassada inteira.
     */
    fun semSegredo(texto: String): String =
        br.com.tata.entregas.sync.semSegredo(texto)

    /** Só para o teste montar uma resposta de servidor sem depender de rede. */
    fun respostaDeTeste(token: String, validadeS: Long): JSONObject =
        JSONObject().apply {
            put("device_token", token)
            put("expires_in_s", validadeS)
        }
}
