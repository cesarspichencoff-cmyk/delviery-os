// Proposta 09/12 "Entregas simples" para o César ver (nada implementado). Pedido dele (09/12, ~19h25):
//   "precisa ser algo mais simples... Só um mapa, viagem, tudo unificado para todo mundo. ... você vê o motoboy, vê a
//    viagem, ele vê a viagem, vê o trajeto e é isso. E ele monta o trajeto antes de sair."
// Leitura desta proposta:
//  - UM objeto para todo mundo: a Viagem (motoboy + pedidos em ordem + trajeto + posição). Operação e motoboy veem a
//    mesma viagem no mesmo mapa; muda só o que cada um pode fazer;
//  - o motoboy monta a ordem das paradas ANTES de sair (a ordem sugerida é uma sugestão por distância; ele decide);
//  - linguagem de quem está na rua: nada de termo técnico na tela do motoboy (pedido do César, 09/12 19h30);
//  - sem posição aparece como sem posição (tracejado + "há N min"), nunca como parado;
//  - a Kai fala uma coisa por vez, com a origem (FATO / INFERÊNCIA), e não mexe em viagem;
//  - mapa desenhado na identidade da casa (não o padrão de um provedor). Nomes, ruas e números são de EXEMPLO.
// node design/gerar-entregas-simples.mjs [pasta-de-saida]
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright';
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), A = path.join(raiz, 'assets');
const saida = path.resolve(process.argv[2] || path.join(raiz, 'qa', 'capturas', 'entregas-simples')); fs.mkdirSync(saida, { recursive: true });

// ── mapa esquemático (mesmo desenho nas três telas: é o mesmo mapa) ──
const RUAS = [[0, 120, 1000, 90], [0, 260, 1000, 300], [0, 430, 1000, 400], [120, 0, 160, 600], [380, 0, 340, 600], [640, 0, 690, 600], [860, 0, 900, 600], [0, 560, 1000, 520], [200, 0, 520, 600]];
const LOJA = [300, 280];
const V1 = { cor: '#8cc63f', pts: [LOJA, [360, 200], [520, 160], [700, 110], [760, 240]], paradas: [[520, 160], [700, 110], [760, 240]], moto: [610, 135] };
const V2 = { cor: '#d9c9a3', pts: [LOJA, [250, 380], [180, 470], [420, 500]], paradas: [[180, 470], [420, 500]], moto: [215, 425] };
const linha = (v, trac = false) => `<polyline points="${v.pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${v.cor}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" ${trac ? 'stroke-dasharray="2 14"' : ''} opacity=".95"/>`;
const paradas = v => v.paradas.map((p, i) => `<g transform="translate(${p[0]},${p[1]})"><circle r="17" fill="#f2ebd9" stroke="#08130d" stroke-width="3"/><text y="6" text-anchor="middle" font-family="IBM Plex Mono" font-weight="700" font-size="17" fill="#08130d">${i + 1}</text></g>`).join('');
const moto = (v, nome, sem = false, esq = false) => { const w = nome.length * 10 + 26, x0 = esq ? -16 - w : 16; return `<g transform="translate(${v.moto[0]},${v.moto[1]})">${sem ? `<circle r="22" fill="none" stroke="#9aa7b0" stroke-width="2.5" stroke-dasharray="5 5"/><circle r="10" fill="#9aa7b0" opacity=".55"/>` : `<circle r="24" fill="${v.cor}" opacity=".22"/><circle r="11" fill="${v.cor}" stroke="#08130d" stroke-width="3"/>`}<rect x="${x0}" y="-44" rx="10" width="${w}" height="26" fill="#0c1811" stroke="${sem ? '#9aa7b0' : v.cor}"/><text x="${x0 + 13}" y="-26" font-family="Hanken Grotesk" font-weight="600" font-size="15" fill="#f2ebd9">${nome}</text></g>`; };
const loja = `<g transform="translate(${LOJA[0]},${LOJA[1]})"><rect x="-22" y="-22" width="44" height="44" rx="12" fill="#08130d" stroke="#8cc63f" stroke-width="3"/><text y="7" text-anchor="middle" font-family="Spectral" font-size="20" fill="#8cc63f">T</text></g>`;
const mapa = (vb, corpo) => `<svg class="mp" viewBox="${vb}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect x="-200" y="-200" width="1400" height="1000" fill="#0b1710"/><path d="M-50 640 C 200 560, 420 610, 1050 470 L1050 700 L-50 700Z" fill="#0f2418"/>${RUAS.map(r => `<line x1="${r[0]}" y1="${r[1]}" x2="${r[2]}" y2="${r[3]}" stroke="#173226" stroke-width="16" stroke-linecap="round"/>`).join('')}${corpo}</svg>`;

