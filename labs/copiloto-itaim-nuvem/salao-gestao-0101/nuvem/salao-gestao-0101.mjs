// Salão · mesas, pessoas, descontos e cortesias (01/01/2027).
// Embrulha a entrada vigente sem mexer nela. Acrescenta:
//   POST /api/salao-gestao/ingest     o caixa entrega o dia, assinado com a mesma chave da ponte
//   GET  /api/salao-gestao/dia        um dia (mesas e pessoas para quem tem Salão; R$ e descontos só para dono e gerência)
//   GET  /api/salao-gestao/dias       o resumo dos últimos dias, para comparar
//   GET  /api/salao-gestao/ritmo      uma linha por mesa paga nos últimos dias: é com isso que a tela prevê (sem R$, sem nome)
//   GET  /api/salao-gestao/turno      quem está na escala do salão e quantas reservas há no dia (lê o que o app já guarda)
//   GET  /api/salao-gestao/ofertas    os drinques e as sobremesas mais pedidos nas últimas 4 semanas, por turno (sem R$)
//   GET  /api/salao-gestao/escala     a escala do salão de vários dias, para comparar com o movimento (só dono e gerência)
//   GET  /api/salao-gestao/descontos  descontos, cortesias e contas de um período (só dono e gerência, com o módulo Gestão)
//   GET  /api/salao-gestao/premiacao  bebidas vendidas por login num período (só dono e gerência)
//   POST /api/salao-gestao/conferir   marca um caso como conferido ou a perguntar (igual: dono e gerência, com o módulo Gestão; só acrescenta linha)
//   POST /api/salao-gestao/tela       guarda no banco o texto da tela nova, só se for exatamente o publicado (confere o SHA-256)
//   /surfaces/salao-reader-v120.js    entrega a tela nova; a antiga continua no mesmo endereço com ?antigo=1, e assume sozinha se faltar a nova
//   /surfaces/management-hub-r19.js  a Gestão de sempre, com o quadro de descontos e cortesias logo abaixo do título (02/01)
// Desligar: variável SALAO_GESTAO=0 (volta tudo ao que era) ou publicar de novo a versão anterior a 100%.
// O banco guarda um dia por linha. As partes viajam e são guardadas como texto pronto: a nuvem confere, não recalcula.

export const ESQUEMA = 'tata.salao.gestao.v1', TELA = '/surfaces/salao-reader-v120.js', HUB = '/surfaces/management-hub-r19.js', RAIZ = '/api/salao-gestao/';
const DDL = [
  "CREATE TABLE IF NOT EXISTS salao_gestao_dia_r1 (dia TEXT PRIMARY KEY CHECK(length(dia)=10), capturado INTEGER NOT NULL, recebido INTEGER NOT NULL, completo INTEGER NOT NULL CHECK(completo IN (0,1)), origem TEXT NOT NULL CHECK(origem IN ('caixa','historia')), operacao TEXT NOT NULL, resumo TEXT NOT NULL, ritmo TEXT, gestao TEXT, caixa TEXT)",
  "CREATE TABLE IF NOT EXISTS salao_gestao_conf_r1 (id INTEGER PRIMARY KEY AUTOINCREMENT, dia TEXT NOT NULL CHECK(length(dia)=10), chave TEXT NOT NULL CHECK(length(chave)<=80), situacao TEXT NOT NULL CHECK(situacao IN ('conferido','perguntar','reabrir')), valor REAL NOT NULL, autorizou TEXT, nota TEXT, por TEXT NOT NULL, em INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS salao_gestao_conf_r1_dia ON salao_gestao_conf_r1(dia,id)",
  "CREATE TABLE IF NOT EXISTS salao_gestao_tela_r1 (sha TEXT PRIMARY KEY CHECK(length(sha)=64), texto TEXT NOT NULL, em INTEGER NOT NULL)"
];
const TETO = {operacao: 120_000, gestao: 90_000, resumo: 4_000, ritmo: 24_000, caixa: 4_000, corpo: 280_000};
const cab = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'};
const json = (s, v) => Response.json(v, {status: s, headers: cab});
const canon = v => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
const hex = x => Uint8Array.from(x.match(/../g), b => parseInt(b, 16));
const chaves = (v, ks) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(',') === ks;
const diaOk = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d + 'T12:00:00Z')) && new Date(Date.parse(d + 'T12:00:00Z')).toISOString().slice(0, 10) === d;
const diaSP = t => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'}).format(t);
const volta = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const texto = (s, n) => typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '';

