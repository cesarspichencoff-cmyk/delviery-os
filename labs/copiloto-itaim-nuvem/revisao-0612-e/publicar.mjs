// Publica a revisão 06/12-e: lista do delivery na fonte (servidor) + Prazos com lista carregada (tela).
// confere versão no ar (f95570b6) → servidor do lab = manifesto f0c90e87 → copia o módulo novo e gera a sessão nova,
// conferindo os bytes contra os testados → assets = testados → tabela ADITIVA reader_delivery_vigente (nenhuma linha
// existente muda; a versão anterior simplesmente não a usa) → dry-run → smoke → upload → deploy 100% → smoke.
// Falha depois do deploy volta para f95570b6. Não toca no caixa. Janelas ocultas.
// Uso: node publicar.mjs <lab> <assets-testados> <digest-assets> <servidor-do-repo>
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import {fileURLToPath} from 'node:url';
const [lab,src,esperado,srvRepo]=process.argv.slice(2);assert(lab&&src&&srvRepo&&/^[a-f0-9]{64}$/.test(esperado??''),'uso: node publicar.mjs <lab> <assets> <digest> <servidor-do-repo>');
const here=path.dirname(fileURLToPath(import.meta.url)),M=JSON.parse(fs.readFileSync(path.join(here,'..','MANIFESTO_F0C90E87.json'),'utf8'));
const OLD='f95570b6-577b-464c-936b-fdb8047ecc40',baseDigest='d375b5ce4d2cfd39a9b1304ec4b3bf5da4bc16895ad232eacd6b6eba0b6dbaf4';
const cfgOld='wrangler.revisao-0512-d.json',cfg='wrangler.revisao-0612-e.json',baseDir='revisao-0512-d-assets',dir='revisao-0612-e-assets',receipt='RECIBO_REVISAO_0612_E.json';
const NOVOS=['delivery-vigente-20261206.mjs','worker-session-r101-vigente.mjs','worker-revisao-0612-e.mjs'];
const host='https://tata-delivery-os.tata-selecao.workers.dev',cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const h=b=>createHash('sha256').update(b).digest('hex');
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true}).sort()){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=h(fs.readFileSync(f))}return o};
const digest=t=>h(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'));
const schema=fs.readFileSync(path.join(srvRepo,'delivery-vigente-20261206.mjs'),'utf8').match(/export const schemaVigente = "([^"]+)"/)[1];
process.chdir(lab);
function run(args,t=120000,c=cfg){const r=spawnSync(process.execPath,[cli,...args,'--config',c],{windowsHide:true,encoding:'utf8',timeout:t,maxBuffer:64000000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('wrangler '+args[0]+': '+(r.stderr||r.stdout||'').slice(-600));return r.stdout}
function current(c=cfg){const d=JSON.parse(run(['deployments','list','--json'],120000,c)).sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];assert.equal(d.versions.length,1);assert.equal(d.versions[0].percentage,100);return d.versions[0].version_id}
const smoke=()=>Promise.all(['/','/operacao-real','/api/operacao-real?unit_id=ITAIM','/api/reader-detail/ingest','/api/operacao-real?unit_id=OUTRA'].map(async u=>(await fetch(host+u,{redirect:'manual',headers:u==='/operacao-real'?{Accept:'text/html'}:{}})).status));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
assert(!fs.existsSync(receipt),'recibo já existe: '+receipt);
const result={state:'CHECKING',from:OLD,rollback:OLD,inicio:new Date().toISOString()};const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));
let deployed=false;
try{
 assert.equal(current(cfgOld),OLD,'versão no ar não é f95570b6');
 // 1. Servidor: o grafo publicado continua o do manifesto; o novo entra por cópia do repositório e geração conferida.
 for(const [f,x] of Object.entries(M.servidor)){if(x==='AUSENTE_NA_PASTA_DO_LAB'){assert(!fs.existsSync(f),'apareceu no lab: '+f);continue}assert.equal(h(fs.readFileSync(f)),x,'servidor difere do manifesto: '+f)}
 fs.copyFileSync(path.join(srvRepo,'delivery-vigente-20261206.mjs'),'delivery-vigente-20261206.mjs');
 const g=spawnSync(process.execPath,[path.join(here,'gerar-servidor.cjs'),lab],{encoding:'utf8',windowsHide:true});assert.equal(g.status,0,'geração: '+(g.stderr||'').slice(-300));
 result.servidor={};for(const f of NOVOS){const a=h(fs.readFileSync(f)),b=h(fs.readFileSync(path.join(srvRepo,f)));assert.equal(a,b,'gerado difere do testado: '+f);result.servidor[f]=a}
 // 2. Base de assets = d no ar; novos = testados.
 assert.equal(digest(tree(baseDir)),baseDigest,'assets de base diferem da d');
 const tn=tree(src);assert.equal(digest(tn),esperado,'assets a publicar diferem dos testados');
 fs.rmSync(dir,{recursive:true,force:true});fs.cpSync(src,dir,{recursive:true});assert.equal(digest(tree(dir)),esperado,'cópia difere');
 const tb=tree(baseDir);result.assets_digest=esperado;result.alterados=Object.keys(tn).filter(k=>tb[k]!==tn[k]).sort();assert.equal(Object.keys(tb).filter(k=>!(k in tn)).length,0,'revisão não remove arquivo');
 // 3. Configuração: igual à d, só main e pasta de assets mudam.
 const old=JSON.parse(fs.readFileSync(cfgOld,'utf8'));assert.equal(old.main,'worker-revisao-cesar-0512.mjs');
 fs.writeFileSync(cfg,JSON.stringify({...old,main:'worker-revisao-0612-e.mjs',assets:{...old.assets,directory:dir}},null,2));
 // 4. Dry-run e smoke antes de tocar no banco.
 run(['deploy','--dry-run','--outdir','revisao-0612-e-bundle'],180000);
 result.antes=await smoke();assert.deepEqual(result.antes,[200,303,401,405,403]);
 // 5. Tabela aditiva. IF NOT EXISTS; nenhuma tabela existente é alterada.
 run(['d1','execute','delivery-os-itaim-access','--remote','--command',schema],120000);
 const t=JSON.parse(run(['d1','execute','delivery-os-itaim-access','--remote','--json','--command',"SELECT sql FROM sqlite_master WHERE name='reader_delivery_vigente'"],120000))[0].results[0]?.sql;
 assert.equal(t,schema.replace('CREATE TABLE IF NOT EXISTS','CREATE TABLE'),'tabela não criada como esperado');result.tabela=t;
 result.state='VERIFIED';save();
 assert.equal(current(),OLD,'versão mudou durante a verificação');
 result.version=run(['versions','upload'],180000).match(/(?:Worker |Current )?Version ID:\s*([a-f0-9-]{36})/i)?.[1];assert(result.version,'upload sem id');save();assert.equal(current(),OLD);
 run(['versions','deploy',result.version+'@100%','--yes']);deployed=true;assert.equal(current(),result.version);
 await sleep(5000);result.depois=await smoke();assert.deepEqual(result.depois,result.antes,'smoke mudou depois do deploy');
 result.state='PUBLISHED';result.fim=new Date().toISOString();save();console.log(JSON.stringify({state:result.state,version:result.version,rollback:OLD,alterados:result.alterados.length}));
}catch(e){
 result.erro=String(e.message).slice(0,800);
 if(deployed){try{run(['versions','deploy',OLD+'@100%','--yes'],120000,cfgOld);result.state='ROLLED_BACK';result.rollback_ok=current(cfgOld)===OLD}catch(r){result.state='ROLLBACK_FAILED';result.rollback_erro=String(r.message).slice(0,400)}}
 else result.state='NOT_PUBLISHED';
 save();console.error(JSON.stringify({state:result.state,erro:result.erro}));process.exitCode=1;
}