const faixa = t => `<div class="fx">${t}</div>`;
// 1 · Operação: o mapa é a tela; a lista de viagens fica ao lado, sem abas
const operacao = `<section class="q q--larga" data-nome="operacao">${faixa('PROPOSTA · 1/3 operação (caixa, gerente, quem abre Entregas) · nomes, ruas e números de EXEMPLO')}<div class="tel tel--larga">
  <div class="mapa-wrap">${mapa('0 0 1000 600', linha(V1) + linha(V2, true) + paradas(V1) + paradas(V2) + loja + moto(V1, 'Motoboy 1', false, true) + moto(V2, 'Motoboy 2', true))}</div>
  <aside class="lado"><small class="sob">TATÁ · ITAIM · ENTREGAS</small><h1>Viagens agora</h1>
   <article class="vg"><i style="background:#8cc63f"></i><div><b>Motoboy 1</b><span>3 pedidos · saiu 19:12 · indo para a parada 2</span><small>sinal agora</small></div></article>
   <article class="vg vg--sem"><i></i><div><b>Motoboy 2</b><span>2 pedidos · saiu 19:20 · rota montada</span><small>sem sinal há 6 min</small></div></article>
   <article class="vg vg--monta"><i style="background:#d9c9a3;opacity:.5"></i><div><b>Motoboy 3</b><span>montando a rota · 2 pedidos</span><small>ainda na loja</small></div></article>
   <div class="kai-l"><b>Kai</b> · O Motoboy 2 está sem sinal desde 19:22. Pode ser o GPS do celular dele.</div>
   <p class="nt">Tocar numa viagem destaca o trajeto dela no mapa. Não há outra tela: mapa + viagens.</p></aside></div></section>`;
// 2 · Motoboy antes de sair: monta a ordem
const monta = `<section class="q" data-nome="monta">${faixa('PROPOSTA · 2/3 motoboy, antes de sair · EXEMPLO')}<div class="tel">
  <div class="mapa-cel">${mapa('150 60 700 480', linha(V1) + paradas(V1) + loja)}</div>
  <div class="folha"><small class="sob">SUA VIAGEM · 3 PEDIDOS</small><h1>Monte a rota</h1>
   <ol class="pr"><li><span class="n">1</span><div><b>Rua de Exemplo, 120</b><small>entregar até 19:45</small></div><span class="ar">↕</span></li>
   <li><span class="n">2</span><div><b>Av. Modelo, 900</b><small>entregar até 19:55</small></div><span class="ar">↕</span></li>
   <li><span class="n">3</span><div><b>Rua Teste, 33</b><small>entregar até 20:05</small></div><span class="ar">↕</span></li></ol>
   <p class="nt">Sugerimos esta ordem. Arraste para mudar.</p>
   <button class="bt">Sair com esta rota</button></div></div></section>`;