let prontas = new WeakMap();
async function garantir(db) {if (prontas.get(db)) return; for (const s of DDL) await db.prepare(s).run(); prontas.set(db, true);}
export const _reiniciar = () => {prontas = new WeakMap(); guardada = {sha: '', texto: ''};};

// ── o que pode entrar ──────────────────────────────────────────────────────────────────────────────────────────────
const n = x => typeof x === 'number' && Number.isFinite(x), nn = x => x === null || n(x), curto = (x, t) => typeof x === 'string' && x.length <= t, lista = (x, t) => Array.isArray(x) && x.length <= t;
const linhas = (xs, teto, f) => lista(xs, teto) && xs.every(x => Array.isArray(x) && f(x));
const ref = x => typeof x === 'string' && /^\d{1,14}$/.test(x), cod = x => typeof x === 'string' && /^(\?|\d{0,3})$/.test(x), login = x => typeof x === 'string' && /^\d{0,6}$/.test(x);
export function operacaoOk(o) {
  return chaves(o, 'abertas,contas,fluxo,garcons,lanc,pedidos,produtos,semHora') && n(o.semHora)
    && linhas(o.contas, 600, c => c.length === 10 && ref(c[0]) && n(c[1]) && n(c[2]) && c.slice(3, 6).every(nn) && n(c[6]) && n(c[7]) && nn(c[8]) && login(c[9]))
    && linhas(o.garcons, 80, g => g.length === 2 && login(g[0]) && g[0] !== '' && curto(g[1], 24))
    && linhas(o.lanc, 3000, x => x.length === 4 && ref(x[0]) && n(x[1]) && login(x[2]) && /^(?:[bcnps]\d{1,4}(?:\.\d{1,2})?){1,5}$/.test(x[3]))
    && linhas(o.abertas, 200, a => a.length === 8 && ref(a[0]) && n(a[1]) && n(a[2]) && n(a[3]) && nn(a[4]) && n(a[5]) && n(a[6]) && nn(a[7]))
    && linhas(o.pedidos, 3000, p => p.length === 5 && ref(p[0]) && n(p[1]) && curto(p[2], 14) && n(p[3]) && login(p[4]))
    && linhas(o.produtos, 600, p => p.length === 6 && curto(p[0], 14) && curto(p[1], 48) && /^[B12C]?$/.test(p[2]) && n(p[3]) && n(p[4]) && /^(dr|sa|vi|ce|de|na|cf|so|co)$/.test(p[5]))
    && o.fluxo && typeof o.fluxo === 'object' && Object.entries(o.fluxo).every(([k, v]) => /^[B12C?]$/.test(k) && lista(v, 32) && v.every(n));
}
export function gestaoOk(g) {
  return chaves(g, 'anuladas,bebidas,cancelados,descontos,familias,motivos,retirados,semCobrar,valores,vendido') && n(g.anuladas)
    && linhas(g.bebidas, 400, b => b.length === 4 && login(b[0]) && /^(dr|sa|vi|ce|de)$/.test(b[1]) && n(b[2]) && n(b[3])) && linhas(g.vendido, 80, v => v.length === 3 && login(v[0]) && n(v[1]) && n(v[2])) && linhas(g.familias, 24, f => f.length === 4 && /^(dr|sa|vi|ce|de|na|cf|so|co)$/.test(f[0]) && /^[aj]$/.test(f[1]) && n(f[2]) && n(f[3]))
    && linhas(g.valores, 800, v => v.length === 5 && ref(v[0]) && v.slice(1).every(nn))
    && linhas(g.descontos, 800, d => d.length === 9 && ref(d[0]) && n(d[1]) && nn(d[2]) && curto(d[3], 14) && curto(d[4], 48) && n(d[5]) && n(d[6]) && n(d[7]) && cod(d[8]))
    && linhas(g.cancelados, 400, c => c.length === 10 && ref(c[0]) && n(c[1]) && nn(c[2]) && curto(c[3], 14) && curto(c[4], 48) && n(c[5]) && n(c[6]) && cod(c[7]) && (c[8] === 0 || c[8] === 1) && nn(c[9]))
    && chaves(g.retirados, 'n,olhar,valor') && n(g.retirados.n) && n(g.retirados.valor) && linhas(g.retirados.olhar, 200, t => t.length === 6 && ref(t[0]) && n(t[1]) && nn(t[2]) && curto(t[3], 220) && n(t[4]) && /^(caro|triplo|caro\+triplo)$/.test(t[5]))
    && linhas(g.semCobrar, 200, s => s.length === 6 && ref(s[0]) && n(s[1]) && n(s[2]) && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(s[3]) && n(s[4]) && n(s[5]))
    && g.motivos && typeof g.motivos === 'object' && Object.entries(g.motivos).every(([k, v]) => /^0[23]\d{1,3}$/.test(k) && curto(v, 40));
}
const resumoOk = r => chaves(r, 'a,g,j,n,o,pico,s') && ['g', 'n', 'o'].every(k => lista(r[k], 32) && r[k].length === 32 && r[k].every(n)) && ['a', 'j', 's'].every(k => chaves(r[k], 'e,i,m,p,t') && Object.values(r[k]).every(nn)) && lista(r.pico, 2);
const ritmoOk = r => linhas(r, 400, x => x.length === 10 && n(x[0]) && n(x[1]) && n(x[2]) && nn(x[3]) && n(x[4]) && lista(x[5], 120) && x[5].every(n) && lista(x[6], 120) && x[6].every(n) && nn(x[7]) && nn(x[8]) && login(x[9]));
const caixaOk = c => c && typeof c === 'object' && n(c.total) && Object.keys(c).every(k => ['total', 'servico', 'desconto', 'mesas', 'cat'].includes(k));
// A ordem das partes importa: as rotas de período recortam só o começo do texto guardado, sem abrir o resto.
const ordemOk = (s, a, b) => s.startsWith('{"' + a + '":[') && s.includes('],"' + b + '":['), comeco = (s, b) => {const f = s.indexOf('],"' + b + '":['); return f < 0 ? '' : s.slice(1, f + 1);};
const ler = (s, teto, ok) => {if (typeof s !== 'string' || s.length > teto) return false; try {return ok(JSON.parse(s));} catch {return false;}};

