const fs=require('fs'),path=require('path'),crypto=require('crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true})){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=hash(fs.readFileSync(f))}return o};
const digest=d=>{const t=tree(d);return hash(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'))};
const emb={};for(const k of ['aplicar.cjs','aplicar2.cjs','novos/surfaces/turno-alertas.js','novos/surfaces/assistente-turno.js','novos/operacao-real.extra.css'])emb['build/'+k]=fs.readFileSync(k,'utf8');
for(const k of ['receiver-lente-20261205.mjs','worker-revisao-cesar-0512.mjs'])emb['server/'+k]=fs.readFileSync('server/'+k,'utf8');
const sha={};for(const [k,t] of Object.entries(emb)){if(t.includes('\r'))throw Error('CR em '+k);sha[k]=hash(t)}
const P={baseDigest:digest('assets'),draftDigest:digest('assets-draft'),newDigest:digest('assets-new'),build:{},server:{},sha,qa:fs.readFileSync('../qa/resultado.txt','utf8').trim().split('\n').slice(-1)[0]};
let out=fs.readFileSync('publicar-template3.mjs','utf8').replace('__PAYLOAD__',()=>JSON.stringify(P)).trimEnd()+'\n';
for(const [k,t] of Object.entries(emb)){out+='//@@ '+k+'\n'+t.split('\n').map(l=>l===''?'//#':'//# '+l).join('\n')+'\n'}
fs.writeFileSync('publicar-revisao-cesar-0512.mjs',out);
console.log(fs.statSync('publicar-revisao-cesar-0512.mjs').size,hash(out));
