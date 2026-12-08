// Bancada visual da TATÁ Central (revisão 08/12-v). Só local, só para olhar: node qa/central-v-tela.mjs <corpo-real> [porta]
// Serve os assets, a camada central-v com o perfil escolhido por ?perfil= (SÓ nesta bancada) e /api/operacao-real com o
// corpo real dado, com os horários deslocados para agora (leitura real, horário sintético: não é prova de produção).
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
const raiz=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),corpo=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),porta=Number(process.argv[3]||5480);
const {centralTata}=await import(pathToFileURL(path.join(raiz,'servidor','central-v.mjs')).href);
const tipos={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json'};
const ASSETS={fetch:async r=>{const p=decodeURIComponent(new URL(r.url).pathname);const f=path.join(raiz,'assets',p);return f.startsWith(path.join(raiz,'assets'))&&fs.existsSync(f)&&fs.statSync(f).isFile()?new Response(fs.readFileSync(f),{headers:{'Content-Type':tipos[path.extname(f)]??'application/octet-stream'}}):new Response('não há',{status:404})}};
const desloca=(x,d)=>Array.isArray(x)?x.map(y=>desloca(y,d)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,/(_at|At)$/.test(k)&&Number.isSafeInteger(v)&&v>1.6e12?v+d:desloca(v,d)])):x;
const base={fetch:async req=>{const u=new URL(req.url);if(u.pathname==='/api/operacao-real')return Response.json(desloca(corpo,Date.now()-3000-corpo.observed_at));if(u.pathname==='/api/previsao-diaria')return Response.json({},{status:404});return ASSETS.fetch(req)}};
http.createServer(async(q,s)=>{const u=new URL(q.url,'http://127.0.0.1:'+porta),perfil=u.searchParams.get('perfil')||'dono';
 const h=centralTata(base,{perfil:async()=>perfil==='nenhum'?null:perfil});
 const r=await h.fetch(new Request(u,{method:q.method,headers:q.headers}),{ASSETS},{});
 s.writeHead(r.status,Object.fromEntries(r.headers));s.end(Buffer.from(await r.arrayBuffer()));
}).listen(porta,'127.0.0.1',()=>console.log('bancada central-v em http://127.0.0.1:'+porta+'/central?perfil=dono'));
