import assert from 'node:assert/strict';
import { fechamentos, previsoes, previstoReal, htmlProdutos, trocarMenu, comRelatorios, normalizar, MENU } from '../servidor/relatorios-produtos-1912.mjs';

let ok = 0, falha = 0;
const t = async (nome, f) => { try { await f(); ok++; } catch (e) { falha++; console.log('FALHOU:', nome, '\n ', e.message); } };

const reader = (day, gen, products, extra = {}) => ({ kind: 'reader', day, generation: gen, body: JSON.stringify({ day, kind: 'reader', orders: 10, products: products.map(([code, quantity]) => ({ code, quantity })), packaging: [{ code: 'BAG_G', quantity: 4 }, { code: 'BOX_450', quantity: 9 }], ...extra }) });
const salon = (day, products) => ({ kind: 'salon', day, generation: 0, body: JSON.stringify({ day, kind: 'salon', products: products.map(([code, units]) => ({ code, units })) }) });
const prev = (target, issued, rows, model = 'R86') => ({ target, issued, payload: JSON.stringify({ model, rows }) });
const NOMES = { '9.60.00.000.00': 'TEMAKI DE SALMAO', '9.80.00.010.00': 'COMBINADO KIDS', '0000001178': 'Coca-Cola Zero 350ml - UN', '0000009999': null };
const nomeProduto = (c) => NOMES[c] ?? null;
const HOJE = '2026-12-19'; // sábado
const params = (q) => new URLSearchParams(q);

const LINHAS = [
  reader('2026-12-18', 2, [['9.60.00.000.00', 116], ['9.80.00.010.00', 63]]),
  reader('2026-12-18', 1, [['9.60.00.000.00', 1]]),
  reader('2026-12-17', 1, [['9.60.00.000.00', 80], ['9.80.00.010.00', 40]]),
  reader('2026-12-14', 1, [['9.60.00.000.00', 50]]),
  reader('2026-12-11', 1, [['9.60.00.000.00', 70], ['9.80.00.010.00', 30]]),
  reader('2026-12-10', 1, [['9.60.00.000.00', 60]]),
  reader('2026-12-09', 1, [['9.60.00.000.00', 60]]),
  reader('2026-12-08', 1, [['9.60.00.000.00', 60]]),
  reader('2026-12-07', 1, [['9.60.00.000.00', 60]]),
  { kind: 'reader', day: '2026-12-05', generation: 1, body: '{quebrado' },
  salon('2026-12-18', [['0000001178', 29], ['0000009999', 3]]),
  salon('2026-12-17', [['0000001178', 20]]),
];
const PREVS = [
  prev('2026-12-18', 1, [{ channel: 'delivery', sku: '9600000000', name: 'TEMAKI DE SALMAO', qty: 100 }, { channel: 'delivery', sku: '9800001000', name: 'COMBINADO KIDS', qty: 50 }, { channel: 'delivery', sku: '9100003000', name: 'GUIOZA', qty: 10 }, { channel: 'salon', sku: '8000501000', name: 'COCA COLA ZERO 350ML - UN', qty: 25 }]),
  prev('2026-12-18', 0, [{ channel: 'delivery', sku: '9600000000', name: 'TEMAKI DE SALMAO', qty: 999 }]),
  prev('2026-12-19', 5, [{ channel: 'delivery', sku: '9600000000', name: 'TEMAKI DE SALMAO', qty: 71.4 }, { channel: 'salon', sku: '8000501000', name: 'COCA COLA ZERO 350ML - UN', qty: 55 }]),
  { target: '2026-12-17', issued: 3, payload: 'nao-json' },
];
const F = fechamentos(LINHAS), P = previsoes(PREVS);

