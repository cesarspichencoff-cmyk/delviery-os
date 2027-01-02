// Praças, garçons e premiação (01/01/2027). node testes/equipe-0101.test.mjs   (nomes, mesas e valores inventados; nenhum dado da loja)
import {DatabaseSync} from 'node:sqlite'; import fs from 'node:fs'; import vm from 'node:vm';
import {montarDia, familia, quemAtende, ritmoDoDia, resumir, caixaDoDia} from '../caixa/salao-gestao-regras-r1.mjs';
import {envelope, canon} from '../caixa/salao-gestao-r1.mjs';
import {comSalaoGestao, operacaoOk, gestaoOk, _reiniciar} from '../nuvem/salao-gestao-0101.mjs';
let ok = 0, n = 0; const t = (nome, c, x) => {n++; if (c) ok++; else console.log('FALHA ' + nome + (x !== undefined ? ' · ' + JSON.stringify(x).slice(0, 500) : ''));};
const D = '2027-01-09', SP = (h, d = D) => Date.parse(d + 'T' + h + ':00-03:00'), T = (h, d = D) => d + 'T' + h + ':00';
const conta = (id, mesa, pes, abre, pede, paga, fechou = '1051') => ['001|' + id, '00000' + id, D + 'T00:00:00', mesa, pes, 'MES_PKR', T(abre), pede && T(pede), T(paga), 113, 13, 0, 'O', fechou];
const produtos = [['P1', 'PRATO', 'COZINHA', '', '1001000000'], ['D1', 'DRINQUE', 'BAR', '', '2001100000'], ['S1', 'SAQUE', 'BAR', '', '8150000000'], ['A1', 'AGUA', 'BAR', '', '8000000000'], ['C1', 'CAFE', 'BAR', '', '8002000000'], ['O1', 'DOCE', 'COZINHA', '', '8200000000']];
const logins = [['1051', 'ANA TESTE'], ['1052', 'BIA TESTE'], ['1000', 'CAIXA TESTE'], ['1099', 'NUNCA LANCOU']];
const base = () => ({schema: 'tata.salao.linhas.v1', contas: [], itens: [], pedidos: [], cancelados: [], retirados: [], abertas: [], itens_abertos: [], produtos, logins, motivos: [], dias_com_venda: [[D + 'T00:00:00']], capturado: SP('15:00')});
// item: venda, produto, qtd, preço, desconto, motivo, login, hora exata
const item = (id, p, q, preco, desc, quem, hora) => ['001|' + id, p, q, preco, desc, '', quem, hora ? T(hora) : null];

// ── família do produto: é ela que decide o que entra na premiação ──────────────────────────────────────────────────
for (const [a, imp, f] of [['2001100000', 'BAR', 'dr'], ['2001200001', 'BAR', 'dr'], ['2001019800', 'BAR', 'na'], ['2000001000', 'BAR', 'de'], ['8210000100', 'BAR', 'de'], ['8001000000', 'BAR', 'na'], ['8001100000', 'BAR', 'cf'], ['8002000100', 'BAR', 'cf'], ['8050000000', 'BAR', 'ce'], ['8101000000', 'BAR', 'vi'], ['8151000000', 'BAR', 'sa'], ['8200000000', 'COZINHA', 'so'], ['8000000000', 'BAR', 'na'], ['', 'BAR', 'na'], ['', 'COZINHA', 'co'], [null, '', 'co']]) t('família ' + a + ' ' + imp, familia(a, imp) === f, familia(a, imp));

