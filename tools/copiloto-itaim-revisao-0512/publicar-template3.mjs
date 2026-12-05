// Revisão César 05/12 (c): lente de leitura no servidor e na tela, sinais do turno, assistente, garçom, sequência na impressão.
// Uma execução: confere base byte a byte → monta → sonda real só leitura (relógio real × lente) → dry-run → publica → smoke.
// Qualquer falha depois do deploy volta para a versão anterior. Não toca no caixa.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';
const P=__PAYLOAD__;
// Arquivos embutidos ao fim deste script como linhas '//# ' (sem escape); cada um conferido por SHA-256.
{const self=fs.readFileSync(fileURLToPath(import.meta.url),'utf8').replace(/\r\n/g,'\n');const out={};let cur=null;
 for(const l of self.split('\n')){if(l.startsWith('//@@ ')){cur=l.slice(5);out[cur]=[]}else if(cur&&l.startsWith('//#')){out[cur].push(l.startsWith('//# ')?l.slice(4):'')}}
 for(const [k,lines] of Object.entries(out)){const t=lines.join('\n');if(createHash('sha256').update(t).digest('hex')!==P.sha[k])throw Error('arquivo embutido corrompido: '+k);(k.startsWith('server/')?P.server:P.build)[k.replace(/^(server|build)\//,'')]=t}
 if(Object.keys(out).length!==Object.keys(P.sha).length)throw Error('arquivos embutidos faltando')}
const root=path.dirname(fileURLToPath(import.meta.url));process.chdir(root);
const OLD='aba3e65b-d896-4817-a31f-e56b7d4bed49',cfgOld='wrangler.agora-estavel-r2-20261205.json',cfg='wrangler.revisao-cesar-0512.json',baseDir='agora-estavel-20261205-assets',draftDir='revisao-turno-0512-b/assets',dir='revisao-cesar-0512-assets',receipt='RECIBO_REVISAO_CESAR_0512.json';
const host='https://tata-delivery-os.tata-selecao.workers.dev',cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const hash=x=>createHash('sha256').update(x).digest('hex');
// Quatro arquivos de token visual não vieram para a cópia de teste; ficam fora do digest e têm de ser idênticos aos publicados.
const EXTRA=['shared/tokens.css','tokens/organismo-fonts.css','tokens/organismo-tokens.css','tokens/product-tokens.css'];
const digest=d=>{const t=tree(d),b=d===baseDir?t:tree(baseDir);for(const k of EXTRA){assert(t[k]&&t[k]===b[k],'token visual difere ou falta: '+k);delete t[k]}return hash(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'))};
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true})){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=hash(fs.readFileSync(f))}return o};
function run(args,t=100000){const r=spawnSync(process.execPath,[cli,...args,'--config',cfg],{cwd:root,windowsHide:true,encoding:'utf8',timeout:t,maxBuffer:64000000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('wrangler '+args.slice(0,2).join(' ')+': '+r.status+' '+(r.stderr||'').slice(-300));return r.stdout}
function current(){const d=JSON.parse(run(['deployments','list','--json'])).sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];assert.equal(d.versions.length,1);assert.equal(d.versions[0].percentage,100);return d.versions[0].version_id}
const smoke=async()=>Promise.all(['/','/operacao-real','/api/operacao-real?unit_id=ITAIM','/api/reader-detail/ingest','/api/operacao-real?unit_id=OUTRA'].map(async u=>{let r=await fetch(host+u,{redirect:'manual',headers:u==='/operacao-real'?{Accept:'text/html'}:{},signal:AbortSignal.timeout(10000)});await r.body?.cancel();return [r.status,r.headers.get('location')]}));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
assert(!fs.existsSync(receipt),'recibo já existe');
const result={state:'CHECKING',rollback:OLD,qaLocal:P.qa.trim().split('\n').slice(-1)[0]};const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));
try{
 // 1. Base no Foxxy = base testada, byte a byte.
 assert.equal(digest(baseDir),P.baseDigest,'base de assets no ar difere da testada');
 // 2. Servidor: receptor com lente = receptor publicado + uma linha; sessão só troca o import.
 const rec=fs.readFileSync('receiver-dispatch-overview-r77.candidate.mjs','utf8'),lensSrc=P.server['receiver-lente-20261205.mjs'];
 const a1="o=readDetail(v,clock())";assert.equal(rec.split(a1).length,2);
 const i=rec.indexOf('\n',rec.indexOf('import '))+1,expected=(rec.slice(0,i)+lensSrc.split('\n').slice(1,4).join('\n')+'\n'+rec.slice(i)).replace(a1,"o=readDetail(v,lensAt(v,clock()))");
 assert.equal(expected,lensSrc,'receptor publicado difere do testado');
 fs.writeFileSync('receiver-lente-20261205.mjs',lensSrc);
 const ws=fs.readFileSync('worker-session-r101.candidate.mjs','utf8'),a2="import {detailReceiver} from './receiver-dispatch-overview-r77.candidate.mjs';";assert.equal(ws.split(a2).length,2);
 fs.writeFileSync('worker-session-r101-lente.mjs',ws.replace(a2,"import {detailReceiver} from './receiver-lente-20261205.mjs';"));
 fs.writeFileSync('worker-revisao-cesar-0512.mjs',P.server['worker-revisao-cesar-0512.mjs']);
 const old=JSON.parse(fs.readFileSync(cfgOld,'utf8'));assert.equal(old.main,'worker-agora-estavel-r2-20261205.mjs');assert.equal(old.assets.directory,baseDir);
 fs.writeFileSync(cfg,JSON.stringify({...old,main:'worker-revisao-cesar-0512.mjs',assets:{...old.assets,directory:dir}},null,2));
 // 3. Assets novos = exatamente os bytes que passaram no QA (22/22).
 assert.equal(digest(draftDir),P.draftDigest,'rascunho no Foxxy difere do testado');
 if(fs.existsSync(dir))fs.rmSync(dir,{recursive:true});fs.cpSync(draftDir,dir,{recursive:true});
 const bd='revisao-cesar-0512-build';fs.rmSync(bd,{recursive:true,force:true});for(const [k,t] of Object.entries(P.build)){fs.mkdirSync(path.dirname(path.join(bd,k)),{recursive:true});fs.writeFileSync(path.join(bd,k),t)}
 for(const s of ['aplicar.cjs','aplicar2.cjs']){const r=spawnSync(process.execPath,[path.join(bd,s),dir],{encoding:'utf8',windowsHide:true});assert.equal(r.status,0,s+': '+(r.stderr||'').slice(-300))}
 assert.equal(digest(dir),P.newDigest,'assets montados diferem dos testados');const tb=tree(baseDir),tn=tree(dir);result.changed=Object.keys(tn).filter(k=>tb[k]!==tn[k]).sort();
 // 4. Sonda real, só leitura: mesmo pacote avaliado no relógio real e na lente. Só contagens.
 const {readDetail}=await import('./contrato-gestor-dispatch-overview-r77.candidate.mjs'),{lensAt}=await import('./receiver-lente-20261205.mjs');
 const sum=o=>o?[o.delivery?.status??null,o.salao?.status??null,o.production_tv?.status??null,o.motoboys_tv?'M':null,o.revision_observations?.rows?.length??null,o.commercial_consultation?.rows?.length??null,o.order_context?.length??null]:null;
 result.probe=[];
 for(let k=0;k<4;k++){const out=JSON.parse(run(['d1','execute','delivery-os-itaim-access','--remote','--json','--command',"SELECT sequence,body FROM reader_detail_latest WHERE source='itaim-reader-detail'"],60000));const row=out[0].results[0],v=JSON.parse(row.body),now=Date.now();
  let r=null,l=null;try{r=readDetail(v,now)}catch{}try{l=readDetail(v,lensAt(v,now))}catch{}
  result.probe.push({age_s:Math.round((now-v.captured_at)/1000),real:sum(r),lens:sum(l)});save();if(k<3)await sleep(20000)}
 result.probeLegend='[delivery, salao, production_tv, motoboys_tv, revision rows, consulta rows, order_context]';
 assert(result.probe.every(x=>x.real===null||x.lens!==null),'lente devolveu menos que o relógio real');
 // 5. Dry-run, versão atual, smoke.
 run(['deploy','--dry-run','--outdir','revisao-cesar-0512-bundle']);
 assert.equal(current(),OLD,'versão no ar não é a esperada');result.before=await smoke();assert.deepEqual(result.before.map(v=>v[0]),[200,303,401,405,403]);
 result.state='VERIFIED';save();
 result.version=run(['versions','upload']).match(/(?:Worker |Current )?Version ID:\s*([a-f0-9-]{36})/i)?.[1];assert(result.version);save();assert.equal(current(),OLD);
 run(['versions','deploy',result.version+'@100%','--yes']);assert.equal(current(),result.version);
 await sleep(4000);result.after=await smoke();assert.deepEqual(result.after,result.before);
 result.state='PUBLISHED';result.at=new Date().toISOString();
}catch(e){result.error=String(e.message).slice(0,600);result.state='FAILED';try{if(result.version&&current()===result.version){run(['versions','deploy',OLD+'@100%','--yes']);assert.equal(current(),OLD);result.state='ROLLED_BACK'}}catch(x){result.rollbackError=String(x.message).slice(0,300)}process.exitCode=1}
// Sondas anteriores (só contagens).
try{const d='C:/Users/italo/revisao-cesar-0512-c';result.sondas=fs.readdirSync(d).filter(n=>/^(sonda|idades)-.*\.jsonl$/.test(n)).map(n=>{const l=fs.readFileSync(path.join(d,n),'utf8').trim().split('\n');return {n,lines:l.length,last:l.at(-1).slice(0,500)}})}catch(e){result.sondas=String(e.message).slice(0,200)}
save();console.log(JSON.stringify(result));
