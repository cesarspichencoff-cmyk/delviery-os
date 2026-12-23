/* Provas do termômetro na página de verdade: abre a cópia do /operacao-real com leitura INVENTADA, relógio falso e sem rede.
     node provas.cjs <pasta assets do copiloto-itaim-nuvem>                      → comportamento e desenho
     node provas.cjs <pasta assets> --noite 2026-12-18                           → uma noite REAL do lote, leitura a leitura contra o motor
   Os assets do site ainda não estão nesta linha do Git. Para trazer:
     git fetch origin claude/salao-resultados-dia-20261219 && git archive FETCH_HEAD labs/copiloto-itaim-nuvem | tar -x -C <pasta>
   A camada de voz (voz-perfil-1912/, ao lado dos assets) entra junto quando existe, na mesma ordem do servidor.
   --camadas <arquivo.cjs>: outras mudanças do servidor nesta página, {script, html}: texto → texto. --fotos <pasta>: guarda as telas (na noite real, só as dos avisos). */
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), assert = require("assert/strict"), RAIZ = path.join(__dirname, "../../.."), { bloco } = require("./montar.js");
const args = process.argv.slice(2), opcao = n => args.includes(n) ? args[args.indexOf(n) + 1] : null, NOITE = opcao("--noite"), FOTOS = opcao("--fotos"), ASSETS = args[0] && !args[0].startsWith("--") ? path.resolve(args[0]) : path.join(__dirname, "../assets");
if (!fs.existsSync(path.join(ASSETS, "operacao-real.js"))) { console.error("Não achei os assets do site em " + ASSETS + ". Veja o começo deste arquivo."); process.exit(2); }
const VOZ = path.join(ASSETS, "../voz-perfil-1912/bloco.min.js"), NO_AR = opcao("--camadas") ? require(path.resolve(opcao("--camadas"))) : { html: x => x, script: x => fs.existsSync(VOZ) ? x + "\n;" + fs.readFileSync(VOZ) + "\n" : x };
const BLOCO = bloco(), MIN = 60000, SITE = "http://127.0.0.1:8307", colar = b => NO_AR.script(b) + "\n;" + BLOCO + "\n", TOUCH = { width: 1024, height: 768 };
const PRACAS = ["combinados", "duplas", "enrolados", "cozinha_quentes", "enrolados_quentes"];

