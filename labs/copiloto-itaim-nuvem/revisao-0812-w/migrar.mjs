// Aplica revisao-0812-w/acessos-w.sql ao D1 de produção (delivery-os-itaim-access) — ADITIVA: duas tabelas novas
// (acesso_modulos, acesso_eventos) e quatro gatilhos sobre acesso_eventos. Nenhuma tabela existente é alterada.
// Travas: o arquivo só cria objetos acesso_* (conferido antes); as colunas que os gatilhos usam existem; nenhum objeto
// acesso_* no D1 (tudo presente e idêntico = nada a fazer; parcial = recusa); depois de aplicar, os seis objetos estão
// lá com o SQL do arquivo e o resto do esquema não mudou um byte. Se a aplicação deixar estado parcial e as tabelas
// novas estiverem vazias, apaga SÓ os objetos acesso_* que criou, e o recibo diz isso.
// Uso: node migrar.mjs <lab> <pasta-copiloto-itaim-nuvem>
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';
const [lab,rep]=process.argv.slice(2);assert(lab&&rep,'uso: node migrar.mjs <lab> <copiloto>');
// Ensaio numa cópia isolada: MIGRAR_W_CONFIG (configuração de um D1 local) + MIGRAR_W_DB trocam --remote por --local.
const LOCAL=process.env.MIGRAR_W_CONFIG?path.resolve(process.env.MIGRAR_W_CONFIG):null,ONDE=LOCAL?'--local':'--remote';
const R=path.resolve(rep),ARQ=path.join(R,'revisao-0812-w','acessos-w.sql'),DB=LOCAL?process.env.MIGRAR_W_DB:'delivery-os-itaim-access';assert(DB,'MIGRAR_W_DB ausente');
const cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const OBJETOS=['acesso_eventos','acesso_eventos_aplica','acesso_eventos_guarda','acesso_eventos_sem_alterar','acesso_eventos_sem_apagar','acesso_modulos'];
const COLUNAS={accounts:['username','sector','kind','status','email','session_version'],firebase_sessions:['email']};
const h=b=>createHash('sha256').update(b).digest('hex');
process.chdir(lab);
const cfg=LOCAL??['wrangler.revisao-0812-v.json','wrangler.revisao-0812-u.json'].find(f=>fs.existsSync(f));assert(cfg,'configuração do D1 ausente no lab');
const receipt='MIGRACAO_ACESSOS_W.json';assert(!fs.existsSync(receipt),'recibo já existe: '+receipt);
function run(args,t=120000){const r=spawnSync(process.execPath,[cli,...args,'--config',cfg],{windowsHide:true,encoding:'utf8',timeout:t,maxBuffer:64000000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});if(r.status!==0)throw Error('wrangler '+args.slice(0,2).join(' ')+': '+String((r.stderr||'')+(r.stdout||'')).slice(-500));return r.stdout}
const sql=c=>JSON.parse(run(['d1','execute',DB,ONDE,'--json','--command',c]))[0]?.results??[];
const norm=s=>String(s).replace(/\s+/g,' ').replace(/\s*;\s*$/,'').trim();
const result={state:'CHECKING',banco:DB,onde:ONDE,config:cfg,inicio:new Date().toISOString(),checks:[]};
const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2));const ok=n=>result.checks.push(n);
const nossos=()=>sql("SELECT type,name,sql FROM sqlite_master WHERE name LIKE 'acesso_%' ORDER BY name");
const resto=()=>{const l=sql("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'acesso_%' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type,name");return {n:l.length,sha256:h(JSON.stringify(l))}};
let aplicou=false;
try{
 // 1. O arquivo: cada comando cria um objeto acesso_*; nada de DROP/ALTER fora dos gatilhos; os nomes batem.
 const texto=fs.readFileSync(ARQ,'utf8');result.arquivo_sha256=h(texto);
 const semComentario=texto.replace(/--[^\n]*/g,'');
 // o corpo de um gatilho termina em "; END;" — os "CASE ... END;" de dentro terminam depois de ")" e não fecham o corpo
 const topo=semComentario.replace(/\bBEGIN\b[\s\S]*?;\s*END\s*;/g,'BEGIN END;');
 assert(!/\b(DROP|ALTER|PRAGMA|ATTACH|VACUUM)\b/i.test(topo),'arquivo com comando fora do aditivo');
 const criados=[...topo.matchAll(/CREATE\s+(TABLE|TRIGGER)\s+(\w+)/gi)].map(m=>m[2]).sort();
 assert.deepEqual(criados,OBJETOS,'arquivo não cria exatamente os seis objetos');
 assert.equal(topo.split(';').map(s=>s.trim()).filter(Boolean).length,OBJETOS.length,'arquivo com comando além das criações');
 const esperado={};for(const m of semComentario.matchAll(/CREATE\s+TABLE\s+(\w+)[\s\S]*?\)\s*;|CREATE\s+TRIGGER\s+(\w+)[\s\S]*?;\s*END\s*;/gi))esperado[m[1]??m[2]]=norm(m[0]);
 assert.deepEqual(Object.keys(esperado).sort(),OBJETOS,'não deu para isolar cada criação do arquivo');ok('arquivo: só as duas tabelas e os quatro gatilhos acesso_*');
 // 2. As colunas que os gatilhos usam existem no D1.
 for(const [t,cs] of Object.entries(COLUNAS)){const tem=sql("SELECT name FROM pragma_table_info('"+t+"')").map(r=>r.name);for(const c of cs)assert(tem.includes(c),'coluna ausente: '+t+'.'+c)}
 ok('colunas usadas pelos gatilhos presentes em accounts e firebase_sessions');
 const cesar=sql("SELECT count(*) AS n FROM accounts WHERE username='cesar' AND sector='gerencia' AND kind='individual' AND status='active' AND email IS NOT NULL")[0].n;
 assert.equal(cesar,1,'conta do dono não está no formato que a guarda exige');ok('conta do dono no formato que a guarda exige');
 // 3. Estado atual dos objetos acesso_*.
 const antes=nossos();result.antes=antes.map(o=>o.name);result.resto_antes=resto();
 const confere=l=>{assert.deepEqual(l.map(o=>o.name),OBJETOS,'objetos acesso_* diferentes do esperado');for(const o of l)assert.equal(norm(o.sql),esperado[o.name],'SQL no D1 difere do arquivo: '+o.name)};
 if(antes.length===OBJETOS.length){confere(antes);result.state='ALREADY_PRESENT';ok('migração já aplicada e idêntica ao arquivo: nada a fazer');save();console.log(JSON.stringify({state:result.state}));process.exit(0)}
 assert.equal(antes.length,0,'estado parcial no D1 ('+antes.map(o=>o.name).join(',')+'): recusa');
 // 4. Aplica o arquivo.
 result.state='APPLYING';save();aplicou=true;
 run(['d1','execute',DB,ONDE,'--file',ARQ,'--yes'],180000);
 // 5. Confere: os seis, com o SQL do arquivo; o resto do esquema idêntico; tabelas novas vazias.
 confere(nossos());ok('seis objetos presentes com o SQL do arquivo');
 result.resto_depois=resto();assert.deepEqual(result.resto_depois,result.resto_antes,'esquema existente mudou');ok('esquema existente idêntico ('+result.resto_antes.n+' objetos)');
 result.linhas=[sql('SELECT count(*) AS n FROM acesso_modulos')[0].n,sql('SELECT count(*) AS n FROM acesso_eventos')[0].n];assert.deepEqual(result.linhas,[0,0]);ok('tabelas novas vazias');
 // 6. Append-only no D1 real, sem gravar nada: UPDATE e DELETE sem linha alvo não disparam gatilho; por isso a prova
 //    é que os gatilhos existem com RAISE(ABORT,'append-only') — conferido no SQL acima e executado na suíte local.
 result.state='MIGRATED';result.fim=new Date().toISOString();save();console.log(JSON.stringify({state:result.state,objetos:OBJETOS.length}));
}catch(e){
 result.erro=String(e.message).slice(0,800);
 if(aplicou){try{const l=nossos();result.parcial=l.map(o=>o.name);
  if(l.length&&l.length!==OBJETOS.length){const vazio=['acesso_modulos','acesso_eventos'].every(t=>!l.some(o=>o.name===t)||sql('SELECT count(*) AS n FROM '+t)[0].n===0);
   if(vazio){for(const o of l.filter(o=>o.type==='trigger'))sql('DROP TRIGGER IF EXISTS '+o.name);for(const o of l.filter(o=>o.type==='table'))sql('DROP TABLE IF EXISTS '+o.name);result.desfeito=nossos().length===0}else result.desfeito=false}
 }catch(r){result.desfazer_erro=String(r.message).slice(0,300)}}
 result.state=result.state==='APPLYING'?'FAILED_AFTER_APPLY':'NOT_APPLIED';save();console.error(JSON.stringify({state:result.state,erro:result.erro}));process.exitCode=1;
}