// ── quem lançou, quando e o quê ────────────────────────────────────────────────────────────────────────────────────
{ const l = base();
  l.contas = [conta(1, 12, 2, '12:00', '13:00', '13:04'), conta(2, 5, 4, '20:00', '21:30', '21:40', '1052'), conta(3, 102, 1, '20:10', null, '20:20', '1000')];
  l.itens = [item(1, 'P1', 2, 50, 0, '1051', '12:05'), item(1, 'A1', 1, 9, 0, '1051', '12:05'), item(1, 'D1', 1, 40, 4, '1052', '12:20'),
    item(2, 'D1', 2, 40, 0, '1052', '20:03'), item(2, 'S1', 1, 90, 0, '1051', '20:30'), item(2, 'O1', 1, 20, 0, '1052', '21:10'), item(2, 'C1', 1, 8, 0, '1052', null), item(3, 'D1', 1, 40, 40, '1000', '20:12')];
  l.pedidos = [['000002', 'C1', 1, T('21:20')]];
  const {operacao: o, gestao: g} = montarDia(l, D), r = ritmoDoDia(o), lanc = x => o.lanc.filter(y => y[0] === x);
  t('um lançamento junta o que o mesmo login mandou no mesmo minuto', JSON.stringify(lanc('1')) === '[["1",725,"1051","n1p2"],["1",740,"1052","b1"]]', lanc('1'));
  t('item sem hora exata acha a hora no histórico da comanda e guarda quem lançou', lanc('2').some(x => x[1] === 1280 && x[2] === '1052' && x[3] === 'c1') && o.semHora === 0, lanc('2'));
  t('conta sem mesa não vira lançamento de praça', lanc('3').length === 0);
  t('só entra o nome de quem lançou ou fechou', JSON.stringify(o.garcons) === '[["1000","CAIXA TESTE"],["1051","ANA TESTE"],["1052","BIA TESTE"]]', o.garcons);
  t('a conta diz em que login foi fechada', o.contas.map(c => c[9]).join() === '1051,1052,1000', o.contas.map(c => c[9]));
  t('a parte que o salão vê não tem R$', !/"(50|40|90|9|8|20|113)\.?\d*"/.test(JSON.stringify(o)) && !JSON.stringify(Object.keys(o)).match(/valor|preco|desconto/), Object.keys(o));
  t('bebida que premia: por login e por tipo, já sem o desconto', JSON.stringify(g.bebidas) === '[["1000","dr",1,0],["1051","sa",1,90],["1052","dr",3,116]]', g.bebidas);
  t('água, café e doce não entram na premiação', !g.bebidas.some(b => /na|cf|so|co/.test(b[1])));
  t('vendido por login soma tudo que saiu nele', JSON.stringify(g.vendido) === '[["1000",1,0],["1051",4,199],["1052",5,144]]', g.vendido);
  t('valor por família e turno, só das mesas', JSON.stringify(g.familias) === '[["cf","j",1,8],["co","a",2,100],["dr","a",1,36],["dr","j",2,80],["na","a",1,9],["sa","j",1,90],["so","j",1,20]]', g.familias);
  t('a soma das famílias é a venda das mesas', g.familias.reduce((s, f) => s + f[3], 0) === l.itens.filter(i => i[0] !== '001|3').reduce((s, i) => s + i[2] * i[3] - i[4], 0), g.familias);
  t('a soma dos logins fecha com a soma das contas', Math.abs(g.vendido.reduce((s, v) => s + v[2], 0) - l.itens.reduce((s, i) => s + i[2] * i[3] - i[4], 0)) < .001);
  t('ritmo: uma linha por mesa física, com os minutos desde a abertura', JSON.stringify(r) === '[[12,2,720,780,784,[5,20],[20],null,null,"1052"],[5,4,1200,1290,1300,[3,30,70,80],[3,30],70,80,"1052"]]', r);
  t('o que sai passa no contrato da nuvem', operacaoOk(o) && gestaoOk(g)); }
{ const l = base(); l.contas = [conta(1, 12, 2, '12:00', null, '13:04')]; l.itens = [item(1, 'P1', 1, 50, 0, '1051', '12:05'), item(1, 'P1', 1, 50, 0, '1052', null)]; l.pedidos = [['000001', 'P1', 1, T('12:05')], ['000001', 'P1', 1, T('12:40')]];
  t('dois pratos iguais: o que veio sem hora fica com a hora que sobrou', JSON.stringify(montarDia(l, D).operacao.lanc) === '[["1",725,"1051","p1"],["1",760,"1052","p1"]]', montarDia(l, D).operacao.lanc); }
t('quem atende é quem mais lançou', quemAtende([['1', 5, '1051', 'p1'], ['1', 9, '1051', 'p1'], ['1', 30, '1052', 'b1']]) === '1051');
t('no empate, quem lançou por último', quemAtende([['1', 5, '1051', 'p1'], ['1', 30, '1052', 'b1']]) === '1052' && quemAtende([]) === '');
{ const l = base(); l.abertas = [['000009', 8, 3, T('14:00'), T('14:50')]]; l.itens_abertos = [['000009', 'D1', 2, 40, 0, T('14:05'), '1051'], ['000009', 'P1', 1, 50, 0, T('14:05'), '1052']];
  const o = montarDia(l, D, {agora: SP('15:00'), hoje: true}).operacao;
  t('mesa aberta: cada pedido leva o login de quem lançou', o.pedidos.map(p => p[4]).join() === '1051,1052' && o.lanc.length === 2 && o.garcons.length === 2, [o.pedidos, o.lanc]);
  t('mesa aberta não entra no ritmo: ela ainda não terminou', ritmoDoDia(o).length === 0);
  t('contrato aceita a mesa aberta com login', operacaoOk(o)); }
{ const l = base(); l.contas = [conta(1, 12, 2, '12:00', null, '13:04')]; l.itens = [item(1, 'P1', 1, 50, 0, "1' OR 1", '12:05')]; const o = montarDia(l, D).operacao; t('login torto vira vazio, não texto', o.lanc[0][2] === '' && operacaoOk(o), o.lanc); }

