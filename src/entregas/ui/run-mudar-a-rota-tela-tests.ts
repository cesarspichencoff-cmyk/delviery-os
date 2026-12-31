/**
 * Mudar a rota pela TELA do motoboy: a página de verdade, no tamanho do celular, contra as regras de verdade (a loja de
 * mentira de `mudar-a-rota-bancada`). Só a entrega dos arquivos e a leitura da ficha são desta prova; o piloto inteiro com
 * banco é o ensaio. Pedidos, ruas e nomes são inventados.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";

import { RIDER_UNDO_REASON } from "../foundation/trip-machine";
import { LEAD, OTHER, RIDER, withShop, type Order, type Shop } from "../pilot/mudar-a-rota-bancada";
import { isOperationalRef, operationalPurpose } from "../pilot/operational-stops";
import { naoSeLe } from "./leitura-da-tela";

const UI = join(process.cwd(), "src/entregas/ui"), TYPES: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
let browser: Browser, passed = 0;
const failures: string[] = [], only = process.argv[2];
async function test(name: string, fn: () => Promise<void>): Promise<void> {
  if (only && !name.includes(only)) return;
  try { await fn(); passed += 1; } catch (e) { failures.push(`${name}: ${e instanceof Error ? e.message.split("\n").slice(0, 12).join("\n   ") : String(e)}`); }
}

interface Phone {
  shop: Shop; page: Page;
  /** O que a loja faz de diferente com a próxima mudança: `lost` grava e não responde; `down` não grava nem responde. */
  net: { edit: "ok" | "lost" | "down"; version: string; loads: number };
  /** Espera a tela parar de pedir coisas à loja. */
  settle: () => Promise<void>;
  asked: string[]; answer: boolean;
  tap: (name: string | RegExp, within?: string) => Promise<void>;
  stop: (i: number) => ReturnType<Page["locator"]>;
  names: () => Promise<string[]>;
  foot: () => Promise<{ primary: string; off: boolean; note: string }>;
  /** Abre a edição, espera a lista de pedidos e devolve quem pode entrar. */
  edit: () => Promise<string[]>;
  tick: (label: string) => Promise<void>;
  save: () => Promise<void>;
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const part of req) text += part;
  return JSON.parse(text || "{}");
}

