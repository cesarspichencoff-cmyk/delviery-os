// Revisão 19/12 · Resultados do salão. Embrulha a entrada vigente sem mexer nela (mesmo padrão de historico-receptor-n):
//  · POST /api/reader-detail/ingest aceito (200): depois da resposta (waitUntil), relê a MESMA leitura vigente que a
//    tela recebe e guarda os lançamentos e atendimentos de mesa de hoje (salao-dia-r1). Nunca altera, atrasa ou
//    derruba a ingestão; falha aqui é engolida.
//  · GET /api/operacao-real com 200: acrescenta salao.dia (hoje até agora) e salao.fechamento (último dia encerrado
//    que a ponte já gravou em reader_daily_history_r76). A porta de acesso continua sendo a da entrada vigente: só
//    acrescenta campos a uma resposta que ela já autorizou.
//  · GET /historico?refino=periodo com 200: refaz a página com o acervo fixo + os dias encerrados do D1 depois dele.
//    Só substitui a página que a entrada vigente já autorizou (200); 401/403/503 passam intactos.
import {detailReceiver} from './receiver-lente-20261205.mjs';
import {salaoV120} from './adaptadores-salao-atores-r9.mjs';
import {acumularSalao, resumoDoDia, ultimoFechamento, diasDepoisDoAcervo, historyStore} from './salao-dia-r1.mjs';
import {referenceProductName} from './nomes-referencia-v73.mjs';
const nome=sku=>{try{return referenceProductName(sku)??referenceProductName(String(sku).replaceAll('.',''))??null}catch{return null}};
export const comNomes=dia=>dia&&Array.isArray(dia.mais_pedidos)?{...dia,mais_pedidos:dia.mais_pedidos.map(x=>({...x,nome:nome(x.sku)}))}:dia;

export async function acumularDoReceptor(env, now, {ler} = {}) {
 const v = ler ? await ler(env, now) : await (async () => {
  const r = await detailReceiver({db: env.ACCESS_DB, clock: () => now}).read(true);
  if (r.status !== 200) {await r.body?.cancel(); return null;}
  return r.json();
 })();
 if (!v) return 'sem_leitura';
 return acumularSalao(env.ACCESS_DB, salaoV120(v, now), now);
}

export function salaoResultadosDia(base, {clock = Date.now, ler, historico} = {}) {
 return {async fetch(req, env, ctx) {
  const u = new URL(req.url), p = u.pathname, db = env?.ACCESS_DB;
  const res = await base.fetch(req, env, ctx);
  if (!db) return res;
  if (req.method === 'POST' && p === '/api/reader-detail/ingest' && res.status === 200) {
   const pr = acumularDoReceptor(env, clock(), {ler}).catch(() => 'erro');
   if (typeof ctx?.waitUntil === 'function') ctx.waitUntil(pr); else await pr;
   return res;
  }
  if (req.method === 'GET' && p === '/api/operacao-real' && res.status === 200 && res.headers.get('Content-Type')?.includes('application/json')) {
   let body;
   try {body = await res.clone().json();} catch {return res;}
   if (body?.schema !== 'deliveryos-real-viewmodels@1' || !body.salao || typeof body.salao !== 'object') return res;
   const now = clock();
   const [dia, fechamento] = await Promise.all([
    resumoDoDia(db, now).then(comNomes).catch(() => null),
    ultimoFechamento(historyStore(db, {clock: () => now}), now).catch(() => ({status: 'INDISPONIVEL'}))
   ]);
   const h = new Headers(res.headers); h.delete('Content-Length'); h.delete('ETag');
   return new Response(JSON.stringify({...body, salao: {...body.salao, dia, fechamento}}), {status: 200, headers: h});
  }
  if (req.method === 'GET' && p === '/historico' && u.searchParams.get('refino') === 'periodo' && res.status === 200 && historico) {
   try {
    const now = clock(), ultimo = historico.ultimoDiaDoAcervo();
    const novos = await diasDepoisDoAcervo(historyStore(db, {clock: () => now}), ultimo, now);
    if (!novos.length) return res;
    await res.body?.cancel();
    return historico.pagina(u, historico.acervo().concat(novos));
   } catch {return res;}
  }
  return res;
 }};
}
