// Entrada da revisão 08/12-v: a u inteira + a TATÁ Central como menu principal depois do login (central-v.mjs).
// O perfil sai das MESMAS peças que já decidem o acesso, na mesma ordem de confiança, sem nada novo:
//   1. equipe (Delivery, Salão, Sushi, Bar, Gerência individual): sessão da equipe (sessoes-equipe-o), fora da lista de
//      admitidos, conta ativa no cadastro — a mesma regra da camada de setores da o;
//   2. dono: a porta do dono (canal de ações, /api/actions/capability = 200), a mesma que a q usa para as TVs;
//   3. outro admitido (a conta Atendimento): sessão do dono (firebase-sessions-persist-v3) + lista de admitidos.
// Sem nenhum dos três: sem perfil (a Central manda para o login de sempre). Nenhum segredo, binding, tabela ou rota de
// dados novo; a / continua decidida pela u e só o destino do redirecionamento de quem já entrou passa a ser a Central.
// Arquivos .js/.css: ver central-v.mjs (a base só os entregava a César e Atendimento).
import u from './worker-revisao-0812-u.mjs';
import o from './worker-revisao-0712-o.mjs';
import {centralTata,perfilDaSessao,perfilEquipe} from './central-v.mjs';
import {sessoesEquipe} from './sessoes-equipe-o.mjs';
import {createFirebase} from './firebase-auth-persist-r101.candidate.mjs';
import {createSessions} from './firebase-sessions-persist-v3.candidate.mjs';
import {createInitialGate} from './firebase-initial-gate-r101.candidate.mjs';
import {criarCadastro} from './cadastro-access-r101.candidate.mjs';
import cfg from './firebase-config-lab.json';

const deps={
 equipe:(req,env)=>createFirebase({apiKey:cfg.apiKey,sessions:sessoesEquipe(env.ACCESS_DB)}).identity(req),
 idDono:(req,env)=>createFirebase({apiKey:cfg.apiKey,sessions:createSessions(env.ACCESS_DB)}).identity(req,{strict:true}),
 admitido:(id,env)=>createInitialGate(env.ACCESS_DB).admits(id,{strict:true}),
 conta:async(id,env)=>(await criarCadastro({db:env.ACCESS_DB,ctx:{access:{getIdentity:async()=>id}}}).identity({strict:true}))?.account??null,
 dono:async(req,env,ctx)=>{const x=new URL(req.url);const r=await o.fetch(new Request(x.origin+'/api/actions/capability',{method:'GET',headers:req.headers}),env,ctx);await r.body?.cancel();return r.status===200},
};

// Arquivos .js/.css que a u recusou (401) saem dos assets só para conta de equipe ativa — a mesma regra da o.
export default centralTata(u,{perfil:(req,env,ctx)=>perfilDaSessao(req,env,ctx,deps),equipe:(req,env)=>perfilEquipe(req,env,deps)});