await t('fechamento fica com a última geração do dia', () => assert.equal(F.delivery.get('2026-12-18').produtos.get('9.60.00.000.00'), 116));
await t('fechamento ilegível é contado, não vira zero', () => { assert.equal(F.falhas.delivery, 1); assert.equal(F.falhas.salao, 0); assert.equal(F.delivery.has('2026-12-05'), false); });
await t('fechamento ilegível do salão conta no salão', () => { const x = fechamentos([{ kind: 'salon', day: '2026-12-18', generation: 0, body: '{}' }]); assert.equal(x.falhas.salao, 1); assert.equal(x.falhas.delivery, 0); });
await t('salão separado do delivery', () => { assert.equal(F.salao.get('2026-12-18').produtos.get('0000001178'), 29); assert.equal(F.delivery.get('2026-12-18').produtos.has('0000001178'), false); });
await t('embalagens só no delivery', () => { assert.equal(F.delivery.get('2026-12-18').embalagens.get('BOX_450'), 9); assert.equal(F.salao.get('2026-12-18').embalagens.size, 0); });
await t('previsão: última emitida por dia-alvo', () => assert.equal(P.get('2026-12-18').delivery.get('9600000000'), 100));
await t('previsão ilegível é ignorada', () => assert.equal(P.has('2026-12-17'), false));
await t('normalizar junta acentos, caixa e pontuação', () => assert.equal(normalizar('Coca-Cola Zero 350ml - UN'), normalizar('COCA COLA ZERO 350ML - UN')));

await t('previsto × real no delivery liga pelo código sem pontos', () => {
  const pr = previstoReal(F.delivery.get('2026-12-18'), P.get('2026-12-18'), 'delivery', nomeProduto);
  const temaki = pr.itens.find((x) => x.nome === 'TEMAKI DE SALMAO');
  assert.equal(temaki.previsto, 100); assert.equal(temaki.real, 116);
  const guioza = pr.itens.find((x) => x.nome === 'GUIOZA');
  assert.equal(guioza.real, 0, 'previsto e não vendido conta como 0');
  assert.equal(pr.previsto, 160); assert.equal(pr.real, 179);
  assert.equal(Math.round(pr.wape * 10) / 10, Math.round((16 + 13 + 10) / 179 * 1000) / 10);
});
await t('previsto × real no salão liga pelo nome e conta os sem par', () => {
  const pr = previstoReal(F.salao.get('2026-12-18'), P.get('2026-12-18'), 'salao', nomeProduto);
  assert.equal(pr.comparados, 1); assert.equal(pr.semPrevisao, 1); assert.equal(pr.real, 29); assert.equal(pr.previsto, 25);
});
await t('sem previsão ou sem fechamento → null', () => { assert.equal(previstoReal(null, P.get('2026-12-18'), 'delivery', nomeProduto), null); assert.equal(previstoReal(F.delivery.get('2026-12-18'), undefined, 'delivery', nomeProduto), null); });

const semana = htmlProdutos({ F, P, hoje: HOJE, params: params(''), nomeProduto });
await t('padrão: delivery, semana', () => { assert.match(semana, /aria-current="page">Delivery</); assert.match(semana, /aria-current="page">Semana</); });
await t('semana: 14/12 a 18/12 contra 07/12 a 11/12, com dias observados', () => { assert.match(semana, /14\/12 a 18\/12, 3 dia\(s\)/); assert.match(semana, /07\/12 a 11\/12, 5 dia\(s\)/); assert.match(semana, /Dias observados diferentes/); });
await t('semana: totais e variação por dia', () => {
  // temaki: A = 116+80+50 = 246 em 3 dias (82/dia); B = 60*4+70 = 310 em 5 dias (62/dia) → +32,3%
  assert.match(semana, /TEMAKI DE SALMAO<\/td><td>246<\/td><td>310<\/td><td>\+32,3%<\/td>/);
});
await t('previsão de hoje aparece', () => assert.match(semana, /TEMAKI DE SALMAO<\/td>(<td>(?:(?!<\/td>).)*<\/td>){4}<td>71<\/td>/));
await t('previsão × real e histórico de erro', () => { assert.match(semana, /Previsão × real/); assert.match(semana, /Maiores diferenças em sex 18\/12/); assert.match(semana, /motor R86/); });
await t('embalagens com pedidos e "não contadas"', () => { assert.match(semana, /Embalagens por dia/); assert.match(semana, /não contadas/); assert.match(semana, /Caixa 450/); });
await t('sem R$, custo ou CMV', () => assert.doesNotMatch(semana, /R\$|CMV|[Cc]usto/));

