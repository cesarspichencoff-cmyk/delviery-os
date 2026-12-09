// Proposta 09/12-ag da navegação inferior do Delivery OS ("bolinhas"), em três estados, para o César ver.
// Pedido dele (09/12, ~19h): "tem que ser algo que converse com o app e a inteligência profissional além da identidade".
// Leitura desta proposta:
//  - cada bolinha mostra, embaixo, UMA leitura viva do app (não um contador vermelho): Produção, Prazos, Saída;
//  - a bolinha do meio é a própria Kai (o mesmo componente tata-kai da estação, sem arte nova). O anel dela e o anel da
//    bolinha que ela aponta usam o mesmo tom (calmo / atenção / sem leitura): é assim que a inteligência conversa com a
//    navegação. Uma atenção soberana por vez;
//  - "sem leitura" aparece como sem leitura (anel tracejado), nunca como "tudo bem";
//  - tocar na Kai abre a frase dela com a origem (FATO / INFERÊNCIA) e o caminho, respeitando o perfil.
// Os números são de EXEMPLO e a faixa diz isso. Nada aqui está implementado.
// node design/gerar-bolinhas-ag.mjs [pasta-de-saida]   (serve os assets numa porta efêmera e fotografa 390×844)
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright';
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), A = path.join(raiz, 'assets');
const saida = path.resolve(process.argv[2] || path.join(raiz, 'qa', 'capturas', 'bolinhas-ag')); fs.mkdirSync(saida, { recursive: true });
const I = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  producao: I('<path d="M4 18h16M6 18V9l6-4 6 4v9"/><path d="M10 18v-4h4v4"/>'),
  prazos: I('<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 1.5M10 3h4"/>'),
  saida: I('<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>'),
  mais: I('<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>')
};
// tom: calmo | atencao | sem_leitura ; ativa: tela atual
const bola = (id, nome, leitura, tom = 'calmo', ativa = false) =>
  `<a class="bl" data-tom="${tom}"${ativa ? ' aria-current="page"' : ''}><span class="bl__d">${IC[id]}</span><span class="bl__n">${nome}</span><small class="bl__l">${leitura}</small></a>`;
const kai = (tom, rotulo) => `<a class="bl bl--kai" data-tom="${tom}"><span class="bl__k" data-kai-slot="${tom}"></span><span class="bl__n">Kai</span><small class="bl__l">${rotulo}</small></a>`;
const barra = (b) => `<nav class="bls" aria-label="Delivery OS">${b}</nav>`;
const topo = (h1, sub) => `<header class="tp"><small>TATÁ SUSHI · ITAIM · DELIVERY</small><h1>${h1}</h1><p>${sub}</p></header>`;
const tela = (nome, faixa, corpo, nav) => `<section class="q" data-nome="${nome}"><div class="fx">${faixa}</div><div class="tel">${corpo}${nav}</div></section>`;

const calmo = tela('1 · Calmo', 'PROPOSTA ag · 1/3 calmo · números de EXEMPLO',
  topo('Agora', 'A tela de cada bolinha é a que já existe; só muda o caminho até ela.') +
  `<ul class="ls"><li><b>Produção</b><span>praças, preparo, montagem</span></li><li><b>Prazos</b><span>atraso e prazo do Delivery</span></li><li><b>Kai</b><span>a inteligência da casa: uma atenção por vez</span></li><li><b>Saída</b><span>sacolas, motoboys, Entregas</span></li><li><b>Mais</b><span>impressões (as 7 opções), SAC, acompanhamento</span></li></ul>
  <p class="nt">Embaixo de cada bolinha, uma leitura viva do app. Nada de contador vermelho: calmo é saúde.</p>`,
  barra(bola('producao', 'Produção', '6 em preparo', 'calmo', true) + bola('prazos', 'Prazos', 'no prazo') + kai('calmo', 'tudo lido') + bola('saida', 'Saída', '2 prontas') + bola('mais', 'Mais', '')));

