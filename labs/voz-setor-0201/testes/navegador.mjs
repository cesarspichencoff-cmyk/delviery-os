// Sobe um site de mentira com as peças de verdade (telas e voz de 19/12 que estão no ar + o bloco novo) e toca a noite de 12/06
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
  if (u.pathname === '/api/leitura') { const ms = +u.searchParams.get('t'), m = Math.round((ms - N.ms(0)) / 20000) / 3; let v = N.quadro(m); if (u.searchParams.has('muda')) v = MUDA[u.searchParams.get('muda')](v, ms); return manda(JSON.stringify(v), 'application/json'); }
  const f = join(cop, 'assets', u.pathname); if (f.startsWith(join(cop, 'assets')) && existsSync(f)) return manda(readFileSync(f), TIPOS[f.split('.').pop()] ?? 'text/plain'); r.writeHead(404); r.end(); });
const MUDA = { velha: v => ({ ...v, observed_at: v.observed_at - 120000 }), bloqueada: v => ({ ...v, production_tv: { ...v.production_tv, status: 'BLOCKED', reason: 'CONFERENCE_INACTIVE', orders: null, slots: null, revision: null, waiting: null } }),
  cancelada: v => { const o = v.production_tv.orders[0]; return { ...v, production_tv: { ...v.production_tv, orders: v.production_tv.orders.slice(1), waiting: v.production_tv.orders.length - 1 }, delivery: { ...v.delivery, orders: v.delivery.orders.map(x => x.codigo_curto === o.code ? { ...x, gestor: { estado: 'TERMINAL_RECORDED', evento: 'CANCELLED', em: v.observed_at - 1000, classe: 'correspondencia_comprovada' } } : x) } }; } };
await new Promise(f => srv.listen(0, '127.0.0.1', f)); const base = 'http://127.0.0.1:' + srv.address().port + '/', br = await chromium.launch();
async function abrir(hm, modo, mais = {}) { const ctx = await br.newContext({ viewport: { width: 820, height: 900 } }), pg = await ctx.newPage(), erros = []; pg.on('pageerror', e => erros.push(String(e))); pg.on('console', m => { if (m.type() === 'warning' && /voz-setor/.test(m.text())) erros.push(m.text()); });
  await pg.clock.install({ time: N.ms(hm) - 5000 }); await ctx.addInitScript(x => { for (const k in x) if (localStorage.getItem(k) === null) localStorage.setItem(k, JSON.stringify(x[k])); }, { ...(modo && { 'tata-voz-setor-v1': modo }), ...mais }); await pg.goto(base); await pg.waitForFunction(() => document.getElementById('tata-voz-setor')); return { pg, ctx, erros }; }
// um ciclo de 20 s: a leitura chega 1 s antes do passo, igual à conta (decisões em +0, +5, +10 e +15 s)
const ciclo = (pg, muda) => pg.clock.runFor(4000).then(() => pg.evaluate(m => ler(m ? '/api/leitura?muda=' + m + '&t=' + Date.now() : undefined), muda)).then(() => pg.clock.runFor(1000)).then(() => pg.clock.runFor(15000));
const falas = async (pg, de = 0) => (await pg.evaluate(() => falas)).slice(de).map(([ms, x]) => hora((ms - N.ms(0)) / 60000) + ' ' + x), diario = (pg, quem) => pg.evaluate(q => (JSON.parse(localStorage.getItem('tata-voz-diario-v1')) ?? []).filter(x => x.quem === q).map(x => x.h.replace(':', 'h') + ' ' + x.frase), quem);
const guardar = async pg => { const antes = await pg.evaluate(() => falas); await pg.reload(); await pg.waitForFunction(() => document.getElementById('tata-voz-setor')); return antes; };

