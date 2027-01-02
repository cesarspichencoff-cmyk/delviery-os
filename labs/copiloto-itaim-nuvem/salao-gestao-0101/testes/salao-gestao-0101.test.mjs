// Salão · gestão (01/01/2027). node testes/salao-gestao-0101.test.mjs   (dados inventados; nenhum dado real da loja)
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {montarDia, resumir, caixaDoDia, minuto, turnoDe, categoria, pracaDe} from '../caixa/salao-gestao-regras-r1.mjs';
import {plano, envelope, diaDeTrabalho, emServico, canon} from '../caixa/salao-gestao-r1.mjs';
import {comSalaoGestao, comQuadro, operacaoOk, gestaoOk, _reiniciar} from '../nuvem/salao-gestao-0101.mjs';
let ok = 0, n = 0; const t = (nome, c, x) => {n++; if (c) ok++; else console.log('FALHA ' + nome + (x !== undefined ? ' · ' + JSON.stringify(x).slice(0, 400) : ''));};
const D = '2027-01-09', SP = (h, d = D) => Date.parse(d + 'T' + h + ':00-03:00'), T = (h, d = D) => d + 'T' + h + ':00';
// conta: venda, comanda, dia, mesa, pessoas, origem, abre, pede, paga, total, serviço, mexido, situação
const conta = (id, mesa, pes, abre, pede, paga, total = 113, serv = 13, mex = 0, sit = 'O', dia = D) => ['001|' + id, '00000' + id, dia + 'T00:00:00', mesa, pes, 'MES_PKR', T(abre, dia), pede && T(pede, dia), paga.length > 5 ? paga : T(paga, dia), total, serv, mex, sit];
const produtos = [['P1', 'TEMAKI TESTE', 'BALCAOSUSHI2', 'DELIVERY SUSHI 2'], ['P2', 'AGUA TESTE - UN', 'BAR', ''], ['P3', 'SUSHI TESTE', 'BALCAOSUSHI1', 'DELIVERY SUSHI 1'], ['P4', 'DOCE <b>TESTE</b>', 'COZINHA', ''], ['P5', 'COMB TESTE 2 P', 'BALCAOSUSHI1', ''], ['P6', 'GARRAFA TESTE', 'BAR', ''], ['P7', 'SEM IMPRESSORA', '', '']];
const base = () => ({schema: 'tata.salao.linhas.v1', contas: [], itens: [], pedidos: [], cancelados: [], retirados: [], abertas: [], itens_abertos: [], produtos, motivos: [['03', '90', 'CORTESIA CLIENTE'], ['03', '98', 'FUNCIONARIO 50%'], ['02', '01', 'ERRO DE PEDIDO']], dias_com_venda: [[D + 'T00:00:00']], capturado: SP('15:00')});

