/**
 * Verificação estrutural do projeto Android.
 *
 * Por que isto existe: não há JDK, Gradle nem Android SDK neste ambiente, e
 * portanto o projeto NÃO foi compilado. Sem compilador, o risco é entregar
 * uma pasta que parece um app e não é. Estes testes atacam exatamente esse
 * risco — eles verificam o que dá para verificar sem compilar:
 *
 *  - o projeto tem as peças que um projeto Gradle Android precisa ter;
 *  - toda dependência usada no Kotlin está declarada no build;
 *  - toda classe referenciada entre arquivos existe;
 *  - toda permissão usada está no manifesto, e nenhuma a mais;
 *  - as regras de privacidade estão no código, não só no comentário;
 *  - e o mais importante: a fórmula de idempotência do Kotlin é IDÊNTICA
 *    à do TypeScript. Se elas divergirem, o servidor para de deduplicar e a
 *    fila offline duplica ponto no reenvio — falha silenciosa e cara.
 *
 * O que estes testes NÃO provam: que o Kotlin compila, que o serviço roda,
 * que a notificação aparece. Isso exige `./gradlew` e um aparelho.
 */

import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { pointId } from "../gps/validate";
import { modeloDoDialogo } from "./webview-dialog-model";

const ROOT = process.cwd();
const ANDROID = join(ROOT, "android");

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
  } catch (e) {
    failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Remove comentários antes de procurar por código.
 *
 * Sem isto o teste mede prosa: um comentário dizendo "ACCESS_BACKGROUND_LOCATION
 * NÃO é declarada" fazia o teste acusar que ela estava declarada. O que
 * interessa é o que o compilador vê.
 */
function stripComments(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, " ") // XML
    .replace(/\/\*[\s\S]*?\*\//g, " ") // bloco
    .replace(/\/\/.*/g, " "); // linha
}

function read(rel: string): string {
  const p = join(ANDROID, rel);
  assert.ok(existsSync(p), `arquivo ausente: android/${rel}`);
  return readFileSync(p, "utf8");
}

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const kotlinFiles = walk(join(ANDROID, "app", "src")).filter((f) => f.endsWith(".kt"));
const kotlinSource = kotlinFiles.map((f) => readFileSync(f, "utf8")).join("\n");
const mainKotlin = kotlinFiles
  .filter((f) => f.includes(`${join("src", "main")}`))
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");
/** Versões sem comentário — usadas por tudo que verifica CÓDIGO. */
const kotlinCode = stripComments(kotlinSource);
const mainKotlinCode = stripComments(mainKotlin);

/* ------------------------------------------------------------------ *
 * 1. O projeto existe e está completo
 * ------------------------------------------------------------------ */

test("projeto Gradle tem os arquivos obrigatórios", () => {
  for (const f of [
    "settings.gradle.kts",
    "build.gradle.kts",
    "gradle.properties",
    "gradle/libs.versions.toml",
    "gradle/wrapper/gradle-wrapper.properties",
    "app/build.gradle.kts",
    "app/proguard-rules.pro",
    "app/src/main/AndroidManifest.xml",
  ]) {
    assert.ok(existsSync(join(ANDROID, f)), `falta android/${f}`);
  }
});

test("há código Kotlin de verdade, não esqueleto vazio", () => {
  assert.ok(kotlinFiles.length >= 8, `poucos arquivos Kotlin: ${kotlinFiles.length}`);
  const lines = kotlinSource.split("\n").length;
  assert.ok(lines > 800, `código Kotlin curto demais: ${lines} linhas`);
});

test("package name próprio e coerente entre manifesto e build", () => {
  const build = read("app/build.gradle.kts");
  assert.match(build, /namespace = "br\.com\.tata\.entregas"/);
  assert.match(build, /applicationId = "br\.com\.tata\.entregas"/);
  for (const f of kotlinFiles) {
    const src = readFileSync(f, "utf8");
    assert.match(
      src,
      /^package br\.com\.tata\.entregas/m,
      `pacote errado em ${relative(ROOT, f)}`,
    );
  }
});

test("debug e release configurados, sem chave de assinatura no repositório", () => {
  const build = read("app/build.gradle.kts");
  assert.match(build, /debug \{/);
  assert.match(build, /release \{/);
  assert.match(build, /isMinifyEnabled = true/);
  assert.equal(/signingConfigs/.test(build), false, "nenhuma config de assinatura versionada");
  assert.equal(/storePassword|keyPassword|keyAlias/.test(build), false, "nenhuma senha no build");
});

/* ------------------------------------------------------------------ *
 * 2. Dependências: tudo que o código usa está declarado
 * ------------------------------------------------------------------ */

test("toda biblioteca usada no Kotlin está declarada no build", () => {
  const build = read("app/build.gradle.kts");
  const versions = read("gradle/libs.versions.toml");
  const required: Array<[string, RegExp, RegExp]> = [
    ["Room", /androidx\.room/, /room\.runtime/],
    ["WorkManager", /androidx\.work/, /work\.runtime/],
    ["Fused Location", /com\.google\.android\.gms\.location/, /play\.services\.location/],
    ["Coroutines", /kotlinx\.coroutines/, /coroutines\.android/],
    ["AppCompat", /androidx\.appcompat/, /androidx\.appcompat/],
    ["Lifecycle", /androidx\.lifecycle/, /androidx\.lifecycle/],
    ["Core KTX", /androidx\.core/, /androidx\.core\.ktx/],
  ];
  for (const [nome, importPattern, depPattern] of required) {
    if (importPattern.test(mainKotlin)) {
      assert.match(build, depPattern, `${nome} é usado no Kotlin mas não está no build.gradle.kts`);
    }
  }
  // Room usa processador de anotação: sem KSP, @Dao não gera implementação.
  assert.match(build, /ksp\(libs\.room\.compiler\)/, "Room sem processador KSP não compila");
  assert.match(versions, /\[versions\]/);
  assert.match(versions, /\[libraries\]/);
  assert.match(versions, /\[plugins\]/);
});

test("catálogo de versões não tem alias órfão no build", () => {
  const build = read("app/build.gradle.kts");
  const versions = read("gradle/libs.versions.toml");
  const used = [...build.matchAll(/libs\.([a-zA-Z0-9.]+)/g)].map((m) => m[1]);
  for (const alias of new Set(used)) {
    // libs.plugins.x -> seção [plugins]; libs.x.y -> [libraries] com hífen
    const key = alias.replace(/^plugins\./, "").replace(/\./g, "-");
    assert.ok(
      versions.includes(`${key} =`),
      `alias libs.${alias} não existe em libs.versions.toml (esperado "${key}")`,
    );
  }
});

test("toda classe do projeto referenciada entre arquivos existe", () => {
  const declared = new Set<string>();
  for (const f of kotlinFiles) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/^(?:internal |private )?(?:abstract |open |data |sealed )*(?:class|object|interface|enum class) (\w+)/gm)) {
      declared.add(m[1]);
    }
  }
  const projectImports = [...mainKotlin.matchAll(/^import br\.com\.tata\.entregas\.[\w.]*?(\w+)$/gm)]
    .map((m) => m[1])
    .filter((n) => /^[A-Z]/.test(n));
  for (const name of new Set(projectImports)) {
    if (name === "BuildConfig" || name === "R") continue; // gerados pelo build
    assert.ok(declared.has(name), `import de br.com.tata.entregas...${name}, mas a classe não existe`);
  }
});