export async function receber(req, env, agora) {
  const db = env.ACCESS_DB, cru = await req.text();
  if (cru.length > TETO.corpo) return json(413, {error: 'TAMANHO'});
  let z = null; try {z = JSON.parse(cru);} catch {}
  const e = z?.envelope;
  if (!chaves(z, 'envelope,signature') || !/^[a-f0-9]{128}$/.test(z.signature ?? '') || !chaves(e, 'caixa,capturado,completo,dia,gestao,issued,operacao,origem,resumo,ritmo,schema') || e.schema !== ESQUEMA) return json(400, {error: 'CONTRATO'});
  if (!Number.isSafeInteger(e.issued) || Math.abs(agora - e.issued) > 60_000) return json(400, {error: 'RELOGIO'});
  const hoje = diaSP(agora);
  if (!diaOk(e.dia) || e.dia > hoje || e.dia < volta(hoje, 70) || !Number.isSafeInteger(e.capturado) || e.capturado > agora + 60_000 || ![0, 1].includes(e.completo) || !['caixa', 'historia'].includes(e.origem)) return json(400, {error: 'DIA'});
  if (!/^[a-f0-9]{64}$/.test(env.READER_BRIDGE_PUBLIC_KEY ?? '')) return json(503, {error: 'CHAVE'});
  const k = await crypto.subtle.importKey('raw', hex(env.READER_BRIDGE_PUBLIC_KEY), {name: 'Ed25519'}, false, ['verify']);
  if (!await crypto.subtle.verify('Ed25519', k, hex(z.signature), new TextEncoder().encode(canon(e)))) return json(403, {error: 'ASSINATURA'});
  if (!ler(e.operacao, TETO.operacao, operacaoOk) || !ordemOk(e.operacao, 'contas', 'abertas') || !ler(e.resumo, TETO.resumo, resumoOk) || !ler(e.ritmo, TETO.ritmo, ritmoOk) || e.gestao !== null && (!ler(e.gestao, TETO.gestao, gestaoOk) || !ordemOk(e.gestao, 'bebidas', 'valores')) || e.caixa !== null && !ler(e.caixa, TETO.caixa, caixaOk)) return json(400, {error: 'CONTEUDO'});
  await garantir(db);
  // Dia fechado não volta a ser parcial; leitura velha não cobre a nova; história não cobre o que veio do caixa; dia vazio
  // nunca apaga dia com movimento (o banco do caixa esquece os dias antigos).
  const r = await db.prepare("INSERT INTO salao_gestao_dia_r1(dia,capturado,recebido,completo,origem,operacao,resumo,ritmo,gestao,caixa) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(dia) DO UPDATE SET capturado=excluded.capturado,recebido=excluded.recebido,completo=excluded.completo,origem=excluded.origem,operacao=excluded.operacao,resumo=excluded.resumo,ritmo=excluded.ritmo,gestao=excluded.gestao,caixa=excluded.caixa WHERE excluded.capturado>capturado AND excluded.completo>=completo AND NOT (origem='caixa' AND excluded.origem='historia') AND NOT (substr(excluded.operacao,1,12)='{\"contas\":[]' AND substr(operacao,1,12)<>'{\"contas\":[]')")
    .bind(e.dia, e.capturado, agora, e.completo, e.origem, e.operacao, e.resumo, e.ritmo, e.gestao, e.caixa).run();
  return json(200, {accepted: true, dia: e.dia, capturado: e.capturado, estado: r?.meta?.changes ? 'GRAVADO' : 'MANTIDO'});
}

