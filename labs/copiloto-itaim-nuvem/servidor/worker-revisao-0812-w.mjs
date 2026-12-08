// Entrada da revisão 08/12-w: a v inteira + a gestão de usuários e acessos da TATÁ Central (acessos-w.mjs).
// As peças de identidade são as MESMAS da v e da o, na mesma ordem de confiança; nada novo de login, sessão, cookie ou
// segredo. A renovação da sessão da equipe é a da o: feita aqui, antes de decidir o módulo, e o pedido renovado segue
// para dentro (a o encontra o token já renovado e não renova de novo). Tabelas novas: acesso_modulos e acesso_eventos
// (revisao-0812-w/acessos-w.sql), no mesmo D1.
import v from './worker-revisao-0812-v.mjs';
import o from './worker-revisao-0712-o.mjs';
import {acessosW} from './acessos-w.mjs';
import {sessoesEquipe} from './sessoes-equipe-o.mjs';
import {createFirebase} from './firebase-auth-persist-r101.candidate.mjs';
import {createSessions} from './firebase-sessions-persist-v3.candidate.mjs';
import {createInitialGate} from './firebase-initial-gate-r101.candidate.mjs';
import {criarCadastro} from './cadastro-access-r101.candidate.mjs';
import cfg from './firebase-config-lab.json';

const fbEquipe=env=>createFirebase({apiKey:cfg.apiKey,sessions:sessoesEquipe(env.ACCESS_DB)});
export default acessosW(v,{
 renovar:(req,env)=>fbEquipe(env).renew(req),
 equipe:(req,env)=>fbEquipe(env).identity(req),
 idDono:(req,env)=>createFirebase({apiKey:cfg.apiKey,sessions:createSessions(env.ACCESS_DB)}).identity(req,{strict:true}),
 admitido:(id,env)=>createInitialGate(env.ACCESS_DB).admits(id,{strict:true}),
 conta:async(id,env)=>(await criarCadastro({db:env.ACCESS_DB,ctx:{access:{getIdentity:async()=>id}}}).identity({strict:true}))?.account??null,
 dono:async(req,env,ctx)=>{const x=new URL(req.url);const r=await o.fetch(new Request(x.origin+'/api/actions/capability',{method:'GET',headers:req.headers}),env,ctx);await r.body?.cancel();return r.status===200},
});
