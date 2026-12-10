// Mutantes da revisão 09/12-ak: cada um quebra UMA regra dos usuários do restaurante; o teste tem de reprovar todos e
// aprovar o controle. node qa/mutantes-local-ak.cjs
const fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process');
const raiz=path.join(__dirname,'..'),S='local-ak.mjs',Q='local-ak.sql';
const M=[
 ['controle',null,null,null],
 ['Atendimento abre módulo sem operador',S,"if(!op||op.provisoria){","if(false){"],
 ['senha provisória dá acesso',S,"if(!op||op.provisoria){","if(!op){"],
 ['operador recebe os dados inteiros',S,"JSON.stringify(cortarOperacao(j,op.mods))","JSON.stringify(j)"],
 ['operador abre rota fora dos módulos',S,"if(!rotaPermitida(p,op.perfil,op.mods)){","if(false){"],
 ['sessão vale em outro aparelho',S,"WHERE s.sessao=? AND s.aparelho=? AND s.expira_em>?\").bind(await sha('operador:'+v),ap.id,agoraS())","WHERE s.sessao=? AND s.expira_em>?\").bind(await sha('operador:'+v),agoraS())"],
 ['qualquer senha entra',S,"if(!u||!igual(h,u.senha_hash)){","if(!u){"],
 ['sem limite de tentativas',S,"return !(r&&r.janela===j&&r.n>=max);","return true;"],
 ['código de vínculo reaproveitável',S,"WHERE hash=? AND usado=0 AND expira_em>?","WHERE hash=? AND expira_em>?"],
 ['administração sem a porta do dono',S,"if(!ok)return req.method==='GET'","if(false)return req.method==='GET'"],
 ['formulário de outra origem aceito',S,"if(req.headers.get('Origin')!==u.origin||!/^application","if(!/^application"],
 ['sessão antiga sobrevive à troca de senha',S,"AND u.versao=s.versao","AND 1"],
 ['senha sem a chave do servidor',S,"importKey('raw',te.encode(pimenta)","importKey('raw',te.encode('x'.repeat(32))"],
 ['revogar não derruba sessões',S,",db.prepare('DELETE FROM local_sessoes WHERE aparelho=?').bind(id)]);",",db.prepare('SELECT 1').bind()]);"],
 ['César/gestão também passa pelo portão',S,"if(q.pf!=='atendimento')return comCookies(await base.fetch(q.req,env,ctx),q.cookies);","if(q.pf!=='atendimento'&&q.pf!=='dono'&&q.pf!=='gerencia')return comCookies(await base.fetch(q.req,env,ctx),q.cookies);"],
 ['D1 fora abre o Atendimento',S,"let ligado;try{ligado=await exigir(env.ACCESS_DB)}catch{ligado=null}","let ligado;try{ligado=await exigir(env.ACCESS_DB)}catch{ligado=false}"],
 ['D1: auditoria alterável',Q,"CREATE TRIGGER IF NOT EXISTS local_eventos_sem_alterar BEFORE UPDATE ON local_eventos BEGIN SELECT RAISE(ABORT,'append-only'); END;",""],
 ['D1: administração por qualquer ator',Q,"AND NOT EXISTS(SELECT 1 FROM accounts WHERE username='cesar' AND sector='gerencia' AND kind='individual' AND status='active' AND email=NEW.ator) THEN RAISE(ABORT,'ator') END;","AND 0 THEN RAISE(ABORT,'ator') END;"],
 ['D1: Gestão para usuário local',Q,"modulo IN ('delivery-os','entregas','salao','previsoes','tata-os','academia','reservas','avaliacoes','equipe')","modulo IN ('delivery-os','entregas','salao','previsoes','tata-os','academia','reservas','avaliacoes','equipe','gestao')"],
 ['D1: interruptor sem evento',Q,"CREATE TRIGGER IF NOT EXISTS local_config_guarda BEFORE UPDATE ON local_config BEGIN","CREATE TRIGGER IF NOT EXISTS local_config_guarda BEFORE UPDATE ON local_config WHEN 0 BEGIN"],
 ['D1: sessão sem login',Q,"CREATE TRIGGER IF NOT EXISTS local_sessoes_cria BEFORE INSERT ON local_sessoes BEGIN","CREATE TRIGGER IF NOT EXISTS local_sessoes_cria BEFORE INSERT ON local_sessoes WHEN 0 BEGIN"],
 ['D1: troca de senha por outro operador',Q,"(e.acao='trocar' AND e.ator='local:'||NEW.username AND","(e.acao='trocar' AND"],
];
let mortos=0,cegos=[];
for(const [nome,alvo,de,para] of M){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mut-ak-')),srv=path.join(tmp,'servidor'),sql=path.join(tmp,Q);
 fs.cpSync(path.join(raiz,'servidor'),srv,{recursive:true});fs.copyFileSync(path.join(raiz,'revisao-0912-ak',Q),sql);
 if(alvo){const f=alvo===S?path.join(srv,S):sql,s=fs.readFileSync(f,'utf8');if(s.split(de).length!==2)throw Error('mutante sem ponto único: '+nome);fs.writeFileSync(f,s.replace(de,()=>para))}
 const r=spawnSync(process.execPath,[path.join(raiz,'qa','local-ak.test.mjs')],{encoding:'utf8',env:{...process.env,LOCAL_AK_SERVIDOR:srv,LOCAL_AK_SQL:sql},timeout:300000});
 const ult=(r.stdout||'').trim().split('\n').pop();fs.rmSync(tmp,{recursive:true,force:true});
 if(!alvo){console.log('controle: '+ult);if(r.status!==0){console.log('REPROVADO controle');process.exit(1)}continue}
 if(r.status!==0){mortos++;console.log('pego: '+nome+' → '+ult)}else{cegos.push(nome);console.log('CEGO: '+nome)}
}
const tot=M.length-1;console.log((cegos.length?'REPROVADO ':'APROVADO ')+mortos+'/'+tot+' mutantes pegos');process.exitCode=cegos.length?1:0;
