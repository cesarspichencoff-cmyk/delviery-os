package br.com.tata.entregas.sync

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import javax.net.ssl.HttpsURLConnection

/**
 * Cliente HTTP do aparelho.
 *
 * Fala com DOIS servidores, e a fronteira é explícita no `SyncWorker`: a
 * PLATAFORMA (runtime crítico — sessão do aparelho e lote de GPS, o caminho
 * canônico do fato de campo) e o PILOTO (interface do motoboy, políticas,
 * termo, comandos operacionais — mantido em paralelo até migrar). A mesma
 * classe serve os dois; o que muda é a `baseUrl` e o token que vai junto.
 *
 * Erro é ESTRUTURADO, nunca exceção solta: quem chama precisa distinguir
 * "não deu para falar agora" (tenta de novo) de "o servidor recusou" (não
 * adianta insistir), e um `catch (e: Exception)` genérico apagaria isso.
 *
 * Nenhuma coordenada é escrita em log por este arquivo.
 */
sealed class ApiResult<out T> {
    data class Ok<T>(val value: T) : ApiResult<T>()
    /** Falha temporária: rede, timeout, 5xx. Vale retentar. */
    data class Retryable(val reason: String, val status: Int? = null) : ApiResult<Nothing>()
    /**
     * Recusa definitiva: 4xx. Retentar só repete o erro.
     *
     * `instruction` e `refusalClass` são o `instrucao` e a `classe` que a
     * plataforma põe no corpo, quando põem. O código HTTP sozinho não separa
     * "revogado, pare" de "unidade errada, renove" — ver [asPlatformDataResult].
     * `code` é o equivalente do piloto. `withdrawal` só existe na recusa por
     * autorização retirada: é o recibo que o aparelho confere antes de adotar.
     */
    data class Rejected(
        val reason: String,
        val status: Int,
        val instruction: String? = null,
        val refusalClass: String? = null,
        val code: String? = null,
        val withdrawal: WithdrawalNotice? = null,
    ) : ApiResult<Nothing>()

    /**
     * Credencial ausente, invalida ou vencida.
     *
     * Separada de [Rejected] de proposito. Antes, 401 caia em `Rejected` e o
     * lote era marcado `failed` para sempre — um ponto de GPS perdido porque
     * um token venceu. Sao coisas de natureza diferente: um lote malformado
     * nunca vai ser aceito; uma credencial vencida so precisa ser renovada.
     *
     * Como o `when` sobre um sealed class precisa ser exaustivo, acrescentar
     * esta variante faz o compilador apontar todo lugar que ainda tratava os
     * dois casos como um so.
     */
    data class Unauthorized(val reason: String, val status: Int) : ApiResult<Nothing>()
}

/** Retirada da autorização informada pela plataforma: de qual aparelho, e o recibo. */
data class WithdrawalNotice(val deviceId: String, val receipt: JSONObject)

/** A `classe` com que a plataforma recusa GPS de quem retirou a autorização. */
internal const val CONSENT_WITHDRAWN_CLASS = "consentimento_retirado"

/**
 * Uma resposta HTTP 2xx com JSON corrompido NAO e recusa do lote.
 * O servidor pode ter persistido os dados; reenviar com a mesma chave de
 * idempotencia e a unica saida que preserva a verdade e o trabalho de campo.
 */
internal fun interpretarRespostaHttp(status: Int, texto: String): ApiResult<JSONObject> =
    when {
        status in 200..299 -> try {
            ApiResult.Ok(if (texto.isBlank()) JSONObject() else JSONObject(texto))
        } catch (_: org.json.JSONException) {
            ApiResult.Retryable("resposta JSON invalida do servidor", status)
        }
        status == 401 -> ApiResult.Unauthorized(
            semSegredo(
                runCatching { JSONObject(texto).optString("human", texto) }.getOrDefault(texto),
            ),
            status,
        )
        status == 408 || status == 429 -> ApiResult.Retryable(
            "servidor respondeu $status", status,
        )
        status in 400..499 -> ApiResult.Rejected(
            semSegredo(
                runCatching { JSONObject(texto).optString("human", texto) }.getOrDefault(texto),
            ),
            status,
            instruction = campoDeRecusa(texto, "instrucao"),
            refusalClass = campoDeRecusa(texto, "classe"),
            code = campoDeRecusa(texto, "code"),
            withdrawal = avisoDeRetirada(texto),
        )
        else -> ApiResult.Retryable("servidor respondeu $status", status)
    }

/** Só um identificador curto; nada do corpo além disso é carregado adiante. */
private fun campoDeRecusa(texto: String, campo: String): String? =
    runCatching { JSONObject(texto).optString(campo, "") }
        .getOrDefault("")
        .takeIf { it.matches(Regex("[a-z_]{1,64}")) }

private fun avisoDeRetirada(texto: String): WithdrawalNotice? {
    val corpo = runCatching { JSONObject(texto) }.getOrNull() ?: return null
    if (corpo.optString("classe", "") != CONSENT_WITHDRAWN_CLASS) return null
    val recibo = corpo.optJSONObject("receipt") ?: return null
    return WithdrawalNotice(corpo.optString("device_id", ""), recibo)
}

