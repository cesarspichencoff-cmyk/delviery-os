// 09/12-af — "Hoje na casa" e Avisos da gerência (servidor/casa-af.mjs + assets/surfaces/mural-avisos.js).
// node qa/casa-af.test.mjs. Sem rede: House e TATÁ Avaliação por fetch falso; D1 por node:sqlite com o MESMO esquema.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CA = await import(pathToFileURL(path.join(raiz, 'servidor', 'casa-af.mjs')).href);
const M = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(raiz, 'assets', 'surfaces', 'mural-avisos.js'), 'utf8')));
let ok = 0, falhas = 0; const t = (nome, c, extra) => { if (c) ok++; else { falhas++; console.log('FALHA ' + nome + (extra === undefined ? '' : ' · ' + JSON.stringify(extra).slice(0, 300))); } };
const novoDB = () => { const db = new DatabaseSync(':memory:'); db.exec(CA.schemaCasa); const st = (sql, a = []) => ({ bind: (...x) => st(sql, x), first: async () => db.prepare(sql).get(...a) ?? null, all: async () => ({ results: db.prepare(sql).all(...a).map(r => ({ ...r })) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...a).changes) } }) }); return { db, D1: { prepare: s => st(s) } }; };
const lanca = f => { try { f(); return false; } catch { return true; } };

// ── esquema: avisos só se retiram; cardápio só se acrescenta ──
{
  const { db } = novoDB();
  const objs = db.prepare("SELECT name FROM sqlite_master WHERE name LIKE '%_af%' OR name LIKE '%_ag%' ORDER BY name").all().map(r => r.name).filter(n => !n.startsWith('sqlite_'));
  t('esquema cria exatamente os objetos de OBJETOS_CASA', objs.join() === [...CA.OBJETOS_CASA].sort().join(), objs);
  const ins = (id, extra = {}) => db.prepare('INSERT INTO avisos_af(id,titulo,texto,prioridade,telas,inicio,fim,criado_por,criado_em) VALUES(?,?,?,?,?,?,?,?,?)').run(id, extra.titulo ?? 'Teste', '', extra.prioridade ?? 'normal', extra.telas ?? '["delivery"]', 1000, extra.fim ?? null, 'cesar', 1000);
  ins('a'.repeat(32));
  t('aviso: DELETE recusado', lanca(() => db.prepare('DELETE FROM avisos_af').run()));
  t('aviso: trocar o título recusado', lanca(() => db.prepare("UPDATE avisos_af SET titulo='Outro'").run()));
  t('aviso: retirar sem dizer quem recusado', lanca(() => db.prepare('UPDATE avisos_af SET retirado_em=5').run()));
  t('aviso: retirar com quem e quando passa', !lanca(() => db.prepare("UPDATE avisos_af SET retirado_em=5,retirado_por='cesar'").run()));
  t('aviso: retirar de novo (ou desfazer) recusado', lanca(() => db.prepare("UPDATE avisos_af SET retirado_em=9,retirado_por='x'").run()) && lanca(() => db.prepare('UPDATE avisos_af SET retirado_em=NULL,retirado_por=NULL').run()));
  t('aviso: prioridade fora de normal/alta recusada', lanca(() => ins('b'.repeat(32), { prioridade: 'urgente' })));
  t('aviso: sem tela, ou mais de 5, recusado', lanca(() => ins('c'.repeat(32), { telas: '[]' })) && lanca(() => ins('d'.repeat(32), { telas: '["a","b","c","d","e","f"]' })));
  t('aviso: fim antes do início recusado', lanca(() => ins('e'.repeat(32), { fim: 500 })));
  t('aviso: título de 1 letra recusado', lanca(() => ins('f'.repeat(32), { titulo: 'x' })));
  db.prepare('INSERT INTO cardapio_house_af(semana,hash,dias,etapa,visto_em) VALUES(?,?,?,?,?)').run('2026-S50', '0'.repeat(64), '[]', null, 1);
  t('cardápio: UPDATE e DELETE recusados', lanca(() => db.prepare("UPDATE cardapio_house_af SET dias='x'").run()) && lanca(() => db.prepare('DELETE FROM cardapio_house_af').run()));
  t('cardápio: semana fora do formato recusada', lanca(() => db.prepare('INSERT INTO cardapio_house_af VALUES(?,?,?,?,?)').run('2026-50', '1'.repeat(64), '[]', null, 1)));
}

