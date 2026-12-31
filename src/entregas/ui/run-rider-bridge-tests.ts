/**
 * Q-018 — a rider-mobile aciona a captura nativa pela ponte `EntregasNative`.
 *
 * Decisão do César (2026-09-25): a rider-mobile é dona da interação com o
 * motoboy; o Kotlin continua dono das capacidades nativas (permissão, GPS,
 * serviço em primeiro plano, persistência, sincronização). Nenhuma UI nativa
 * nova. Consentimento e status de GPS que já existem entram na página. A
 * captura só começa depois da SAÍDA CONFIRMADA PELO DOMÍNIO e com
 * consentimento e permissão válidos.
 *
 * Como mede: o piloto REAL (tools/entregas_pilot_server.ts) servindo a página
 * da árvore de trabalho, um Chromium de verdade, e uma ponte `EntregasNative`
 * falsa injetada antes de qualquer script da página. A ponte falsa registra
 * cada chamada e tem um portão próprio com a mesma semântica do Kotlin
 * (flag, viagem, termo publicável e aceito pelo hash, permissão) — o que ela
 * NÃO prova é o Kotlin: isso é A1–A3 e a bancada, no Foxxy.
 *
 * O termo usado aqui é FIXTURE SINTÉTICA de teste, com "SEM VALOR LEGAL" no
 * texto, gravada num diretório temporário. Não é o termo do piloto e nunca
 * vai para `config/`.
 */

import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { modeloDoApp } from "../android/webview-dialog-model";
import { naoSeLe } from "./leitura-da-tela";

/** O diálogo como o WebView do app o trata: aceitar todo confirm() mediria o Chromium, não o aparelho. */
const DIALOGO = modeloDoApp();

const RAIZ = process.cwd();
// Tokens do arquivo de EXEMPLO do piloto — só existem em laboratório.
const TOKEN_MOTOBOY = "CHANGE_ME_RIDER_TOKEN";
const TOKEN_CONSOLE = "CHANGE_ME_OPS_TOKEN";
// Encerrar viagem é de gerente/líder, não de operador de console.
const TOKEN_GERENTE = "CHANGE_ME_ADMIN_TOKEN";
const DEVICE_FALSO = "dev-ponte-falsa-01";
const PROOF_FALSO = "3ba3f5f43b92602683c19aee62a20342b084dd5971ddd33808d81a328879a547";

let passou = 0;
const falhas: string[] = [];
const FAIL_FAST = process.env.RIDER_BRIDGE_FAIL_FAST === "1";
// RIDER_BRIDGE_SECOES=B,F roda só essas seções (para rodar em paralelo). O fim da saída declara que foi parcial.
const SECOES = (process.env.RIDER_BRIDGE_SECOES || "").split(",").map((x) => x.trim()).filter(Boolean);
const roda = (secao: string): boolean => !SECOES.length || SECOES.includes(secao);
async function teste(nome: string, corpo: () => Promise<void>): Promise<void> {
  try {
    await corpo();
    passou += 1;
    console.log(`  ok  ${nome}`);
  } catch (e) {
    const m = e instanceof Error ? e.message.replace(/\s+/g, " ").slice(0, 400) : String(e);
    falhas.push(`${nome}: ${m}`);
    console.log(`  XX  ${nome}: ${m}`);
    if (FAIL_FAST) throw e;
  }
}

function portaLivre(): Promise<number> {
  return new Promise((ok, erro) => {
    const s = createServer();
    s.once("error", erro);
    s.listen(0, "127.0.0.1", () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => ok(p));
    });
  });
}

/** Termo SINTÉTICO de teste, publicável, marcado sem valor legal. */
const TERMO_DE_TESTE = {
  version: "9.9.9-teste",
  material_version: "teste-1",
  // O boot ITAIM-only recusa termo de outra unidade (ITAIM_ONLY_TERM_UNIT_MISMATCH).
  unit_id: "ITAIM",
  title: "TERMO DE TESTE — SEM VALOR LEGAL",
  body: "Texto sintético de teste. A localização é usada só durante a viagem ativa. SEM VALOR LEGAL.",
  effective_date: "2026-01-01",
  controller: {
    legal_name: "EMPRESA FICTÍCIA DE TESTE — SEM VALOR LEGAL",
    cnpj: "00.000.000/0000-00",
    contact_channel: "canal fictício de teste",
    contact_owner: "papel fictício de teste",
  },
  retention: { operational_event_days: 10, detailed_point_days: 5, after_expiry: "delete" },
  access_roles: ["despacho_autorizado"],
  language: "pt-BR",
  approved: true,
};

interface Piloto {
  base: string;
  processo: ChildProcess;
  dir: string;
  log: string[];
}

async function subirPiloto(opcoes: {
  flagGps: boolean;
  termoPublicavel: boolean;
  /** Outro motoboy da casa no cadastro (cópia do exemplo), para cenários de posse. */
  outroMotoboy?: string;
}): Promise<Piloto> {
  const dir = mkdtempSync(join(tmpdir(), "rider-bridge-"));
  const porta = await portaLivre();
  let configPiloto = "config/entregas-pilot.example.json";
  if (opcoes.outroMotoboy) {
    const exemplo = JSON.parse(readFileSync(join(RAIZ, configPiloto), "utf8")) as { users: unknown[] };
    exemplo.users.push({
      actor_id: opcoes.outroMotoboy,
      role: "motoboy_interno",
      label: "Outro motoboy (teste)",
      token: "CHANGE_ME_OTHER_RIDER_TOKEN",
    });
    configPiloto = join(dir, "pilot.json");
    writeFileSync(configPiloto, JSON.stringify(exemplo));
  }
  writeFileSync(join(dir, "termo.json"), JSON.stringify(opcoes.termoPublicavel ? TERMO_DE_TESTE : {}));
  writeFileSync(join(dir, "flags.json"), JSON.stringify({ gps_capture_enabled: opcoes.flagGps }));
  const env = {
    ...process.env,
    ENTREGAS_UI_PORT: String(porta),
    ENTREGAS_PILOT_CONFIG: configPiloto,
    ENTREGAS_DATA_DIR: join(dir, "dados"),
    ENTREGAS_TERM_CONFIG: join(dir, "termo.json"),
    ENTREGAS_GPS_FLAGS_CONFIG: join(dir, "flags.json"),
    // Sem plataforma, o servidor só atesta aparelho em laboratório local declarado; sem isto a seção B em diante não roda.
    ENTREGAS_LABORATORIO: "1",
  };
  // Cenário "sem unidade": desde o boot ITAIM-only (02554be4), arquivo de
  // unidade DECLARADO e ausente é fatal — o piloto não subia e esta suíte
  // morria antes do primeiro cenário. Sem unidade é não declarar; o padrão
  // relativo à raiz precisa estar ausente para o cenário continuar sendo este.
  delete (env as Record<string, string | undefined>).ENTREGAS_UNIT_CONFIG;
  if (existsSync(join(RAIZ, "config", "entregas-unit-itaim.json"))) {
    throw new Error("config/entregas-unit-itaim.json presente: o cenário sem unidade exige ausência");
  }
  delete (env as Record<string, string | undefined>).ENTREGAS_BIND;
  delete (env as Record<string, string | undefined>).ENTREGAS_HTTPS;
  const server = join(RAIZ, "dist", "tools", "entregas_pilot_server.js");
  if (!existsSync(server)) throw new Error("build_do_piloto_ausente");
  const processo = spawn(process.execPath, [server], {
    cwd: RAIZ, env, stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true, detached: process.platform !== "win32",
  });
  const log: string[] = [];
  processo.stdout?.on("data", (d) => log.push(String(d)));
  processo.stderr?.on("data", (d) => log.push(String(d)));
  const base = `http://127.0.0.1:${porta}`;
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return { base, processo, dir, log };
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  await derrubar({ base, processo, dir, log });
  throw new Error(`piloto não subiu: ${log.join("").slice(-400)}`);
}

