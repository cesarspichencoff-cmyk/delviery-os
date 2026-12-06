'use strict';
// R84 transport, isolated candidate. No service registration or production defaults.
// 06/12: AVISO com 2 a 9 sacolas (mesma regra do binding e do núcleo).
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]&&typeof v[k]==='object'&&!Array.isArray(v[k])?JSON.parse(canonical(v[k])):v[k]])));
const validId=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
const finalStates=new Set(['CONFIRMED','ALREADY_READY','SENT','ALREADY_SENT','BLOCKED','UNCERTAIN']);
function journal(root){fs.mkdirSync(root,{recursive:true});const file=id=>{if(!validId(id))throw Error('BAD_ID');return path.join(root,id+'.json')};const sync=(f,data,mode)=>{const fd=fs.openSync(f,mode);try{fs.writeFileSync(fd,JSON.stringify(data));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}};
return {get(id){try{return JSON.parse(fs.readFileSync(file(id),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}},begin(id){try{sync(file(id),{id,state:'STARTED'},'wx');return true}catch(e){if(e.code==='EEXIST')return false;throw e}},finish(id,result){const f=file(id),tmp=f+'.'+crypto.randomUUID()+'.tmp';sync(tmp,{id,state:'FINAL',result},'wx');fs.renameSync(tmp,f)},pending(){return fs.readdirSync(root).filter(x=>/^[a-f0-9]{32}\.json$/.test(x)).map(x=>this.get(x.slice(0,-5))).filter(x=>x&&['STARTED','FINAL'].includes(x.state))},ack(id){const f=file(id),tmp=f+'.'+crypto.randomUUID()+'.tmp';sync(tmp,{id,state:'ACKED'},'wx');fs.renameSync(tmp,f)}};
}
function createClient({post,sign,prepare,execute,ledger,clock=Date.now}){
 if(!ledger||typeof post!=='function'||typeof sign!=='function')throw Error('TRANSPORT_REQUIRED');
 let busy=false;
 async function send(kind,body){const nonce=crypto.randomBytes(16).toString('hex'),envelope={schema:'deliveryos-action-bridge@1',unit:'ITAIM',issued:clock(),kind,nonce,body};const response=await post({envelope,signature:sign(Buffer.from(canonical(envelope)))});if(!response||response.nonce!==nonce)throw Error('UNBOUND_RESPONSE');return response}
 async function report(id,result){const r=await send('RESULT',{id,result});if(r.state==='FINAL')ledger.ack(id);return r}
 async function tick(){
 if(busy)return {state:'BUSY'};busy=true;
 try{
  for(const entry of ledger.pending()){const outcome=entry.state==='STARTED'?'UNCERTAIN':entry.result;if(entry.state==='STARTED')ledger.finish(entry.id,outcome);const r=await report(entry.id,outcome);if(r.state!=='FINAL')return {state:'RESULT_PENDING'}}
  const r=await send('POLL',{});
  if(r.state==='PREPARE'){if(!validId(r.id)||!/^\d{4}$/.test(r.code)||!['PRONTO','AVISO'].includes(r.type)||!(r.type==='PRONTO'?r.n===null:Number.isInteger(r.n)&&r.n>=2&&r.n<=9)||!Number.isSafeInteger(r.expires)||r.expires<=clock())return{state:'INVALID_PREPARE'};const p=await prepare(r);if(!p)return send('PREPARE_FAILED',{id:r.id});return send('PREPARED',{id:r.id,proof:p})}
  if(r.state==='EXECUTE'){const c=r.claim;if(!c||!validId(c.id)||c.expires<=clock()||!Number.isSafeInteger(c.expires))return {state:'CLAIM_INVALID'};const old=ledger.get(c.id);if(old)return {state:'CLAIM_ALREADY_JOURNALED'};if(!ledger.begin(c.id))return{state:'CLAIM_ALREADY_JOURNALED'};let result='UNCERTAIN';try{const z=await execute(c);if(finalStates.has(z))result=z}catch{}ledger.finish(c.id,result);return report(c.id,result)}
  return {state:r.state};
 }finally{busy=false}
 }
 return {tick};
}
module.exports={createClient,journal,canonical};