// ── datas: o dia civil e a semana ISO de São Paulo (a conta do House) ──
{
  const s = CA.semanaDe(Date.parse('2026-12-09T15:00:00Z'));
  t('09/12/2026 → 2026-S50, quarta (idx 2), segunda 07/12', s.semana === '2026-S50' && s.idx === 2 && s.segunda === '2026-12-07' && s.data === '2026-12-09', s);
  const dom = CA.semanaDe(Date.parse('2026-12-14T02:30:00Z'));
  t('domingo 23h30 em São Paulo (já segunda em UTC) segue domingo da S50', dom.semana === '2026-S50' && dom.idx === 6 && dom.data === '2026-12-13', dom);
  t('01/01/2027 (sexta) é a S53 de 2026', CA.semanaDe(Date.parse('2027-01-01T15:00:00Z')).semana === '2026-S53');
  t('04/01/2027 (segunda) é a S01 de 2027', CA.semanaDe(Date.parse('2027-01-04T15:00:00Z')).semana === '2027-S01');
  t('horaLocal: campo do formulário em hora de São Paulo', CA.horaLocal('2026-12-09T19:30') === Date.parse('2026-12-09T22:30:00Z') && CA.horaLocal('2026-12-09 19:30') === null && CA.horaLocal(undefined) === null && CA.horaLocal('2026-13-40T99:99') === null);
}