async function derrubar(p: Piloto): Promise<void> {
  const saiu =
    p.processo.exitCode !== null || p.processo.signalCode !== null
      ? Promise.resolve()
      : new Promise<void>((ok) => p.processo.once("exit", () => ok()));
  try {
    if (p.processo.pid) {
      if (process.platform === "win32") {
        execFileSync("taskkill", ["/PID", String(p.processo.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        process.kill(-p.processo.pid, "SIGTERM");
      }
    }
  } catch {
    /* já saiu */
  }
  // O piloto ainda grava em dados/ ao receber SIGTERM: apagar antes da saída
  // dava ENOTEMPTY e derrubava a suíte depois do cenário A.
  await Promise.race([saiu, new Promise((ok) => setTimeout(ok, 10_000))]);
  rmSync(p.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

async function comoConsole(p: Piloto, caminho: string, corpo: unknown, token = TOKEN_CONSOLE): Promise<Record<string, unknown>> {
  const r = await fetch(`${p.base}${caminho}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(corpo),
  });
  return (await r.json()) as Record<string, unknown>;
}

async function montarViagem(p: Piloto, tripId: string, courier = "rid-1"): Promise<void> {
  const pedido = `P-${tripId}`;
  await comoConsole(p, "/api/ready-order", { order_ref: pedido, label: `Teste · Rua da Bancada, ${tripId}` });
  const r = (await comoConsole(p, "/api/command", {
    type: "CreateTrip",
    command_id: `ct-${tripId}`,
    occurred_at: new Date().toISOString(),
    unit_id: "demo-unit",
    trip_id: tripId,
    courier_actor_id: courier,
    deliveries: [{ delivery_id: `D-${pedido}`, order_ref: pedido }],
    actor: { actor_id: "ops-console-1", role: "operador_expedicao" },
  })) as { result?: { ok?: boolean; error?: string } };
  assert.ok(r.result?.ok, `CreateTrip recusado: ${r.result?.error}`);
}

async function encerrarViagem(p: Piloto, tripId: string): Promise<void> {
  const r = (await comoConsole(p, "/api/command", {
    type: "CloseTripManually",
    command_id: `cls-${tripId}`,
    occurred_at: new Date().toISOString(),
    unit_id: "demo-unit",
    trip_id: tripId,
    reason: "Encerramento pelo console (teste)",
    actor: { actor_id: "admin-1", role: "gerente" },
  }, TOKEN_GERENTE)) as { result?: { ok?: boolean; error?: string } };
  assert.ok(r.result?.ok, `CloseTripManually recusado: ${r.result?.error}`);
}

/**
 * O motoboy da sessão já respondeu ao termo NO SERVIDOR (o registro legal),
 * para um aparelho. Sem isto, os cenários de "aparelho já liberado" passariam
 * pela falta de aceite, não pelo que dizem testar.
 */
async function respostaNoServidor(p: Piloto, status: "accepted" | "declined", deviceId = DEVICE_FALSO): Promise<void> {
  const r = await fetch(`${p.base}/api/term/acknowledge`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_MOTOBOY}` },
    body: JSON.stringify({ status, device_id: deviceId, app_version: "1.0.0-debug" }),
  });
  const b = (await r.json()) as { ok?: boolean; record?: { status?: string } };
  assert.equal(b.ok, true, `resposta ao termo recusada: ${JSON.stringify(b)}`);
  assert.equal(b.record?.status, status);
}

async function estadoDaViagem(p: Piloto, tripId: string): Promise<string | undefined> {
  const r = await fetch(`${p.base}/api/snapshot`, { headers: { Authorization: `Bearer ${TOKEN_CONSOLE}` } });
  const s = (await r.json()) as { trips?: { trip_id: string; state: string }[] };
  return s.trips?.find((t) => t.trip_id === tripId)?.state;
}

/**
 * A ponte falsa. `portaoAberto` semeia um aparelho que já passou por termo e
 * permissão (isola a lacuna da ponte); sem ele, o portão depende do que a
 * página entregar: políticas, aceite e permissão.
 */
interface ConfigDaPonte {
  portaoAberto?: boolean;
  permissao: "concedida" | "ausente";
  concedeAoPedir: boolean;
  /** O serviço nativo já está preso a esta viagem quando a página abre. */
  viagemNativa?: string;
  /** Primeiro aceite: o aparelho só reconhece o motoboy depois de sincronizar (KEY_RIDER_ID no Kotlin). */
  reconheceDepoisMs?: number;
  /** A pergunta do Android que a pessoa fecha sem responder, tantas vezes. */
  fechaSemResponder?: number;
}

function scriptDaPonte(cfg: ConfigDaPonte | null, comSessao = true): string {
  const espiaoGeo = `
    globalThis.__name = (f) => f; // o compilador da prova dá nome às funções enviadas à página
    window.__geoWatch = 0;
    if (navigator.geolocation) {
      const orig = navigator.geolocation.watchPosition.bind(navigator.geolocation);
      navigator.geolocation.watchPosition = (...a) => { window.__geoWatch += 1; return orig(...a); };
    }`;
  const sessao = comSessao ? `localStorage.setItem("entregas_pilot_token", ${JSON.stringify(TOKEN_MOTOBOY)});` : `localStorage.removeItem("entregas_pilot_token");`;
  if (!cfg) return `${sessao}${espiaoGeo}`;
  return `${sessao}${espiaoGeo}
  (() => {
    const cfg = ${JSON.stringify(cfg)};
    const chamadas = (window.__nativeCalls = []);
    const estado = {
      permissao: cfg.permissao === "concedida" ? "granted" : "missing",
      acks: [], politicas: null, viagem: cfg.viagemNativa || null, deviceId: ${JSON.stringify(DEVICE_FALSO)},
      localizacao: true, aceitoEm: 0, aproximada: false, fechadas: 0,
    };
    const chamar = (nome, arg) => chamadas.push([nome, arg === undefined ? null : arg]);
    const postar = (m) => setTimeout(() => window.__entregasNativeMessage && window.__entregasNativeMessage(JSON.stringify(m)), 0);
    function bloqueios() {
      if (cfg.portaoAberto) return estado.viagem ? [] : ["no_active_trip"];
      const b = [];
      if (!estado.politicas || !estado.politicas.flags || !estado.politicas.flags.gps_capture_enabled) b.push("capture_disabled");
      if (!estado.viagem) b.push("no_active_trip");
      const termo = estado.politicas && estado.politicas.term;
      if (!termo || !termo.publishable) b.push("term_not_publishable");
      else {
        const doHash = Date.now() - estado.aceitoEm < (cfg.reconheceDepoisMs || 0) ? [] : estado.acks.filter((a) => a.term_hash === termo.hash);
        if (!doHash.length) b.push("term_not_acknowledged");
        else if (doHash[doHash.length - 1].status !== "accepted") b.push("term_declined");
      }
      if (estado.permissao !== "granted") b.push(estado.permissao === "denied" ? "permission_denied" : "permission_missing");
      if (!estado.localizacao) b.push("location_services_off");
      if (estado.encerrada) b.push("trip_ended_on_device");
      return b;
    }
    function ligar(tripId) {
      const b = bloqueios().filter((x) => x !== "no_active_trip");
      if (b.length) { postar({ type: "error", error: b[0].startsWith("permission") ? "permission_denied" : "not_supported", detail: "bloqueado: " + b[0], block: b[0] }); return; }
      estado.viagem = tripId;
      postar({ type: "service_state", foreground_service_running: true, notification_visible: true, bound_trip_id: tripId });
      setTimeout(() => postar({ type: "location", latitude: -23.58, longitude: -46.67, accuracy_m: 8, time_ms: Date.now(), provider: "fused" }), 40);
    }
    // O que acontece no aparelho sem a página pedir: o serviço para e avisa, como TripLocationService.stopBecause.
    window.__aparelho = {
      parar: (motivo, frase) => { estado.viagem = null;
        if (frase) postar({ type: "error", error: "not_supported", detail: frase, block: motivo, blocks: motivo });
        postar({ type: "service_state", foreground_service_running: false, notification_visible: false, bound_trip_id: null, stop_reason: motivo }); },
      localizacao: (ligada) => { estado.localizacao = ligada;
        if (!ligada && estado.viagem) window.__aparelho.parar("location_services_off", "A localização do aparelho está desligada."); },
      aproximada: (sim) => { estado.aproximada = sim; },
      encerrar: () => { estado.encerrada = estado.viagem;
        window.__aparelho.parar("trip_ended_on_device", "Localização encerrada neste aparelho para esta viagem."); },
    };
    window.EntregasNative = {
      version: () => "android-bridge@1.0.0",
      capabilities: () => JSON.stringify({ runtime: "android", app_version: "1.0.0-debug", foreground_service: true,
        native_geofencing: true, activity_recognition: false, sdk_int: 34, device_id: estado.deviceId,
        device_proof_sha256: ${JSON.stringify(PROOF_FALSO)} }),
      status: () => {
        const b = bloqueios();
        return JSON.stringify({ active_trip_id: estado.viagem, allowed: b.length === 0, message: b.length ? "bloqueado: " + b[0] : "",
          blocks: b.join(","), approximate_only: estado.aproximada, term_ok: !b.some((x) => x.startsWith("term_")), pending_points: 0, pending_events: 0 });
      },
      applyServerPolicies: (json) => { chamar("applyServerPolicies", JSON.parse(json)); estado.politicas = JSON.parse(json); return JSON.stringify({ ok: true }); },
      recordTermAcknowledgement: (json) => {
        const o = JSON.parse(json); chamar("recordTermAcknowledgement", o);
        if (o.device_id !== estado.deviceId) return JSON.stringify({ ok: false, error: "registro_invalido" });
        estado.acks.push(o); estado.aceitoEm = Date.now(); return JSON.stringify({ ok: true, acknowledgement_id: o.acknowledgement_id });
      },
      receipt: (id) => { chamar("receipt", id); const a = estado.acks.find((x) => x.acknowledgement_id === id);
        return JSON.stringify(a ? { ok: true, recibo: id, versao_do_termo: a.term_version, impressao_do_texto: a.term_hash, aceito_em: a.accepted_at, situacao: a.status === "accepted" ? "aceito" : "recusado" } : { ok: false }); },
      requestLocationPermission: () => { chamar("requestLocationPermission");
        if (estado.fechadas < (cfg.fechaSemResponder || 0)) { estado.fechadas += 1; return; }
        setTimeout(() => { estado.permissao = cfg.concedeAoPedir ? "granted" : "denied";
          postar({ type: "service_state", foreground_service_running: false, notification_visible: false, bound_trip_id: estado.viagem,
            permission_state: estado.permissao === "granted" ? "granted_precise" : "denied", location_services_enabled: true }); }, 30); },
      openAppSettings: () => chamar("openAppSettings"),
      requestConsentWithdrawal: () => chamar("requestConsentWithdrawal"),
      startTripCapture: (tripId) => { chamar("startTripCapture", tripId); ligar(tripId); },
      resumeTripCapture: (tripId) => { chamar("resumeTripCapture", tripId); estado.encerrada = null; ligar(tripId); },
      stopTripCapture: () => { chamar("stopTripCapture"); estado.viagem = null;
        postar({ type: "service_state", foreground_service_running: false, notification_visible: false, bound_trip_id: null, stop_reason: "trip_ended" }); },
      syncNow: () => chamar("syncNow"),
      recordOperationalEvent: (json) => { const o = JSON.parse(json); chamar("recordOperationalEvent", o);
        return JSON.stringify({ ok: true, event_id: o.event_id, duplicate: false }); },
      operationalEvents: () => JSON.stringify([]),
    };
  })();`;
}

async function abrir(browser: Browser, p: Piloto, cfg: ConfigDaPonte | null): Promise<{ ctx: BrowserContext; page: Page; erros: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  await ctx.addInitScript({ content: scriptDaPonte(cfg) });
  const page = await ctx.newPage();
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  page.on("dialog", (d) => void (DIALOGO === "mostra" ? d.accept() : d.dismiss()));
  await page.goto(`${p.base}/rider-mobile/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const t = document.getElementById("stopTitle")?.textContent || "";
    return t && t !== "Carregando…";
  }, null, { timeout: 15000 });
  return { ctx, page, erros };
}

type Chamada = [string, unknown];
async function chamadas(page: Page): Promise<Chamada[]> {
  return (await page.evaluate(() => (window as unknown as { __nativeCalls?: Chamada[] }).__nativeCalls ?? [])) as Chamada[];
}
async function chamadasDe(page: Page, nome: string): Promise<unknown[]> {
  return (await chamadas(page)).filter((c) => c[0] === nome).map((c) => c[1]);
}
async function esperarChamada(page: Page, nome: string, ms = 8000): Promise<void> {
  await page.waitForFunction(
    (n) => ((window as unknown as { __nativeCalls?: [string, unknown][] }).__nativeCalls ?? []).some((c) => c[0] === n),
    nome,
    { timeout: ms },
  );
}
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** O aviso do GPS está no alto da tela, pedindo algo a quem está com o celular? */
const noAlto = (page: Page) => page.evaluate(() => { const b = document.getElementById("gpsBox")!; return b.hasAttribute("data-ask") && b.nextElementSibling?.id === "stageRail"; });

async function confirmarSaida(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const b = document.getElementById("btnPrimary");
    return !!b && !b.hidden && (b.textContent || "").includes("Confirmar saída");
  }, null, { timeout: 10000 });
  await page.click("#btnPrimary");
}

/** "NÃO CONCORDAR / VOLTAR" pergunta qual dos dois; aqui, só voltar. */
async function verDepois(page: Page): Promise<void> {
  await page.waitForSelector("#consent:not([hidden])", { timeout: 10000 });
  await page.click("#btnConsentDecline");
  await page.click("#btnConsentLater");
}

async function aceitarTermo(page: Page): Promise<void> {
  await page.waitForSelector("#consent:not([hidden])", { timeout: 10000 });
  await page.check("#consentCheck");
  await page.click("#btnConsentAccept");
}

async function main(): Promise<void> {
  console.log("\n=== Q-018 — rider-mobile aciona a captura nativa pela ponte ===\n");
  const browser = await chromium.launch();
  try {
    /* ------------------------------------------------------------ */
    if (roda("A")) console.log("A. NAVEGADOR SEM A PONTE: a página segue funcionando, e não há GPS web paralelo");
    if (roda("A")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await montarViagem(p, "T-NAV-1");
        const { ctx, page, erros } = await abrir(browser, p, null);
        await teste("A0 cabeçalhos CSP e login externo preservam o boot do motoboy", async () => {
          const response = await page.request.get(`${p.base}/rider-mobile/`);
          assert.equal(response.status(), 200);
          const headers = response.headers();
          assert.equal(headers["content-security-policy"], "frame-ancestors 'none'");
          assert.equal(headers["x-frame-options"], "DENY");
          assert.equal(headers["x-content-type-options"], "nosniff");
          const html = await response.text();
          const cspAt = html.indexOf('http-equiv="Content-Security-Policy"');
          const bootAt = html.indexOf('<script src="/rider-mobile/pilot-session-boot.js"></script>');
          assert.ok(cspAt >= 0 && bootAt > cspAt, "CSP precisa anteceder o boot externo");
          assert.doesNotMatch(html, /<script>(?:\s|\/\* pilot-session-boot)/);
          const external = await page.request.get(`${p.base}/rider-mobile/pilot-session-boot.js`);
          assert.equal(external.status(), 200);
          assert.match(await external.text(), /window\.entregasPilotLogin/);
          assert.equal(await page.evaluate(() =>
            typeof (window as unknown as { entregasPilotLogin?: unknown }).entregasPilotLogin), "function");
        });
        await teste("A1 sem EntregasNative, a saída confirma e a viagem vai para em_rota", async () => {
          await confirmarSaida(page);
          for (let i = 0; i < 40 && (await estadoDaViagem(p, "T-NAV-1")) !== "em_rota"; i++) await pausa(100);
          assert.equal(await estadoDaViagem(p, "T-NAV-1"), "em_rota");
        });
        await teste("A2 nenhum watchPosition do navegador: GPS só pelo aplicativo", async () => {
          await pausa(800);
          assert.equal(await page.evaluate(() => (window as unknown as { __geoWatch: number }).__geoWatch), 0);
        });
        await teste("A3 sem erro de script", async () => {
          assert.deepEqual(erros, []);
        });
        await teste("A4 navegador comum não inventa ID de aparelho", async () => {
          assert.equal(await page.isHidden("#deviceEnrollment"), true);
          assert.equal(await page.textContent("#deviceIdValue"), "");
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }

    /* ------------------------------------------------------------ */
    if (roda("A2")) console.log("\nA2. CADASTRO DO APARELHO ANTES DO LOGIN HUMANO");
    if (roda("A2")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      const ctx = await browser.newContext();
      try {
        await ctx.addInitScript({
          content: scriptDaPonte(
            { portaoAberto: false, permissao: "ausente", concedeAoPedir: false },
            false,
          ),
        });
        const page = await ctx.newPage();
        await page.goto(`${p.base}/rider-mobile/`, { waitUntil: "domcontentloaded" });
        await teste("A5 sem token humano, ID e código de vínculo continuam visíveis", async () => {
          await page.waitForSelector("#deviceEnrollment:not([hidden])", { timeout: 5000 });
          assert.equal((await page.textContent("#deviceIdValue"))?.trim(), DEVICE_FALSO);
          assert.equal((await page.textContent("#deviceProofValue"))?.trim(), PROOF_FALSO);
          assert.equal(
            await page.evaluate(() => localStorage.getItem("entregas_pilot_token")),
            null,
            "o teste deixou sessão humana pré-carregada",
          );
        });
      } finally {
        await ctx.close();
        await derrubar(p);
      }
    }

    /* ------------------------------------------------------------ */
    if (roda("B")) console.log("\nB. A LACUNA DA PONTE: aparelho já com termo e permissão válidos");
    if (roda("B")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await teste("B0 o servidor usa o termo e a chave do GPS dos caminhos absolutos que recebeu", async () => {
          const ler = async (rota: string) => JSON.stringify(await (await fetch(p.base + rota, { headers: { Authorization: `Bearer ${TOKEN_MOTOBOY}` } })).json());
          assert.match(await ler("/api/term"), /"publishable":true/);
          assert.match(await ler("/api/policies"), /"gps_capture_enabled":true/);
        });
        await montarViagem(p, "T-PONTE-1");
        await respostaNoServidor(p, "accepted");
        const { ctx, page, erros } = await abrir(browser, p, { portaoAberto: true, permissao: "concedida", concedeAoPedir: true });
        await teste("B1 ID e código de vínculo ficam visíveis, sem segredo bruto", async () => {
          await page.waitForSelector("#deviceEnrollment:not([hidden])", { timeout: 5000 });
          assert.equal((await page.textContent("#deviceIdValue"))?.trim(), DEVICE_FALSO);
          assert.equal((await page.textContent("#deviceProofValue"))?.trim(), PROOF_FALSO);
          const linha = (await page.textContent("#deviceEnrollment")) || "";
          assert.match(linha, /ID deste aparelho/);
          assert.match(linha, /Código de vínculo/);
          assert.equal(/token|secret|segredo|bearer/i.test(linha), false);
        });
        await teste("B2 antes da saída, nada liga a captura", async () => {
          await pausa(800);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
        });
        await teste("B2b saída recusada pelo domínio nunca liga o GPS", async () => {
          const estadoAnterior = await estadoDaViagem(p, "T-PONTE-1");
          assert.ok(estadoAnterior && estadoAnterior !== "em_rota", "a viagem precisa existir antes da recusa");
          let recusas = 0;
          const rota = "**/api/command";
          await page.route(rota, async (route) => {
            if (route.request().postData()?.includes('"ConfirmTripDeparture"')) {
              recusas += 1;
              await route.fulfill({
                status: 409,
                contentType: "application/json",
                body: JSON.stringify({ result: { ok: false, error: "saida_recusada_no_teste" } }),
              });
            } else {
              await route.continue();
            }
          });
          try {
            await confirmarSaida(page);
            await page.waitForFunction(
              () => (document.getElementById("errorBox")?.textContent || "").includes("saida_recusada_no_teste"),
              null,
              { timeout: 5000 },
            );
            await pausa(500);
            assert.equal(recusas, 1, "a recusa sintética precisa interceptar o comando real");
            assert.equal(await estadoDaViagem(p, "T-PONTE-1"), estadoAnterior);
            assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
          } finally {
            await page.unroute(rota);
          }
        });
        await teste("B3 saída confirmada pelo domínio -> startTripCapture da MESMA viagem, uma vez", async () => {
          await confirmarSaida(page);
          await esperarChamada(page, "startTripCapture");
          assert.equal(await estadoDaViagem(p, "T-PONTE-1"), "em_rota");
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), ["T-PONTE-1"]);
          assert.equal(await page.evaluate(() => (window as unknown as { __geoWatch: number }).__geoWatch), 0);
        });
        await teste("B4 o status de GPS existente reflete o serviço nativo", async () => {
          await page.waitForFunction(() => (document.getElementById("gpsStatus")?.textContent || "").includes("GPS ATIVO"), null, { timeout: 5000 });
        });
        await teste("B5 viagem encerrada pelo console -> stopTripCapture (GPS só durante viagem ativa)", async () => {
          await encerrarViagem(p, "T-PONTE-1");
          await esperarChamada(page, "stopTripCapture", 25000);
          await page.waitForFunction(() => (document.getElementById("gpsStatus")?.textContent || "").includes("GPS DESLIGADO"), null, { timeout: 5000 });
        });
        await teste("B6 sem erro de script", async () => {
          assert.deepEqual(erros, []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }

    /* ------------------------------------------------------------ */
    if (roda("C")) console.log("\nC. O CAMINHO COMPLETO: políticas, termo, permissão, saída, captura");
    if (roda("C")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await montarViagem(p, "T-COMPLETO-1");
        const { ctx, page, erros } = await abrir(browser, p, { permissao: "ausente", concedeAoPedir: true });
        const politicas = (await (await fetch(`${p.base}/api/policies`, { headers: { Authorization: `Bearer ${TOKEN_MOTOBOY}` } })).json()) as {
          term: { hash: string; material_version: string };
        };
        await teste("C1 a página entrega ao nativo as políticas que o servidor deu (flag e hash do termo)", async () => {
          await esperarChamada(page, "applyServerPolicies");
          const dadas = (await chamadasDe(page, "applyServerPolicies")) as { flags: { gps_capture_enabled: boolean }; term: { hash: string } }[];
          assert.equal(dadas[dadas.length - 1].flags.gps_capture_enabled, true);
          assert.equal(dadas[dadas.length - 1].term.hash, politicas.term.hash);
        });
        await teste("C2 termo antes de permissão: a tela do termo aparece e nada pede permissão ainda", async () => {
          await page.waitForSelector("#consent:not([hidden])", { timeout: 10000 });
          assert.deepEqual(await chamadasDe(page, "requestLocationPermission"), []);
        });
        await teste("C3 o checkbox nasce desmarcado e CONCORDAR fica desabilitado até o dedo marcar", async () => {
          assert.equal(await page.isChecked("#consentCheck"), false);
          assert.equal(await page.isDisabled("#btnConsentAccept"), true);
          await page.check("#consentCheck");
          assert.equal(await page.isDisabled("#btnConsentAccept"), false);
          await page.uncheck("#consentCheck");
        });
        await teste("C4 aceite construído pelo SERVIDOR e gravado no nativo, com o hash do termo e o aparelho do nativo", async () => {
          await aceitarTermo(page);
          await esperarChamada(page, "recordTermAcknowledgement");
          const ack = (await chamadasDe(page, "recordTermAcknowledgement"))[0] as Record<string, string>;
          assert.equal(ack.status, "accepted");
          assert.equal(ack.term_hash, politicas.term.hash);
          assert.equal(ack.device_id, "dev-ponte-falsa-01");
          assert.equal(ack.rider_id, "rid-1");
          assert.match(ack.acknowledgement_id, /^[0-9a-f]{32}$/);
        });
        await teste("C5 só depois do aceite a página pede a permissão do Android", async () => {
          await esperarChamada(page, "requestLocationPermission");
          const ordem = (await chamadas(page)).map((c) => c[0]);
          assert.ok(ordem.indexOf("recordTermAcknowledgement") < ordem.indexOf("requestLocationPermission"));
        });
        await teste("C6 termo e permissão válidos, viagem ainda em preparo: nada liga", async () => {
          await pausa(800);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
        });
        await teste("C7 saída confirmada -> captura da viagem, depois das políticas e do aceite", async () => {
          await confirmarSaida(page);
          await esperarChamada(page, "startTripCapture");
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), ["T-COMPLETO-1"]);
          const ordem = (await chamadas(page)).map((c) => c[0]);
          assert.ok(ordem.indexOf("applyServerPolicies") < ordem.indexOf("startTripCapture"));
          assert.ok(ordem.indexOf("recordTermAcknowledgement") < ordem.indexOf("startTripCapture"));
        });
        await teste("C8 nenhum watchPosition do navegador no aplicativo", async () => {
          assert.equal(await page.evaluate(() => (window as unknown as { __geoWatch: number }).__geoWatch), 0);
        });
        await teste("C9 o servidor guardou o aceite (registro legal), do motoboy da sessão e do aparelho nativo", async () => {
          const linhas = readFileSync(join(p.dir, "dados", "term-acks.jsonl"), "utf8").split("\n").filter(Boolean);
          const aceites = linhas.map((l) => JSON.parse(l) as Record<string, string>).filter((a) => a.status === "accepted");
          assert.equal(aceites.length, 1);
          assert.equal(aceites[0].rider_id, "rid-1");
          assert.equal(aceites[0].device_id, "dev-ponte-falsa-01");
          assert.equal(aceites[0].term_hash, politicas.term.hash);
        });
        await teste("C10 sem erro de script", async () => {
          assert.deepEqual(erros, []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }

    /* ------------------------------------------------------------ */
    if (roda("D")) console.log("\nD. O QUE NÃO PODE LIGAR");
    if (roda("D")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await montarViagem(p, "T-RECUSA-1");
        await respostaNoServidor(p, "accepted");
        const { ctx, page } = await abrir(browser, p, { portaoAberto: true, permissao: "concedida", concedeAoPedir: true });
        await page.route("**/api/command", async (rota) => {
          const corpo = JSON.parse(rota.request().postData() || "{}") as { type?: string };
          if (corpo.type !== "ConfirmTripDeparture") return rota.continue();
          await rota.fulfill({ status: 200, contentType: "application/json",
            body: JSON.stringify({ result: { ok: false, error: "Não é possível confirmar a saída neste momento." } }) });
        });
        await teste("D1 saída RECUSADA pelo domínio -> nenhuma captura", async () => {
          // O aceite do servidor chegou ao nativo: o único motivo possível é a saída.
          await esperarChamada(page, "recordTermAcknowledgement");
          await confirmarSaida(page);
          await pausa(1500);
          assert.equal(await estadoDaViagem(p, "T-RECUSA-1"), "preparando_saida");
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }
    if (roda("D")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await montarViagem(p, "T-RECUSA-2");
        const { ctx, page } = await abrir(browser, p, { permissao: "ausente", concedeAoPedir: true });
        await teste("D2 termo RECUSADO -> recusa registrada, nenhuma permissão pedida, nenhuma captura", async () => {
          await page.waitForSelector("#consent:not([hidden])", { timeout: 10000 });
          await page.click("#btnConsentDecline");
          await page.click("#btnConsentRefuse");
          await esperarChamada(page, "recordTermAcknowledgement");
          const ack = (await chamadasDe(page, "recordTermAcknowledgement"))[0] as Record<string, string>;
          assert.equal(ack.status, "declined");
          await confirmarSaida(page);
          await pausa(1500);
          assert.equal(await estadoDaViagem(p, "T-RECUSA-2"), "em_rota");
          assert.deepEqual(await chamadasDe(page, "requestLocationPermission"), []);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }
    if (roda("D")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await montarViagem(p, "T-RECUSA-3");
        const { ctx, page } = await abrir(browser, p, { permissao: "ausente", concedeAoPedir: false });
        await teste("D3 permissão NEGADA -> nenhuma captura, e o caminho das configurações existe", async () => {
          await aceitarTermo(page);
          await esperarChamada(page, "requestLocationPermission");
          await confirmarSaida(page);
          await pausa(1500);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
          await page.waitForSelector("#btnLocationSettings:not([hidden])", { timeout: 5000 });
          await page.click("#btnLocationSettings");
          await esperarChamada(page, "openAppSettings");
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }
    if (roda("D")) {
      const p = await subirPiloto({ flagGps: false, termoPublicavel: true });
      try {
        await montarViagem(p, "T-RECUSA-4");
        const { ctx, page } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true });
        await teste("D4 flag de GPS DESLIGADA no servidor -> sem termo, sem pedido de permissão, sem captura", async () => {
          await esperarChamada(page, "applyServerPolicies");
          await confirmarSaida(page);
          await pausa(1500);
          assert.equal(await page.isHidden("#consent"), true);
          assert.deepEqual(await chamadasDe(page, "requestLocationPermission"), []);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }

    /* ------------------------------------------------------------ */
    if (roda("E")) console.log("\nE. QUEM, QUAL VIAGEM, E O QUE SOBRA DEPOIS");
    if (roda("E")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await montarViagem(p, "T-OUTRO-APARELHO");
        // O mesmo motoboy aceitou, mas em OUTRO aparelho.
        await respostaNoServidor(p, "accepted", "dev-outro-aparelho");
        const { ctx, page } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true });
        await teste("E1 aceite de OUTRO aparelho não vale para este: o termo aparece e nada liga", async () => {
          await verDepois(page);
          await confirmarSaida(page);
          await pausa(1500);
          assert.deepEqual(await chamadasDe(page, "recordTermAcknowledgement"), []);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }
    if (roda("E")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true, outroMotoboy: "rid-outro" });
      try {
        await montarViagem(p, "T-DE-OUTRO", "rid-outro");
        await respostaNoServidor(p, "accepted");
        const { ctx, page } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true });
        // Antes (5a705b5c) este cenário confirmava a saída da viagem de outro
        // motoboy e só o portão do GPS segurava. Agora a viagem nem chega a
        // este motoboy, o domínio recusa a saída por ele, e nada liga.
        await teste("E2 viagem de OUTRO motoboy: não aparece, não sai por este motoboy, e nada liga neste aparelho", async () => {
          await esperarChamada(page, "recordTermAcknowledgement");
          await pausa(800);
          const naTela = await page.evaluate(() => document.body.innerText);
          assert.ok(!naTela.includes("P-T-DE-OUTRO"), "a tela mostra o pedido da viagem de outro motoboy");
          const r = await fetch(`${p.base}/api/command`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_MOTOBOY}` },
            body: JSON.stringify({
              type: "ConfirmTripDeparture",
              command_id: "dep-e2-invasor",
              occurred_at: new Date().toISOString(),
              unit_id: "ITAIM",
              trip_id: "T-DE-OUTRO",
            }),
          });
          const corpo = (await r.json()) as { result?: { ok?: boolean } };
          assert.equal(corpo.result?.ok, false, "o domínio aceitou a saída da viagem de outro motoboy");
          assert.equal(await estadoDaViagem(p, "T-DE-OUTRO"), "preparando_saida");
          await pausa(1000);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }
    if (roda("E")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await montarViagem(p, "T-ENCERRADA");
        await respostaNoServidor(p, "accepted");
        const { ctx: c1, page: p1 } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true });
        await confirmarSaida(p1);
        await esperarChamada(p1, "startTripCapture");
        await c1.close();
        // A página fechou com a captura ligada; o console encerra a viagem.
        await encerrarViagem(p, "T-ENCERRADA");
        const { ctx, page } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true, viagemNativa: "T-ENCERRADA" });
        await teste("E3 reabrir com o serviço nativo preso a viagem ENCERRADA -> a página desliga, sem religar", async () => {
          await esperarChamada(page, "stopTripCapture");
          await pausa(800);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }
    if (roda("E")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await montarViagem(p, "T-EM-ROTA");
        await respostaNoServidor(p, "accepted");
        const { ctx: c1, page: p1 } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true });
        await confirmarSaida(p1);
        await esperarChamada(p1, "startTripCapture");
        await c1.close();
        const { ctx, page } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true, viagemNativa: "T-EM-ROTA" });
        await teste("E4 reabrir no meio da viagem -> reafirma a MESMA viagem uma vez, sem desligar", async () => {
          await esperarChamada(page, "startTripCapture");
          await pausa(800);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), ["T-EM-ROTA"]);
          assert.deepEqual(await chamadasDe(page, "stopTripCapture"), []);
          await page.waitForFunction(() => (document.getElementById("gpsStatus")?.textContent || "").includes("GPS ATIVO"), null, { timeout: 5000 });
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }
    if (roda("E")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        await montarViagem(p, "T-RECUSA-FIRME");
        await respostaNoServidor(p, "declined");
        const { ctx, page, erros } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true });
        await teste("E5 recusa registrada: reabrir não oferece o termo de novo, e a captura segue desligada", async () => {
          await esperarChamada(page, "recordTermAcknowledgement");
          const ack = (await chamadasDe(page, "recordTermAcknowledgement"))[0] as Record<string, string>;
          assert.equal(ack.status, "declined");
          await confirmarSaida(page);
          await pausa(1500);
          assert.equal(await page.isHidden("#consent"), true);
          assert.deepEqual(await chamadasDe(page, "requestLocationPermission"), []);
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), []);
          await page.waitForFunction(() => (document.getElementById("gpsStatus")?.textContent || "").includes("TERMO NÃO ACEITO"), null, { timeout: 5000 });
          assert.equal(await noAlto(page), false, "insistiu com quem recusou");
          assert.deepEqual(erros, []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }
    /* ------------------------------------------------------------ */
    if (roda("F")) console.log("\nF. O GPS VOLTA SOZINHO: o motoboy não precisa sair e voltar ao app");
    if (roda("F")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      try {
        for (const [caso, tentaDeNovo] of [
          ["F0 celular ainda não autorizado: a tela diz isso em português, e o termo aparece sozinho quando liberam", (page: Page) => page.clock.fastForward(61_000)],
          ["F0b autorizado com o app no fundo: ao voltar para o app o termo aparece na hora, sem esperar o minuto", (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })],
        ] as const) await teste(caso, async () => {
          const { ctx, page } = await abrir(browser, p, { permissao: "ausente", concedeAoPedir: false });
          let liberado = false;
          await ctx.route("**/api/term?*", (r) => liberado ? r.continue()
            : r.fulfill({ status: 503, json: { ok: false, code: "device_not_authorized", human: "Este celular ainda não foi autorizado." } }));
          await page.clock.install();
          await page.reload();
          await page.waitForFunction(() => document.getElementById("locLine")?.textContent === "Este celular ainda não foi autorizado.", null, { timeout: 5000 });
          liberado = true;
          await tentaDeNovo(page);
          await page.waitForSelector("#consent:not([hidden])", { timeout: 5000 });
          await ctx.close();
        });
        await montarViagem(p, "T-PRIMEIRO-ACEITE");
        const { ctx, page, erros } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true, reconheceDepoisMs: 3000 });
        const gpsAtivo = () => page.waitForFunction(() => (document.getElementById("gpsStatus")?.textContent || "").includes("GPS ATIVO"), null, { timeout: 25000 });
        const pedidos = async () => (await chamadasDe(page, "startTripCapture")).length;
        const noAparelho = (codigo: string) => page.evaluate(codigo);
        await teste("F1 aceite com a viagem já em rota: o aparelho recusa até sincronizar, e o GPS liga sem outro toque", async () => {
          await verDepois(page);
          await confirmarSaida(page);
          for (let i = 0; i < 40 && (await estadoDaViagem(p, "T-PRIMEIRO-ACEITE")) !== "em_rota"; i++) await pausa(100);
          assert.equal(await pedidos(), 0, "sem aceite nada liga");
          await page.click("#btnTerm");
          await aceitarTermo(page);
          await page.waitForFunction(() => (document.getElementById("locLine")?.textContent || "").includes("O GPS liga sozinho em instantes"), null, { timeout: 5000 });
          await gpsAtivo();
          assert.deepEqual(await chamadasDe(page, "startTripCapture"), ["T-PRIMEIRO-ACEITE", "T-PRIMEIRO-ACEITE"]);
        });
        await teste("F2 localização desligada no meio da viagem: não insiste enquanto está desligada e volta quando religam", async () => {
          const antes = await pedidos();
          await noAparelho("__aparelho.localizacao(false)");
          await page.waitForFunction(() => (document.getElementById("locLine")?.textContent || "").includes("A localização do aparelho está desligada"), null, { timeout: 5000 });
          await pausa(16500);
          assert.equal(await pedidos(), antes, "insistiu com a localização desligada");
          await noAparelho("__aparelho.localizacao(true)");
          await gpsAtivo();
          assert.equal(await pedidos(), antes + 1);
        });
        await teste("F3 serviço que cai por falha do provedor volta sozinho", async () => {
          const antes = await pedidos();
          await noAparelho('__aparelho.parar("provedor_localizacao_desativado")');
          await page.waitForFunction(() => !(document.getElementById("gpsStatus")?.textContent || "").includes("GPS ATIVO"), null, { timeout: 5000 });
          await pausa(3000);
          assert.equal(await pedidos(), antes, "pediu de novo no mesmo instante: recusa seguida viraria laço");
          await gpsAtivo();
          assert.equal(await pedidos(), antes + 1);
        });
        await teste("F4 “Encerrar localização” na notificação: a página não insiste, e o motoboy liga de novo com um toque", async () => {
          const antes = await pedidos();
          await noAparelho("__aparelho.encerrar()");
          await page.waitForSelector("#btnResumeLocation:not([hidden])", { timeout: 5000 });
          await pausa(16500);
          assert.deepEqual([await pedidos(), await noAlto(page)], [antes, false], "insistiu com quem desligou");
          await page.click("#btnResumeLocation");
          await gpsAtivo();
          assert.deepEqual([await chamadasDe(page, "resumeTripCapture"), await pedidos(), await page.isHidden("#btnResumeLocation")], [["T-PRIMEIRO-ACEITE"], antes, true]);
        });
        await teste("F5 parada decidida pelo servidor não é refeita pela página", async () => {
          const antes = await pedidos();
          await noAparelho('__aparelho.parar("viagem_encerrada_remotamente")');
          await pausa(17000);
          assert.equal(await pedidos(), antes);
          assert.deepEqual(erros, []);
        });
        await ctx.close();
      } finally {
        await derrubar(p);
      }
    }
    /* ------------------------------------------------------------ */
    if (roda("G")) console.log("\nG. O QUE FALTA APARECE NO ALTO, E DÁ PARA RESOLVER ALI");
    if (roda("G")) {
      const p = await subirPiloto({ flagGps: true, termoPublicavel: true });
      const respostas = () => existsSync(join(p.dir, "dados", "term-acks.jsonl")) ? readFileSync(join(p.dir, "dados", "term-acks.jsonl"), "utf8").split("\n").filter(Boolean).length : 0;
      const linha = (page: Page) => page.textContent("#locLine");
      const reler = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
      const naTela = (page: Page) => page.evaluate(() => [...document.querySelectorAll("#main > section, #main > div")].filter((x) => x.getBoundingClientRect().height > 0).map((x) => x.id || x.className));
      try {
        await teste("G1 o termo toma a tela, e a frase da caixa se lê", async () => {
          const { ctx, page } = await abrir(browser, p, { permissao: "ausente", concedeAoPedir: true });
          await page.waitForSelector("#consent:not([hidden])", { timeout: 10000 });
          assert.deepEqual(await naTela(page), ["consent"], "algo disputa a tela com o termo");
          assert.deepEqual(await naoSeLe(page), []);
          assert.equal(await page.textContent("#consentHint"), "Marque o quadrado para poder concordar.");
          await page.click("#consentCheckLabel");
          assert.deepEqual([await page.isChecked("#consentCheck"), await page.isDisabled("#btnConsentAccept"), await page.textContent("#consentHint")], [true, false, ""], "tocar na frase marca o quadrado");
          await ctx.close();
        });
        await teste("G2 voltar não é recusar: nada fica gravado, e o termo espera no aviso do alto", async () => {
          const { ctx, page } = await abrir(browser, p, { permissao: "ausente", concedeAoPedir: true });
          await page.waitForSelector("#consent:not([hidden])", { timeout: 10000 });
          await page.check("#consentCheck");
          await page.click("#btnConsentDecline");
          assert.match(await page.textContent("#consentHint") ?? "", /fica registrado para este celular/);
          assert.equal(await page.isVisible("#btnConsentAccept"), false);
          await page.click("#btnConsentLater");
          assert.deepEqual([await page.isHidden("#consent"), respostas(), await chamadasDe(page, "recordTermAcknowledgement"), await noAlto(page)], [true, 0, [], true]);
          assert.equal(await page.textContent("#gpsStatus"), "GPS DESLIGADO — FALTA ACEITAR O TERMO");
          await reler(page); await pausa(500);
          assert.equal(await page.isHidden("#consent"), true, "o termo voltou sozinho por cima");
          await page.click("#btnTerm");
          assert.deepEqual([await page.isVisible("#btnConsentAccept"), await page.isChecked("#consentCheck"), await page.isDisabled("#btnConsentAccept")], [true, false, true], "reaberto, começa desmarcado");
          await ctx.close();
        });
        await teste("G3 pergunta do Android fechada sem resposta: o botão pede de novo, e tudo certo desce para o pé", async () => {
          const { ctx, page, erros } = await abrir(browser, p, { permissao: "ausente", concedeAoPedir: true, fechaSemResponder: 1 });
          await aceitarTermo(page);
          await esperarChamada(page, "requestLocationPermission");
          await page.waitForSelector("#btnAllowLocation:not([hidden])", { timeout: 5000 });
          assert.deepEqual([await linha(page), await noAlto(page), await page.isHidden("#btnTerm")], ["Falta permitir a localização neste celular.", true, true]);
          await page.click("#btnAllowLocation");
          await page.waitForFunction(() => document.getElementById("locLine")?.textContent === "Tudo certo: o GPS liga sozinho na saída.", null, { timeout: 5000 });
          assert.deepEqual([(await chamadasDe(page, "requestLocationPermission")).length, await noAlto(page), await page.isHidden("#btnAllowLocation")], [2, false, true]);
          assert.deepEqual(erros, []);
          await ctx.close();
        });
        await teste("G4 localização do celular desligada ou só aproximada: avisa antes da saída, e some quando arrumam", async () => {
          const { ctx, page, erros } = await abrir(browser, p, { permissao: "concedida", concedeAoPedir: true });
          const diz = (frase: string) => page.waitForFunction((f) => (document.getElementById("locLine")?.textContent || "").includes(f), frase, { timeout: 5000 });
          await diz("Tudo certo");
          await page.evaluate("__aparelho.localizacao(false)"); await reler(page); await diz("Puxe a barra do alto da tela");
          assert.equal(await noAlto(page), true);
          await page.evaluate("__aparelho.localizacao(true); __aparelho.aproximada(true)"); await reler(page); await diz("Usar localização precisa");
          assert.deepEqual([await noAlto(page), await page.isVisible("#btnLocationSettings")], [true, true]);
          await page.evaluate("__aparelho.aproximada(false)"); await reler(page); await diz("Tudo certo");
          assert.deepEqual([await noAlto(page), await page.isHidden("#btnLocationSettings")], [false, true]);
          await page.evaluate("EntregasNative.status = () => { throw new Error('sem leitura') }"); await reler(page);
          await page.waitForFunction(() => document.getElementById("locLine")?.textContent === "", null, { timeout: 5000 });
          assert.deepEqual([await page.textContent("#stopTitle"), erros], ["Nenhuma viagem ativa", []], "sem conseguir ler o celular, a tela segue e não diz que está tudo certo");
          await ctx.close();
        });
        await montarViagem(p, "T-ALTO");
        await teste("G5 celular não liberado: o pedido fica no alto com o final do celular; na rua, desce", async () => {
          const { ctx, page } = await abrir(browser, p, { permissao: "ausente", concedeAoPedir: true });
          await ctx.route("**/api/term?*", (r) => r.fulfill({ status: 503, json: { ok: false, code: "device_not_authorized", human: "Este celular ainda não foi autorizado." } }));
          await page.reload();
          await page.waitForFunction(() => document.getElementById("gpsStatus")?.textContent === "GPS DESLIGADO — CELULAR AINDA NÃO LIBERADO", null, { timeout: 5000 });
          assert.deepEqual([await noAlto(page), (await page.innerText("#deviceEnrollment summary")).replace(/\s+/g, " ")], [true, "Celular final a-01"]);
          assert.equal(await page.isVisible("#deviceProofValue"), false, "código comprido à vista");
          await confirmarSaida(page);
          await page.waitForFunction(() => !document.getElementById("gpsBox")?.hasAttribute("data-ask"), null, { timeout: 5000 });
          assert.equal(await noAlto(page), false);
          await ctx.close();
        });
        await teste("G6 na rua, o termo não cai por cima da entrega: espera no aviso", async () => {
          // O aceite de G3 vale para este celular; outro celular, mesma viagem na rua.
          assert.equal(await estadoDaViagem(p, "T-ALTO"), "em_rota");
          const ctx = await browser.newContext();
          await ctx.addInitScript({ content: scriptDaPonte({ permissao: "ausente", concedeAoPedir: true }).replaceAll(DEVICE_FALSO, "dev-ponte-falsa-02") });
          const page = await ctx.newPage();
          await page.goto(`${p.base}/rider-mobile/`, { waitUntil: "domcontentloaded" });
          await page.waitForSelector("#btnTerm:not([hidden])", { timeout: 10000 });
          await page.waitForSelector("#btnSecondary:not([hidden])", { timeout: 10000 });
          await pausa(500);
          assert.deepEqual([await page.isHidden("#consent"), await noAlto(page), await page.textContent("#btnSecondary")], [true, true, "Cheguei"]);
          await page.click("#btnTerm");
          assert.deepEqual(await naTela(page), ["consent"]);
          await ctx.close();
        });
      } finally {
        await derrubar(p);
      }
    }
  } finally {
    await browser.close();
  }

  console.log(`\n${passou}/${passou + falhas.length} provas da ponte`);
  if (falhas.length) {
    console.log("\nRIDER_BRIDGE_RED");
    process.exit(1);
  }
  console.log(SECOES.length ? `\nRIDER_BRIDGE_PARCIAL_GREEN (${SECOES.join(",")})` : "\nRIDER_BRIDGE_GREEN");
}

void main().catch((e) => {
  console.error("falha ao executar a suíte:", e);
  process.exit(1);
});