/* ------------------------------------------------------------------ *
 * 3. Manifesto e permissões
 * ------------------------------------------------------------------ */

test("permissões usadas estão declaradas — e nada além do necessário", () => {
  const manifest = stripComments(read("app/src/main/AndroidManifest.xml"));
  for (const p of [
    "ACCESS_FINE_LOCATION",
    "ACCESS_COARSE_LOCATION",
    "FOREGROUND_SERVICE",
    "FOREGROUND_SERVICE_LOCATION",
    "POST_NOTIFICATIONS",
    "INTERNET",
  ]) {
    assert.ok(manifest.includes(p), `permissão ausente: ${p}`);
  }
  // Background location daria acesso FORA da viagem — o contrato proíbe.
  assert.equal(
    manifest.includes("ACCESS_BACKGROUND_LOCATION"),
    false,
    "ACCESS_BACKGROUND_LOCATION não pode ser declarada",
  );
  for (const p of ["READ_CONTACTS", "READ_PHONE_STATE", "CAMERA", "RECORD_AUDIO", "READ_SMS"]) {
    assert.equal(manifest.includes(p), false, `permissão desnecessária declarada: ${p}`);
  }
});

test("serviço declarado como foregroundServiceType location e não exportado", () => {
  const manifest = read("app/src/main/AndroidManifest.xml");
  assert.match(manifest, /android:name="\.location\.TripLocationService"/);
  assert.match(manifest, /android:foregroundServiceType="location"/);
  assert.match(manifest, /android:exported="false"/);
});

test("tráfego em texto puro é proibido, inclusive no debug", () => {
  const manifest = read("app/src/main/AndroidManifest.xml");
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  const release = read("app/src/main/res/xml/network_security_config.xml");
  const debug = read("app/src/main/res/xml/network_security_config_debug.xml");
  assert.match(release, /cleartextTrafficPermitted="false"/);
  assert.match(debug, /cleartextTrafficPermitted="false"/);
  // O certificado local vale por confiança de usuário, não desligando TLS.
  assert.match(debug, /<certificates src="user" \/>/);
  assert.equal(
    /<certificates src="user"/.test(release),
    false,
    "release não pode confiar em certificado instalado pelo usuário",
  );
});

test("backup e transferência não levam o banco com coordenadas", () => {
  const manifest = read("app/src/main/AndroidManifest.xml");
  assert.match(manifest, /android:allowBackup="false"/);
  const rules = read("app/src/main/res/xml/data_extraction_rules.xml");
  assert.match(rules, /<exclude domain="database" path="\." \/>/);
});

