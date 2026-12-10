// Mutantes da revisão 08/12-w: cada um quebra UMA regra da gestão de acessos; o teste tem de reprovar todos e aprovar o
// controle. node qa/mutantes-acessos-w.cjs [corpo-real-api-operacao.json]
const fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process');
const raiz=path.join(__dirname,'..'),corpo=process.argv[2]||'';
const S='servidor',Q='sql',AS='assets',W='acessos-w.mjs',SQ='acessos-w.sql';
const M=[
 ['controle',null,null,[]],
 // gatilhos (o D1 é quem garante)
 ['qualquer ator muda acesso',Q,SQ,["SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM accounts WHERE username='cesar' AND sector='gerencia' AND kind='individual' AND status='active' AND email=NEW.ator) THEN RAISE(ABORT,'ator') END;",""]],
 ['dono vira alvo',Q,SQ,["SELECT CASE WHEN NEW.alvo='cesar' THEN RAISE(ABORT,'dono') END;",""]],
 ['gestão para estação',Q,SQ,["SELECT CASE WHEN NEW.acao='mostrar' AND NEW.modulo IN ('gestao','relatorios','caixa') AND NOT EXISTS",'SELECT CASE WHEN 0 AND NEW.modulo IN (\'gestao\',\'relatorios\',\'caixa\') AND NOT EXISTS']],
 ['histórico editável',Q,SQ,["CREATE TRIGGER acesso_eventos_sem_alterar BEFORE UPDATE ON acesso_eventos BEGIN SELECT RAISE(ABORT,'append-only'); END;",""]],
 ['histórico apagável',Q,SQ,["CREATE TRIGGER acesso_eventos_sem_apagar BEFORE DELETE ON acesso_eventos BEGIN SELECT RAISE(ABORT,'append-only'); END;",""]],
 ['revogar não apaga sessões',Q,SQ,["DELETE FROM firebase_sessions WHERE NEW.acao IN ('perfil','desativar','revogar')","DELETE FROM firebase_sessions WHERE NEW.acao IN ('perfil','desativar')"]],
 ['revogar não sobe a versão',Q,SQ,["UPDATE accounts SET session_version=session_version+1 WHERE NEW.acao='revogar' AND username=NEW.alvo;",""]],
 ['desativar sem subir a versão',Q,SQ,["UPDATE accounts SET status='blocked',session_version=session_version+1 WHERE NEW.acao='desativar'","UPDATE accounts SET status='blocked' WHERE NEW.acao='desativar'"]],
 ['reativar sem e-mail vira ativa',Q,SQ,["status=CASE WHEN email IS NULL THEN 'pending_activation' ELSE 'active' END","status='active'"]],
 ['gerência coletiva reativa',Q,SQ,["AND status='blocked' AND (sector!='gerencia' OR kind='individual')) THEN RAISE(ABORT,'reativar')","AND status='blocked') THEN RAISE(ABORT,'reativar')"]],
 ['Atendimento editável',Q,SQ,["SELECT CASE WHEN NEW.alvo='atendimento' AND NEW.acao NOT IN ('desativar','reativar','revogar') THEN RAISE(ABORT,'atendimento') END;",""]],
 ['e-mail repetido aceito',Q,SQ,["OR NEW.email GLOB '*[ ,;<>]*' OR EXISTS(SELECT 1 FROM accounts WHERE email=NEW.email)) THEN RAISE(ABORT,'email')","OR NEW.email GLOB '*[ ,;<>]*') THEN RAISE(ABORT,'email')"]],
 ['perfil para estação mantém gestão',Q,SQ,[" OR (NEW.acao='perfil' AND NEW.setor!='gerencia' AND modulo IN ('gestao','relatorios','caixa'))",""]],
 // camada no Worker
 ['efetivos aceita gestão para estação',S,W,["else if(l.estado==='mostrar'&&(perfil==='gerencia'||!SO_GERENCIA.includes(l.modulo)))s.add(l.modulo);","else if(l.estado==='mostrar')s.add(l.modulo);"]],
 // Q-045 (09/12): na Central que está no ar, o console do caixa abre em aba nova sem Referer, e só no cartão Entregas.
 ['w: console de Entregas sem aba nova/noreferrer',S,W,["const externo=u=>u.startsWith('https://')||LOCAIS.includes(u);","const externo=u=>u.startsWith('https://');"]],
 ['w: aviso do caixa some do cartão',S,W,["const avisoCaixa=c=>LOCAIS.includes(c.destino)?NO_CAIXA:'';","const avisoCaixa=c=>'';"]],
 ['dono perde módulo retirado',S,W,["const s=padrao(perfil);if(perfil==='dono'||!PERFIS.includes(perfil))return s;","const s=padrao(perfil);if(!PERFIS.includes(perfil))return s;"]],
 ['chave desconhecida passa',S,W,["else if(DELIVERY.includes(k)&&mods.has('delivery-os'))out[k]=j[k];","else if(!DELIVERY.includes(k)||mods.has('delivery-os'))out[k]=j[k];"]],
 ['Entregas sem o módulo',S,W,["export const SECAO=Object.freeze({dispatch_overview:'entregas',salao:'salao'});","export const SECAO=Object.freeze({salao:'salao'});export const _x=0;"]],
 ['previsão sem módulo',S,W,["case '/api/previsao-diaria':return mods.has('previsoes');","case '/api/previsao-diaria':return true;"]],
 // Revisão aj (09/12): o aviso de erro precisa ficar à vista, e a vaga pendente precisa apontar o caminho.
 ['aj: erro volta ao cartão (aviso fora da tela)',S,W,["(x.startsWith('erro=')?'#aviso':alvo?","(alvo?"]],
 ['aj: vaga pendente vira erro de nome mudo',S,W,["if(k==='nome'&&acao==='criar')","if(0)"]],
 ['aj: pattern volta a ser ignorado pelo navegador',S,W,["[A-Za-z0-9\\\\-]{1,23}","[A-Za-z0-9-]{1,23}"]],
 ['histórico para estação',S,W,["case '/historico':return mods.has('relatorios');","case '/historico':return true;"]],
 ['página sem módulo da operação',S,W,["case '/api/operacao-real':return OPERACAO.some(m=>mods.has(m));","case '/api/operacao-real':return true;"]],
 ['dados sem corte',S,W,["return comCookies(new Response(JSON.stringify(cortarOperacao(j,mods)),","return comCookies(new Response(JSON.stringify(j),"]],
 ['ETag antigo mantido',S,W,["for(const k of ['Content-Length','ETag','Last-Modified'])h.delete(k);","for(const k of ['Content-Length'])h.delete(k);"]],
 ['D1 fora entrega tudo',S,W,["}catch{return comCookies(recusa(p,503),cookies)}\n }","}catch{return base.fetch(req,env,ctx)}\n }"]],
 ['sem renovação aqui',S,W,["if(renovar&&req.method==='GET'){","if(false){"]],
 ['cookie renovado perdido',S,W,["function comCookies(r,cookies){if(!cookies.length)return r;","function comCookies(r,cookies){return r;"]],
 ['pedido original para dentro',S,W,["const r=await base.fetch(r2,env,ctx);","const r=await base.fetch(req,env,ctx);"]],
 ['equipe abre a administração',S,W,["if(!ok)return req.method==='GET'||req.method==='HEAD'?ir('/central'):","if(false)return req.method==='GET'||req.method==='HEAD'?ir('/central'):"]],
 ['formulário sem origem',S,W,["if(req.headers.get('Origin')!==u.origin||!/","if(false||!/"]],
 ['ator vindo do formulário',S,W,["let ator;try{ator=(await idDono(req,env))?.email}catch{ator=null}","let ator=f.get('ator');"]],
 ['Central com cartões fixos do perfil',S,W,["return CARTOES.filter(c=>mods.has(c[0])).map(","return CARTOES.filter(c=>c[5].includes(perfil)).map("]],
 ['Kai sem a lista',S,W,["()=>'data-perfil=\"'+perfil+'\" data-modulos=\"'+lista+'\"'","()=>'data-perfil=\"'+perfil+'\"'"]],
 ['administração antiga no cartão do dono',S,W,["const adm=u=>u==='/usuarios'?'/central/usuarios':u;","const adm=u=>u;"]],
 // Kai
 ['Kai fala de Entregas sem o módulo',AS,'inteligencia-tata.js',["comEntregas=M?M.has('entregas'):COM_ENTREGAS.has(perfil)","comEntregas=M?true:COM_ENTREGAS.has(perfil)"]],
 ['Kai lista Delivery OS sem o módulo',AS,'inteligencia-tata.js',["comDelivery=M?M.has('delivery-os'):true","comDelivery=true"]],
 ['página lê previsão sem o módulo',AS,'central.js',["const comPrevisao=modulos?modulos.has('previsoes'):gestao;","const comPrevisao=gestao||!!modulos;"]],
];
let ok=true,pegos=0;
for(const [nome,dir,arq,[de,para]] of M){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mut-acessos-w-'));
 fs.cpSync(path.join(raiz,'assets'),path.join(tmp,'assets'),{recursive:true});fs.mkdirSync(path.join(tmp,'servidor'));fs.mkdirSync(path.join(tmp,'sql'));
 for(const f of ['central-v.mjs','central-cartoes-v.mjs','acessos-w.mjs','icones-tata.mjs'])fs.copyFileSync(path.join(raiz,'servidor',f),path.join(tmp,'servidor',f));
 fs.copyFileSync(path.join(raiz,'revisao-0812-w','acessos-w.sql'),path.join(tmp,'sql','acessos-w.sql'));
 if(arq){const f=path.join(tmp,dir,arq),s=fs.readFileSync(f,'utf8');if(s.split(de).length!==2){console.log('MUTANTE INVÁLIDO '+nome);ok=false;fs.rmSync(tmp,{recursive:true,force:true});continue}fs.writeFileSync(f,s.replace(de,()=>para))}
 const r=spawnSync(process.execPath,['--no-warnings',path.join(raiz,'qa','acessos-w.test.mjs'),path.join(tmp,'assets'),corpo],{encoding:'utf8',env:{...process.env,ACESSOS_W_SERVIDOR:path.join(tmp,'servidor'),ACESSOS_W_SQL:path.join(tmp,'sql','acessos-w.sql')},timeout:180000});
 const fim=(r.stdout||'').trim().split('\n').pop();
 if(!arq){if(r.status!==0){ok=false;console.log('CONTROLE REPROVOU: '+fim+' '+(r.stderr||'').slice(0,400))}else console.log('controle: '+fim)}
 else if(r.status!==0){pegos++;console.log('pego: '+nome+' → '+fim)}else{ok=false;console.log('CEGO: '+nome)}
 fs.rmSync(tmp,{recursive:true,force:true});
}
console.log((ok?'APROVADO ':'REPROVADO ')+pegos+'/'+(M.length-1)+' mutantes pegos');process.exit(ok?0:1);