// ── cardápio: só os pratos; mudanças entre versões; nada além do House ──
const semana = (pref = '') => Array.from({ length: 7 }, (_, i) => ({ principal: pref + 'Prato ' + i, guarnicao: 'Guarn ' + i, guarnicaoFixa: 'Arroz e Feijão', salada: 'Salada ' + i, sobremesa: 'Fruta', pessoas: 80, custo: 1234.5, responsavel: 'Fulana de Tal', telefone: '11999990000' }));
{
  const n = CA.normalizarDias(semana());
  t('normalizarDias: só os cinco campos de prato (sem pessoas, custo, responsável, telefone)', n.every(d => Object.keys(d).join() === 'principal,guarnicao,guarnicaoFixa,salada,sobremesa'), Object.keys(n[0]));
  t('normalizarDias: formato errado → null', CA.normalizarDias(semana().slice(0, 6)) === null && CA.normalizarDias(null) === null && CA.normalizarDias({}) === null);
  t('normalizarDias: corta texto e espaços', CA.normalizarDias(Array(7).fill({ principal: '  a   b ' + 'x'.repeat(300) }))[0].principal.length === 120 && CA.normalizarDias(Array(7).fill({ principal: '  a   b ' }))[0].principal === 'a b');
  const m = CA.mudancas(CA.normalizarDias(semana()), CA.normalizarDias(semana().map((d, i) => i === 3 ? { ...d, principal: 'Feijoada' } : d)));
  t('mudancas: aponta dia, campo, antes e depois', m.length === 1 && m[0].dia === 3 && m[0].campo === 'principal' && m[0].antes === 'Prato 3' && m[0].depois === 'Feijoada', m);
}
const CHAVE = 'chave-falsa-de-teste-' + 'x'.repeat(40);
function houseFalso(estado) {
  const pedidos = [];
  const f = async (u, o) => {
    pedidos.push({ u, o });
    if (estado.cai) throw Error('rede');
    if (estado.status && estado.status !== 200) return new Response('x', { status: estado.status });
    return Response.json(Object.entries(estado.semanas).map(([s, dias]) => ({ chave: 'semana.' + s, dias, etapa: estado.etapa ?? 'rascunho', atualizado_em: '2026-12-09T12:15:00Z' })));
  };
  return { f, pedidos };
}
{
  let agora = Date.parse('2026-12-09T15:00:00Z');
  const { D1 } = novoDB(), est = { semanas: { '2026-S50': semana(), '2026-S51': semana('Próx ') } }, h = houseFalso(est);
  const sem = await CA.criarCardapio({ fetch: h.f, agora: () => agora })({ ACCESS_DB: D1 });
  t('sem a leitura configurada: indisponível, e o House nem é chamado', sem.estado === 'indisponivel' && sem.motivo === 'SEM_LEITURA_CONFIGURADA' && h.pedidos.length === 0, sem);
  const cardapio = CA.criarCardapio({ fetch: h.f, agora: () => agora }), env = { HOUSE_LEITURA: CHAVE, ACCESS_DB: D1 };
  const c = await cardapio(env);
  t('lê hoje (quarta) e a semana inteira com as datas certas', c.estado === 'ok' && c.hoje.principal === 'Prato 2' && c.hoje.dia === 'Quarta' && c.dias[0].data === '2026-12-07' && c.dias[6].data === '2026-12-13' && c.dias[2].hoje && c.proxima?.semana === '2026-S51' && c.proxima.dias[0].principal === 'Próx Prato 0', c.hoje);
  t('etapa do House com rótulo humano; sincronização com a hora do House', c.etapa === 'rascunho' && c.etapa_rotulo === 'Em planejamento no House' && c.sincronizado_em === Date.parse('2026-12-09T12:15:00Z'));
  t('primeira leitura: sem mudanças (nada para comparar)', Array.isArray(c.mudancas) && c.mudancas.length === 0 && c.mudou_em === null);
  const p = h.pedidos[0];
  t('pedido ao House: GET só de leitura, só dias/etapa/atualizado_em, das duas semanas', !p.o.method && p.u.startsWith(CA.HOUSE_REST + '?select=chave,dias:valor-%3Edias'.replace('%3E', '>')) && /chave=in\.\(semana\.2026-S50,semana\.2026-S51\)/.test(p.u) && !/select=\*/.test(p.u), p.u);
  const sai = JSON.stringify(c);
  t('a chave nunca sai na resposta; nada de pessoas, custo, responsável ou telefone', !sai.includes(CHAVE) && !/pessoas|custo|Fulana|1199999/.test(sai));
  agora += 60000; est.semanas['2026-S50'] = semana().map((d, i) => i === 4 ? { ...d, principal: 'Peixe assado' } : d);
  const cache = await cardapio(env);
  t('cache de 5 minutos: um minuto depois não chama o House de novo', h.pedidos.length === 1 && cache.hoje.principal === 'Prato 2');
  agora += 5 * 60000;
  const c2 = await cardapio(env);
  t('o House mudou a sexta: a Central mostra o que mudou e quando viu', c2.mudancas?.length === 1 && c2.mudancas[0].dia === 4 && c2.mudancas[0].depois === 'Peixe assado' && c2.mudou_em === agora, c2.mudancas);
  t('as duas versões ficaram guardadas (só acréscimo)', D1 && (await D1.prepare('SELECT count(*) n FROM cardapio_house_af').first()).n === 2);
  est.semanas['2026-S50'] = Array(7).fill({ principal: '', guarnicao: '' }); agora += 6 * 60000;
  t('semana vazia no House: sem_cardapio (nunca um prato velho)', (await cardapio(env)).estado === 'sem_cardapio');
  est.cai = true; agora += 6 * 60000;
  const caiu = await cardapio(env);
  t('House fora do ar: indisponível, sem prato de cache velho', caiu.estado === 'indisponivel' && caiu.motivo === 'HOUSE_SEM_RESPOSTA' && !caiu.hoje);
  delete est.cai; est.status = 401; agora += 6 * 60000;
  t('House recusa a chave: indisponível com o código', (await cardapio(env)).motivo === 'HOUSE_401');
}

