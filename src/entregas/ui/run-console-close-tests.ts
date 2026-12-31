/**
 * Encerramento ADMINISTRATIVO pelo console, no Chromium, contra o servidor REAL do piloto.
 * Pedido do César (2026-12-06): confirmação explícita, motivo obrigatório, responsável identificado,
 * registro de auditoria, proteção contra encerramento acidental e distinção entre encerramento
 * administrativo e entrega confirmada. Antes: um clique, motivo fixo "Encerramento pelo console",
 * sem confirmação. Viagem que ainda não saiu se desfaz com uma pergunta só; tirar pedido diz qual pedido sai.
 * Tudo sintético: tokens, motoboys e pedidos de teste. Nenhuma viagem real é tocada.
 */

import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page, type Request } from "playwright";

import { naoSeLe } from "./leitura-da-tela";

const RAIZ = process.cwd();
const TOKEN = {
  tablet: "tok-tablet-sintetico",
  caixa: "tok-caixa-sintetico",
  rid1: "tok-motoboy-1-sintetico",
  rid2: "tok-motoboy-2-sintetico",
  rid3: "tok-motoboy-3-sintetico",
  gerente: "tok-gerente-sintetico",
};

let passou = 0;
const falhas: string[] = [];
async function prova(nome: string, corpo: () => Promise<void>): Promise<void> {
  try {
    await corpo();
    passou += 1;
    console.log(`  ok  ${nome}`);
  } catch (e) {
    const m = e instanceof Error ? e.message.split("\n")[0] : String(e);
    falhas.push(`${nome}: ${m}`);
    console.log(`  XX  ${nome}: ${m}`);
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

interface Piloto {
  base: string;
  processo: ChildProcess;
  dir: string;
  log: string[];
}

async function subirPiloto(): Promise<Piloto> {
  const dir = mkdtempSync(join(tmpdir(), "real-trip-ui-"));
  const porta = await portaLivre();
  mkdirSync(join(dir, "config"), { recursive: true });
  writeFileSync(
    join(dir, "pilot.json"),
    JSON.stringify({
      mode: "pilot",
      unit_id: "ITAIM",
      unit_name: "UNIDADE DE TESTE",
      timezone: "America/Sao_Paulo",
      port: porta,
      bind: "127.0.0.1",
      data_dir: join(dir, "dados"),
      max_stops: 5,
      banner: "TESTE AUTOMATIZADO",
      users: [
        { actor_id: "ops-tablet-1", role: "operador_expedicao", label: "Tablet", token: TOKEN.tablet },
        { actor_id: "ops-caixa-1", role: "operador_expedicao", label: "Caixa", token: TOKEN.caixa },
        { actor_id: "rid-1", role: "motoboy_interno", label: "Motoboy Um", token: TOKEN.rid1 },
        { actor_id: "rid-2", role: "motoboy_interno", label: "Motoboy Dois", token: TOKEN.rid2 },
        { actor_id: "rid-3", role: "motoboy_interno", label: "Motoboy Três", token: TOKEN.rid3 },
        { actor_id: "rid-4", role: "motoboy_interno", label: "Motoboy Quatro", token: "tok-motoboy-4-sintetico" },
        { actor_id: "ger-1", role: "gerente", label: "Gerente", token: TOKEN.gerente },
      ],
      features: {
        demo_seed: false,
        demo_controls: false,
        map_poc: false,
        gps_production: false,
        auto_assignment: false,
        copiloto: false,
        shell: false,
      },
      backup: { auto_interval_minutes: 600, retain_count: 2, dir: join(dir, "backups") },
    }),
  );
  writeFileSync(join(dir, "flags.json"), JSON.stringify({ gps_capture_enabled: false }));
  writeFileSync(join(dir, "termo.json"), JSON.stringify({}));
  const env = {
    ...process.env,
    ENTREGAS_UI_PORT: String(porta),
    ENTREGAS_PILOT_CONFIG: join(dir, "pilot.json"),
    ENTREGAS_DATA_DIR: join(dir, "dados"),
    ENTREGAS_TERM_CONFIG: join(dir, "termo.json"),
    ENTREGAS_GPS_FLAGS_CONFIG: join(dir, "flags.json"),
  };
  // Sem unidade declarada: o boot ITAIM-only recusa arquivo declarado ausente.
  delete (env as Record<string, string | undefined>).ENTREGAS_UNIT_CONFIG;
  delete (env as Record<string, string | undefined>).ENTREGAS_BIND;
  delete (env as Record<string, string | undefined>).ENTREGAS_HTTPS;
  if (existsSync(join(RAIZ, "config", "entregas-unit-itaim.json"))) {
    throw new Error("config/entregas-unit-itaim.json presente: esta suíte exige ambiente sem unidade");
  }
  const separador = process.platform === "win32" ? ";" : ":";
  const tsxCli = (process.env.PATH ?? "")
    .split(separador)
    .map((bin) => join(bin, "..", "tsx", "dist", "cli.mjs"))
    .find((candidato) => existsSync(candidato));
  if (!tsxCli) throw new Error("tsx_cli_nao_localizado_no_path");
  // cwd na raiz: o piloto serve a interface de src/entregas/ui. Dados e
  // configuração ficam no diretório temporário.
  const processo = spawn(process.execPath, [tsxCli, "tools/entregas_pilot_server.ts"], {
    cwd: RAIZ,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });
  const log: string[] = [];
  processo.stdout?.on("data", (d) => log.push(String(d)));
  processo.stderr?.on("data", (d) => log.push(String(d)));
  const base = `http://127.0.0.1:${porta}`;
  for (let i = 0; i < 160; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return { base, processo, dir, log };
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  await derrubar({ base, processo, dir, log });
  throw new Error(`piloto não subiu: ${log.join("").slice(-600)}`);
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
  await Promise.race([saiu, new Promise((ok) => setTimeout(ok, 10_000))]);
  rmSync(p.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

async function api(
  p: Piloto,
  caminho: string,
  token: string,
  corpo?: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const r = await fetch(`${p.base}${caminho}`, {
    method: corpo === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const texto = await r.text();
  return { status: r.status, json: texto ? (JSON.parse(texto) as Record<string, unknown>) : {} };
}

interface ViagemSnap {
  trip_id: string;
  state: string;
  courier_actor_id: string;
  deliveries: Array<{ delivery_id: string; order_ref: string; state: string; active: boolean }>;
}

async function viagens(p: Piloto, token = TOKEN.gerente): Promise<ViagemSnap[]> {
  const s = await api(p, "/api/snapshot", token);
  assert.equal(s.status, 200, `snapshot ${s.status}`);
  return (s.json.trips ?? []) as ViagemSnap[];
}

const errosDeScript: string[] = [], perguntas: string[] = [];
/** O que o gerente responde à pergunta da tela. */
let aceita = true;

async function paginaLogada(
  browser: Browser,
  p: Piloto,
  caminho: string,
  token: string,
  viewport: { width: number; height: number },
): Promise<Page> {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on("dialog", (d) => { perguntas.push(d.message()); void (aceita ? d.accept() : d.dismiss()); });
  page.on("pageerror", (e) => errosDeScript.push(`${caminho}: ${e.message}`));
  await page.goto(`${p.base}${caminho}`);
  await page.evaluate((t) => (window as unknown as { entregasPilotLogin(t: string): Promise<unknown> }).entregasPilotLogin(t), token);
  await page.reload();
  await page.waitForLoadState("networkidle");
  return page;
}

async function textoVisivel(page: Page, sel: string): Promise<string | null> {
  return (await page.isVisible(sel)) ? ((await page.textContent(sel)) ?? "").trim() : null;
}

/** Monta uma viagem pelo console REAL: marca o pedido, escolhe o motoboy, clica. */
async function montarPeloConsole(page: Page, pedido: string, motoboy: string): Promise<void> {
  await page.waitForSelector(`#readyList input[data-order="${pedido}"]`, { timeout: 5000 });
  await page.check(`#readyList input[data-order="${pedido}"]`);
  const seletor = await page.$("#riderSelect");
  assert.ok(seletor, "o console não oferece a escolha do motoboy da casa (#riderSelect ausente)");
  await page.selectOption("#riderSelect", motoboy);
  await page.click("#btnCreateTrip");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

function corpoDoComando(req: Request): Record<string, unknown> {
  try {
    return JSON.parse(req.postData() ?? "{}") as Record<string, unknown>;
  } catch {
    return {};
  }
}


const MOTIVO = "Motoboy voltou e a viagem ficou aberta <b>no</b> aparelho";

async function main(): Promise<void> {
  console.log("=== Encerramento administrativo pelo console (piloto real, Chromium) ===");
  const p = await subirPiloto();
  let browser: Browser | null = null;
  try {
    for (const [ref, rotulo] of [["P-301", "Pedido 301 · Rua de Teste G, 7"], ["P-302", "Pedido 302 · Rua de Teste H, 8"], ["P-303", "Pedido 303 · Rua de Teste I, 9"], ["P-304", "Pedido 304 · Rua de Teste J, 10"], ["P-305", "Pedido 305 · Rua de Teste K, 11"], ["P-306", "Pedido 306 · Rua de Teste L, 12"]]) {
      const r = await api(p, "/api/ready-order", TOKEN.caixa, { order_ref: ref, label: rotulo, channel: "proprio" });
      assert.equal(r.status, 200);
    }
    for (const [trip, rider, ...pedidos] of [["T-CLOSE-1", "rid-1", "P-301"], ["T-CLOSE-2", "rid-2", "P-302"], ["T-CLOSE-3", "rid-3", "P-303", "P-304", "P-306"], ["T-CLOSE-4", "rid-4", "P-305"]]) {
      const r = await api(p, "/api/command", TOKEN.caixa, {
        type: "CreateTrip", command_id: `ct-${trip}`, occurred_at: new Date().toISOString(), unit_id: "ITAIM",
        trip_id: trip, courier_actor_id: rider, deliveries: pedidos.map((pedido) => ({ delivery_id: `D-${pedido}`, order_ref: pedido })),
      });
      assert.equal((r.json.result as { ok?: boolean })?.ok, true, `semente ${trip}: ${JSON.stringify(r.json.result)}`);
    }
    const saida = await api(p, "/api/command", TOKEN.rid1, {
      type: "ConfirmTripDeparture", command_id: "dep-T-CLOSE-1", occurred_at: new Date().toISOString(),
      unit_id: "ITAIM", trip_id: "T-CLOSE-1",
    });
    assert.equal((saida.json.result as { ok?: boolean })?.ok, true, `saída: ${JSON.stringify(saida.json.result)}`);
    for (const passo of [{ type: "ConfirmTripDeparture" }, { type: "RecordArrivalReported", delivery_id: "D-P-303" }, { type: "ConfirmDelivery", delivery_id: "D-P-303" }]) {
      const r = await api(p, "/api/command", TOKEN.rid3, { ...passo, command_id: `${passo.type}-3`, occurred_at: new Date().toISOString(), unit_id: "ITAIM", trip_id: "T-CLOSE-3" });
      assert.equal((r.json.result as { ok?: boolean })?.ok, true, `${passo.type}: ${JSON.stringify(r.json.result)}`);
    }

    browser = await chromium.launch();
    const gerente = await paginaLogada(browser, p, "/console/", TOKEN.gerente, { width: 1024, height: 768 });
    const comandos: Record<string, unknown>[] = [];
    gerente.on("request", (req) => { if (req.url().endsWith("/api/command") && req.method() === "POST") comandos.push(corpoDoComando(req)); });
    const focar = async (pg: Page, trip: string) => {
      await pg.click(`[data-focus="${trip}"]`);
      await pg.waitForTimeout(150);
    };
    const viagem = async (trip: string) => (await viagens(p)).find((t) => t.trip_id === trip) as
      (ViagemSnap & { close?: { mode: string; reason?: string; actor_id?: string } }) | undefined;

    await prova("E1 o primeiro toque em Encerrar só abre o painel: nenhum comando sai e a viagem segue em rota", async () => {
      await focar(gerente, "T-CLOSE-1");
      await gerente.click('#focusActions button[data-act="close"]');
      assert.ok(await gerente.isVisible("#closePanel"), "painel de encerramento não abriu");
      await gerente.waitForTimeout(300);
      assert.equal(comandos.filter((c) => c.type === "CloseTripManually").length, 0, "comando enviado no primeiro toque");
      assert.equal((await viagem("T-CLOSE-1"))?.state, "em_rota");
    });

    await prova("E2 o painel diz que não confirma entrega, lista o pedido aberto e mostra o responsável da sessão", async () => {
      const txt = (await gerente.textContent("#closePanel")) ?? "";
      assert.match(txt, /Não confirma entrega/);
      assert.match(txt, /P-301/);
      assert.match((await gerente.textContent("#closeWho")) ?? "", /Gerente · ger-1/);
    });

    await prova("E3 confirmar fica bloqueado sem motivo, com motivo curto e sem a declaração", async () => {
      assert.equal(await gerente.isDisabled("#closeConfirm"), true, "habilitado vazio");
      await gerente.fill("#closeReason", "curto");
      await gerente.check("#closeAck");
      assert.equal(await gerente.isDisabled("#closeConfirm"), true, "habilitado com motivo curto");
      await gerente.fill("#closeReason", "          ");
      assert.equal(await gerente.isDisabled("#closeConfirm"), true, "habilitado só com espaços");
      await gerente.fill("#closeReason", MOTIVO);
      await gerente.uncheck("#closeAck");
      assert.equal(await gerente.isDisabled("#closeConfirm"), true, "habilitado sem a declaração");
      await gerente.check("#closeAck");
      assert.equal(await gerente.isDisabled("#closeConfirm"), false, "bloqueado com motivo e declaração");
    });

    await prova("E4 Cancelar e Esc fecham o painel sem enviar nada", async () => {
      await gerente.click("#closeCancel");
      assert.equal(await gerente.isVisible("#closePanel"), false, "painel ficou depois de Cancelar");
      await gerente.click('#focusActions button[data-act="close"]');
      await gerente.focus("#closeReason");
      await gerente.keyboard.press("Escape");
      assert.equal(await gerente.isVisible("#closePanel"), false, "painel ficou depois de Esc");
      assert.equal(comandos.filter((c) => c.type === "CloseTripManually").length, 0);
      assert.equal((await viagem("T-CLOSE-1"))?.state, "em_rota");
    });

    const responder = async (sim: boolean, botao: string) => {
      aceita = sim;
      await gerente.click(botao);
      await gerente.waitForLoadState("networkidle");
      await gerente.waitForTimeout(300);
      return perguntas.pop();
    };
    await prova("E5 viagem que não saiu: o gerente desfaz com uma pergunta só, e dizer não deixa tudo como está", async () => {
      await focar(gerente, "T-CLOSE-4");
      assert.equal(await gerente.locator('#focusActions button[data-act="close"]').count(), 0, "encerramento administrativo em viagem que não saiu");
      assert.equal(await gerente.locator('#addressSeq button[data-act="remove"]').count(), 0, "tirar a única parada deixaria a viagem vazia");
      assert.deepEqual([await responder(false, '#focusActions button[data-act="undo"]'), (await viagem("T-CLOSE-4"))?.state], ["Desfazer esta viagem? Os pedidos do app voltam para a lista.", "preparando_saida"]);
      await responder(true, '#focusActions button[data-act="undo"]');
      const t = await viagem("T-CLOSE-4");
      assert.deepEqual([t?.state, t?.close?.reason, t?.close?.actor_id], ["encerrada", "Viagem desfeita pela operação antes da saída", "ger-1"]);
      assert.notEqual((await gerente.textContent("#focus-title"))?.trim(), "Viagem encerrada", "a tela fica parada na viagem desfeita");
    });

    await prova("E5b tirar diz qual pedido sai; o que já foi entregue não tem botão", async () => {
      const ativos = async () => (await viagem("T-CLOSE-3"))?.deliveries.filter((d) => d.active).map((d) => d.order_ref);
      await focar(gerente, "T-CLOSE-3");
      assert.deepEqual(await gerente.locator('#addressSeq button[data-act="remove"]').evaluateAll((todos) => todos.map((b) => b.getAttribute("aria-label"))), ["Tirar Pedido P-304", "Tirar Pedido P-306"]);
      assert.equal(await gerente.locator('#focusActions button[data-act="undo"]').count(), 0, "desfazer viagem que já saiu");
      assert.deepEqual([await responder(false, '#addressSeq button[data-act="remove"]'), await ativos()], ["Tirar desta viagem: Pedido P-304?", ["P-303", "P-304", "P-306"]]);
      await responder(true, '#addressSeq button[data-act="remove"]');
      assert.deepEqual(await ativos(), ["P-303", "P-306"]);
      assert.deepEqual(await gerente.locator("#addressSeq .n").allInnerTexts(), ["01 · CONFIRMADA", "02 · NA SEQUÊNCIA"], "a que saiu não deixa buraco na contagem");
      const lados = await gerente.locator("#addressSeq .addr").evaluateAll((todos) => todos.map((x) => Math.round(x.getBoundingClientRect().left)));
      assert.equal(new Set(lados).size, 1, `com e sem botão, o texto começa no mesmo lugar: ${lados}`);
    });

    await prova("E6 operador não encerra: o servidor recusa e a viagem segue em rota", async () => {
      const tablet = await paginaLogada(browser!, p, "/console/", TOKEN.tablet, { width: 1024, height: 768 });
      await focar(tablet, "T-CLOSE-1");
      const botao = await tablet.$('#focusActions button[data-act="close"]');
      if (botao) {
        await botao.click();
        await tablet.fill("#closeReason", MOTIVO);
        await tablet.check("#closeAck");
        await tablet.click("#closeConfirm");
        await tablet.waitForLoadState("networkidle");
        await tablet.waitForTimeout(300);
        assert.ok(await textoVisivel(tablet, "#errorBox"), "operador encerrou sem erro na tela");
      }
      assert.equal((await viagem("T-CLOSE-1"))?.state, "em_rota", "operador encerrou a viagem");
      await tablet.context().close();
    });

    await prova("E7 confirmado: um comando com o motivo digitado; servidor grava gerente da sessão, não o ator da página", async () => {
      await focar(gerente, "T-CLOSE-1");
      await gerente.click('#focusActions button[data-act="close"]');
      await gerente.fill("#closeReason", "   " + MOTIVO + "  ");
      await gerente.check("#closeAck");
      await gerente.click("#closeConfirm");
      await gerente.waitForLoadState("networkidle");
      await gerente.waitForTimeout(400);
      const enviados = comandos.filter((c) => c.type === "CloseTripManually" && c.trip_id === "T-CLOSE-1");
      assert.equal(enviados.length, 1, `comandos de encerramento: ${enviados.length}`);
      assert.equal(enviados[0].reason, MOTIVO, "motivo enviado não é o digitado (aparado)");
      const t = await viagem("T-CLOSE-1");
      assert.equal(t?.state, "encerrada");
      assert.equal(t?.close?.mode, "manual");
      assert.equal(t?.close?.reason, MOTIVO);
      assert.equal(t?.close?.actor_id, "ger-1", `responsável gravado: ${t?.close?.actor_id}`);
    });

    await prova("E8 encerrar não confirma entrega: o pedido fica no estado que tinha", async () => {
      const t = await viagem("T-CLOSE-1");
      assert.ok(t?.deliveries.every((d) => d.state !== "entregue_confirmado"), JSON.stringify(t?.deliveries));
    });

    await prova("E9 a lista distingue encerramento administrativo de entrega, com o motivo escapado", async () => {
      const item = gerente.locator('[data-focus="T-CLOSE-1"] .close-admin');
      const txt = ((await item.textContent()) ?? "").replace(/\s+/g, " ");
      assert.match(txt, /Encerramento administrativo/);
      assert.match(txt, /não confirma entrega/);
      assert.match(txt, /1 pedido sem confirmação/);
      assert.match(txt, /por ger-1/);
      assert.equal(await gerente.locator('[data-focus="T-CLOSE-1"] .close-admin b').count(), 0, "motivo virou HTML");
    });

    await prova("E10 a linha do tempo da viagem registra o encerramento", async () => {
      const tl = await api(p, "/api/trip/timeline?trip_id=T-CLOSE-1", TOKEN.gerente);
      assert.equal(tl.status, 200);
      const bruto = JSON.stringify(tl.json);
      assert.match(bruto, /trip_closed_manual|encerrad/i, "linha do tempo sem o encerramento");
    });

    await prova("E11 pela API, motivo vazio continua recusado pelo domínio", async () => {
      const r = await api(p, "/api/command", TOKEN.gerente, {
        type: "CloseTripManually", command_id: "cls-vazio", occurred_at: new Date().toISOString(),
        unit_id: "ITAIM", trip_id: "T-CLOSE-2", reason: "   ",
      });
      assert.notEqual((r.json.result as { ok?: boolean })?.ok, true, "motivo vazio aceito");
    });

    await prova("E12 dá para ler e tocar em tudo: Console, folha do dia, folha do mês e mapa, no computador e no celular", async () => {
      for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
        for (const caminho of ["/console/", "/relatorio/", "/relatorio/?mes=" + new Date().toISOString().slice(0, 7), "/central/"]) {
          const page = await paginaLogada(browser!, p, caminho, TOKEN.gerente, viewport);
          assert.deepEqual([caminho, viewport.width, await naoSeLe(page)], [caminho, viewport.width, []]);
          await page.context().close();
        }
      }
    });

    await prova("E13 nenhum erro de script nas páginas", async () => {
      assert.deepEqual(errosDeScript, []);
    });
  } finally {
    if (browser) await browser.close();
    await derrubar(p);
  }
  console.log(`\n${passou} ok · ${falhas.length} falha(s)`);
  if (falhas.length) {
    for (const f of falhas) console.log(`  - ${f}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
