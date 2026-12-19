// Salão · resultado do dia (r1, 19/12). Duas lacunas que César viu em "Resultados do salão":
//  1. Não havia NENHUM total do dia: a tela só mostrava as mesas abertas no instante (retrato parcial) e sumia
//     3 min depois que a leitura parava. Aqui a nuvem guarda, a cada leitura ACEITA da ponte assinada do caixa,
//     cada lançamento de mesa visto hoje (uma linha por item, sem duplicar) e cada atendimento de mesa visto.
//  2. O quadro "Fechamento" recebia sempre `history:null`. Aqui ele lê os fechamentos que a própria ponte já grava
//     no D1 (reader_daily_history_r76, kind 'salon') e diz quando os dias mais recentes ainda não chegaram.
// Verdade conservadora: só entra o que a leitura VIU. Lançamento que a leitura não pegou não entra; lançamento
// cancelado depois de visto continua contado (a fonte não avisa cancelamento). Por isso o rótulo é sempre
// "parcial · visto pela leitura", nunca fechamento financeiro. Pessoas só somam quando a fonte informa.
import {historyStore} from './history-store-r76.candidate.mjs';

export const SCHEMA_SALAO_DIA = [
 "CREATE TABLE IF NOT EXISTS salao_dia_item_r1 (unit TEXT NOT NULL CHECK(unit='ITAIM'), dia TEXT NOT NULL CHECK(length(dia)=10), item TEXT NOT NULL CHECK(length(item)<=160), identificado INTEGER NOT NULL CHECK(identificado IN (0,1)), mesa INTEGER NOT NULL, sku TEXT, quantidade REAL NOT NULL CHECK(quantidade>0), lancado INTEGER, turno TEXT NOT NULL CHECK(turno IN ('almoco','jantar','fora','desconhecido')), visto_primeiro INTEGER NOT NULL, visto_ultimo INTEGER NOT NULL, PRIMARY KEY(unit,dia,item))",
 "CREATE TABLE IF NOT EXISTS salao_dia_mesa_r1 (unit TEXT NOT NULL CHECK(unit='ITAIM'), dia TEXT NOT NULL CHECK(length(dia)=10), atendimento TEXT NOT NULL CHECK(length(atendimento)<=160), mesa INTEGER NOT NULL, pessoas INTEGER, visto_primeiro INTEGER NOT NULL, visto_ultimo INTEGER NOT NULL, PRIMARY KEY(unit,dia,atendimento))",
 "CREATE TABLE IF NOT EXISTS salao_dia_cobertura_r1 (unit TEXT NOT NULL CHECK(unit='ITAIM'), dia TEXT NOT NULL CHECK(length(dia)=10), observacoes INTEGER NOT NULL, primeira INTEGER NOT NULL, ultima INTEGER NOT NULL, maior_lacuna INTEGER NOT NULL, PRIMARY KEY(unit,dia))"
];
export const RETER_DIAS = 45;
// Lacuna que muda a leitura: acima disso a tela avisa que pode faltar lançamento.
export const LACUNA_AVISO_MS = 10 * 60_000;
// Lacunas só contam dentro do serviço (a partir das 10h; o dia de SP termina à meia-noite).
const SERVICO_INICIO = 600;

