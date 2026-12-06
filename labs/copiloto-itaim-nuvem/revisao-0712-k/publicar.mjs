// Publica a revisão 07/12-k sobre a i (20b50fd5), na linhagem única do Worker tata-delivery-os.
//   Automações (missão final): a ficha do Copiloto ganha o adaptador R84 (assets/acoes-r84-navegador.js) — o visto
//     "pronto no iFood" e as sacolas conferidas vão ao núcleo da 5397 pelo canal R84 já publicado; o servidor R84 passa a
//     aceitar AVISO de 2 a 9 sacolas (frase com a contagem; a de 2 é a mesma de antes).
//   Telas informativas: /tv, /tv/a/* e /api/tv/quadro (código por tela; só o SHA-256 vai à configuração).
// Linhagem: trava no D1 → cabeça ATIVA = i = versão no ar → servidor do lab = i (actions-app-r84 conhecido, adaptador
// v125) → assets = i + exatamente os 8 → códigos das TVs no cofre DPAPI → testes no PACOTE e nos assets → upload rotulado →
// bindings = os da i + TV_TOKENS_SHA256 → deploy → smoke, assets servidos, TV e estação → linhagem registrada → trava
// liberada. Falha antes do deploy devolve o lab à i; falha depois volta para a i SÓ se a versão no ar ainda for a nossa.
// Rollback manual a qualquer hora:
//   wrangler versions deploy 20b50fd5-14d1-46cb-92b0-6761807dce55@100% --config wrangler.revisao-0612-i.json
// Não toca no caixa nem nos dados. Janelas ocultas. Nenhum código de TV sai no terminal.
// Uso: node publicar.mjs <lab> <pasta-copiloto-itaim-nuvem> <pasta-pacotes-reais> <api-body-real.json> <commit> [--ensaio]
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash,randomBytes} from 'node:crypto';import {pathToFileURL} from 'node:url';
const [lab,rep,reais,corpo,commit]=process.argv.slice(2),ENSAIO=process.argv.includes('--ensaio');
assert(lab&&rep&&reais&&corpo&&/^[a-f0-9]{7,40}$/.test(commit??''),'uso: node publicar.mjs <lab> <copiloto> <reais> <api-body> <commit> [--ensaio]');
const R=path.resolve(rep);
const {criarGuarda}=await import(pathToFileURL(path.join(R,'linhagem','guarda-publicacao.mjs')).href);
const I='20b50fd5-14d1-46cb-92b0-6761807dce55',ROT='revisao-0712-k',ALVO='tata-delivery-os',DB='delivery-os-itaim-access';
const cfgI='wrangler.revisao-0612-i.json',cfg='wrangler.revisao-0712-k.json',dirI='revisao-0612-i-assets',dir='revisao-0712-k-assets',out='revisao-0712-k-bundle',receipt=ENSAIO?'ENSAIO_REVISAO_0712_K.json':'RECIBO_REVISAO_0712_K.json';
const ESPERADOS=['acoes-navegador.js','acoes-r84-navegador.js','surfaces/acoes-itaim.js','surfaces/refino-20261201/fila-produtos-39.js','surfaces/refino-20261201/prioridade-motoboy.js','surfaces/refino-20261201/tv-passiva.js','tv-quadro.css','tv-quadro.js'];
const R84='actions-app-r84.candidate.mjs',R84_I='d500d2ab939c199f2344c92ae7841cc05b97e62b0031066e6d2dcc2569fc7956',V125_SHA='38f47b7a41408989f0c8b7232e604d633c1134f7a4af92fddf53256b7ccc79ed',ADAPT='adaptadores-reais-v124.mjs';
const NOVOS=['tv-quadro-k.mjs','tv-ativos-k.mjs','worker-revisao-0712-k.mjs'],BACKUP=R84+'.antes-0712-k';
const TELAS=['sushi-1','sushi-2','sushi-3','cozinha-1','motoboys'];
const host='https://tata-delivery-os.tata-selecao.workers.dev',cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const cofre=path.join(process.env.LOCALAPPDATA,'TATA','EstacaoTataR6'),cofreTV=path.join(cofre,'tv-codigos.dpapi.json'),linksTV=path.join(cofre,'LINKS_TVS_ITAIM.txt');
const h=b=>createHash('sha256').update(b).digest('hex');
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true}).sort()){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=h(fs.readFileSync(f))}return o};
const digest=t=>h(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'));
process.chdir(lab);
function run(args,t=120000,c=cfg){const r=spawnSync(process.execPath,[cli,...args,'--config',c],{windowsHide:true,encoding:'utf8',timeout:t,maxBuffer:64000000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('wrangler '+args.slice(0,2).join(' ')+': '+(r.stderr||r.stdout||'').slice(-500));return r.stdout}
const sql=async c=>JSON.parse(run(['d1','execute',DB,'--remote','--json','--command',c],120000,cfgI))[0]?.results??[];
function current(){const d=JSON.parse(run(['deployments','list','--json'],120000,cfgI)).sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];assert.equal(d.versions.length,1,'deploy dividido no ar');assert.equal(d.versions[0].percentage,100);return d.versions[0].version_id}
const bindings=id=>JSON.parse(run(['versions','view',id,'--json'],120000,cfgI)).resources.bindings;
const smoke=()=>Promise.all(['/','/operacao-real','/api/operacao-real?unit_id=ITAIM','/api/reader-detail/ingest','/api/operacao-real?unit_id=OUTRA'].map(async u=>{const r=await fetch(host+u,{redirect:'manual',headers:u==='/operacao-real'?{Accept:'text/html'}:{},signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status}));
const estacao=async(sector,token,extra={})=>{const headers={Accept:'application/json',...extra};if(token)headers.Authorization='Bearer '+token;const r=await fetch(host+'/api/estacao-tata/operacional?sector='+sector,{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});const b=await r.json().catch(()=>null);return {status:r.status,erro:b?.error??null}};
const ps=(script,input)=>{const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command',script],{input,windowsHide:true,encoding:'utf8',timeout:20000});if(r.status!==0||!r.stdout.trim())throw Error('DPAPI indisponível');return r.stdout.trim()};
const dpapi=t=>ps('$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}',t);
const protege=t=>ps('ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()) -AsPlainText -Force | ConvertFrom-SecureString',t);
const B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',codigo=()=>{const b=randomBytes(16);return Array.from(b,x=>B32[x&31]).join('')};
const teste=(f,args)=>{const r=spawnSync(process.execPath,['--no-warnings',path.join(R,'qa',f),...args],{encoding:'utf8',windowsHide:true,timeout:400000});const ult=(r.stdout||'').trim().split('\n').pop();if(r.status!==0)throw Error('teste '+f+': '+ult);return ult};
const hora=t=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t).replace(':',''));
assert(!fs.existsSync(receipt),'recibo já existe: '+receipt);
const rf=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_F.json','utf8')),ri=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_I.json','utf8'));
assert.equal(ri.state,'PUBLISHED');assert.equal(ri.version,I);
const dono='foxxy:'+ROT+':'+process.pid,g=criarGuarda({sql,alvo:ALVO,dono});
const result={state:'CHECKING',rotulo:ROT,ensaio:ENSAIO,commit,base:I,inicio:new Date().toISOString(),checks:[]};
const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));const ok=n=>result.checks.push(n);
let deployed=false,travada=false,trocado=false;const criados=[];
const devolver=()=>{if(trocado){fs.copyFileSync(BACKUP,R84);result.lab_restaurado=h(fs.readFileSync(R84))===R84_I}for(const f of criados)fs.rmSync(f,{force:true})};
try{
 // 1. Linhagem e trava.
 assert.equal((await g.cabeca())?.version_id,I,'cabeça da linhagem não é a i');
 if(!ENSAIO){await g.adquirir(I);travada=true;ok('trava da linhagem adquirida no D1')}
 assert.equal(current(),I,'versão no ar diferente da cabeça da linhagem: publicação por fora');ok('versão no ar = cabeça da linhagem (i)');
 // 2. Servidor do lab = o da i.
 for(const [f,x] of Object.entries(rf.servidor))assert.equal(h(fs.readFileSync(f)),x,'servidor difere da f/i: '+f);
 assert.equal(h(fs.readFileSync(ADAPT)),V125_SHA,'adaptador do lab não é o v125 da i');assert.equal(h(fs.readFileSync(R84)),R84_I,'R84 do lab não é o da i');
 const ci=JSON.parse(fs.readFileSync(cfgI,'utf8'));assert.equal(ci.main,'worker-revisao-0612-f.mjs');assert.equal(ci.assets.directory,dirI);
 for(const f of NOVOS)if(fs.existsSync(f))assert.equal(h(fs.readFileSync(f)),h(fs.readFileSync(path.join(R,'servidor',f))),'arquivo novo já existe no lab e difere: '+f);ok('servidor do lab = i');
 // 3. Assets: i + exatamente os 8.
 assert.equal(digest(tree(dirI)),ri.assets_digest,'assets da i mudaram no lab');const tn=tree(path.join(R,'assets')),ti=tree(dirI);
 result.alterados=[...new Set([...Object.keys(tn),...Object.keys(ti)])].filter(k=>tn[k]!==ti[k]).sort();assert.deepEqual(result.alterados,ESPERADOS,'assets alterados inesperados');
 const fecho=spawnSync(process.execPath,[path.join(R,'revisao-0712-k','fecho-tv.mjs'),'--conferir'],{encoding:'utf8',windowsHide:true});assert.equal(fecho.status,0,'fecho da TV desatualizado');result.fecho_tv=fecho.stdout.trim();
 fs.rmSync(dir,{recursive:true,force:true});fs.cpSync(path.join(R,'assets'),dir,{recursive:true});result.assets_digest=digest(tree(dir));assert.equal(result.assets_digest,digest(tn));ok('assets = i + 8 arquivos da k; fecho da TV conferido');
 // 4. Servidor k no lab (backup do R84 da i conferido).
 fs.copyFileSync(R84,BACKUP);assert.equal(h(fs.readFileSync(BACKUP)),R84_I);
 for(const f of NOVOS)if(!fs.existsSync(f)){fs.copyFileSync(path.join(R,'servidor',f),f);criados.push(f)}
 const r84=fs.readFileSync(path.join(R,'servidor',R84));fs.writeFileSync(R84+'.tmp',r84);fs.renameSync(R84+'.tmp',R84);trocado=true;
 result.servidor={[R84]:h(r84),...Object.fromEntries(NOVOS.map(f=>[f,h(fs.readFileSync(f))]))};ok('servidor k no lab: R84 2..9 + rota da TV');
 // 5. Códigos das TVs: cofre DPAPI (gera uma vez; depois reaproveita). Só o hash vai à configuração.
 fs.mkdirSync(cofre,{recursive:true});let cod;
 if(fs.existsSync(cofreTV)){const v=JSON.parse(fs.readFileSync(cofreTV,'utf8'));cod=Object.fromEntries(TELAS.map(k=>[k,dpapi(v[k])]))}
 else{cod=Object.fromEntries(TELAS.map(k=>[k,codigo()]));fs.writeFileSync(cofreTV+'.tmp',JSON.stringify(Object.fromEntries(TELAS.map(k=>[k,protege(cod[k])])),null,1));fs.renameSync(cofreTV+'.tmp',cofreTV)}
 assert(TELAS.every(k=>/^[A-Z2-7]{16}$/.test(cod[k]))&&new Set(Object.values(cod)).size===TELAS.length,'códigos das TVs inválidos');
 const mapa=Object.fromEntries(TELAS.map(k=>[k,h(cod[k])]));ok('códigos das TVs no cofre DPAPI ('+TELAS.length+')');
 const conf={...ci,main:'worker-revisao-0712-k.mjs',assets:{...ci.assets,directory:dir},vars:{...ci.vars,TV_TOKENS_SHA256:JSON.stringify(mapa)}};fs.writeFileSync(cfg,JSON.stringify(conf,null,2));
 const vault=JSON.parse(fs.readFileSync(path.join(cofre,'station-tokens.dpapi.json'),'utf8'));
 const tok={salao:dpapi(vault.salao),delivery:dpapi(vault.delivery)};assert.equal(h(tok.salao),ci.vars.STATION_SALAO_SHA256);assert.equal(h(tok.delivery),ci.vars.STATION_DELIVERY_SHA256);ok('tokens da estação batem com a configuração');
 // 6. Pacote e testes obrigatórios.
 fs.rmSync(out,{recursive:true,force:true});run(['deploy','--dry-run','--outdir',out],180000);const pac=path.join(lab,out,'worker-revisao-0712-k.js'),src=fs.readFileSync(pac,'utf8');result.pacote_sha256=h(src);
 for(const x of ['tata-tv-quadro@1','MONTAGEM_','releituraProvada','nomeTeknisa','TV_TOKENS_SHA256'])assert(src.includes(x),'pacote sem '+x);
 result.testes={releitura:teste('releitura-contrato.test.mjs',[lab,reais]),unificado:teste('unificado.test.mjs',[lab,pac,reais]),cadeia:teste('cadeia-integracao.mjs',[lab,reais]),vigente:teste('vigente-integracao.mjs',[lab,reais]),
  continuidade:teste('continuidade.test.mjs',[dir]),prazos:teste('prazos-vigencia.test.mjs',[dir]),guarda:teste('guarda.test.mjs',[path.join(R,'linhagem')]),sacolas:teste('sacolas.test.mjs',[dir,corpo]),
  tata_revisao:teste('tata-revisao.test.mjs',[dir]),expedicao:teste('expedicao.test.mjs',[dir,corpo]),nomes:teste('nomes-teknisa.test.mjs',[corpo]),acoes_r84:teste('acoes-r84.test.mjs',[dir]),tv:teste('tv-quadro.test.mjs',[dir,corpo])};
 assert(!/PULADO/.test(result.testes.tv),'teste da TV sem a leitura real');ok('testes obrigatórios verdes no pacote e nos assets copiados');
 result.manifesto_sha256=h(JSON.stringify({servidor:rf.servidor,k:result.servidor,adaptador:V125_SHA,assets:result.assets_digest,pacote:result.pacote_sha256,config:h(fs.readFileSync(cfg))}));
 result.antes=await smoke();assert.deepEqual(result.antes,[200,303,401,405,403]);
 result.state='VERIFIED';save();
 if(ENSAIO){devolver();result.state='ENSAIO_VERIFICADO';save();console.log(JSON.stringify({state:result.state,pacote:result.pacote_sha256,testes:result.testes}))}else{
 // 7. Upload, bindings = i + TV_TOKENS_SHA256, deploy.
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),I);
 result.version=run(['versions','upload','--tag',ROT,'--message',ROT+' '+commit+' '+result.manifesto_sha256.slice(0,16)],180000).match(/(?:Worker |Current )?Version ID:\s*([a-f0-9-]{36})/i)?.[1];assert(result.version,'upload sem id');save();
 const bi=bindings(I),bn=bindings(result.version);
 for(const b of bi){if(b.name==='ASSETS')continue;assert.deepEqual(bn.find(x=>x.name===b.name),b,'binding mudou: '+b.name)}
 assert.deepEqual(bn.filter(b=>b.name!=='ASSETS'&&!bi.some(x=>x.name===b.name)).map(b=>b.name),['TV_TOKENS_SHA256'],'binding inesperado');ok('bindings = i + TV_TOKENS_SHA256');
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),I,'publicação concorrente antes da promoção');
 run(['versions','deploy',result.version+'@100%','--yes'],180000);deployed=true;assert.equal(current(),result.version);result.state='DEPLOYED';save();
 await new Promise(r=>setTimeout(r,5000));
 result.depois=await smoke();assert.deepEqual(result.depois,result.antes,'smoke mudou');ok('cinco rotas originais preservadas');
 // 8. TV: página, fecho, código errado, cada código na sua praça. Nenhum código impresso.
 const tvq=async c=>{const r=await fetch(host+'/api/tv/quadro',{headers:c?{Authorization:'Bearer '+c}:{},signal:AbortSignal.timeout(15000)});const b=await r.json().catch(()=>null);return {status:r.status,tela:b?.tela??null,mode:b?.mode??null,observed:Number.isSafeInteger(b?.v?.observed_at)}};
 const pg=await fetch(host+'/tv',{signal:AbortSignal.timeout(15000)}),pgt=await pg.text();assert.equal(pg.status,200);assert(pg.headers.get('content-security-policy')?.includes("default-src 'none'"),'TV sem CSP');
 const js=await fetch(host+'/tv/a/tv-quadro.js',{signal:AbortSignal.timeout(15000)});assert.equal(h(Buffer.from(await js.arrayBuffer())),tn['tv-quadro.js'],'tv-quadro.js servido difere');
 const fora=await fetch(host+'/tv/a/acoes-navegador.js',{signal:AbortSignal.timeout(15000)});await fora.body?.cancel();assert.equal(fora.status,404,'arquivo fora do fecho servido');
 const sem=await tvq(null),errado=await tvq('ZZZZZZZZZZZZZZZZ');assert.deepEqual([sem.status,errado.status],[401,403],'TV sem/errado');
 result.tv={pagina:pg.status,csp:true,telas:{}};for(const k of TELAS){const x=await tvq(cod[k]);assert.equal(x.status,200,'TV '+k);assert.equal(x.tela,k);result.tv.telas[k]={mode:x.mode,leitura:x.observed}}
 ok('TV: página com CSP, fecho servido, 401/403, cada código na sua praça');
 // 9. Assets alterados servidos (rota protegida fica registrada como tal) e estação R6 íntegra.
 result.servidos={};for(const k of ESPERADOS){const r=await fetch(host+'/'+k,{redirect:'manual',signal:AbortSignal.timeout(15000)});if(r.status===200){result.servidos[k]=h(Buffer.from(await r.arrayBuffer()))===tn[k]?'IGUAL':'DIFERENTE'}else{await r.body?.cancel();result.servidos[k]='HTTP '+r.status}}
 assert(!Object.values(result.servidos).includes('DIFERENTE'),'asset servido difere do testado');
 const e1=await estacao('salao',null),e2=await estacao('delivery',tok.salao),e3=await estacao('salao',tok.delivery),e4=await estacao('salao',tok.salao,{Origin:'https://e.invalid'});
 assert.deepEqual([e1.status,e2.status,e3.status,e4.status],[401,403,403,403],'segurança da estação');
 const s=await estacao('salao',tok.salao),d=await estacao('delivery',tok.delivery);for(const x of [s,d])assert(x.status===200||(x.status===503&&x.erro==='SOURCE_UNAVAILABLE'),'estação com token válido: '+x.status);
 result.estacao={salao:s,delivery:d,hora_sp:hora(Date.now())};ok('estação R6 íntegra');
 await g.registrar({version:result.version,base:I,commit,manifesto:result.manifesto_sha256,rotulo:ROT});assert.equal((await g.cabeca()).version_id,result.version);ok('linhagem: nova cabeça registrada');
 // 10. Links das TVs para o César (arquivo local, fora do Git e do terminal).
 fs.writeFileSync(linksTV,['Telas informativas TATÁ Itaim — abrir UMA vez no navegador de cada TV (o código fica guardado na TV).',
  'Código perdido ou TV trocada: avise; os códigos são trocados na próxima publicação.',''].concat(TELAS.map(k=>({'sushi-1':'Sushi — tela 1 (Combinados + Duplas)','sushi-2':'Sushi — tela 2 (Enrolados)','sushi-3':'Sushi — tela 3 (Sushi Quentes)','cozinha-1':'Cozinha — tela 1','motoboys':'Painel dos motoboys'})[k]+'\n  '+host+'/tv#t='+cod[k].match(/.{4}/g).join('-')+'\n')).join('\n'));
 result.links_tv=linksTV;result.state='PUBLISHED';result.rollback=I;result.fim=new Date().toISOString();save();
 console.log(JSON.stringify({state:result.state,version:result.version,rollback:I,links:linksTV}));
 }
}catch(e){
 result.erro=String(e.message).slice(0,800);
 if(deployed){try{const now=current();if(now===result.version){run(['versions','deploy',I+'@100%','--yes'],120000,cfgI);result.state=current()===I?'ROLLED_BACK':'ROLLBACK_FAILED';}else{result.state='ROLLBACK_SKIPPED_FOREIGN';result.no_ar=now}}catch(r){result.state='ROLLBACK_FAILED';result.rollback_erro=String(r.message).slice(0,300)}}
 else result.state=ENSAIO?'ENSAIO_REPROVADO':'NOT_PUBLISHED';
 if(result.state!=='ROLLBACK_SKIPPED_FOREIGN'&&result.state!=='ROLLBACK_FAILED'){try{devolver()}catch{result.lab_restaurado=false}}
 save();console.error(JSON.stringify({state:result.state,erro:result.erro}));process.exitCode=1;
}finally{if(travada)try{await g.liberar()}catch{}}