const dia = htmlProdutos({ F, P, hoje: HOJE, params: params('visao=dia'), nomeProduto });
await t('dia a dia: 7 colunas e dia sem fechamento marcado', () => { assert.match(dia, /<th>sex 18\/12<\/th>/); assert.match(dia, /<th>sáb 12\/12<\/th>/); assert.match(dia, /Sem fechamento: 16\/12, 15\/12, 13\/12, 12\/12/); });
await t('dia a dia: produto não vendido em dia fechado é 0, dia sem fechamento é —', () => assert.match(dia, /COMBINADO KIDS<\/td><td>63<\/td><td>40<\/td><td><small>—<\/small><\/td><td><small>—<\/small><\/td><td>0<\/td>/));

const sal = htmlProdutos({ F, P, hoje: HOJE, params: params('canal=salao'), nomeProduto });
await t('salão: sem embalagens, código sem nome aparece como código', () => { assert.doesNotMatch(sal, /Embalagens por dia/); assert.match(sal, /Código 0000009999/); assert.match(sal, /sem par na previsão/); assert.match(sal, /Semana passada sem fechamento/); assert.doesNotMatch(sal, /ilegível/); });
await t('salão: previsão de hoje pelo nome', () => assert.match(sal, /Coca-Cola Zero 350ml - UN<\/td>(<td>(?:(?!<\/td>).)*<\/td>){4}<td>55<\/td>/));

const busca = htmlProdutos({ F, P, hoje: HOJE, params: params('busca=kids'), nomeProduto });
await t('busca filtra por nome, sem acento e caixa', () => { assert.match(busca, /COMBINADO KIDS/); assert.doesNotMatch(busca, /TEMAKI DE SALMAO<\/td><td>246/); });
const nada = htmlProdutos({ F, P, hoje: HOJE, params: params('busca=xyz'), nomeProduto });
await t('busca sem resultado avisa', () => assert.match(nada, /Nenhum produto com esse nome/));
const xss = htmlProdutos({ F, P, hoje: HOJE, params: params('busca=<script>&canal=<x>'), nomeProduto });
await t('parâmetros são escapados e canal inválido cai no padrão', () => { assert.doesNotMatch(xss, /<script>/); assert.match(xss, /aria-current="page">Delivery</); });
const vazio = htmlProdutos({ F: fechamentos([]), P: previsoes([]), hoje: HOJE, params: params(''), nomeProduto });
await t('sem fechamento algum: aviso, sem tabela inventada', () => { assert.match(vazio, /Ainda não há fechamento/); assert.doesNotMatch(vazio, /<table>/); });

const muitos = fechamentos([reader('2026-12-18', 1, Array.from({ length: 55 }, (_, i) => ['9.99.' + String(i).padStart(2, '0'), 100 - i]))]);
const lista = htmlProdutos({ F: muitos, P: new Map(), hoje: HOJE, params: params('visao=dia'), nomeProduto });
await t('lista mostra 40 e oferece todos', () => { assert.equal((lista.match(/Código 9\.99\./g) ?? []).length, 40); assert.match(lista, /Mostrar todos os 55 produtos/); });
const listaToda = htmlProdutos({ F: muitos, P: new Map(), hoje: HOJE, params: params('visao=dia&todos=1'), nomeProduto });
await t('todos=1 mostra os 55', () => assert.equal((listaToda.match(/Código 9\.99\./g) ?? []).length, 55));

