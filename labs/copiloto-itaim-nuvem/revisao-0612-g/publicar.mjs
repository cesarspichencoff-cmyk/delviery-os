// Publica a revisão 06/12-g: SÓ interface sobre a f (servidor byte a byte igual ao da f, bindings idênticos).
//   shared/tokens.css            fontes locais (nenhum pedido a fonts.googleapis.com)
//   surfaces/sacolas-resumo.js   quente/frio = separação dentro da sacola (regra do César de 05/10) + lacunas Q-031
//   operacao-real.js/.css        rótulo de Sacolas + revisão dos avisos da Tatá na Expedição (Reativar de 48 px)
//   surfaces/assistente-turno.js revisaoAvisosView / reativarTipo
// Linhagem: trava no D1 → cabeça ATIVA = e582e19a (f) = versão no ar → servidor = recibo da f → assets = f + exatamente
// os 5 acima → testes obrigatórios no PACOTE → upload rotulado → bindings iguais aos da f → deploy → smoke + estação
// → assets servidos conferidos byte a byte quando públicos → linhagem registrada → trava liberada. Falha depois do
// deploy volta para a f SÓ se a versão no ar ainda for a nossa. Não toca no caixa nem no D1 de dados. Janelas ocultas.
// Uso: node publicar.mjs <lab> <pasta-copiloto-itaim-nuvem> <pasta-pacotes-reais> <api-body-real.json> <commit>
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
const [lab,rep,reais,corpo,commit]=process.argv.slice(2);assert(lab&&rep&&reais&&corpo&&/^[a-f0-9]{7,40}$/.test(commit??''),'uso: node publicar.mjs <lab> <copiloto> <reais> <api-body> <commit>');
const R=path.resolve(rep);
const {criarGuarda}=await import(pathToFileURL(path.join(R,'linhagem','guarda-publicacao.mjs')).href);
const F='e582e19a-77af-4de4-b4bc-cc3b14005746',ROT='revisao-0612-g',ALVO='tata-delivery-os',DB='delivery-os-itaim-access';
const cfgF='wrangler.revisao-0612-f.json',cfg='wrangler.revisao-0612-g.json',dirF='revisao-0612-f-assets',dir='revisao-0612-g-assets',out='revisao-0612-g-bundle',receipt='RECIBO_REVISAO_0612_G.json';
const ESPERADOS=['operacao-real.css','operacao-real.js','shared/tokens.css','surfaces/assistente-turno.js','surfaces/sacolas-resumo.js'];
const R6_SHA='d67203884e705a17e5eeed5d3f67231a92a0081468f7c149bb0dcb3628beb55d';
const host='https://tata-delivery-os.tata-selecao.workers.dev',cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const h=b=>createHash('sha256').update(b).digest('hex');
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true}).sort()){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=h(fs.readFileSync(f))}return o};
const digest=t=>h(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'));
process.chdir(lab);
function run(args,t=120000,c=cfg){const r=spawnSync(process.execPath,[cli,...args,'--config',c],{windowsHide:true,encoding:'utf8',timeout:t,maxBuffer:64000000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('wrangler '+args.slice(0,2).join(' ')+': '+(r.stderr||r.stdout||'').slice(-500));return r.stdout}
const sql=async c=>JSON.parse(run(['d1','execute',DB,'--remote','--json','--command',c],120000,cfgF))[0]?.results??[];
function current(){const d=JSON.parse(run(['deployments','list','--json'],120000,cfgF)).sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];assert.equal(d.versions.length,1,'deploy dividido no ar');assert.equal(d.versions[0].percentage,100);return d.versions[0].version_id}
const bindings=id=>JSON.parse(run(['versions','view',id,'--json'],120000,cfgF)).resources.bindings;
const smoke=()=>Promise.all(['/','/operacao-real','/api/operacao-real?unit_id=ITAIM','/api/reader-detail/ingest','/api/operacao-real?unit_id=OUTRA'].map(async u=>{const r=await fetch(host+u,{redirect:'manual',headers:u==='/operacao-real'?{Accept:'text/html'}:{},signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status}));
const estacao=async(sector,token,extra={})=>{const headers={Accept:'application/json',...extra};if(token)headers.Authorization='Bearer '+token;const r=await fetch(host+'/api/estacao-tata/operacional?sector='+sector,{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});const b=await r.json().catch(()=>null);return {status:r.status,erro:b?.error??null,metricas:b?.metrics?Object.keys(b.metrics):null}};
const dpapi=t=>{const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command','$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}'],{input:t,windowsHide:true,encoding:'utf8',timeout:20000});if(r.status!==0||!r.stdout.trim())throw Error('DPAPI indisponível');return r.stdout.trim()};
const teste=(f,args)=>{const r=spawnSync(process.execPath,['--no-warnings',path.join(R,'qa',f),...args],{encoding:'utf8',windowsHide:true,timeout:300000});const ult=(r.stdout||'').trim().split('\n').pop();if(r.status!==0)throw Error('teste '+f+': '+ult);return ult};
const hora=t=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t).replace(':',''));
assert(!fs.existsSync(receipt),'recibo já existe: '+receipt);
const rf=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_F.json','utf8'));assert.equal(rf.state,'PUBLISHED');assert.equal(rf.version,F);
const dono='foxxy:'+ROT+':'+process.pid,g=criarGuarda({sql,alvo:ALVO,dono});
const result={state:'CHECKING',rotulo:ROT,commit,base:F,inicio:new Date().toISOString(),checks:[]};const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));const ok=n=>result.checks.push(n);
let deployed=false,travada=false;
try{
 // 1. Linhagem e trava.
 assert.equal((await g.cabeca())?.version_id,F,'cabeça da linhagem não é a f');
 await g.adquirir(F);travada=true;ok('trava da linhagem adquirida no D1');
 assert.equal(current(),F,'versão no ar diferente da cabeça da linhagem: publicação por fora');ok('versão no ar = cabeça da linhagem (f)');
 // 2. Servidor: o da f, byte a byte, e a mesma entrada.
 for(const [f,x] of Object.entries(rf.servidor))assert.equal(h(fs.readFileSync(f)),x,'servidor difere da f: '+f);
 assert.equal(h(fs.readFileSync('station-operational-r6-20261205.mjs')),R6_SHA,'estação R6 difere');
 const cf=JSON.parse(fs.readFileSync(cfgF,'utf8'));assert.equal(cf.main,'worker-revisao-0612-f.mjs');assert.equal(cf.assets.directory,dirF);ok('servidor = recibo da f; R6 idêntica');
 // 3. Assets: f + exatamente os 5 arquivos testados.
 assert.equal(digest(tree(dirF)),rf.assets_digest,'assets da f mudaram no lab');const tn=tree(path.join(R,'assets')),tf=tree(dirF);
 result.alterados=[...new Set([...Object.keys(tn),...Object.keys(tf)])].filter(k=>tn[k]!==tf[k]).sort();assert.deepEqual(result.alterados,ESPERADOS,'assets alterados inesperados');
 result.alterados_sha256=Object.fromEntries(ESPERADOS.map(k=>[k,tn[k]]));
 fs.rmSync(dir,{recursive:true,force:true});fs.cpSync(path.join(R,'assets'),dir,{recursive:true});result.assets_digest=digest(tree(dir));assert.equal(result.assets_digest,digest(tn));ok('assets = f + 5 arquivos testados');
 // 4. Configuração: a da f, só o diretório de assets troca.
 const conf={...cf,assets:{...cf.assets,directory:dir}};fs.writeFileSync(cfg,JSON.stringify(conf,null,2));
 const vault=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'TATA','EstacaoTataR6','station-tokens.dpapi.json'),'utf8'));
 const tok={salao:dpapi(vault.salao),delivery:dpapi(vault.delivery)};assert.equal(h(tok.salao),cf.vars.STATION_SALAO_SHA256);assert.equal(h(tok.delivery),cf.vars.STATION_DELIVERY_SHA256);ok('tokens do cofre batem com os hashes da configuração');
 // 5. Pacote e testes obrigatórios.
 fs.rmSync(out,{recursive:true,force:true});run(['deploy','--dry-run','--outdir',out],180000);const pac=path.join(lab,out,'worker-revisao-0612-f.js');result.pacote_sha256=h(fs.readFileSync(pac));
 result.testes={unificado:teste('unificado.test.mjs',[lab,pac,reais]),cadeia:teste('cadeia-integracao.mjs',[lab,reais]),vigente:teste('vigente-integracao.mjs',[lab,reais]),continuidade:teste('continuidade.test.mjs',[dir]),prazos:teste('prazos-vigencia.test.mjs',[dir]),guarda:teste('guarda.test.mjs',[path.join(R,'linhagem')]),
  sacolas:teste('sacolas.test.mjs',[dir,corpo]),tata_revisao:teste('tata-revisao.test.mjs',[dir]),expedicao:teste('expedicao.test.mjs',[dir,corpo])};ok('testes obrigatórios verdes no pacote e nos assets copiados');
 result.manifesto_sha256=h(JSON.stringify({servidor:rf.servidor,assets:result.assets_digest,pacote:result.pacote_sha256,config:h(fs.readFileSync(cfg))}));
 result.antes=await smoke();assert.deepEqual(result.antes,[200,303,401,405,403]);
 result.state='VERIFIED';save();
 // 6. Upload rotulado, bindings iguais, deploy.
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),F);
 result.version=run(['versions','upload','--tag',ROT,'--message',ROT+' '+commit+' '+result.manifesto_sha256.slice(0,16)],180000).match(/(?:Worker |Current )?Version ID:\s*([a-f0-9-]{36})/i)?.[1];assert(result.version,'upload sem id');save();
 const nm=x=>x.filter(b=>b.name!=='ASSETS').map(b=>b.name+':'+b.type).sort(),bf=bindings(F),bn=bindings(result.version);
 assert.deepEqual(nm(bn),nm(bf),'bindings diferentes dos da f');for(const b of bf){if(b.name==='ASSETS')continue;assert.deepEqual(bn.find(x=>x.name===b.name),b,'binding mudou: '+b.name)}ok('bindings idênticos aos da f');
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),F,'publicação concorrente antes da promoção');
 run(['versions','deploy',result.version+'@100%','--yes'],180000);deployed=true;assert.equal(current(),result.version);result.state='DEPLOYED';save();
 await new Promise(r=>setTimeout(r,5000));
 result.depois=await smoke();assert.deepEqual(result.depois,result.antes,'smoke mudou');ok('cinco rotas originais preservadas');
 // 7. Assets novos servidos: byte a byte quando a rota é pública; protegida fica registrada como tal.
 result.servidos={};for(const k of ESPERADOS){const r=await fetch(host+'/'+k,{redirect:'manual',signal:AbortSignal.timeout(15000)});if(r.status===200){const b=Buffer.from(await r.arrayBuffer());result.servidos[k]=h(b)===tn[k]?'IGUAL':'DIFERENTE'}else{await r.body?.cancel();result.servidos[k]='HTTP '+r.status}}
 assert(!Object.values(result.servidos).includes('DIFERENTE'),'asset servido difere do testado');ok('assets servidos: '+JSON.stringify(result.servidos));
 // 8. Estação R6 continua íntegra.
 const e1=await estacao('salao',null),e2=await estacao('delivery',tok.salao),e3=await estacao('salao',tok.delivery),e4=await estacao('salao',tok.salao,{Origin:'https://e.invalid'});
 assert.deepEqual([e1.status,e2.status,e3.status,e4.status],[401,403,403,403],'segurança da estação');ok('estação: anônimo 401, setor cruzado 403 (2x), Origin 403');
 const s=await estacao('salao',tok.salao),d=await estacao('delivery',tok.delivery),hh=hora(Date.now()),aberto=hh>=1030&&hh<2305;
 for(const x of [s,d])assert(x.status===200||(x.status===503&&x.erro==='SOURCE_UNAVAILABLE'),'estação com token válido: '+x.status);
 result.estacao={salao:s,delivery:d,hora_sp:hh,leitor_no_horario:aberto};ok('estação com token válido autentica');
 await g.registrar({version:result.version,base:F,commit,manifesto:result.manifesto_sha256,rotulo:ROT});assert.equal((await g.cabeca()).version_id,result.version);ok('linhagem: nova cabeça registrada');
 result.state='PUBLISHED';result.rollback=F;result.fim=new Date().toISOString();save();
 console.log(JSON.stringify({state:result.state,version:result.version,rollback:F,servidos:result.servidos}));
}catch(e){
 result.erro=String(e.message).slice(0,800);
 if(deployed){try{const now=current();if(now===result.version){run(['versions','deploy',F+'@100%','--yes'],120000,cfgF);result.state=current()===F?'ROLLED_BACK':'ROLLBACK_FAILED';}else{result.state='ROLLBACK_SKIPPED_FOREIGN';result.no_ar=now}}catch(r){result.state='ROLLBACK_FAILED';result.rollback_erro=String(r.message).slice(0,300)}}
 else result.state='NOT_PUBLISHED';
 save();console.error(JSON.stringify({state:result.state,erro:result.erro}));process.exitCode=1;
}finally{if(travada)try{await g.liberar()}catch{}}
