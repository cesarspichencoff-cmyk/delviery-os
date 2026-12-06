// Publica a revisão 06/12-i CONSOLIDADA (i + j numa só publicação, sem versão intermediária no ar), sobre a h.
//   i (interface, 7 assets sobre os da g/h): piso de leitura de 14 px, seletor de mesas por praça com alvos de 48 px,
//     área de toque na planta sem sobreposição, hubs de Operação/Gestão, ponte de nomes das Sacolas (Q-031).
//   j (servidor, só nomes): adaptadores-reais-v124.mjs do lab passa a ser o candidato v125 (nome do cadastro Teknisa de
//     28/11 fora do V73, sem trocar nenhum nome existente) + nomes-teknisa-28nov.mjs ao lado.
// Todo o resto é a h: entrada e módulos do recibo da f, contrato v2 da h, estação R6, bindings.
// Linhagem: hora (só depois do fim da sonda, 07/12 02h20Z) → trava no D1 → cabeça ATIVA = h = versão no ar → servidor =
// recibo da f + contrato da h → assets = g + exatamente os 7 → backup do adaptador v124 → v125 e nomes copiados do
// repositório → testes obrigatórios no PACOTE e nos assets → upload rotulado → bindings iguais aos da h → deploy → smoke,
// assets servidos e estação → linhagem registrada → trava liberada. Falha antes do deploy devolve o adaptador v124 ao
// lab; falha depois volta para a h SÓ se a versão no ar ainda for a nossa. Rollback manual a qualquer hora:
//   wrangler versions deploy d7559efb-c79f-4f66-b94d-c2b06d4d9509@100% --config wrangler.revisao-0612-h.json
// Não toca no caixa nem no D1 de dados. Janelas ocultas.
// Uso: node publicar.mjs <lab> <pasta-copiloto-itaim-nuvem> <pasta-pacotes-reais> <api-body-real.json> <commit> [--ensaio]
//   --agora: publica antes do fim da sonda do turno (dispensa explícita do César, 06/12).
//   --ensaio: faz todas as conferências e o pacote (dry-run) e roda os testes; não envia, não promove, não trava, e
//             devolve o lab ao estado da h.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
const [lab,rep,reais,corpo,commit]=process.argv.slice(2),ENSAIO=process.argv.includes('--ensaio'),AGORA=process.argv.includes('--agora');
assert(lab&&rep&&reais&&corpo&&/^[a-f0-9]{7,40}$/.test(commit??''),'uso: node publicar.mjs <lab> <copiloto> <reais> <api-body> <commit> [--ensaio]');
const R=path.resolve(rep);
const {criarGuarda}=await import(pathToFileURL(path.join(R,'linhagem','guarda-publicacao.mjs')).href);
const H='d7559efb-c79f-4f66-b94d-c2b06d4d9509',ROT='revisao-0612-i',ALVO='tata-delivery-os',DB='delivery-os-itaim-access',FIM_SONDA=Date.parse('2026-12-07T02:20:00Z');
const cfgH='wrangler.revisao-0612-h.json',cfg='wrangler.revisao-0612-i.json',dirG='revisao-0612-g-assets',dir='revisao-0612-i-assets',out='revisao-0612-i-bundle',receipt=ENSAIO?'ENSAIO_REVISAO_0612_I.json':'RECIBO_REVISAO_0612_I.json';
const ESPERADOS=['operacao-real.css','surfaces/bancada-itaim.css','surfaces/management-hub-r19.js','surfaces/sacolas-resumo.js','surfaces/salao-insight-r93.js','surfaces/salao-mapa-v117.js','surfaces/salao-organizado-r1.js'];
const ADAPT='adaptadores-reais-v124.mjs',V124_SHA='35a547ba0d8a9c6b181951c6ccf318bb6d2db09c11ab288fcfd6fe59709d0061',V125='adaptadores-reais-v125-nomes.candidate.mjs',V125_SHA='38f47b7a41408989f0c8b7232e604d633c1134f7a4af92fddf53256b7ccc79ed';
const NOMES='nomes-teknisa-28nov.mjs',NOMES_SHA='d6d5422dbc2dc9b362951fee0b6fe9b8b40373f915a97e5398ebf1a1f5cdc1cf',BACKUP=ADAPT+'.v124-antes-0612-i';
const R6_SHA='d67203884e705a17e5eeed5d3f67231a92a0081468f7c149bb0dcb3628beb55d';
const host='https://tata-delivery-os.tata-selecao.workers.dev',cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const h=b=>createHash('sha256').update(b).digest('hex');
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true}).sort()){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=h(fs.readFileSync(f))}return o};
const digest=t=>h(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'));
process.chdir(lab);
function run(args,t=120000,c=cfg){const r=spawnSync(process.execPath,[cli,...args,'--config',c],{windowsHide:true,encoding:'utf8',timeout:t,maxBuffer:64000000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('wrangler '+args.slice(0,2).join(' ')+': '+(r.stderr||r.stdout||'').slice(-500));return r.stdout}
const sql=async c=>JSON.parse(run(['d1','execute',DB,'--remote','--json','--command',c],120000,cfgH))[0]?.results??[];
function current(){const d=JSON.parse(run(['deployments','list','--json'],120000,cfgH)).sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];assert.equal(d.versions.length,1,'deploy dividido no ar');assert.equal(d.versions[0].percentage,100);return d.versions[0].version_id}
const bindings=id=>JSON.parse(run(['versions','view',id,'--json'],120000,cfgH)).resources.bindings;
const smoke=()=>Promise.all(['/','/operacao-real','/api/operacao-real?unit_id=ITAIM','/api/reader-detail/ingest','/api/operacao-real?unit_id=OUTRA'].map(async u=>{const r=await fetch(host+u,{redirect:'manual',headers:u==='/operacao-real'?{Accept:'text/html'}:{},signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status}));
const estacao=async(sector,token,extra={})=>{const headers={Accept:'application/json',...extra};if(token)headers.Authorization='Bearer '+token;const r=await fetch(host+'/api/estacao-tata/operacional?sector='+sector,{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});const b=await r.json().catch(()=>null);return {status:r.status,erro:b?.error??null,metricas:b?.metrics?Object.keys(b.metrics):null}};
const dpapi=t=>{const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command','$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}'],{input:t,windowsHide:true,encoding:'utf8',timeout:20000});if(r.status!==0||!r.stdout.trim())throw Error('DPAPI indisponível');return r.stdout.trim()};
const teste=(f,args)=>{const r=spawnSync(process.execPath,['--no-warnings',path.join(R,'qa',f),...args],{encoding:'utf8',windowsHide:true,timeout:400000});const ult=(r.stdout||'').trim().split('\n').pop();if(r.status!==0)throw Error('teste '+f+': '+ult);return ult};
const hora=t=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t).replace(':',''));
// --agora: ordem do César em 06/12 19h ("pode instalar tudo agora"; a sonda era homologação passiva, dispensada).
assert(ENSAIO||AGORA||Date.now()>=FIM_SONDA,'antes do fim da sonda do turno (07/12 02h20Z): a h segue no ar');
assert(!fs.existsSync(receipt),'recibo já existe: '+receipt);
const rf=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_F.json','utf8')),rg=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_G.json','utf8')),rh=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_H.json','utf8'));
assert.equal(rh.state,'PUBLISHED');assert.equal(rh.version,H);
const v125=fs.readFileSync(path.join(R,'servidor',V125)),nomes=fs.readFileSync(path.join(R,'servidor',NOMES));
assert.equal(h(v125),V125_SHA,'candidato v125 do repositório mudou');assert.equal(h(nomes),NOMES_SHA,'nomes-teknisa do repositório mudou');
const dono='foxxy:'+ROT+':'+process.pid,g=criarGuarda({sql,alvo:ALVO,dono});
const result={state:'CHECKING',rotulo:ROT,consolida:['i (assets)','j (nomes no servidor)'],ensaio:ENSAIO,commit,base:H,inicio:new Date().toISOString(),checks:[],adaptador:{arquivo:ADAPT,v124:V124_SHA,v125:V125_SHA,nomes:NOMES_SHA,backup:BACKUP}};
const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));const ok=n=>result.checks.push(n);
let deployed=false,travada=false,trocado=false,nomesNovo=false;
const devolver=()=>{if(trocado){fs.copyFileSync(BACKUP,ADAPT);result.adaptador.lab_restaurado=h(fs.readFileSync(ADAPT))===V124_SHA}if(nomesNovo)fs.rmSync(NOMES,{force:true})};
try{
 // 1. Linhagem e trava (o ensaio não trava: só lê).
 assert.equal((await g.cabeca())?.version_id,H,'cabeça da linhagem não é a h');
 if(!ENSAIO){await g.adquirir(H);travada=true;ok('trava da linhagem adquirida no D1')}
 assert.equal(current(),H,'versão no ar diferente da cabeça da linhagem: publicação por fora');ok('versão no ar = cabeça da linhagem (h)');
 // 2. Servidor: o da h, byte a byte; só o adaptador muda, e do v124 conhecido.
 for(const [f,x] of Object.entries(rf.servidor))assert.equal(h(fs.readFileSync(f)),x,'servidor difere da f/g/h: '+f);
 assert.equal(h(fs.readFileSync('station-operational-r6-20261205.mjs')),R6_SHA,'estação R6 difere');
 assert.equal(h(fs.readFileSync(rh.contrato.arquivo)),rh.contrato.v2,'contrato do lab não é o da h');
 const ch=JSON.parse(fs.readFileSync(cfgH,'utf8'));assert.equal(ch.main,'worker-revisao-0612-f.mjs');assert.equal(ch.assets.directory,dirG);ok('servidor = recibo da f + contrato da h; R6 idêntica');
 const atual=h(fs.readFileSync(ADAPT));assert.equal(atual,V124_SHA,'adaptador do lab desconhecido: '+atual);
 if(fs.existsSync(NOMES))assert.equal(h(fs.readFileSync(NOMES)),NOMES_SHA,'nomes-teknisa do lab desconhecido');else nomesNovo=true;
 // 3. Assets: g + exatamente os 7 da i.
 assert.equal(digest(tree(dirG)),rh.assets_digest,'assets da h mudaram no lab');const tn=tree(path.join(R,'assets')),tg=tree(dirG);
 result.alterados=[...new Set([...Object.keys(tn),...Object.keys(tg)])].filter(k=>tn[k]!==tg[k]).sort();assert.deepEqual(result.alterados,ESPERADOS,'assets alterados inesperados');
 fs.rmSync(dir,{recursive:true,force:true});fs.cpSync(path.join(R,'assets'),dir,{recursive:true});result.assets_digest=digest(tree(dir));assert.equal(result.assets_digest,digest(tn));ok('assets = h + 7 arquivos da i');
 // 4. Adaptador v125 (j) no lab, com backup do v124 conferido.
 fs.copyFileSync(ADAPT,BACKUP);assert.equal(h(fs.readFileSync(BACKUP)),V124_SHA);
 if(nomesNovo){fs.writeFileSync(NOMES+'.tmp',nomes);fs.renameSync(NOMES+'.tmp',NOMES)}
 fs.writeFileSync(ADAPT+'.tmp',v125);fs.renameSync(ADAPT+'.tmp',ADAPT);trocado=true;assert.equal(h(fs.readFileSync(ADAPT)),V125_SHA);ok('adaptador v125 e nomes no lab (backup do v124 conferido)');
 // 5. Configuração: a da h, só o diretório de assets troca.
 const conf={...ch,assets:{...ch.assets,directory:dir}};fs.writeFileSync(cfg,JSON.stringify(conf,null,2));
 const vault=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'TATA','EstacaoTataR6','station-tokens.dpapi.json'),'utf8'));
 const tok={salao:dpapi(vault.salao),delivery:dpapi(vault.delivery)};assert.equal(h(tok.salao),ch.vars.STATION_SALAO_SHA256);assert.equal(h(tok.delivery),ch.vars.STATION_DELIVERY_SHA256);ok('tokens do cofre batem com os hashes da configuração');
 // 6. Pacote e testes obrigatórios (os da h, os dos assets da g e os nomes da j).
 fs.rmSync(out,{recursive:true,force:true});run(['deploy','--dry-run','--outdir',out],180000);const pac=path.join(lab,out,'worker-revisao-0612-f.js'),src=fs.readFileSync(pac,'utf8');result.pacote_sha256=h(src);
 assert(src.includes('releituraProvada'),'pacote sem o contrato v2 da h');assert(src.includes('nomeTeknisa'),'pacote sem os nomes da j');assert.notEqual(result.pacote_sha256,rh.pacote_sha256);
 result.testes={releitura:teste('releitura-contrato.test.mjs',[lab,reais]),unificado:teste('unificado.test.mjs',[lab,pac,reais]),cadeia:teste('cadeia-integracao.mjs',[lab,reais]),vigente:teste('vigente-integracao.mjs',[lab,reais]),
  continuidade:teste('continuidade.test.mjs',[dir]),prazos:teste('prazos-vigencia.test.mjs',[dir]),guarda:teste('guarda.test.mjs',[path.join(R,'linhagem')]),
  sacolas:teste('sacolas.test.mjs',[dir,corpo]),tata_revisao:teste('tata-revisao.test.mjs',[dir]),expedicao:teste('expedicao.test.mjs',[dir,corpo]),nomes:teste('nomes-teknisa.test.mjs',[corpo])};ok('testes obrigatórios verdes no pacote e nos assets copiados');
 result.manifesto_sha256=h(JSON.stringify({servidor:rf.servidor,contrato:rh.contrato.v2,adaptador:V125_SHA,nomes:NOMES_SHA,assets:result.assets_digest,pacote:result.pacote_sha256,config:h(fs.readFileSync(cfg))}));
 result.antes=await smoke();assert.deepEqual(result.antes,[200,303,401,405,403]);
 result.state='VERIFIED';save();
 if(ENSAIO){devolver();result.state='ENSAIO_VERIFICADO';save();console.log(JSON.stringify({state:result.state,pacote:result.pacote_sha256,testes:result.testes}))}else{
 // 7. Upload rotulado, bindings iguais, deploy.
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),H);
 result.version=run(['versions','upload','--tag',ROT,'--message',ROT+' (i+j) '+commit+' '+result.manifesto_sha256.slice(0,16)],180000).match(/(?:Worker |Current )?Version ID:\s*([a-f0-9-]{36})/i)?.[1];assert(result.version,'upload sem id');save();
 const nm=x=>x.filter(b=>b.name!=='ASSETS').map(b=>b.name+':'+b.type).sort(),bh=bindings(H),bn=bindings(result.version);
 assert.deepEqual(nm(bn),nm(bh),'bindings diferentes dos da h');for(const b of bh){if(b.name==='ASSETS')continue;assert.deepEqual(bn.find(x=>x.name===b.name),b,'binding mudou: '+b.name)}ok('bindings idênticos aos da h');
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),H,'publicação concorrente antes da promoção');
 run(['versions','deploy',result.version+'@100%','--yes'],180000);deployed=true;assert.equal(current(),result.version);result.state='DEPLOYED';save();
 await new Promise(r=>setTimeout(r,5000));
 result.depois=await smoke();assert.deepEqual(result.depois,result.antes,'smoke mudou');ok('cinco rotas originais preservadas');
 // 8. Assets novos servidos: byte a byte quando a rota é pública; protegida fica registrada como tal.
 result.servidos={};for(const k of ESPERADOS){const r=await fetch(host+'/'+k,{redirect:'manual',signal:AbortSignal.timeout(15000)});if(r.status===200){const b=Buffer.from(await r.arrayBuffer());result.servidos[k]=h(b)===tn[k]?'IGUAL':'DIFERENTE'}else{await r.body?.cancel();result.servidos[k]='HTTP '+r.status}}
 assert(!Object.values(result.servidos).includes('DIFERENTE'),'asset servido difere do testado');ok('assets servidos: '+JSON.stringify(result.servidos));
 // 9. Estação R6 continua íntegra.
 const e1=await estacao('salao',null),e2=await estacao('delivery',tok.salao),e3=await estacao('salao',tok.delivery),e4=await estacao('salao',tok.salao,{Origin:'https://e.invalid'});
 assert.deepEqual([e1.status,e2.status,e3.status,e4.status],[401,403,403,403],'segurança da estação');ok('estação: anônimo 401, setor cruzado 403 (2x), Origin 403');
 const s=await estacao('salao',tok.salao),d=await estacao('delivery',tok.delivery),hh=hora(Date.now()),aberto=hh>=1030&&hh<2305;
 for(const x of [s,d])assert(x.status===200||(x.status===503&&x.erro==='SOURCE_UNAVAILABLE'),'estação com token válido: '+x.status);
 result.estacao={salao:s,delivery:d,hora_sp:hh,leitor_no_horario:aberto};ok('estação com token válido autentica');
 await g.registrar({version:result.version,base:H,commit,manifesto:result.manifesto_sha256,rotulo:ROT});assert.equal((await g.cabeca()).version_id,result.version);ok('linhagem: nova cabeça registrada');
 result.state='PUBLISHED';result.rollback=H;result.fim=new Date().toISOString();save();
 console.log(JSON.stringify({state:result.state,version:result.version,rollback:H}));
 }
}catch(e){
 result.erro=String(e.message).slice(0,800);
 if(deployed){try{const now=current();if(now===result.version){run(['versions','deploy',H+'@100%','--yes'],120000,cfgH);result.state=current()===H?'ROLLED_BACK':'ROLLBACK_FAILED';}else{result.state='ROLLBACK_SKIPPED_FOREIGN';result.no_ar=now}}catch(r){result.state='ROLLBACK_FAILED';result.rollback_erro=String(r.message).slice(0,300)}}
 else result.state=ENSAIO?'ENSAIO_REPROVADO':'NOT_PUBLISHED';
 // O lab volta a descrever o que está no ar: adaptador v124 sempre que a h continua (ou volta a ser) a versão no ar.
 if(result.state!=='ROLLBACK_SKIPPED_FOREIGN'&&result.state!=='ROLLBACK_FAILED'){try{devolver()}catch{result.adaptador.lab_restaurado=false}}
 save();console.error(JSON.stringify({state:result.state,erro:result.erro}));process.exitCode=1;
}finally{if(travada)try{await g.liberar()}catch{}}