const fmtDia = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'});
const fmtMin = new Intl.DateTimeFormat('en-GB', {timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
export const diaSP = t => fmtDia.format(t);
const minutoSP = t => {const [h, m] = fmtMin.format(t).split(':').map(Number); return h * 60 + m;};
const voltaDia = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);
const inteiroOk = x => Number.isSafeInteger(x) && x >= 0;
const qtdOk = x => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 10000;
const TURNOS = new Set(['almoco', 'jantar', 'fora', 'desconhecido']);

let prontas = new WeakMap();
async function garantirTabelas(db) {
 if (prontas.get(db)) return;
 for (const s of SCHEMA_SALAO_DIA) await db.prepare(s).bind().run();
 prontas.set(db, true);
}
export function _reiniciarTabelasParaTeste() {prontas = new WeakMap();}

/**
 * Chave estável de cada lançamento. Com item_ref da fonte, ela é a chave. Sem item_ref, usa comanda + produto +
 * horário de lançamento + ordem entre iguais NA MESMA leitura (a fonte devolve as linhas de uma comanda sempre na
 * mesma ordem); esses ficam marcados como "sem identificação" para a tela poder dizer quantos são.
 */
export function chavesDosLancamentos(linhas) {
 const ordem = new Map();
 return linhas.map(i => {
  if (typeof i.item_ref === 'string' && i.item_ref.length > 0 && i.item_ref.length <= 120) return {item: 'r:' + i.item_ref, identificado: 1};
  const base = 'c:' + String(i.comanda_ref ?? '?') + '|' + String(i.sku ?? '?') + '|' + String(Number.isFinite(i.lancado) ? i.lancado : '?');
  const n = (ordem.get(base) ?? 0) + 1; ordem.set(base, n);
  return {item: (base + '|' + n).slice(0, 160), identificado: 0};
 });
}

/**
 * Recebe o salão JÁ VALIDADO por salaoV120 (status OBSERVED_SHADOW, leitura com até 3 min) e guarda o que é de hoje.
 * Devolve o motivo (para teste e diagnóstico).
 */
export async function acumularSalao(db, salao, now) {
 if (!db || salao?.status !== 'OBSERVED_SHADOW' || !Number.isFinite(salao.observed_at) || !Array.isArray(salao.linhas) || !Array.isArray(salao.mesas)) return 'sem_leitura';
 const t = salao.observed_at; if (t > now || now - t > 180_000) return 'leitura_antiga';
 const dia = diaSP(t);
 await garantirTabelas(db);
 // Cobertura: quantas leituras, primeira/última e a maior lacuna dentro do serviço.
 const cob = await db.prepare('SELECT observacoes,primeira,ultima,maior_lacuna FROM salao_dia_cobertura_r1 WHERE unit=? AND dia=?').bind('ITAIM', dia).first();
 if (cob && t <= cob.ultima) return 'repetida';
 if (!cob) await db.prepare('DELETE FROM salao_dia_item_r1 WHERE unit=? AND dia<?').bind('ITAIM', voltaDia(dia, RETER_DIAS)).run(),
  await db.prepare('DELETE FROM salao_dia_mesa_r1 WHERE unit=? AND dia<?').bind('ITAIM', voltaDia(dia, RETER_DIAS)).run(),
  await db.prepare('DELETE FROM salao_dia_cobertura_r1 WHERE unit=? AND dia<?').bind('ITAIM', voltaDia(dia, RETER_DIAS)).run();
 // Lacuna só conta a partir da primeira leitura do serviço (10h): a madrugada e a abertura não viram aviso.
 const lacuna = cob && minutoSP(cob.ultima) >= SERVICO_INICIO ? t - cob.ultima : 0;
 await db.prepare('INSERT INTO salao_dia_cobertura_r1(unit,dia,observacoes,primeira,ultima,maior_lacuna) VALUES(?,?,1,?,?,0) ON CONFLICT(unit,dia) DO UPDATE SET observacoes=observacoes+1,ultima=excluded.ultima,maior_lacuna=MAX(maior_lacuna,?)').bind('ITAIM', dia, t, t, lacuna).run();
 // Lançamentos: só os lançados hoje (SP). Quantidade = a última vista (a fonte pode revisar a linha).
 const chaves = chavesDosLancamentos(salao.linhas);
 let itens = 0;
 for (let k = 0; k < salao.linhas.length; k++) {
  const i = salao.linhas[k];
  if (!inteiroOk(i.mesa) || !qtdOk(i.quantidade)) continue;
  const lancado = Number.isFinite(i.lancado) && i.lancado <= now ? i.lancado : null;
  if (lancado !== null && diaSP(lancado) !== dia) continue;
  const turno = TURNOS.has(i.turno) ? i.turno : 'desconhecido';
  await db.prepare('INSERT INTO salao_dia_item_r1(unit,dia,item,identificado,mesa,sku,quantidade,lancado,turno,visto_primeiro,visto_ultimo) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(unit,dia,item) DO UPDATE SET quantidade=excluded.quantidade,visto_ultimo=excluded.visto_ultimo')
   .bind('ITAIM', dia, chaves[k].item, chaves[k].identificado, i.mesa, typeof i.sku === 'string' ? i.sku.slice(0, 32) : null, i.quantidade, lancado, turno, t, t).run();
  itens++;
 }
 // Atendimentos de mesa: ref da fonte, senão mesa + abertura. Pessoas = o maior número informado.
 for (const s of salao.mesas) {
  if (!inteiroOk(s.mesa) || s.mesa === 0) continue;
  const atendimento = (typeof s.ref === 'string' && s.ref ? 'r:' + s.ref : 'm:' + s.mesa + '|' + (Number.isFinite(s.abertura) ? s.abertura : diaSP(t))).slice(0, 160);
  const pessoas = inteiroOk(s.pessoas) && s.pessoas <= 200 ? s.pessoas : null;
  await db.prepare('INSERT INTO salao_dia_mesa_r1(unit,dia,atendimento,mesa,pessoas,visto_primeiro,visto_ultimo) VALUES(?,?,?,?,?,?,?) ON CONFLICT(unit,dia,atendimento) DO UPDATE SET pessoas=CASE WHEN excluded.pessoas IS NULL THEN pessoas WHEN pessoas IS NULL THEN excluded.pessoas ELSE MAX(pessoas,excluded.pessoas) END,visto_ultimo=excluded.visto_ultimo')
   .bind('ITAIM', dia, atendimento, s.mesa, pessoas, t, t).run();
 }
 return itens ? 'gravado' : 'sem_lancamento';
}

/** Resumo de hoje (ou do dia pedido) para a tela. Nunca estima: o que não foi visto fica fora e a tela diz isso. */
export async function resumoDoDia(db, now, dia = diaSP(now)) {
 try {
  await garantirTabelas(db);
  const cob = await db.prepare('SELECT observacoes,primeira,ultima,maior_lacuna FROM salao_dia_cobertura_r1 WHERE unit=? AND dia=?').bind('ITAIM', dia).first();
  if (!cob) return {schema: 'deliveryos-salao-dia@1', dia, status: 'SEM_OBSERVACAO', parcial: true};
  const tot = await db.prepare("SELECT COUNT(*) AS lancamentos, COALESCE(SUM(quantidade),0) AS itens, COALESCE(SUM(CASE WHEN identificado=0 THEN 1 ELSE 0 END),0) AS sem_id, COALESCE(SUM(CASE WHEN turno='almoco' THEN quantidade ELSE 0 END),0) AS almoco, COALESCE(SUM(CASE WHEN turno='jantar' THEN quantidade ELSE 0 END),0) AS jantar, COALESCE(SUM(CASE WHEN turno IN ('fora','desconhecido') THEN quantidade ELSE 0 END),0) AS outros FROM salao_dia_item_r1 WHERE unit=? AND dia=?").bind('ITAIM', dia).first();
  const mes = await db.prepare('SELECT COUNT(*) AS mesas, SUM(pessoas) AS pessoas, COALESCE(SUM(CASE WHEN pessoas IS NULL THEN 1 ELSE 0 END),0) AS sem_pessoas FROM salao_dia_mesa_r1 WHERE unit=? AND dia=?').bind('ITAIM', dia).first();
  const top = await db.prepare('SELECT sku, SUM(quantidade) AS q FROM salao_dia_item_r1 WHERE unit=? AND dia=? AND sku IS NOT NULL GROUP BY sku ORDER BY q DESC, sku LIMIT 5').bind('ITAIM', dia).all();
  return {
   schema: 'deliveryos-salao-dia@1', dia, status: 'OBSERVED_PARTIAL', parcial: true,
   itens: tot.itens, lancamentos: tot.lancamentos, sem_identificacao: tot.sem_id,
   turnos: {almoco: tot.almoco, jantar: tot.jantar, outros: tot.outros},
   mesas: mes.mesas, pessoas: mes.mesas && mes.sem_pessoas < mes.mesas ? mes.pessoas : null, mesas_sem_pessoas: mes.sem_pessoas,
   mais_pedidos: (top.results ?? []).map(r => ({sku: r.sku, quantidade: r.q})),
   cobertura: {observacoes: cob.observacoes, primeira: cob.primeira, ultima: cob.ultima, maior_lacuna_min: Math.round(cob.maior_lacuna / 60000), lacuna_relevante: cob.maior_lacuna > LACUNA_AVISO_MS}
  };
 } catch {return null;}
}

/** Último fechamento do salão que a ponte já gravou, e quais dias encerrados ainda não chegaram. */
export async function ultimoFechamento(store, now, janela = 10) {
 const ontem = voltaDia(diaSP(now), 1), de = voltaDia(ontem, janela - 1);
 const rows = await store.range('salon', de, ontem);
 if (rows === null) return {status: 'INDISPONIVEL'};
 if (!rows.length) return {status: 'SEM_FECHAMENTO', janela_de: de, janela_ate: ontem};
 const r = rows.at(-1), faltando = [];
 for (let d = voltaDia(ontem, 0); d > r.day; d = voltaDia(d, 1)) faltando.push(d);
 return {status: 'FECHAMENTO_OBSERVADO', dia: r.day, vendas: r.sales, itens: r.units, almoco: r.lunch_units, jantar: r.dinner_units, outros: r.outside_units, sem_horario: r.quarantined_units, faltando: faltando.reverse(), parcial: true};
}

/** Dias encerrados do D1 depois do acervo fixo, no formato de linha do acervo do histórico por período. */
export async function diasDepoisDoAcervo(store, ultimoDoAcervo, now) {
 const ontem = voltaDia(diaSP(now), 1);
 if (!/^\d{4}-\d{2}-\d{2}$/.test(ultimoDoAcervo ?? '') || ultimoDoAcervo >= ontem) return [];
 const de = voltaDia(ultimoDoAcervo, -1), rows = await store.range('salon', (Date.parse(ontem) - Date.parse(de)) / 86400000 > 365 ? voltaDia(ontem, 365) : de, ontem);
 // Formato do acervo: [dia, registros, produtos, conciliados, com horário, 11h–15h, 18h–00h, outros]. "Conciliados" não
 // existe no fechamento observado: fica null e nenhuma soma do período o usa. O último campo marca a fonte.
 return (rows ?? []).map(r => [r.day, r.sales, r.units, null, r.units - r.quarantined_units, r.lunch_units, r.dinner_units, r.outside_units, 'fechamento_observado']);
}

export {historyStore};