const atencao = tela('2 · A Kai aponta', 'PROPOSTA ag · 2/3 a Kai aponta · números de EXEMPLO',
  topo('Produção', 'Você está em Produção. A Kai achou uma coisa em Prazos e só ela ganha cor.') +
  `<div class="fala" data-tom="atencao"><b>Prazos</b> · 2 pedidos passam do prometido em 6 min.<span class="or">FATO · horário prometido do pedido</span><a class="ir">Abrir Prazos →</a></div>
  <p class="nt">O anel âmbar da Kai e o anel âmbar de Prazos são o mesmo sinal: a inteligência mostra <i>onde</i>, a navegação leva até lá. Uma atenção por vez; o resto fica quieto.</p>`,
  barra(bola('producao', 'Produção', '6 em preparo', 'calmo', true) + bola('prazos', 'Prazos', '2 em risco', 'atencao') + kai('atencao', 'apontando') + bola('saida', 'Saída', 'sem leitura', 'sem_leitura') + bola('mais', 'Mais', '')));

const aberta = tela('3 · Kai aberta', 'PROPOSTA ag · 3/3 tocar na Kai · números de EXEMPLO',
  topo('Kai', 'Tocar na Kai abre o que ela está vendo, com a origem de cada frase.') +
  `<div class="folha"><div class="folha__k" data-kai-slot="retrato"></div>
  <ol class="it">
   <li data-tom="atencao"><b>2 pedidos passam do prometido em 6 min</b><span class="or">FATO · horário prometido</span><a class="ir">Prazos →</a></li>
   <li data-tom="calmo"><b>Pico das 20h deve vir menor que sexta</b><span class="or">INFERÊNCIA · previsão diária, não é fato</span></li>
   <li data-tom="sem_leitura"><b>Saída sem leitura do Gestor há 4 min</b><span class="or">SEM LEITURA · não quer dizer que está tudo bem</span><a class="ir">Saída →</a></li>
  </ol><p class="nt">A Kai só mostra e só leva aonde o seu perfil abre. Ela não muda pedido, não fecha viagem, não mexe em dinheiro.</p></div>`,
  barra(bola('producao', 'Produção', '6 em preparo') + bola('prazos', 'Prazos', '2 em risco', 'atencao') + kai('atencao', 'aberta') + bola('saida', 'Saída', 'sem leitura', 'sem_leitura') + bola('mais', 'Mais', '')));

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Delivery OS — bolinhas (proposta ag)</title>
<link rel="stylesheet" href="/tokens/organismo-tokens.css"><link rel="stylesheet" href="/tokens/organismo-fonts.css"><link rel="stylesheet" href="/operacao-real.css">
<style>
body{margin:0;background:#050b07;display:flex;gap:48px;align-items:flex-start;padding:32px;font-family:"Hanken Grotesk",system-ui;color:#f2ebd9}
.q{flex:none;width:390px;background:#08130d}.fx{font:600 11px/1.4 "IBM Plex Mono",monospace;letter-spacing:.06em;padding:9px 14px;background:#3a2a14;color:#e7c089}
.tel{position:relative;height:844px;padding:22px 20px 0;box-sizing:border-box;overflow:hidden}
.tp small{font:600 11px "Hanken Grotesk";letter-spacing:.14em;color:#8fa588}.tp h1{font:500 36px/1.1 Spectral,serif;margin:.35rem 0 .5rem;color:#f2ebd9}.tp p,.nt{font-size:15px;line-height:1.45;color:#bfcbb2;margin:.4rem 0}
.ls{list-style:none;margin:1.1rem 0;padding:0;display:grid;gap:.55rem}.ls li{display:flex;flex-direction:column;padding:.6rem .8rem;border:1px solid #1f3e2e;border-radius:14px}.ls b{color:#8cc63f;font-weight:600}.ls span{font-size:14px;color:#bfcbb2}
.fala{margin:1.2rem 0 .8rem;padding:1rem 1.1rem;border-radius:18px;background:#1b170e;border:1px solid #e0a25a;font-size:17px;line-height:1.4}.fala b{color:#f0c27e}
.or{display:block;margin-top:.45rem;font:600 11px "IBM Plex Mono",monospace;letter-spacing:.06em;color:#a8bca0}.ir{display:inline-block;margin-top:.55rem;color:#8cc63f;font-weight:600;text-decoration:none}
.folha{margin-top:.8rem;padding:1rem;border-radius:22px;background:#0d1a12;border:1px solid #1f3e2e}.folha__k{display:flex;justify-content:center;margin:-.2rem 0 .6rem}
.it{list-style:none;margin:0;padding:0;display:grid;gap:.6rem}.it li{padding:.75rem .85rem;border-radius:14px;border:1px solid #1f3e2e;font-size:15px;line-height:1.35}
.it li[data-tom=atencao]{border-color:#e0a25a;background:#1b170e}.it li[data-tom=sem_leitura]{border-style:dashed;border-color:rgba(154,167,176,.55)}
.bls{position:absolute;left:0;right:0;bottom:0;display:grid;grid-template-columns:repeat(5,1fr);align-items:end;padding:10px 6px 24px;background:#0c1811;border-top:1px solid #1f3e2e}
.bl{display:flex;flex-direction:column;align-items:center;gap:3px;text-decoration:none;color:#a8bca0;min-height:64px}
.bl__d{width:50px;height:50px;border-radius:50%;display:grid;place-items:center;color:#8cc63f;box-shadow:0 0 0 1px #2c5940}
.bl[aria-current] .bl__d{background:#8cc63f;color:#0b1a11;box-shadow:none}.bl[aria-current] .bl__n{color:#f2ebd9}
.bl[data-tom=atencao] .bl__d{box-shadow:0 0 0 2px #e0a25a;color:#f0c27e}.bl[data-tom=atencao] .bl__l{color:#f0c27e}
.bl[data-tom=sem_leitura] .bl__d{box-shadow:none;outline:1.5px dashed rgba(154,167,176,.6);outline-offset:-1px;color:#9aa7b0}
.bl__n{font-size:12px;font-weight:600}.bl__l{font:500 10.5px "IBM Plex Mono",monospace;color:#8fa588;min-height:13px;white-space:nowrap}
.bl--kai{transform:translateY(-14px)}.bl__k .tata-kai{width:62px;height:62px}
</style></head><body>${calmo}${atencao}${aberta}
<script type="module">
import { kaiHTML, controlarKai } from '/surfaces/tata-kai.js';
const tons = { calmo: ['idle', null], atencao: ['point', 'atencao'], sem_leitura: ['ausente', 'sem_leitura'] };
const prontas = [];
for (const s of document.querySelectorAll('[data-kai-slot]')) {
  const t = s.dataset.kaiSlot, retrato = t === 'retrato', [estado, tom] = retrato ? ['point', 'atencao'] : tons[t];
  s.innerHTML = kaiHTML(retrato ? 'retrato' : 'mini', estado); const el = s.firstElementChild; if (tom) el.dataset.tom = tom;
  prontas.push(controlarKai(el).pronta());
}
Promise.all(prontas).then(() => document.body.dataset.pronto = '1');
</script></body></html>`;

const tipos = { '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html); }
  const f = path.join(A, path.normalize(p).replace(/^([/\\])+/, ''));
  if (!f.startsWith(A) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const b = await chromium.launch(), pg = await (await b.newContext({ viewport: { width: 1360, height: 960 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })).newPage();
const erros = []; pg.on('pageerror', e => erros.push(String(e))); pg.on('console', m => m.type() === 'error' && erros.push(m.text()));
await pg.goto('http://127.0.0.1:' + srv.address().port + '/', { waitUntil: 'networkidle' });
await pg.waitForFunction(() => document.body.dataset.pronto === '1', null, { timeout: 15000 }).catch(() => erros.push('kai nao ficou pronta'));
await pg.waitForTimeout(400);
fs.writeFileSync(path.join(saida, 'bolinhas-ag.html'), html);
await pg.screenshot({ path: path.join(saida, 'bolinhas-ag-3-estados.png'), fullPage: true });
const qs = await pg.$$('section.q'); for (let i = 0; i < qs.length; i++) await qs[i].screenshot({ path: path.join(saida, `bolinhas-ag-${i + 1}.png`) });
await b.close(); srv.close();
console.log(JSON.stringify({ saida, quadros: qs.length, erros }));
