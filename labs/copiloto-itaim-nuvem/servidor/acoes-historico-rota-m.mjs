// Revisão 07/12-m: duas leituras novas, ambas atrás da porta do dono do canal de ações (a de /api/actions/capability),
// GET, mesma origem, sem parâmetros, sem cache.
//   GET /api/acoes/hoje            → ações R84 FINAIS de hoje (SP): código curto, tipo, n, resultado, hora. Sem cliente.
//                                    É o "confirmado" das sacolas: aviso que a equipe conferiu e o caixa enviou.
//   GET /api/historico/desempenho  → grava (no máximo a cada 10 min, e só se mudou) o resumo medido do dia por turno e
//                                    devolve a referência histórica dos dias anteriores (mesmo turno), por comanda,
//                                    praça e produto (indireta). Tabela nova e aditiva: desempenho_dia.
import {amostrasDoDia,referencias,diaDe,DIAS_JANELA,CANAL} from './historico-desempenho.js';
const json=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export const SCHEMA_DESEMPENHO="CREATE TABLE IF NOT EXISTS desempenho_dia (unit TEXT NOT NULL CHECK(unit='ITAIM'), dia TEXT NOT NULL CHECK(length(dia)=10), canal TEXT NOT NULL, body TEXT NOT NULL CHECK(length(body)<=262144), atualizado INTEGER NOT NULL, PRIMARY KEY(unit,dia,canal))";
const GRAVAR_MS=10*60_000;
async function porta(base,req,env,ctx,u){const p=await base.fetch(new Request(u.origin+'/api/actions/capability',{method:'GET',headers:req.headers}),env,ctx);await p.body?.cancel();return p.status===200}
export function acoesHistoricoRoute(base,{clock=Date.now}={}){
 return async(req,env,ctx)=>{
  const u=new URL(req.url);if(u.pathname!=='/api/acoes/hoje'&&u.pathname!=='/api/historico/desempenho')return null;
  if(req.method!=='GET')return json(405,{error:'METHOD'});
  const site=req.headers.get('Sec-Fetch-Site');if(site==='cross-site'||site==='same-site')return json(403,{error:'ORIGIN'});
  if(u.search)return json(400,{error:'SEM_PARAMETROS'});
  if(!await porta(base,req,env,ctx,u))return json(401,{error:'AUTH_REQUIRED'});
  const db=env.ACCESS_DB,now=clock(),hoje=diaDe(now);
  if(u.pathname==='/api/acoes/hoje'){
   let rs;try{rs=(await db.prepare("SELECT payload FROM app_action_r84 WHERE state='FINAL' ORDER BY expires DESC LIMIT 300").bind().all()).results??[]}catch{return json(503,{error:'UNAVAILABLE'})}
   const acoes=[];for(const r of rs){let x;try{x=JSON.parse(r.payload)}catch{continue}const at=Number.isSafeInteger(x.confirmedAt)?x.confirmedAt:x.created;
    if(!Number.isSafeInteger(at)||diaDe(at)!==hoje||!/^\d{4}$/.test(x.code??'')||!['PRONTO','AVISO'].includes(x.type))continue;
    acoes.push({code:x.code,type:x.type,n:x.type==='AVISO'&&Number.isInteger(x.n)?x.n:null,result:String(x.result??''),at})}
   acoes.sort((a,b)=>a.at-b.at);return json(200,{dia:hoje,acoes});
  }
  try{await db.prepare(SCHEMA_DESEMPENHO).bind().run()}catch{return json(503,{error:'UNAVAILABLE'})}
  // Medição do dia a partir da MESMA leitura que a tela recebe (nada que o navegador mande é gravado).
  let gravado=false;
  try{const r=await base.fetch(new Request(u.origin+'/api/operacao-real',{method:'GET',headers:req.headers}),env,ctx);
   if(r.status===200){const v=await r.json(),a=amostrasDoDia(v,now);
    if(a&&Object.keys(a.turnos).length){const body=JSON.stringify(a);const old=await db.prepare('SELECT body,atualizado FROM desempenho_dia WHERE unit=? AND dia=? AND canal=?').bind('ITAIM',hoje,CANAL).first();
     if(!old||(old.body!==body&&now-old.atualizado>=GRAVAR_MS)){await db.prepare('INSERT INTO desempenho_dia(unit,dia,canal,body,atualizado) VALUES(?,?,?,?,?) ON CONFLICT(unit,dia,canal) DO UPDATE SET body=excluded.body,atualizado=excluded.atualizado').bind('ITAIM',hoje,CANAL,body,now).run();gravado=true}}}
   else await r.body?.cancel();
  }catch{}
  let linhas=[];try{const desde=diaDe(now-DIAS_JANELA*86400_000);linhas=((await db.prepare('SELECT dia,body FROM desempenho_dia WHERE unit=? AND canal=? AND dia>=? ORDER BY dia').bind('ITAIM',CANAL,desde).all()).results??[]).map(l=>{try{return {dia:l.dia,body:JSON.parse(l.body)}}catch{return null}}).filter(Boolean)}catch{return json(503,{error:'UNAVAILABLE'})}
  const dias=linhas.map(l=>l.dia);
  return json(200,{dia:hoje,canal:CANAL,gravado,dias_registrados:dias,referencias:{ALMOCO:referencias(linhas,'ALMOCO',hoje),JANTAR:referencias(linhas,'JANTAR',hoje)}});
 };
}