/* ------------------------------------------------------------------ *
 * 4. Idempotência atravessa as duas linguagens
 * ------------------------------------------------------------------ */

test("fórmula de point_id do Kotlin é idêntica à do TypeScript", () => {
  const src = read("app/src/main/java/br/com/tata/entregas/location/CanonicalPoint.kt");
  const m = src.match(/fun pointId\([^)]*\)\s*:\s*String\s*=\s*\n?\s*"([^"]+)"/);
  assert.ok(m, "não encontrei a fórmula de pointId no Kotlin");
  // Kotlin: "gps:$deviceId:$tripId:$occurredAt"
  const kotlinTemplate = m![1]
    .replace("$deviceId", "dev-1")
    .replace("$tripId", "trip-1")
    .replace("$occurredAt", "2026-04-01T12:00:00.000Z");
  const tsValue = pointId("dev-1", "trip-1", "2026-04-01T12:00:00.000Z");
  assert.equal(
    kotlinTemplate,
    tsValue,
    "Kotlin e TypeScript geram point_id diferentes — a deduplicação do servidor quebraria",
  );
});

test("Kotlin usa a mesma schema_version de GPS do TypeScript", () => {
  const src = read("app/src/main/java/br/com/tata/entregas/location/CanonicalPoint.kt");
  assert.match(src, /const val SCHEMA_VERSION = "gps@1\.0\.0"/);
});

test("chave primária do Room é o point_id, com inserção IGNORE", () => {
  const src = read("app/src/main/java/br/com/tata/entregas/data/EntregasDatabase.kt");
  assert.match(src, /@PrimaryKey val pointId: String/);
  assert.match(src, /@Insert\(onConflict = OnConflictStrategy\.IGNORE\)/);
  assert.equal(
    /fallbackToDestructiveMigration/.test(stripComments(src)),
    false,
    "migração destrutiva apagaria ponto de viagem",
  );
});

/* ------------------------------------------------------------------ *
 * 5. Privacidade e travas — no código, não só no comentário
 * ------------------------------------------------------------------ */

test("não existe caminho que ligue o serviço sem trip_id", () => {
  const svc = read("app/src/main/java/br/com/tata/entregas/location/TripLocationService.kt");
  assert.match(svc, /require\(tripId\.isNotBlank\(\)\)/, "start() exige trip_id");
  assert.match(svc, /if \(stored\.isNullOrBlank\(\)\)[\s\S]{0,120}stopBecause/,
    "recriação sem viagem ativa não pode voltar a rastrear");
  const bridge = stripComments(read("app/src/main/java/br/com/tata/entregas/bridge/EntregasBridge.kt"));
  const start = bridge.match(/@JavascriptInterface\s+fun startTripCapture\(proof: String\?, tripId: String\?\) \{([^}]+)\}/);
  assert.match(start?.[1] ?? "",
    /^\s*if \(!authorized\(proof\) \|\| tripId\.isNullOrBlank\(\)\) return\s*handler\.startTripCapture\(tripId\)\s*$/,
    "a ponte só inicia captura com origem autorizada e trip_id preenchido");
});

test("o portão é consultado antes de pedir posição ao Fused", () => {
  const svc = stripComments(
    read("app/src/main/java/br/com/tata/entregas/location/TripLocationService.kt"),
  );
  const gateAt = svc.indexOf("GateSnapshot.evaluate");
  const requestAt = svc.indexOf("fused.requestLocationUpdates");
  assert.ok(gateAt > 0, "serviço não consulta o portão");
  assert.ok(requestAt > 0, "serviço não pede posição");
  assert.ok(gateAt < requestAt, "portão precisa vir antes de requestLocationUpdates");
  assert.match(svc, /if \(!gate\.allowed\)[\s\S]{0,200}stopBecause/, "portão bloqueado derruba o serviço");
  const gateCalls = svc.match(/GateSnapshot\.evaluate/g) ?? [];
  assert.ok(gateCalls.length >= 2, "portão precisa ser reavaliado durante a viagem, não só no beginTrip");
  const verifyAt = svc.indexOf("private suspend fun verifyCaptureState");
  const localGateAt = svc.indexOf("GateSnapshot.evaluate", verifyAt);
  const networkAt = svc.indexOf("NetworkState.isOnline", verifyAt);
  assert.ok(verifyAt > 0 && localGateAt > verifyAt, "loop de controle precisa reavaliar o portão local");
  assert.ok(networkAt > localGateAt, "permissão/localização local devem ser avaliadas mesmo offline");
});