// ── o que a nuvem recusa ───────────────────────────────────────────────────────────────────────────────────────────
{ const l = base(); l.contas = [conta(1, 12, 2, '12:00', null, '13:04')]; l.itens = [item(1, 'D1', 1, 40, 0, '1051', '12:05')]; const {operacao: o, gestao: g} = montarDia(l, D), muda = (x, f) => {const y = structuredClone(x); f(y); return y;};
  t('contrato de partida está certo', operacaoOk(o) && gestaoOk(g));
  t('nome comprido demais (cliente, recado) não passa', !operacaoOk(muda(o, x => {x.garcons[0][1] = 'x'.repeat(25);})));
  t('login que não é número não passa', !operacaoOk(muda(o, x => {x.lanc[0][2] = 'ANA';})) && !gestaoOk(muda(g, x => {x.bebidas[0][0] = 'ANA';})));
  t('lançamento com letra desconhecida não passa', !operacaoOk(muda(o, x => {x.lanc[0][3] = 'z9';})) && !operacaoOk(muda(o, x => {x.lanc[0][3] = 'b1<script>';})));
  t('valor por família: turno ou família torta não passa', !gestaoOk(muda(g, x => {x.familias[0][1] = 'x';})) && !gestaoOk(muda(g, x => {x.familias[0][0] = 'xx';})) && !gestaoOk(muda(g, x => {delete x.familias;})));
  t('família desconhecida não passa', !operacaoOk(muda(o, x => {x.produtos[0][5] = 'xx';})) && !gestaoOk(muda(g, x => {x.bebidas[0][1] = 'na';}))); }