// ── regras ─────────────────────────────────────────────────────────────────────────────────────────────────────────
{ const l = base();
  l.contas = [conta(1, 12, 2, '12:00', '13:00', '13:04'), conta(2, 102, 1, '12:30', null, '12:40', 10, 0), conta(3, 5, 4, '20:00', '21:30', T('00:20', '2027-01-10')), conta(4, 7, 2, '20:00', null, '20:10', 0, 0, 0, 'C')];
  l.itens = [['001|1', 'P1', 2, 30, 0, ''], ['001|1', 'P2', 1, 10, 0, ''], ['001|2', 'P2', 1, 10, 5, '98'], ['001|3', 'P3', 3, 30, 90, '90'], ['001|3', 'P7', 1, 8, 8, ''], ['001|3', 'P2', 1, 10, 10, '?'], ['001|3', 'P4', 1, 12, 0, '']];
  l.pedidos = [['000001', 'P1', 1, T('12:01')], ['000001', 'P1', 2, T('12:40')], ['000001', 'P2', 1, T('12:01')], ['000002', 'P2', 1, T('12:31')], ['000003', 'P3', 3, T('20:02')], ['000003', 'P7', 1, T('23:10')], ['000003', 'P2', 1, T('23:10')], ['000003', 'P4', 1, T('23:10')]];
  l.cancelados = [['001|1', 'P1', 1, 30, T('12:58'), '01', 0], ['001|1', 'P2', 1, 10, T('12:10'), '?', 1]];
  const {operacao: o, gestao: g} = montarDia(l, D), r = resumir(o), c = caixaDoDia(o, g);
  t('conta anulada não vira mesa', o.contas.length === 3 && g.anuladas === 1, o.contas);
  t('mesa física e conta sem mesa ficam separadas', r.a.m === 1 && r.a.p === 2 && r.j.m === 1 && r.j.p === 4 && r.s.m === 1 && r.s.p === 1, r);
  t('pagamento depois da meia-noite continua no mesmo dia', o.contas.find(x => x[1] === 5)[5] === 1460, o.contas);
  t('item cancelado não conta: 3 lançados, 2 vendidos, pela hora do pedido', o.fluxo['2'][4] === 1 && o.fluxo['2'][5] === 1, o.fluxo['2']);
  t('17h separa almoço e jantar; depois das 23h é jantar, não "outros"', turnoDe(1019) === 'almoco' && turnoDe(1020) === 'jantar' && turnoDe(1390) === 'jantar' && o.produtos.find(p => p[0] === 'P7')[4] === 1);
  t('conta sem mesa não entra no ritmo das praças', o.fluxo.B.reduce((s, v) => s + v, 0) === 2, o.fluxo.B);
  t('produto sem impressora fica em "?" e não some', o.fluxo['?'].reduce((s, v) => s + v, 0) === 1);
  t('ocupação: 1 mesa até as 13h04, nenhuma às 13h30', r.o[5] === 1 && r.o[6] === 1 && r.o[7] === 0 && r.o[10] === 0, r.o);
  t('pico diz quantas mesas e a hora', r.pico[0] === 1 && r.pico[1] === 720, r.pico);
  t('tempo na mesa e da conta ao pagamento', r.a.t === 64 && r.a.e === 4, r.a);
  t('chegada por meia hora', r.n[4] === 2 && r.n[20] === 4, r.n);
  t('nome do produto sem marcação', o.produtos.some(p => p[1] === 'DOCE bTESTE/b') && o.produtos.every(p => !/[<>]/.test(p[1])), o.produtos);
  t('desconto só de linha com valor; motivo por código', g.descontos.length === 4 && g.descontos.map(d => d[8]).sort().join() === ',90,98,?', g.descontos);
  t('só vai o rótulo do motivo usado', JSON.stringify(Object.keys(g.motivos).sort()) === '["0201","0390","0398"]', g.motivos);
  t('cancelado: minutos até o pagamento e supervisor', g.cancelados[0][8] === 0 && g.cancelados[0][9] === 6 && g.cancelados[1][8] === 1, g.cancelados);
  t('caixa separa mesa e conta sem mesa', c.total === 236 && c.mesas.total === 226 && c.desconto === 113 && c.mesas.desconto === 108, c);
  t('por categoria: equipe fora da mesa, cortesia na mesa', c.cat.equipe[2] === 1 && c.cat.equipe[3] === 5 && c.cat.cortesia[0] === 1 && c.cat.cortesia[1] === 90 && c.cat.sem[1] === 8 && c.cat.fora[1] === 10, c.cat);
  t('o que sai passa no contrato da nuvem', operacaoOk(o) && gestaoOk(g)); }
{ const l = base(); l.contas = [conta(1, 12, 2, '12:00', '13:00', '13:04', 50, 5)]; l.itens = [['001|1', 'P5', 1, 45, 0, '']];
  l.retirados = [['001|1', 'P6', 1, 170], ['001|1', 'P5', 2, 130]];
  const g = montarDia(l, D).gestao; t('tirado caro que não ficou na conta pede olhar; combinado trocado não é "caro"', g.retirados.n === 2 && g.retirados.olhar.length === 1 && g.retirados.olhar[0][5] === 'caro+triplo', g.retirados);
  l.retirados = [['001|1', 'P5', 1, 130]]; l.contas[0][9] = 300; t('troca de combinado não pede olhar', montarDia(l, D).gestao.retirados.olhar.length === 0);
  l.itens = [['001|1', 'P6', 1, 170, 0, '']]; l.retirados = [['001|1', 'P6', 1, 170]]; t('garrafa lançada duas vezes, uma ficou na conta: não pede olhar', montarDia(l, D).gestao.retirados.olhar.length === 0);
  l.itens = [['001|1', 'P1', 1, 30, 0, '']]; l.retirados = [['001|1', 'P5', 1, 130]]; t('combinado tirado e trocado por outro prato: não pede olhar', montarDia(l, D).gestao.retirados.olhar.length === 0); }
{ const l = base(); l.abertas = [['000009', 8, 3, T('14:00'), T('14:50')], ['000010', 100, 1, T('19:00', '2027-01-07'), null], ['000011', 101, 1, T('14:30'), null], ['000012', 3, 2, T('11:00'), null]];
  l.itens_abertos = [['000009', 'P1', 2, 30, 0, T('14:05')], ['000010', 'P5', 1, 220, 0, T('19:05', '2027-01-07')], ['000011', 'P2', 1, 10, 5, T('14:31')]];
  const {operacao: o, gestao: g} = montarDia(l, D, {agora: SP('15:00'), hoje: true});
  t('aberta de hoje entra com a hora da conta pedida', o.abertas.length === 3 && o.abertas.find(a => a[1] === 8)[4] === 890, o.abertas);
  t('sem cobrar: só com pedido e há mais de 3 h', g.semCobrar.length === 1 && g.semCobrar[0][1] === 100 && g.semCobrar[0][3] === '2027-01-07 19:00' && g.semCobrar[0][5] === 220, g.semCobrar);
  t('pedidos da mesa aberta viajam junto', o.pedidos.filter(p => p[0] === '9').length === 1 && o.pedidos[0][1] === 845, o.pedidos);
  const r = resumir(o, {ate: 900}); t('mesa aberta ocupa até agora, não até o fim da noite', r.o[9] === 2 && r.o[20] === 0, r.o);
  t('dia fechado não lista conta aberta', montarDia(l, D, {agora: SP('15:00')}).operacao.abertas.length === 0);
  t('contrato aceita dia em curso', operacaoOk(o) && gestaoOk(g)); }
