// Publica a revisão 06/12-h: SÓ o contrato do pacote detalhado (contrato v2, releitura provada) sobre a g.
//   contrato-detalhado-embalagens-r2.candidate.mjs  a lista vale pela última RELEITURA PROVADA pela delivery_health
//                                                   assinada, não só pela última mudança de pedido (regra dos 180 s).
// Todo o resto é a g: a entrada, os módulos do recibo da f, a estação R6, os assets (digest do recibo da g) e os bindings.
// Linhagem: trava no D1 → cabeça ATIVA = d0d1e082 (g) = versão no ar → servidor = recibo da f → contrato do lab =
// e0de4c47 (v1) ou já o v2 → backup do v1 → v2 copiado do repositório → testes obrigatórios no PACOTE → upload rotulado →
// bindings iguais aos da g → deploy → smoke + estação → linhagem registrada → trava liberada. Falha antes do deploy
// devolve o contrato v1 ao lab; falha depois volta para a g SÓ se a versão no ar ainda for a nossa. Não toca no caixa
// nem no D1 de dados. Janelas ocultas.
// Uso: node publicar.mjs <lab> <pasta-copiloto-itaim-nuvem> <pasta-pacotes-reais> <commit>
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
const [lab,rep,reais,commit]=process.argv.slice(2);assert(lab&&rep&&reais&&/^[a-f0-9]{7,40}$/.test(commit??''),'uso: node publicar.mjs <lab> <copiloto> <reais> <commit>');
const R=path.resolve(rep);
const {criarGuarda}=await import(pathToFileURL(path.join(R,'linhagem','guarda-publicacao.mjs')).href);
const G='d0d1e082-005c-4ac8-9a7f-c41ccdb406aa',ROT='revisao-0612-h',ALVO='tata-delivery-os',DB='delivery-os-itaim-access';
const cfgG='wrangler.revisao-0612-g.json',cfg='wrangler.revisao-0612-h.json',dirG='revisao-0612-g-assets',out='revisao-0612-h-bundle',receipt='RECIBO_REVISAO_0612_H.json';
const CONTRATO='contrato-detalhado-embalagens-r2.candidate.mjs',V1_SHA='e0de4c4753a672395aeac6a70919eb750f668d8e27cce629333cdb0456881de7',BACKUP=CONTRATO+'.v1-antes-0612-h';
const R6_SHA='d67203884e705a17e5eeed5d3f67231a92a0081468f7c149bb0dcb3628beb55d';
const host='https://tata-delivery-os.tata-selecao.workers.dev',cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const h=b=>createHash('sha256').update(b).digest('hex');
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true}).sort()){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=h(fs.readFileSync(f))}return o};
const digest=t=>h(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'));
process.chdir(lab);
function run(args,t=120000,c=cfg){const r=spawnSync(process.execPath,[cli,...args,'--config',c],{windowsHide:true,encoding:'utf8',timeout:t,maxBuffer:64000000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('wrangler '+args.slice(0,2).join(' ')+': '+(r.stderr||r.stdout||'').slice(-500));return r.stdout}
const sql=async c=>JSON.parse(run(['d1','execute',DB,'--remote','--json','--command',c],120000,cfgG))[0]?.results??[];
function current(){const d=JSON.parse(run(['deployments','list','--json'],120000,cfgG)).sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];assert.equal(d.versions.length,1,'deploy dividido no ar');assert.equal(d.versions[0].percentage,100);return d.versions[0].version_id}
const bindings=id=>JSON.parse(run(['versions','view',id,'--json'],120000,cfgG)).resources.bindings;
const smoke=()=>Promise.all(['/','/operacao-real','/api/operacao-real?unit_id=ITAIM','/api/reader-detail/ingest','/api/operacao-real?unit_id=OUTRA'].map(async u=>{const r=await fetch(host+u,{redirect:'manual',headers:u==='/operacao-real'?{Accept:'text/html'}:{},signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status}));
const estacao=async(sector,token,extra={})=>{const headers={Accept:'application/json',...extra};if(token)headers.Authorization='Bearer '+token;const r=await fetch(host+'/api/estacao-tata/operacional?sector='+sector,{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});const b=await r.json().catch(()=>null);return {status:r.status,erro:b?.error??null,metricas:b?.metrics?Object.keys(b.metrics):null}};
const dpapi=t=>{const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command','$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}'],{input:t,windowsHide:true,encoding:'utf8',timeout:20000});if(r.status!==0||!r.stdout.trim())throw Error('DPAPI indisponível');return r.stdout.trim()};
const teste=(f,args)=>{const r=spawnSync(process.execPath,['--no-warnings',path.join(R,'qa',f),...args],{encoding:'utf8',windowsHide:true,timeout:400000});const ult=(r.stdout||'').trim().split('\n').pop();if(r.status!==0)throw Error('teste '+f+': '+ult);return ult};
const hora=t=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t).replace(':',''));
assert(!fs.existsSync(receipt),'recibo já existe: '+receipt);
const rf=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_F.json','utf8')),rg=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_G.json','utf8'));
assert.equal(rg.state,'PUBLISHED');assert.equal(rg.version,G);
const novo=fs.readFileSync(path.join(R,'servidor',CONTRATO));const NOVO_SHA=h(novo);assert(novo.includes('releituraProvada'),'contrato do repositório não é o v2');
const dono='foxxy:'+ROT+':'+process.pid,g=criarGuarda({sql,alvo:ALVO,dono});
const result={state:'CHECKING',rotulo:ROT,commit,base:G,inicio:new Date().toISOString(),checks:[],contrato:{arquivo:CONTRATO,v1:V1_SHA,v2:NOVO_SHA,backup:BACKUP}};const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));const ok=n=>result.checks.push(n);
let deployed=false,travada=false,trocado=false;
try{
 // 1. Linhagem e trava.
 assert.equal((await g.cabeca())?.version_id,G,'cabeça da linhagem não é a g');
 await g.adquirir(G);travada=true;ok('trava da linhagem adquirida no D1');
 assert.equal(current(),G,'versão no ar diferente da cabeça da linhagem: publicação por fora');ok('versão no ar = cabeça da linhagem (g)');
 // 2. Servidor: o da f/g, byte a byte; só o contrato muda, e do v1 conhecido.
 for(const [f,x] of Object.entries(rf.servidor))assert.equal(h(fs.readFileSync(f)),x,'servidor difere da f/g: '+f);
 assert.equal(h(fs.readFileSync('station-operational-r6-20261205.mjs')),R6_SHA,'estação R6 difere');
 const cg=JSON.parse(fs.readFileSync(cfgG,'utf8'));assert.equal(cg.main,'worker-revisao-0612-f.mjs');assert.equal(cg.assets.directory,dirG);ok('servidor = recibo da f (= g); R6 idêntica');
 const atual=h(fs.readFileSync(CONTRATO));assert(atual===V1_SHA||atual===NOVO_SHA,'contrato do lab desconhecido: '+atual);
 if(atual===V1_SHA){fs.copyFileSync(CONTRATO,BACKUP);assert.equal(h(fs.readFileSync(BACKUP)),V1_SHA);fs.writeFileSync(CONTRATO+'.tmp',novo);fs.renameSync(CONTRATO+'.tmp',CONTRATO);trocado=true}
 assert.equal(h(fs.readFileSync(CONTRATO)),NOVO_SHA);ok('contrato v2 no lab (backup do v1 conferido)');
 // 3. Assets: exatamente os da g.
 result.assets_digest=digest(tree(dirG));assert.equal(result.assets_digest,rg.assets_digest,'assets da g mudaram no lab');ok('assets = g (digest do recibo)');
 // 4. Configuração: a da g.
 fs.writeFileSync(cfg,JSON.stringify(cg,null,2));
 const vault=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'TATA','EstacaoTataR6','station-tokens.dpapi.json'),'utf8'));
 const tok={salao:dpapi(vault.salao),delivery:dpapi(vault.delivery)};assert.equal(h(tok.salao),cg.vars.STATION_SALAO_SHA256);assert.equal(h(tok.delivery),cg.vars.STATION_DELIVERY_SHA256);ok('tokens do cofre batem com os hashes da configuração');
 // 5. Pacote e testes obrigatórios.
 fs.rmSync(out,{recursive:true,force:true});run(['deploy','--dry-run','--outdir',out],180000);const pac=path.join(lab,out,'worker-revisao-0612-f.js');result.pacote_sha256=h(fs.readFileSync(pac));
 assert(fs.readFileSync(pac,'utf8').includes('releituraProvada'),'pacote sem o contrato v2');assert.notEqual(result.pacote_sha256,rg.pacote_sha256);
 result.testes={releitura:teste('releitura-contrato.test.mjs',[lab,reais]),
  unificado:teste('unificado.test.mjs',[lab,pac,reais]),cadeia:teste('cadeia-integracao.mjs',[lab,reais]),vigente:teste('vigente-integracao.mjs',[lab,reais]),
  continuidade:teste('continuidade.test.mjs',[dirG]),prazos:teste('prazos-vigencia.test.mjs',[dirG]),guarda:teste('guarda.test.mjs',[path.join(R,'linhagem')])};ok('testes obrigatórios verdes no lab e no pacote');
 result.manifesto_sha256=h(JSON.stringify({servidor:rf.servidor,contrato:NOVO_SHA,assets:result.assets_digest,pacote:result.pacote_sha256,config:h(fs.readFileSync(cfg))}));
 result.antes=await smoke();assert.deepEqual(result.antes,[200,303,401,405,403]);
 result.state='VERIFIED';save();
 // 6. Upload rotulado, bindings iguais, deploy.
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),G);
 result.version=run(['versions','upload','--tag',ROT,'--message',ROT+' '+commit+' '+result.manifesto_sha256.slice(0,16)],180000).match(/(?:Worker |Current )?Version ID:\s*([a-f0-9-]{36})/i)?.[1];assert(result.version,'upload sem id');save();
 const nm=x=>x.filter(b=>b.name!=='ASSETS').map(b=>b.name+':'+b.type).sort(),bg=bindings(G),bn=bindings(result.version);
 assert.deepEqual(nm(bn),nm(bg),'bindings diferentes dos da g');for(const b of bg){if(b.name==='ASSETS')continue;assert.deepEqual(bn.find(x=>x.name===b.name),b,'binding mudou: '+b.name)}ok('bindings idênticos aos da g');
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),G,'publicação concorrente antes da promoção');
 run(['versions','deploy',result.version+'@100%','--yes'],180000);deployed=true;assert.equal(current(),result.version);result.state='DEPLOYED';save();
 await new Promise(r=>setTimeout(r,5000));
 result.depois=await smoke();assert.deepEqual(result.depois,result.antes,'smoke mudou');ok('cinco rotas originais preservadas');
 // 7. Estação R6 continua íntegra.
 const e1=await estacao('salao',null),e2=await estacao('delivery',tok.salao),e3=await estacao('salao',tok.delivery),e4=await estacao('salao',tok.salao,{Origin:'https://e.invalid'});
 assert.deepEqual([e1.status,e2.status,e3.status,e4.status],[401,403,403,403],'segurança da estação');ok('estação: anônimo 401, setor cruzado 403 (2x), Origin 403');
 const s=await estacao('salao',tok.salao),d=await estacao('delivery',tok.delivery),hh=hora(Date.now()),aberto=hh>=1030&&hh<2305;
 for(const x of [s,d])assert(x.status===200||(x.status===503&&x.erro==='SOURCE_UNAVAILABLE'),'estação com token válido: '+x.status);
 result.estacao={salao:s,delivery:d,hora_sp:hh,leitor_no_horario:aberto};ok('estação com token válido autentica');
 await g.registrar({version:result.version,base:G,commit,manifesto:result.manifesto_sha256,rotulo:ROT});assert.equal((await g.cabeca()).version_id,result.version);ok('linhagem: nova cabeça registrada');
 result.state='PUBLISHED';result.rollback=G;result.fim=new Date().toISOString();save();
 console.log(JSON.stringify({state:result.state,version:result.version,rollback:G}));
}catch(e){
 result.erro=String(e.message).slice(0,800);
 if(deployed){try{const now=current();if(now===result.version){run(['versions','deploy',G+'@100%','--yes'],120000,cfgG);result.state=current()===G?'ROLLED_BACK':'ROLLBACK_FAILED';}else{result.state='ROLLBACK_SKIPPED_FOREIGN';result.no_ar=now}}catch(r){result.state='ROLLBACK_FAILED';result.rollback_erro=String(r.message).slice(0,300)}}
 else result.state='NOT_PUBLISHED';
 // O lab volta a descrever o que está no ar: contrato v1 sempre que a g continua (ou volta a ser) a versão no ar.
 if(trocado&&result.state!=='ROLLBACK_SKIPPED_FOREIGN'&&result.state!=='ROLLBACK_FAILED'){try{fs.copyFileSync(BACKUP,CONTRATO);result.contrato.lab_restaurado=h(fs.readFileSync(CONTRATO))===V1_SHA}catch{result.contrato.lab_restaurado=false}}
 save();console.error(JSON.stringify({state:result.state,erro:result.erro}));process.exitCode=1;
}finally{if(travada)try{await g.liberar()}catch{}}