// ── rotas novas ────────────────────────────────────────────────────────────────────────────────────────────────────
function d1() {const s = new DatabaseSync(':memory:'), faz = (sql, a) => ({async run() {return {meta: {changes: Number(s.prepare(sql).run(...a).changes)}};}, async first() {return s.prepare(sql).get(...a) ?? null;}, async all() {return {results: s.prepare(sql).all(...a)};}}); return {raw: s, prepare: sql => ({...faz(sql, []), bind: (...a) => faz(sql, a)})};}
const par = await crypto.subtle.generateKey({name: 'Ed25519'}, true, ['sign', 'verify']), pub = Buffer.from(await crypto.subtle.exportKey('raw', par.publicKey)).toString('hex');
const assina = async e => canon({envelope: e, signature: Buffer.from(await crypto.subtle.sign('Ed25519', par.privateKey, new TextEncoder().encode(canon(e)))).toString('hex')});
const perfis = {dono: ['salao', 'gestao'], gerencia: ['salao', 'gestao'], salao: ['salao'], bar: []}, db = d1(); let perfil = 'dono', agora = SP('15:00'); _reiniciar();
const app = comSalaoGestao({fetch: async () => new Response('x')}, {quem: async () => perfil ? {perfil, username: perfil, mods: new Set(perfis[perfil])} : null, tela: '', casa: {maitre: '1002', extra: {'1059': 'Davi'}, nomes: {enio: 'Ênio'}, premio: {meta: 40000, premios: [90, 60], demais: 10}}, relogio: () => agora}), env = {ACCESS_DB: db, READER_BRIDGE_PUBLIC_KEY: pub};
const f = (p, o = {}) => app.fetch(new Request('https://x.test/api/salao-gestao/' + p, o), env, {}), le = async p => (await f(p)).json();
const entrega = async (dia, completo, {valor = 40, quem = '1051', e = {}} = {}) => {const l = base(), h = s => dia + s.slice(10); l.capturado = agora - 1000; l.dias_com_venda = [[dia + 'T00:00:00']]; const c = conta(1, 12, 2, '12:00', '13:00', '13:04'); c[2] = dia + 'T00:00:00'; for (const k of [6, 7, 8]) c[k] = h(c[k]); l.contas = [c]; l.itens = [item(1, 'D1', 1, valor, 0, quem, '12:05'), item(1, 'O1', 1, 20, 0, quem, '12:50')].map(i => [...i.slice(0, 7), h(i[7])]); const x = envelope(l, dia, {agora, completo}).e; return (await f('ingest', {method: 'POST', body: await assina({...x, ...e})})).json();};
t('dia 7 fechado entra', (await entrega('2027-01-07', true, {valor: 70})).estado === 'GRAVADO'); t('dia 8 fechado entra', (await entrega('2027-01-08', true, {valor: 80, quem: '1052'})).estado === 'GRAVADO'); t('dia 9 em curso entra', (await entrega(D, false, {valor: 90})).estado === 'GRAVADO');
{ let v = await le('ritmo?n=42'); t('ritmo só traz dia fechado', v.dias.map(x => x.d).join() === '2027-01-07,2027-01-08', v.dias.map(x => x.d)); t('ritmo traz a mesa com sobremesa e quem atendeu', JSON.stringify(v.dias[0].t) === '[[12,2,720,780,784,[5,50],[5],50,null,"1051"]]', v.dias[0].t);
  perfil = 'salao'; const r = await (await f('ritmo?n=42')).text(); t('estação do salão lê o ritmo, sem R$', JSON.parse(r).dias.length === 2 && !/valor|70|80\.|R\$/.test(r.replace(/2027-01-0\d/g, '').replace(/78[04]|720/g, '')), r.slice(0, 200));
  t('premiação não sai para a estação', (await f('premiacao')).status === 403); t('ritmo com n torto é recusado', (await f('ritmo?n=999')).status === 400 && (await f('ritmo?n=x')).status === 400);
  perfil = 'bar'; t('quem não tem o Salão não lê nada novo', (await Promise.all(['ritmo', 'turno', 'premiacao'].map(async x => (await f(x)).status))).every(x => x === 403));
  perfil = null; t('sem sessão: 401', (await Promise.all(['ritmo', 'turno', 'premiacao'].map(async x => (await f(x)).status))).every(x => x === 401)); perfil = 'gerencia';
  v = await le('premiacao?de=2027-01-01&ate=' + D); t('premiação da quinzena: um dia por linha, com nomes e bebidas', v.dias.length === 3 && v.desde === '2027-01-07' && JSON.stringify(v.dias[1].bebidas) === '[["1052","dr",1,80]]' && v.dias[1].garcons.some(g => g[0] === '1052' && g[1] === 'BIA TESTE'), v);
  t('premiação não leva desconto, conta nem mesa', Object.keys(v.dias[0]).sort().join() === 'bebidas,capturado,completo,dia,familias,garcons,vendido', Object.keys(v.dias[0]));
  t('a regra da premiação só vai para a gerência', v.regra.meta === 40000 && v.casa.maitre === '1002' && !('premio' in v.casa)); perfil = 'salao'; const d = await (await f('dia')).text(); t('estação recebe maître e nomes, sem meta nem prêmio', JSON.parse(d).casa.extra['1059'] === 'Davi' && !/40000|premios|regra/.test(d), d.slice(0, 200)); perfil = 'gerencia';
  t('período torto é recusado', (await f('premiacao?de=2027-01-09&ate=2027-01-01')).status === 400 && (await f('premiacao?de=2026-01-01&ate=2027-01-01')).status === 400);
  t('rota nova só responde a GET', (await f('ritmo', {method: 'POST'})).status === 405 && (await f('premiacao', {method: 'POST'})).status === 405);
  t('pedido de outro site não lê', (await f('premiacao', {headers: {'Sec-Fetch-Site': 'cross-site'}})).status === 403); }
{ perfil = 'salao'; let v = await le('ofertas'); t('mais pedidos: soma os dias fechados, por turno, e a estação pode ver', JSON.stringify(v.a) === '{"dr":[],"so":[]}' && v.schema === 'salao-gestao-ofertas@1', v);
  for (let k = 1; k <= 6; k++) {const l = base(), d = '2027-01-0' + k; l.capturado = agora - 1000; l.dias_com_venda = [[d + 'T00:00:00']]; const c = conta(1, 12, 2, '20:00', null, '21:04'); for (const i of [2, 6, 8]) c[i] = d + c[i].slice(10); l.contas = [c]; l.itens = [['001|1', 'D1', 2, 40, 0, '', '1051', d + 'T20:05:00'], ['001|1', 'O1', 1, 20, 0, '', '1051', d + 'T20:50:00']]; await f('ingest', {method: 'POST', body: await assina(envelope(l, d, {agora, completo: true}).e)});}
  v = await le('ofertas'); t('drinque e sobremesa mais pedidos no jantar, com a quantidade', JSON.stringify(v.j) === '{"dr":[["DRINQUE",12]],"so":[["DOCE",6]]}' && JSON.stringify(v.a) === '{"dr":[],"so":[]}', v); t('mais pedidos não leva R$', !/valor|preco|\.\d/.test(JSON.stringify(v)));
  db.raw.prepare('UPDATE salao_gestao_dia_r1 SET completo=0 WHERE dia=?').run('2027-01-01'); v = await le('ofertas'); t('dia que não fechou não entra nos mais pedidos', v.j.dr[0][1] === 10, v.j);
  perfil = 'bar'; t('bar não lê os mais pedidos', (await f('ofertas')).status === 403); perfil = 'gerencia'; for (let k = 1; k <= 6; k++) db.raw.prepare('DELETE FROM salao_gestao_dia_r1 WHERE dia=?').run('2027-01-0' + k); }
{ const v = await le('descontos?de=2027-01-07&ate=' + D); t('descontos trazem contas e nomes, sem o resto da operação', v.dias.every(d => d.operacao.contas.length === 1 && d.operacao.garcons.some(g => g[0] === '1051' && g[1] === 'ANA TESTE') && Object.keys(d.operacao).join() === 'contas,garcons'), v.dias[0]?.operacao); }
{ const z = await entrega('2027-01-08', true, {e: {ritmo: '[[1,2,3]]'}}); t('ritmo fora do contrato é recusado', z.error === 'CONTEUDO', z);
  const l = base(); l.capturado = agora - 500; l.contas = [conta(1, 12, 2, '12:00', null, '13:04')]; l.itens = [item(1, 'D1', 1, 40, 0, '1051', '12:05')]; const e = envelope(l, D, {agora, completo: false}).e, o = JSON.parse(e.operacao), fora = JSON.stringify({lanc: o.lanc, ...o});
  t('partes fora de ordem são recusadas: as rotas recortam pelo começo', (await (await f('ingest', {method: 'POST', body: await assina({...e, operacao: fora})})).json()).error === 'CONTEUDO'); }

