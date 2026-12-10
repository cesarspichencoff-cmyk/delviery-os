// Entrada da revisão 09/12-ak: a af inteira (com o acessos-w da aj) + os usuários do restaurante (local-ak.mjs).
// As peças de identidade são as MESMAS da w (mesma ordem de confiança). Novo: tabelas local_* (revisao-0912-ak/local-ak.sql)
// no mesmo D1 e o segredo LOCAL_SENHA_PEPPER (chave das senhas locais; guardada no cofre DPAPI do Foxxy).
import af from './worker-revisao-0912-af.mjs';
import o from './worker-revisao-0712-o.mjs';
import {localAK} from './local-ak.mjs';
import {perfilDaSessao} from './central-v.mjs';
import {sessoesEquipe} from './sessoes-equipe-o.mjs';
import {createFirebase} from './firebase-auth-persist-r101.candidate.mjs';
import {createSessions} from './firebase-sessions-persist-v3.candidate.mjs';
import {createInitialGate} from './firebase-initial-gate-r101.candidate.mjs';
import {criarCadastro} from './cadastro-access-r101.candidate.mjs';
import cfg from './firebase-config-lab.json';

const fbEquipe=env=>createFirebase({apiKey:cfg.apiKey,sessions:sessoesEquipe(env.ACCESS_DB)});
const fbDono=env=>createFirebase({apiKey:cfg.apiKey,sessions:createSessions(env.ACCESS_DB)});
const deps={
 equipe:(req,env)=>fbEquipe(env).identity(req),
 idDono:(req,env)=>fbDono(env).identity(req,{strict:true}),
 admitido:(id,env)=>createInitialGate(env.ACCESS_DB).admits(id,{strict:true}),
 conta:async(id,env)=>(await criarCadastro({db:env.ACCESS_DB,ctx:{access:{getIdentity:async()=>id}}}).identity({strict:true}))?.account??null,
 dono:async(req,env,ctx)=>{const x=new URL(req.url);const r=await o.fetch(new Request(x.origin+'/api/actions/capability',{method:'GET',headers:req.headers}),env,ctx);await r.body?.cancel();return r.status===200},
};
export default localAK(af,{
 ...deps,
 renovar:(req,env)=>fbDono(env).renew(req),
 perfilDaSessao:(req,env,ctx)=>perfilDaSessao(req,env,ctx,deps),
});
