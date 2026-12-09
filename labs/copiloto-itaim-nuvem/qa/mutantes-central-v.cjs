// Mutantes da revisão 08/12-v: cada um quebra UMA regra da Central; o teste tem de reprovar todos e aprovar o controle.
// node qa/mutantes-central-v.cjs [corpo-real-api-operacao.json]
const fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process');
const raiz=path.join(__dirname,'..'),corpo=process.argv[2]||'';
const M=[
 ['controle',null,null,[]],
 ['caixa ganha link','servidor','central-cartoes-v.mjs',["'Fechamento, borderô e Gerencial. Exclusivo do computador do caixa: não abre pela internet.',null,","'Fechamento, borderô e Gerencial. Exclusivo do computador do caixa: não abre pela internet.','http://127.0.0.1:19009/app',"]],
 // Q-045 (09/12): o console do caixa no cartão Entregas, e só ele.
 ['console de Entregas sem aba nova/noreferrer','servidor','central-cartoes-v.mjs',["const externo=u=>u.startsWith('https://')||LOCAIS.includes(u);","const externo=u=>u.startsWith('https://');"]],
 ['console de Entregas com código no endereço','servidor','central-cartoes-v.mjs',["export const CONSOLE_ENTREGAS='http://127.0.0.1:5195/console/';","export const CONSOLE_ENTREGAS='http://127.0.0.1:5195/console/?codigo=1';"]],
 ['Copiloto 5397 ganha link no cartão','servidor','central-cartoes-v.mjs',["['Central de acompanhamento',CENTRAL_ENTREGAS]","['Central de acompanhamento',CENTRAL_ENTREGAS],['Copiloto','http://127.0.0.1:5397/']"]],
 ['Salão ganha o console','servidor','central-cartoes-v.mjs',["CONSOLE_ENTREGAS,['dono','gerencia','delivery']","CONSOLE_ENTREGAS,['dono','gerencia','delivery','salao']"]],
 ['Entregas perde o resumo da nuvem','servidor','central-cartoes-v.mjs',[",['Resumo na nuvem · qualquer aparelho','/operacao-real#/entregas?unidade=ITAIM']",""]],
 ['equipe vê Gestão','servidor','central-cartoes-v.mjs',["const TODOS=PERFIS,GESTAO=['dono','gerencia'];","const TODOS=PERFIS,GESTAO=['dono','gerencia','delivery'];"]],
 ['Usuários para a gerência','servidor','central-cartoes-v.mjs',["'Contas, perfis e módulos de cada pessoa.','/usuarios',['dono']","'Contas, perfis e módulos de cada pessoa.','/usuarios',['dono','gerencia']"]],
 ['sem sessão serve a página','servidor','central-v.mjs',["if(pf===null)return ir('/');","if(pf===null)pf='dono';"]],
 ['Atendimento ganha a Central','servidor','central-v.mjs',["if(pf==='atendimento')return ir('/');","if(pf==='atendimento')pf='delivery';"]],
 ['falha de perfil vira dono','servidor','central-v.mjs',["let pf;try{pf=await perfil(req,env,ctx)}catch{return indisponivel()}","let pf;try{pf=await perfil(req,env,ctx)}catch{pf='dono'}"]],
 ['/ perde cookies','servidor','central-v.mjs',["const h=new Headers(r.headers);h.set('Location','/central?inicio=1');","const h=new Headers({Location:'/central?inicio=1'});"]],
 ['/ redireciona qualquer 303','servidor','central-v.mjs',['if(r.status!==303||!','if(r.status!==303||false&&!']],
 ['conta pendente cai no dono','servidor','central-v.mjs',["if(!c||c.status!=='active')return null;","if(!c||c.status!=='active')return undefined;"]],
 ['arquivo para qualquer sessão','servidor','central-v.mjs',["if(!EQUIPE.includes(pf))return r;","if(false)return r;"]],
 ['arquivo sem esperar a recusa da u','servidor','central-v.mjs',["if(r.status!==401)return r;","if(r.status===200)return r;"]],
 ['arquivo html também','servidor','central-v.mjs',['(?:js|css)$/;','(?:js|css|html)$/;']],
 ['arquivo do robô liberado','servidor','central-v.mjs',[String.raw`(?!api\/|robo\/|robo-pronto-tela\.js$)`,String.raw`(?!api\/)`]],
 ['gerência coletiva vira gerencia','servidor','central-v.mjs',["const p=c.sector==='gerencia'?(c.kind==='individual'?'gerencia':null):c.sector;","const p=c.sector;"]],
 ['aceita fora de ordem','assets','inteligencia-tata.js',["if(nova.observed_at<anterior.observed_at)return {aceita:false,motivo:'fora_de_ordem'};",""]],
 ['aceita demonstração','assets','inteligencia-tata.js',["nova.demonstracao!==false||","false||"]],
 ['sem leitura diz calmo','assets','inteligencia-tata.js',["estado:'sem_leitura',kai:'ausente',titulo:'Sem leitura atual da operação'","estado:'sem_leitura',kai:'ausente',titulo:'Operação calma'"]],
 ['sem fonte para a equipe','assets','inteligencia-tata.js',["sem_fonte:gestao?SEM_FONTE","sem_fonte:true?SEM_FONTE"]],
 ['previsão vira horária','assets','inteligencia-tata.js',["limites:['Previsão diária: não vira previsão por hora.']","limites:[]"]],
 ['cruzamento sem limite','assets','inteligencia-tata.js',["{limites:['Mesma cozinha; o efeito de um sobre o outro não é medido.'],","{limites:[],"]],
 ['preparo não lido vira zero','assets','inteligencia-tata.js',["emPreparo=pan.producaoLida===true&&Array.isArray(pan.emPreparo)","emPreparo=Array.isArray(pan.emPreparo)"]],
 ['nav volta a ter Gestão','assets','operacao-real.html',['<a href="#/copiloto?unidade=ITAIM&menu=operacao">Operação</a></nav>','<a href="#/copiloto?unidade=ITAIM&menu=operacao">Operação</a><a href="#/copiloto?unidade=ITAIM&menu=gestao">Gestão</a></nav>']],
 ['Entregas para quem não tem o cartão','assets','inteligencia-tata.js',["if(proprias&&comEntregas){","if(proprias){"]],
 ['link do salão para quem não tem o cartão','assets','inteligencia-tata.js',["...(comSalao?{destino:DESTINO.salao}:{})","destino:DESTINO.salao"]],
 ['estação segue sem ?inicio','assets','central.js',["if(q.has('inicio')){","if(true){"]],
];
let pegos=0,ok=true;
for(const [nome,dir,arq,[de,para]] of M){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mut-central-v-'));
 fs.cpSync(path.join(raiz,'assets'),path.join(tmp,'assets'),{recursive:true});fs.mkdirSync(path.join(tmp,'servidor'));
 for(const f of ['central-v.mjs','central-cartoes-v.mjs'])fs.copyFileSync(path.join(raiz,'servidor',f),path.join(tmp,'servidor',f));
 if(arq){const f=path.join(tmp,dir,arq),s=fs.readFileSync(f,'utf8');if(s.split(de).length!==2){console.log('MUTANTE INVÁLIDO '+nome);ok=false;continue}fs.writeFileSync(f,s.replace(de,()=>para))}
 const r=spawnSync(process.execPath,['--no-warnings',path.join(raiz,'qa','central-v.test.mjs'),path.join(tmp,'assets'),corpo],{encoding:'utf8',env:{...process.env,CENTRAL_V_SERVIDOR:path.join(tmp,'servidor')},timeout:120000});
 const fim=(r.stdout||'').trim().split('\n').pop();
 if(!arq){if(r.status!==0){ok=false;console.log('CONTROLE REPROVOU: '+fim)}else console.log('controle: '+fim)}
 else if(r.status!==0){pegos++;console.log('pego: '+nome+' → '+fim)}else{ok=false;console.log('CEGO: '+nome)}
 fs.rmSync(tmp,{recursive:true,force:true});
}
console.log((ok?'APROVADO ':'REPROVADO ')+pegos+'/'+(M.length-1)+' mutantes pegos');process.exit(ok?0:1);