class EntregasApi(
    private val baseUrl: String,
    private val tokenProvider: () -> String?,
    private val timeoutMs: Int = 15_000,
) {

    companion object {
        const val CLIENT_SCHEMA_VERSION = "android-client@1.0.0"
    }

    private fun open(path: String, method: String): HttpURLConnection {
        val conn = URL("$baseUrl$path").openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.connectTimeout = timeoutMs
        conn.readTimeout = timeoutMs
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        conn.setRequestProperty("X-Entregas-Client", CLIENT_SCHEMA_VERSION)
        tokenProvider()?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
        if (conn is HttpsURLConnection) {
            // Sem hostname verifier customizado e sem trust-all: o certificado
            // de desenvolvimento é aceito via network_security_config no build
            // debug, e não desativando a verificação em código.
            conn.instanceFollowRedirects = false
        }
        return conn
    }

    private fun request(path: String, method: String, body: JSONObject?): ApiResult<JSONObject> {
        var connection: HttpURLConnection? = null
        return try {
            val conn = open(path, method)
            connection = conn
            if (body != null) {
                conn.doOutput = true
                conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val status = conn.responseCode
            val stream = if (status in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use(BufferedReader::readText).orEmpty()
            interpretarRespostaHttp(status, text)
        } catch (e: java.io.IOException) {
            ApiResult.Retryable(e.javaClass.simpleName)
        } catch (_: org.json.JSONException) {
            // Erro de serializacao local/da resposta nao prova recusa do servidor.
            ApiResult.Retryable("erro de serializacao JSON")
        } finally {
            // Mesmo em timeout/IOException, libera conexao e recursos de rede.
            connection?.disconnect()
        }
    }

    /**
     * Bootstrap e renovação da credencial, na PLATAFORMA.
     *
     * Leva o segredo do aparelho — a única requisição em que ele sai do Room.
     * A resposta traz `device_token` e `expires_in_s`; nunca ecoa o segredo.
     */
    fun authenticateDevice(deviceId: String, deviceSecret: String, appVersion: String): ApiResult<JSONObject> =
        request(
            "/api/device/session",
            "POST",
            JSONObject().apply {
                put("device_id", deviceId)
                put("device_secret", deviceSecret)
                put("app_version", appVersion)
                put("client", CLIENT_SCHEMA_VERSION)
            },
        )

    /** Exchange platform-only device session for a short-lived pilot event credential.
     * This method talks to PLATFORM only; never forwards its bearer to pilot.
     */
    fun requestPilotWriteToken(expectedActor: String?, expectedDevice: String?): ApiResult<String> =
        classifyPilotDelegation(
            request("/api/device/pilot-delegation", "POST", JSONObject()),
            expectedActor,
            expectedDevice,
        )

    /** O mesmo, para as duas coisas do termo: registrar o aceite e a retirada. */
    fun requestPilotTermToken(expectedActor: String?, expectedDevice: String?): ApiResult<String> =
        classifyPilotDelegation(
            request("/api/device/pilot-term-delegation", "POST", JSONObject()),
            expectedActor,
            expectedDevice,
            PILOT_TERM_AUDIENCE,
        )

    fun health(): ApiResult<JSONObject> = request("/api/health", "GET", null)

    /**
     * Controle nativo de captura. O piloto continua dono da viagem; esta leitura
     * só pergunta se a viagem a que o foreground service está preso ainda deve
     * manter GPS ativo.
     */
    fun captureState(tripId: String): ApiResult<JSONObject> {
        val encoded = URLEncoder.encode(tripId, Charsets.UTF_8.name())
        return request("/api/device/capture-state?trip_id=$encoded", "GET", null)
    }

    /**
     * Envia um lote de pontos. O servidor deduplica por `idempotency_key`;
     * mandar duas vezes é seguro por construção.
     */
    fun sendPoints(
        points: List<JSONObject>,
        correlationId: String,
        tripGrants: List<String> = emptyList(),
    ): ApiResult<JSONObject> =
        request(
            "/api/gps/batch",
            "POST",
            JSONObject().apply {
                put("schema_version", CLIENT_SCHEMA_VERSION)
                put("correlation_id", correlationId)
                put("points", JSONArray(points))
                // X1: a plataforma só grava ponto de viagem com concessão do piloto.
                put("trip_grants", JSONArray(tripGrants))
            },
        )

    /** X1: concessões das viagens da fila de GPS, pela credencial delegada ao piloto. */
    fun tripGrants(tripIds: List<String>): ApiResult<JSONObject> =
        request(
            "/api/device/trip-grants",
            "POST",
            JSONObject().apply { put("trip_ids", JSONArray(tripIds)) },
        )

    /** Envia comandos operacionais para o domínio julgar. */
    fun sendEvents(events: List<JSONObject>, correlationId: String): ApiResult<JSONObject> =
        request(
            "/api/events/batch",
            "POST",
            JSONObject().apply {
                put("schema_version", CLIENT_SCHEMA_VERSION)
                put("correlation_id", correlationId)
                put("events", JSONArray(events))
            },
        )

    fun sendQueueDepth(pendingPoints: Int, pendingEvents: Int): ApiResult<JSONObject> =
        request(
            "/api/device/queue-depth",
            "POST",
            JSONObject().apply {
                put("pending_points", pendingPoints)
                put("pending_events", pendingEvents)
            },
        )

    /**
     * Aceite ou recusa do termo, com a credencial de termo do aparelho. A rota
     * `/api/term/acknowledge` é da página: sem a sessão do motoboy, só responde 401.
     */
    fun acknowledgeTerm(ack: JSONObject): ApiResult<JSONObject> =
        request("/api/term/acknowledge-native", "POST", ack)

    /** Retirada da autorização. O servidor exige o corpo exato, e devolve o recibo. */
    fun withdrawConsent(): ApiResult<JSONObject> =
        request("/api/term/withdraw-native", "POST", JSONObject().put("withdraw", true))
}
