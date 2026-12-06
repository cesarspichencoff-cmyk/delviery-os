// Publica a revisão 05/12-d: SÓ assets (o Worker e o grafo do servidor ficam byte a byte iguais aos de f0c90e87).
// confere a versão no ar → confere servidor e assets de base contra o manifesto → copia os assets testados →
// dry-run → smoke antes → upload → deploy 100% → smoke depois. Falha depois do deploy volta para f0c90e87.
// Uso: node publicar.mjs <pasta-lab> <assets-testados> <digest-esperado>   (janelas ocultas; não toca no caixa)
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import {fileURLToPath} from 'node:url';
const [lab,src,esperado]=process.argv.slice(2);assert(lab&&src&&/^[a-f0-9]{64}$/.test(esperado??''),'uso: node publicar.mjs <lab> <assets> <digest>');
const here=path.dirname(fileURLToPath(import.meta.url)),M=JSON.parse(fs.readFileSync(path.join(here,'..','MANIFESTO_F0C90E87.json'),'utf8'));
const OLD=M.versao_worker,cfgOld='wrangler.revisao-cesar-0512.json',cfg='wrangler.revisao-0512-d.json',baseDir='revisao-cesar-0512-assets',dir='revisao-0512-d-assets',receipt='RECIBO_REVISAO_0512_D.json';
const host='https://tata-delivery-os.tata-selecao.workers.dev',cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const h=b=>createHash('sha256').update(b).digest('hex');
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true}).sort()){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=h(fs.readFileSync(f))}return o};
const digest=t=>h(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'));
process.chdir(lab);
function run(args,t=120000,c=cfg){const r=spawnSync(process.execPath,[cli,...args,'--config',c],{windowsHide:true,encoding:'utf8',timeout:t,maxBuffer:64000000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('wrangler '+args[0]+': '+(r.stderr||r.stdout||'').slice(-600));return r.stdout}
function current(){const d=JSON.parse(run(['deployments','list','--json'])).sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];assert.equal(d.versions.length,1);assert.equal(d.versions[0].percentage,100);return d.versions[0].version_id}
const smoke=()=>Promise.all(['/','/operacao-real','/api/operacao-real?unit_id=ITAIM','/api/reader-detail/ingest','/api/operacao-real?unit_id=OUTRA'].map(async u=>{const r=await fetch(host+u,{redirect:'manual',headers:u==='/operacao-real'?{Accept:'text/html'}:{}});return r.status}));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
assert(!fs.existsSync(receipt),'recibo já existe: '+receipt);
const result={state:'CHECKING',from:OLD,rollback:OLD,inicio:new Date().toISOString()};const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));
let deployed=false;
try{
 // 1. Servidor: cada módulo do grafo de f0c90e87 igual ao manifesto (nada do Worker muda nesta revisão).
 for(const [f,x] of Object.entries(M.servidor)){if(x==='AUSENTE_NA_PASTA_DO_LAB'){assert(!fs.existsSync(f),'apareceu no lab: '+f);continue}assert.equal(h(fs.readFileSync(f)),x,'servidor difere do manifesto: '+f)}
 // 2. Base: assets no ar no lab = manifesto. Novos: exatamente os bytes testados.
 assert.equal(digest(tree(baseDir)),M.assets_digest,'assets de base diferem do manifesto');
 const tn=tree(src);assert.equal(digest(tn),esperado,'assets a publicar diferem dos testados');
 fs.rmSync(dir,{recursive:true,force:true});fs.cpSync(src,dir,{recursive:true});assert.equal(digest(tree(dir)),esperado,'cópia difere');
 result.assets_digest=esperado;result.alterados=Object.keys(tn).filter(k=>M.assets[k]!==tn[k]).sort();result.removidos=Object.keys(M.assets).filter(k=>!(k in tn));
 assert.equal(result.removidos.length,0,'revisão não remove arquivo');
 // 3. Configuração: igual à publicada, só a pasta de assets muda.
 const old=JSON.parse(fs.readFileSync(cfgOld,'utf8'));assert.equal(old.assets.directory,baseDir);
 fs.writeFileSync(cfg,JSON.stringify({...old,assets:{...old.assets,directory:dir}},null,2));
 // 4. Dry-run, versão no ar, smoke.
 run(['deploy','--dry-run','--outdir','revisao-0512-d-bundle'],180000);
 assert.equal(current(),OLD,'versão no ar não é f0c90e87');result.antes=await smoke();assert.deepEqual(result.antes,[200,303,401,405,403]);
 result.state='VERIFIED';save();
 result.version=run(['versions','upload'],180000).match(/(?:Worker |Current )?Version ID:\s*([a-f0-9-]{36})/i)?.[1];assert(result.version,'upload sem id');save();assert.equal(current(),OLD);
 run(['versions','deploy',result.version+'@100%','--yes']);deployed=true;assert.equal(current(),result.version);
 await sleep(5000);result.depois=await smoke();assert.deepEqual(result.depois,result.antes,'smoke mudou depois do deploy');
 result.state='PUBLISHED';result.fim=new Date().toISOString();save();console.log(JSON.stringify({state:result.state,version:result.version,rollback:OLD,alterados:result.alterados.length}));
}catch(e){
 result.erro=String(e.message).slice(0,800);
 if(deployed){try{run(['versions','deploy',OLD+'@100%','--yes'],120000,cfgOld);result.state='ROLLED_BACK';result.rollback_ok=current()===OLD}catch(r){result.state='ROLLBACK_FAILED';result.rollback_erro=String(r.message).slice(0,400)}}
 else result.state='NOT_PUBLISHED';
 save();console.error(JSON.stringify({state:result.state,erro:result.erro}));process.exitCode=1;
}