t('categoria por código e por nome novo', categoria('90') === 'cortesia' && categoria('') === 'sem' && categoria('?') === 'fora' && categoria('77', 'PERMUTA NOVA') === 'permuta' && categoria('76', 'COISA') === 'outros');
t('praça pela impressora', pracaDe('BAR', '') === 'B' && pracaDe('DELIVERY SUSHI 1', 'COZINHA') === 'C' && pracaDe('', '') === '');
t('minuto cruza a meia-noite', minuto('2027-01-10T00:05:00', D) === 1445 && minuto(null, D) === null);

// ── coletor ────────────────────────────────────────────────────────────────────────────────────────────────────────
t('até as 5h ainda é a noite anterior', diaDeTrabalho(SP('04:59')) === '2027-01-08' && diaDeTrabalho(SP('05:00')) === D);
t('em serviço das 10h30 à 01h30', emServico(SP('10:30')) && emServico(SP('01:29')) && !emServico(SP('01:30')) && !emServico(SP('10:29')));
{ const p = plano(SP('12:00'), {'2027-01-08': {completo: 1}, '2027-01-07': {desistiu: 1}, '2027-01-06': {completo: 0}}); t('fecha só os dias que faltam', p.vivo && p.hoje === D && p.fechar.join() === '2027-01-03,2027-01-04,2027-01-05,2027-01-06', p); }
t('de madrugada, com tudo fechado, não faz nada', (() => {const p = plano(SP('03:00'), Object.fromEntries([2, 3, 4, 5, 6, 7].map(k => ['2027-01-0' + k, {completo: 1}]))); return !p.vivo && p.fechar.length === 0;})());
{ const l = base(); l.contas = [conta(1, 12, 2, '12:00', '13:00', '13:04')]; l.itens = [['001|1', 'P1', 1, 30, 0, '']];
  const x = envelope(l, D, {agora: SP('15:00'), completo: true}); t('envelope tem as partes como texto', x.estado === 'MONTADO' && typeof x.e.operacao === 'string' && x.e.completo === 1 && x.e.operacao.startsWith('{"contas":[') && x.e.operacao.includes('],"abertas":['));
  t('dia zerado com dia mais antigo ainda no banco = casa sem movimento', envelope({...base(), dias_com_venda: [['2027-01-05T00:00:00']]}, '2027-01-07', {agora: SP('15:00'), completo: true}).estado === 'MONTADO');
  t('dia zerado sem nada mais antigo = não sabe, não envia', envelope({...base(), dias_com_venda: [['2027-01-08T00:00:00']]}, '2027-01-07', {agora: SP('15:00'), completo: true}).estado === 'SEM_COMO_SABER');
  t('dia que encolheu não é enviado', /^ENCOLHEU/.test(envelope(l, D, {agora: SP('15:00'), completo: true, antes: {contas: 40}}).estado)); }