// ── TATÁ Avaliação: só números ──
{
  const rev = [{ name: 'Maria Cliente', text: 'Adorei o sushi do João', rating: 5, channel: 'iFood', phone: '11988887777' }, { name: 'Pedro', text: 'ok', rating: 4, channel: 'Salao' }, { name: 'X', text: 'y', rating: 'abc', channel: 'Salao' }];
  const f = async u => u.endsWith('weeks.json') ? Response.json([{ unit: 'itaim', id: '2026-11-15_2026-11-21', period: { start: '2026-11-15', end: '2026-11-21' } }, { unit: 'itaim', id: '2026-11-08_2026-11-14', period: { start: '2026-11-08', end: '2026-11-14' } }, { unit: 'outra', id: '2026-12-01_2026-12-07', period: { start: '2026-12-01', end: '2026-12-07' } }]) : u.endsWith('/itaim/2026-11-15_2026-11-21.json') ? Response.json({ reviews: rev }) : new Response('', { status: 404 });
  const a = await CA.criarAvaliacao({ fetch: f, agora: () => Date.parse('2026-12-09T15:00:00Z') })();
  t('Avaliação: última semana do Itaim (não a de outra unidade), total, canais, nota', a.estado === 'ok' && a.inicio === '2026-11-15' && a.total === 3 && a.canais.ifood === 1 && a.canais.salao === 2 && a.nota_media === 4.5 && a.semanas_sem_publicar === 2, a);
  t('Avaliação: nenhum nome, texto ou telefone de cliente sai', !/Maria|João|Pedro|Adorei|1198888/.test(JSON.stringify(a)));
  const caiu = await CA.criarAvaliacao({ fetch: async () => { throw Error('x'); }, agora: () => 1 })();
  t('Avaliação fora do ar: indisponível', caiu.estado === 'indisponivel' && caiu.total === undefined);
}

// ── validação e permissão de escrita ──
{
  const agora = Date.parse('2026-12-09T15:00:00Z'), F = o => new URLSearchParams(o);
  const v = CA.validarAviso(F({ titulo: '  Reunião  às 16h ', texto: 'Linha 1\r\nLinha 2', prioridade: 'alta', tela_delivery: '1', tela_bar: '1', tela_inventada: '1', fim: '2026-12-09T20:00' }), agora);
  t('validarAviso: limpa título, normaliza quebras, só telas conhecidas, fim em hora de SP', v.aviso && v.aviso.titulo === 'Reunião às 16h' && v.aviso.texto === 'Linha 1\nLinha 2' && v.aviso.prioridade === 'alta' && v.aviso.telas.join() === 'delivery,bar' && v.aviso.fim === Date.parse('2026-12-09T23:00:00Z') && v.aviso.inicio === agora, v);
  t('validarAviso: sem título, sem tela, fim no passado, data quebrada, início a 61 dias → erro', [F({ titulo: 'x', tela_bar: '1' }), F({ titulo: 'Ok ok' }), F({ titulo: 'Ok ok', tela_bar: '1', fim: '2026-12-09T10:00' }), F({ titulo: 'Ok ok', tela_bar: '1', inicio: 'amanhã' }), F({ titulo: 'Ok ok', tela_bar: '1', inicio: '2027-02-10T10:00' })].every(f => CA.validarAviso(f, agora).erro));
  t('validarAviso: prioridade desconhecida vira normal', CA.validarAviso(F({ titulo: 'Ok ok', tela_bar: '1', prioridade: 'urgentissimo' }), agora).aviso.prioridade === 'normal');
  const pode = CA.podeEscreverAvisos;
  t('escrita de avisos: dono sim; gerência só com o módulo; estações e equipe nunca', pode({ perfil: 'dono', mods: new Set() }) && pode({ perfil: 'gerencia', mods: new Set(['avisos']) }) && !pode({ perfil: 'gerencia', mods: new Set(['gestao']) }) && ['delivery', 'salao', 'sushi', 'bar', 'atendimento'].every(p => !pode({ perfil: p, mods: new Set(['avisos', 'equipe']) })) && !pode(null));
}

