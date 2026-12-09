// Gera design/central-direcoes-0912.html: três direções da nova TATÁ Central (celular 390 e desktop 1366), com os
// tokens do Organismo e os ícones de surfaces/icones-tata.js. Conteúdo de EXEMPLO (marcado): é composição, não leitura.
// node design/gerar-direcoes-central.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.writeFileSync(path.join(raiz, 'design', 'package.json'), '{"type":"module"}');
const tmp = path.join(raiz, 'design', '.icones.mjs'); fs.copyFileSync(path.join(raiz, 'assets', 'surfaces', 'icones-tata.js'), tmp);
const { iconeTata: I } = await import(pathToFileURL(tmp).href); fs.unlinkSync(tmp); fs.unlinkSync(path.join(raiz, 'design', 'package.json'));
const APPS = [['delivery', 'Delivery OS'], ['entregas', 'Entregas'], ['salao', 'Salão'], ['tata-os', 'TATÁ OS'], ['academia', 'Academia'], ['caixa', 'Caixa']];
const GESTAO = [['previsoes', 'Previsões', 'Jantar: previsão emitida 17h40'], ['relatorios', 'Relatórios', 'Ontem: 182 pedidos no delivery'], ['reservas', 'Reservas', 'Hoje: 4 reservas · 12 pessoas'], ['avaliacao', 'Avaliação', 'Semana: 4,8 no iFood'], ['pulso', 'Pulso', 'Indicadores da liderança'], ['selecao', 'Seleção', '3 candidatos novos'], ['escalas', 'Escalas', '18 na escala de hoje'], ['avisos', 'Avisos', '1 aviso nos touchs'], ['estacoes', 'Estações e telas', '7 telas · todas no ar'], ['usuarios', 'Usuários e acessos', 'Acesso individual']];
const kai = (t, d) => `<div class="kai"><div class="orb"><span></span></div><div><small>Kai · inteligência TATÁ</small><h1>${t}</h1><p>${d}</p></div></div>`;
const exemplo = '<div class="ex">Composição com dados de EXEMPLO · não é leitura real</div>';
const casa = (cls) => `<section class="${cls}"><h2>Hoje na casa</h2>
 <div class="cel"><span class="ic">${I('equipe')}</span><div><b>Equipe de hoje</b><p>18 na escala · 11 no jantar</p><small>Escala planejada · presença não comprovada</small></div></div>
 <div class="cel"><span class="ic">${I('cardapio')}</span><div><b>Refeitório</b><p>Frango grelhado, arroz, feijão e salada</p><small>TATÁ House · atualizado seg 8h</small></div></div>
 <div class="cel"><span class="ic">${I('avisos')}</span><div><b>Avisos</b><p>Inventário do bar amanhã às 10h</p><small>Até qui · touchs do bar e da cozinha</small></div></div></section>`;
const lanc = APPS.map(([i, n]) => `<a class="app">${'<span class="disco">' + I(i, { tamanho: 28 }) + '</span>'}<span>${n}</span></a>`).join('');
const linhas = GESTAO.map(([i, n, s]) => `<a class="linha"><span class="ic">${I(i)}</span><span class="t"><b>${n}</b><small>${s}</small></span>${I('seta', { tamanho: 18, classe: 'chev' })}</a>`).join('');
const A = (w) => `<div class="tela A ${w}" data-nome="A · Recepção · ${w}">${exemplo}<header class="top"><span class="mono">TATÁ · ITAIM · QUA 9 DEZ · 19:42</span><span class="conta">César</span></header>
 ${kai('Jantar em ritmo normal.', 'Delivery lendo desde 18h, 6 pedidos em preparo, nenhum além do prazo. Salão com 14 mesas abertas.')}
 <div class="corpo"><div class="col"><section><h2>Seus aplicativos</h2><nav class="lanc">${lanc}</nav></section>${casa('casa')}</div>
 <div class="col"><section><h2>Gestão</h2><div class="lista">${linhas}</div></section></div></div></div>`;