/** A loja no ar com a tela aberta no celular do motoboy. `before` monta a viagem que ele encontra ao abrir. */
const withPhone = (orders: Order[], before: (shop: Shop) => Promise<void>, work: (phone: Phone) => Promise<void>, size = { width: 360, height: 740 }) => withShop(orders, async shop => {
  await before(shop);
  let quietSince = 0;
  const net: Phone["net"] = { edit: "ok", version: "v1", loads: 0 }, asked: string[] = [], open = new Set<ServerResponse>(), as = <T>(fn: () => Promise<T>) => shop.facade.withActor(RIDER, fn);
  const brief = async (): Promise<unknown[]> => {
    const saved = new Map(shop.routing.destinationsFor("T").map(s => [s.order_ref, s]));
    return (await shop.stops()).filter(d => d.state !== "entregue_confirmado").map(({ order_ref: ref }) => {
      const stop = saved.get(ref), order = orders.find(o => o.ref === ref);
      if (isOperationalRef(ref)) return { order_ref: ref, operational: true, purpose: operationalPurpose(ref), label: stop?.operational?.label, destino: stop?.destination ?? null, observacao_entrega: stop?.operational?.note ?? null };
      return { order_ref: ref, pedido: "Pedido " + ref, destino: stop?.neemo?.address || stop?.destination || (order?.route ? order.route + " · Ap 7" : null), cliente: "Cliente Inventado " + ref, acao_pagamento: null, pagamento_online: null };
    });
  };
  async function serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url!, "http://x").pathname, reply = (status: number, data: unknown) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(data)); };
    if (path === "/api/snapshot") return reply(200, { ...await as(() => shop.facade.snapshot()), rider_self_dispatch: true, ui_version: net.version });
    if (path === "/api/trip/timeline") return reply(200, { trip_id: "T", route_summary: null });
    if (path === "/api/trip/delivery-brief") return reply(200, { trip_id: "T", stops: await brief() });
    if (path === "/api/command") {
      const result = await shop.facade.executeAs(RIDER, await body(req) as never);
      return reply(200, { result });
    }
    if (path === "/api/rider/ready-orders" && req.method === "GET") return reply(200, { ok: true, ui_version: net.version, ...await as(() => shop.facade.riderQueueView()) });
    if (path === "/api/rider/ready-orders") {
      const asks = await body(req), action = asks.action as "edit" | "suggest";
      if (action === "edit" && net.edit === "down") return void req.socket.destroy();
      const { status, body: answer } = await as(() => shop.change[action](RIDER, asks));
      return action === "edit" && net.edit === "lost" ? void req.socket.destroy() : reply(status, answer);
    }
    if (path.startsWith("/api/")) return reply(404, {});
    const file = path.endsWith("/") ? path + "index.html" : path;
    if (path === "/rider-mobile/") net.loads++;
    try { const data = readFileSync(join(UI, file)); res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "text/plain", "cache-control": "no-store" }); res.end(data); } catch { reply(404, {}); }
  }
  const server = createServer((req, res) => {
    open.add(res);
    res.on("close", () => { open.delete(res); quietSince = Date.now(); });
    void serve(req, res).catch(e => { res.writeHead(500); res.end(String(e)); });
  });
  await new Promise<void>(ok => server.listen(0, "127.0.0.1", ok));
  const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, locale: "pt-BR", timezoneId: "America/Sao_Paulo" }), page = await context.newPage(), broken: string[] = [];
  page.setDefaultTimeout(4_000);
  page.on("pageerror", e => broken.push(e.message));
  await page.addInitScript("globalThis.__name = f => f");
  const phone: Phone = {
    shop, page, net, asked, answer: true,
    settle: async () => {
      // Dá tempo de o toque virar pedido; depois, só segue com a loja quieta.
      for (await page.waitForTimeout(60); open.size || Date.now() - quietSince < 100;) await page.waitForTimeout(20);
    },
    tap: (name, within = "body") => page.locator(within).getByRole("button", { name, ...(typeof name === "string" ? { exact: true } : {}) }).click(),
    stop: i => page.locator("#editStops ol > li").nth(i),
    names: () => page.locator("#editStops ol > li .edit-name").evaluateAll(all => all.map(x => x.firstChild!.textContent!)),
    foot: async () => ({ primary: await page.locator("#btnPrimary").innerText(), off: await page.locator("#btnPrimary").isDisabled(), note: await page.locator("#problemNote").isVisible() ? await page.locator("#problemNote").innerText() : "" }),
    edit: async () => { await phone.tap("Mudar a rota"); await page.locator("#tripEdit").waitFor(); await phone.settle(); assert.deepEqual(await naoSeLe(page), []); return page.locator("#editQueue .pick-name").allInnerTexts(); },
    tick: label => page.locator("#editQueue label", { hasText: label }).locator("input").click(),
    save: async () => { await phone.tap("Salvar rota"); await page.locator("#tripEdit").waitFor({ state: "hidden" }); await phone.settle(); },
  };
  page.on("dialog", d => { asked.push(d.message()); void (phone.answer ? d.accept() : d.dismiss()); });
  try {
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/rider-mobile/`);
    await page.locator("#btnPrimary, #stopCard .pick-row").first().waitFor();
    await phone.settle();
    await work(phone);
    await page.waitForTimeout(200); // o botão que acabou de reativar ainda está clareando
    assert.deepEqual([broken, await naoSeLe(page)], [[], []]);
  } finally { await context.close(); server.closeAllConnections(); server.close(); }
});
const said = (r: { ok: boolean; error?: string }) => assert.ok(r.ok, r.error);
const text = (page: Page, id: string) => page.locator(id).innerText();

const A: Order = { ref: "A", route: "Rua Inventada, 100", minutes: 20 }, B: Order = { ref: "B", route: "Rua Inventada, 300", minutes: 15 }, C: Order = { ref: "C", route: "Travessa Inventada, 50", minutes: 5 };
const late: Order = { ref: "TARDE", route: "Rua Inventada, 400", minutes: 95 }, blind: Order = { ref: "SEM", route: null, minutes: 40 }, old: Order = { ref: "VELHO", route: null, minutes: 250 };
const [atA, atB, atC] = [A, B, C].map(o => o.route + " · Ap 7") as [string, string, string];

async function main() {
  browser = await chromium.launch();

  await test("com uma parada só, inclui outra antes de sair, sem desmontar nada", () => withPhone([A, B], s => s.make("A"), async p => {
    assert.match(await text(p.page, "#nextLine"), /1 pedido espera entrega\. Para levar junto, toque em Mudar a rota\./);
    assert.deepEqual(await p.edit(), ["Pedido B"]);
    assert.deepEqual([await p.names(), await p.foot()], [[atA], { primary: "Salvar rota", off: true, note: "" }], "nada mudou ainda, nada a salvar");
    assert.equal(await p.page.locator("#editStops [data-edit=up]").count(), 0, "com uma parada só não há ordem a mudar");
    await p.tick("Pedido B");
    assert.deepEqual([await p.names(), (await p.foot()).off], [[atA, "Pedido B"], false]);
    await p.save();
    assert.deepEqual([await p.shop.refs(), await text(p.page, "#problemNote")], [["A", "B"], "Rota salva."]);
    assert.deepEqual([await p.page.locator("#riderOverview li > span").allInnerTexts(), await text(p.page, "#stopTitle")], [[atA, atB], "Confirme a saída da casa"]);
  }));

  await test("na rua, com uma parada só, inclui outra e passa ela para a frente: a tela já leva para a nova", () => withPhone([A, B], async s => { await s.make("A"); await s.leave(); }, async p => {
    assert.deepEqual([await text(p.page, "#stopTitle"), await p.page.locator("#riderOverview").isVisible()], [atA, false], "uma parada só já está toda no alto: sem lista repetida");
    await p.edit(); await p.tick("Pedido B");
    await p.tap("Subir Pedido B");
    assert.deepEqual(await p.names(), ["Pedido B", atA]);
    await p.page.evaluate(() => {
      const edit = document.getElementById("tripEdit")!, title = document.getElementById("stopTitle")!;
      new MutationObserver((_, me) => { if (edit.hidden) { document.body.dataset.first = title.textContent!; me.disconnect(); } }).observe(edit, { attributes: true });
    });
    await p.save();
    assert.notEqual(await p.page.locator("body").getAttribute("data-first"), atA, "fechou mostrando a rota velha");
    assert.deepEqual([await p.shop.refs(), await text(p.page, "#stopTitle"), await text(p.page, "#stopMeta")], [["B", "A"], atB, "PARADA 1 DE 2"]);
    assert.equal(await p.page.locator("#btnEditUndo").isVisible(), false);
    await p.edit();
    assert.equal(await p.page.locator("#btnEditUndo").isVisible(), false, "depois da saída não se desfaz a viagem");
  }));

  await test("trocar a única parada: não deixa salvar viagem vazia, e o pedido tirado volta para a lista", () => withPhone([A, B], async s => { await s.make("A"); await s.leave(); }, async p => {
    await p.edit(); await p.tap("Tirar " + atA);
    assert.deepEqual([await p.names(), await p.foot()], [[], { primary: "Salvar rota", off: true, note: "Inclua outra parada para poder tirar esta." }]);
    assert.deepEqual(await p.page.locator("#editStops .edit-gone li > span").allInnerTexts(), [atA]);
    await p.tick("Pedido B"); await p.save();
    assert.deepEqual([await p.shop.refs(), await p.shop.queue(), await text(p.page, "#stopTitle")], [["B"], ["A"], atB]);
  }));

  /** O outro motoboy leva o pedido B numa viagem dele. */
  const takeB = async (s: Shop) => said(await s.run({ type: "CreateTrip", trip_id: "T2", courier_actor_id: "rid-2", deliveries: [{ delivery_id: "x", order_ref: "B", planned_stop_order: 1 }] }, OTHER));
  await test("ao abrir, a lista é a de agora, com os muito antigos por último e o aviso de conferir", () => withPhone([old, A, B, C], s => s.make("A"), async p => {
    await takeB(p.shop);
    assert.deepEqual(await p.edit(), ["Pedido C", "Pedido VELHO"], "o B acabou de sair com outro motoboy");
    assert.equal((await p.page.locator("#editQueue .pick-old").innerText()).toLowerCase(), "abertos há mais de 3 horas · confira se já não saíram");
  }));

  await test("tirou sem querer: Manter devolve a parada e não sobra nada a salvar", () => withPhone([A, B], s => s.make("A", "B"), async p => {
    await p.edit(); await p.tap("Tirar " + atB);
    assert.deepEqual([await p.names(), (await p.foot()).off], [[atA], false]);
    await p.tap("Manter " + atB);
    assert.deepEqual([await p.names(), (await p.foot()).off], [[atA, atB], true]);
  }));

  /** "+ Nova parada": uma retirada na travessa. */
  const pickUp = async (p: Phone) => {
    const form = p.page.locator("#editNew");
    await form.locator("summary").click();
    await form.locator("select[name=preset]").selectOption("other");
    await form.locator("[name=address]").fill("Travessa Inventada, 50");
    await form.locator("select[name=purpose]").selectOption("retirada");
    await p.tap("Adicionar à rota");
    return form;
  };
  await test("parada avulsa entra com o endereço que ele escreveu, repetir a mesma avisa, e a criada e tirada não vai", () => withPhone([A, B], async s => { await s.make("A"); await s.leave(); }, async p => {
    await p.edit(); await pickUp(p);
    await p.tap("Tirar Travessa Inventada, 50"); await p.tick("Pedido B"); await p.save();
    assert.deepEqual(await p.shop.refs(), ["A", "B"]);
    await p.edit(); await p.tap("Tirar " + atB); await p.save();
    await p.edit(); await pickUp(p);
    assert.deepEqual([await p.names(), await p.stop(1).locator("small").innerText(), (await p.foot()).off], [[atA, "Travessa Inventada, 50"], "Retirada", false]);
    const form = await pickUp(p);
    assert.deepEqual([(await p.names()).length, await form.locator("[role=status]").innerText()], [2, "Essa parada já está na lista."]);
    await p.save();
    const [, made] = await p.shop.stops();
    assert.equal(p.shop.routing.destinationsFor("T").find(d => d.order_ref === made!.order_ref)?.destination, "Travessa Inventada, 50");
    assert.deepEqual(await p.page.locator("#riderOverview li").nth(1).locator("small").innerText(), "Retirada");
  }));

  await test("endereço errado: ele escreve o certo, o que digitou não some quando a fila se atualiza, e é o que vale", () => withPhone([A, B], async s => { await s.make("A"); await s.leave(); }, async p => {
    await p.edit(); await p.tap("Trocar endereço");
    const field = p.page.locator("#editStops textarea");
    assert.deepEqual([await field.inputValue(), await field.evaluate(el => el === document.activeElement), (await p.foot()).off], [atA, true, true]);
    await field.fill("Rua");
    assert.deepEqual(await p.foot(), { primary: "Salvar rota", off: true, note: "Escreva a rua e o número." });
    await field.fill("Rua Inventada, 200\napto 12");
    // Sai um pedido da fila com o campo aberto: a lista de baixo muda, o texto e o cursor ficam.
    await takeB(p.shop);
    await p.page.evaluate(() => { const real = Date.now; Date.now = () => real() + 60_000; document.dispatchEvent(new Event("visibilitychange")); });
    await p.page.locator("#editQueue label").waitFor({ state: "detached" });
    assert.deepEqual([await field.inputValue(), await field.evaluate(el => el === document.activeElement), (await p.foot()).off], ["Rua Inventada, 200\napto 12", true, false]);
    await p.save();
    assert.deepEqual([await text(p.page, "#stopTitle"), p.shop.routing.destinationsFor("T")[0]!.destination], ["Rua Inventada, 200 apto 12", "Rua Inventada, 200 apto 12"]);
    assert.deepEqual((await p.shop.events()).map(e => e.event_type), ["delivery_added", "stop_reordered"], "mudar só o endereço não tira nem põe parada");
  }));

  await test("na rua sem endereço, o botão principal é informar o endereço, já no campo certo", () => withPhone([blind, A], async s => { await s.make("SEM"); await s.leave(); }, async p => {
    assert.deepEqual([await text(p.page, "#stopTitle"), await text(p.page, "#btnPrimary")], ["Pedido SEM", "Informar endereço"]);
    await p.tap("Informar endereço");
    const field = p.page.locator("#editStops textarea");
    assert.ok(await field.evaluate(el => el === document.activeElement), "o teclado abre no campo");
    await field.fill("Rua Errada, 1"); await p.tap("Voltar"); await p.tap("Informar endereço");
    assert.equal(await field.inputValue(), "", "o que ele jogou fora não volta");
    await field.fill("Rua Inventada, 200"); await p.save();
    assert.deepEqual([await text(p.page, "#stopTitle"), await text(p.page, "#btnPrimary")], ["Rua Inventada, 200", "Abrir rota"]);
  }));

  await test("sugerir a ordem põe o grande atraso primeiro e só vale depois de salvar", () => withPhone([A, late, B], async s => { await s.make("A", "B", "TARDE"); await s.leave(); }, async p => {
    await p.edit(); await p.tap("Sugerir melhor ordem"); await p.settle();
    assert.deepEqual([await p.names(), (await p.foot()).note, await p.shop.refs()], [["Rua Inventada, 400 · Ap 7", atB, atA], "Mais atrasados primeiro, com o melhor caminho. Confira e salve.", ["A", "B", "TARDE"]]);
    await p.save();
    assert.deepEqual(await p.shop.refs(), ["TARDE", "B", "A"]);
  }));

  await test("montou errado: desfaz antes de sair e os pedidos voltam para a lista de escolher", () => withPhone([A, B], s => s.make("A"), async p => {
    await p.edit(); p.answer = false; await p.tap("Desfazer esta viagem");
    assert.equal((await p.shop.trip()).trip.state, "preparando_saida", "disse não: nada acontece");
    p.answer = true; await p.tap("Desfazer esta viagem");
    await p.page.locator("#stopCard .pick-row").nth(1).waitFor();
    const { trip } = await p.shop.trip();
    assert.deepEqual([trip.state, trip.manual_close_reason, await p.page.locator("#tripEdit").isVisible(), await p.page.locator("#stopCard .pick-name").allInnerTexts()], ["encerrada", RIDER_UNDO_REASON, false, ["Pedido A", "Pedido B"]]);
    assert.deepEqual(p.asked, Array(2).fill("Desfazer esta viagem? Os pedidos voltam para a lista."));
  }));

  await test("a resposta se perdeu depois de gravar: salvar de novo confirma, sem repetir parada", () => withPhone([A, B], async s => { await s.make("A"); await s.leave(); }, async p => {
    await p.edit(); await p.tick("Pedido B"); await pickUp(p); p.net.edit = "lost"; await p.tap("Salvar rota");
    await p.page.getByText("Sem resposta. Toque em Salvar rota de novo quando a internet voltar.").waitFor();
    const kept = await p.shop.refs();
    assert.deepEqual([kept.length, kept.slice(0, 2), await p.page.locator("#tripEdit").isVisible(), await p.names()], [3, ["A", "B"], true, [atA, atB, "Travessa Inventada, 50"]], "gravou, mas a tela não diz que salvou");
    p.net.edit = "ok"; await p.save();
    assert.deepEqual([await p.shop.refs(), (await p.shop.events()).filter(e => e.event_type === "delivery_added").length, await text(p.page, "#problemNote")], [kept, 3, "Rota salva."]);
  }));

  await test("sem internet nada é dado como salvo, e o que ele mexeu continua na tela", () => withPhone([A, B], async s => { await s.make("A"); await s.leave(); }, async p => {
    await p.edit(); await p.tick("Pedido B"); p.net.edit = "down"; await p.tap("Salvar rota");
    await p.page.getByText("Sem resposta.").waitFor();
    assert.deepEqual([await p.shop.refs(), await p.names(), (await p.foot()).off], [["A"], [atA, "Pedido B"], false]);
  }));

  await test("a loja mexeu na viagem enquanto ele editava: a tela segue a de agora sem perder o que ele mudou", () => withPhone([A, B, C], async s => { await s.make("A", "B"); await s.leave(); }, async p => {
    await p.edit(); await p.tap("Trocar endereço", "#editStops li:nth-child(1)"); await p.page.locator("#editStops textarea").fill("Rua Inventada, 200"); await p.tick("Pedido C");
    said(await p.shop.run({ type: "RemoveDeliveryFromTrip", delivery_id: "d-B", reason: "cliente cancelou" }, LEAD));
    await p.tap("Salvar rota"); await p.page.getByText("As paradas mudaram enquanto você mexia. Confira a lista.").waitFor();
    assert.deepEqual([await p.names(), await p.page.locator("#editStops textarea").inputValue()], [[atA, "Pedido C"], "Rua Inventada, 200"]);
    await p.save();
    assert.deepEqual([await p.shop.refs(), await text(p.page, "#stopTitle")], [["A", "C"], "Rua Inventada, 200"]);
  }));

  await test("o pedido que ia entrar foi com outro motoboy: sai da lista com aviso, e o resto salva", () => withPhone([A, B, C], async s => { await s.make("A"); await s.leave(); }, async p => {
    await p.edit(); await p.tick("Pedido B"); await p.tick("Pedido C");
    await takeB(p.shop);
    await p.tap("Salvar rota"); await p.page.getByText("Um pedido que ia entrar saiu da lista. Confira e salve.").waitFor();
    assert.deepEqual(await p.names(), [atA, "Pedido C"]);
    await p.save();
    assert.deepEqual(await p.shop.refs(), ["A", "C"]);
  }));

  await test("Voltar pergunta antes de jogar fora, e o texto jogado fora não reaparece", () => withPhone([A, B], async s => { await s.make("A"); await s.leave(); }, async p => {
    await p.edit(); await p.tap("Voltar");
    assert.deepEqual([p.asked, await p.page.locator("#tripEdit").isVisible()], [[], false], "sem mudança não pergunta nada");
    await p.edit(); await p.tap("Trocar endereço"); await p.page.locator("#editStops textarea").fill("Rua Inventada, 200");
    p.answer = false; await p.tap("Voltar");
    assert.deepEqual([p.asked, await p.page.locator("#editStops textarea").inputValue()], [["Sair sem salvar a rota?"], "Rua Inventada, 200"]);
    p.answer = true; await p.tap("Voltar"); await p.edit();
    assert.deepEqual([await p.names(), (await p.foot()).off, await p.page.locator("#editStops textarea").count()], [[atA], true, 0]);
    await p.tap("Trocar endereço");
    assert.equal(await p.page.locator("#editStops textarea").inputValue(), atA);
  }));

  await test("com a chegada registrada, a parada de agora fica presa em primeiro e as outras mudam", () => withPhone([A, B, C], async s => { await s.make("A", "B"); await s.leave(); said(await s.run({ type: "RecordArrivalReported", delivery_id: "d-A" })); }, async p => {
    assert.equal(await text(p.page, "#btnPrimary"), "Confirmar entrega");
    await p.edit(); await p.tick("Pedido C");
    assert.deepEqual([await p.stop(0).locator("button").count(), await p.stop(0).locator("small").innerText(), await p.stop(1).locator("[data-edit=up]").isDisabled()], [0, "Você está nesta parada", true]);
    await p.tap("Subir Pedido C"); await p.save();
    assert.deepEqual([await p.shop.refs(), await text(p.page, "#btnPrimary")], [["A", "C", "B"], "Confirmar entrega"]);
  }));

  await test("a chegada entrou enquanto ele mudava a ordem: a parada em que está volta para o primeiro lugar", () => withPhone([A, B], async s => { await s.make("A", "B"); await s.leave(); }, async p => {
    await p.edit(); await p.tap("Subir " + atB);
    said(await p.shop.run({ type: "RecordArrivalReported", delivery_id: "d-A" }));
    await p.tap("Salvar rota"); await p.page.getByText("Conclua a parada em que você está antes de mudar a ordem dela.").waitFor(); await p.settle();
    assert.deepEqual([await p.names(), (await p.foot()).off, await p.shop.refs()], [[atA, atB], true, ["A", "B"]]);
  }));

  await test("a loja tirou a única parada com ele na rua: a tela oferece a volta, ele termina e já vê a lista", () => withPhone([A, B], async s => {
    await s.make("A"); await s.leave(); said(await s.run({ type: "RemoveDeliveryFromTrip", delivery_id: "d-A", reason: "cliente cancelou" }, LEAD));
  }, async p => {
    assert.deepEqual([await text(p.page, "#stopTitle"), await text(p.page, "#stopSub"), (await p.foot()).primary], ["Nenhuma parada nesta viagem", "A loja tirou o que faltava. Volte para a loja.", "Iniciar retorno"]);
    await p.tap("Iniciar retorno"); await p.settle(); await p.tap("Cheguei à loja");
    await p.page.locator("#stopCard .pick-row").first().waitFor(); await p.settle();
    assert.deepEqual([(await p.shop.trip()).trip.state, await p.page.locator("#stopCard .pick-name").allInnerTexts()], ["encerrada", ["Pedido A", "Pedido B"]]);
  }));

  await test("nome e endereço de pedido são texto em todas as telas, nunca código", () => {
    const forged = (n: number): Order => ({ ref: `X${n}"></textarea><img src=x onerror="window.__attack=${n}">`, route: `Rua '"><img src=x onerror="window.__attack=1${n}">, ${n}`, minutes: 10 * n });
    const [one, two, three] = [forged(1), forged(2), forged(3)];
    return withPhone([one, two, three], async () => {}, async p => {
      const clean = async (where: string) => assert.deepEqual(await p.page.evaluate(() => [(window as never as Record<string, unknown>).__attack ?? null, document.querySelectorAll("img[src=x]").length]), [null, 0], where);
      const shown = async (what: string, where: string) => { assert.ok((await p.page.locator("main").textContent())!.includes(what), where + " sem o texto"); await clean(where); };
      await shown(one.ref, "lista de pedidos");
      for (const i of [0, 1]) await p.page.locator("#stopCard .pick-row input").nth(i).click();
      await shown(two.ref, "ordem das paradas");
      await p.shop.make(one.ref, two.ref); await p.page.reload(); await p.page.locator("#btnEditTrip").waitFor(); await p.settle();
      await shown(two.route!, "viagem montada");
      await p.edit(); await p.tick(three.ref); await p.tap(/^Trocar endereço$/, "#editStops li:nth-child(1)");
      await p.page.locator("#editStops textarea").fill(`Rua "><img src=x onerror="window.__attack=9">`);
      await p.page.locator("#editStops [data-edit=remove]").nth(1).click();
      await shown("Sai desta viagem", "mudar a rota");
      await p.tap("Salvar rota"); await p.page.getByText("Confira as paradas desta viagem.").waitFor();
      await clean("recusa do servidor"); assert.deepEqual(await p.shop.refs(), [one.ref, two.ref], "referência fora do formato não entra na viagem");
    });
  });

  await test("a numeração conta as já entregues, e a sexta parada não entra", () => {
    const six = [1, 2, 3, 4, 5, 6].map((n): Order => ({ ref: "P" + n, route: "Rua Inventada, " + n * 100, minutes: 10 }));
    return withPhone(six, async s => { await s.make("P1", "P2", "P3", "P4"); await s.leave(); await s.deliver("P1"); }, async p => {
      assert.equal(await text(p.page, "#riderOverview strong"), "MINHA VIAGEM · 1 DE 4 CONCLUÍDAS");
      await p.edit();
      assert.match(await p.page.locator("#editStops ol").getAttribute("style") ?? "", /counter-reset: parada 1/);
      await p.tick("Pedido P5");
      assert.deepEqual([await p.page.locator("#editQueue label", { hasText: "Pedido P6" }).locator("input").isDisabled(), (await p.foot()).note], [true, "No máximo 5 paradas por viagem."]);
      await p.save();
      assert.deepEqual(await p.shop.refs(), ["P1", "P2", "P3", "P4", "P5"]);
      said(await p.shop.run({ type: "RemoveDeliveryFromTrip", delivery_id: "d-P2", reason: "cliente cancelou" }, LEAD));
      await p.page.reload(); await p.page.locator("#stopTitle").waitFor(); await p.settle();
      assert.deepEqual([await text(p.page, "#stopMeta"), await text(p.page, "#stopTitle")], ["PARADA 2 DE 4", "Rua Inventada, 300 · Ap 7"], "parada que saiu não deixa buraco na contagem");
    });
  });

  await test("quem já avisou a volta não vê o botão de mudar a rota", () => withPhone([A, B], async s => { await s.make("A"); await s.leave(); await s.deliver("A"); said(await s.run({ type: "StartTripReturn" })); }, async p => {
    assert.deepEqual([await text(p.page, "#stopTitle"), await p.page.locator("#btnEditTrip").isVisible()], ["Voltando para a casa", false]);
  }));

  for (const [width, height] of [[360, 640], [412, 915]] as const) await test(`em ${width}×${height} o botão de salvar está à vista, nada sai para o lado e todo alvo dá para o dedo`, () =>
    withPhone([A, B, C, late, blind], async s => { await s.make("A", "B", "C", "TARDE"); await s.leave(); }, async p => {
      await p.edit(); await p.tap("Trocar endereço", "#editStops li:nth-child(2)");
      const seen = await p.page.evaluate(() => {
        const at = (el: Element) => el.getBoundingClientRect();
        const save = at(document.getElementById("btnPrimary")!), out = [...document.querySelectorAll("#tripEdit *, .actions-stack *")].filter(el => (el as HTMLElement).offsetParent && at(el).width && (at(el).right > innerWidth + 0.5 || at(el).left < -0.5)).map(el => el.outerHTML.slice(0, 90));
        const small = [...document.querySelectorAll("#tripEdit button, #tripEdit summary, .actions-stack button, .pick-row")].filter(el => (el as HTMLElement).offsetParent && at(el).height < 44).map(el => `${el.textContent!.trim()} ${at(el).height}`);
        return { save: save.top >= 0 && save.bottom <= innerHeight, out, small, wide: document.documentElement.scrollWidth };
      });
      assert.deepEqual(seen, { save: true, out: [], small: [], wide: width });
    }, { width, height }));

  await test("saiu versão nova: a tela parada se renova uma vez, e nunca em cima do que ele está fazendo", () => withPhone([A, B], async s => { await s.make("A"); await s.leave(); }, async p => {
    const opened = async () => { await p.page.locator("#btnPrimary").waitFor(); await p.settle(); };
    await p.page.clock.install(); await p.page.reload(); await opened();
    p.net.loads = 0;
    /** Passa o tempo e a tela relê a fila de pedidos: quantas vezes ela já se renovou? */
    const renewed = async (seconds: number) => {
      await p.page.clock.fastForward(seconds * 1000);
      // A própria passagem do tempo já pode estar trocando a página: aí não há o que avisar.
      await p.page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); }).catch((e: Error) => { if (!/context was destroyed|navigation/i.test(e.message)) throw e; });
      await p.settle(); await p.page.waitForTimeout(250); await opened();
      return p.net.loads;
    };
    assert.equal(await renewed(61), 0, "mesma versão: não recarrega");
    await p.edit(); await p.tick("Pedido B"); await p.tap("Subir Pedido B"); p.net.version = "v2";
    assert.deepEqual([await renewed(61), await p.names()], [0, ["Pedido B", atA]], "mudando a rota: espera");
    await p.tap("Voltar");
    assert.equal(await renewed(12), 0, "acabou de tocar na tela: espera");
    assert.deepEqual([await renewed(30), await text(p.page, "#stopTitle")], [1, atA], "parada: renova");
    p.net.version = "v3";
    assert.deepEqual([await renewed(61), await renewed(61)], [1, 1], "versão indo e voltando não põe a tela em laço");
    assert.equal(await renewed(600), 2, "dez minutos depois, a que saiu entra");
  }));

  await browser.close();
  if (failures.length) { console.error(`MUDAR_A_ROTA_TELA_RED ${passed} ok, ${failures.length} falhas\n` + failures.join("\n")); process.exit(1); }
  console.log(`MUDAR_A_ROTA_TELA_GREEN ${passed}/${passed}`);
}
void main();