// ── a camada inteira (rotas, sessão, Origin, telas, retirada, escape) ──
{
  let agora = Date.parse('2026-12-09T15:00:00Z'), n = 0;
  const { D1 } = novoDB(), env = { ACCESS_DB: D1 }, todos = new Set(['equipe', 'avaliacoes', 'avisos']);
  const pessoas = { dono: { perfil: 'dono', username: 'cesar', mods: todos }, ger: { perfil: 'gerencia', username: 'ana', mods: todos }, gerSem: { perfil: 'gerencia', username: 'beto', mods: new Set(['equipe']) }, deliv: { perfil: 'delivery', username: 'estacao-delivery', mods: new Set(['equipe', 'delivery-os']) }, bar: { perfil: 'bar', username: 'estacao-bar', mods: new Set(['equipe']) }, semCasa: { perfil: 'salao', username: 'x', mods: new Set(['salao']) } };
  const baseChamada = [];
  const base = { quem: async req => pessoas[req.headers.get('x-quem')] ?? null, fetch: async req => { baseChamada.push(new URL(req.url).pathname); return new Response('base'); } };
  const f = async u => { throw Error('sem rede ' + u); };
  const L = CA.casaAF(base, { fetch: f, agora: () => agora, id: () => (++n).toString(16).padStart(32, '0') });
  const O = 'https://central.exemplo.test';
  const ir = (p, quem, o = {}) => L.fetch(new Request(O + p, { method: o.method ?? 'GET', headers: { ...(quem ? { 'x-quem': quem } : {}), ...(o.origin !== undefined ? { Origin: o.origin } : {}), ...(o.body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body: o.body }), env, {});
  t('rota de fora passa para a camada de baixo', (await (await ir('/central', 'dono')).text()) === 'base' && baseChamada.join() === '/central');
  const anon = await ir('/central/casa', null), anonApi = await ir('/api/central/casa', null);
  t('sem sessão: página volta para a entrada; API 401', anon.status === 303 && anon.headers.get('Location') === '/' && anonApi.status === 401);
  t('sem o módulo "Hoje na casa": 403 na página e na API', (await ir('/central/casa', 'semCasa')).status === 403 && (await ir('/api/central/casa', 'semCasa')).status === 403);
  t('estação e gerente sem o módulo Avisos não abrem a administração', (await ir('/central/avisos', 'deliv')).status === 403 && (await ir('/central/avisos', 'gerSem')).status === 403 && (await ir('/central/avisos', 'ger')).status === 200);
  const corpo = o => new URLSearchParams({ acao: 'criar', ...o }).toString();
  t('POST sem Origin, ou de outra origem, recusado (nada gravado)', (await ir('/central/avisos', 'ger', { method: 'POST', body: corpo({ titulo: 'Oi oi', tela_bar: '1' }) })).status === 403 && (await ir('/central/avisos', 'ger', { method: 'POST', origin: 'https://mal.test', body: corpo({ titulo: 'Oi oi', tela_bar: '1' }) })).status === 403 && (await D1.prepare('SELECT count(*) n FROM avisos_af').first()).n === 0);
  const cria = await ir('/central/avisos', 'ger', { method: 'POST', origin: O, body: corpo({ titulo: '<script>alert(1)</script> Delivery', texto: 'Sacolas novas', tela_delivery: '1', prioridade: 'alta' }) });
  await ir('/central/avisos', 'dono', { method: 'POST', origin: O, body: corpo({ titulo: 'Só no bar', tela_bar: '1' }) });
  await ir('/central/avisos', 'dono', { method: 'POST', origin: O, body: corpo({ titulo: 'Para a casa toda', tela_central: '1' }) });
  await ir('/central/avisos', 'dono', { method: 'POST', origin: O, body: corpo({ titulo: 'Amanhã cedo', tela_delivery: '1', inicio: '2026-12-10T09:00' }) });
  t('gerente cria aviso → 303 para a lista; autor gravado', cria.status === 303 && (await D1.prepare("SELECT criado_por FROM avisos_af WHERE id=?").bind('1'.padStart(32, '0')).first())?.criado_por === 'ana');
  const dl = await (await ir('/api/central/avisos', 'deliv')).json(), bar = await (await ir('/api/central/avisos', 'bar')).json(), dn = await (await ir('/api/central/avisos', 'dono')).json();
  t('estação Delivery vê só o dela (nem o do bar, nem o agendado para amanhã)', dl.lugar === 'delivery' && dl.avisos.map(a => a.titulo).join() === '<script>alert(1)</script> Delivery', dl);
  t('estação Bar vê só o do bar; conta pessoal não tem mural de estação', bar.avisos.map(a => a.titulo).join() === 'Só no bar' && dn.lugar === null && dn.avisos.length === 0);
  t('mural da estação não leva quem escreveu', !JSON.stringify(dl).includes('ana'));
  const casa = await (await ir('/api/central/casa', 'deliv')).json();
  t('Hoje na casa da estação Delivery: o da casa toda + o do Delivery; cardápio indisponível (sem leitura), escala não importada (sem_escala)', casa.avisos.map(a => a.titulo).sort().join('|') === '<script>alert(1)</script> Delivery|Para a casa toda' && casa.cardapio.estado === 'indisponivel' && casa.escalas.estado === 'sem_escala' && !('avaliacao' in casa), casa);
  const adm = await (await ir('/central/avisos', 'dono')).text();
  t('administração escapa o título (nada de script injetado)', !adm.includes('<script>alert(1)</script>') && adm.includes('&lt;script&gt;'));
  t('administração separa em vigor e agendados', /Agendados[\s\S]*Amanhã cedo/.test(adm));
  agora += 26 * 3600e3;
  t('no dia seguinte, o agendado entra no mural', (await (await ir('/api/central/avisos', 'deliv')).json()).avisos.some(a => a.titulo === 'Amanhã cedo'));
  const ret = await ir('/central/avisos', 'ger', { method: 'POST', origin: O, body: new URLSearchParams({ acao: 'retirar', id: '1'.padStart(32, '0') }).toString() });
  t('retirar: some do mural na hora, mas continua no banco com quem retirou', ret.status === 303 && !(await (await ir('/api/central/avisos', 'deliv')).json()).avisos.some(a => a.id === '1'.padStart(32, '0')) && (await D1.prepare('SELECT retirado_por FROM avisos_af WHERE id=?').bind('1'.padStart(32, '0')).first()).retirado_por === 'ana');
  const de_novo = await (await ir('/central/avisos', 'ger', { method: 'POST', origin: O, body: new URLSearchParams({ acao: 'retirar', id: '1'.padStart(32, '0') }).toString() })).text();
  t('retirar de novo: avisa, não quebra', /já tinha sido retirado/.test(de_novo));
  t('API de avisos só aceita GET', (await ir('/api/central/avisos', 'deliv', { method: 'POST', origin: O, body: 'x=1' })).status === 405);
  const pg = await (await ir('/central/casa', 'dono')).text();
  t('página Hoje na casa: sem TATÁ Plus nem Portal Líderes; sem escala importada, diz isso', !/lideres\.tatasushi|href="[^"]*lideres/i.test(pg) && /Nenhuma escala importada cobre hoje/.test(pg) && /planejada não é presença/i.test(pg));
}


// ── escala planejada (09/12-ag, Q-051): só importar; hoje = dia civil de SP; a última importação da área vence ──
{
  const { gerarSQL, linhasDaArea } = await import('../escalas/gerar-sql-escala.mjs');
  const turno = (de, ate) => ({ de, ate, vira_dia: ate < de });
  const pessoa = (nome, dias, extra = false, funcao = '') => ({ nome, funcao, extra, dias });
  const rel = (sha, quem = 'Ana') => ({ problemas: [], areas: {
    delivery: { sha256: sha, telefone_17_18: { '2026-12-09': 'Karol' }, semanas: [{ datas: ['2026-12-09', '2026-12-10'], pessoas: [
      pessoa(quem, { '2026-12-09': { estado: 'trabalha', turnos: [turno('13:56', '16:00'), turno('17:00', '23:20')], marcas: ['fecha', 'telefone'] }, '2026-12-10': { estado: 'folga', turnos: [] } }, false, 'Sênior'),
      pessoa('<b>Zé</b>', { '2026-12-09': { estado: 'trabalha', turnos: [turno('10:00', '14:00')] }, '2026-12-10': { estado: 'trabalha', turnos: [turno('10:00', '14:00')] } }),
      pessoa('Bia', { '2026-12-09': { estado: 'folga', turnos: [] }, '2026-12-10': { estado: 'trabalha', turnos: [turno('18:00', '00:30')] } }),
      pessoa('Irineu', { '2026-12-09': { estado: 'desligado', turnos: [] }, '2026-12-10': { estado: 'desligado', turnos: [] } }),
      pessoa('Extra 1', { '2026-12-09': { estado: 'trabalha', turnos: [turno('14:30', '17:00')] }, '2026-12-10': { estado: 'nao_necessario', turnos: [] } }, true)
    ] }] } } });
  const { db, D1 } = novoDB();
  t('importação sem aprovação é recusada', lanca(() => gerarSQL(rel('a'.repeat(64)), '', 1)));
  t('relatório com problema é recusado', lanca(() => gerarSQL({ ...rel('a'.repeat(64)), problemas: ['x'] }, 'César', 1)));
  db.exec(gerarSQL(rel('a'.repeat(64)), 'César (chat 09/12)', 1000).sql);
  const nomes = db.prepare("SELECT nome FROM escala_ag WHERE dia='2026-12-09'").all().map(r => r.nome);
  t('desligado e extra não necessário não são importados; folga entra sem nome', !nomes.includes('Irineu') && !nomes.includes('Bia') && nomes.includes('-') && db.prepare("SELECT count(*) n FROM escala_ag WHERE nome='Irineu' OR (nome='Extra 1' AND dia='2026-12-10')").get().n === 0, nomes);
  t('escala: DELETE e UPDATE recusados (só importar)', lanca(() => db.prepare('DELETE FROM escala_ag').run()) && lanca(() => db.prepare("UPDATE escala_ag SET nome='x'").run()) && lanca(() => db.prepare('DELETE FROM escala_importacao_ag').run()));
  t('escala: área fora do vocabulário recusada; Serviços Gerais aceita', lanca(() => novoDB().db.prepare("INSERT INTO escala_importacao_ag(importacao,area,arquivo_sha256,de,ate,rotulo,aprovado_por,importado_em) VALUES('xxxxxxxxxxxxxxxx','cozinha','" + 'a'.repeat(64) + "','2026-12-01','2026-12-02','r','César',1)").run()) && !lanca(() => novoDB().db.prepare("INSERT INTO escala_importacao_ag(importacao,area,arquivo_sha256,de,ate,rotulo,aprovado_por,importado_em) VALUES('yyyyyyyyyyyyyyyy','servicos_gerais','" + 'a'.repeat(64) + "','2027-03-01','2027-03-02','r','César',1)").run()));
  t('escala: estado fora do vocabulário recusado', lanca(() => db.prepare("INSERT INTO escala_ag(importacao,dia,ordem,nome,funcao,estado,turnos,marcas) SELECT importacao,'2026-12-09',77,'X','','desligado','[]','[]' FROM escala_importacao_ag").run()));
  const noite = Date.parse('2026-12-09T23:50:00-03:00');
  const e = await CA.escalaDoDia(D1, noite), d = e.areas?.[0];
  t('hoje em SP às 23h50 ainda é 09/12 (não o dia UTC)', e.estado === 'ok' && e.dia === '2026-12-09', e);
  t('escalados por horário de entrada; folga contada; extra previsto; telefone', d.escalados.map(p => p.nome).join() === '<b>Zé</b>,Ana' && d.folgas === 1 && d.extras === 1 && d.telefone === 'Karol', d);
  const h = CA.escalaHTML(e);
  t('HTML escapa o nome e declara planejada ≠ presença', h.includes('&lt;b&gt;Zé&lt;/b&gt;') && !h.includes('<b>Zé</b>') && /Não é presença/.test(h) && /sujeitos a confirmação/.test(h) && /telefone 17–18h/.test(h));
  db.exec(gerarSQL(rel('b'.repeat(64), 'Carla'), 'César (chat 09/12)', 2000).sql);
  const e2 = await CA.escalaDoDia(D1, noite);
  t('a importação mais nova da área vence (a antiga fica no banco)', e2.areas[0].escalados.some(p => p.nome === 'Carla') && !e2.areas[0].escalados.some(p => p.nome === 'Ana') && db.prepare('SELECT count(*) n FROM escala_importacao_ag').get().n === 2);
  const fora = await CA.escalaDoDia(D1, Date.parse('2027-02-01T12:00:00-03:00'));
  t('fora do período: sem_escala (nunca a escala de outro dia)', fora.estado === 'sem_escala');
  t('vazia: nada inventado', (await CA.escalaDoDia(novoDB().D1, noite)).estado === 'sem_escala' && /Nenhuma escala importada/.test(CA.escalaHTML({ estado: 'sem_escala' })) && /Sem leitura da escala/.test(CA.escalaHTML({ estado: 'indisponivel' })));
  t('linhasDaArea: dia seguinte com saída depois da meia-noite marcado', linhasDaArea('delivery', rel('c'.repeat(64)).areas.delivery).some(l => l.dia === '2026-12-10' && l.turnos.some(t => t.vira_dia)));
}

// ── mural da estação (cliente) e independência ──
{
  const agora = 1_000_000;
  const h = M.muralHTML([{ titulo: '<img src=x onerror=alert(1)>', texto: 'a\nb', prioridade: 'alta', inicio: agora - 10, fim: agora + 3600e3 }, { titulo: 'Vencido', inicio: 0, fim: agora - 1 }, { titulo: 'Futuro', inicio: agora + 10 }], agora);
  t('mural: escapa, mostra só o que vale agora, marca prioridade', !h.includes('<img') && h.includes('&lt;img') && !h.includes('Vencido') && !h.includes('Futuro') && h.includes('mural-aviso--alta') && h.includes('a<br>b'));
  t('mural: sem aviso (ou resposta quebrada) → nada na tela', M.muralHTML([], agora) === '' && M.muralHTML(null, agora) === '' && M.muralHTML([{}], agora) === '');
  const js = fs.readFileSync(path.join(raiz, 'assets', 'surfaces', 'mural-avisos.js'), 'utf8'), css = fs.readFileSync(path.join(raiz, 'assets', 'operacao-real.css'), 'utf8').split('09/12-af — mural')[1] ?? '';
  t('mural: só GET de /api/central/avisos; sem som, sem storage, sem token', (js.match(/fetch\(/g) || []).length === 1 && js.includes("fetch('/api/central/avisos'") && !/method\s*:|POST|Audio|play\(|vibrate|localStorage|setItem|Authorization/.test(js));
  t('mural não usa o balão nem as classes da Kai (notificação aprovada intacta)', css.length > 0 && !/tata-assistente|tata-kai|assistente/.test(css + js) && !/animation|@keyframes/.test(css));
  const srv = ['casa-af.mjs', 'acessos-w.mjs', 'central-cartoes-v.mjs'].map(f => fs.readFileSync(path.join(raiz, 'servidor', f), 'utf8')).join('\n');
  t('independência do TATÁ Plus: nenhum endereço do Portal Líderes no servidor da Central', !/https?:\/\/lideres\.tatasushi/i.test(srv));
  t('nenhuma chave do House gravada no código (só o nome do segredo)', !/eyJhbGciOi[A-Za-z0-9._-]{20,}/.test(srv) && srv.includes('HOUSE_LEITURA'));
}
console.log((falhas ? 'REPROVADO ' : 'APROVADO ') + ok + '/' + (ok + falhas));
process.exitCode = falhas ? 1 : 0;
