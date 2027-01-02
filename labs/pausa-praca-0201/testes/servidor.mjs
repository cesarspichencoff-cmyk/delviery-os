// A camada do servidor, com um site de mentira por baixo e a tabela num banco de verdade em memória.   node testes/servidor.mjs <pausa-praca-0201.js montado>
import { DatabaseSync } from 'node:sqlite'; import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { tmpdir } from 'node:os'; import { pathToFileURL } from 'node:url';
let ok = 0, n = 0; const t = (nome, certo, x) => { n++; if (certo) ok++; else { console.log('FALHA', nome, x === undefined ? '' : JSON.stringify(x).slice(0, 700)); process.exitCode = 1; } };
const pasta = mkdtempSync(join(tmpdir(), 'pp-')), fonte = readFileSync(resolve(process.argv[2]), 'utf8'), principal = /^import base from "\.\/([\w-]+\.js)"/.exec(fonte)[1];
writeFileSync(join(pasta, 'package.json'), '{"type":"module"}'); writeFileSync(join(pasta, 'pausa.js'), fonte);
writeFileSync(join(pasta, principal), `export default { scheduled: 1, async fetch(req) { const u = new URL(req.url), logado = req.headers.get('cookie') === 'ok=1', js = { headers: { 'content-type': 'text/javascript', etag: 'x' } };
  if (!logado) return new Response('{}', { status: 401 }); if (u.pathname === '/api/operacao-real') return new Response('{}', { status: u.searchParams.get('unit_id') === 'ITAIM' ? 200 : 403 }); return u.pathname.endsWith('.js') ? new Response('original ' + u.pathname + u.search, js) : new Response('pagina'); } };`);
const { default: W } = await import(pathToFileURL(join(pasta, 'pausa.js')).href), banco = new DatabaseSync(':memory:'); banco.exec(readFileSync(new URL('../tabela.sql', import.meta.url), 'utf8'));
const DB = { prepare: sql => ({ bind: (...a) => { const p = banco.prepare(sql.replace(/\?(\d)/g, '?$1')), o = Object.fromEntries(a.map((v, i) => [String(i + 1), v])); return { all: async () => ({ results: p.all(o) }), first: async () => p.get(o) ?? null, run: async () => p.run(o) }; } }) }, env = { ACCESS_DB: DB }, U = 'https://loja.test';
const pede = (caminho, op = {}, e = env) => W.fetch(new Request(U + caminho, { ...op, headers: { cookie: 'ok=1', ...op.headers } }), e, {}), manda = (v, h = {}, e) => pede('/api/pausas-praca', { method: 'POST', headers: { origin: U, 'content-type': 'application/json', ...h }, body: typeof v === 'string' ? v : JSON.stringify({ episodios: v }) }, e);
const agora = Date.now(), ep = x => ({ dia: '2027-01-02', alvo: 'duplas', em: agora - 36e5, aviso: true, itens: 33, fila: 40, min: 38, pausa: { quem: 'praca', de: 2, ate: 22 }, calmou: 14, depois: 30, buraco: false, ...x }), lista = async () => (await (await pede('/api/pausas-praca')).json()).episodios;