// ── nuvem ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function d1() {const s = new DatabaseSync(':memory:'), faz = (sql, a) => ({async run() {return {meta: {changes: Number(s.prepare(sql).run(...a).changes)}};}, async first() {return s.prepare(sql).get(...a) ?? null;}, async all() {return {results: s.prepare(sql).all(...a)};}}); return {raw: s, prepare: sql => ({...faz(sql, []), bind: (...a) => faz(sql, a)})};}
const par = await crypto.subtle.generateKey({name: 'Ed25519'}, true, ['sign', 'verify']), pub = Buffer.from(await crypto.subtle.exportKey('raw', par.publicKey)).toString('hex'), hex = b => Buffer.from(b).toString('hex');
const assina = async e => canon({envelope: e, signature: hex(await crypto.subtle.sign('Ed25519', par.privateKey, new TextEncoder().encode(canon(e))))});
const perfis = {dono: ['salao', 'gestao'], gerencia: ['salao', 'gestao'], salao: ['salao'], bar: [], lideranca: ['salao', 'gestao']};
const nova = ({agora = SP('15:00'), perfil = 'dono', db = d1(), baseR} = {}) => {_reiniciar(); const s = {agora, perfil, db, tocouBase: 0}; s.app = comSalaoGestao({async fetch(req) {s.tocouBase++; return baseR ? baseR(req) : new Response('export const antiga=1;', {headers: {'Content-Type': 'text/javascript', ETag: 'x'}});}}, {quem: async () => {if (s.perfil === 'quebra') throw Error('x'); return s.perfil ? {perfil: s.perfil, username: s.perfil + '1', mods: new Set(perfis[s.perfil])} : null;}, tela: 'export const nova=1;', relogio: () => s.agora}); s.env = {ACCESS_DB: db, READER_BRIDGE_PUBLIC_KEY: pub}; s.f = (p, o = {}) => s.app.fetch(new Request('https://x.test' + p, o), s.env, {}); s.envia = async (e, o = {}) => s.f('/api/salao-gestao/ingest', {method: 'POST', body: await assina(e), ...o}); return s;};
const pacote = (o = {}) => {const l = base(); l.capturado = o.cap ?? SP('14:59'); l.contas = Array.from({length: o.n ?? 2}, (_, i) => conta(i + 1, i + 1, 2, '12:00', '13:00', '13:04')); l.itens = l.contas.map(c => [c[0], 'P1', 1, 30, 30, '90']); return {...envelope(l, o.dia ?? D, {agora: o.agora ?? SP('15:00'), completo: o.completo ?? false}).e, ...o.e};};
{ const s = nova(); let r = await s.envia(pacote()); const z = await r.json();
  t('dia assinado entra', r.status === 200 && z.accepted && z.estado === 'GRAVADO', z);
  const p = pacote(), bruto = JSON.parse(await assina(p)); bruto.envelope.completo = 1; r = await s.f('/api/salao-gestao/ingest', {method: 'POST', body: canon(bruto)}); t('mudou uma letra, assinatura não vale', r.status === 403);
  r = await s.envia(pacote({agora: SP('14:58')})); t('envelope de mais de 1 min é recusado', r.status === 400 && (await r.json()).error === 'RELOGIO');
  r = await s.envia(pacote({e: {dia: '2027-01-10'}})); t('dia no futuro é recusado', r.status === 400);
  r = await s.envia(pacote({e: {operacao: '{"contas":[["x",1]],"abertas":[]}'}})); t('conteúdo fora do contrato é recusado', r.status === 400 && (await r.json()).error === 'CONTEUDO');
  const g = JSON.parse(pacote().gestao); g.descontos[0][8] = 'JOSE DA SILVA'; r = await s.envia(pacote({e: {gestao: JSON.stringify(g)}})); t('texto livre no lugar do código do motivo não passa', r.status === 400);
  t('quem chegou com GET no ingest recebe 405', (await s.f('/api/salao-gestao/ingest')).status === 405); }
{ const s = nova(), st = async e => (await (await s.envia(e)).json()).estado, qtd = () => JSON.parse(s.db.raw.prepare('SELECT operacao FROM salao_gestao_dia_r1 WHERE dia=?').get(D).operacao).contas.length;
  await s.envia(pacote({n: 2, cap: SP('14:58')})); t('leitura mais nova cobre a velha', await st(pacote({n: 3, cap: SP('14:59')})) === 'GRAVADO' && qtd() === 3);
  t('leitura velha não cobre a nova', await st(pacote({n: 9, cap: SP('14:50')})) === 'MANTIDO' && qtd() === 3);
  s.agora = SP('06:00', '2027-01-10'); const f = o => pacote({agora: s.agora, completo: true, cap: SP('05:59', '2027-01-10'), ...o});
  t('fechamento cobre o parcial', await st(f({n: 4})) === 'GRAVADO' && qtd() === 4);
  t('parcial não cobre o fechado', await st(pacote({agora: s.agora, n: 1, cap: SP('06:00', '2027-01-10')})) === 'MANTIDO' && qtd() === 4);
  t('dia vazio não apaga dia com movimento', await st(f({n: 0, cap: SP('06:00', '2027-01-10')})) === 'MANTIDO' && qtd() === 4);
  t('história não cobre o que veio do caixa', await st(f({n: 7, cap: SP('06:00', '2027-01-10'), e: {origem: 'historia'}})) === 'MANTIDO' && qtd() === 4); }
{ const s = nova(); await s.envia(pacote()); const txt = async p => (await s.f(p)).text();
  s.perfil = null; t('sem sessão: 401 em tudo', (await Promise.all(['dia', 'dias', 'descontos'].map(async p => (await s.f('/api/salao-gestao/' + p)).status))).every(x => x === 401));
  s.perfil = 'bar'; t('sem o módulo Salão: 403', (await s.f('/api/salao-gestao/dia')).status === 403);
  s.perfil = 'quebra'; t('acesso fora do ar: 503, nunca libera', (await s.f('/api/salao-gestao/dia')).status === 503);
  s.perfil = 'salao'; let v = await txt('/api/salao-gestao/dia'); const j = JSON.parse(v); t('estação do salão vê mesas e nenhum R$', j.tem && j.operacao.contas.length === 2 && !('gestao' in j) && !('caixa' in j) && j.ve_valores === false && !/113|descontos/.test(v), v.slice(0, 300));
  v = JSON.parse(await txt('/api/salao-gestao/dias')); t('resumo dos dias sem R$ para a estação', v.dias.length === 1 && !('x' in v.dias[0]));
  t('descontos é só de dono e gerência', (await s.f('/api/salao-gestao/descontos')).status === 403);
  s.perfil = 'gerencia'; v = JSON.parse(await txt('/api/salao-gestao/dia')); t('gerência vê R$', v.ve_valores && v.caixa.total === 226 && v.gestao.descontos.length === 2, v.caixa);
  v = JSON.parse(await txt('/api/salao-gestao/descontos?de=2027-01-08&ate=' + D)); t('descontos do período: contas recortadas certas', v.dias.length === 1 && v.dias[0].operacao.contas.length === 2 && !('fluxo' in v.dias[0].operacao) && v.desde === D, v);
  v = JSON.parse(await txt('/api/salao-gestao/dia?dia=2027-01-02')); t('dia sem leitura diz que não tem, não diz zero', v.tem === false && v.operacao === null && v.resumo === null, v);
  t('período torto é recusado', (await s.f('/api/salao-gestao/descontos?de=2027-01-09&ate=2027-01-01')).status === 400 && (await s.f('/api/salao-gestao/dia?dia=2027-02-31')).status === 400 && (await s.f('/api/salao-gestao/dias?n=9999')).status === 400);
  t('pedido vindo de outro site é recusado', (await s.f('/api/salao-gestao/dia', {headers: {'Sec-Fetch-Site': 'cross-site'}})).status === 403);
  const pos = (b, h = {}) => s.f('/api/salao-gestao/conferir', {method: 'POST', headers: {'Content-Type': 'application/json', Origin: 'https://x.test', ...h}, body: JSON.stringify(b)}), caso = {dia: D, chave: 'd|1|90', situacao: 'conferido', valor: 30, autorizou: ' Fulano <b>\n', nota: ''};
  let r = await pos(caso); v = await r.json(); t('conferir grava quem, quando e quem autorizou', r.status === 200 && v.conferencia.por === 'gerencia1' && v.conferencia.autorizou === 'Fulano b' && v.conferencia.nota === null, v);
  await pos({...caso, situacao: 'perguntar'}); t('conferir só acrescenta: duas linhas, vale a última', s.db.raw.prepare('SELECT COUNT(*) AS c FROM salao_gestao_conf_r1').get().c === 2 && JSON.parse(await txt('/api/salao-gestao/dia')).conferencias[0].situacao === 'perguntar');
  t('conferir sem origem do próprio site é recusado', (await pos(caso, {Origin: 'https://outro.test'})).status === 403);
  t('conferir sem dizer a origem é recusado', (await s.f('/api/salao-gestao/conferir', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(caso)})).status === 403);
  t('chave inventada é recusada', (await pos({...caso, chave: "d|1|90' OR 1=1"})).status === 400 && (await pos({...caso, situacao: 'apagar'})).status === 400 && (await pos({...caso, valor: -1})).status === 400);
  t('conferir dia sem leitura: 404', (await pos({...caso, dia: '2027-01-02'})).status === 404);
  s.perfil = 'salao'; t('estação não confere', (await pos(caso)).status === 403);
  // Descontos e cortesias são da Gestão: valem o perfil e o módulo Gestão, não o módulo Salão.
  const so = async (perfil, mods, p = 'descontos') => {const era = perfis[perfil]; perfis[perfil] = mods; s.perfil = perfil; const r = p === 'conferir' ? await pos(caso) : await s.f('/api/salao-gestao/' + p), e = r.status === 200 ? '' : (await r.json()).error; perfis[perfil] = era; return r.status + e;};
  t('gerência sem o módulo Gestão não vê nem confere descontos', await so('gerencia', ['salao']) === '403MODULO' && await so('gerencia', ['salao'], 'conferir') === '403MODULO');
  t('gerência com Gestão e sem Salão vê e confere descontos', await so('gerencia', ['gestao']) === '200' && await so('gerencia', ['gestao'], 'conferir') === '200' && await so('gerencia', ['gestao'], 'dia') === '403MODULO');
  t('módulo Gestão sozinho não basta: precisa ser dono ou gerência', await so('lideranca', ['salao', 'gestao']) === '403GERENCIA' && await so('lideranca', ['salao', 'gestao'], 'conferir') === '403GERENCIA'); }
{ const s = nova(); let r = await s.f('/surfaces/salao-reader-v120.js'); t('tela nova entra no lugar', (await r.text()) === 'export const nova=1;' && r.headers.get('etag') === null && r.headers.get('x-tata-salao') === 'gestao-0101');
  t('a antiga segue em ?antigo=1', (await (await s.f('/surfaces/salao-reader-v120.js?antigo=1')).text()) === 'export const antiga=1;');
  s.env.SALAO_GESTAO = '0'; t('desligar devolve a tela antiga e fecha as rotas novas', (await (await s.f('/surfaces/salao-reader-v120.js')).text()) === 'export const antiga=1;' && (await s.f('/api/salao-gestao/dia')).status === 404);
  const fechada = nova({baseR: () => new Response('entre', {status: 401})}); r = await fechada.f('/surfaces/salao-reader-v120.js'); t('sem sessão a tela nova não sai', r.status === 401 && (await r.text()) === 'entre');
  const s2 = nova(); r = await s2.f('/api/operacao-real'); t('o resto passa direto', s2.tocouBase === 1 && r.status === 200);
  const s3 = nova({db: {prepare() {throw Error('fora');}}}); t('banco fora: 503 só nas rotas novas', (await s3.f('/api/salao-gestao/dia')).status === 503 && (await s3.f('/operacao-real')).status === 200); }
