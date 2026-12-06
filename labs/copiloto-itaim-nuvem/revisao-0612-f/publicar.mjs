// Publica a revisão 06/12-f: entrada ÚNICA (Estação Tatá R6 + revisão e) + cadeia de releitura + aviso de contingência.
// Linhagem: trava no D1 (vale para qualquer máquina) → versão no ar = cabeça ATIVA da linhagem (semeada uma vez com a
// e8000da5, procedência do recibo da e) → grafo do servidor = manifesto f0c90e87 + módulos da e + R6 byte a byte →
// assets = os da e + 1 arquivo testado → testes obrigatórios no PACOTE do wrangler → tabela aditiva → upload rotulado →
// bindings: só os dois hashes da R6 a mais → deploy → smoke + rota da estação com os tokens reais (DPAPI, nunca
// impressos) → linhagem registrada → trava liberada. Falha depois do deploy volta para a base SÓ se a versão no ar
// ainda for a nossa (nunca rollback cego sobre outra frente). Não toca no caixa. Janelas ocultas.
// Uso: node publicar.mjs <lab> <pasta-copiloto-itaim-nuvem> <pasta-pacotes-reais> <commit>
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
const [lab,rep,reais,commit]=process.argv.slice(2);assert(lab&&rep&&reais&&/^[a-f0-9]{7,40}$/.test(commit??''),'uso: node publicar.mjs <lab> <copiloto> <reais> <commit>');
const R=path.resolve(rep),M=JSON.parse(fs.readFileSync(path.join(R,'MANIFESTO_F0C90E87.json'),'utf8'));
const {criarGuarda}=await import(pathToFileURL(path.join(R,'linhagem','guarda-publicacao.mjs')).href);
const E='e8000da5-0504-4a81-bc69-fde3c6e2166c',ROT='revisao-0612-f',ALVO='tata-delivery-os',DB='delivery-os-itaim-access';
const cfgE='wrangler.revisao-0612-e.json',cfgR6='wrangler.estacao-tata-r6-release.json',cfg='wrangler.revisao-0612-f.json',dirE='revisao-0612-e-assets',dir='revisao-0612-f-assets',out='revisao-0612-f-bundle',receipt='RECIBO_REVISAO_0612_F.json';
const DIGEST_E='15028dc031c2da5ae86e70b39f348206bf8536913b733912580621e4315311a1',R6_SHA='d67203884e705a17e5eeed5d3f67231a92a0081468f7c149bb0dcb3628beb55d';
const DA_E={'delivery-vigente-20261206.mjs':0,'worker-session-r101-vigente.mjs':0,'worker-revisao-0612-e.mjs':0};
const NOVOS=['delivery-cadeia-20261206.mjs','worker-session-r101-cadeia.mjs','worker-revisao-0612-f.mjs'];
const host='https://tata-delivery-os.tata-selecao.workers.dev',cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const h=b=>createHash('sha256').update(b).digest('hex');
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true}).sort()){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=h(fs.readFileSync(f))}return o};
const digest=t=>h(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'));
process.chdir(lab);
function run(args,t=120000,c=cfg){const r=spawnSync(process.execPath,[cli,...args,'--config',c],{windowsHide:true,encoding:'utf8',timeout:t,maxBuffer:64000000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('wrangler '+args.slice(0,2).join(' ')+': '+(r.stderr||r.stdout||'').slice(-500));return r.stdout}
const sql=async c=>JSON.parse(run(['d1','execute',DB,'--remote','--json','--command',c],120000,cfgE))[0]?.results??[];
function current(){const d=JSON.parse(run(['deployments','list','--json'],120000,cfgE)).sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];assert.equal(d.versions.length,1,'deploy dividido no ar');assert.equal(d.versions[0].percentage,100);return d.versions[0].version_id}
const bindings=id=>JSON.parse(run(['versions','view',id,'--json'],120000,cfgE)).resources.bindings;
const smoke=()=>Promise.all(['/','/operacao-real','/api/operacao-real?unit_id=ITAIM','/api/reader-detail/ingest','/api/operacao-real?unit_id=OUTRA'].map(async u=>{const r=await fetch(host+u,{redirect:'manual',headers:u==='/operacao-real'?{Accept:'text/html'}:{},signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status}));
const estacao=async(sector,token,extra={})=>{const headers={Accept:'application/json',...extra};if(token)headers.Authorization='Bearer '+token;const r=await fetch(host+'/api/estacao-tata/operacional?sector='+sector,{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});const b=await r.json().catch(()=>null);return {status:r.status,erro:b?.error??null,metricas:b?.metrics?Object.keys(b.metrics):null}};
const dpapi=t=>{const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command','$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}'],{input:t,windowsHide:true,encoding:'utf8',timeout:20000});if(r.status!==0||!r.stdout.trim())throw Error('DPAPI indisponível');return r.stdout.trim()};
const teste=(f,args)=>{const r=spawnSync(process.execPath,['--no-warnings',path.join(R,'qa',f),...args],{encoding:'utf8',windowsHide:true,timeout:300000});const ult=(r.stdout||'').trim().split('\n').pop();if(r.status!==0)throw Error('teste '+f+': '+ult);return ult};
const hora=t=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t).replace(':',''));
assert(!fs.existsSync(receipt),'recibo já existe: '+receipt);
const dono='foxxy:'+ROT+':'+process.pid,g=criarGuarda({sql,alvo:ALVO,dono});
const result={state:'CHECKING',rotulo:ROT,commit,base:E,inicio:new Date().toISOString(),checks:[]};const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));const ok=n=>result.checks.push(n);
let deployed=false,travada=false;
try{
 // 1. Linhagem e trava (D1).
 await g.preparar();
 let cab=await g.cabeca();
 if(!cab){assert.equal(current(),E,'linhagem vazia e versão no ar não é a e8000da5');const re=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_E.json','utf8'));assert.equal(re.state,'PUBLISHED');assert.equal(re.version,E);
  await g.semear({version:E,base:'f95570b6-577b-464c-936b-fdb8047ecc40',commit:'e552c991',manifesto:re.assets_digest,rotulo:'revisao-0612-e',publicado_em:Date.parse(re.fim)});cab=await g.cabeca();ok('linhagem semeada com a e8000da5 (recibo da e)')}
 assert.equal(cab.version_id,E,'cabeça da linhagem não é a base desta revisão');
 await g.adquirir(E);travada=true;ok('trava da linhagem adquirida no D1');
 assert.equal(current(),E,'versão no ar diferente da cabeça da linhagem: publicação por fora');ok('versão no ar = cabeça da linhagem');
 // 2. Servidor: grafo antigo intacto; R6 e módulos da e byte a byte; novos do repositório.
 for(const [f,x] of Object.entries(M.servidor)){if(x==='AUSENTE_NA_PASTA_DO_LAB'){assert(!fs.existsSync(f),'apareceu no lab: '+f);continue}assert.equal(h(fs.readFileSync(f)),x,'servidor difere do manifesto: '+f)}
 const re=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_E.json','utf8'));for(const f of Object.keys(DA_E))assert.equal(h(fs.readFileSync(f)),re.servidor[f],'módulo da e mudou: '+f);
 assert.equal(h(fs.readFileSync('station-operational-r6-20261205.mjs')),R6_SHA,'estação R6 difere da publicada');ok('grafo do servidor: manifesto + e + R6 idênticos');
 result.servidor={};for(const f of NOVOS){const a=h(fs.readFileSync(path.join(R,'servidor',f)));fs.copyFileSync(path.join(R,'servidor',f),f);assert.equal(h(fs.readFileSync(f)),a);result.servidor[f]=a}
 const gen=spawnSync(process.execPath,[path.join(R,'revisao-0612-f','gerar-servidor.cjs'),lab],{encoding:'utf8',windowsHide:true});assert.equal(gen.status,0,'geração');for(const f of NOVOS)assert.equal(h(fs.readFileSync(f)),result.servidor[f],'gerado difere do testado: '+f);ok('módulos novos gerados = testados');
 // 3. Assets: e + exatamente o arquivo testado.
 assert.equal(digest(tree(dirE)),DIGEST_E,'assets da e mudaram');const tn=tree(path.join(R,'assets')),te=tree(dirE);
 result.alterados=[...new Set([...Object.keys(tn),...Object.keys(te)])].filter(k=>tn[k]!==te[k]).sort();assert.deepEqual(result.alterados,['surfaces/continuidade-lista.js'],'assets alterados inesperados');
 fs.rmSync(dir,{recursive:true,force:true});fs.cpSync(path.join(R,'assets'),dir,{recursive:true});result.assets_digest=digest(tree(dir));assert.equal(result.assets_digest,digest(tn));ok('assets = e + continuidade-lista.js');
 // 4. Configuração: a da e, com main/assets da f e os dois hashes que a R6 gerou (tokens no cofre DPAPI conferidos).
 const ce=JSON.parse(fs.readFileSync(cfgE,'utf8')),c6=JSON.parse(fs.readFileSync(cfgR6,'utf8'));assert.equal(ce.main,'worker-revisao-0612-e.mjs');
 const vault=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'TATA','EstacaoTataR6','station-tokens.dpapi.json'),'utf8'));
 const tok={salao:dpapi(vault.salao),delivery:dpapi(vault.delivery)};assert.equal(h(tok.salao),c6.vars.STATION_SALAO_SHA256);assert.equal(h(tok.delivery),c6.vars.STATION_DELIVERY_SHA256);ok('tokens da R6 no cofre batem com os hashes');
 const conf={...ce,main:'worker-revisao-0612-f.mjs',assets:{...ce.assets,directory:dir},vars:{...ce.vars,STATION_SALAO_SHA256:c6.vars.STATION_SALAO_SHA256,STATION_DELIVERY_SHA256:c6.vars.STATION_DELIVERY_SHA256}};
 for(const k of Object.keys(ce))if(!['main','assets','vars'].includes(k))assert.deepEqual(conf[k],ce[k]);fs.writeFileSync(cfg,JSON.stringify(conf,null,2));
 // 5. Pacote e testes obrigatórios sobre ele.
 fs.rmSync(out,{recursive:true,force:true});run(['deploy','--dry-run','--outdir',out],180000);const pac=path.join(lab,out,'worker-revisao-0612-f.js');result.pacote_sha256=h(fs.readFileSync(pac));
 result.testes={unificado:teste('unificado.test.mjs',[lab,pac,reais]),cadeia:teste('cadeia-integracao.mjs',[lab,reais]),vigente:teste('vigente-integracao.mjs',[lab,reais]),continuidade:teste('continuidade.test.mjs',[dir]),prazos:teste('prazos-vigencia.test.mjs',[dir]),guarda:teste('guarda.test.mjs',[path.join(R,'linhagem')])};ok('testes obrigatórios verdes no pacote');
 result.manifesto_sha256=h(JSON.stringify({servidor:result.servidor,assets:result.assets_digest,pacote:result.pacote_sha256,config:h(fs.readFileSync(cfg))}));
 result.antes=await smoke();assert.deepEqual(result.antes,[200,303,401,405,403]);
 // 6. Tabela aditiva da cadeia.
 const {schemaCadeia}=await import(pathToFileURL(path.join(lab,'delivery-cadeia-20261206.mjs')).href);await sql(schemaCadeia);
 const t=(await sql("SELECT sql FROM sqlite_master WHERE name='reader_delivery_cadeia'"))[0]?.sql;assert.equal(t,schemaCadeia.replace('CREATE TABLE IF NOT EXISTS','CREATE TABLE'));ok('tabela aditiva reader_delivery_cadeia');
 result.state='VERIFIED';save();
 // 7. Upload rotulado, bindings, deploy.
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),E);
 result.version=run(['versions','upload','--tag',ROT,'--message',ROT+' '+commit+' '+result.manifesto_sha256.slice(0,16)],180000).match(/(?:Worker |Current )?Version ID:\s*([a-f0-9-]{36})/i)?.[1];assert(result.version,'upload sem id');save();
 const nm=x=>x.filter(b=>b.name!=='ASSETS').map(b=>b.name+':'+b.type).sort(),be=bindings(E),bn=bindings(result.version);
 assert.deepEqual(nm(bn),[...nm(be),'STATION_DELIVERY_SHA256:plain_text','STATION_SALAO_SHA256:plain_text'].sort(),'bindings inesperados');for(const b of be){if(b.name==='ASSETS')continue;assert.deepEqual(bn.find(x=>x.name===b.name),b,'binding mudou: '+b.name)}ok('bindings: só os dois hashes da R6 a mais');
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),E,'publicação concorrente antes da promoção');
 run(['versions','deploy',result.version+'@100%','--yes'],180000);deployed=true;assert.equal(current(),result.version);result.state='DEPLOYED';save();
 await new Promise(r=>setTimeout(r,5000));
 result.depois=await smoke();assert.deepEqual(result.depois,result.antes,'smoke mudou');ok('cinco rotas originais preservadas');
 // 8. Estação com os tokens reais: autenticação provada; fonte fechada fora do horário não é falha.
 const e1=await estacao('salao',null),e2=await estacao('delivery',tok.salao),e3=await estacao('salao',tok.delivery),e4=await estacao('salao',tok.salao,{Origin:'https://e.invalid'});
 assert.deepEqual([e1.status,e2.status,e3.status,e4.status],[401,403,403,403],'segurança da estação');ok('estação: anônimo 401, setor cruzado 403 (2x), Origin 403');
 const s=await estacao('salao',tok.salao),d=await estacao('delivery',tok.delivery),hh=hora(Date.now()),aberto=hh>=1030&&hh<2305;
 for(const x of [s,d])assert(x.status===200||(x.status===503&&x.erro==='SOURCE_UNAVAILABLE'),'estação com token válido: '+x.status);
 result.estacao={salao:s,delivery:d,hora_sp:hh,leitor_no_horario:aberto,nota:aberto?'no horário do leitor':'fora do horário do leitor (fecha 23:05 por desenho): 503 SOURCE_UNAVAILABLE esperado, autenticação provada'};ok('estação com token válido autentica');
 await g.registrar({version:result.version,base:E,commit,manifesto:result.manifesto_sha256,rotulo:ROT});assert.equal((await g.cabeca()).version_id,result.version);ok('linhagem: nova cabeça registrada');
 result.state='PUBLISHED';result.rollback=E;result.fim=new Date().toISOString();save();
 console.log(JSON.stringify({state:result.state,version:result.version,rollback:E,estacao:result.estacao.nota}));
}catch(e){
 result.erro=String(e.message).slice(0,800);
 if(deployed){try{const now=current();if(now===result.version){run(['versions','deploy',E+'@100%','--yes'],120000,cfgE);result.state=current()===E?'ROLLED_BACK':'ROLLBACK_FAILED';}else{result.state='ROLLBACK_SKIPPED_FOREIGN';result.no_ar=now}}catch(r){result.state='ROLLBACK_FAILED';result.rollback_erro=String(r.message).slice(0,300)}}
 else result.state='NOT_PUBLISHED';
 save();console.error(JSON.stringify({state:result.state,erro:result.erro}));process.exitCode=1;
}finally{if(travada)try{await g.liberar()}catch{}}
