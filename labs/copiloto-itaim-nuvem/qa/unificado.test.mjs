// Entrada única 06/12-f: a rota da Estação Tatá R6 responde igual à R6 publicada e o resto segue para a sessão (e).
// node qa/unificado.test.mjs <servidor> [pacote-dry-run.js]
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import {createHash} from 'node:crypto';
const dir=path.resolve(process.argv[2]);
const bundle=process.argv[3]?path.resolve(process.argv[3]):path.join(dir,'worker-revisao-0612-f.mjs');const w=(await import(pathToFileURL(bundle).href)).default; // argv[3]: pacote do wrangler (dry-run)
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const h=x=>createHash('sha256').update(x).digest('hex');const A='a'.repeat(43),B='b'.repeat(43);
const db={prepare:()=>{throw Error('sem banco no teste')}};
const env={STATION_SALAO_SHA256:h(A),STATION_DELIVERY_SHA256:h(B),ACCESS_DB:db};
const call=async(q,{tok,method='GET',hd={}}={})=>{const headers={...hd};if(tok)headers.Authorization='Bearer '+tok;const r=await w.fetch(new Request('https://x/api/estacao-tata/operacional'+q,{method,headers}),env,{waitUntil(){}});return r.status};
t('anônimo 401',await call('?sector=salao')===401);
t('setor cruzado 403',await call('?sector=delivery',{tok:A})===403);
t('setor cruzado inverso 403',await call('?sector=salao',{tok:B})===403);
t('escrita 405',await call('?sector=salao',{tok:A,method:'POST'})===405);
t('Origin 403',await call('?sector=salao',{tok:A,hd:{Origin:'https://e.invalid'}})===403);
t('Cookie 403',await call('?sector=delivery',{tok:B,hd:{Cookie:'a=1'}})===403);
t('escopo extra 400',await call('?sector=salao&x=1',{tok:A})===400);
t('fonte indisponível vira 503, nunca erro',await call('?sector=salao',{tok:A})===503);
t('sem hashes configurados 503',(await w.fetch(new Request('https://x/api/estacao-tata/operacional?sector=salao',{headers:{Authorization:'Bearer '+A}}),{ACCESS_DB:db},{}) ).status===503);
const r=await w.fetch(new Request('https://x/api/operacao-real?unit_id=OUTRA'),env,{waitUntil(){}});t('rota da aplicação segue para a sessão (unidade alheia '+r.status+')',r.status===403);
const r2=await w.fetch(new Request('https://x/api/reader-detail/ingest'),env,{waitUntil(){}});t('ingestão GET segue para a sessão (405)',r2.status===405);
const src=fs.readFileSync(path.join(dir,'worker-revisao-0612-f.mjs'),'utf8');
t('estação importada byte a byte da R6 publicada (sha256)',h(fs.readFileSync(path.join(dir,'station-operational-r6-20261205.mjs')))==='d67203884e705a17e5eeed5d3f67231a92a0081468f7c149bb0dcb3628beb55d');
t('uma entrada só: sessão com cadeia + reconexão + estação',/worker-session-r101-cadeia\.mjs/.test(src)&&/retryNavigation/.test(src)&&/createStationRoute/.test(src)&&!/worker-revisao-cesar-0512/.test(src));
// Fiação da cadeia no Worker empacotado: ingestão aceita grava reader_delivery_cadeia (argv[4] = pasta dos pacotes reais).
if(process.argv[4]){const {DatabaseSync}=await import('node:sqlite');const reais=path.resolve(process.argv[4]);
 const {schemaDetail}=await import(pathToFileURL(path.join(dir,'receiver-lente-20261205.mjs')).href);const {schemaCadeia}=await import(pathToFileURL(path.join(dir,'delivery-cadeia-20261206.mjs')).href);
 const {canonical,bytes}=await import(pathToFileURL(path.join(dir,'contrato-gestor-dispatch-overview-r77.candidate.mjs')).href);
 const sq=new DatabaseSync(':memory:');sq.exec(schemaDetail);sq.exec(schemaCadeia);
 const D={prepare(sql){const st=sq.prepare(sql);let a=[];const api={bind:(...x)=>{a=x;return api},run:async()=>{const r=st.run(...a);return {meta:{changes:Number(r.changes)}}},first:async()=>st.get(...a)??null,all:async()=>({results:st.all(...a)})};return api}};
 const kp=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);const pub=Buffer.from(await crypto.subtle.exportKey('raw',kp.publicKey)).toString('hex');
 const tudo=(x,ms)=>Array.isArray(x)?x.map(y=>tudo(y,ms)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,Number.isSafeInteger(v)&&v>1e12?v+ms:tudo(v,ms)])):x;
 const antes=JSON.parse(fs.readFileSync(path.join(reais,'antes-1.json'),'utf8')),corte=JSON.parse(fs.readFileSync(path.join(reais,'unknown-1.json'),'utf8'));
 // Relógio de TESTE só neste processo: o Worker lê Date.now; o pacote real fica no instante dele (21h06 de 05/12).
 const real=Date.now,l=antes,c=corte;let fake=0;Date.now=()=>fake;
 const envio=async o=>{fake=o.captured_at+1500;const e={issued_at:o.captured_at+1000,observation:o,schema:'deliveryos-signed-detail@1',sequence:o.captured_at,source:'itaim-reader-detail'};const sig=new Uint8Array(await crypto.subtle.sign('Ed25519',kp.privateKey,bytes(e)));
  const r=await w.fetch(new Request('https://x/api/reader-detail/ingest',{method:'POST',headers:{'Content-Type':'application/json'},body:canonical({envelope:e,signature:Buffer.from(sig).toString('hex')})}),{...env,ACCESS_DB:D,READER_BRIDGE_PUBLIC_KEY:pub},{waitUntil(){}});return r.status};
 const s1=await envio(l);const row1=sq.prepare('SELECT lista_sequence,cadeia_ok,ultima_sequence FROM reader_delivery_cadeia').get();
 t('Worker empacotado: lista aceita ('+s1+') e cadeia iniciada',s1===200&&row1?.lista_sequence===l.captured_at&&row1.cadeia_ok===1);
 const s2=await envio(c);const row2=sq.prepare('SELECT lista_sequence,cadeia_ok,ultima_sequence,blocos FROM reader_delivery_cadeia').get();
 Date.now=real;
 t('Worker empacotado: corte aceito ('+s2+') e cadeia avançada com a comanda guardada',s2===200&&row2.ultima_sequence===c.captured_at&&row2.cadeia_ok===1&&JSON.parse(row2.blocos).order_context.length===antes.order_context.length);}
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
