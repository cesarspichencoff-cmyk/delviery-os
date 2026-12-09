// Gera design/figma-af.html (autocontido) para levar ao Figma "TATÁ Central — direções 09/12":
//  1–2. a Central IMPLEMENTADA (revisão af), renderizada pela prévia local (qa/preview-central.mjs na 5310) no celular e
//       no desktop, depois do JS — com o cardápio real do House e avisos de EXEMPLO da prévia;
//  3.   PROPOSTA de navegação inferior do Delivery OS ("bolinhas"), marcada como proposta: o conceito aprovado não foi
//       encontrado no patrimônio; nada disso está implementado.
// node design/gerar-figma-af.mjs [http://127.0.0.1:5310]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright';
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), base = process.argv[2] || 'http://127.0.0.1:5310';
const css = ['shared/tokens.css', 'tokens/product-tokens.css', 'tokens/organismo-tokens.css', 'tokens/organismo-fonts.css', 'components/components.css', 'operacao-real.css', 'central.css'].map(f => fs.readFileSync(path.join(raiz, 'assets', f), 'utf8')).join('\n');
const b = await chromium.launch(), quadros = [];
for (const [nome, w, h] of [['celular', 390, 844], ['desktop', 1366, 900]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' })).newPage();
  await p.goto(base + '/central?perfil=dono', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  const corpo = await p.evaluate(() => { document.querySelectorAll('script,link').forEach(e => e.remove()); return document.body.innerHTML; });
  quadros.push(`<section class="quadro" data-nome="Central af — implementada · ${nome}" style="width:${w}px"><div class="faixa">TATÁ Central · revisão af (implementada) · ${nome} ${w}px · cardápio real do House; avisos de EXEMPLO da prévia</div><div class="ds central" style="background:var(--org-fundo,#08130d)">${corpo}</div></section>`);
}
await b.close();
const bola = (ic, t, ativo) => `<a class="bola${ativo ? ' bola--ativa' : ''}"><span class="bola__d">${ic}</span><span>${t}</span></a>`;
const I = (d) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const proposta = `<section class="quadro" data-nome="Delivery OS — PROPOSTA de navegação inferior" style="width:390px"><div class="faixa faixa--ambar">PROPOSTA · não implementada · o conceito aprovado das "bolinhas" não foi encontrado — aguarda o César</div>
<div class="tel"><header><small>TATÁ SUSHI · ITAIM</small><h1>Agora</h1><p>A tela de cada bolinha é a que já existe hoje (hub management-r19); só muda o caminho até ela.</p></header>
<ol class="mapa"><li><b>Agora</b> — Estação TATÁ: agora, sinais do turno</li><li><b>Produção</b> — praças, preparo, composição (montagem)</li><li><b>Prazos</b> — atrasos, Delivery por prazo</li><li><b>Saída</b> — sacolas, motoboys, rua, Entregas</li><li><b>Mais</b> — impressões (as 7 opções aprovadas, sem mudança), SAC/atendimento, acompanhamento</li></ol>
<p class="nota">Uma mão: 5 alvos de 64 px no polegar. Comandas, impressão, atualização e notificações da Kai ficam onde estão. Salão segue separado; Gestão, Relatórios e Previsões ficam na Central.</p>
<nav class="bolas">${bola(I('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'), 'Agora', true)}${bola(I('<path d="M4 18h16M6 18V9l6-4 6 4v9"/>'), 'Produção')}${bola(I('<path d="M12 3v3M5 12H3m18 0h-2M12 21v-2"/><circle cx="12" cy="12" r="5"/>'), 'Prazos')}${bola(I('<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>'), 'Saída')}${bola(I('<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>'), 'Mais')}</nav></div></section>`;
fs.writeFileSync(path.join(raiz, 'design', 'figma-af.html'), `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${css}
body{margin:0;background:#050b07;display:flex;gap:80px;align-items:flex-start;padding:40px;font-family:"Hanken Grotesk",system-ui}
.quadro{flex:none;background:#08130d;color:#f2ebd9}.faixa{font:600 12px/1.4 "IBM Plex Mono",monospace;letter-spacing:.06em;padding:10px 16px;background:#13291d;color:#bfcbb2}.faixa--ambar{background:#3a2a14;color:#e7c089}
.tel{position:relative;height:844px;padding:20px 18px 0;box-sizing:border-box}.tel header small{font:600 11px "Hanken Grotesk";letter-spacing:.14em;color:#8fa588}.tel h1{font:500 34px Spectral,serif;margin:.2rem 0 .6rem}.tel header p,.nota{font-size:15px;line-height:1.45;color:#bfcbb2}
.mapa{margin:1rem 0;padding-left:1.2rem;font-size:15px;line-height:1.7;color:#efe6d3}.mapa b{color:#8cc63f}
.bolas{position:absolute;left:0;right:0;bottom:0;display:grid;grid-template-columns:repeat(5,1fr);padding:10px 8px 26px;background:#0c1811;border-top:1px solid #1f3e2e}
.bola{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px;color:#a8bca0;text-decoration:none}.bola__d{width:52px;height:52px;border-radius:50%;display:grid;place-items:center;border:1px solid #2c5940;color:#8cc63f}.bola--ativa .bola__d{background:#8cc63f;color:#0b1a11;border-color:#8cc63f}.bola--ativa{color:#f2ebd9}
</style></head><body>${quadros.join('')}${proposta}</body></html>`);
console.log('design/figma-af.html', fs.statSync(path.join(raiz, 'design', 'figma-af.html')).size);
