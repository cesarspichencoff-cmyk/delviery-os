// O coletor conversando de verdade com a camada da nuvem, com banco e chave de laboratório. node testes/coletor.test.mjs   (dados inventados)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import {DatabaseSync} from 'node:sqlite';
import {rodada} from '../caixa/salao-gestao-r1.mjs'; import {comSalaoGestao, _reiniciar} from '../nuvem/salao-gestao-0101.mjs';
let ok = 0, n = 0; const t = (nome, c, x) => {n++; if (c) ok++; else console.log('FALHA ' + nome + (x !== undefined ? ' · ' + JSON.stringify(x).slice(0, 500) : ''));};
function d1() {const s = new DatabaseSync(':memory:'), faz = (sql, a) => ({async run() {return {meta: {changes: Number(s.prepare(sql).run(...a).changes)}};}, async first() {return s.prepare(sql).get(...a) ?? null;}, async all() {return {results: s.prepare(sql).all(...a)};}}); return {raw: s, prepare: sql => ({...faz(sql, []), bind: (...a) => faz(sql, a)})};}
const par = crypto.generateKeyPairSync('ed25519'), pub = par.publicKey.export({format: 'der', type: 'spki'}).subarray(-32).toString('hex'), db = d1(), pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'coletor-'));
let agora = Date.parse('2027-01-09T12:00:00-03:00'), rede = true; _reiniciar();
const app = comSalaoGestao({fetch: async () => new Response('x')}, {quem: async () => null, tela: '', relogio: () => agora}), env = {ACCESS_DB: db, READER_BRIDGE_PUBLIC_KEY: pub};
const linha = (dia, id, mesa) => ['001|' + id, '0000' + id, dia + 'T00:00:00', mesa, 2, 'MES_PKR', dia + 'T12:0' + mesa + ':00', dia + 'T13:00:00', dia + 'T13:05:00', 113, 13, 0, 'O'];
let vendas = {'2027-01-06': 3, '2027-01-07': 0, '2027-01-08': 2, '2027-01-09': 1}; const pedidos = [];
const consultar = async (de, ate) => {pedidos.push([de, ate]); const contas = Object.entries(vendas).filter(([d]) => d >= de && d < ate).flatMap(([d, q]) => Array.from({length: q}, (_, i) => linha(d, d.slice(8) + i, i + 1)));
  return {schema: 'tata.salao.linhas.v1', contas, itens: contas.map(c => [c[0], 'P1', 1, 100, 0, '']), pedidos: [], cancelados: [], retirados: [], abertas: [], itens_abertos: [], produtos: [['P1', 'X', 'BAR', '']], motivos: [], dias_com_venda: Object.entries(vendas).filter(([, q]) => q).map(([d]) => [d + 'T00:00:00']), capturado: agora, ms: 5};};
const enviar = async corpo => {if (!rede) throw Error('fetch failed'); const r = await app.fetch(new Request('https://x.test/api/salao-gestao/ingest', {method: 'POST', body: corpo}), env, {}); return {status: r.status, corpo: await r.json()};};
const roda = (o = {}) => rodada({consultar, chave: async () => par.privateKey, enviar, agora: () => agora, pasta, ...o}), no = () => db.raw.prepare('SELECT dia,completo,operacao FROM salao_gestao_dia_r1 ORDER BY dia').all().map(x => x.dia.slice(8) + (x.completo ? 'F' : 'p') + JSON.parse(x.operacao).contas.length).join(' ');

rede = false; let r = await roda(); t('sem internet: erro registrado, nada dado por entregue', r.estado === 'ERRO' && !fs.existsSync(path.join(pasta, 'entregues.json')) || !Object.values(JSON.parse(fs.readFileSync(path.join(pasta, 'entregues.json')))).some(x => x.completo), r);
rede = true; r = await roda(); t('primeira rodada: fecha o que falta e manda o dia em curso', r.estado === 'OK' && no() === '06F3 07F0 08F2 09p1', [r, no()]);
t('dias que o banco já apagou ficam sem afirmação', r.dias.every(d => d.dia >= '2027-01-06' || d.estado === 'SEM_COMO_SABER'), r.dias);
t('dia 7 sem venda, com o dia 6 ainda no banco, é casa sem movimento', /07F0/.test(no()));
agora += 120_000; vendas['2027-01-09'] = 4; r = await roda(); t('segunda rodada lê só o dia em curso', r.estado === 'OK' && r.dias.length === 1 && pedidos.at(-1).join() === '2027-01-09,2027-01-10' && /09p4/.test(no()), [r.dias, pedidos.at(-1)]);
agora = Date.parse('2027-01-10T02:00:00-03:00'); r = await roda(); t('2h da manhã: nada a fazer, nem consulta o banco', r.estado === 'NADA_A_FAZER' && pedidos.length === 3, [r, pedidos.length]);
agora = Date.parse('2027-01-10T05:10:00-03:00'); vendas['2027-01-09'] = 5; vendas['2027-01-10'] = 0; r = await roda(); t('5h10: o dia 9 vira fechado com o que entrou depois', /09F5/.test(no()) && r.estado === 'OK', [no(), r.dias]);
agora = Date.parse('2027-01-10T12:00:00-03:00'); r = await roda(); t('depois de fechado não manda de novo', r.dias.length === 1 && r.dias[0].dia === '2027-01-10', r.dias);
agora += 120_000; vendas = {'2027-01-10': 6}; r = await roda(); agora += 120_000; vendas = {'2027-01-10': 1}; r = await roda(); t('o banco encolheu no meio do dia: não apaga o que já foi', /^ENCOLHEU_DE_6/.test(r.dias[0].estado) && /10p6/.test(no()) && r.estado === 'PARCIAL', [r.dias, no()]);
r = await roda({ensaio: true, enviar: async () => {throw Error('não podia enviar');}}); t('ensaio monta e não envia', r.modo === 'ENSAIO' && r.dias.every(d => d.bytes > 0 || !d.contas || /ENCOLHEU/.test(d.estado)), r);
r = await roda({consultar: async () => {throw Error('SQL fora\n do ar');}}); t('banco do caixa fora: erro curto, sem derrubar nada', r.estado === 'ERRO' && r.erro === 'SQL fora do ar', r);
t('o estado fica escrito para conferir depois', JSON.parse(fs.readFileSync(path.join(pasta, 'estado.json'))).estado === 'ERRO');
fs.rmSync(pasta, {recursive: true, force: true}); console.log(ok + '/' + n); process.exitCode = ok === n ? 0 : 1;
