// Entrada da revisão 07/12-l da linhagem tata-delivery-os: a k inteira (Estação R6, sessão, cadeia, R84, TVs) com a rota da
// Gerência que entrega os cinco links das TVs. Todo o resto segue para a k sem mudança.
//   GET /api/gerencia/tvs → só para quem passa na porta do dono do canal de ações (a mesma de /api/actions/capability);
//   os códigos vêm do segredo TV_CODIGOS_GERENCIA ({tela: código}) e cada um precisa bater com o SHA-256 já publicado em
//   TV_TOKENS_SHA256 — código que não confere não sai. Sem cache, sem parâmetro, sem escrita.
export const TITULOS={'sushi-1':'Sushi · tela 1 (Combinados + Duplas)','sushi-2':'Sushi · tela 2 (Enrolados)','sushi-3':'Sushi · tela 3 (Sushi Quentes)','cozinha-1':'Cozinha · tela 1','motoboys':'Painel dos motoboys'};
const json=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
export function gerenciaTVsRoute(base){
 return async(req,env,ctx)=>{
  const u=new URL(req.url);if(u.pathname!=='/api/gerencia/tvs')return null;
  if(req.method!=='GET')return json(405,{error:'METHOD'});
  const site=req.headers.get('Sec-Fetch-Site');if(site==='cross-site'||site==='same-site')return json(403,{error:'ORIGIN'});
  if(u.search)return json(400,{error:'SEM_PARAMETROS'});
  const porta=await base.fetch(new Request(u.origin+'/api/actions/capability',{method:'GET',headers:req.headers}),env,ctx);await porta.body?.cancel();
  if(porta.status!==200)return json(401,{error:'AUTH_REQUIRED'});
  let cod,hashes;try{cod=JSON.parse(env.TV_CODIGOS_GERENCIA??'null');hashes=JSON.parse(env.TV_TOKENS_SHA256??'null')}catch{return json(503,{error:'NOT_CONFIGURED'})}
  if(!cod||!hashes||typeof cod!=='object')return json(503,{error:'NOT_CONFIGURED'});
  const telas=[];
  for(const tela of Object.keys(TITULOS)){const c=cod[tela];if(typeof c!=='string'||!/^[A-Z2-7]{16}$/.test(c))return json(503,{error:'NOT_CONFIGURED'});
   const h=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(c)));if(h!==hashes[tela])return json(503,{error:'MISMATCH'});
   telas.push({tela,titulo:TITULOS[tela],url:u.origin+'/tv#t='+c.match(/.{4}/g).join('-')})}
  return json(200,{telas});
 };
}