test("primeira inscrição no Fused não corre contra remove assíncrono", () => {
  const svc = stripComments(
    read("app/src/main/java/br/com/tata/entregas/location/TripLocationService.kt"),
  );
  assert.match(svc, /if \(previous == null\) \{\s*register\(\)/,
    "primeira inscrição precisa registrar sem remove prévio");
  assert.match(svc, /removeLocationUpdates\(previous\)\.addOnCompleteListener[\s\S]{0,200}removed\.isSuccessful\) register\(\)/,
    "troca de cadência precisa esperar remove terminar antes de registrar de novo");
  // Android sem GMS: a falha assíncrona deve fazer fallback nativo
  // COM autorização vigente; se não houver backend, encerrar a captura.
  const failureAt = svc.indexOf(".addOnFailureListener {");
  const failureEnd = svc.indexOf("} catch (e: SecurityException)", failureAt);
  assert.ok(failureAt > 0 && failureEnd > failureAt,
    "caminho da falha assíncrona do Fused deve existir");
  const fallback = svc.slice(failureAt, failureEnd);
  assert.match(fallback, /if \(!sessions\.isCurrent\(registration\)\) return@addOnFailureListener/,
    "falha tardia não pode reativar uma viagem encerrada");
  assert.match(fallback, /selectBackend\(manager, nativeOnly = true\)/,
    "falha do GMS deve reavaliar disponibilidade e permissão nativas");
  assert.match(fallback, /requestSystemUpdates\(manager, native, decision, session\)/,
    "fallback precisa inscrever o backend nativo sob sessão válida");
  assert.match(fallback, /else\s*\{\s*stopBecause\("falha_inscricao_localizacao", session\)/,
    "sem backend nativo o serviço deve parar, nunca anunciar GPS ativo");
  const systemUpdates = svc.slice(svc.indexOf("private fun requestSystemUpdates("),
    svc.indexOf("private fun createCallback("));
  assert.match(systemUpdates, /manager\.requestLocationUpdates\(/,
    "fallback deve realmente registrar listener do Android");
  assert.match(systemUpdates, /catch \(e: SecurityException\)\s*\{\s*stopBecause\("permissao_revogada", session\)/,
    "falha de permissão no fallback exige parada");
  assert.match(systemUpdates, /catch \(e: IllegalArgumentException\)\s*\{\s*stopBecause\("provedor_localizacao_indisponivel", session\)/,
    "provedor nativo inválido exige parada");
  assert.match(systemUpdates, /removeLocationUpdates\(previousFused\)\.addOnCompleteListener/,
    "remoção do callback Fused anterior deve preceder inscrição nativa");
});

test("stop remove o callback do Fused e limpa a viagem ativa", () => {
  const svc = read("app/src/main/java/br/com/tata/entregas/location/TripLocationService.kt");
  const stopBody = svc.slice(svc.indexOf("private fun stopBecause"));
  assert.match(stopBody, /^private fun stopBecause[\s\S]+?dropLocationCallbacks\(\)[\s\S]+?\n {4}\}\n/, "a parada retira o GPS");
  assert.match(stopBody, /callback\?\.let \{ fused\.removeLocationUpdates\(it\)/);
  assert.match(stopBody, /clear\(EntregasDatabase\.KEY_ACTIVE_TRIP\)/);
  assert.match(stopBody, /stopSelf\(\)/);
});

test("nenhuma coordenada é escrita em log pelo código Android", () => {
  const logCalls = [...mainKotlinCode.matchAll(/Log\.[dviwe]\([^)]*\)/g)].map((m) => m[0]);
  for (const call of logCalls) {
    for (const term of ["latitude", "longitude", "point.lat", "point.lon", "coords"]) {
      assert.equal(
        call.toLowerCase().includes(term),
        false,
        `log com coordenada: ${call}`,
      );
    }
  }
  assert.equal(
    /println\(/.test(mainKotlinCode),
    false,
    "println em app Android vaza para o logcat sem controle",
  );
});

test("notificação tem regra de conteúdo aplicada, não só documentada", () => {
  const n = read("app/src/main/java/br/com/tata/entregas/notify/TripNotification.kt");
  assert.match(n, /require\(isSafe\(TEXT\)\)/);
  assert.match(n, /require\(isSafe\(statusLine\)\)/);
  assert.match(n, /TATÁ Entregas — localização ativa durante a viagem/);
});

test("o WebView é trancado na origem do piloto e sem geolocalização própria", () => {
  const a = read("app/src/main/java/br/com/tata/entregas/ui/MainActivity.kt");
  assert.match(a, /setGeolocationEnabled\(false\)/, "quem captura é o serviço nativo");
  assert.match(a, /MIXED_CONTENT_NEVER_ALLOW/);
  assert.match(a, /allowFileAccess = false/);
  assert.match(a, /class OriginLockedClient/);
});

test("WebView: superfície reduzida — sem arquivo, janela, download ou form data", () => {
  const a = stripComments(read("app/src/main/java/br/com/tata/entregas/ui/MainActivity.kt"));
  for (const [regra, padrao] of [
    ["acesso a arquivo por file://", /allowFileAccessFromFileURLs = false/],
    ["acesso universal por file://", /allowUniversalAccessFromFileURLs = false/],
    ["banco do WebView", /databaseEnabled = false/],
    ["popup automático", /javaScriptCanOpenWindowsAutomatically = false/],
    ["múltiplas janelas", /setSupportMultipleWindows\(false\)/],
    ["autocompletar de formulário", /saveFormData = false/],
    ["download", /setDownloadListener/],
    ["cookie de terceiro", /setAcceptThirdPartyCookies\([^,]+, false\)/],
  ] as Array<[string, RegExp]>) {
    assert.match(a, padrao, `WebView sem trava de ${regra}`);
  }
});

test("inspeção remota do WebView só existe em debug", () => {
  const a = stripComments(read("app/src/main/java/br/com/tata/entregas/ui/MainActivity.kt"));
  assert.match(
    a,
    /setWebContentsDebuggingEnabled\(BuildConfig\.DEBUG\)/,
    "em release, USB conectado poderia ler a tela e chamar a ponte",
  );
  assert.equal(
    /setWebContentsDebuggingEnabled\(true\)/.test(a),
    false,
    "debugging nunca pode ser ligado incondicionalmente",
  );
});

test("certificado inválido é sempre recusado — nunca proceed()", () => {
  const a = stripComments(read("app/src/main/java/br/com/tata/entregas/ui/MainActivity.kt"));
  assert.match(a, /override fun onReceivedSslError/, "a decisão precisa ser explícita no código");
  assert.match(a, /handler\?\.cancel\(\)/);
  assert.equal(
    /handler\??\.proceed\(\)/.test(a),
    false,
    "aceitar certificado inválido anula o HTTPS inteiro",
  );
});

test("nenhuma credencial viaja em URL", () => {
  // Token vai por header Authorization. Query string entra em histórico,
  // em log de servidor e em Referer.
  for (const f of kotlinFiles) {
    const src = stripComments(readFileSync(f, "utf8"));
    for (const padrao of [/\?token=/, /&token=/, /\?password=/, /\?senha=/]) {
      assert.equal(
        padrao.test(src),
        false,
        `credencial em URL em ${relative(ROOT, f)}`,
      );
    }
  }
  const api = stripComments(read("app/src/main/java/br/com/tata/entregas/sync/EntregasApi.kt"));
  assert.match(api, /setRequestProperty\("Authorization", "Bearer \$it"\)/);
});

test("nenhum trust-all de TLS no cliente HTTP", () => {
  const api = read("app/src/main/java/br/com/tata/entregas/sync/EntregasApi.kt");
  for (const perigo of [
    "setHostnameVerifier",
    "TrustAllCerts",
    "X509TrustManager",
    "ALLOW_ALL_HOSTNAME_VERIFIER",
    "setDefaultSSLSocketFactory",
  ]) {
    assert.equal(
      stripComments(api).includes(perigo),
      false,
      `desvio de TLS encontrado: ${perigo}`,
    );
  }
});

test("nenhum identificador de aparelho persistente do sistema é usado", () => {
  for (const proibido of ["ANDROID_ID", "getDeviceId", "getImei", "getSubscriberId", "getMacAddress"]) {
    assert.equal(
      mainKotlinCode.includes(proibido),
      false,
      `identificador não pseudonimizado: ${proibido}`,
    );
  }
  const g = read("app/src/main/java/br/com/tata/entregas/location/GateSnapshot.kt");
  assert.match(g, /UUID\.randomUUID\(\)/, "device_id é pseudônimo gerado localmente");
});

test("nenhum segredo, token ou URL de produção embutido no Kotlin", () => {
  assert.equal(/BEGIN (RSA |EC )?PRIVATE KEY/.test(kotlinSource), false);
  const build = read("app/build.gradle.kts");
  assert.match(build, /entregas\.baseUrl/, "endereço vem de propriedade do Gradle");
  assert.equal(
    /https:\/\/(?!10\.0\.2\.2)[a-z0-9-]+\.[a-z]{2,}/i.test(mainKotlinCode),
    false,
    "URL externa embutida no Kotlin",
  );
});

test("token e segredo do aparelho ficam cifrados com Android Keystore", () => {
  const session = read("app/src/main/java/br/com/tata/entregas/sync/DeviceSession.kt");
  const cipher = read("app/src/main/java/br/com/tata/entregas/sync/LocalSecretCipher.kt");
  assert.match(cipher, /KeyStore\.getInstance\("AndroidKeyStore"\)/);
  assert.match(cipher, /AES\/GCM\/NoPadding/);
  assert.match(cipher, /updateAAD\(purpose\.toByteArray/);
  assert.match(cipher, /setRandomizedEncryptionRequired\(true\)/);
  assert.match(cipher, /@Synchronized\s+private fun key\(\)/, "primeiro uso concorrente não pode rotacionar a chave");
  assert.match(session, /LocalSecretCipher\.seal\(PURPOSE_DEVICE_SECRET, clear\)/);
  assert.match(session, /LocalSecretCipher\.seal\(PURPOSE_SESSION_TOKEN, token\)/);
  assert.match(session, /LocalSecretCipher\.open\(PURPOSE_SESSION_TOKEN, stored\)/);
  assert.match(session, /LocalSecretCipher\.open\(PURPOSE_DEVICE_SECRET, stored\)/);
  assert.doesNotMatch(
    session,
    /DeviceStateEntity\(EntregasDatabase\.KEY_SESSION_TOKEN,\s*token\s*,/,
    "token novo não pode ser gravado em claro",
  );
});

test("o domínio não é duplicado no Kotlin", () => {
  // Máquina de estados, validação de transição e confirmação de entrega são
  // do servidor. O Kotlin captura, guarda e envia — mais nada.
  for (const proibido of [
    "applyArrivalDetected",
    "applyDeliveryConfirmed",
    "evaluateReturn",
    "closeTripAutomatic",
    "INVALID_TRANSITION",
  ]) {
    assert.equal(
      kotlinCode.includes(proibido),
      false,
      `regra de domínio duplicada no Kotlin: ${proibido}`,
    );
  }
});

/* ------------------------------------------------------------------ *
 * 6. Sincronização
 * ------------------------------------------------------------------ */

test("worker aplica recibos por ponto e preserva recusas sem recibo individual", () => {
  const worker = stripComments(read("app/src/main/java/br/com/tata/entregas/sync/SyncWorker.kt"));
  const gps = worker.slice(worker.indexOf("internal suspend fun applyGpsBatchResponse("), worker.indexOf("class SyncWorker"));
  assert.match(gps, /decideGpsReceipt\(/);
  assert.match(gps, /markSent\(decision\.sentIds\)/);
  assert.match(gps, /markRejected\(\s*decision\.rejected\.map \{ it\.pointId \},\s*"gps_recusa_individual_recebida",?\s*\)/);
  assert.match(gps, /is ApiResult\.Retryable -> \{\s*db\.gpsPoints\(\)\.markFailed\(ids, r\.reason\)/);
  assert.match(gps, /is ApiResult\.Unauthorized -> \{\s*db\.gpsPoints\(\)\.markFailed\(ids, r\.reason\)\s*GpsBatchOutcome\(credentialRefused = true\)/);
  const refusal = gps.match(/is ApiResult\.Rejected -> \{\s*if \(r\.status == 400 \|\| r\.status == 403\) \{([\s\S]+?)\}\s*else \{([\s\S]+?)\}\s*\}/);
  assert.ok(refusal, "o worker trata 400/403 de domínio separadamente das recusas sem recibo");
  assert.match(refusal[1], /markRejected\(ids, "lote_gps_rejeitado_http_\$\{r\.status\}"\)/);
  assert.match(refusal[2], /markFailed\(ids, "lote_gps_sem_recibo_http_\$\{r\.status\}"\)/);
  assert.match(refusal[2], /GpsBatchOutcome\(unreceiptedBatchBlocked = true\)/);
  assert.doesNotMatch(refusal[2], /markRejected|markSent/);
  assert.match(worker, /Result\.retry\(\)/);
});

test("erro do servidor distingue retentável de recusa definitiva", () => {
  const api = read("app/src/main/java/br/com/tata/entregas/sync/EntregasApi.kt");
  assert.match(api, /status in 400\.\.499 -> ApiResult\.Rejected/);
  assert.match(api, /else -> ApiResult\.Retryable/);
});

test("sincronização exige rede e não deixa backoff antigo bloquear fato novo", () => {
  const w = read("app/src/main/java/br/com/tata/entregas/sync/SyncWorker.kt");
  assert.match(w, /setRequiredNetworkType\(NetworkType\.CONNECTED\)/);
  assert.match(w, /BackoffPolicy\.LINEAR/);
  assert.match(w, /FAST_RETRY_RUNS = 3/);
  assert.match(w, /entregas-sync-now-v2/);
  assert.match(w, /entregas-sync-periodic-v2/);
  assert.match(w, /cancelUniqueWork\(LEGACY_UNIQUE_NOW\)/);
  assert.match(w, /ExistingWorkPolicy\.KEEP/, "não cancela sync em curso nem empilha um trabalho por ponto");
  assert.doesNotMatch(w, /BackoffPolicy\.EXPONENTIAL/);
});

test("lote sai ordenado e a sequência sobrevive a concorrência, restart e expurgo", () => {
  const db = read("app/src/main/java/br/com/tata/entregas/data/EntregasDatabase.kt");
  const svc = read("app/src/main/java/br/com/tata/entregas/location/TripLocationService.kt");
  assert.match(db, /ORDER BY sequenceLocal ASC/);
  assert.match(db, /KEY_GPS_SEQUENCE = "gps_sequence_local"/);
  assert.match(db, /withTransaction/);
  assert.match(db, /maxOf\(persisted, gpsPoints\(\)\.maxSequence\(\)\)/);
  assert.match(svc, /Mutex\(\)/);
  assert.match(svc, /DurableLocationPublication\.store\(/);
  const store = read("app/src/main/java/br/com/tata/entregas/location/DurableLocationPublication.kt");
  assert.match(store, /db\.withTransaction \{\s*if \(ConsentWithdrawal\.isWithdrawn\(db\) \|\| TripLocalEnd\.isEnded\(db, point\.tripId\)\) -1L\s*else db\.insertGpsSequenced\(point, nowMs\)/);
});

test("expurgo de retenção só remove o que já subiu", () => {
  const db = read("app/src/main/java/br/com/tata/entregas/data/EntregasDatabase.kt");
  assert.match(db, /DELETE FROM gps_point WHERE syncState = 'sent' AND createdAtMs < :beforeMs/);
});

test("retenção local depende do termo aceito e da identidade vinda da plataforma", () => {
  const policy = read("app/src/main/java/br/com/tata/entregas/location/GateSnapshot.kt");
  const worker = read("app/src/main/java/br/com/tata/entregas/sync/SyncWorker.kt");
  const session = read("app/src/main/java/br/com/tata/entregas/sync/DeviceSession.kt");
  assert.match(policy, /findAcceptedOnDevice\(riderId, hash, deviceId\)/);
  assert.match(policy, /KEY_LOCAL_RETENTION_TERM_HASH/);
  assert.match(worker, /LocalRetentionPolicy\.cutoffMs\(agoraMs, policyStore\.localRetentionDays\(db\)\)/);
  assert.match(worker, /purgeSyncedBeforeExcludingTrip\(cutoff, activeTrip\)/);
  assert.match(worker, /!riderConhecido \|\| DeviceSession\.precisaAutenticar/);
  assert.match(session, /optString\("actor_id", ""\)/);
  assert.match(session, /KEY_RIDER_ID, actorId/);
});

/* ------------------------------------------------------------------ *
 * 7. Testes do lado Kotlin existem
 * ------------------------------------------------------------------ */

test("existem testes unitários e instrumentados escritos", () => {
  const unit = kotlinFiles.filter((f) => f.includes(join("src", "test")));
  const instr = kotlinFiles.filter((f) => f.includes(join("src", "androidTest")));
  assert.ok(unit.length > 0, "nenhum teste unitário Kotlin");
  assert.ok(instr.length > 0, "nenhum teste instrumentado");
  const all = [...unit, ...instr].map((f) => readFileSync(f, "utf8")).join("\n");
  const count = (all.match(/@Test/g) ?? []).length;
  assert.ok(count >= 25, `poucos testes Kotlin: ${count}`);
});

test("fixtures Kotlin usam coordenada sintética, nunca real", () => {
  const tests = kotlinFiles
    .filter((f) => f.includes(join("src", "test")) || f.includes(join("src", "androidTest")))
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  const coords = [...tests.matchAll(/-?\d{1,3}\.\d{4,}/g)].map((m) => m[0]);
  assert.deepEqual(coords, [], `coordenada com precisão real em fixture: ${coords.join(", ")}`);
});

/* ------------------------------------------------------------------ *
 * 7. Ponte com a rider-mobile (Q-018)
 * ------------------------------------------------------------------ */

const BRIDGE_KT = "app/src/main/java/br/com/tata/entregas/bridge/EntregasBridge.kt";
const MAIN_KT = "app/src/main/java/br/com/tata/entregas/ui/MainActivity.kt";

/** Corpo de uma função Kotlin (do nome até a próxima `override fun`). */
function funBody(code: string, name: string): string {
  const i = code.indexOf(`fun ${name}(`);
  assert.ok(i >= 0, `função ausente: ${name}`);
  const j = code.indexOf("override fun ", i + 10);
  return code.slice(i, j > i ? j : undefined);
}

test("Q018 a ponte repassa as políticas do servidor ao PolicyStore, sem regra própria", () => {
  const bridge = stripComments(read(BRIDGE_KT));
  assert.match(bridge,
    /@JavascriptInterface\s+fun applyServerPolicies\(proof: String\?, json: String\?\): String\s*=\s*if \(authorized\(proof\)\) handler\.applyServerPoliciesJson\(json\.orEmpty\(\)\) else deniedJson\(\)/);
  const body = funBody(stripComments(read(MAIN_KT)), "applyServerPoliciesJson");
  assert.match(body, /PolicyStore\.applyServerPolicies\(db, JSONObject\(json\)\)/);
  // Guardar é tudo o que ela faz: nada de ligar serviço ou decidir captura.
  for (const proibido of ["TripLocationService", "startTripCapture", "CaptureGate"]) {
    assert.equal(body.includes(proibido), false, `applyServerPoliciesJson não pode usar ${proibido}`);
  }
});

test("Q018 capacidades levam o pseudônimo do aparelho — nunca o segredo", () => {
  const body = funBody(stripComments(read(MAIN_KT)), "capabilitiesJson");
  assert.match(body, /put\("device_id", runBlocking \{ DeviceId\.ensure\(db\) \}\)/);
  assert.equal(/secret|segredo|token/i.test(body), false, "capacidades não podem carregar segredo");
});

test("Q018 o WebView mostra os diálogos da página — a saída não morre num confirm() cancelado", () => {
  // Sem WebChromeClient, o WebView cancela o confirm() em silêncio e a página
  // recebe false (Chromium, WebViewContentsClientAdapter.handleJsConfirm:
  // `mWebChromeClient == null` -> `receiver.cancel()`). A rider-mobile confirma
  // a saída e a entrega por confirm(): sem o cliente, a saída nunca chega ao
  // domínio e a captura nunca liga.
  const PAGINA = join(ROOT, "src/entregas/ui/rider-mobile");
  const paginaUsaDialogo = readdirSync(PAGINA)
    .filter((f) => f.endsWith(".js"))
    .some((f) => /\b(confirm|alert|prompt)\(/.test(stripComments(readFileSync(join(PAGINA, f), "utf8"))));
  assert.ok(paginaUsaDialogo, "a rider-mobile deixou de usar diálogo JS — rever esta trava");
  assert.match(
    stripComments(read(MAIN_KT)),
    /\bwebChromeClient = WebChromeClient\(\)/,
    "sem o WebChromeClient padrão, o confirm() da saída devolve false no aparelho",
  );
  // O padrão, sem override, recusa permissão, arquivo e janela. Um cliente
  // próprio poderia conceder: aí é decisão de segurança, visível no diff.
  assert.equal(/:\s*WebChromeClient\(\)\s*\{/.test(mainKotlinCode), false, "WebChromeClient próprio exige revisão de segurança");
  for (const perigo of ["onPermissionRequest", "onShowFileChooser", "onCreateWindow", "onGeolocationPermissionsShowPrompt"]) {
    assert.equal(mainKotlinCode.includes(perigo), false, `override de ${perigo} exige revisão de segurança`);
  }
});

test("Q018 as provas com navegador tratam o diálogo como o app: o modelo lê a MainActivity", () => {
  // O ensaio e o rider-bridge aceitam ou cancelam confirm() conforme este modelo.
  // Ele tem de separar os três casos a partir do Kotlin, não de quem escreve a prova.
  const real = read(MAIN_KT);
  assert.equal(modeloDoDialogo(real), "mostra", "a MainActivity de hoje registra o cliente padrão");
  const linha = /^\s*webChromeClient = WebChromeClient\(\)\s*$/m;
  assert.match(real, linha);
  assert.equal(modeloDoDialogo(real.replace(linha, "")), "cancela", "sem a linha (o import sobra) o WebView cancela");
  assert.equal(
    modeloDoDialogo(real.replace(linha, "            webChromeClient = object : WebChromeClient() {}")),
    "desconhecido",
    "cliente próprio não é suposto",
  );
  assert.equal(modeloDoDialogo(real.replace(linha, "            // webChromeClient = WebChromeClient()")), "cancela", "comentário não registra nada");
});

test("Q018 aceite com aparelho divergente é recusado ANTES de gravar", () => {
  const body = funBody(stripComments(read(MAIN_KT)), "recordTermAcknowledgement");
  const trava = body.indexOf('require(o.getString("device_id") == DeviceId.ensure(db))');
  const grava = body.indexOf("db.termAcks().insert(");
  const riderWrite = /db\.deviceState\(\)\.put\([\s\S]*?KEY_RIDER_ID/.test(body);
  assert.ok(trava >= 0, "trava de aparelho ausente");
  assert.ok(trava < grava, "a trava precisa vir antes de gravar o aceite");
  assert.equal(riderWrite, false, "aceite da WebView nao pode trocar a identidade autenticada do motoboy");
  assert.doesNotMatch(body, /db\.deviceState\(\)\.(put|clear)\(/,
    "aceite nao pode alterar nenhum estado autenticado do aparelho");
});

test("as provas do celular simulado só procuram na tela o que a página tem", () => {
  // Elas só rodam no GitHub: sem isto, tirar algo da página as quebra longe daqui.
  const pagina = readFileSync(join(ROOT, "src/entregas/ui/rider-mobile/index.html"), "utf8");
  const faltam: string[] = [];
  let procurados = 0;
  for (const f of kotlinFiles.filter((f) => f.includes(join("src", "androidTest")))) {
    const prova = readFileSync(f, "utf8");
    for (const [, id, classe] of prova.matchAll(/getElementById\('([\w-]+)'\)|querySelector\('\.([\w-]+)'\)/g)) {
      procurados += 1;
      const marca = id ? new RegExp(`\\bid=["']${id}["']`) : new RegExp(`\\bclass=["'](?:[^"']*\\s)?${classe}["'\\s]`);
      if (!marca.test(pagina) && !marca.test(prova)) faltam.push(`${basename(f)}: ${id ?? `.${classe}`}`);
    }
  }
  assert.ok(procurados >= 20, `só ${procurados} buscas na tela: a leitura das provas deixou de funcionar`);
  assert.deepEqual(faltam, []);
});

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

console.log("=== Projeto Android — verificação estrutural ===");
console.log(`arquivos Kotlin: ${kotlinFiles.length}`);
if (failures.length) {
  console.error(`\n=== ${failures.length} FALHA(S) ===`);
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log(`\n=== ${passed} android project tests OK ===`);
