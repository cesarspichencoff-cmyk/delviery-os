// Revisão 07/12-n: o histórico de desempenho acumula pelo RECEPTOR que já existe, sem tela aberta e sem infraestrutura nova.
// Depois de cada ingestão ACEITA (200) em POST /api/reader-detail/ingest — a ponte assinada do caixa —, a nuvem relê a
// MESMA leitura vigente que a tela recebe (detailReceiver.read + vigenteComCadeia, o mesmo D1) e grava o resumo medido
// do dia (amostrasDoDia) na tabela aditiva desempenho_dia da revisão m. Regras de escrita iguais às da m: no máximo uma
// gravação a cada 10 min e só se o resumo mudou. Roda depois da resposta (waitUntil): nunca altera, atrasa ou derruba a
// ingestão; qualquer falha aqui é engolida e a ingestão segue 200. Nada que venha do navegador é gravado.
import {amostrasDoDia,diaDe,CANAL} from './historico-desempenho.js';
import {SCHEMA_DESEMPENHO} from './acoes-historico-rota-m.mjs';
import {detailReceiver} from './receiver-lente-20261205.mjs';
import {lerCadeia,vigenteComCadeia} from './delivery-cadeia-20261206.mjs';
export const GRAVAR_MS=10*60_000;
export async function leituraDoReceptor(env,now){
 const r=await detailReceiver({db:env.ACCESS_DB,clock:()=>now}).read(true);
 if(r.status!==200){await r.body?.cancel();return null}
 const v=await r.json(),vc=vigenteComCadeia(v,await lerCadeia(env.ACCESS_DB),now);
 return {schema:'deliveryos-real-viewmodels@1',unit:'ITAIM',demonstracao:false,delivery:vc.delivery};
}
/** Grava o resumo do dia a partir do receptor. Devolve o motivo (para teste e diagnóstico): gravado|recente|igual|sem_amostra|sem_leitura. */
export async function gravarDoReceptor(env,{now,ler=leituraDoReceptor}){
 const db=env.ACCESS_DB,dia=diaDe(now);
 await db.prepare(SCHEMA_DESEMPENHO).bind().run();
 const old=await db.prepare('SELECT body,atualizado FROM desempenho_dia WHERE unit=? AND dia=? AND canal=?').bind('ITAIM',dia,CANAL).first();
 if(old&&now-old.atualizado<GRAVAR_MS)return 'recente';
 const v=await ler(env,now);if(!v)return 'sem_leitura';
 const a=amostrasDoDia(v,now);if(!a||!Object.keys(a.turnos).length)return 'sem_amostra';
 const body=JSON.stringify(a);if(old&&old.body===body)return 'igual';
 await db.prepare('INSERT INTO desempenho_dia(unit,dia,canal,body,atualizado) VALUES(?,?,?,?,?) ON CONFLICT(unit,dia,canal) DO UPDATE SET body=excluded.body,atualizado=excluded.atualizado').bind('ITAIM',dia,CANAL,body,now).run();
 return 'gravado';
}
export function historicoNoReceptor(base,{clock=Date.now,ler}={}){
 return {async fetch(req,env,ctx){
  const res=await base.fetch(req,env,ctx);
  if(req.method==='POST'&&res.status===200&&env?.ACCESS_DB&&new URL(req.url).pathname==='/api/reader-detail/ingest'){
   const p=gravarDoReceptor(env,{now:clock(),ler}).catch(()=>'erro');
   if(typeof ctx?.waitUntil==='function')ctx.waitUntil(p);else await p;
  }
  return res;
 }};
}
