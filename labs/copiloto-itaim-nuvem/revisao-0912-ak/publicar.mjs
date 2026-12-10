// Publica a revisão 09/12-ak sobre a aj (versão lida de RECIBO_REVISAO_0912_AK.json), na linhagem única do Worker
// tata-delivery-os. César, 09/12 ~23h40, no chat: "Quero que tenha opção sem e-mail, apenas um usuário e senha que eu crio,
// e-mail só para a parte de gestão que domina tudo ... que os usuários só funcionem local, fora do restaurante só por e-mail".
// Decisões dele (mesma conversa): aparelho vinculado; só a gestão cria; só ele administra; senha provisória trocada no 1º acesso.
//   · Servidor: + local-ak.mjs (camada dos usuários do restaurante) e a entrada worker-revisao-0912-ak.mjs (af + camada).
//   · D1: só objetos novos local_* (CREATE ... IF NOT EXISTS), aplicados se ausentes; o resto do banco conferido idêntico.
//     O interruptor nasce DESLIGADO: o comportamento de todo mundo fica igual até o César ligar em /central/restaurante.
//   · Segredo novo LOCAL_SENHA_PEPPER (chave das senhas): gerado uma vez no cofre DPAPI do Foxxy e nunca trocado.
//   · Assets: só os 4 do relógio (César, 09/12: "pelo celular tava funcionando e pelo touch não ... Precisa funcionar em tudo").
//     A tela julgava a validade da leitura pelo relógio do aparelho: touch atrasado ≥ 30 s = "sem leitura" com a leitura em dia.
//     Agora mede a diferença pelo cabeçalho Date do servidor; aparelho com relógio certo (≤ 2 s) fica exatamente como antes.
//   · Regras, gatilhos antigos e demais segredos: iguais aos da aj.
// Rollback manual: wrangler versions deploy <versão da aj>@100% --config wrangler.revisao-0912-ak.json (as tabelas local_*
// ficam no D1 sem uso; a aj não as lê).
// Uso: node publicar.mjs <lab> <copiloto> <reais> <api-body-real.json> <commit> [--ensaio] [--autorizado-agora]
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash,randomBytes} from 'node:crypto';import {pathToFileURL} from 'node:url';import {generateKeyPairSync,sign as assinarEd} from 'node:crypto';
const [lab,rep,reais,corpo,commit]=process.argv.slice(2),ENSAIO=process.argv.includes('--ensaio');
assert(lab&&rep&&reais&&corpo&&/^[a-f0-9]{7,40}$/.test(commit??''),'uso: node publicar.mjs <lab> <copiloto> <reais> <api-body> <commit> [--ensaio]');
const R=path.resolve(rep);
const {criarGuarda}=await import(pathToFileURL(path.join(R,'linhagem','guarda-publicacao.mjs')).href);
const I=JSON.parse(fs.readFileSync(path.join(path.resolve(lab),'RECIBO_REVISAO_0912_AJ.json'),'utf8')).version,ROT='revisao-0912-ak',ALVO='tata-delivery-os',DB='delivery-os-itaim-access';
assert(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(I??''),'recibo da aj sem versão');
const cfgI='wrangler.revisao-0912-aj.json',cfg='wrangler.revisao-0912-ak.json',dirI='revisao-0912-aj-assets',dir='revisao-0912-ak-assets',out='revisao-0912-ak-bundle',receipt=ENSAIO?'ENSAIO_REVISAO_0912_AK.json':'RECIBO_REVISAO_0912_AK.json',segredos='segredos-0912-ak.tmp.json',ARQ_CASA='casa-ak.tmp.sql',ARQ_ESCALA='escala-ak.tmp.sql',ARQ_LOCAL='local-ak.tmp.sql';
const ESPERADOS=['central.js','operacao-real.js','surfaces/relogio-leitura.js','surfaces/tata-conversa-ui.js']; // ak: a validade da leitura pela hora do servidor (touch com relógio atrasado)
const OBJETOS_W=['acesso_eventos','acesso_eventos_aplica','acesso_eventos_guarda','acesso_eventos_sem_alterar','acesso_eventos_sem_apagar','acesso_modulos'];
const V125_SHA='38f47b7a41408989f0c8b7232e604d633c1134f7a4af92fddf53256b7ccc79ed',ADAPT='adaptadores-reais-v124.mjs';
const NOVOS=['local-ak.mjs','worker-revisao-0912-ak.mjs'],MAIN='worker-revisao-0912-ak.mjs',MAIN_I='worker-revisao-0912-af.mjs',TROCADOS=[],ANTES={};
const SQL_LOCAL=fs.readFileSync(path.join(R,'revisao-0912-ak','local-ak.sql'),'utf8'),cofreLocal=path.join(process.env.LOCALAPPDATA,'TATA','EstacaoTataR6','local-senhas.dpapi.json');
// Os objetos local_* que a migração cria, medidos aplicando o mesmo arquivo num SQLite em memória (accounts mínima).
const OBJETOS_LOCAL=await (async()=>{const {DatabaseSync}=await import('node:sqlite');const m=new DatabaseSync(':memory:');m.exec('CREATE TABLE accounts(username TEXT PRIMARY KEY,sector TEXT,kind TEXT,status TEXT,email TEXT)');m.exec(SQL_LOCAL);return m.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'local_%' ORDER BY name").all().map(r=>r.name)})();
const argv=k=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:null},ESC_REL=argv('--escala-relatorio'),ESC_APROV=argv('--escala-aprovada-por');
assert(!!ESC_REL===!!ESC_APROV,'escala: --escala-relatorio e --escala-aprovada-por vão juntos');assert(!ESC_APROV||ESC_APROV.length>=10,'escala: aprovação sem referência');
const HOUSE_SITE='https://tata-house.github.io',HOUSE_REF='ijnjhxwzazqebogzsxjb';
// A chave de leitura que o site público do TATÁ House entrega a qualquer visitante (anon do Supabase dele). Nunca impressa.
async function chaveHouse(){const idx=await (await fetch(HOUSE_SITE+'/',{signal:AbortSignal.timeout(15000)})).text();for(const c of [...new Set(idx.match(/\/_next\/static\/chunks\/[^"]+\.js/g)??[])]){const js=await (await fetch(HOUSE_SITE+c,{signal:AbortSignal.timeout(15000)})).text();if(js.includes(HOUSE_REF)){const k=js.match(/eyJhbGciOi[A-Za-z0-9._-]+/)?.[0];if(k)return k}}return null}
const ORIGEM=f=>path.join(R,'servidor',f);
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
const teste=(f,args,env={})=>{const r=spawnSync(process.execPath,['--no-warnings',path.join(R,'qa',f),...args],{encoding:'utf8',windowsHide:true,timeout:400000,env:{...process.env,...env}});const ult=(r.stdout||'').trim().split('\n').pop();if(r.status!==0)throw Error('teste '+f+': '+ult);return ult};
const hora=t=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t).replace(':',''));
assert(!fs.existsSync(receipt),'recibo já existe: '+receipt);
const rf=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0612_F.json','utf8')),ri=JSON.parse(fs.readFileSync('RECIBO_REVISAO_0912_AJ.json','utf8'));
assert.equal(ri.state,'PUBLISHED');assert.equal(ri.version,I);
const AUTORIZADO_AGORA=process.argv.includes('--autorizado-agora'); // César, 09/12 ~23h40, no chat: "Quero que tenha opção sem e-mail, apenas um usuário e senha que eu crio" (missão final: "teste; valide; registre; publique; preserve rollback")
if(!ENSAIO&&!AUTORIZADO_AGORA){const hh=hora(Date.now());assert(hh>=2320||hh<600,'fora da janela: publicação da ak só depois das 23h20 (sem mudança de produção durante o serviço), salvo autorização expressa do César')}
const dono='foxxy:'+ROT+':'+process.pid,g=criarGuarda({sql,alvo:ALVO,dono});
const result={state:'CHECKING',rotulo:ROT,ensaio:ENSAIO,commit,base:I,autorizacao:AUTORIZADO_AGORA?'César, 09/12 ~23h40, no chat: "Quero que tenha opção sem e-mail, apenas um usuário e senha que eu crio" (missão final: "teste; valide; registre; publique; preserve rollback") (publicador com volta automática)':null,inicio:new Date().toISOString(),checks:[]};
const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));const ok=n=>result.checks.push(n);
let deployed=false,travada=false;const criados=[],trocados=[];
const devolver=()=>{for(const f of criados)fs.rmSync(f,{force:true});for(const [f,b] of trocados)fs.writeFileSync(f,b);result.lab_restaurado=true};
try{
 // 1. Linhagem e trava.
 assert.equal((await g.cabeca())?.version_id,I,'cabeça da linhagem não é a af');
 if(!ENSAIO){await g.adquirir(I);travada=true;ok('trava da linhagem adquirida no D1')}
 assert.equal(current(),I,'versão no ar diferente da cabeça da linhagem: publicação por fora');ok('versão no ar = cabeça da linhagem (af)');
 // 1b. A migração dos acessos já está no D1 (migrar.mjs): as duas tabelas e os quatro gatilhos, exatamente.
 result.d1_objetos=(await sql("SELECT name FROM sqlite_master WHERE name LIKE 'acesso_%' ORDER BY name")).map(r=>r.name);
 assert.deepEqual(result.d1_objetos,OBJETOS_W,'migração dos acessos ausente ou diferente no D1');ok('D1: acesso_modulos, acesso_eventos e os quatro gatilhos presentes');
 result.d1_local_antes=(await sql("SELECT name FROM sqlite_master WHERE name LIKE 'local_%' ORDER BY name")).map(r=>r.name);
 assert(result.d1_local_antes.length===0||result.d1_local_antes.join()===OBJETOS_LOCAL.join(),'D1 com objetos local_* parciais ou diferentes: '+result.d1_local_antes.join());ok('D1: objetos local_* ausentes ou completos ('+OBJETOS_LOCAL.length+' previstos)');
 // 2. Servidor do lab = o da v.
 for(const [f,x] of Object.entries(rf.servidor))if(!(f in ri.servidor))assert.equal(h(fs.readFileSync(f)),x,'servidor difere da f: '+f);
 for(const [f,x] of Object.entries(ri.servidor))assert.equal(h(fs.readFileSync(f)),x,'servidor difere da af: '+f);
 assert.equal(h(fs.readFileSync(ADAPT)),V125_SHA,'adaptador do lab não é o v125');
 const ci=JSON.parse(fs.readFileSync(cfgI,'utf8'));assert.equal(ci.main,MAIN_I);assert.equal(ci.assets.directory,dirI);
 for(const f of NOVOS)if(fs.existsSync(f))assert.equal(h(fs.readFileSync(f)),h(fs.readFileSync(ORIGEM(f))),'arquivo novo já existe no lab e difere: '+f);for(const f of TROCADOS)assert.equal(h(fs.readFileSync(f)),ANTES[f],'contrato do lab não é o de antes: '+f);ok('servidor do lab = ad');
 // 3. Assets: v + exatamente os 2.
 assert.equal(digest(tree(dirI)),ri.assets_digest,'assets da af mudaram no lab');const tn=tree(path.join(R,'assets')),ti=tree(dirI);
 result.alterados=[...new Set([...Object.keys(tn),...Object.keys(ti)])].filter(k=>tn[k]!==ti[k]).sort();assert.deepEqual(result.alterados,ESPERADOS,'assets alterados inesperados');
 const fecho=spawnSync(process.execPath,[path.join(R,'revisao-0712-k','fecho-tv.mjs'),'--conferir'],{encoding:'utf8',windowsHide:true});assert.equal(fecho.status,0,'fecho da TV desatualizado');result.fecho_tv=fecho.stdout.trim();
 fs.rmSync(dir,{recursive:true,force:true});fs.cpSync(path.join(R,'assets'),dir,{recursive:true});result.assets_digest=digest(tree(dir));assert.equal(result.assets_digest,digest(tn));ok('assets = af + célula Equipe de hoje; fecho da TV conferido');
 // 4. Servidor w no lab: os 2 novos (removidos ao devolver); nenhum trocado; o resto da v fica intacto.
 for(const f of NOVOS)if(!fs.existsSync(f)){fs.copyFileSync(ORIGEM(f),f);criados.push(f)}
 for(const f of TROCADOS){const antes=fs.readFileSync(f),novo=fs.readFileSync(ORIGEM(f));assert.equal(h(antes),ANTES[f]);assert.notEqual(h(novo),h(antes),'contrato não mudou: '+f);trocados.push([f,antes]);fs.writeFileSync(f,novo)}
 result.servidor={...ri.servidor,...Object.fromEntries([...NOVOS,...TROCADOS].map(f=>[f,h(fs.readFileSync(f))]))};assert.equal(h(fs.readFileSync('historico-desempenho.js')),tn['surfaces/historico-desempenho.js'],'módulo do histórico do servidor difere do da tela');ok('servidor ak no lab = aj + local-ak.mjs e a entrada worker-revisao-0912-ak.mjs (usuários do restaurante)');
 // 5. Códigos das TVs: cofre DPAPI (gera uma vez; depois reaproveita). Só o hash vai à configuração.
 fs.mkdirSync(cofre,{recursive:true});let cod;
 assert(fs.existsSync(cofreTV),'cofre das TVs ausente');{const v=JSON.parse(fs.readFileSync(cofreTV,'utf8'));cod=Object.fromEntries(TELAS.map(k=>[k,dpapi(v[k])]))}
 assert(TELAS.every(k=>/^[A-Z2-7]{16}$/.test(cod[k]))&&new Set(Object.values(cod)).size===TELAS.length,'códigos das TVs inválidos');
 const mapa=Object.fromEntries(TELAS.map(k=>[k,h(cod[k])]));assert.equal(JSON.stringify(mapa),ci.vars.TV_TOKENS_SHA256,'cofre das TVs não bate com a af');ok('códigos das TVs do cofre = os publicados na ac ('+TELAS.length+')');
 {const {HOUSE_REST,semanaDe}=await import(pathToFileURL(path.join(lab,'casa-af.mjs')).href);const k=await chaveHouse();assert(k&&k.length>100,'chave pública do House não encontrada no site do House');
  const s0=semanaDe(Date.now()).semana,r=await fetch(HOUSE_REST+'?select=chave,etapa:valor->>etapa,atualizado_em&espaco=eq.tata-house&chave=eq.semana.'+s0,{headers:{apikey:k,Authorization:'Bearer '+k,Accept:'application/json'},signal:AbortSignal.timeout(15000)});
  const j=r.status===200?await r.json():null;result.house={status:r.status,semana:s0,linhas:Array.isArray(j)?j.length:null};assert.equal(r.status,200,'House recusou a leitura');
  let pim;if(fs.existsSync(cofreLocal)){pim=dpapi(JSON.parse(fs.readFileSync(cofreLocal,'utf8')).pepper)}else{const nova=randomBytes(32).toString('base64url'),prot=protege(nova);assert.equal(dpapi(prot),nova,'DPAPI não devolve a chave nova');fs.writeFileSync(cofreLocal,JSON.stringify({pepper:prot,criado_em:new Date().toISOString(),uso:'LOCAL_SENHA_PEPPER da revisão ak (senhas dos usuários do restaurante); nunca trocar'}),{flag:'wx'});pim=nova;result.pepper_criada=true}
  assert(typeof pim==='string'&&pim.length>=32,'chave das senhas inválida');result.pepper_sha256=h(pim);
  fs.writeFileSync(segredos,JSON.stringify({HOUSE_LEITURA:k,LOCAL_SENHA_PEPPER:pim}),{mode:0o600});result.house_chave_sha256=h(k);ok('TATÁ House: leitura pública confere ('+result.house.linhas+' semana atual); chave só no arquivo temporário de segredos')}
 const conf={...ci,main:MAIN,assets:{...ci.assets,directory:dir}};fs.writeFileSync(cfg,JSON.stringify(conf,null,2));
 const vault=JSON.parse(fs.readFileSync(path.join(cofre,'station-tokens.dpapi.json'),'utf8'));
 const tok={salao:dpapi(vault.salao),delivery:dpapi(vault.delivery)};assert.equal(h(tok.salao),ci.vars.STATION_SALAO_SHA256);assert.equal(h(tok.delivery),ci.vars.STATION_DELIVERY_SHA256);ok('tokens da estação batem com a configuração');
 // 6. Pacote e testes obrigatórios.
 fs.rmSync(out,{recursive:true,force:true});run(['deploy','--dry-run','--outdir',out],180000);const pac=path.join(lab,out,MAIN.replace(/\.mjs$/,'.js')),src=fs.readFileSync(pac,'utf8');assert(src.includes('https://operacional.getin.app/')&&!src.includes('tatasushireservas')&&src.includes('tata.reservas.signed.v1')&&src.includes('reservas_dia_r1')&&src.includes('VISIBLE_RESERVATIONS_NOT_ATTENDANCE'),'pacote sem as reservas');result.pacote_sha256=h(src);assert(src.includes("; font-src 'self' data:")&&src.includes('return_basis'),'pacote sem a u');assert(src.includes('/central?inicio=1')&&src.includes('Central indispon')&&src.includes('Exclusivo do computador do caixa')&&src.includes('robo-pronto-tela'),'pacote sem a v');assert(src.includes('/central/usuarios')&&src.includes('acesso_eventos')&&src.includes('data-modulos')&&src.includes('ACCESS_CHECK_UNAVAILABLE'),'pacote sem a w');
 {const sg=JSON.parse(fs.readFileSync(segredos,'utf8'));assert(!src.includes('lideres.tatasushi')&&!src.includes(sg.HOUSE_LEITURA)&&!src.includes(sg.LOCAL_SENHA_PEPPER),'pacote com TATÁ Plus, com a chave do House ou com a chave das senhas')}
 for(const x of ['/central/restaurante','/local/entrar','/local/vincular','local_sessoes','__Host-tata_operador','__Host-tata_aparelho','LOCAL_SENHA_PEPPER','OPERADOR_LOCAL'])assert(src.includes(x),'pacote sem a ak: '+x);
 for(const x of ['escala_ag','escala_importacao_ag','Escala PLANEJADA','avisos_af','cardapio_house_af','HOUSE_LEITURA','/api/central/casa','/api/central/avisos','tata-selecao.workers.dev','tata-tv-quadro@1','MONTAGEM_','releituraProvada','nomeTeknisa','TV_TOKENS_SHA256','TV_CODIGOS_GERENCIA','/api/gerencia/tvs','/api/acoes/hoje','/api/historico/desempenho','desempenho_dia','/api/reader-detail/ingest','waitUntil','ACCESS_CHECK_UNAVAILABLE','htmlDoPerfil',"a.username<>'cesar'",'perfilComAviso','TIPOS_EQUIPE','/api/caixa-saude/ingest','/api/gerencia/saude-caixa','caixa_saude_q','deliveryos-itaim-caixa-saude@1','aguardando,antigas,comandas,lido_em,mais_antiga_min,nao_lidas,parcial','http://127.0.0.1:5195/console/','http://127.0.0.1:5195/central/'])assert(src.includes(x),'pacote sem '+x);
 result.testes={releitura:teste('releitura-contrato.test.mjs',[lab,reais]),unificado:teste('unificado.test.mjs',[lab,pac,reais]),cadeia:teste('cadeia-integracao.mjs',[lab,reais]),vigente:teste('vigente-integracao.mjs',[lab,reais]),
  continuidade:teste('continuidade.test.mjs',[dir]),prazos:teste('prazos-vigencia.test.mjs',[dir]),guarda:teste('guarda.test.mjs',[path.join(R,'linhagem')]),sacolas:teste('sacolas.test.mjs',[dir,corpo]),
  tata_revisao:teste('tata-revisao.test.mjs',[dir]),expedicao:teste('expedicao.test.mjs',[dir,corpo]),nomes:teste('nomes-teknisa.test.mjs',[corpo]),acoes_r84:teste('acoes-r84.test.mjs',[dir]),tv:teste('tv-quadro.test.mjs',[dir,corpo]),agora_impressao_medias:teste('agora-impressao-medias.test.mjs',[dir,corpo]),gesto_historico:teste('gesto-historico.test.mjs',[dir,corpo]),casa_tata:teste('casa-tata.test.mjs',[dir]),receptor_etiquetas:teste('receptor-etiquetas-n.test.mjs',[dir,reais]),acesso_setores:teste('acesso-setores-o.test.mjs',[lab]),sessoes_equipe:teste('sessoes-equipe-o.test.mjs',[lab]),sac_vinculo:teste('sac-vinculo-gestor.test.mjs',[dir]),sac_chat:teste('sac-chat-r115.test.mjs',[dir]),q049:teste('q049-sequencia-complemento.test.mjs',[dir]),reservas_gestao:teste('reservas-gestao-ad.test.mjs',[dir]),janela_delivery:teste('janela-delivery-ae.test.mjs',[dir]),supervisor_delivery:teste('supervisor-delivery-ae.test.mjs',[]),acoes_setores_p:teste('acoes-setores-p.test.mjs',[lab,dir]),saude_caixa_q:teste('saude-caixa-q.test.mjs',[lab,dir],{SAUDE_SEM_MUTANTES:'1'}),estacoes_telas:teste('estacoes-telas.test.mjs',[dir]),assistente_ciclo:teste('assistente-ciclo.test.mjs',[dir]),tata_conversa:teste('tata-conversa.test.mjs',[dir,corpo]),reservas:teste('reservas-dia-r1.test.mjs',[dir]),mutantes_reservas:teste('mutantes-reservas-dia-r1.cjs',[]),mutantes_tata_conversa:teste('mutantes-tata-conversa.cjs',[dir,corpo]),tata_kai:teste('tata-kai.test.mjs',[dir]),central_fontes_u:teste('central-fontes-u.test.mjs',[dir]),casa_af:teste('casa-af.test.mjs',[]),mutantes_casa_af:teste('mutantes-casa-af.cjs',[]),central_v:teste('central-v.test.mjs',[dir,corpo],{CENTRAL_V_SERVIDOR:lab}),acessos_w:teste('acessos-w.test.mjs',[dir,corpo],{ACESSOS_W_SERVIDOR:lab,ACESSOS_W_SQL:path.join(R,'revisao-0812-w','acessos-w.sql')}),mutantes_acessos_w:teste('mutantes-acessos-w.cjs',[corpo]),local_ak:teste('local-ak.test.mjs',[dir],{LOCAL_AK_SERVIDOR:lab,LOCAL_AK_SQL:path.join(R,'revisao-0912-ak','local-ak.sql')}),mutantes_local_ak:teste('mutantes-local-ak.cjs',[]),relogio_aparelho:teste('relogio-aparelho-al.cjs',[dir,corpo]),
  impressao_praca:teste('impressao-praca-aviso.cjs',[dir,corpo]),kai_leitura:teste('kai-leitura-tela.cjs',[dir,corpo]),trilho_touch:teste('trilho-touch-ai.test.mjs',[dir]),tata_conversa_tela:teste('tata-conversa-tela.cjs',[dir]),atendimento_y:teste('atendimento-y.test.mjs',[lab,reais]),atendimento_tela:teste('atendimento-tela-y.cjs',[dir,corpo]),impressao_um_toque:teste('impressao-um-toque.cjs',[dir,corpo]),mutantes_impressao_um_toque:teste('mutantes-impressao-um-toque.cjs',[corpo]),mutantes_central_v:teste('mutantes-central-v.cjs',[corpo])};
 assert(!/PULADO/.test(result.testes.tv)&&!/PULADO/.test(result.testes.agora_impressao_medias)&&!/PULADO/.test(result.testes.gesto_historico)&&!/PULADO/.test(result.testes.receptor_etiquetas)&&!/PULADO/.test(result.testes.tata_conversa)&&!/PULADO/.test(result.testes.central_v)&&!/PULADO/.test(result.testes.impressao_praca)&&!/PULADO/.test(result.testes.atendimento_y)&&!/PULADO/.test(result.testes.impressao_um_toque)&&!/PULADO/.test(result.testes.mutantes_impressao_um_toque),'teste sem a leitura real');assert(Number(result.testes.acessos_w.match(/APROVADO (\d+)\//)?.[1])>=86,'teste dos acessos sem o corpo real');assert(Number(result.testes.local_ak.match(/APROVADO (\d+)\//)?.[1])>=70,'teste dos usuários do restaurante incompleto');assert.equal(result.testes.relogio_aparelho,'APROVADO 10/10','teste do relógio do aparelho');ok('testes obrigatórios verdes no pacote e nos assets copiados');
 result.manifesto_sha256=h(JSON.stringify({servidor:rf.servidor,v:result.servidor,adaptador:V125_SHA,assets:result.assets_digest,pacote:result.pacote_sha256,config:h(fs.readFileSync(cfg))}));
 result.antes=await smoke();assert.deepEqual(result.antes,[200,303,401,405,403]);
 result.state='VERIFIED';save();
 if(ESC_REL){const {gerarSQL}=await import(pathToFileURL(path.join(R,'escalas','gerar-sql-escala.mjs')).href);const {schemaCasa,escalaDoDia}=await import(pathToFileURL(path.join(lab,'casa-af.mjs')).href);
  const {DatabaseSync}=await import('node:sqlite');const g0=gerarSQL(JSON.parse(fs.readFileSync(ESC_REL,'utf8')),ESC_APROV,Date.now());const m=new DatabaseSync(':memory:');m.exec(schemaCasa);m.exec(g0.sql);
  const st=(q,a=[])=>({bind:(...x)=>st(q,x),all:async()=>({results:m.prepare(q).all(...a).map(r=>({...r}))})});const e=await escalaDoDia({prepare:q=>st(q)},Date.now());
  result.escala_conferida={resumo:g0.resumo,hoje:e.estado==='ok'?{dia:e.dia,total:e.total,areas:e.areas.map(a=>[a.area,a.escalados.length,a.folgas,a.extras])}:e.estado,sql_sha256:h(g0.sql)};assert.equal(e.estado,'ok','escala: o relatório não cobre hoje');ok('escala: importação conferida em memória ('+e.total+' na escala de hoje)')}
 if(ENSAIO){devolver();result.state='ENSAIO_VERIFICADO';save();console.log(JSON.stringify({state:result.state,pacote:result.pacote_sha256,testes:result.testes}))}else{
 // 6b. D1: a tabela das reservas da ab (CREATE TABLE IF NOT EXISTS: na ac só confere que existe).
 {const {schemaReservas}=await import(pathToFileURL(ORIGEM('reservas-dia-r1.mjs')).href);await sql(schemaReservas);result.d1_reservas=(await sql("SELECT name FROM sqlite_master WHERE type='table' AND name='reservas_dia_r1'")).length;assert.equal(result.d1_reservas,1,'tabela reservas_dia_r1 ausente');{const {schemaCasa,OBJETOS_CASA}=await import(pathToFileURL(path.join(lab,'casa-af.mjs')).href);
  const NOVOS_D1=['escala_ag','escala_ag_sem_alterar','escala_ag_sem_apagar','escala_importacao_ag','escala_importacao_ag_sem_alterar','escala_importacao_ag_sem_apagar'],DA_AF=[...OBJETOS_CASA].filter(n=>!NOVOS_D1.includes(n)).sort();
  assert.equal(DA_AF.length,6,'OBJETOS_CASA não é o da af + escala');
  const resto=async()=>h(JSON.stringify(await sql("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'escala_%ag%' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type,name")));
  const esc=async()=>(await sql("SELECT name FROM sqlite_master WHERE name LIKE 'escala_%ag%' ORDER BY name")).map(r=>r.name);
  const casaAf=async()=>(await sql("SELECT name FROM sqlite_master WHERE (name LIKE 'avisos_af%' OR name LIKE 'cardapio_house_af%') ORDER BY name")).map(r=>r.name);
  assert.deepEqual(await casaAf(),DA_AF,'D1: objetos da af ausentes ou diferentes');
  const r0=await resto(),e0=await esc();assert(e0.length===0||e0.join()===[...NOVOS_D1].sort().join(),'D1 com objetos da escala parciais: '+e0.join());
  if(!e0.length){fs.writeFileSync(ARQ_CASA,schemaCasa);try{run(['d1','execute',DB,'--remote','--file',ARQ_CASA,'--yes'],180000,cfgI)}finally{fs.rmSync(ARQ_CASA,{force:true})}}
  result.d1_escala=await esc();assert.deepEqual(result.d1_escala,[...NOVOS_D1].sort(),'D1: objetos da escala diferentes');assert.equal(await resto(),r0,'D1: o resto do banco mudou (inclusive avisos e cardápio da af)');
  ok('D1: escala_importacao_ag, escala_ag e os quatro gatilhos; o resto do banco idêntico')}
 // 6d. Importação da escala: só com a aprovação nomeada; o SQL vive num temporário; conferida por contagem no D1.
 if(ESC_REL){const {gerarSQL}=await import(pathToFileURL(path.join(R,'escalas','gerar-sql-escala.mjs')).href);const t0=Date.now(),g1=gerarSQL(JSON.parse(fs.readFileSync(ESC_REL,'utf8')),ESC_APROV,t0);
  const n0=(await sql('SELECT count(*) AS n FROM escala_ag'))[0].n;fs.writeFileSync(ARQ_ESCALA,g1.sql);try{run(['d1','execute',DB,'--remote','--file',ARQ_ESCALA,'--yes'],300000,cfgI)}finally{fs.rmSync(ARQ_ESCALA,{force:true})}
  for(const [area,r] of Object.entries(g1.resumo)){const n=(await sql("SELECT count(*) AS n FROM escala_ag WHERE importacao='"+r.importacao+"'"))[0].n;assert.equal(n,r.linhas,'escala: '+area+' importou '+n+' de '+r.linhas)}
  result.escala={resumo:g1.resumo,aprovado_por:ESC_APROV,importado_em:t0,linhas_antes:n0,sql_sha256:h(g1.sql)};ok('escala: '+Object.keys(g1.resumo).length+' áreas importadas e conferidas por contagem')}
 else{result.escala=null;ok('escala: nenhuma importação nesta publicação (seção diz que não há escala)')}
 ok('D1: reservas_dia_r1 criada (IF NOT EXISTS)')}
 {const loc=async()=>(await sql("SELECT name FROM sqlite_master WHERE name LIKE 'local_%' ORDER BY name")).map(r=>r.name);
  const resto=async()=>h(JSON.stringify(await sql("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'local_%' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type,name")));
  const l0=await loc(),r0=await resto();assert(l0.length===0||l0.join()===OBJETOS_LOCAL.join(),'D1 local_* parcial: '+l0.join());
  if(!l0.length){fs.writeFileSync(ARQ_LOCAL,SQL_LOCAL);try{run(['d1','execute',DB,'--remote','--file',ARQ_LOCAL,'--yes'],180000,cfgI)}finally{fs.rmSync(ARQ_LOCAL,{force:true})}}
  result.d1_local=await loc();assert.deepEqual(result.d1_local,OBJETOS_LOCAL,'D1: objetos local_* diferentes');assert.equal(await resto(),r0,'D1: o resto do banco mudou');
  result.d1_local_exigir=(await sql("SELECT valor FROM local_config WHERE chave='exigir'"))[0]?.valor;assert.equal(result.d1_local_exigir,l0.length?result.d1_local_exigir:0,'interruptor não nasceu desligado');
  ok('D1: '+OBJETOS_LOCAL.length+' objetos local_* '+(l0.length?'já presentes':'criados')+'; o resto do banco idêntico; interruptor = '+result.d1_local_exigir)}
 // 7. Upload sem segredo novo (o da Gerência é herdado da u), bindings = u, deploy.
 assert(await g.aindaMinha(),'trava perdida');assert.equal(current(),I);
 const saida=run(['versions','upload','--secrets-file',segredos,'--tag',ROT,'--message',ROT+' '+commit+' '+result.manifesto_sha256.slice(0,16)],180000);
 result.version=saida.match(/(?:Worker |Current )?Version ID:\s*([a-f0-9-]{36})/i)?.[1];assert(result.version,'upload sem id');save();
 const bi=bindings(I),bn=bindings(result.version);
 for(const b of bi){if(b.name==='ASSETS')continue;assert.deepEqual(bn.find(x=>x.name===b.name),b,'binding mudou: '+b.name)}
 assert.deepEqual(bn.filter(b=>b.name!=='ASSETS'&&!bi.some(x=>x.name===b.name)).map(b=>b.name),bi.some(x=>x.name==='LOCAL_SENHA_PEPPER')?[]:['LOCAL_SENHA_PEPPER'],'binding inesperado');assert.equal(bn.find(b=>b.name==='LOCAL_SENHA_PEPPER')?.type,'secret_text','LOCAL_SENHA_PEPPER não é segredo');assert.equal(bn.find(b=>b.name==='HOUSE_LEITURA')?.type,'secret_text','HOUSE_LEITURA não é segredo');assert(bn.some(b=>b.name==='TV_CODIGOS_GERENCIA'),'segredo da Gerência não herdado');ok('bindings = af (HOUSE_LEITURA segue segredo); segredo da Gerência herdado');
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
 const gq=async hd=>{const r=await fetch(host+'/api/gerencia/tvs',{headers:hd,redirect:'manual',signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status};
 result.gerencia={anonimo:await gq({}),outro_site:await gq({'Sec-Fetch-Site':'cross-site'})};assert.deepEqual([result.gerencia.anonimo,result.gerencia.outro_site],[401,403],'Gerência das TVs exposta');ok('Gerência das TVs: 401 anônimo, 403 outro site');
 const nq=async(u,hd)=>{const r=await fetch(host+u,{headers:hd,redirect:'manual',signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status};
 result.rotas_m={acoes:[await nq('/api/acoes/hoje',{}),await nq('/api/acoes/hoje',{'Sec-Fetch-Site':'cross-site'})],historico:[await nq('/api/historico/desempenho',{}),await nq('/api/historico/desempenho',{'Sec-Fetch-Site':'cross-site'})]};
 assert.deepEqual(result.rotas_m,{acoes:[401,403],historico:[401,403]},'rota nova exposta');ok('ações de hoje e histórico: 401 anônimo, 403 outro site');
 const ing=async(m,b)=>{const r=await fetch(host+'/api/caixa-saude/ingest',{method:m,body:b,headers:b?{'Content-Type':'application/json'}:{},redirect:'manual',signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status};
 result.saude={leitura:[await nq('/api/gerencia/saude-caixa',{}),await nq('/api/gerencia/saude-caixa',{'Sec-Fetch-Site':'cross-site'})],ingestao:[await ing('GET'),await ing('POST','{}'),await ing('POST',JSON.stringify({envelope:{},signature:'0'.repeat(128)}))]};
 assert.deepEqual(result.saude,{leitura:[401,403],ingestao:[405,400,400]},'saúde do caixa exposta ou aberta');ok('saúde do caixa: leitura 401/403, ingestão 405/400 sem assinatura');
 // 8b. Reservas no ar: conteúdo válido assinado por OUTRA chave = 403 (o ramo novo está no ar e confere a chave da ponte);
 //     campo pessoal = 400; leitura anônima 401 como antes. Nada é gravado.
 {const dHoje=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(Date.now()),z0={pessoas:0,pessoas_confirmadas:0,pessoas_pendentes:0,reservas:0,reservas_confirmadas:0,reservas_pendentes:0};
  const can=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x),{privateKey:kx}=generateKeyPairSync('ed25519');
  const env0=x=>({schema:'tata.reservas.signed.v1',issued:Date.now(),reservas:{authority:false,captured:Date.now()-60000,day:dHoje,duplicidades:0,schema:'tata.reservas.dia.v1',scope:'VISIBLE_RESERVATIONS_NOT_ATTENDANCE',source_sha256:'0'.repeat(64),total:z0,turnos:{almoco:z0,jantar:z0,outros:z0},unit:'ITAIM',...x}});
  const ir=async e=>{const r=await fetch(host+'/api/previsao-diaria/ingest',{method:'POST',body:can({envelope:e,signature:assinarEd(null,Buffer.from(can(e)),kx).toString('hex')}),headers:{'Content-Type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(15000)});await r.body?.cancel();return r.status};
  const n0=(await sql('SELECT count(*) AS n FROM reservas_dia_r1'))[0].n,e1=env0();
  result.reservas={outra_chave:await ir(e1),campo_pessoal:await ir({...e1,reservas:{...e1.reservas,nomes:['sonda']}}),leitura_anonima:await nq('/api/previsao-diaria',{}),linhas:[n0,(await sql('SELECT count(*) AS n FROM reservas_dia_r1'))[0].n]};
  assert.deepEqual([result.reservas.outra_chave,result.reservas.campo_pessoal,result.reservas.leitura_anonima],[403,400,401],'reservas: ingestão ou leitura fora do esperado');assert.equal(result.reservas.linhas[0],result.reservas.linhas[1],'sonda gravou no D1');
  ok('reservas no ar: outra chave 403, campo pessoal 400, leitura anônima 401, nada gravado')}
 // 9. Assets alterados servidos (rota protegida fica registrada como tal) e estação R6 íntegra.
 result.servidos={};for(const k of ESPERADOS){const r=await fetch(host+'/'+k,{redirect:'manual',signal:AbortSignal.timeout(15000)});if(r.status===200){result.servidos[k]=h(Buffer.from(await r.arrayBuffer()))===tn[k]?'IGUAL':'DIFERENTE'}else{await r.body?.cancel();result.servidos[k]='HTTP '+r.status}}
 assert(!Object.values(result.servidos).includes('DIFERENTE'),'asset servido difere do testado');
 const e1=await estacao('salao',null),e2=await estacao('delivery',tok.salao),e3=await estacao('salao',tok.delivery),e4=await estacao('salao',tok.salao,{Origin:'https://e.invalid'});
 assert.deepEqual([e1.status,e2.status,e3.status,e4.status],[401,403,403,403],'segurança da estação');
 const s=await estacao('salao',tok.salao),d=await estacao('delivery',tok.delivery);for(const x of [s,d])assert(x.status===200||(x.status===503&&x.erro==='SOURCE_UNAVAILABLE'),'estação com token válido: '+x.status);
 result.estacao={salao:s,delivery:d,hora_sp:hora(Date.now())};ok('estação R6 íntegra');
 // 10. Portão: outro e-mail confirmado chega ao Firebase (endereço reservado .invalid: nenhuma conta, nenhum envio);
 //     outra origem continua recusada; /usuarios e o canal de ações continuam fechados para anônimo.
 const rec=async(origem)=>{const r=await fetch(host+'/recuperar-senha',{method:'POST',redirect:'manual',headers:{Origin:origem,'Content-Type':'application/x-www-form-urlencoded'},body:'email=sonda-portao%40exemplo.invalid',signal:AbortSignal.timeout(15000)});const t=await r.text();return {status:r.status,firebase:t.includes('Confira seu e-mail'),recusa:t.includes('Acesso ainda não liberado')}};
 result.portao={aberto:await rec(host),outra_origem:(await rec('https://e.invalid')).status,usuarios:await nq('/usuarios',{}),acoes:await nq('/api/actions/capability',{})};
 assert(result.portao.aberto.status===200&&result.portao.aberto.firebase&&!result.portao.aberto.recusa,'portão não abriu para outro e-mail');assert.equal(result.portao.outra_origem,403,'outra origem aceita');
 assert(result.portao.usuarios!==200&&result.portao.acoes===401,'rota do dono aberta para anônimo');ok('portão: outro e-mail chega ao Firebase; outra origem 403; /usuarios e ações fechados');
 // 11. Central sem sessão: manda ao login de sempre; o modelo da página nunca sai cru; os arquivos novos seguem a regra
 //     dos demais (401 para anônimo); a / de anônimo continua sendo o login da u. Com sessão, quem confere é o César.
 const cq=async(u,m='GET')=>{const r=await fetch(host+u,{method:m,redirect:'manual',headers:{Accept:'text/html'},signal:AbortSignal.timeout(15000)});const t=m==='HEAD'?'':await r.text();return {status:r.status,location:r.headers.get('location'),cru:t.includes('<!--CARTOES-->')||t.includes('data-perfil=""')}};
 result.central={pagina:await cq('/central'),head:await cq('/central','HEAD'),modelo:await cq('/central.html'),js:(await cq('/central.js')).status,css:(await cq('/central.css')).status,inteligencia:(await cq('/inteligencia-tata.js')).status,raiz:(await cq('/')).status};
 assert.deepEqual([result.central.pagina.status,result.central.pagina.location,result.central.head.status,result.central.modelo.status,result.central.modelo.location],[303,'/',303,303,'/'],'Central sem sessão não manda ao login');
 assert(!result.central.pagina.cru&&!result.central.modelo.cru,'modelo da Central saiu cru');
 assert.deepEqual([result.central.js,result.central.css,result.central.inteligencia,result.central.raiz],[401,401,401,200],'arquivos da Central fora da regra ou / de anônimo mudou');
 ok('Central sem sessão: 303 para o login, modelo nunca cru, arquivos 401 como os demais, / de anônimo = login');
 // 11b. Hoje na casa e Avisos sem sessão: as páginas mandam à entrada; as APIs dizem 401; POST anônimo (mesmo da própria
 //      origem) não grava aviso nenhum. Com sessão, quem confere é o César.
 {const av0=(await sql('SELECT count(*) AS n FROM avisos_af'))[0].n;
  const pa=async(u,m='GET')=>{const r=await fetch(host+u,{method:m,redirect:'manual',headers:m==='POST'?{Origin:host,'Content-Type':'application/x-www-form-urlencoded'}:{Accept:'text/html'},body:m==='POST'?'acao=criar&titulo=sonda&tela_bar=1':undefined,signal:AbortSignal.timeout(15000)});await r.body?.cancel();return {status:r.status,location:r.headers.get('location')}};
  result.casa={pagina:await pa('/central/casa'),avisos:await pa('/central/avisos'),post:await pa('/central/avisos','POST'),api_casa:(await pa('/api/central/casa')).status,api_avisos:(await pa('/api/central/avisos')).status,icones:(await pa('/surfaces/icones-tata.js')).status,mural:(await pa('/surfaces/mural-avisos.js')).status};
  result.casa.avisos_linhas=[av0,(await sql('SELECT count(*) AS n FROM avisos_af'))[0].n];
  assert.deepEqual([result.casa.pagina.status,result.casa.pagina.location,result.casa.avisos.status,result.casa.avisos.location,result.casa.post.status,result.casa.post.location,result.casa.api_casa,result.casa.api_avisos],[303,'/',303,'/',303,'/',401,401],'Hoje na casa/Avisos abertos sem sessão');
  assert.equal(result.casa.avisos_linhas[0],result.casa.avisos_linhas[1],'POST anônimo gravou aviso');
  ok('Hoje na casa e Avisos: páginas 303 para a entrada, APIs 401, POST anônimo não grava')}
 // 12. Administração dos acessos: anônimo é mandado à Central (que manda ao login); POST anônimo, mesmo da própria origem,
 //     é recusado e não grava nada no histórico.
 const ua=async(m)=>{const r=await fetch(host+'/central/usuarios',{method:m,redirect:'manual',headers:m==='POST'?{Origin:host,'Content-Type':'application/x-www-form-urlencoded'}:{Accept:'text/html'},body:m==='POST'?'acao=revogar&alvo=sonda':undefined,signal:AbortSignal.timeout(15000)});await r.body?.cancel();return {status:r.status,location:r.headers.get('location')}};
 const ev0=(await sql('SELECT count(*) AS n FROM acesso_eventos'))[0].n;
 result.administracao={get:await ua('GET'),post:await ua('POST')};result.administracao.eventos=[ev0,(await sql('SELECT count(*) AS n FROM acesso_eventos'))[0].n];
 assert.deepEqual([result.administracao.get.status,result.administracao.get.location,result.administracao.post.status],[303,'/central',403],'administração aberta para anônimo');
 assert.equal(result.administracao.eventos[0],result.administracao.eventos[1],'POST anônimo gravou no histórico');
 ok('administração: GET anônimo 303 para a Central, POST anônimo 403, histórico intacto');
 {const t0=Date.now(),r=await fetch(host+'/api/operacao-real?unit_id=ITAIM',{redirect:'manual',signal:AbortSignal.timeout(15000)}),d=Date.parse(r.headers.get('date')??'');await r.body?.cancel();
  result.hora_servidor={status:r.status,diferenca_ms:Number.isFinite(d)?d-t0:null};assert(Number.isFinite(d)&&Math.abs(d-t0)<120000,'resposta sem a hora do servidor (cabeçalho Date)');ok('hora do servidor no cabeçalho Date da leitura (a tela corrige o relógio do aparelho por ela)')}
 {const ev0=(await sql('SELECT count(*) AS n FROM local_eventos'))[0].n;
  const lq=async(u,m)=>{const r=await fetch(host+u,{method:m,redirect:'manual',headers:m==='POST'?{Origin:host,'Content-Type':'application/x-www-form-urlencoded'}:{Accept:'text/html'},body:m==='POST'?'acao=ligar&usuario=sonda&senha=sonda-123&codigo=AAAAAAAAAA':undefined,signal:AbortSignal.timeout(15000)});await r.body?.cancel();return {status:r.status,location:r.headers.get('location')}};
  result.restaurante={admin_get:await lq('/central/restaurante','GET'),admin_post:await lq('/central/restaurante','POST'),entrar_get:await lq('/local/entrar','GET'),entrar_post:await lq('/local/entrar','POST'),vincular_post:await lq('/local/vincular','POST')};
  result.restaurante.eventos=[ev0,(await sql('SELECT count(*) AS n FROM local_eventos'))[0].n];result.restaurante.exigir=(await sql("SELECT valor FROM local_config WHERE chave='exigir'"))[0]?.valor;
  const x=result.restaurante;assert.deepEqual([x.admin_get.status,x.admin_get.location,x.admin_post.status,x.entrar_get.status,x.entrar_post.status,x.vincular_post.status],[303,'/central',403,403,403,403],'telas do restaurante abertas para anônimo');
  assert.equal(x.eventos[0],x.eventos[1],'pedido anônimo gravou no histórico do restaurante');assert.equal(x.exigir,result.d1_local_exigir,'interruptor mudou na publicação');
  ok('restaurante: administração 303/403 e telas locais 403 para anônimo; nada gravado; interruptor = '+x.exigir)}
 await g.registrar({version:result.version,base:I,commit,manifesto:result.manifesto_sha256,rotulo:ROT});assert.equal((await g.cabeca()).version_id,result.version);ok('linhagem: nova cabeça registrada');
 result.links_tv=linksTV;result.state='PUBLISHED';result.rollback=I;result.fim=new Date().toISOString();save();
 console.log(JSON.stringify({state:result.state,version:result.version,rollback:I,portao:result.portao}));
 }
}catch(e){
 result.erro=String(e.message).slice(0,800);
 if(deployed){try{const now=current();if(now===result.version){run(['versions','deploy',I+'@100%','--yes'],120000,cfgI);result.state=current()===I?'ROLLED_BACK':'ROLLBACK_FAILED';}else{result.state='ROLLBACK_SKIPPED_FOREIGN';result.no_ar=now}}catch(r){result.state='ROLLBACK_FAILED';result.rollback_erro=String(r.message).slice(0,300)}}
 else result.state=ENSAIO?'ENSAIO_REPROVADO':'NOT_PUBLISHED';
 if(result.state!=='ROLLBACK_SKIPPED_FOREIGN'&&result.state!=='ROLLBACK_FAILED'){try{devolver()}catch{result.lab_restaurado=false}}
 save();console.error(JSON.stringify({state:result.state,erro:result.erro}));process.exitCode=1;
}finally{fs.rmSync(segredos,{force:true});if(travada)try{await g.liberar()}catch{}}