const B = (w) => `<div class="tela B ${w}" data-nome="B · Território · ${w}">${exemplo}<header class="top"><span class="mono">TATÁ · ITAIM · QUA 9 DEZ · 19:42</span><span class="conta">César</span></header>
 <div class="terr"><section class="op"><h2>Operação agora</h2>${kai('Jantar em ritmo normal.', '6 pedidos em preparo, nenhum além do prazo.')}
  <div class="vivos"><a class="vivo"><span class="ic">${I('delivery')}</span><b>Delivery</b><em>6 em preparo · lendo</em></a><a class="vivo"><span class="ic">${I('entregas')}</span><b>Entregas</b><em>3 em rota</em></a><a class="vivo"><span class="ic">${I('salao')}</span><b>Salão</b><em>14 mesas</em></a></div></section>
  ${casa('casa')}</div><nav class="dock">${APPS.concat([['previsoes', 'Previsões'], ['relatorios', 'Relatórios'], ['gestao', 'Gestão']]).map(([i, n]) => `<a>${I(i)}<span>${n}</span></a>`).join('')}</nav></div>`;
const C = (w) => `<div class="tela C ${w}" data-nome="C · Comando · ${w}">${exemplo}<header class="top"><span class="mono">TATÁ · ITAIM</span><span class="conta">César</span></header>
 <div class="busca">${I('seta', { tamanho: 18 })}<span>Abrir aplicativo, relatório ou pessoa…</span><kbd>/</kbd></div>
 <p class="kailinha"><span class="orb mini"><span></span></span>Jantar em ritmo normal · 6 em preparo · nenhum atraso</p>
 <div class="secoes"><section><h2>Operação</h2><div class="lista">${APPS.map(([i, n]) => `<a class="linha"><span class="ic">${I(i)}</span><span class="t"><b>${n}</b></span>${I('seta', { tamanho: 18, classe: 'chev' })}</a>`).join('')}</div></section>
 <section><h2>Casa</h2><div class="lista">${[['escalas', 'Equipe de hoje', '18 na escala'], ['cardapio', 'Refeitório', 'Frango grelhado'], ['avisos', 'Avisos', '1 ativo']].map(([i, n, s]) => `<a class="linha"><span class="ic">${I(i)}</span><span class="t"><b>${n}</b><small>${s}</small></span>${I('seta', { tamanho: 18, classe: 'chev' })}</a>`).join('')}</div></section>
 <section><h2>Gestão</h2><div class="lista">${linhas}</div></section></div></div>`;