// ── quem pode ler ──────────────────────────────────────────────────────────────────────────────────────────────────
const GESTAO = new Set(['dono', 'gerencia']), NA_GESTAO = new Set(['descontos', 'conferir']);   // descontos e cortesias são da Gestão, não do Salão
async function acesso(quem, req, env, ctx, modulo) {
  let q = null; try {q = await quem(req, env, ctx);} catch {return {erro: json(503, {error: 'ACESSO_INDISPONIVEL'})};}
  if (!q?.perfil) return {erro: json(401, {error: 'SESSAO'})};
  if (!q.mods?.has(modulo)) return {erro: json(403, {error: 'MODULO'})};
  return {gestao: GESTAO.has(q.perfil), por: texto(q.username, 40) || q.perfil};
}
const cruzado = (req, u) => req.headers.get('Sec-Fetch-Site') === 'cross-site' || (req.headers.get('Origin') !== null && req.headers.get('Origin') !== u.origin);
const crua = (partes) => new Response('{' + Object.entries(partes).map(([k, v]) => JSON.stringify(k) + ':' + v).join(',') + '}', {headers: {...cab, 'Content-Type': 'application/json; charset=utf-8'}});
const j = JSON.stringify;
async function conferencias(db, de, ate) {
  const r = await db.prepare('SELECT c.dia,c.chave,c.situacao,c.valor,c.autorizou,c.nota,c.por,c.em FROM salao_gestao_conf_r1 c JOIN (SELECT dia,chave,MAX(id) AS id FROM salao_gestao_conf_r1 WHERE dia>=? AND dia<=? GROUP BY dia,chave) u ON u.id=c.id').bind(de, ate).all();
  return r.results ?? [];
}
/** O que a tela precisa saber da casa: maître, login emprestado e grafia dos nomes. Sem valores. */
const daCasa = casa => JSON.stringify(casa ? {maitre: casa.maitre, extra: casa.extra, nomes: casa.nomes} : null);
async function dia(u, db, a, agora, casa) {
  const hoje = diaSP(agora), d = u.searchParams.get('dia') ?? hoje;
  if (!diaOk(d) || d > hoje) return json(400, {error: 'DIA'});
  const r = await db.prepare('SELECT capturado,completo,origem,operacao,resumo' + (a.gestao ? ',gestao,caixa' : '') + ' FROM salao_gestao_dia_r1 WHERE dia=?').bind(d).first();
  const lim = await db.prepare('SELECT MIN(dia) AS de, MAX(dia) AS ate FROM salao_gestao_dia_r1').first();
  return crua({schema: j('salao-gestao-dia@1'), casa: daCasa(casa), dia: j(d), hoje: j(hoje), agora: j(agora), de: j(lim?.de ?? null), ate: j(lim?.ate ?? null), ve_valores: j(a.gestao), tem: j(!!r), capturado: j(r?.capturado ?? null), completo: j(r?.completo ?? null), origem: j(r?.origem ?? null),
    operacao: r?.operacao ?? 'null', resumo: r?.resumo ?? 'null', ...(a.gestao ? {gestao: r?.gestao ?? 'null', caixa: r?.caixa ?? 'null', conferencias: j(r ? await conferencias(db, d, d) : [])} : {})});
}
async function dias(u, db, a, agora) {
  const q = Number(u.searchParams.get('n') ?? 49); if (!Number.isSafeInteger(q) || q < 1 || q > 120) return json(400, {error: 'N'});
  const r = await db.prepare('SELECT dia,completo,origem,resumo' + (a.gestao ? ',caixa' : '') + ' FROM salao_gestao_dia_r1 WHERE dia>=? ORDER BY dia').bind(volta(diaSP(agora), q)).all();
  return crua({schema: j('salao-gestao-dias@1'), ve_valores: j(a.gestao), dias: '[' + (r.results ?? []).map(x => '{"d":' + j(x.dia) + ',"c":' + j(x.completo) + ',"o":' + j(x.origem) + ',"r":' + x.resumo + (a.gestao ? ',"x":' + (x.caixa ?? 'null') : '') + '}').join(',') + ']'});
}
async function ritmo(u, db, a, agora) {
  const q = Number(u.searchParams.get('n') ?? 42), hoje = diaSP(agora); if (!Number.isSafeInteger(q) || q < 1 || q > 70) return json(400, {error: 'N'});
  const r = await db.prepare('SELECT dia,ritmo FROM salao_gestao_dia_r1 WHERE dia>=? AND dia<? AND completo=1 AND ritmo IS NOT NULL ORDER BY dia').bind(volta(hoje, q), hoje).all();
  return crua({schema: j('salao-gestao-ritmo@1'), dias: '[' + (r.results ?? []).filter(x => x.ritmo !== '[]').map(x => '{"d":' + j(x.dia) + ',"t":' + x.ritmo + '}').join(',') + ']'});
}
/** Quem trabalha no salão num dia, pela escala importada por último: [[nome, função, [[de, até]...]]...]. null = não há escala lida. */
async function naEscala(db, d) {
  const r = await db.prepare("SELECT e.nome,e.funcao,e.turnos FROM escala_ag e WHERE e.dia=?1 AND e.estado IN ('trabalha','bh_parcial','extra_previsto') AND e.importacao=(SELECT i.importacao FROM escala_importacao_ag i WHERE i.area='salao' AND i.de<=?1 AND i.ate>=?1 ORDER BY i.importado_em DESC LIMIT 1) ORDER BY e.ordem").bind(d).all();
  const xs = (r.results ?? []).filter(x => x.nome && x.nome !== '-').map(x => [texto(x.nome, 40), texto(x.funcao, 30), (JSON.parse(x.turnos) ?? []).map(t => [texto(t.de, 5), texto(t.ate, 5)])]); return xs.length ? xs : null;
}
/** Escala do salão e reservas do dia. Só lê tabelas que o app já mantém; se uma faltar, a resposta diz que não sabe, em vez de dizer zero. */
async function turno(u, db, a, agora) {
  const hoje = diaSP(agora), d = u.searchParams.get('dia') ?? hoje; if (!diaOk(d) || d < volta(hoje, 40) || d > volta(hoje, -40)) return json(400, {error: 'DIA'});
  let escala = null, reservas = null;
  try {escala = await naEscala(db, d);
  } catch {}
  try {
    // A agenda some da lista conforme a hora passa: vale o maior número visto no dia, por turno.
    const r = await db.prepare("SELECT MAX(json_extract(payload,'$.turnos.almoco.reservas')) AS ra, MAX(json_extract(payload,'$.turnos.almoco.pessoas')) AS pa, MAX(json_extract(payload,'$.turnos.jantar.reservas')) AS rj, MAX(json_extract(payload,'$.turnos.jantar.pessoas')) AS pj, MAX(captured) AS em FROM reservas_dia_r1 WHERE day=? AND captured>=? AND captured<=?").bind(d, d === hoje ? Date.parse(d + 'T00:00:00-03:00') : agora - 6 * 3600e3, agora).first();
    if (Number.isFinite(r?.em) && r.em) {
      // falta = o que a lista ainda tinha na última leitura: reserva que não deu entrada.
      const u = await db.prepare("SELECT json_extract(payload,'$.turnos.almoco.reservas') AS ra, json_extract(payload,'$.turnos.almoco.pessoas') AS pa, json_extract(payload,'$.turnos.jantar.reservas') AS rj, json_extract(payload,'$.turnos.jantar.pessoas') AS pj FROM reservas_dia_r1 WHERE day=? AND captured=?").bind(d, r.em).first();
      reservas = {almoco: [r.ra ?? 0, r.pa ?? 0], jantar: [r.rj ?? 0, r.pj ?? 0], lido: r.em, falta: {almoco: [u?.ra ?? 0, u?.pa ?? 0], jantar: [u?.rj ?? 0, u?.pj ?? 0]}};
    }
  } catch {}
  return json(200, {schema: 'salao-gestao-turno@1', dia: d, escala, reservas});
}
/** Drinques e sobremesas mais pedidos, por turno. A soma é feita dentro do banco, sobre o que já está guardado. */
async function ofertas(u, db, a, agora) {
  const hoje = diaSP(agora), r = await db.prepare("SELECT json_extract(p.value,'$[5]') AS f, json_extract(p.value,'$[1]') AS nome, SUM(json_extract(p.value,'$[3]')) AS a, SUM(json_extract(p.value,'$[4]')) AS j FROM salao_gestao_dia_r1 d, json_each(d.operacao,'$.produtos') p WHERE d.dia>=? AND d.dia<? AND d.completo=1 AND json_extract(p.value,'$[5]') IN ('dr','so') GROUP BY f,nome").bind(volta(hoje, 28), hoje).all(), xs = r.results ?? [];
  const tres = (f, t) => xs.filter(x => x.f === f && x[t] >= 5).sort((x, y) => y[t] - x[t] || (x.nome < y.nome ? -1 : 1)).slice(0, 3).map(x => [x.nome, Math.round(x[t])]);
  return json(200, {schema: 'salao-gestao-ofertas@1', a: {dr: tres('dr', 'a'), so: tres('so', 'a')}, j: {dr: tres('dr', 'j'), so: tres('so', 'j')}});
}
async function escala(u, db, a, agora) {
  if (!a.gestao) return json(403, {error: 'GERENCIA'});
  const hoje = diaSP(agora), de = u.searchParams.get('de') ?? '', ate = u.searchParams.get('ate') ?? ''; if (!diaOk(de) || !diaOk(ate) || de > ate || de < volta(hoje, 40) || ate > volta(hoje, -40) || (Date.parse(ate) - Date.parse(de)) / 864e5 > 14) return json(400, {error: 'PERIODO'});
  const dias = []; for (let d = de; d <= ate; d = volta(d, -1)) dias.push({dia: d, gente: await naEscala(db, d).catch(() => null) ?? []});
  return json(200, {schema: 'salao-gestao-escala@1', de, ate, dias});
}
function periodo(u, agora, padrao) {
  const hoje = diaSP(agora), ate = u.searchParams.get('ate') ?? hoje, de = u.searchParams.get('de') ?? volta(hoje, padrao);
  return !diaOk(de) || !diaOk(ate) || de > ate || (Date.parse(ate) - Date.parse(de)) / 864e5 > 62 ? null : {hoje, de, ate};
}
async function descontos(u, db, a, agora, casa) {
  if (!a.gestao) return json(403, {error: 'GERENCIA'});
  const p = periodo(u, agora, 6); if (!p) return json(400, {error: 'PERIODO'});
  const r = await db.prepare('SELECT dia,capturado,completo,operacao,gestao,caixa FROM salao_gestao_dia_r1 WHERE dia>=? AND dia<=? AND gestao IS NOT NULL ORDER BY dia').bind(p.de, p.ate).all();
  const pri = await db.prepare('SELECT MIN(dia) AS de FROM salao_gestao_dia_r1 WHERE gestao IS NOT NULL').first();
  // Da operação só as contas e os nomes dos logins interessam aqui: o resto fica de fora para a resposta ser leve.
  return crua({schema: j('salao-gestao-descontos@1'), casa: daCasa(casa), de: j(p.de), ate: j(p.ate), hoje: j(p.hoje), desde: j(pri?.de ?? null), dias: '[' + (r.results ?? []).map(x => '{"dia":' + j(x.dia) + ',"capturado":' + j(x.capturado) + ',"completo":' + j(x.completo) + ',"operacao":{' + (comeco(x.operacao, 'abertas') || '"contas":[],"garcons":[]') + '},"gestao":' + x.gestao + ',"caixa":' + (x.caixa ?? 'null') + '}').join(',') + ']', conferencias: j(await conferencias(db, p.de, p.ate))});
}
async function premiacao(u, db, a, agora, casa) {
  if (!a.gestao) return json(403, {error: 'GERENCIA'});
  const p = periodo(u, agora, 15); if (!p) return json(400, {error: 'PERIODO'});
  const r = await db.prepare('SELECT dia,capturado,completo,operacao,gestao FROM salao_gestao_dia_r1 WHERE dia>=? AND dia<=? AND gestao IS NOT NULL ORDER BY dia').bind(p.de, p.ate).all();
  const pri = await db.prepare('SELECT MIN(dia) AS de FROM salao_gestao_dia_r1 WHERE gestao IS NOT NULL').first();
  const nomes = s => {const t = comeco(s, 'abertas'), i = t.indexOf('"garcons":['); return i < 0 ? '"garcons":[]' : t.slice(i);};
  return crua({schema: j('salao-gestao-premiacao@1'), casa: daCasa(casa), regra: j(casa?.premio ?? null), de: j(p.de), ate: j(p.ate), hoje: j(p.hoje), desde: j(pri?.de ?? null), dias: '[' + (r.results ?? []).map(x => '{"dia":' + j(x.dia) + ',"capturado":' + j(x.capturado) + ',"completo":' + j(x.completo) + ',' + nomes(x.operacao) + ',' + (comeco(x.gestao, 'valores') || '"bebidas":[],"vendido":[],"familias":[]') + '}').join(',') + ']'});
}
async function conferir(req, db, a, agora) {
  if (!a.gestao) return json(403, {error: 'GERENCIA'});
  if (!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type') ?? '')) return json(415, {error: 'TIPO'});
  const cru = await req.text(); let v = null; try {if (cru.length <= 2000) v = JSON.parse(cru);} catch {}
  if (!v || !diaOk(v.dia) || v.dia > diaSP(agora) || typeof v.chave !== 'string' || !/^(d\|\d{1,14}\|(\?|\d{0,3})|c\|\d{1,14}\|[0-9A-Za-z]{1,14}\|-?\d{1,5}|[ta]\|\d{1,14})$/.test(v.chave) || !['conferido', 'perguntar', 'reabrir'].includes(v.situacao) || !n(v.valor) || v.valor < 0 || v.valor > 1e6) return json(400, {error: 'CONTRATO'});
  if (!await db.prepare('SELECT 1 AS x FROM salao_gestao_dia_r1 WHERE dia=? AND gestao IS NOT NULL').bind(v.dia).first()) return json(404, {error: 'DIA_SEM_LEITURA'});
  await db.prepare('INSERT INTO salao_gestao_conf_r1(dia,chave,situacao,valor,autorizou,nota,por,em) VALUES(?,?,?,?,?,?,?,?)').bind(v.dia, v.chave, v.situacao, v.valor, texto(v.autorizou, 40) || null, texto(v.nota, 140) || null, a.por, agora).run();
  return json(200, {ok: true, conferencia: (await conferencias(db, v.dia, v.dia)).find(x => x.chave === v.chave) ?? null});
}

// ── o texto da tela ────────────────────────────────────────────────────────────────────────────────────────────────
// A tela é grande demais para viajar dentro do código publicado. Ela chega uma vez e fica no banco, presa ao SHA-256 que o código
// publicado conhece: qualquer outro texto é recusado, então a rota não precisa de login nem de chave.
let guardada = {sha: '', texto: ''};
const shaDe = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
async function lerTela(db, sha) {
  if (guardada.sha === sha) return guardada.texto; if (!db || !sha) return null;
  await garantir(db); const r = await db.prepare('SELECT texto FROM salao_gestao_tela_r1 WHERE sha=?').bind(sha).first(); if (!r?.texto || await shaDe(r.texto) !== sha) return null;
  guardada = {sha, texto: r.texto}; return r.texto;
}
async function receberTela(req, db, sha, agora) {
  if (!sha) return json(404, {error: 'ROTA'}); await garantir(db);
  if (await lerTela(db, sha)) return json(200, {ok: true, estado: 'JA_TEM'});
  if (Number(req.headers.get('content-length') ?? 0) > 400_000) return json(413, {error: 'TAMANHO'}); const t = await req.text(); if (t.length > 400_000) return json(413, {error: 'TAMANHO'}); if (await shaDe(t) !== sha) return json(400, {error: 'NAO_E_ESTA'});
  await db.prepare('INSERT OR IGNORE INTO salao_gestao_tela_r1(sha,texto,em) VALUES(?,?,?)').bind(sha, t, agora).run();
  return json(200, {ok: true, estado: await lerTela(db, sha) ? 'GUARDADA' : 'NAO_GUARDOU'});
}

// A página da Gestão continua a mesma; só ganha o quadro de descontos logo abaixo do título. Vai tudo no mesmo arquivo: se ele não for
// como se espera, sai sem mudança nenhuma. No pior caso falta o quadro; o aplicativo abre igual.
const HUB_FUNCAO = 'export function managementHub(', HUB_QUADRO = `
// Quadro de descontos e cortesias (02/01): a tela do Salão diz o que mostrar; sem ela, ou com defeito nela, a Gestão sai como sempre.
export function managementHub(v = null, area = 'gestao') {
  const h = __gestaoDeSempre(v, area); if (area !== 'gestao') return h;
  let q = ''; try {q = globalThis.tataDescontosNaGestao?.() ?? '';} catch {}
  const i = h.indexOf('</h2>'); return q && i >= 0 ? h.slice(0, i + 5) + q + h.slice(i + 5) : h;
}
`;
export const comQuadro = t => t.split(HUB_FUNCAO).length !== 2 || t.includes('__gestaoDeSempre') ? t : t.replace(HUB_FUNCAO, 'function __gestaoDeSempre(') + HUB_QUADRO;
const TIRAR = ['content-length', 'content-encoding', 'etag', 'digest', 'content-digest', 'content-md5', 'last-modified', 'accept-ranges'];
/** quem = quem está logado · tela = texto da tela (laboratório) ou telaSha = qual texto do banco vale (no ar) · casa = maître, logins e premiação */
export function comSalaoGestao(base, {quem, tela = null, telaSha = '', casa = null, relogio = Date.now} = {}) {
  return {...base, async fetch(req, env, ctx) {
    const u = new URL(req.url), p = u.pathname;
    if (env?.SALAO_GESTAO === '0') return p.startsWith(RAIZ) ? json(404, {error: 'DESLIGADO'}) : base.fetch(req, env, ctx);
    if (req.method === 'GET' && !req.headers.has('range') && (p === TELA && !u.searchParams.has('antigo') || p === HUB)) {
      // A porta de acesso continua sendo a da entrada vigente: só troca um arquivo que ela já liberou. Sem as perguntas de "mudou?":
      // elas falam do arquivo antigo, e um "não mudou" deixaria o aparelho com a tela velha.
      const q = new Headers(req.headers); for (const k of ['if-none-match', 'if-modified-since']) q.delete(k);
      const r = await base.fetch(new Request(req, {headers: q}), env, ctx);
      if (r.status !== 200 || !/(java|ecma)script/i.test(r.headers.get('content-type') ?? '')) return r;
      const nova = p === HUB ? comQuadro(await r.text()) : tela ?? await lerTela(env?.ACCESS_DB, telaSha).catch(() => null); if (!nova) return r;
      const h = new Headers(r.headers); for (const k of TIRAR) h.delete(k);
      h.set('Cache-Control', 'private, no-store'); h.set('X-Tata-Salao', 'gestao-0101'); if (p === TELA) void r.body?.cancel().catch(() => {});
      return new Response(nova, {status: 200, headers: h});
    }
    if (!p.startsWith(RAIZ)) return base.fetch(req, env, ctx);
    const rota = p.slice(RAIZ.length), agora = relogio(), db = env?.ACCESS_DB;
    try {
      if (!db) return json(503, {error: 'BANCO'});
      if (rota === 'tela') return req.method === 'POST' ? await receberTela(req, db, telaSha, agora) : json(405, {error: 'METODO'});
      if (rota === 'ingest') return req.method === 'POST' ? await receber(req, env, agora) : json(405, {error: 'METODO'});
      const leitura = {dia, dias, ritmo, turno, ofertas, escala, descontos, premiacao}[rota];
      if (!leitura && rota !== 'conferir') return json(404, {error: 'ROTA'});
      if (req.method !== (rota === 'conferir' ? 'POST' : 'GET')) return json(405, {error: 'METODO'});
      if (cruzado(req, u) || rota === 'conferir' && req.headers.get('Origin') !== u.origin) return json(403, {error: 'ORIGEM'});
      const a = await acesso(quem, req, env, ctx, NA_GESTAO.has(rota) ? 'gestao' : 'salao'); if (a.erro) return a.erro;
      await garantir(db);
      return rota === 'conferir' ? await conferir(req, db, a, agora) : await leitura(u, db, a, agora, casa);
    } catch {return json(503, {error: 'INDISPONIVEL'});}
  }};
}