await Promise.all([
  // 1. ensaio: a noite inteira, com a página recarregada às 19h40. A nova não fala nada; a de hoje fala o de sempre.
  (async () => { const { pg, ctx, erros } = await abrir(1080); let velhas = []; for (let i = 0; i < 900; i++) { if (i === 300) { velhas = await guardar(pg); } await ciclo(pg); }
    const ditas = [...velhas, ...await pg.evaluate(() => falas)].map(([ms, x]) => hora((ms - N.ms(0)) / 60000) + ' ' + x), C = await diario(pg, 'ensaio caixa'), E = await diario(pg, 'ensaio delivery');
    t('ensaio: a voz de hoje segue falando igual', ditas.length === conta.hoje.caixa.length && ditas.join('\n') === lista(conta.hoje.caixa).join('\n'), { navegador: ditas.length, conta: conta.hoje.caixa.length, primeira: ditas.find((x, i) => x !== lista(conta.hoje.caixa)[i]) });
    t('ensaio: o diário do caixa bate com a conta', C.join('\n') === lista(conta.nova.caixa).join('\n'), { C, conta: lista(conta.nova.caixa) });
    t('ensaio: o diário do delivery bate com a conta', E.join('\n') === lista(conta.nova.delivery).join('\n'), { E, conta: lista(conta.nova.delivery) });
    const S = await diario(pg, 'desfecho'); t('ensaio: cada pedido avisado ganha o desfecho', S.length === conta.nova.delivery.length && S.every(x => /saiu da cozinha \d+ min depois/.test(x)), S);
    t('ensaio: conta as frases que a voz de hoje falou', (await diario(pg, 'hoje')).length === conta.hoje.caixa.length);
    await pg.click('#tata-voz-diario'); t('diário abre no menu', /O que a voz disse hoje/.test(await pg.textContent('dialog')) && await pg.locator('dialog li').count() === C.length + E.length + S.length); if (arg('--foto')) await pg.screenshot({ path: arg('--foto') });
    t('ensaio: sem erro', erros.length === 0, erros); await ctx.close(); })(),
  // 2 e 3. um setor escolhido: fala só a lista dele, e a voz de hoje cala
  ...['caixa', 'delivery'].map(async setor => { const { pg, ctx, erros } = await abrir(1080, setor, { 'tata-voz-perfil-v1': undefined }); for (let i = 0; i < 900; i++) await ciclo(pg); const F = await falas(pg);
    t(setor + ': fala a noite inteira igual à conta, e mais nada', F.join('\n') === lista(conta.nova[setor]).join('\n'), { F, conta: lista(conta.nova[setor]) }); t(setor + ': sem erro', erros.length === 0, erros); await ctx.close(); }),
  // 4. leitura que some: o caixa é avisado uma vez, depois de 3 min, e volta ao normal quando ela volta
  (async () => { for (const muda of ['velha', 'bloqueada']) { const { pg, ctx } = await abrir(1090, 'caixa'); for (let i = 0; i < 6; i++) await ciclo(pg); for (let i = 0; i < 30; i++) await ciclo(pg, muda); const F = await falas(pg);
    t('leitura ' + muda + ': avisa o caixa uma vez, depois de 3 min', F.length === 1 && /Parei de ver os pedidos\. Olhar o iFood\./.test(F[0]) && /^18h1[56]/.test(F[0]), F); for (let i = 0; i < 9; i++) await ciclo(pg); for (let i = 0; i < 12; i++) await ciclo(pg, muda); t('leitura ' + muda + ': nova queda, novo aviso', (await falas(pg)).filter(x => /Parei/.test(x)).length === 2); await ctx.close(); } })(),
  (async () => { const { pg, ctx } = await abrir(1090, 'delivery'); for (let i = 0; i < 6; i++) await ciclo(pg); for (let i = 0; i < 20; i++) await ciclo(pg, 'velha'); t('leitura parada não é assunto do delivery', (await falas(pg)).length === 0, await falas(pg)); await ctx.close(); })(),
  // 5. falha da camada nova: a voz de hoje volta sozinha
  (async () => { const { pg, ctx } = await abrir(1100, 'caixa', { 'tata-voz-perfil-v1': undefined }); await pg.evaluate(() => localStorage.setItem('tata-voz-perfil-v1', 'tudo')); for (let i = 0; i < 2; i++) await ciclo(pg); await pg.evaluate(() => falarOriginal('frase antiga')); t('setor escolhido: a voz de hoje cala', (await falas(pg)).length === 0, await falas(pg));
    await pg.evaluate(() => Object.defineProperty(document, 'hidden', { get() { throw new Error('quebrou') } }));
    for (let i = 0; i < 2; i++) await ciclo(pg); await pg.evaluate(() => falarOriginal('frase antiga')); t('camada nova quebrada: a voz de hoje volta', (await falas(pg)).some(x => /frase antiga/.test(x)), await falas(pg)); await ctx.close(); })(),
  (async () => { const ctx = await br.newContext(), pg = await ctx.newPage(); await pg.route('**/surfaces/expedicao-agora.js', r => r.abort()); await pg.addInitScript(() => localStorage.setItem('tata-voz-setor-v1', '"caixa"')); await pg.goto(base); await pg.waitForFunction(() => document.getElementById('tata-voz-setor')); await pg.evaluate(() => falarOriginal('frase antiga')); t('sem o modelo da tela: a voz de hoje nem chega a calar', (await pg.evaluate(() => falas.length)) === 1); await ctx.close(); })(),
  // 6. voz desligada no aparelho: não fala e não gasta o aviso; ligou de novo, ele sai
  (async () => { const { pg, ctx } = await abrir(1098, 'caixa', { 'tata-voz-v1': { ligada: false } }); for (let i = 0; i < 24; i++) await ciclo(pg); const a = await falas(pg); await pg.evaluate(() => localStorage.setItem('tata-voz-v1', '{"ligada":true}')); for (let i = 0; i < 3; i++) await ciclo(pg); const b = await falas(pg);
    t('voz desligada: silêncio', a.length === 0, a); t('ligou de novo: o aviso que ainda vale sai', b.length === 1 && /Hora de pausar a loja/.test(b[0]), b); await ctx.close(); })(),
  // 7. menu e cancelamento
  (async () => { const { pg, ctx } = await abrir(1110); const r = []; for (let i = 0; i < 4; i++) { r.push(await pg.textContent('#tata-voz-setor')); await pg.click('#tata-voz-setor'); } t('menu: começa em ensaio e dá a volta', r.join('|') === 'Voz nova: em ensaio, calada|Voz nova: Caixa|Voz nova: Delivery|Voz nova: em ensaio, calada', r);
    await pg.evaluate(() => localStorage.setItem('tata-voz-setor-v1', '"delivery"')); for (let i = 0; i < 3; i++) await ciclo(pg); await ciclo(pg, 'cancelada'); const F = await falas(pg); t('cancelado no meio do preparo: o delivery ouve a comanda', F.length === 1 && /^18h31 Comanda \d+ cancelada\. Pode parar\.$/.test(F[0]), F); await ctx.close(); })(),
]);
await br.close(); srv.close(); console.log(ok + '/' + n + ' no navegador');
