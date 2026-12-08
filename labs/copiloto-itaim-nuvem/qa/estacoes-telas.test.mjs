// Gerência · Estações e Telas (08/12). node qa/estacoes-telas.test.mjs [assets]
// Prova: sete equipamentos em dois grupos; cada um com nome, QR Code que DECODIFICA para o próprio link (leitor
// independente abaixo, com conferência de Reed-Solomon e da informação de formato), link, Copiar e instrução; os links
// dos touch não levam código nem sessão; os das TVs continuam só por toque e somem em 10 min; o modo estação touch é só
// apresentação local; o filtro de menu por perfil do servidor continua tirando TVs e Gestão de quem não é gerência.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "estacoes-telas-")); fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true }); fs.writeFileSync(path.join(tmp, "assets", "package.json"), '{"type":"module"}');
const A = f => import(pathToFileURL(path.join(tmp, "assets", f)).href);
let ok = 0, n = 0; const t = (nome, c) => { n++; if (c) ok++; else console.log("FALHA " + nome); };

// ---------- leitor de QR independente (ISO/IEC 18004, nível M, versões 1–10, modos numérico/alfanumérico/byte) ----------
const EXP = new Array(512), LOG = new Array(256); { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
const BLOCOS_M = { 1: [[1, 26, 16]], 2: [[1, 44, 28]], 3: [[1, 70, 44]], 4: [[2, 50, 32]], 5: [[2, 67, 43]], 6: [[4, 43, 27]], 7: [[4, 49, 31]], 8: [[2, 60, 38], [2, 61, 39]], 9: [[3, 58, 36], [2, 59, 37]], 10: [[4, 69, 43], [1, 70, 44]] };
const ALINHA = { 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
const MASCARA = [(i, j) => (i + j) % 2 === 0, i => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0, (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => (i * j) % 2 + (i * j) % 3 === 0, (i, j) => ((i * j) % 2 + (i * j) % 3) % 2 === 0, (i, j) => ((i + j) % 2 + (i * j) % 3) % 2 === 0];
function formato(mascara) { const d = (0 << 3) | mascara; let r = d << 10; for (let b = 14; b >= 10; b--) if (r & (1 << b)) r ^= 0x537 << (b - 10); return ((d << 10) | r) ^ 0x5412; } // M = 00
function matrizDoSvg(svg) {
  const vb = /viewBox="0 0 (\d+) \1"/.exec(svg); if (!vb) throw Error("viewBox"); const total = +vb[1], q = 4, N = total - 2 * q;
  const M = Array.from({ length: N }, () => new Array(N).fill(false)); let pretos = 0;
  for (const [, x, y] of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) { const c = +x - q, r = +y - q; if (r < 0 || c < 0 || r >= N || c >= N) throw Error("módulo na zona de silêncio"); M[r][c] = true; pretos++; }
  if (!/<rect width="\d+" height="\d+" fill="#fff"\/>/.test(svg)) throw Error("sem fundo branco"); return { M, N, pretos };
}
function lerQr(svg) {
  const { M, N } = matrizDoSvg(svg), v = (N - 17) / 4; if (!BLOCOS_M[v]) throw Error("versão fora da tabela: " + v);
  const finder = (r0, c0) => { for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) { const borda = r === 0 || r === 6 || c === 0 || c === 6, miolo = r >= 2 && r <= 4 && c >= 2 && c <= 4; if (M[r0 + r][c0 + c] !== (borda || miolo)) return false; } return true; };
  if (!finder(0, 0) || !finder(0, N - 7) || !finder(N - 7, 0)) throw Error("padrões de localização");
  for (let k = 8; k < N - 8; k++) if (M[6][k] !== (k % 2 === 0) || M[k][6] !== (k % 2 === 0)) throw Error("padrão de temporização");
  const f1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const f2 = [[N - 1, 8], [N - 2, 8], [N - 3, 8], [N - 4, 8], [N - 5, 8], [N - 6, 8], [N - 7, 8], [8, N - 8], [8, N - 7], [8, N - 6], [8, N - 5], [8, N - 4], [8, N - 3], [8, N - 2], [8, N - 1]];
  const bits = ps => ps.reduce((a, [r, c]) => (a << 1) | (M[r][c] ? 1 : 0), 0);
  const fa = bits(f1), fb = bits(f2), mascara = [0, 1, 2, 3, 4, 5, 6, 7].find(m => formato(m) === fa);
  if (mascara === undefined) throw Error("informação de formato não é nível M"); if (fb !== fa) throw Error("as duas cópias do formato diferem");
  const fun = Array.from({ length: N }, () => new Array(N).fill(false)); const marca = (r0, c0, h, w) => { for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) if (r >= 0 && c >= 0 && r < N && c < N) fun[r][c] = true; };
  marca(0, 0, 9, 9); marca(0, N - 8, 9, 8); marca(N - 8, 0, 8, 9); marca(6, 0, 1, N); marca(0, 6, N, 1);
  const al = ALINHA[v] || []; for (const r of al) for (const c of al) { if ((r === 6 && c === 6) || (r === 6 && c === al.at(-1)) || (r === al.at(-1) && c === 6)) continue; marca(r - 2, c - 2, 5, 5); }
  if (v >= 7) { marca(0, N - 11, 6, 3); marca(N - 11, 0, 3, 6); }
  const fluxo = []; let sobe = true;
  for (let j = N - 1; j > 0; j -= 2) { if (j === 6) j--; for (let k = 0; k < N; k++) { const i = sobe ? N - 1 - k : k; for (const c of [j, j - 1]) if (!fun[i][c]) fluxo.push(M[i][c] !== MASCARA[mascara](i, c)); } sobe = !sobe; }
  const blocos = BLOCOS_M[v].flatMap(([q, tot, dad]) => Array.from({ length: q }, () => ({ tot, dad, d: [], e: [] }))), totalCw = blocos.reduce((a, b) => a + b.tot, 0);
  const cw = []; for (let i = 0; i < totalCw; i++) { let b = 0; for (let k = 0; k < 8; k++) b = (b << 1) | (fluxo[i * 8 + k] ? 1 : 0); cw.push(b); }
  let p = 0; const maxD = Math.max(...blocos.map(b => b.dad)); for (let i = 0; i < maxD; i++) for (const b of blocos) if (i < b.dad) b.d.push(cw[p++]);
  const ec = blocos[0].tot - blocos[0].dad; for (let i = 0; i < ec; i++) for (const b of blocos) b.e.push(cw[p++]);
  for (const b of blocos) { const c = [...b.d, ...b.e]; for (let k = 0; k < ec; k++) { let s = 0; for (const x of c) s = mul(s, EXP[k]) ^ x; if (s !== 0) throw Error("Reed-Solomon não fecha"); } }
  const dados = blocos.flatMap(b => b.d); let bi = 0; const le = k => { let x = 0; for (let i = 0; i < k; i++) { const by = dados[(bi >> 3)]; x = (x << 1) | (by === undefined ? 0 : (by >> (7 - (bi & 7))) & 1); bi++; } return x; };
  const AL = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:", bytes = []; let texto = "";
  for (;;) {
    if (bi + 4 > dados.length * 8) break; const modo = le(4); if (modo === 0) break;
    if (modo === 4) { const cnt = le(v < 10 ? 8 : 16); for (let i = 0; i < cnt; i++) bytes.push(le(8)); texto += Buffer.from(bytes.splice(0)).toString("utf8"); }
    else if (modo === 2) { let cnt = le(v < 10 ? 9 : 11); while (cnt >= 2) { const x = le(11); texto += AL[Math.floor(x / 45)] + AL[x % 45]; cnt -= 2; } if (cnt) texto += AL[le(6)]; }
    else if (modo === 1) { let cnt = le(v < 10 ? 10 : 12); while (cnt >= 3) { texto += String(le(10)).padStart(3, "0"); cnt -= 3; } if (cnt === 2) texto += String(le(7)).padStart(2, "0"); else if (cnt === 1) texto += String(le(4)); }
    else throw Error("modo não suportado: " + modo);
  }
  return { texto, versao: v, mascara };
}
const decodifica = (svg, url) => { try { return lerQr(svg).texto === url; } catch (e) { console.log("  leitor: " + e.message); return false; } };

// ---------- o cartão ----------
const { cartaoTVs, ligarTVs, qrSvg, ESTACOES, PAINEIS, linkEstacao } = await A("surfaces/gerencia-tvs.js");
const { qrMatriz } = await A("qr-local.js");
{ // controle do leitor: ele recusa um QR adulterado (um módulo de dado invertido) e lê textos de vários modos e tamanhos
  for (const s of ["HELLO WORLD", "0123456789012", "https://x.test/a?b=1&c=ç", "x".repeat(150)]) t("leitor lê o gerador: " + s.slice(0, 20), decodifica(qrSvg(s), s));
  const bom = qrSvg("https://x.test/tv#t=AAAA-BBBB-CCCC-DDDD"), m = qrMatriz("https://x.test/tv#t=AAAA-BBBB-CCCC-DDDD");
  const alvo = "M" + (m.size - 1 + 4) + " " + (m.size - 1 + 4) + "h1v1h-1z"; const ruim = bom.includes(alvo) ? bom.replace(alvo, "") : bom.replace('<path d="', '<path d="' + alvo);
  t("controle: leitor recusa QR com um módulo de dado trocado", ruim !== bom && !decodifica(ruim, "https://x.test/tv#t=AAAA-BBBB-CCCC-DDDD"));
}
globalThis.location = { origin: "https://tata-delivery-os.tata-selecao.workers.dev" };
const fechado = cartaoTVs();
t("título único: Estações e Telas", (fechado.match(/<h2>/g) || []).length === 1 && fechado.includes("<h2>Estações e Telas</h2>"));
t("dois grupos, nesta ordem: interativas e painéis", fechado.indexOf('data-grupo="interativas"') > 0 && fechado.indexOf('data-grupo="paineis"') > fechado.indexOf('data-grupo="interativas"') && fechado.includes("<h3>Estações interativas</h3>") && fechado.includes("<h3>Painéis de acompanhamento</h3>"));
const nomes = [...fechado.matchAll(/<h4>([^<]+)<\/h4>/g)].map(x => x[1]);
t("sete equipamentos com os nomes pedidos", JSON.stringify(nomes) === JSON.stringify(["Touch Salão", "Touch Delivery", "Sushi 1", "Sushi 2", "Sushi 3", "Cozinha", "Motoboys"]));
t("fechado: nenhum link de TV na tela (continua só por toque)", /data-gerencia-tvs-abrir/.test(fechado) && !/tv#t=/.test(fechado));
for (const e of ESTACOES) {
  const url = linkEstacao("https://tata-delivery-os.tata-selecao.workers.dev", e), bloco = fechado.slice(fechado.indexOf('data-estacao="' + e.id + '"'), fechado.indexOf("</article>", fechado.indexOf('data-estacao="' + e.id + '"')));
  t(e.nome + ": link abre a operação real no menu do setor e só liga o modo touch", url === "https://tata-delivery-os.tata-selecao.workers.dev/operacao-real#/copiloto?unidade=ITAIM&menu=" + e.menu + "&estacao=" + e.id);
  t(e.nome + ": link sem código, token, sessão nem conta", !/[?&](t|token|code|codigo|session|sessao|email|conta|perfil)=/i.test(url) && !/tv#|Bearer|__login/.test(url));
  const svg = /<svg class="gerencia-tv__qr"[\s\S]*?<\/svg>/.exec(bloco)?.[0] ?? "";
  t(e.nome + ": QR Code decodifica exatamente para o link", decodifica(svg, url));
  t(e.nome + ": link visível e Copiar com o mesmo link", bloco.includes('href="' + url.replaceAll("&", "&amp;") + '"') && bloco.includes('data-copiar="' + url.replaceAll("&", "&amp;") + '"'));
  t(e.nome + ": instrução com conta coletiva do setor, modo touch e atalho", bloco.includes("conta coletiva <b>" + e.conta + "</b>") && /Ligar modo estação touch/.test(bloco) && /Criar atalho/.test(bloco));
}
t("Touch Delivery: usa a conta coletiva Delivery e afasta a Atendimento", ESTACOES[1].conta === "Delivery" && /nem a Atendimento/.test(fechado.slice(fechado.indexOf('data-estacao="touch-delivery"'))));
t("Touch Salão abre o Salão; Touch Delivery abre o Delivery", ESTACOES[0].menu === "salao" && ESTACOES[1].menu === "delivery");
t("painéis fechados: nome, o que mostra, instrução e lugar do QR", PAINEIS.every(p => { const i = fechado.indexOf('data-tela="' + p.tela + '"'), b = fechado.slice(i, fechado.indexOf("</article>", i)); return i > 0 && b.includes("<h4>" + p.nome + "</h4>") && /só mostra/.test(b) && /aparecem ao tocar/.test(b) && /Sem login/.test(b); }));

// abrir os painéis (API falsa) → cinco QR que decodificam, Copiar de cada um; somem em 10 min
let ouvinte = null; const doc = { addEventListener: (_, f) => { ouvinte = f; }, body: { appendChild() {} }, createElement: () => ({ setAttribute() {}, style: {}, select() {}, remove() {} }), execCommand: () => false };
const C = { "sushi-1": "AAAABBBBCCCCDDDD", "sushi-2": "EEEEFFFFGGGGHHHH", "sushi-3": "JJJJKKKKLLLLMMMM", "cozinha-1": "NNNNOOOOPPPPQQQQ", motoboys: "RRRRSSSSTTTTUUUU" };
const TIT = { "sushi-1": "Sushi 1 · Combinados + Duplas", "sushi-2": "Sushi 2 · Enrolados", "sushi-3": "Sushi 3 · Sushi Quentes", "cozinha-1": "Cozinha 1", motoboys: "Motoboys" };
const telas = Object.entries(C).map(([tela, c]) => ({ tela, titulo: TIT[tela], url: "https://tata-delivery-os.tata-selecao.workers.dev/tv#t=" + c }));
let renders = 0, escrito = null, falha = false; const nav = { clipboard: { writeText: async x => { if (falha) throw Error("negado"); escrito = x; } } };
ligarTVs(() => renders++, doc, async () => ({ status: 200, json: async () => ({ telas }) }), nav);
await ouvinte({ target: { closest: s => s === "[data-gerencia-tvs-abrir]" ? {} : null }, preventDefault() {} });
const aberto = cartaoTVs();
for (const x of telas) { const i = aberto.indexOf('data-tela="' + x.tela + '"'), b = aberto.slice(i, aberto.indexOf("</article>", i)), svg = /<svg class="gerencia-tv__qr"[\s\S]*?<\/svg>/.exec(b)?.[0] ?? "";
  t("painel " + x.tela + ": QR decodifica para o link da TV", decodifica(svg, x.url)); t("painel " + x.tela + ": link e Copiar", b.includes('href="' + x.url + '"') && b.includes('data-copiar="' + x.url + '"')); }
t("aberto: continua com os dois touch e o botão Esconder", (aberto.match(/<h4>/g) || []).length === 7 && /data-gerencia-tvs-fechar/.test(aberto));
const clique = alvo => ouvinte({ target: { closest: s => s === "[data-copiar]" ? { getAttribute: k => k === "data-copiar" ? alvo.url : alvo.chave } : null }, preventDefault() {} });
await clique({ url: telas[4].url, chave: "motoboys" });
t("Copiar: escreve exatamente o link e confirma na tela", escrito === telas[4].url && /Link copiado/.test(cartaoTVs()));
falha = true; await clique({ url: linkEstacao("https://tata-delivery-os.tata-selecao.workers.dev", ESTACOES[0]), chave: "touch-salao" });
t("Copiar sem permissão e sem cópia de reserva: diz que não copiou (não finge)", /Não copiou/.test(cartaoTVs()) && !/Link copiado/.test(cartaoTVs()));
t("painéis somem sozinhos em 10 min; touch ficam", !/tv#t=/.test(cartaoTVs(Date.now() + 11 * 60000)) && /Touch Delivery/.test(cartaoTVs(Date.now() + 11 * 60000)));
{ let ouv2 = null; ligarTVs(() => {}, { addEventListener: (_, f) => { ouv2 = f; } }, async () => ({ status: 401, json: async () => ({}) }), nav);
  await ouv2({ target: { closest: s => s === "[data-gerencia-tvs-abrir]" ? {} : null }, preventDefault() {} }); const r = cartaoTVs(Date.now() + 11 * 60000);
  t("sem ser o dono (401): nenhum link de TV, aviso claro", !/tv#t=/.test(r) && /Só a conta da gerência/.test(r)); }

// ---------- modo estação touch ----------
const { criarEstacaoTouch, CHAVE } = await A("surfaces/estacao-touch.js");
const fazDoc = () => { const cls = new Set(), at = {}, el = { "estacao-touch-alternar": { textContent: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }, "estacao-touch-status": { hidden: true, textContent: "" } }; let ouv = null;
  return { cls, el, clicar: id => ouv({ target: { closest: s => s === "#" + id ? {} : null }, preventDefault() {} }), d: { body: { classList: { toggle: (c, on) => on ? cls.add(c) : cls.delete(c) }, setAttribute: (k, v) => at[k] = v, removeAttribute: k => delete at[k] }, getElementById: id => el[id], addEventListener: (_, f) => { ouv = f; } } }; };
const loja = () => { const m = new Map(); return { m, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
{ const s = loja(), x = fazDoc(); globalThis.addEventListener = () => {}; criarEstacaoTouch({ doc: x.d, store: s, params: () => new URLSearchParams("unidade=ITAIM&menu=delivery") });
  t("sem link nem escolha: modo desligado", !x.cls.has("estacao-touch") && s.m.size === 0 && x.el["estacao-touch-alternar"].textContent === "Ligar modo estação touch"); }
{ const s = loja(), x = fazDoc(); criarEstacaoTouch({ doc: x.d, store: s, params: () => new URLSearchParams("unidade=ITAIM&menu=delivery&estacao=touch-delivery") });
  t("link da estação liga o modo e guarda no aparelho (só esta chave)", x.cls.has("estacao-touch") && s.m.get(CHAVE) === "touch-delivery" && s.m.size === 1 && x.el["estacao-touch-status"].hidden === false);
  x.clicar("estacao-touch-alternar"); t("Conta → Desligar: volta ao normal e apaga a escolha", !x.cls.has("estacao-touch") && s.m.size === 0);
  x.clicar("estacao-touch-alternar"); t("Conta → Ligar: liga de novo", x.cls.has("estacao-touch") && s.m.get(CHAVE) === "touch-delivery"); }
{ const s = loja(), x = fazDoc(); s.setItem(CHAVE, "admin"); criarEstacaoTouch({ doc: x.d, store: s, params: () => new URLSearchParams("menu=gestao&estacao=gerencia") });
  t("valor estranho no link ou no aparelho: ignorado", !x.cls.has("estacao-touch") && s.m.get(CHAVE) === "admin"); }
{ const src = fs.readFileSync(path.join(ativos, "surfaces", "estacao-touch.js"), "utf8").replace(/^\s*\/\/.*$/gm, "");
  t("modo touch não toca em conta, sessão, fetch, cookie nem permissão", !/fetch\(|cookie|__login|__logout|Authorization|sessionStorage|perfil/i.test(src)); }

// ---------- o servidor continua filtrando o menu por perfil com o HTML novo ----------
{ const html = fs.readFileSync(path.join(ativos, "operacao-real.html"), "utf8"); const { htmlDoPerfil } = await import(pathToFileURL(path.join(raiz, "servidor", "acesso-setores-o.mjs")).href);
  for (const perfil of ["delivery", "salao", "sushi", "bar"]) { const h = htmlDoPerfil(html, perfil); t("perfil " + perfil + ": sem TVs, sem Gestão, sem Demonstração; com o botão do modo touch", !/menu=tvs">TVs/.test(h) && !/menu=gestao">Gestão/.test(h) && !/Demonstração/.test(h) && /id="estacao-touch-alternar"/.test(h)); }
  // 08/12-v: Gestão e TVs têm a entrada principal na TATÁ Central; no menu do Delivery OS fica a Central.
  const g = htmlDoPerfil(html, "gerencia"); t("gerência: Central no menu; Gestão e TVs pela Central (endereços antigos valem)", /href="\/central"/.test(g) && !/menu=gestao">Gestão/.test(g) && !/menu=tvs">TVs/.test(g));
  t("operação real: o cartão Estações e Telas aparece na Gestão", /menu==='gestao'\|\|menu==='tvs'\?cartaoTVs\(\)/.test(fs.readFileSync(path.join(ativos, "operacao-real.js"), "utf8"))); }
fs.rmSync(tmp, { recursive: true, force: true });
console.log((ok === n ? "APROVADO " : "REPROVADO ") + ok + "/" + n); process.exit(ok === n ? 0 : 1);
