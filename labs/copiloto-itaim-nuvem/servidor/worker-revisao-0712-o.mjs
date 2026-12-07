// Entrada da revisão 07/12-o: a n inteira + o acesso da equipe por setor (acesso-setores-o.mjs, Q-039).
// César e Atendimento seguem para a n sem mudança. Módulos de sessão, portão, cadastro e operação real são os mesmos da n;
// o registro de sessões da equipe (sessoes-equipe-o.mjs) só muda quem tem sessão renovável, e exclui o César.
import n from './worker-revisao-0712-n.mjs';
import {acessoSetores} from './acesso-setores-o.mjs';
import {sessoesEquipe} from './sessoes-equipe-o.mjs';
import {createFirebase} from './firebase-auth-persist-r101.candidate.mjs';
import {createFirebase as createFirebaseLogin} from './firebase-auth-persist-v3.candidate.mjs';
import {createInitialGate} from './firebase-initial-gate-r101.candidate.mjs';
import {criarCadastro} from './cadastro-access-r101.candidate.mjs';
import {createFinalCandidate} from './worker-session-r101-cadeia.mjs';
import {routeForecast} from './forecast-app-r92b.candidate.mjs';
import {acoesHistoricoRoute} from './acoes-historico-rota-m.mjs';
import cfg from './firebase-config-lab.json';
const vazio={fetch:async()=>new Response(null,{status:404})};
const candidato=createFinalCandidate({original:vazio,authorize:async()=>true});
const previsaoLeitura=routeForecast({authorize:async()=>true});
const fb=env=>createFirebase({apiKey:cfg.apiKey,sessions:sessoesEquipe(env.ACCESS_DB)});
export default acessoSetores(n,{
 identidade:(req,env)=>fb(env).identity(req),
 renovar:(req,env)=>fb(env).renew(req),
 admitido:(id,env)=>createInitialGate(env.ACCESS_DB).admits(id,{strict:true}),
 cadastro:(id,env)=>criarCadastro({db:env.ACCESS_DB,ctx:{access:{getIdentity:async()=>id}}}),
 login:(req,env)=>createFirebaseLogin({apiKey:cfg.apiKey,sessions:sessoesEquipe(env.ACCESS_DB)}).route(req),
 candidato,
 previsao:(req,env)=>req.method==='GET'?previsaoLeitura(req,env):null,
 historicoRota:interno=>acoesHistoricoRoute(interno),
});