t('sem entrar no sistema não lê nem grava', (await pede('/api/pausas-praca', { headers: { cookie: '' } })).status === 401 && (await manda([ep()], { cookie: '' })).status === 401);
t('de outro site não grava', (await manda([ep()], { origin: 'https://outro.test' })).status === 403 && (await manda([ep()], { 'content-type': 'text/plain' })).status === 403);
t('grava um episódio e devolve', (await (await manda([ep()])).json()).gravados === 1 && (await lista()).length === 1);
t('o mesmo episódio visto por outro aparelho não duplica', (await (await manda([ep({ em: agora - 36e5 + 4e5 })])).json()).gravados === 0 && (await lista()).length === 1);
t('mais de 15 min depois, ou em outra praça, é outro episódio', (await (await manda([ep({ em: agora - 36e5 + 16e5 }), ep({ alvo: 'enrolados' })])).json()).gravados === 2 && (await lista()).length === 3);
await manda([ep({ alvo: 'loja', itens: null, buraco: true })]); await manda([ep({ alvo: 'loja', itens: null, calmou: 20 })]); t('quem viu a noite inteira vale mais que quem perdeu leitura', (v => v.length === 1 && !v[0].buraco && v[0].calmou === 20)((await lista()).filter(x => x.alvo === 'loja')));
await manda([ep({ alvo: 'loja', itens: null, buraco: true, calmou: 55 })]); t('e não o contrário', (await lista()).find(x => x.alvo === 'loja').calmou === 20);
const antes = (await lista()).length, ruins = [{ alvo: 'caixa' }, { em: agora - 5 * 864e5 }, { em: agora + 36e5 }, { itens: -1 }, { itens: '3' }, { dia: 'hoje' }, { pausa: { quem: 'fulano', de: 1, ate: null } }, { aviso: 1 }, { calmou: 900 }].map(ep);
t('valor fora do combinado é recusado, um por um', (await (await manda(ruins)).json()).gravados === 0 && (await lista()).length === antes);
await manda([ep({ alvo: 'combinados', nome: 'Fulano', pedido: '1234' })]); t('campo a mais (nome, pedido) é jogado fora', !/Fulano|1234/.test(JSON.stringify(await lista())));
t('formato errado, lista vazia, lista grande', (await manda('{')).status === 400 && (await manda([])).status === 400 && (await manda(Array(21).fill(ep()))).status === 400 && (await manda('x'.repeat(13000))).status === 413);
t('outros métodos são recusados', (await pede('/api/pausas-praca', { method: 'DELETE' })).status === 405);
banco.prepare('INSERT INTO pausa_praca_r1 VALUES (?,?,?,?,?)').run('velho', '2026-09-01', 'duplas', agora - 91 * 864e5, '{"velho":1}'); t('só os últimos 90 dias', !(await lista()).some(x => x.velho));
t('sem a tabela: erro dito, e a tela segue', (await pede('/api/pausas-praca', {}, { ACCESS_DB: { prepare() { throw new Error('no such table'); } } })).status === 500);

const js = async (c, h, e) => { const r = await pede(c, { headers: h }, e); return [r.status, await r.text(), r.headers]; }, [st, tx, hd] = await js('/operacao-real.js');
t('a tela ganha o bloco no fim, e só ele', st === 200 && tx.startsWith('original /operacao-real.js\n;(()=>{') && hd.get('x-tata-pausa-praca') === '1' && !hd.get('etag'));
t('as duas folhas do copiloto entram por cima, e a original continua no lugar', (await js('/surfaces/tata-conversa.js'))[1].includes('./tata-conversa.js?original') && (await js('/surfaces/inteligencia-medias.js'))[1].includes('./inteligencia-medias.js?original') && (await js('/surfaces/tata-conversa.js?original'))[1] === 'original /surfaces/tata-conversa.js?original');
t('o resto do site não muda', (await js('/surfaces/outra.js'))[1] === 'original /surfaces/outra.js' && (await js('/'))[1] === 'pagina');
t('sem entrar, nenhuma folha sai', (await js('/surfaces/tata-conversa.js', { cookie: '' }))[0] === 401 && (await js('/operacao-real.js', { cookie: '' }))[0] === 401);
t('desligada por variável: tudo como antes', (await js('/operacao-real.js', {}, { ...env, PAUSA_PRACA: '0' }))[1] === 'original /operacao-real.js' && (await js('/surfaces/tata-conversa.js', {}, { ...env, PAUSA_PRACA: '0' }))[1] === 'original /surfaces/tata-conversa.js' && (await js('/api/pausas-praca', {}, { ...env, PAUSA_PRACA: '0' }))[1] === 'pagina');
t('o resto do servidor continua inteiro', W.scheduled === 1);
console.log(ok + '/' + n + ' servidor');
