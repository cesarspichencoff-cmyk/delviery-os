// Telas informativas da Estação Tatá (revisão 07/12-k). Smart TV sem sessão, sem cookie e sem teclado: cada tela tem um
// código próprio (16 caracteres base32, 80 bits) e o servidor guarda só o SHA-256 dele (env.TV_TOKENS_SHA256, JSON
// {tela: hash}). O código diz a praça; a TV não escolhe nada.
//   GET /tv                 → página (CSP fechada), sem dado nenhum
//   GET /tv/a/<arquivo>     → só o fecho de imports da TV passiva (lista fechada gerada de assets/tv-quadro.js)
//   GET /api/tv/quadro      → Authorization: Bearer <código> → projeção SEM CLIENTE da leitura do caixa:
//        production_tv (código curto, sequência, SKU, quantidade, praça), motoboys_tv (nome do entregador, código),
//        salão só nas telas de quentes e só mesa/produto/quantidade (sem atores), referência histórica setorial.
// Nada de escrita, nada de ação, nada de função administrativa.
import {ARQUIVOS_TV} from './tv-ativos-k.mjs';
export const TELAS={'sushi-1':{mode:'sushi-combinados',titulo:'Sushi 1 · Combinados + Duplas'},'sushi-2':{mode:'sushi-enrolados',titulo:'Sushi 2 · Enrolados'},
 'sushi-3':{mode:'sushi-quentes',titulo:'Sushi 3 · Sushi Quentes'},'cozinha-1':{mode:'cozinha',titulo:'Cozinha 1'},'motoboys':{mode:'motoboys',titulo:'Motoboys'}};
const QUENTES=new Set(['cozinha','sushi-quentes']);
const json=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const igual=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
export const CSP="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
export const PAGINA='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Tatá · TV</title>'+
 '<link rel="stylesheet" href="/tv/a/surfaces/refino-20261201/estilo.css"><link rel="stylesheet" href="/tv/a/tv-quadro.css"></head><body><main id="tv" aria-live="off"></main><p id="tv-conexao" role="status" hidden></p>'+
 '<script type="module" src="/tv/a/tv-quadro.js"></script></body></html>';
/** Salão sem pessoas: mesa, produto, quantidade, praça, lançamento. Equipe, clientes e qualquer outro campo ficam fora. */
export function salaoSemPessoas(s){
 if(!s||typeof s!=='object'||!Array.isArray(s.mesas)||!Array.isArray(s.linhas))return null;
 // Lista FECHADA de campos: o salão real traz garçons, pessoas, histórico e estudo — nada disso vai para a TV.
 return {schema:s.schema,unit:s.unit,status:s.status,reason:s.reason??null,observed_at:s.observed_at,complete:s.complete,autoriza_producao:s.autoriza_producao,
  mesas:s.mesas.map(m=>({mesa:m?.mesa})),linhas:s.linhas.map(i=>({mesa:i?.mesa,sku:i?.sku,produto:i?.produto,quantidade:i?.quantidade,praca:i?.praca,lancado:i?.lancado,comanda_ref:typeof i?.comanda_ref==='string'?'mesa':i?.comanda_ref}))};
}
/** A leitura da TV: o mesmo envelope de /api/operacao-real, só com os blocos sem cliente que a tela usa. */
export function quadro(raw,tela,{salaoV120,referenceForToday,now}){
 const t=TELAS[tela];if(!t)return null;
 const setorial=t.mode==='motoboys'?null:referenceForToday(now);
 return {schema:'tata-tv-quadro@1',tela,mode:t.mode,titulo:t.titulo,server_now:now,v:{schema:'deliveryos-real-viewmodels@1',unit:'ITAIM',demonstracao:false,somente_leitura:true,operational_authority:false,coverage_complete:false,
  observed_at:raw?.captured_at??null,motoboys_tv:raw?.motoboys_tv??null,production_tv:t.mode==='motoboys'?null:raw?.production_tv??null,
  salao:QUENTES.has(t.mode)&&raw?salaoSemPessoas(salaoV120(raw,now)):null,setorial,setorial_reference_at:setorial?now:null}};
}
export function createTVRoute({readSnapshot,salaoV120,referenceForToday,clock=Date.now}){
 return async(req,env)=>{
  const u=new URL(req.url),p=u.pathname;
  if(p!=='/tv'&&!p.startsWith('/tv/a/')&&p!=='/api/tv/quadro')return null;
  if(req.method!=='GET')return json(405,{error:'METHOD'});
  const site=req.headers.get('Sec-Fetch-Site');if(site==='cross-site'||site==='same-site')return json(403,{error:'ORIGIN'});
  if(p==='/tv'){if(u.search)return json(400,{error:'SEM_PARAMETROS'});return new Response(PAGINA,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':CSP,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}})}
  if(p.startsWith('/tv/a/')){
   const rel=p.slice('/tv/a/'.length);if(!Object.hasOwn(ARQUIVOS_TV,rel)||u.search)return json(404,{error:'NAO_ENCONTRADO'});
   const r=await env.ASSETS.fetch(new Request(u.origin+'/'+rel));if(!r.ok)return json(404,{error:'NAO_ENCONTRADO'});
   return new Response(r.body,{headers:{'Content-Type':ARQUIVOS_TV[rel],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}});
  }
  if([...u.searchParams.keys()].length)return json(400,{error:'SEM_PARAMETROS'});
  let mapa;try{mapa=JSON.parse(env.TV_TOKENS_SHA256??'null')}catch{mapa=null}
  if(!mapa||typeof mapa!=='object'||Object.keys(mapa).some(k=>!TELAS[k]||!/^[a-f0-9]{64}$/.test(mapa[k]))||new Set(Object.values(mapa)).size!==Object.keys(mapa).length)return json(503,{error:'NOT_CONFIGURED'});
  const codigo=req.headers.get('Authorization')?.match(/^Bearer ([A-Z2-7]{16})$/)?.[1];if(!codigo)return json(401,{error:'AUTH_REQUIRED'});
  const h=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(codigo)));
  let tela=null;for(const [k,x] of Object.entries(mapa))if(igual(h,x))tela=k;
  if(!tela)return json(403,{error:'SCOPE'});
  try{const raw=await readSnapshot(env),now=clock();return json(200,quadro(raw,tela,{salaoV120,referenceForToday,now}))}catch{return json(503,{error:'SOURCE_UNAVAILABLE'})}
 };
}
