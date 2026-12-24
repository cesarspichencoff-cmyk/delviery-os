/**
 * A primeira viagem real pela interface REAL do piloto — console de expedição
 * em dois terminais (tablet e caixa) e a rider-mobile de dois motoboys — contra
 * o servidor REAL do piloto, no Chromium.
 *
 * Por que esta suíte existe: as provas anteriores montavam viagem por HTTP com
 * identidades escolhidas à mão (`ct-${tripId}`, `courier_actor_id: "rid-1"`).
 * A interface faz outra coisa, e foi ela que reprovou em 2026-10-31 sobre
 * 5a705b5c:
 *
 *  1. `command_id` vinha de um contador da página (`ct-1`, `dep-1`...) que
 *     recomeça a cada carregamento, e o piloto recusa `command_id` repetido no
 *     processo inteiro: o segundo terminal recebia DUPLICATE_COMMAND na sua
 *     primeira viagem; o motoboy que reabria o app tinha a saída recusada;
 *  2. o console montava toda viagem para `rid-demo` — motoboy de demonstração
 *     que não existe no piloto. O motoboy de verdade nunca tinha o GPS ligado
 *     (`viagem_de_outro`);
 *  3. o domínio aceitava motoboy agindo na viagem de OUTRO, e o snapshot do
 *     motoboy trazia as viagens, pedidos e ocorrências da casa inteira.
 *
 * Tudo sintético: tokens, motoboys, pedidos e endereços são de teste.
 */

import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page, type Request } from "playwright";

const RAIZ = process.cwd();
const TOKEN = {
  tablet: "tok-tablet-sintetico",
  caixa: "tok-caixa-sintetico",
  rid1: "tok-motoboy-1-sintetico",
  rid2: "tok-motoboy-2-sintetico",
  rid3: "tok-motoboy-3-sintetico",
  rid5: "tok-motoboy-5-sintetico",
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
        { actor_id: "rid-5", role: "motoboy_interno", label: "Motoboy Cinco", token: TOKEN.rid5 },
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
  deliveries: Array<{ delivery_id: string; order_ref: string; state: string }>;
}

async function viagens(p: Piloto, token = TOKEN.gerente): Promise<ViagemSnap[]> {
  const s = await api(p, "/api/snapshot", token);
  assert.equal(s.status, 200, `snapshot ${s.status}`);
  return (s.json.trips ?? []) as ViagemSnap[];
}

const errosDeScript: string[] = [];

async function paginaLogada(
  browser: Browser,
  p: Piloto,
  caminho: string,
  token: string,
  viewport: { width: number; height: number },
): Promise<Page> {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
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

/** `hidden` no HTML e desenhado mesmo assim: o CSS deu `display` à peça e venceu o navegador. */
async function escondidosQueAparecem(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll("[hidden]")].filter((e) => e.getClientRects().length > 0).map((e) => e.id || e.className));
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