// ── o quadro de descontos dentro da Gestão ─────────────────────────────────────────────────────────────────────────
{ const H = '/surfaces/management-hub-r19.js', orig = fs.readFileSync(new URL('../../assets/surfaces/management-hub-r19.js', import.meta.url), 'utf8'), js = x => new Response(x, {headers: {'Content-Type': 'text/javascript', ETag: 'x', 'Content-Length': String(x.length)}}), doHub = q => js(new URL(q.url).pathname === H ? orig : 'export const antiga=1;');
  const s = nova({baseR: doHub}), r = await s.f(H), txt = await r.text(); t('a Gestão sai com o quadro, sem etiqueta nem tamanho do arquivo velho', r.status === 200 && /tataDescontosNaGestao/.test(txt) && r.headers.get('etag') === null && r.headers.get('content-length') === null && /no-store/.test(r.headers.get('cache-control')), txt.slice(0, 80));
  s.env.SALAO_GESTAO = '0'; t('desligar devolve a Gestão original', (await (await s.f(H)).text()) === orig); const fechada = nova({baseR: () => new Response('entre', {status: 401})}), rf = await fechada.f(H); t('sem sessão a Gestão não sai', rf.status === 401 && (await rf.text()) === 'entre');
  for (const [nome, x] of [['sem a função', 'export const antiga=1;'], ['com a função duas vezes', orig + orig], ['já com o quadro', comQuadro(orig)]]) t('arquivo da Gestão ' + nome + ': sai sem mudança, o aplicativo abre igual', (await (await nova({baseR: () => js(x)}).f(H)).text()) === x);
  // Aparelho que guardou o arquivo antigo pergunta "mudou?": a resposta não pode ser "não mudou".
  const velho = nova({baseR: q => q.headers.has('if-none-match') || q.headers.has('if-modified-since') ? new Response(null, {status: 304}) : doHub(q)}), pergunta = {headers: {'If-None-Match': '"x"', 'If-Modified-Since': 'Thu, 01 Jan 2026 00:00:00 GMT'}};
  t('aparelho com a versão antiga guardada recebe a nova', (await (await velho.f('/surfaces/salao-reader-v120.js', pergunta)).text()) === 'export const nova=1;' && /tataDescontosNaGestao/.test(await (await velho.f(H, pergunta)).text()) && (await velho.f('/outro.js', pergunta)).status === 304);
  // O módulo servido, carregado de verdade, ao lado do original.
  const data = x => 'data:text/javascript;base64,' + Buffer.from(x).toString('base64'), A = await import(data(orig)), B = await import(data(txt));
  delete globalThis.tataDescontosNaGestao; t('sem a tela nova, a Gestão sai idêntica', ['gestao', 'operacao', 'tvs', 'etiquetas'].every(a => A.managementHub(null, a) === B.managementHub(null, a)) && A.managementHub() === B.managementHub());
  globalThis.tataDescontosNaGestao = () => '<i>Q</i>'; t('com ela, o quadro vem logo abaixo do título', B.managementHub(null, 'gestao') === A.managementHub(null, 'gestao').replace('</h2>', '</h2><i>Q</i>') && B.managementHub() !== A.managementHub()); t('só a Gestão ganha o quadro', ['operacao', 'tvs', 'etiquetas'].every(a => A.managementHub(null, a) === B.managementHub(null, a)));
  globalThis.tataDescontosNaGestao = () => {throw Error('x');}; t('quadro com defeito não derruba a Gestão', B.managementHub(null, 'gestao') === A.managementHub(null, 'gestao')); delete globalThis.tataDescontosNaGestao;
  t('o resto que a Gestão entrega continua lá', Object.keys(A).sort().join() === Object.keys(B).sort().join() && A.TATA_OS === B.TATA_OS, [Object.keys(A), Object.keys(B)]); }
console.log(ok + '/' + n); process.exitCode = ok === n ? 0 : 1;