/* ---- a página ---- */
const chave = n => ("a" + n.toString(16).padStart(8, "0")).repeat(8).slice(0, 64), dia = t => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(t);
function leitura(agora, pedidos, lida = agora - 13000) {
  const orders = pedidos.map(p => ({ key: chave(p.id), code: String(1000 + p.id % 9000), courier: false, hour: null, sequence: String(p.id % 1000).padStart(3, "0"), minutes: p.min, passed: null, remaining: p.falta ?? 30, items: p.itens.map(([station, quantity]) => ({ station, quantity, sku: null, note: false })) }));
  return { schema: "deliveryos-real-viewmodels@1", unit: "ITAIM", somente_leitura: true, demonstracao: false, operational_authority: false, observed_at: Math.max(lida, agora - 1000), salao: null, delivery: { status: "UNKNOWN", orders: null, actions: false }, dispatch_overview: { observed_at: agora - 1000, trips: [] },
    gestor_status: { schema: "deliveryos-gestor-status@1", unit: "ITAIM", source: "LOCAL_5397_GESTOR_VM", source_at: lida, authority: false, coverage: "ACTIVE_ROWS_RECONCILED", preparo: orders.length, prontos: 4, rota: 9, aceite: 0, chegada: 1, ativos: orders.length + 13 },
    production_tv: { schema: "deliveryos-production-tv@1", unit: "ITAIM", authority: false, source_at: lida, day: dia(lida), status: "OBSERVED_PARTIAL", reason: null, revision: 1, slots: [], waiting: orders.length, orders },
    motoboys_tv: { schema: "deliveryos-motoboys-tv@1", unit: "ITAIM", source: "LOCAL_5397_GESTOR_VM", source_at: lida, authority: false, coverage: "PARTIAL", rows: [], signals: [] } };
}
async function abrir(b, { t0, fonte, tela = TOUCH, script = colar, hash = "#/copiloto?unidade=ITAIM&menu=agora", clara = false, pagina = NO_AR.html }) {
  const ctx = await b.newContext({ viewport: tela, reducedMotion: "reduce", deviceScaleFactor: NOITE && FOTOS ? 2 : 1 }), page = await ctx.newPage(), s = { page, erros: [], escritas: 0 };
  await page.clock.install({ time: new Date(t0) }); page.on("pageerror", e => s.erros.push(e.message));
  if (clara) await ctx.addInitScript(() => localStorage.setItem("tata.itaim.estacao-touch", "touch-delivery"));
  await ctx.route("**/*", async rota => {
    const u = new URL(rota.request().url()), p = u.pathname; if (rota.request().method() !== "GET") { s.escritas++; return rota.abort(); } if (u.origin !== SITE) return rota.abort();
    if (p === "/api/operacao-real") { const v = await fonte(await page.evaluate(() => Date.now())); return v ? rota.fulfill({ json: v }) : rota.fulfill({ status: 503, json: { status: "UNKNOWN" } }); }
    const f = path.join(ASSETS, p === "/operacao-real" ? "operacao-real.html" : decodeURIComponent(p.slice(1))); if (p.startsWith("/api/") || !fs.existsSync(f) || !fs.statSync(f).isFile()) return rota.fulfill({ status: 404, body: "" });
    const html = p === "/operacao-real", tipo = html ? "text/html" : { ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml" }[path.extname(p)] || "application/octet-stream", corpo = fs.readFileSync(f);
    return rota.fulfill({ body: p === "/operacao-real.js" ? script(corpo.toString()) : html ? pagina(corpo.toString()) : corpo, contentType: tipo, headers: html ? { "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'" } : {} });
  });
  await page.goto(SITE + "/operacao-real" + hash); await page.waitForTimeout(400);
  s.passar = async (n, ms = MIN) => { for (let k = 0; k < n; k++) { await page.clock.runFor(ms); await page.waitForTimeout(20); } };
  s.ver = () => page.evaluate(() => { const e = document.getElementById("termometro-pausa"); return e && { oculto: e.hidden, tipo: e.dataset.tipo, estado: e.dataset.estado, onde: e.dataset.onde, falha: e.dataset.falha, titulo: e.querySelector("h2,b")?.textContent ?? "", texto: e.innerText.replace(/\s+/g, " ").trim(), link: e.querySelector("a")?.getAttribute("href") ?? null, agora: Date.now() }; });
  s.ate = async (estado, max = 70) => { let v; for (let k = 0; k < max; k++) { await s.passar(1); v = await s.ver(); if (v.estado === estado) return v; } assert.fail("não chegou em " + estado + "; parou em " + JSON.stringify(v)); };
  s.menu = async m => { await page.evaluate(m => { location.hash = "#/copiloto?unidade=ITAIM&" + m; }, m); await s.passar(1, 6000); };
  s.foto = n => FOTOS && page.screenshot({ path: path.join(FOTOS, n + ".png") }); s.fechar = () => ctx.close();
  return s;
}

/* ---- turnos inventados: um pedido a cada `passo` minutos, `dura` minutos na cozinha ---- */
const T0 = Date.parse("2026-12-23T23:00:00Z"), INICIO = T0 - 20 * MIN;
function turno({ ate = 60, passo, dura, itens = k => [[PRACAS[k % 5], 1]] }) {
  const P = []; for (let t = -40, k = 0; t < ate; t += passo, k++) P.push({ id: 1000 + k, ini: t, fim: t + dura, itens: itens(k) });
  return agora => { const t = (agora - T0) / MIN; return leitura(agora, P.filter(p => p.ini <= t && p.fim > t).map(p => ({ ...p, min: Math.floor(t - p.ini) }))); };
}
const Q = { combinados: 3, duplas: 5, enrolados: 5, cozinha_quentes: 2, enrolados_quentes: 2 };
const CALMO = { passo: 3, dura: 20 }, CHEIO = { passo: .95, dura: 45 }, PRACA = { passo: 1.2, dura: 42, itens: k => [[PRACAS[k % 5], Q[PRACAS[k % 5]]]] }, DEMAIS = { passo: .95, dura: 60 };

const PROVAS = {
  "em paz é uma frase só, na Agora": async b => { const s = await abrir(b, { t0: INICIO, fonte: turno(CALMO) }); await s.passar(6); const v = await s.ver(); assert.equal(v.tipo, "clima"); assert.match(v.texto, /^Tudo fluindo Um pedido que entrar agora fica pronto em cerca de \d+ min\.$/); await s.foto("calmo"); return s; },
  "praça: cartão com precedente, luz e selo no mapa, toque leva à praça, e depois tudo recolhe": async b => {
    const s = await abrir(b, { t0: INICIO, fonte: turno(PRACA) }), v = await s.ate("praca"); await s.foto("praca");
    assert.match(v.texto, /^A praça Duplas já ficou assim São \d+ itens agora\. (Em \d+ das|Nas) \d+ noites em que ela encheu desse jeito, os pedidos seguintes levaram mais de 35 min\. Confira se precisa pausar\. Ver a praça Como sei disso$/);
    const mapa = await s.page.evaluate(() => { const c = document.querySelector('a.fluxo__celula[data-no="duplas"]'); return { luz: c.dataset.brilho, selos: [...document.querySelectorAll(".fluxo__selo")].map(x => x.textContent), acesas: document.querySelectorAll("a.fluxo__celula[data-brilho]").length }; }); assert.deepEqual(mapa, { luz: "atencao", selos: ["Conferir pausa"], acesas: 1 });
    await s.page.locator("#termometro-pausa summary").click(); assert.match((await s.ver()).texto, /levaram \d+ min\. Contado em \d+ noites/); await s.passar(1, 24000); assert.equal(await s.page.locator("#termometro-pausa details[open]").count(), 1);
    await s.page.locator('a.fluxo__celula[data-no="duplas"]').click(); await s.passar(1, 1000); assert.match(await s.page.evaluate(() => location.hash), /menu=pracas&area=duplas$/);
    const la = await s.ver(); await s.foto("na-praca"); assert.deepEqual([la.oculto, la.onde, la.link], [false, "fora", null]); await s.menu("menu=agora"); assert.match((await s.ver()).link, /menu=pracas&area=duplas$/);
    await s.passar(17); assert.equal((await s.ver()).tipo, "clima"); assert.equal(await s.page.locator(".fluxo__selo").count(), 0); return s; },
  "loja: aviso no topo e luz nos pedidos em preparo; some em TV e no salão, aparece menor nas outras telas": async b => {
    const s = await abrir(b, { t0: INICIO, fonte: turno(CHEIO), hash: "#/copiloto?unidade=ITAIM&menu=rua" }); await s.passar(4); assert.equal((await s.ver()).oculto, true); await s.ate("pausar"); const v = await s.ver(); assert.deepEqual([v.oculto, v.onde, v.titulo], [false, "fora", "Hora de pausar a loja"]); await s.foto("fora-da-agora");
    for (const m of ["menu=salao", "menu=agora&tela=motoboys", "tela=sushi"]) { await s.menu(m); assert.equal((await s.ver()).oculto, true, m); } await s.menu("menu=agora"); assert.equal((await s.ver()).onde, "agora"); await s.passar(1); await s.foto("loja"); assert.equal(await s.page.locator('a.fluxo__celula[data-no="caixa"]').getAttribute("data-brilho"), "atencao"); return s; },
  "ciclo da pausa: avisa, segura, manda reabrir": async b => { const s = await abrir(b, { t0: INICIO, fonte: turno({ ...CHEIO, dura: 38, ate: 8 }) }); await s.ate("pausar"); const v = await s.ate("segurar"); assert.equal(v.tipo, "clima"); const r = await s.ate("voltar"); await s.foto("voltar"); assert.deepEqual([r.tipo, r.titulo], ["foco", "Pode reabrir"]); return s; },
  "recarregar no meio não repete o aviso nem perde a noite": async b => {
    const s = await abrir(b, { t0: INICIO, fonte: turno(DEMAIS) }), memoria = () => s.page.evaluate(() => JSON.parse(localStorage.getItem("tata-termometro-v1")).loja); await s.ate("pausar"); await s.passar(16); assert.notEqual((await s.ver()).estado, "pausar"); const antes = await memoria();
    await s.page.reload(); await s.passar(1, 31000); const v = await s.ver(), depois = await memoria(); assert.equal(v.oculto, false); assert.notEqual(v.estado, "pausar"); assert.equal(depois.sinal, "pausar"); assert.ok(depois.pedidos.length >= antes.pedidos.length); return s; },
  "leitura parada: diz que está sem leitura, não calcula nada e volta sozinho": async b => { const para = T0 - 10 * MIN, f = turno(CALMO), s = await abrir(b, { t0: INICIO, fonte: t => t >= para && t < para + 8 * MIN ? null : f(t) }); await s.passar(9); assert.equal((await s.ver()).estado, "calmo"); await s.passar(6); const v = await s.ver(); assert.equal(v.estado, "sem_leitura"); assert.doesNotMatch(v.texto, /cerca de/); await s.passar(8); assert.equal((await s.ver()).estado, "calmo"); return s; },
  "almoço só observa; fora do horário não ocupa lugar": async b => { const f = t => leitura(t, Array.from({ length: 50 }, (_, i) => ({ id: i + 1, min: i, itens: [["enrolados", 2]] }))), s = await abrir(b, { t0: Date.parse("2026-12-23T16:00:00Z"), fonte: f }); await s.passar(5); const v = await s.ver(); assert.equal(v.tipo, "clima"); assert.match(v.texto, /só observa/); const z = await abrir(b, { t0: Date.parse("2026-12-23T19:30:00Z"), fonte: f }); await z.passar(5); assert.equal((await z.ver()).oculto, true); await z.fechar(); return s; },
  "site diferente do esperado: a tela segue igual, sem termômetro": async b => { const s = await abrir(b, { t0: T0, fonte: turno(CHEIO), script: x => colar(x.replace("real as relogioReal", "real as outroRelogio").replaceAll("relogioReal()", "outroRelogio()")) }); await s.passar(3); assert.equal(await s.ver(), null); assert.ok(await s.page.locator(".fluxo__organismo").count()); return s; },
  "mapa diferente do esperado: o aviso aparece e o mapa fica como está": async b => { const s = await abrir(b, { t0: INICIO, fonte: turno(CHEIO), script: x => colar(x.replace("data-copiloto-ifood>'+html+", "data-copiloto-ifood>'+html.replaceAll('data-no=','data-nx=')+")) }); await s.ate("pausar"); await s.passar(1); assert.equal(await s.page.locator("a.fluxo__celula[data-brilho]").count(), 0); assert.ok(await s.page.locator('[data-nx="caixa"]').count()); return s; },
  "sessão encerrada: o termômetro some junto": async b => { const s = await abrir(b, { t0: INICIO, fonte: turno(CALMO) }); await s.passar(3); assert.equal((await s.ver()).oculto, false); await s.page.route("**/api/operacao-real*", r => r.fulfill({ status: 401, json: {} })); await s.passar(2); assert.equal((await s.ver()).oculto, true); return s; },
  "estilo desconhecido no site não muda o cartão": async b => {
    const estranho = "section{padding:40px!x;border:3px dotted red;background:#fff;color:#000;display:grid;text-transform:uppercase}main section h2,.ds h2{font:italic 11px cursive;text-align:right;letter-spacing:9px}.ds p,.ds b{color:#111;font-size:9px;text-indent:50px}.ds a{display:block;color:red;transform:rotate(9deg);width:900px}.ds details{border:5px solid red;float:right}.ds summary{display:none}.ds i{width:90px;opacity:0}".replace("!x", "");
    const medir = async pagina => { const s = await abrir(b, { t0: INICIO, fonte: turno(PRACA), pagina }); await s.ate("praca"); const m = await s.page.evaluate(() => { const e = document.getElementById("termometro-pausa"), o = e.getBoundingClientRect(); return [e, ...e.querySelectorAll("*")].map(x => { const r = x.getBoundingClientRect(), c = getComputedStyle(x); return [x.tagName, r.left - o.left, r.top - o.top, r.width, r.height, c.color, c.backgroundColor, c.fontSize, c.fontFamily, c.opacity, c.transform, c.textTransform, c.letterSpacing, c.borderLeft, c.float].join("|"); }); }); return [s, m]; };
    const [s, limpo] = await medir(NO_AR.html), [z, sujo] = await medir(x => NO_AR.html(x).replace("</head>", "<style>" + estranho + "</style></head>")); assert.deepEqual(sujo, limpo); await z.fechar(); return s; },
  "desenho: cabe em toda tela, escura e clara, com contraste e alvo de toque": async b => {
    for (const clara of [false, true]) { const s = await abrir(b, { t0: INICIO, fonte: turno(PRACA), clara }); await s.ate("praca");
      for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1366, 900], [1920, 1080]]) { await s.page.setViewportSize({ width: w, height: h }); await s.page.waitForTimeout(60); await s.foto((clara ? "clara-" : "escura-") + w);
        const m = await s.page.evaluate(() => { const e = document.getElementById("termometro-pausa"), cor = c => c.match(/[\d.]+/g).map(Number), soma = (a, b) => { const [r, g, z, k = 1] = a; return [r, g, z].map((v, i) => v * k + b[i] * (1 - k)); }, luz = c => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
          let pai = e.parentElement; while (pai && cor(getComputedStyle(pai).backgroundColor)[3] === 0) pai = pai.parentElement; const fundo = soma(cor(getComputedStyle(e).backgroundColor), cor(getComputedStyle(pai).backgroundColor)), contra = (x, y) => { const [p, q] = [luz(x), luz(y)].sort((i, j) => j - i); return (p + .05) / (q + .05); }, a = e.querySelector("a");
          return { sobra: Math.max(...[...e.querySelectorAll("*")].map(x => x.getBoundingClientRect().right)) - e.getBoundingClientRect().right, largo: e.getBoundingClientRect().right - innerWidth, toque: a.getBoundingClientRect().height, texto: Math.min(...[...e.querySelectorAll("h2,p,summary")].map(x => contra(cor(getComputedStyle(x).color), fundo))), botao: contra(cor(getComputedStyle(a).color), cor(getComputedStyle(a).backgroundColor)) }; });
        assert.ok(m.sobra <= 0 && m.largo <= 0 && m.toque >= 48 && m.texto >= 7 && m.botao >= 7, JSON.stringify({ clara, w, ...m })); }
      if (clara) return s; assert.deepEqual(s.erros, []); await s.fechar(); } }
};

