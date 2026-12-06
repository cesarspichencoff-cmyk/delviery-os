'use strict';
// Candidate transport adapter. No automatic start; no new service. Reuse the
// original supervisor through an asynchronous child to avoid gateway deadlock.
// 06/12: AVISO com 2 a 9 sacolas (mesma regra do binding e do núcleo).
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),{createClient,journal}=require('./actions-app-r84-client.candidate.cjs'),B=require('./actions-app-r84-binding.cjs');
const validRequest=r=>r&&/^\d{4}$/.test(r.code)&&['PRONTO','AVISO'].includes(r.type)&&B.validN(r.type,r.n);
function supervisor(script=path.join(__dirname,'executar-app-r84.candidate.cjs'),launch=cp.spawn){
 const run=args=>new Promise((resolve,reject)=>{const ch=launch(process.execPath,[script,...args],{cwd:__dirname,windowsHide:true,stdio:['ignore','pipe','ignore']});let out='',failed=false;ch.stdout.on('data',b=>{out+=b;if(out.length>16384){failed=true;ch.kill()}});ch.once('error',reject);ch.once('close',code=>{if(failed||code!==0)return reject(Error('SUPERVISOR_RESULT_UNKNOWN'));try{resolve(JSON.parse(out))}catch{reject(Error('SUPERVISOR_RECEIPT_INVALID'))}});});
 return {async prepare(r){if(!validRequest(r))return null;const z=await run(['--prepare-app',r.type,r.code]);return z.state==='ELIGIBLE_READ_ONLY'?z.proof:null},async execute(c){if(!B.validClaim(c))return 'BLOCKED';return B.result(await run(['--execute-app',c.type,c.code,B.confirmation(c),JSON.stringify(c)]))}}
}
function createLocalTransport({base,sign,clock,root,adapter=supervisor(),fetcher=fetch,allowedOrigin}){
 if(typeof sign!=='function'||typeof clock!=='function'||!root||!allowedOrigin||new URL(base).origin!==allowedOrigin||new URL(base).pathname!=='/')throw Error('TRANSPORT_CONFIG_REQUIRED');
 const origin=new URL(base).origin;
 if(!origin.startsWith('https://')&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('TLS_REQUIRED');
 const post=async packet=>{const r=await fetcher(origin+'/api/actions/bridge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(packet),redirect:'error',signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error('BRIDGE_HTTP_'+r.status);return r.json()};
 return createClient({post,sign,clock,prepare:adapter.prepare,execute:adapter.execute,ledger:journal(root)});
}
module.exports={supervisor,createLocalTransport,validRequest};