async function main(): Promise<void> {
  console.log("=== Primeira viagem real pela interface do piloto (2 terminais, 2 motoboys) ===");
  const p = await subirPiloto();
  let browser: Browser | null = null;
  try {
    for (const [ref, rotulo] of [
      ["P-101", "Pedido 101 · Rua de Teste A, 1"],
      ["P-102", "Pedido 102 · Rua de Teste B, 2"],
      ["P-103", "Pedido 103 · Rua de Teste C, 3"],
      ["P-104", "Pedido 104 · Rua de Teste D, 4"],
      ["P-201", "Pedido 201 · Rua de Teste E, 5"],
      ["P-202", "Pedido 202 · Rua de Teste F, 6"],
    ]) {
      const r = await api(p, "/api/ready-order", TOKEN.caixa, { order_ref: ref, label: rotulo, channel: "proprio" });
      assert.equal(r.status, 200);
    }
    // Viagens dos motoboys 1 e 2 montadas por HTTP com identidade explícita:
    // as provas de posse, snapshot e reenvio não dependem do console (R1/R2).
    for (const [trip, rider, pedido] of [
      ["T-SEED-1", "rid-1", "P-201"],
      ["T-SEED-2", "rid-2", "P-202"],
    ]) {
      const r = await api(p, "/api/command", TOKEN.caixa, {
        type: "CreateTrip",
        command_id: `ct-seed-${trip}`,
        occurred_at: new Date().toISOString(),
        unit_id: "ITAIM",
        trip_id: trip,
        courier_actor_id: rider,
        deliveries: [{ delivery_id: `D-${pedido}`, order_ref: pedido }],
      });
      assert.equal((r.json.result as { ok?: boolean })?.ok, true, `semente ${trip}: ${JSON.stringify(r.json.result)}`);
    }
    browser = await chromium.launch();
    const tablet = await paginaLogada(browser, p, "/console/", TOKEN.tablet, { width: 1024, height: 768 });
    const caixa = await paginaLogada(browser, p, "/console/", TOKEN.caixa, { width: 1440, height: 900 });

    await prova("R1 dois terminais recém-abertos montam cada um a sua viagem, sem DUPLICATE_COMMAND", async () => {
      await montarPeloConsole(tablet, "P-101", "rid-3");
      assert.equal(await textoVisivel(tablet, "#errorBox"), null, "tablet mostrou erro");
      await montarPeloConsole(caixa, "P-102", "rid-4");
      const erroCaixa = await textoVisivel(caixa, "#errorBox");
      assert.equal(erroCaixa, null, `caixa mostrou erro: ${erroCaixa}`);
      const ts = await viagens(p);
      const pedidos = ts.flatMap((t) => t.deliveries.map((d) => d.order_ref)).filter((o) => o.startsWith("P-10")).sort();
      assert.deepEqual(pedidos, ["P-101", "P-102"], `viagens montadas: ${JSON.stringify(ts.map((t) => t.trip_id))}`);
    });

    await prova("R2 cada viagem fica com o motoboy escolhido, nenhuma com motoboy de demonstração", async () => {
      const ts = await viagens(p);
      const dono = Object.fromEntries(ts.map((t) => [t.deliveries[0]?.order_ref, t.courier_actor_id]));
      assert.equal(dono["P-101"], "rid-3", `P-101 ficou com ${dono["P-101"]}`);
      assert.equal(dono["P-102"], "rid-4", `P-102 ficou com ${dono["P-102"]}`);
      assert.ok(!ts.some((t) => t.courier_actor_id === "rid-demo"), "viagem para rid-demo");
    });

    await prova("R3 o snapshot do motoboy traz só a própria viagem, sem pedidos, expedições ou ocorrências da casa", async () => {
      await api(p, "/api/command", TOKEN.caixa, {
        type: "CreateOccurrence",
        command_id: "occ-r3-sintetica",
        occurred_at: new Date().toISOString(),
        unit_id: "ITAIM",
        occurrence_id: "OCC-R3-SINT",
        occurrence_type: "campo",
        report: "Relato sintético da casa",
        blocks_availability: false,
      });
      const s = await api(p, "/api/snapshot", TOKEN.rid2);
      const ts = (s.json.trips ?? []) as ViagemSnap[];
      assert.deepEqual(ts.map((t) => t.courier_actor_id), ["rid-2"], `motoboy 2 vê: ${JSON.stringify(ts.map((t) => t.courier_actor_id))}`);
      const prontos = (s.json.ready_orders ?? []) as Array<{ order_ref: string }>;
      assert.equal(prontos.length, 0, `motoboy vê a fila de prontos: ${prontos.map((o) => o.order_ref).join(",")}`);
      assert.equal(((s.json.occurrences ?? []) as unknown[]).length, 0, "motoboy vê ocorrências da casa");
      assert.equal(((s.json.handoffs ?? []) as unknown[]).length, 0, "motoboy vê expedições iFood");
      const riders = (s.json.riders ?? []) as Array<{ rider_id: string }>;
      assert.ok(riders.every((r) => r.rider_id === "rid-2"), `motoboy vê outros motoboys: ${riders.map((r) => r.rider_id).join(",")}`);
      const alheia = await api(p, "/api/trip/timeline?trip_id=T-SEED-1", TOKEN.rid2);
      assert.equal(alheia.status, 403, `linha do tempo da viagem de outro motoboy: ${alheia.status}`);
      const propria = await api(p, "/api/trip/timeline?trip_id=T-SEED-2", TOKEN.rid2);
      assert.equal(propria.status, 200, `linha do tempo da própria viagem: ${propria.status}`);
    });

    await prova("R4 a tela do motoboy 2 mostra a viagem DELE, não a do motoboy 1", async () => {
      const m2 = await paginaLogada(browser!, p, "/rider-mobile/", TOKEN.rid2, { width: 390, height: 844 });
      const ts = await viagens(p);
      const deDois = ts.find((t) => t.courier_actor_id === "rid-2");
      assert.ok(deDois, "viagem do motoboy 2 não existe");
      const pedidosNaTela = await m2.evaluate(() => document.body.innerText);
      assert.ok(!pedidosNaTela.includes("P-201"), "a tela do motoboy 2 mostra o pedido do motoboy 1");
      await m2.context().close();
      // Segunda camada: mesmo que uma resposta mais larga chegue (servidor
      // antigo, proxy, configuração errada), a página escolhe a viagem DELE.
      const forjada = await paginaLogada(browser!, p, "/rider-mobile/", TOKEN.rid2, { width: 390, height: 844 });
      await forjada.route("**/api/snapshot", async (route) => {
        const real = await route.fetch();
        const corpo = (await real.json()) as { trips?: ViagemSnap[] };
        const alheia: ViagemSnap = {
          trip_id: "T-FORJADA-OUTRO", state: "preparando_saida", courier_actor_id: "rid-1",
          deliveries: [{ delivery_id: "D-P-FORJADO", order_ref: "P-FORJADO", state: "aguardando_saida" }],
        };
        await route.fulfill({ response: real, json: { ...corpo, trips: [alheia, ...(corpo.trips ?? [])] } });
      });
      await forjada.reload();
      await forjada.waitForLoadState("networkidle");
      await forjada.waitForTimeout(400);
      const naTelaForjada = await forjada.evaluate(() => document.body.innerText);
      assert.ok(!naTelaForjada.includes("P-FORJADO"), "com snapshot largo, a tela mostrou a viagem de outro motoboy");
      assert.ok(naTelaForjada.includes(deDois.deliveries[0].order_ref), "com snapshot largo, o motoboy perdeu a própria viagem");
      await forjada.context().close();
    });

    await prova("R5 o domínio recusa motoboy confirmando a saída da viagem de outro, sem mudar o estado", async () => {
      const deUm = (await viagens(p)).find((t) => t.courier_actor_id === "rid-1");
      assert.ok(deUm, "viagem do motoboy 1 não existe");
      const r = await api(p, "/api/command", TOKEN.rid2, {
        type: "ConfirmTripDeparture",
        command_id: "dep-r5-invasor",
        occurred_at: new Date().toISOString(),
        unit_id: "ITAIM",
        trip_id: deUm.trip_id,
      });
      const res = r.json.result as { ok?: boolean; error?: string } | undefined;
      assert.equal(res?.ok, false, "a saída da viagem de outro foi aceita");
      const depois = (await viagens(p)).find((t) => t.trip_id === deUm.trip_id);
      assert.equal(depois?.state, "preparando_saida", `estado mudou para ${depois?.state}`);
    });

    await prova("R6 queda de rede antes da resposta: a nova tentativa reusa a MESMA identidade e o servidor aplica uma vez", async () => {
      const m1 = await paginaLogada(browser!, p, "/rider-mobile/", TOKEN.rid1, { width: 390, height: 844 });
      const enviados: Record<string, unknown>[] = [];
      let derrubarProxima = true;
      await m1.route("**/api/command", async (route) => {
        enviados.push(corpoDoComando(route.request()));
        if (derrubarProxima) {
          derrubarProxima = false;
          await route.abort("internetdisconnected");
          return;
        }
        await route.continue();
      });
      await m1.waitForSelector("#btnPrimary:visible", { timeout: 5000 });
      await m1.click("#btnPrimary");
      await m1.waitForTimeout(400);
      const ainda = (await viagens(p)).find((t) => t.courier_actor_id === "rid-1");
      assert.equal(ainda?.state, "preparando_saida", "a primeira tentativa (derrubada) teve efeito");
      await m1.click("#btnPrimary");
      await m1.waitForTimeout(600);
      assert.equal(enviados.length, 2, `tentativas: ${enviados.length}`);
      assert.equal(enviados[0].type, "ConfirmTripDeparture");
      assert.equal(enviados[1].command_id, enviados[0].command_id, "a nova tentativa trocou o command_id");
      assert.equal(enviados[1].occurred_at, enviados[0].occurred_at, "a nova tentativa trocou o horário do toque");
      const agora = (await viagens(p)).find((t) => t.courier_actor_id === "rid-1");
      assert.equal(agora?.state, "em_rota", `estado: ${agora?.state}`);
      assert.equal(await textoVisivel(m1, "#errorBox"), null, "erro na tela depois da tentativa que passou");
      await m1.context().close();
    });

    await prova("R7 resposta perdida depois do commit: o reenvio não vira erro nem segundo registro", async () => {
      const m1 = await paginaLogada(browser!, p, "/rider-mobile/", TOKEN.rid1, { width: 390, height: 844 });
      const enviados: Record<string, unknown>[] = [];
      let perderResposta = true;
      await m1.route("**/api/command", async (route) => {
        enviados.push(corpoDoComando(route.request()));
        if (perderResposta) {
          perderResposta = false;
          await route.fetch(); // o servidor recebe e grava...
          await route.abort("connectionreset"); // ...e a resposta não chega
          return;
        }
        await route.continue();
      });
      await m1.waitForSelector("#btnProblem:visible", { timeout: 5000 });
      await m1.click("#btnProblem");
      for (const id of ["#btnPrimary", "#btnSecondary", "#btnProblem"]) assert.equal(await textoVisivel(m1, id), null, `${id} ao lado da pergunta`);
      const [pergunta, voltar] = [await m1.locator("#problemTitle").boundingBox(), await m1.locator("#btnProblemBack").boundingBox()];
      assert.ok(pergunta && voltar && pergunta.y >= 0 && voltar.y + voltar.height <= 844, "alguma opção ficou fora da tela");
      await m1.click("#btnProblemBack");
      assert.equal(await textoVisivel(m1, "#problemChoices"), null, "Voltar não fechou a pergunta");
      await m1.click("#btnProblem");
      await m1.click('[data-problem="pagamento"]');
      await m1.waitForTimeout(400);
      await m1.click('[data-problem="pagamento"]');
      await m1.waitForTimeout(600);
      assert.equal(enviados.length, 2, `tentativas: ${enviados.length}`);
      assert.equal(enviados[1].command_id, enviados[0].command_id, "reenvio trocou o command_id");
      assert.equal(enviados[1].occurrence_id, enviados[0].occurrence_id, "reenvio trocou o occurrence_id");
      const s = await api(p, "/api/snapshot", TOKEN.gerente);
      const doMotoboy = ((s.json.occurrences ?? []) as Array<{ occurrence_id: string }>).filter(
        (o) => o.occurrence_id === enviados[0].occurrence_id,
      );
      assert.equal(doMotoboy.length, 1, `ocorrências do toque: ${doMotoboy.length}`);
      const erro = await textoVisivel(m1, "#errorBox");
      assert.equal(erro, null, `o reenvio apareceu como erro: ${erro}`);
      assert.match((await textoVisivel(m1, "#problemNote")) ?? "", /^Você avisou às \d\d:\d\d: pagamento\. Se for urgente, ligue para a loja\.$/);
      assert.equal(await textoVisivel(m1, "#problemChoices"), null, "a pergunta continuou aberta");
      assert.deepEqual(await escondidosQueAparecem(m1), [], "peça escondida aparecendo no celular");
      await m1.context().close();
      await caixa.reload();
      await caixa.waitForFunction(() => /avisou problema/.test(document.getElementById("focus-title")?.textContent ?? ""), null, { timeout: 8000 });
      assert.equal(await textoVisivel(caixa, "#focus-title"), "Motoboy Um avisou problema: pagamento.");
      assert.match((await textoVisivel(caixa, "#tripsList")) ?? "", /Avisou problema: pagamento/);
      for (const id of ["#occPanel", "#demoNote"]) assert.equal(await textoVisivel(caixa, id), null, `${id} é da demonstração e apareceu na loja`);
      assert.deepEqual(await escondidosQueAparecem(caixa), [], "peça escondida aparecendo no console");
    });

    await prova("R8 reabrir o app não transforma a saída da viagem seguinte em ação duplicada", async () => {
      // Motoboy 3: a primeira ação de cada página recém-aberta é uma saída.
      // Com o contador antigo, as duas seriam `dep-1` e a segunda, recusada.
      const primeira = (await viagens(p)).find((t) => t.courier_actor_id === "rid-3");
      assert.ok(primeira, "viagem do motoboy 3 (montada pelo console em R1) não existe");
      const m3a = await paginaLogada(browser!, p, "/rider-mobile/", TOKEN.rid3, { width: 390, height: 844 });
      await m3a.waitForSelector("#btnPrimary:visible", { timeout: 5000 });
      await m3a.click("#btnPrimary");
      await m3a.waitForTimeout(600);
      assert.equal((await viagens(p)).find((t) => t.trip_id === primeira.trip_id)?.state, "em_rota", "primeira saída não aplicada");
      await m3a.context().close();
      const fechar = await api(p, "/api/command", TOKEN.gerente, {
        type: "CloseTripManually",
        command_id: "cls-r8-sintetico",
        occurred_at: new Date().toISOString(),
        unit_id: "ITAIM",
        trip_id: primeira.trip_id,
        reason: "Encerramento sintético para a próxima viagem",
      });
      assert.equal((fechar.json.result as { ok?: boolean })?.ok, true, `fechar: ${JSON.stringify(fechar.json.result)}`);
      // Terminal recém-aberto de novo: o contador antigo voltaria a ct-1.
      const tablet2 = await paginaLogada(browser!, p, "/console/", TOKEN.tablet, { width: 1024, height: 768 });
      await montarPeloConsole(tablet2, "P-103", "rid-3");
      assert.equal(await textoVisivel(tablet2, "#errorBox"), null, "tablet reaberto mostrou erro");
      const nova = (await viagens(p)).find((t) => t.deliveries.some((d) => d.order_ref === "P-103"));
      assert.ok(nova, "a viagem de P-103 não foi montada");
      const m3b = await paginaLogada(browser!, p, "/rider-mobile/", TOKEN.rid3, { width: 390, height: 844 });
      await m3b.waitForSelector("#btnPrimary:visible", { timeout: 5000 });
      await m3b.click("#btnPrimary");
      await m3b.waitForTimeout(600);
      const erro = await textoVisivel(m3b, "#errorBox");
      assert.equal(erro, null, `saída da viagem seguinte recusada: ${erro}`);
      const depois = (await viagens(p)).find((t) => t.trip_id === nova.trip_id);
      assert.equal(depois?.state, "em_rota", `estado: ${depois?.state}`);
      await m3b.context().close();
      await tablet2.context().close();
    });

    await prova("R9 o servidor recusa viagem para motoboy que não é da casa", async () => {
      const r = await api(p, "/api/command", TOKEN.caixa, {
        type: "CreateTrip",
        command_id: "ct-r9-fantasma",
        occurred_at: new Date().toISOString(),
        unit_id: "ITAIM",
        trip_id: "T-R9-FANTASMA",
        courier_actor_id: "rid-demo",
        deliveries: [{ delivery_id: "D-P-104", order_ref: "P-104" }],
      });
      const res = r.json.result as { ok?: boolean; code?: string } | undefined;
      assert.equal(res?.ok, false, "viagem para motoboy inexistente foi aceita");
      assert.ok(!(await viagens(p)).some((t) => t.trip_id === "T-R9-FANTASMA"), "a viagem fantasma existe");
      // O erro é do caixa. O tablet não pode recebê-lo como se fosse dele.
      const doTablet = await api(p, "/api/snapshot", TOKEN.tablet);
      assert.equal(doTablet.json.last_error ?? null, null, `o tablet recebeu o erro do caixa: ${doTablet.json.last_error}`);
      const doCaixa = await api(p, "/api/snapshot", TOKEN.caixa);
      assert.equal(doCaixa.json.last_error, "UNKNOWN_INTERNAL_RIDER", `o caixa não vê o próprio erro: ${doCaixa.json.last_error}`);
    });

    await prova("R11 console aberto sem código pede o código pessoal; errado não entra, certo entra", async () => {
      const ctx = await browser!.newContext({ viewport: { width: 1024, height: 768 } });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errosDeScript.push(`/console/ sem sessão: ${e.message}`));
      await page.goto(`${p.base}/console/`);
      await page.waitForSelector("#accessGate:visible", { timeout: 8000 });
      await page.fill("#accessCode", "codigo-que-nao-existe");
      await page.click("#accessEnter");
      await page.waitForFunction(() => /não reconhecido/i.test(document.getElementById("accessError")?.textContent || ""), null, { timeout: 5000 });
      assert.equal(await page.isVisible("#accessGate"), true, "código errado fechou a entrada");
      await page.fill("#accessCode", TOKEN.tablet);
      await page.click("#accessEnter");
      await page.waitForSelector("#readyList input[data-order]", { timeout: 8000 });
      assert.equal(await page.isVisible("#accessGate"), false, "a entrada continuou aberta depois do código certo");
      await ctx.close();
    });

    await prova("R14 a folha do dia diz quem levou o quê e não abre para o motoboy", async () => {
      const gerente = await paginaLogada(browser!, p, "/relatorio/", TOKEN.gerente, { width: 1366, height: 900 });
      await gerente.waitForSelector(".r-block h2");
      const antes = await gerente.innerText("main");
      assert.match(antes, /Quem levou o quê/);
      assert.match(antes, /Pedido P-202/, "o pedido da viagem não aparece com o número");
      assert.doesNotMatch(antes, /Rua de Teste/, "endereço no histórico do dia");
      const dia = await api(p, "/api/day-report", TOKEN.gerente);
      const linhas = (dia.json.riders as Array<{ trips: Array<{ stops: Array<{ label?: string; text: string }> }> }>).flatMap((r) => r.trips.flatMap((t) => t.stops));
      const paradas = linhas.filter((x) => x.label);
      assert.deepEqual(linhas.filter((x) => !x.label).map((x) => x.text), ["Avisou problema: pagamento"], "o aviso do motoboy não está na folha");
      assert.match(antes, /Avisou problema: pagamento/);
      assert.equal(await gerente.locator(".r-trip li strong").count(), paradas.length, "a folha mostra outra quantidade de paradas");
      assert.equal(await gerente.locator("#sair, #accessLogout").count() > 0, true, "sem como sair");
      const motoboy = await paginaLogada(browser!, p, "/relatorio/", TOKEN.rid2, { width: 390, height: 844 });
      await motoboy.waitForTimeout(400);
      assert.equal(await motoboy.locator(".r-trip").count(), 0, "o motoboy leu o relatório da operação");
      assert.match(await motoboy.innerText("body"), /da operação/);
      await gerente.context().close(); await motoboy.context().close();
    });

    await prova("R16 a folha mostra o tempo, o previsto e os km de cada linha como o servidor mandou, e cabe no celular e em uma página", async () => {
      const parada = (n: number, extra: object) => ({ order_ref: `teste-${n}`, label: `Pedido ${n} · App`, at: "19:31", text: "Entregue", mark: "done", detail: `comanda 45${n}`, ...extra });
      const viagem = (n: number) => ({ trip_id: `T-${n}`, left: { at: "19:12", text: "Saiu", mark: "done" },
        stops: [parada(100 + n, { took: "19 min", expected: "previsto 17 min" }), parada(200 + n, { took: "1h05" }), parada(300 + n, { at: null, text: "Levando agora", mark: "open", expected: "previsto 9 min" })],
        back: { at: "19:50", text: "Voltou", mark: "done", took: "38 min", expected: "no total, previsto 32 min", distance: n % 2 ? "≈ 11 km pelas ruas" : "12,4 km pelo GPS" } });
      const folha = { ok: true, day: "2026-12-22", today: false, summary: "Motoboy Um levou 6 pedidos em 2 viagens.", notes: ["Nota <b>um</b>.", "Nota dois."],
        riders: [{ label: "Motoboy <i>Um</i>", total: "2 viagens", distance: { text: "≈ 23 km", note: "medidos pelo celular e calculados pelas ruas" }, trips: [viagem(1), viagem(2)] }, { label: "Motoboy Dois", total: "2 viagens", distance: null, trips: [viagem(3), viagem(4)] }],
        loose: { title: "Nenhum pedido próprio sem motoboy", note: null, mark: "done", orders: [] } };
      const page = await paginaLogada(browser!, p, "/relatorio/", TOKEN.gerente, { width: 1366, height: 900 });
      await page.route("**/api/day-report*", (r) => r.fulfill({ json: folha }));
      await page.reload(); await page.waitForSelector(".r-block h2");
      const cruas = await page.$$eval(".r-trip li", (lis) => lis.map((li) => (li as HTMLElement).innerText.split("\n").map((x) => x.trim()).filter(Boolean)));
      assert.deepEqual([cruas[1][2], cruas[1][4]], ["Entregue · comanda\u00a045101", "previsto\u00a017\u00a0min"], "o número se solta do nome no fim da linha");
      const linhas = cruas.map((l) => l.map((x) => x.replaceAll("\u00a0", " ")));
      assert.equal(linhas.length, 20);
      assert.deepEqual(linhas.slice(0, 5), [["19:12", "Saiu"], ["19:31", "Pedido 101 · App", "Entregue · comanda 45101", "19 min", "previsto 17 min"], ["19:31", "Pedido 201 · App", "Entregue · comanda 45201", "1h05"],
        ["Pedido 301 · App", "Levando agora · comanda 45301", "previsto 9 min"], ["19:50", "Voltou", "≈ 11 km pelas ruas", "38 min", "no total, previsto 32 min"]]);
      const texto = await page.innerText("main");
      assert.match(texto, /Motoboy <i>Um<\/i>[\s\S]*≈ 23 km\s+medidos pelo celular e calculados pelas ruas[\s\S]*Nota <b>um<\/b>\. Nota dois\./, "texto do servidor virou marcação ou sumiu");
      assert.equal((await page.pdf({ format: "A4" })).toString("latin1").match(/\/Type\s*\/Page\b/g)?.length, 1, "um dia comum não coube em uma página");
      await page.setViewportSize({ width: 360, height: 780 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360, "a folha vaza para o lado no celular");
      await page.context().close();
    });

    await prova("R17 o mês mostra o que o servidor mandou, leva ao dia, cabe no celular e em uma página, e não abre para o motoboy", async () => {
      const real = await api(p, "/api/month-report", TOKEN.gerente);
      assert.deepEqual([real.status, typeof real.json.month, Array.isArray(real.json.findings)], [200, "string", true]);
      for (const [query, token, status] of [["", TOKEN.rid2, 403], ["?month=2026-13", TOKEN.gerente, 400], ["?month=2999-01", TOKEN.gerente, 400], ["?month=<b>", TOKEN.gerente, 400]] as const)
        assert.equal((await api(p, "/api/month-report" + query, token)).status, status, query);
      const pace = (wait: number, road: number) => ({ wait_min: wait, road_min: road, wait: `${wait} min`, road: `${road} min`, expected: null });
      const mes = (month: string) => ({ ok: true, month, current: month === "2026-12", title: "Dezembro <b>de</b> 2026", summary: "O pedido típico esperou 33 min para sair.",
        pace: { month: { ...pace(33, 27), expected: "previsto 20 min por parada; levou 27 min" }, covered: "24 de 88 com motoboy", weeks: [{ label: "7 a 13", covered: "3 de 35 com motoboy", pace: null }, { label: "14 a 20", covered: "11 de 41 com motoboy", pace: pace(30, 30) }] },
        findings: [{ title: "7 pedidos <i>esperaram</i>", detail: "49 min até sair; os outros, 29 min.", act: "4 dos 7 abriram entre 19h e 20h." }, { title: "Terça, dia 22, foi o mais apertado", detail: "8 pedidos esperaram 50 min.", day: "2026-12-22" }], calm: null, unknown: "Ainda não dá para dizer se o previsto acerta.",
        riders: [{ label: "Motoboy <i>Um</i>", total: { text: "10 pedidos em 8 viagens", note: "em 3 dias" }, road: { text: "7h18 na rua", note: "" }, distance: { text: "≈ 31 km", note: "calculados pelas ruas, fora 5 viagens sem medida" } }, { label: "Motoboy Dois", total: { text: "5 pedidos em 4 viagens", note: "em 2 dias" }, road: { text: "3h13 na rua", note: "" }, distance: null }],
        slowest: [{ day: "2026-12-18", when: "18/12", label: "Pedido 11", total: "1h51", detail: "1h14 na loja e 37 min na rua" }], notes: ["Nota <b>um</b>."],
        loose: { title: "64 de 88 pedidos próprios ficaram sem motoboy registrado", note: "O sistema não sabe qual.", mark: "attention", days: [{ day: "2026-12-09", label: "09/12", count: 4 }, { day: "2026-12-11", label: "11/12", count: 16 }] } });
      const page = await paginaLogada(browser!, p, "/relatorio/", TOKEN.gerente, { width: 1366, height: 900 }), pedidos: string[] = [];
      await page.route("**/api/month-report*", (r) => { const q = new URL(r.request().url()).search; pedidos.push(q); return r.fulfill({ json: mes(q.slice(7) || "2026-12") }); });
      await page.click("#ver-mes"); await page.waitForSelector(".m-pace");
      const linhas = await page.$$eval(".m-pace li, .m-riders li, .m-slow li", (lis) => lis.map((li) => (li as HTMLElement).innerText.split("\n").map((x) => x.trim()).filter(Boolean)));
      assert.deepEqual(linhas, [["O mês", "33 min", "27 min", "24 de 88 com motoboy"], ["7 a 13", "Poucas entregas para medir", "3 de 35 com motoboy"], ["14 a 20", "30 min", "30 min", "11 de 41 com motoboy"],
        ["Motoboy <i>Um</i>", "10 pedidos em 8 viagens", "em 3 dias", "7h18 na rua", "≈ 31 km", "calculados pelas ruas, fora 5 viagens sem medida"], ["Motoboy Dois", "5 pedidos em 4 viagens", "em 2 dias", "3h13 na rua"], ["1h51", "18/12, Pedido 11", "1h14 na loja e 37 min na rua"]]);
      const larguras = await page.$$eval(".m-bar span", (xs) => xs.map((x) => (x as HTMLElement).getBoundingClientRect().width)), por = larguras.map((w, i) => w / [33, 27, 30, 30][i]!);
      assert.ok(Math.max(...por) / Math.min(...por) < 1.02, `o minuto tem tamanhos diferentes nas barras: ${por.map((x) => x.toFixed(2))}`);
      const texto = await page.innerText("main");
      for (const t of ["O mês das entregas", "Dezembro <b>de</b> 2026", "7 pedidos <i>esperaram</i>", "Ainda não dá para dizer se o previsto acerta.", "64 de 88 pedidos próprios ficaram sem motoboy registrado", "Nota <b>um</b>."]) assert.ok(texto.includes(t), `sumiu ou virou marcação: ${t}`);
      assert.equal((await page.pdf({ format: "A4" })).toString("latin1").match(/\/Type\s*\/Page\b/g)?.length, 1, "o mês não coube em uma página");
      assert.equal(await page.isDisabled("#depois"), true, "deixou andar para um mês que não chegou");
      await page.click("#antes"); await page.waitForFunction(() => location.search === "?mes=2026-11");
      await page.waitForFunction(() => !(document.getElementById("depois") as HTMLButtonElement).disabled);
      assert.deepEqual(pedidos, ["", "?month=2026-11"]);
      await page.setViewportSize({ width: 360, height: 780 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360, "o mês vaza para o lado no celular");
      const dia = page.waitForRequest((r) => r.url().endsWith("/api/day-report?day=2026-12-22"), { timeout: 5000 });
      await page.click(".m-found a"); await dia;
      await page.waitForFunction(() => document.getElementById("ver-dia")?.getAttribute("aria-pressed") === "true");
      await page.context().close();
      const motoboy = await paginaLogada(browser!, p, "/relatorio/?mes=2026-12", TOKEN.rid2, { width: 390, height: 844 });
      await motoboy.waitForFunction(() => /da operação/.test(document.body.innerText), null, { timeout: 5000 });
      assert.equal(await motoboy.locator(".m-pace, .m-riders li").count(), 0, "o motoboy leu o relatório da operação");
      await motoboy.context().close();
    });

    await prova("R15 o console mostra sozinho a viagem que mudou em outro aparelho, com o nome do motoboy", async () => {
      const page = await paginaLogada(browser!, p, "/console/", TOKEN.gerente, { width: 1366, height: 900 });
      const cartao = page.locator('#tripsList [data-focus="T-SEED-2"]');
      await cartao.waitFor({ timeout: 5000 });
      assert.doesNotMatch(await cartao.innerText(), /rid-2|T-SEED|D-P-/, "código técnico no cartão da viagem");
      assert.match(await cartao.innerText(), /Ainda não saiu/);
      const saiu = await api(p, "/api/command", TOKEN.rid2, { type: "ConfirmTripDeparture", command_id: "dep-seed-2", occurred_at: new Date().toISOString(), unit_id: "ITAIM", trip_id: "T-SEED-2" });
      assert.equal((saiu.json.result as { ok?: boolean })?.ok, true, JSON.stringify(saiu.json));
      await page.waitForFunction(() => /Saiu/.test(document.querySelector('[data-focus="T-SEED-2"]')?.textContent ?? ""), null, { timeout: 25_000 });
      await page.context().close();
    });

    await prova("R18 viagem esquecida aberta: nenhuma tela diz que ele está voltando, a do motoboy pede para terminar", async () => {
      const antes = (h: number) => new Date(Date.now() - h * 3600_000).toISOString(), ESQUECIDA = "T-ESQUECIDA";
      const fez = async (token: string, type: string, h: number, mais: Record<string, unknown> = {}) => {
        const r = await api(p, "/api/command", token, { type, command_id: `r18-${type}`, occurred_at: antes(h), unit_id: "ITAIM", trip_id: ESQUECIDA, ...mais });
        assert.equal((r.json.result as { ok?: boolean })?.ok, true, `${type}: ${JSON.stringify(r.json)}`);
      };
      await api(p, "/api/ready-order", TOKEN.caixa, { order_ref: "P-105", label: "Pedido 105 · Rua de Teste G, 7", channel: "proprio" });
      await fez(TOKEN.caixa, "CreateTrip", 4.1, { courier_actor_id: "rid-5", deliveries: [{ delivery_id: "D-P-105", order_ref: "P-105" }] });
      await fez(TOKEN.rid5, "ConfirmTripDeparture", 4);
      const celular = await paginaLogada(browser!, p, "/rider-mobile/", TOKEN.rid5, { width: 390, height: 844 });
      await celular.waitForSelector("#btnSecondary:visible", { timeout: 8000 });
      const saiu = (await viagens(p)).find((t) => t.trip_id === ESQUECIDA) as ViagemSnap & { left_open?: string };
      assert.equal(await textoVisivel(celular, "#problemNote"), `Esta viagem ficou aberta: seu último registro foi ${saiu.left_open}. Termine por aqui para pegar a próxima.`, "parou no meio: a entrega ainda se registra");
      await fez(TOKEN.rid5, "ConfirmDelivery", 3.5, { delivery_id: "D-P-105" });
      await fez(TOKEN.rid5, "StartTripReturn", 3.4);
      const dela = (await viagens(p)).find((t) => t.trip_id === ESQUECIDA) as ViagemSnap & { left_open?: string; notices?: unknown };
      assert.match(dela.left_open ?? "", /^(em \d\d\/\d\d, )?às \d\d:\d\d$/);
      assert.equal(dela.notices, undefined, "aviso velho numa viagem que ninguém faz mais");
      assert.ok((await viagens(p)).filter((t) => t.trip_id !== ESQUECIDA).every((t) => !("left_open" in t)), "viagem de agora chamada de esquecida");

      const casa = await paginaLogada(browser!, p, "/console/", TOKEN.gerente, { width: 1366, height: 900 });
      const cartao = casa.locator(`#tripsList [data-focus="${ESQUECIDA}"]`);
      await cartao.waitFor({ timeout: 5000 });
      assert.match(await cartao.innerText(), /Motoboy Cinco\s+Viagem ficou aberta/i);
      const daCasa = await casa.locator("#ridersList .item", { hasText: "Motoboy Cinco" }).innerText();
      assert.match(daCasa, /Viagem ficou aberta/i);
      assert.doesNotMatch(daCasa, /Retornando|Em viagem/i, "a lista de motoboys ainda diz que ele está voltando");
      assert.equal(await casa.isVisible("#locLine"), true);
      // Só ela, parada antes de avisar a volta e por isso ainda "em rota", e uma que nem saiu: o foco é da que nem saiu.
      await casa.route("**/api/snapshot*", async (rota) => {
        const resposta = await rota.fetch(), corpo = await resposta.json() as { trips: ViagemSnap[] };
        const velha = { ...corpo.trips.find((t) => t.trip_id === ESQUECIDA)!, state: "em_rota" };
        await rota.fulfill({ response: resposta, json: { ...corpo, trips: [{ ...velha, trip_id: "T-NEM-SAIU", courier_actor_id: "rid-1", state: "preparando_saida", left_open: undefined }, velha] } });
      });
      await casa.reload();
      await cartao.waitFor({ timeout: 5000 });
      assert.doesNotMatch(await casa.innerText("#focus-title"), /Cinco/, "a esquecida passou na frente de quem está na rua");
      await casa.unroute("**/api/snapshot*");
      await casa.reload();
      await cartao.click();
      assert.equal(await casa.innerText("#focus-title"), "A viagem de Motoboy Cinco ficou aberta.");
      assert.equal(await casa.innerText("#focusSub"), `Último registro ${dela.left_open}. O motoboy termina no app; se não for terminar, encerre aqui.`);
      assert.equal(await casa.isVisible("#locLine"), false, "posição de agora numa viagem que ninguém está fazendo");
      await casa.goto(`${p.base}/central/`);
      const celula = casa.locator(`#cTrips [data-trip="${ESQUECIDA}"]`);
      await celula.waitFor({ timeout: 8000 });
      const dito = await celula.innerText();
      assert.ok(dito.includes("Viagem ficou aberta") && dito.includes(`Não se sabe. Avisou a volta e não registrou a chegada. Último registro ${dela.left_open}.`), dito);
      assert.doesNotMatch(dito, /Voltando|na rua|atraso|sinal|sem posição|Destino/);
      assert.equal(await casa.locator("#cTrips [data-trip]").last().getAttribute("data-trip"), ESQUECIDA, "a esquecida vem antes de quem está na rua");
      await celula.click();
      assert.match(await casa.innerText("#cDetail"), /VIAGEM FICOU ABERTA/i);
      assert.deepEqual([await casa.isVisible("#cFacts"), await casa.isVisible("#cBasis")], [false, false], "tempos e km de agora numa viagem que não é de agora");
      await casa.context().close();

      await celular.reload();
      await celular.locator("#btnPrimary", { hasText: "Cheguei à loja" }).waitFor({ timeout: 8000 });
      assert.deepEqual([await celular.innerText("#stopTitle"), await celular.innerText("#stopSub"), await textoVisivel(celular, "#problemNote")],
        ["Esta viagem ficou aberta", `Seu último registro foi ${dela.left_open}. Toque em Cheguei à loja para terminar.`, null]);
      await celular.click("#btnPrimary");
      await celular.waitForFunction(() => !document.body.innerText.includes("ficou aberta"), null, { timeout: 8000 });
      assert.equal((await viagens(p)).find((t) => t.trip_id === ESQUECIDA)?.state, "encerrada");
      await celular.context().close();
    });

    await prova("R19 da saída à volta, o botão da vez está na tela do celular sem ninguém precisar rolar", async () => {
      // O `click` da prova rola a página sozinho; a pessoa não. Por isso aqui se mede onde o botão está.
      const pedidos = ["P-106", "P-107", "P-108"], VIAGEM = "T-BOTAO", ENDERECO = "Rua Professor de Teste com Nome Comprido, 1234, apto 56";
      for (const ref of pedidos) await api(p, "/api/ready-order", TOKEN.caixa, { order_ref: ref, label: `Pedido ${ref} · Rua de Teste H, 8`, channel: "proprio" });
      let n = 0;
      const faz = async (token: string, type: string, mais: Record<string, unknown> = {}) => {
        const r = await api(p, "/api/command", token, { type, command_id: `r19-${++n}`, occurred_at: new Date().toISOString(), unit_id: "ITAIM", trip_id: VIAGEM, ...mais });
        assert.equal((r.json.result as { ok?: boolean })?.ok, true, `${type}: ${JSON.stringify(r.json)}`);
      };
      const celular = await paginaLogada(browser!, p, "/rider-mobile/", TOKEN.rid5, { width: 360, height: 640 });
      // Como na loja: mapa desenhado, endereço comprido e dados da entrega. Sem eles sobra tela e a medida não vale.
      const ponto = (i: number) => [-23.585 + i * 0.004, -46.675 + i * 0.003];
      await celular.route("**/api/trip/timeline*", (r) => r.fulfill({ json: { trip_id: VIAGEM, route_map: { trip_id: VIAGEM, store: ponto(0), lines: [], planned_path: [0, 1, 2, 3].map(ponto), next: pedidos.map((_, i) => ({ order: i + 1, point: ponto(i + 1), state: "em_rota" })) } } }));
      await celular.route("**/api/trip/delivery-brief*", (r) => r.fulfill({ json: { trip_id: VIAGEM, stops: pedidos.map((order_ref) => ({ order_ref, destino: ENDERECO, label: ENDERECO, cliente: "Cliente de Teste" })) } }));
      const aVista = async (botao: string, titulo: RegExp) => {
        await celular.reload();
        await celular.locator("#riderPlanMap svg").waitFor({ timeout: 8000 });
        await celular.locator(".actions-stack button", { hasText: botao }).first().waitFor({ timeout: 8000 });
        const r = await celular.evaluate((nome) => {
          const b = [...document.querySelectorAll<HTMLElement>(".actions-stack button")].find((x) => x.innerText.trim() === nome)!, q = b.getBoundingClientRect(), t = document.querySelector<HTMLElement>("#stopTitle")!;
          const fim = Math.max(t.getBoundingClientRect().bottom, document.querySelector("#stopSub")!.getBoundingClientRect().bottom);
          return { rolou: scrollY, baixo: Math.round(q.bottom), tela: innerHeight, naFrente: document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2) === b, titulo: t.innerText, fimDoTexto: Math.round(fim), painel: Math.round(document.querySelector(".actions-stack")!.getBoundingClientRect().top), largura: document.documentElement.scrollWidth };
        }, botao);
        assert.ok(r.rolou === 0 && r.baixo <= r.tela && r.naFrente, `"${botao}" fora da tela: ${JSON.stringify(r)}`);
        assert.match(r.titulo, titulo);
        assert.ok(r.fimDoTexto <= r.painel, `o botão cobriu o endereço ou o que fazer: ${JSON.stringify(r)}`);
        assert.equal(r.largura, 360, "a tela ganhou rolagem para o lado");
      };
      await faz(TOKEN.caixa, "CreateTrip", { courier_actor_id: "rid-5", deliveries: pedidos.map((order_ref) => ({ delivery_id: `D-${order_ref}`, order_ref })) });
      await aVista("Confirmar saída", /Confirme a saída/);
      await faz(TOKEN.rid5, "ConfirmTripDeparture");
      await aVista("Abrir rota", /Nome Comprido, 1234, apto 56/);
      await aVista("Cheguei", /Nome Comprido, 1234, apto 56/);
      await faz(TOKEN.rid5, "RecordArrivalReported", { delivery_id: "D-P-106" });
      await aVista("Confirmar entrega", /Nome Comprido, 1234, apto 56/);
      await celular.click("#btnProblem");
      assert.equal(await celular.evaluate(() => scrollY === 0 && [...document.querySelectorAll("#problemChoices h2, #problemChoices button")].map((e) => e.getBoundingClientRect()).every((q) => q.top >= 0 && q.bottom <= innerHeight)), true, "a pergunta do problema não cabe na tela");
      await celular.setViewportSize({ width: 360, height: 400 });
      assert.equal(await celular.evaluate(() => !document.elementFromPoint(180, innerHeight - 10)?.closest(".actions-stack")), true, "com o teclado aberto, o painel do botão cobre a tela");
      await celular.setViewportSize({ width: 360, height: 640 });
      for (const ref of pedidos) await faz(TOKEN.rid5, "ConfirmDelivery", { delivery_id: `D-${ref}` });
      await aVista("Iniciar retorno", /Entrega confirmada/);
      await faz(TOKEN.rid5, "StartTripReturn");
      await aVista("Cheguei à loja", /Voltando para a casa/);
      await celular.click("#btnPrimary");
      await celular.waitForFunction(() => !document.body.innerText.includes("Voltando para a casa"), null, { timeout: 8000 });
      await celular.context().close();
    });

    await prova("R12 tela do motoboy sem código pede o código; depois mostra a viagem dele; Sair volta a pedir", async () => {
      const ctx = await browser!.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errosDeScript.push(`/rider-mobile/ sem sessão: ${e.message}`));
      await page.goto(`${p.base}/rider-mobile/`);
      await page.waitForSelector("#accessGate:visible", { timeout: 8000 });
      await page.fill("#accessCode", TOKEN.rid2);
      await page.click("#accessEnter");
      await page.waitForFunction(() => (document.body.innerText || "").includes("P-202"), null, { timeout: 8000 });
      await page.click("#accessLogout");
      await page.waitForSelector("#accessGate:visible", { timeout: 8000 });
      const guardado = await page.evaluate(() => localStorage.getItem("entregas_pilot_token"));
      assert.equal(guardado, null, "Sair não apagou o código guardado no aparelho");
      await ctx.close();
    });

    await prova("R13 cinco códigos errados travam a origem: o certo não é conferido, quem já entrou segue", async () => {
      const entrar = async (codigo: string) => (await fetch(`${p.base}/api/session`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: codigo }),
      })).status;
      // A origem é a mesma das provas anteriores (R11 já errou uma vez): o
      // contador soma. Exige-se recusa simples primeiro e trava em até 5 erros.
      const respostas: number[] = [];
      for (let i = 0; i < 6 && respostas[respostas.length - 1] !== 429; i++) respostas.push(await entrar(`errado-${i}`));
      assert.equal(respostas[0], 401, `primeiro erro: ${respostas.join(",")}`);
      assert.equal(respostas[respostas.length - 1], 429, `sem trava depois de ${respostas.length} erros: ${respostas.join(",")}`);
      assert.ok(respostas.length <= 5, `trava só depois de ${respostas.length} erros`);
      assert.equal(await entrar("tok-motoboy-4-sintetico"), 429, "código certo conferido durante a trava (oráculo)");
      const jaEntrou = await api(p, "/api/snapshot", TOKEN.gerente);
      assert.equal(jaEntrou.status, 200, "terminal que já tinha entrado caiu com a trava");
    });

    await prova("R10 sem erro de script nas páginas", async () => {
      assert.deepEqual(errosDeScript, []);
    });
  } finally {
    if (browser) await browser.close();
    await derrubar(p);
  }
  console.log(`\n${passou}/${passou + falhas.length} provas da viagem real pela interface`);
  if (falhas.length) {
    for (const f of falhas) console.log(`  - ${f}`);
    process.exitCode = 1;
    return;
  }
  console.log("REAL_TRIP_UI_GREEN");
}

main().catch((e) => {
  console.error("falha ao executar a suíte:", e);
  process.exitCode = 1;
});