/* ---- noite real: a página tem de dizer exatamente o que o motor diz, em cada minuto ---- */
async function noiteReal(b, d) {
  const { lerLote, itensEm, hhmm } = require(path.join(RAIZ, "tools/termometro-pausa/pedidos.js")), [T, P, F] = ["motor", "pracas", "fala"].map(x => require(path.join(RAIZ, "src/termometro-pausa", x + ".js"))), H = JSON.parse(fs.readFileSync(path.join(RAIZ, "data/generated/termometro-pausa/pracas.json")));
  const D = lerLote()[d], X = D.pedidos.filter(p => p.turno === "jantar"), L = D.leituras.filter(t => t >= 1080 && t < 1400), zero = Date.parse(d + "T03:00:00Z"), loja = T.novaSessao(), pr = P.novaSessao(); let vista = 0, esperado = null, iguais = 0, sem = 0; const marcos = [];
  const fonte = agora => { const m = (agora - zero) / MIN, t = L.filter(x => x <= m).pop(); if (t === undefined || m - t > 4) return null;
    const A = X.map((p, i) => ({ p, i, itens: [] })).filter(({ p }) => p.ini <= t && (p.fim === null || p.fim > t) && (p.canc === null || p.canc > t)), soma = itensEm(D, Math.floor(t)) || {};
    for (const s of PRACAS) A.filter(x => x.p.pracas.includes(s)).forEach((x, k, da) => x.itens.push([s, k ? 1 : Math.max(1, (soma[s] || 0) - da.length + 1)]));   // a soma da praça é a real; a divisão entre os pedidos, não
    const v = leitura(agora, A.map(x => ({ id: x.i + 1, min: Math.floor(t - x.p.ini), itens: x.itens })), Math.round(zero + t * MIN)), s = v.production_tv.source_at;
    if (s > vista && agora - s <= 3 * MIN) { vista = s; const l = T.doDeliveryOS(v, s), r = T.observar(loja, l); esperado = F.linha(r, P.observar(pr, { dia: l.dia, t: l.t, ...P.doDeliveryOS(v) }, r), H); } return v; };
  const s = await abrir(b, { t0: zero + 1078 * MIN, fonte }); let antes = "";
  for (let k = 0; k < 320; k++) { await s.passar(1); const v = await s.ver(), t = (v.agora - zero) / MIN; if (v.agora - vista > 3 * MIN) { sem++; assert.ok(v.oculto || v.estado === "sem_leitura" || t < 1083, hhmm(t)); continue; }
    if (esperado) { assert.deepEqual([v.estado, v.titulo], [esperado.estado, esperado.titulo], hhmm(t)); for (const f of esperado.texto) assert.ok(v.texto.includes(f.replace(/\s+/g, " ")), hhmm(t) + " " + f); } else assert.equal(v.oculto, true, hhmm(t)); iguais++;
    const marco = v.tipo === "foco" ? v.titulo : ""; if (marco && marco !== antes) { marcos.push(hhmm(t) + " " + marco); await s.foto(d + "-" + hhmm(t).replace(":", "h")); } antes = marco; }
  console.log(d + ": " + iguais + " minutos iguais ao motor, " + sem + " sem leitura · " + (marcos.join(" · ") || "nenhum aviso")); return s;
}

(async () => {
  const b = await chromium.launch(), lista = NOITE ? [["noite real " + NOITE, x => noiteReal(x, NOITE)]] : Object.entries(PROVAS); let ruins = 0;
  await Promise.all(lista.map(async ([nome, f]) => { try { const s = await f(b); assert.deepEqual(s.erros, []); assert.equal(s.escritas, 0); await s.fechar(); console.log("ok      " + nome); } catch (e) { ruins++; console.log("FALHOU  " + nome + "\n        " + String(e.message).slice(0, 600)); } }));
  await b.close(); console.log(lista.length - ruins + " de " + lista.length + " provas passaram"); process.exit(ruins ? 1 : 0);
})();
