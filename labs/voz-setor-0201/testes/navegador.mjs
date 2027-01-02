// Sobe um site de mentira com as peças de verdade (telas e voz de 19/12 que estão no ar + a voz por setor) e toca a noite de 12/06
// inteira no Chromium, com o relógio acelerado. O que o navegador fala tem de ser igual, frase por frase, ao que a conta diz.
//   node montar.mjs && node testes/navegador.mjs --copiloto <labs/copiloto-itaim-nuvem> [--foto <arquivo.png>]
import { createServer } from 'node:http'; import { createRequire } from 'node:module'; import { readFileSync, existsSync } from 'node:fs'; import { join, resolve } from 'node:path';
import { rodar, noAr, arg } from './noites.mjs'; import { noite1206, hora } from './quadro.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), cop = resolve(arg('--copiloto')), aqui = f => new URL('../' + f, import.meta.url);
let ok = 0, n = 0; const t = (nome, certo, x) => { n++; if (certo) ok++; else { console.log('FALHA', nome, x === undefined ? '' : JSON.stringify(x).slice(0, 700)); process.exitCode = 1; } };
const N = await noite1206(), conta = rodar(N, await noAr(cop)), lista = v => v.map(f => hora(f.t) + ' ' + f.frase);

// site: a página guarda a memória do termômetro como a tela real faz, para provar o recarregar no meio da noite
const TELA = `globalThis.falarOriginal=x=>speechSynthesis.speak(new SpeechSynthesisUtterance(x));
{const T=TERMOMETRO,P=TERMOMETRO_PRACAS,l=T.novaSessao(),q=P.novaSessao();try{const m=JSON.parse(localStorage.getItem('tata-termometro-v1'));Object.assign(l,m.loja,{pedidos:new Map(m.loja.pedidos)});Object.assign(q,m.pracas)}catch{}
globalThis.ler=async u=>{const v=await (await fetch(u??'/api/leitura?t='+Date.now())).json();if(v.production_tv?.orders){const e=T.doDeliveryOS(v,v.production_tv.source_at);for(const x of e.em_preparo)x.id=x.id.slice(0,16);const r=T.observar(l,e);P.observar(q,{dia:e.dia,t:e.t,...P.doDeliveryOS(v)},r);const{p,pedidos,...a}=l,{L,...b}=q;localStorage.setItem('tata-termometro-v1',JSON.stringify({versao:p.versao,loja:{...a,pedidos:[...pedidos]},pracas:b}))}await new Promise(f=>queueMicrotask(f))}}`;
const HTML = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:17px system-ui;background:#08130d;color:#f2ebd9"><details open><summary>Conta</summary><button id="tata-voz-alternar">Desligar a voz da Tatá</button></details>
<script>window.falas=[];Object.defineProperty(window,'speechSynthesis',{value:{speak(u){falas.push([Date.now(),u.text]);u.dispatchEvent(new Event('start'))},getVoices(){return[]},cancel(){}},configurable:true});window.SpeechSynthesisUtterance=class extends EventTarget{constructor(x){super();this.text=x}};if(!localStorage.getItem('tata-voz-v1'))localStorage.setItem('tata-voz-v1','{"ligada":true}')</script>
<script src="/motor.js"></script><script src="/pracas.js"></script><script type="module" src="/operacao-real.js"></script>`;
const TIPOS = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }, estado = { muda: null };
const srv = createServer((q, r) => { const u = new URL(q.url, 'http://x'), manda = (x, tipo) => { r.writeHead(200, { 'content-type': tipo }); r.end(x); };
  if (u.pathname === '/') return manda(HTML, 'text/html');
  if (u.pathname === '/motor.js' || u.pathname === '/pracas.js') return manda(readFileSync(aqui('termometro' + u.pathname)), 'text/javascript');
  if (u.pathname === '/operacao-real.js') return manda(TELA + '\n;' + readFileSync(join(cop, 'voz-perfil-1912/bloco.min.js')) + '\n;' + readFileSync(aqui('bloco.min.js')), 'text/javascript');
  if (u.pathname === '/api/leitura') { const ms = +u.searchParams.get('t'), m = Math.floor((ms - N.ms(0) + 1500) / 20000) / 3;  /* nunca uma leitura do futuro */ let v = N.quadro(m); if (u.searchParams.has('muda')) v = MUDA[u.searchParams.get('muda')](v, ms); return manda(JSON.stringify(v), 'application/json'); }
  const f = join(cop, 'assets', u.pathname); if (f.startsWith(join(cop, 'assets')) && existsSync(f)) return manda(readFileSync(f), TIPOS[f.split('.').pop()] ?? 'text/plain'); r.writeHead(404); r.end(); });
const MUDA = { velha: v => ({ ...v, observed_at: v.observed_at - 120000 }), bloqueada: v => ({ ...v, production_tv: { ...v.production_tv, status: 'BLOCKED', reason: 'CONFERENCE_INACTIVE', orders: null, slots: null, revision: null, waiting: null } }),
  cancelada: v => { const o = v.production_tv.orders[0]; return { ...v, production_tv: { ...v.production_tv, orders: v.production_tv.orders.slice(1), waiting: v.production_tv.orders.length - 1 }, delivery: { ...v.delivery, orders: v.delivery.orders.map(x => x.codigo_curto === o.code ? { ...x, gestor: { estado: 'TERMINAL_RECORDED', evento: 'CANCELLED', em: v.observed_at - 1000, classe: 'correspondencia_comprovada' } } : x) } }; } };
await new Promise(f => srv.listen(0, '127.0.0.1', f)); const base = 'http://127.0.0.1:' + srv.address().port + '/', br = await chromium.launch();
const PRONTA = () => document.getElementById('tata-voz-perfil') && document.getElementById('tata-voz-diario');
async function abrir(hm, guardado = {}) { const ctx = await br.newContext({ viewport: { width: 820, height: 900 } }), pg = await ctx.newPage(), erros = []; pg.on('pageerror', e => erros.push(String(e))); pg.on('console', m => { if (m.type() === 'warning' && /voz-setor/.test(m.text())) erros.push(m.text()); });
  await pg.clock.install({ time: N.ms(hm) - 5000 }); await ctx.addInitScript(x => { for (const k in x) if (localStorage.getItem(k) === null) localStorage.setItem(k, x[k]); }, guardado); await pg.goto(base); await pg.waitForFunction(PRONTA); return { pg, ctx, erros }; }
// o que cada aparelho já tem guardado hoje, da voz de 19/12
const TOUCH = { 'tata.itaim.estacao-touch': 'touch-delivery' }, TUDO = { 'tata-voz-perfil-v1': 'tudo' };
// um ciclo de 20 s: a leitura chega 1 s antes do passo, igual à conta (decisões em +0, +5, +10 e +15 s)
const ciclo = (pg, muda) => pg.clock.runFor(4000).then(() => pg.evaluate(m => ler(m ? '/api/leitura?muda=' + m + '&t=' + Date.now() : undefined), muda)).then(() => pg.clock.runFor(1000)).then(() => pg.clock.runFor(15000));
const ciclos = async (pg, n, muda) => { for (let i = 0; i < n; i++) await ciclo(pg, muda); };
const fala = v => v.map(([ms, x]) => hora((ms - N.ms(0)) / 60000) + ' ' + x), falas = async pg => fala(await pg.evaluate(() => falas)), antiga = (pg, x) => pg.evaluate(y => falarOriginal(y), x);
const diario = (pg, quem) => pg.evaluate(q => (JSON.parse(localStorage.getItem('tata-voz-diario-v1')) ?? []).filter(x => x.quem === q).map(x => x.h.replace(':', 'h') + ' ' + x.frase), quem);
// a noite inteira, recarregando a página três vezes, em horas de cozinha cheia
async function noiteToda(guardado) { const { pg, ctx, erros } = await abrir(1080, guardado), F = []; for (let i = 0; i < 900; i++) { if ([150, 300, 585].includes(i)) { F.push(...await pg.evaluate(() => falas)); await pg.reload(); await pg.waitForFunction(PRONTA); } await ciclo(pg); } F.push(...await pg.evaluate(() => falas)); return { pg, ctx, erros, F: fala(F), cru: F }; }
// mesmas frases e mesmas comandas, na mesma ordem. Recarregar a página muda a fase do relógio do teste: folga de uma leitura (20 s)
// e um passo (5 s), e de 1 minuto no "motoboy na loja há N minutos", que pode virar nesse meio-tempo.
const solta = x => x.replace(/há \d+ min/, 'há N min'), ha = x => +(/há (\d+) min/.exec(x)?.[1] ?? 0);
const igual = (cru, C) => cru.length === C.length && cru.every(([ms, x], i) => solta(x) === solta(C[i].frase) && Math.abs(ha(x) - ha(C[i].frase)) <= 1 && Math.abs(ms - N.ms(C[i].t)) <= 25000);

await Promise.all([
  // 1. cada aparelho ouve o setor que já tinha, sem configurar nada, e nenhuma frase antiga sai, nem ao recarregar
  ...[['aparelho sem escolha ouve o caixa', {}, 'caixa'], ['estação touch ouve o delivery', TOUCH, 'delivery'], ['Tudo (gerência) ouve os dois', TUDO, 'tudo']].map(async ([nome, guardado, quem]) => { const { pg, ctx, erros, F, cru } = await noiteToda(guardado), C = conta.nova[quem];
    t(nome + ': a noite inteira igual à conta, e mais nada', C.length > 0 && igual(cru, C), { desvio: cru.map(([ms], i) => C[i] && Math.round((ms - N.ms(C[i].t)) / 1000)), falta: lista(C).filter(x => !F.includes(x)), sobra: F.filter(x => !lista(C).includes(x)) }); t(nome + ': sem erro', erros.length === 0, erros);
    const D = [...await diario(pg, 'caixa'), ...await diario(pg, 'delivery')].sort(), S = await diario(pg, 'desfecho'); t(nome + ': o diário guarda cada frase', D.map(x => x.slice(6)).sort().join('\n') === F.map(x => x.slice(6)).sort().join('\n') && (await diario(pg, 'antiga')).length === 0, D);
    const travados = C.filter(f => f.tipo === 'travado').length; t(nome + ': cada pedido avisado ganha o desfecho', S.length === travados && S.every(x => /saiu da cozinha \d+ min depois/.test(x)), S);
    await pg.click('#tata-voz-diario'); const d = await pg.textContent('dialog'); t(nome + ': o diário abre no menu', d.includes('O que a voz disse hoje') && d.includes(C.length + ' frases até agora') && d.includes({ caixa: 'ouve: Caixa.', delivery: 'ouve: Delivery.', tudo: 'ouve: Caixa e Delivery.' }[quem]) && await pg.locator('dialog li').count() === D.length + S.length, d.slice(0, 200));
    if (quem === 'tudo') { t('Tudo: nunca duas frases em menos de 20 s', C.every((f, i) => !i || f.t - C[i - 1].t > 0.33)); if (arg('--foto')) await pg.screenshot({ path: arg('--foto') }); } await ctx.close(); }),
  // 2. leitura que some: o caixa é avisado uma vez, depois de 3 min, e volta ao normal quando ela volta
  ...['velha', 'bloqueada'].map(async muda => { const { pg, ctx } = await abrir(1090); await ciclos(pg, 6); await ciclos(pg, 30, muda); const F = await falas(pg);
    t('leitura ' + muda + ': avisa o caixa uma vez, depois de 3 min', F.length === 1 && /Parei de ver os pedidos\. Olhar o iFood\./.test(F[0]) && /^18h1[56]/.test(F[0]), F); await ciclos(pg, 9); await ciclos(pg, 12, muda); t('leitura ' + muda + ': nova queda, novo aviso', (await falas(pg)).filter(x => /Parei/.test(x)).length === 2); await ctx.close(); }),
  (async () => { const { pg, ctx } = await abrir(1090, TOUCH); await ciclos(pg, 6); await ciclos(pg, 20, 'velha'); t('leitura parada não é assunto do delivery', (await falas(pg)).length === 0, await falas(pg)); await ctx.close(); })(),
  // 3. a voz antiga cala enquanto a nova está viva, e volta sozinha se ela quebrar
  (async () => { const { pg, ctx } = await abrir(1100, TUDO); await antiga(pg, 'frase antiga'); await ciclos(pg, 2); await antiga(pg, 'frase antiga'); t('a voz antiga cala, desde a hora em que a página abre', (await falas(pg)).length === 0, await falas(pg));
    await antiga(pg, 'Voz da Tatá ligada.'); t('a resposta do botão de ligar continua saindo, fora do diário', (await falas(pg)).length === 1 && (await diario(pg, 'antiga')).length === 0, await falas(pg));
    await pg.evaluate(() => { Object.hasOwn = () => { throw new Error('quebrou') }; }); await ciclos(pg, 2); await antiga(pg, 'frase antiga'); t('camada nova quebrada: a voz antiga volta em 30 s', (await falas(pg)).some(x => /frase antiga/.test(x)), await falas(pg)); await ctx.close(); })(),
  (async () => { const ctx = await br.newContext(), pg = await ctx.newPage(); await pg.clock.install({ time: N.ms(1100) }); await pg.route('**/surfaces/expedicao-agora.js', r => r.abort()); await pg.addInitScript(() => localStorage.setItem('tata-voz-perfil-v1', 'tudo')); await pg.goto(base); await pg.waitForFunction(PRONTA); await ciclos(pg, 2); await antiga(pg, 'frase antiga'); t('sem o modelo da tela: a voz antiga continua', (await falas(pg)).length === 1, await falas(pg)); await ctx.close(); })(),
  // 4. página escondida: silêncio das duas; estação touch continua valendo mesmo escondida, como já era
  (async () => { const { pg, ctx } = await abrir(1098, TUDO); await pg.evaluate(() => Object.defineProperty(document, 'hidden', { value: true })); await ciclos(pg, 24); await antiga(pg, 'frase antiga'); t('página escondida: silêncio', (await falas(pg)).length === 0, await falas(pg));
    await pg.evaluate(() => document.body.classList.add('estacao-touch')); await ciclos(pg, 12); t('estação touch escondida: fala', (await falas(pg)).some(x => /Hora de pausar a loja/.test(x)), await falas(pg)); await ctx.close(); })(),
  // 5. voz desligada ou silenciada no botão de sempre: não fala e não gasta o aviso; ligou de novo, ele sai
  ...[['desligada', '{"ligada":false}'], ['silenciada', JSON.stringify({ ligada: true, silencioAte: N.ms(1106) })]].map(async ([nome, valor]) => { const { pg, ctx } = await abrir(1098, { 'tata-voz-v1': valor }); await ciclos(pg, 24); const a = await falas(pg); if (nome === 'desligada') await pg.evaluate(() => localStorage.setItem('tata-voz-v1', '{"ligada":true}')); await ciclos(pg, 3); const b = await falas(pg);
    t('voz ' + nome + ': silêncio', a.length === 0, a); t('voz ' + nome + ', depois ligada: o aviso que ainda vale sai', b.length === 1 && /Hora de pausar a loja/.test(b[0]), b); await ctx.close(); }),
  // 6. o botão "Voz fala para" continua mandando, e a ajuda dele diz o que a voz nova fala
  (async () => { const { pg, ctx } = await abrir(1110), r = []; for (let i = 0; i < 4; i++) { r.push(await pg.textContent('#tata-voz-perfil') + ' / ' + await pg.getAttribute('#tata-voz-perfil', 'title')); if (i < 3) await pg.click('#tata-voz-perfil'); }
    t('botão: dá a volta nos três e explica cada um', /^Voz fala para: Caixa \/ Pausar e reabrir/.test(r[0]) && /^Voz fala para: Tudo \(gerência\) \/ As duas listas/.test(r[1]) && /^Voz fala para: Touch do delivery \/ Pedido travado/.test(r[2]) && r[3] === r[0], r);
    await pg.click('#tata-voz-perfil'); await pg.click('#tata-voz-perfil'); const antes = (await falas(pg)).length; await ciclos(pg, 3); await ciclo(pg, 'cancelada'); const F = (await falas(pg)).slice(antes); t('trocou para o delivery: ouve o cancelado, e não ouve a pausa', F.length === 1 && /^18h31 Comanda \d+ cancelada\. Pode parar\.$/.test(F[0]), F);
    await pg.evaluate(() => { document.querySelector('details').innerHTML = '<summary>Conta</summary><button id="tata-voz-alternar">x</button>'; }); await pg.waitForFunction(PRONTA); t('o menu refeito pela tela ganha os botões de novo, um de cada', await pg.locator('#tata-voz-diario').count() === 1 && /Pedido travado/.test(await pg.getAttribute('#tata-voz-perfil', 'title'))); await ctx.close(); })(),
]);
await br.close(); srv.close(); console.log(ok + '/' + n + ' no navegador');