// ── a tela no banco, presa ao SHA-256 ──────────────────────────────────────────────────────────────────────────────
{ const sha = async x => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x))).toString('hex'), TELA = 'export const nova = "ção";', db2 = d1(), U = 'https://x.test/surfaces/salao-reader-v120.js'; _reiniciar(); let fora = false;
  const a2 = comSalaoGestao({fetch: async () => fora ? new Response('entre', {status: 401}) : new Response('export const antiga=1;', {headers: {'Content-Type': 'text/javascript'}})}, {quem: async () => null, telaSha: await sha(TELA), relogio: () => agora}), e2 = {ACCESS_DB: db2, READER_BRIDGE_PUBLIC_KEY: pub}, pega = async u => (await a2.fetch(new Request(u), e2, {})).text(), manda = async (b, o = {}) => a2.fetch(new Request('https://x.test/api/salao-gestao/tela', {method: 'POST', body: b, ...o}), e2, {});
  t('sem a tela no banco, a antiga continua', await pega(U) === 'export const antiga=1;'); let r = await manda(TELA + ' '); t('um espaço a mais e o texto é recusado', r.status === 400 && (await r.json()).error === 'NAO_E_ESTA' && db2.raw.prepare('SELECT COUNT(*) AS c FROM salao_gestao_tela_r1').get().c === 0);
  r = await manda('x'.repeat(400_001)); t('texto enorme é recusado', r.status === 413); r = await manda(TELA); t('o texto exato entra', r.status === 200 && (await r.json()).estado === 'GUARDADA'); t('e a tela nova passa a sair', await pega(U) === TELA); t('a antiga segue em ?antigo=1', await pega(U + '?antigo=1') === 'export const antiga=1;');
  t('mandar de novo não muda nada', (await (await manda('qualquer coisa')).json()).estado === 'JA_TEM' && db2.raw.prepare('SELECT COUNT(*) AS c FROM salao_gestao_tela_r1').get().c === 1);
  _reiniciar(); t('outra máquina da nuvem lê do banco', await pega(U) === TELA); _reiniciar(); db2.raw.exec("UPDATE salao_gestao_tela_r1 SET texto='mexeram aqui'"); t('texto mexido no banco não sai: volta a antiga', await pega(U) === 'export const antiga=1;');
  fora = true; t('sem sessão a tela nova não sai', (await a2.fetch(new Request(U), e2, {})).status === 401); _reiniciar(); }