const SHELL = '<!doctype html><html><head><style>x</style></head><main><nav><a href="/operacao-real#/copiloto?unidade=ITAIM&amp;menu=relatorios">Voltar à gestão</a><a href="/historico?refino=panorama">Panorama</a><a href="/historico?refino=periodo">Histórico</a></nav><h1>Histórico</h1><p>corpo original</p></main></html>';
await t('menu: troca só o nav do topo e mantém o resto', () => { const h = trocarMenu(SHELL.replace('<p>', '<nav aria-label="Visão"><a>Dia</a></nav><p>'), 'panorama'); assert.match(h, /Mais relatórios/); assert.match(h, /aria-label="Visão"/); assert.match(h, /corpo original/); assert.equal((h.match(/Voltar à gestão/g) ?? []).length, 1); assert.match(h, /refino=panorama" aria-current="page">Panorama/); });
await t('menu: página sem o nav esperado fica intacta', () => assert.equal(trocarMenu('<html><nav><a>x</a></nav></html>', 'x'), '<html><nav><a>x</a></nav></html>'));
await t('menu: 3 abas + Voltar no topo, 6 em Mais', () => { const topo = MENU.split('<details')[0]; assert.equal((topo.match(/<a /g) ?? []).length, 4); assert.equal((MENU.split('<details')[1].match(/<a /g) ?? []).length, 6); });

const html = (body, status = 200, type = 'text/html; charset=utf-8') => new Response(body, { status, headers: { 'content-type': type, etag: 'x', 'content-length': String(body.length) } });
const pedidos = [];
const inner = { fetch: async (req) => { const u = new URL(req.url); pedidos.push(u.pathname + u.search); if (u.pathname === '/historico') return html(SHELL); if (u.pathname === '/api') return new Response('{}', { headers: { 'content-type': 'application/json' } }); return html('<p>outra</p>'); }, scheduled: () => 'agendado' };
const banco = (falhar = false) => ({ ACCESS_DB: { prepare: (sql) => ({ bind: (d) => ({ all: async () => { if (falhar) throw new Error('d1 fora'); return { results: sql.includes('forecast') ? PREVS.filter((x) => x.target >= d) : LINHAS.filter((x) => x.day >= d) }; } }) }) } });
const W = comRelatorios(inner, { nomeProduto, agora: () => Date.parse('2026-12-19T10:00:00-03:00') });
await t('worker: mantém scheduled e outras chaves', () => assert.equal(W.scheduled(), 'agendado'));
await t('worker: rota fora do /historico passa intacta', async () => { const r = await W.fetch(new Request('https://x/api'), banco()); assert.equal(await r.text(), '{}'); });
await t('worker: /historico?refino=produtos monta a página no casco', async () => {
  pedidos.length = 0;
  const r = await W.fetch(new Request('https://x/historico?refino=produtos&canal=salao'), banco());
  const b = await r.text();
  assert.equal(r.status, 200); assert.equal(r.headers.get('etag'), null); assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(pedidos, ['/historico?refino=periodo']);
  assert.match(b, /Produtos e quantidades<\/h1>/); assert.match(b, /Coca-Cola Zero/); assert.doesNotMatch(b, /corpo original/); assert.match(b, /<\/main><\/html>$/);
  assert.match(b, /refino=produtos" aria-current="page">Produtos e quantidades/);
});
await t('worker: banco fora → aviso, sem número inventado', async () => { const b = await (await W.fetch(new Request('https://x/historico?refino=produtos'), banco(true))).text(); assert.match(b, /indisponíveis agora/); assert.doesNotMatch(b, /<table>/); });
await t('worker: outras abas do /historico ganham o menu novo', async () => { const b = await (await W.fetch(new Request('https://x/historico?refino=periodo'), banco())).text(); assert.match(b, /Mais relatórios/); assert.match(b, /corpo original/); });
await t('worker: POST em produtos não é tratado aqui', async () => { pedidos.length = 0; await W.fetch(new Request('https://x/historico?refino=produtos', { method: 'POST' }), banco()); assert.deepEqual(pedidos, ['/historico?refino=produtos']); });
await t('worker: resposta não-200 do casco passa como veio', async () => { const W2 = comRelatorios({ fetch: async () => html('negado', 401) }, { nomeProduto }); const r = await W2.fetch(new Request('https://x/historico?refino=produtos'), banco()); assert.equal(r.status, 401); assert.equal(await r.text(), 'negado'); });
await t('worker: não-HTML passa intacto', async () => { const W2 = comRelatorios({ fetch: async () => html('{"a":1}', 200, 'application/json') }, { nomeProduto }); const r = await W2.fetch(new Request('https://x/historico?refino=periodo'), banco()); assert.equal(await r.text(), '{"a":1}'); });
await t('worker: nomeProduto que lança não derruba a página', async () => { const W2 = comRelatorios(inner, { nomeProduto: () => { throw new Error('x'); }, agora: () => Date.parse('2026-12-19T10:00:00-03:00') }); const b = await (await W2.fetch(new Request('https://x/historico?refino=produtos'), banco())).text(); assert.match(b, /TEMAKI DE SALMAO/); });

console.log(`relatorios-produtos-1912: ${ok}/${ok + falha}`);
if (falha) process.exit(1);