const css = `*{box-sizing:border-box;margin:0}body{background:#030805;padding:40px;display:flex;flex-wrap:wrap;gap:48px;font-family:"Hanken Grotesk",sans-serif;color:#f2ebd9}
a{color:inherit;text-decoration:none}.tela{position:relative;background:radial-gradient(120% 80% at 0% 0%,#13291d 0%,#08130d 55%);border-radius:28px;overflow:hidden;padding:20px 20px 28px}
.celular{width:390px;min-height:844px}.desktop{width:1366px;min-height:900px;padding:32px 56px 40px}
.ex{position:absolute;right:16px;top:8px;font:500 10px "IBM Plex Mono",monospace;letter-spacing:.08em;color:#e0a25a;opacity:.8;text-transform:uppercase}
.top{display:flex;justify-content:space-between;align-items:center;margin:14px 0 22px}.mono{font:500 12px "IBM Plex Mono",monospace;letter-spacing:.12em;color:#8fa588}.conta{font-size:14px;color:#bfcbb2;border:1px solid #274b39;border-radius:999px;padding:6px 14px}
.kai{display:flex;gap:16px;align-items:flex-start;margin-bottom:28px}.orb{flex:none;width:48px;height:48px;border-radius:50%;border:1.5px solid rgba(140,198,63,.62);display:grid;place-items:center;box-shadow:0 0 0 6px rgba(140,198,63,.08)}.orb span{width:14px;height:14px;border-radius:50%;background:#8cc63f}
.orb.mini{width:22px;height:22px;box-shadow:none;display:inline-grid;margin-right:10px;vertical-align:middle}.orb.mini span{width:7px;height:7px}
.kai small,h2{font:600 12px "Hanken Grotesk";letter-spacing:.14em;text-transform:uppercase;color:#8fa588}.kai h1{font:500 30px/1.12 Spectral,serif;margin:6px 0 8px;color:#f2ebd9}.desktop .kai h1{font-size:44px}.kai p{font-size:16px;line-height:1.45;color:#bfcbb2;max-width:620px}
h2{margin:0 0 14px}section{margin-bottom:28px}
.lanc{display:grid;grid-template-columns:repeat(3,1fr);gap:18px 10px}.desktop .lanc{grid-template-columns:repeat(6,1fr)}.app{display:flex;flex-direction:column;align-items:center;gap:8px;font-size:14px;color:#efe6d3}.disco{width:68px;height:68px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(160deg,#1b3527,#0e2016);border:1px solid #2c5940;color:#8cc63f;box-shadow:0 14px 30px -18px #000}
.casa .cel{display:flex;gap:14px;padding:14px 0;border-top:1px solid #1b3527}.casa .cel:last-child{border-bottom:1px solid #1b3527}.ic{flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;color:#8cc63f;background:rgba(140,198,63,.08)}.cel b{font-size:16px}.cel p{font:400 18px/1.3 Spectral,serif;margin:2px 0 3px;color:#f2ebd9}.cel small{font:500 11px "IBM Plex Mono";color:#7e9478;letter-spacing:.04em}
.lista{display:flex;flex-direction:column}.linha{display:flex;align-items:center;gap:14px;min-height:60px;padding:8px 2px;border-top:1px solid #1b3527}.linha .t{flex:1;display:flex;flex-direction:column}.linha b{font-size:16px;font-weight:600}.linha small{font-size:13px;color:#a8bca0;margin-top:2px}.chev{color:#68866c}
.desktop.A .corpo{display:grid;grid-template-columns:1.25fr 1fr;gap:72px}
.B .terr{display:grid;gap:24px}.desktop.B .terr{grid-template-columns:1.6fr 1fr;gap:56px}.B .op{background:rgba(12,24,17,.7);border:1px solid #1f3e2e;border-radius:22px;padding:22px}.vivos{display:grid;gap:10px}.desktop .vivos{grid-template-columns:repeat(3,1fr)}.vivo{display:flex;flex-direction:column;gap:6px;padding:16px;border-radius:16px;border:1px solid #274b39;background:#0c1811}.vivo em{font-style:normal;font-size:14px;color:#a8bca0}.vivo b{font-size:17px}
.dock{position:absolute;left:12px;right:12px;bottom:14px;display:flex;gap:4px;overflow:hidden;justify-content:center;padding:10px;border-radius:24px;background:rgba(15,36,26,.92);border:1px solid #274b39}.dock a{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;color:#bfcbb2;min-width:58px}.dock svg{color:#8cc63f}.desktop .dock{left:50%;right:auto;transform:translateX(-50%);bottom:24px}
.busca{display:flex;align-items:center;gap:12px;height:56px;padding:0 18px;border-radius:16px;background:#0f241a;border:1px solid #2c5940;color:#a8bca0;font-size:16px;margin-bottom:16px}.busca span{flex:1}.busca kbd{font:12px "IBM Plex Mono";border:1px solid #2c5940;border-radius:6px;padding:2px 7px}.kailinha{font:400 18px Spectral,serif;color:#efe6d3;margin-bottom:24px}
.desktop.C .secoes{display:grid;grid-template-columns:repeat(3,1fr);gap:40px}`;
const fontes = fs.readFileSync(path.join(raiz, 'assets', 'tokens', 'organismo-fonts.css'), 'utf8');
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>TATÁ Central · três direções · 09/12</title><style>${fontes}</style><style>${css}</style></head><body>${A('celular')}${B('celular')}${C('celular')}${A('desktop')}${B('desktop')}${C('desktop')}</body></html>`;
fs.writeFileSync(path.join(raiz, 'design', 'central-direcoes-0912.html'), html); console.log('ok', html.length);