// ── escala e reservas: lê o que o app já guarda ────────────────────────────────────────────────────────────────────
{ let v = await le('turno?dia=2027-01-10'); t('sem as tabelas: diz que não sabe, não diz zero', v.escala === null && v.reservas === null, v);
  db.raw.exec("CREATE TABLE escala_importacao_ag(importacao TEXT, area TEXT, de TEXT, ate TEXT, importado_em INTEGER); CREATE TABLE escala_ag(importacao TEXT, dia TEXT, ordem INTEGER, nome TEXT, funcao TEXT, estado TEXT, turnos TEXT); CREATE TABLE reservas_dia_r1(day TEXT, captured INTEGER, payload TEXT)");
  const imp = (i, area, em) => db.raw.prepare('INSERT INTO escala_importacao_ag VALUES(?,?,?,?,?)').run(i, area, '2027-01-01', '2027-01-31', em), esc = (i, ordem, nome, estado) => db.raw.prepare('INSERT INTO escala_ag VALUES(?,?,?,?,?,?,?)').run(i, '2027-01-10', ordem, nome, 'Garçom', estado, '[{"de":"11:00","ate":"16:00","vira_dia":false}]');
  imp('velha', 'salao', 1); imp('nova', 'salao', 2); imp('deliv', 'delivery', 3); esc('velha', 1, 'Velha', 'trabalha'); esc('nova', 2, 'Bia', 'trabalha'); esc('nova', 1, 'Ana', 'extra_previsto'); esc('nova', 3, 'Cleo', 'folga'); esc('deliv', 1, 'Outro setor', 'trabalha');
  const res = (c, a, p, j, q) => db.raw.prepare('INSERT INTO reservas_dia_r1 VALUES(?,?,?)').run('2027-01-10', c, JSON.stringify({turnos: {almoco: {reservas: a, pessoas: p}, jantar: {reservas: j, pessoas: q}}})); res(agora - 3600e3, 4, 11, 6, 19); res(agora - 60e3, 2, 5, 6, 19); res(agora + 60e3, 9, 99, 9, 99);
  v = await le('turno?dia=2027-01-10'); t('vale a escala importada por último, só quem trabalha, só do salão, na ordem', JSON.stringify(v.escala) === '[["Ana","Garçom",[["11:00","16:00"]]],["Bia","Garçom",[["11:00","16:00"]]]]', v.escala);
  t('a agenda encolhe com a hora: vale o maior número visto', JSON.stringify(v.reservas.almoco) === '[4,11]' && JSON.stringify(v.reservas.jantar) === '[6,19]', v.reservas);
  t('o que falta chegar é o que a última leitura ainda tinha; leitura do futuro não conta', JSON.stringify(v.reservas.falta) === '{"almoco":[2,5],"jantar":[6,19]}' && v.reservas.lido === agora - 60e3, v.reservas);
  t('dia sem escala nem reserva lida', (await le('turno?dia=2027-01-12')).escala === null && (await le('turno?dia=2027-01-12')).reservas === null);
  t('dia longe demais é recusado', (await f('turno?dia=2027-06-01')).status === 400);
  v = await le('escala?de=2027-01-10&ate=2027-01-12'); t('escala da semana: um dia por linha; dia sem escala vem vazio, não some', v.dias.length === 3 && v.dias[0].gente.length === 2 && v.dias[0].gente[1][0] === 'Bia' && v.dias[1].gente.length === 0, v.dias);
  t('período torto da escala é recusado', (await f('escala?de=2027-01-12&ate=2027-01-10')).status === 400 && (await f('escala?de=2027-01-01&ate=2027-01-31')).status === 400 && (await f('escala')).status === 400); perfil = 'salao'; t('escala da semana é só de dono e gerência', (await f('escala?de=2027-01-10&ate=2027-01-12')).status === 403); perfil = 'gerencia'; }
console.log(ok + '/' + n); process.exitCode = ok === n ? 0 : 1;