// 3 · Motoboy em rota: a mesma viagem, a próxima parada e um botão
const rota = `<section class="q" data-nome="rota">${faixa('PROPOSTA · 3/3 motoboy, em rota · EXEMPLO')}<div class="tel">
  <div class="mapa-cel mapa-cel--alto">${mapa('330 40 560 420', linha(V1) + paradas(V1) + moto(V1, 'Você', false, true))}</div>
  <div class="folha"><small class="sob">PRÓXIMA · PARADA 2 DE 3</small><h1>Av. Modelo, 900</h1><p class="nt">entregar até 19:55 · 1 sacola · depois: Rua Teste, 33</p>
   <button class="bt">Entreguei</button><a class="ir">Abrir no Waze ou Google Maps →</a></div></div></section>`;

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Entregas simples (proposta 09/12)</title>
<link rel="stylesheet" href="/tokens/organismo-tokens.css"><link rel="stylesheet" href="/tokens/organismo-fonts.css">
<style>
body{margin:0;background:#050b07;padding:32px;font-family:"Hanken Grotesk",system-ui;color:#f2ebd9;display:grid;grid-template-columns:auto auto;gap:40px;justify-content:start;align-items:start}
.q{background:#08130d;width:390px}.q--larga{grid-column:1/-1;width:1180px}.fx{font:600 11px/1.4 "IBM Plex Mono",monospace;letter-spacing:.06em;padding:9px 14px;background:#3a2a14;color:#e7c089}
.tel{position:relative;height:844px;overflow:hidden}.tel--larga{height:640px;display:grid;grid-template-columns:1fr 360px}
.mp{display:block;width:100%;height:100%}.mapa-wrap{position:relative}.mapa-cel{height:360px}.mapa-cel--alto{height:520px}
.lado{padding:24px 22px;border-left:1px solid #1f3e2e;display:flex;flex-direction:column;gap:12px}
.sob{font:600 11px "Hanken Grotesk";letter-spacing:.14em;color:#8fa588}h1{font:500 32px/1.1 Spectral,serif;margin:.2rem 0 .3rem;color:#f2ebd9}
.vg{display:flex;gap:12px;padding:12px 14px;border:1px solid #1f3e2e;border-radius:16px}.vg i{flex:none;width:12px;height:12px;border-radius:50%;margin-top:6px}
.vg b{display:block;font-size:17px}.vg span{display:block;font-size:14px;color:#bfcbb2;margin-top:2px}.vg small{display:block;font:500 12px "IBM Plex Mono",monospace;color:#8fa588;margin-top:4px}
.vg--sem{border-style:dashed;border-color:rgba(154,167,176,.6)}.vg--sem i{border:2px dashed #9aa7b0}.vg--sem small{color:#c8d0d6}
.kai-l{margin-top:auto;padding:12px 14px;border-radius:16px;background:#0d1a12;border:1px solid #2c5940;font-size:15px;line-height:1.4}.kai-l b{color:#8cc63f}
.or{display:block;margin-top:.4rem;font:600 11px/1.45 "IBM Plex Mono",monospace;letter-spacing:.04em;color:#a8bca0}
.nt{font-size:14px;line-height:1.45;color:#bfcbb2;margin:.2rem 0}
.folha{position:absolute;left:0;right:0;bottom:0;padding:20px 20px 28px;background:#0c1811;border-top:1px solid #1f3e2e;border-radius:26px 26px 0 0}
.pr{list-style:none;margin:.6rem 0;padding:0;display:grid;gap:8px}.pr li{display:flex;align-items:center;gap:12px;padding:10px 12px;border:1px solid #1f3e2e;border-radius:14px}
.pr .n{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:#f2ebd9;color:#08130d;font:700 15px "IBM Plex Mono"}
.pr div{flex:1}.pr b{display:block;font-size:16px}.pr small{font-size:13px;color:#a8bca0}.pr .ar{color:#8fa588;font-size:20px}
.bt{display:block;width:100%;margin-top:14px;padding:16px;border:0;border-radius:16px;background:#8cc63f;color:#0b1a11;font:700 18px "Hanken Grotesk"}
.ir{display:block;text-align:center;margin-top:12px;color:#8cc63f;font-weight:600}
</style></head><body>${operacao}${monta}${rota}<script>document.fonts.ready.then(()=>document.body.dataset.pronto='1')</script></body></html>`;

const tipos = { '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html); }
  const f = path.join(A, path.normalize(p).replace(/^([/\\])+/, ''));
  if (!f.startsWith(A) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const b = await chromium.launch(), pg = await (await b.newContext({ viewport: { width: 1260, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })).newPage();
const erros = []; pg.on('pageerror', e => erros.push(String(e))); pg.on('console', m => m.type() === 'error' && erros.push(m.text()));
await pg.goto('http://127.0.0.1:' + srv.address().port + '/', { waitUntil: 'networkidle' });
await pg.waitForFunction(() => document.body.dataset.pronto === '1', null, { timeout: 15000 }).catch(() => erros.push('fontes nao carregaram'));
fs.writeFileSync(path.join(saida, 'entregas-simples.html'), html);
await pg.screenshot({ path: path.join(saida, 'entregas-simples.png'), fullPage: true });
await b.close(); srv.close();
console.log(JSON.stringify({ saida, erros }));
