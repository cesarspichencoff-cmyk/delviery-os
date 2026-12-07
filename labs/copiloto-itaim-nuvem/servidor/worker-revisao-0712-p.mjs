// Entrada da revisão 07/12-p: a o inteira + o aviso de sacolas pelas contas da equipe (acoes-setores-p.mjs).
// Mesma identidade, mesma lista de admitidos e mesmo cadastro da o; mesmo armazenamento e mesma chave de ligação
// (APP_R84_ENABLE) do canal R84 da n. Nenhum segredo, tabela ou binding novo.
import o from './worker-revisao-0712-o.mjs';
import {acoesSetores} from './acoes-setores-p.mjs';
import {sessoesEquipe} from './sessoes-equipe-o.mjs';
import {createFirebase} from './firebase-auth-persist-r101.candidate.mjs';
import {createInitialGate} from './firebase-initial-gate-r101.candidate.mjs';
import {criarCadastro} from './cadastro-access-r101.candidate.mjs';
import {createActionStore} from './actions-app-r84-store.candidate.mjs';
import cfg from './firebase-config-lab.json';
const fb=env=>createFirebase({apiKey:cfg.apiKey,sessions:sessoesEquipe(env.ACCESS_DB)});
export default acoesSetores(o,{
 identidade:(req,env)=>fb(env).identity(req),
 admitido:(id,env)=>createInitialGate(env.ACCESS_DB).admits(id,{strict:true}),
 cadastro:(id,env)=>criarCadastro({db:env.ACCESS_DB,ctx:{access:{getIdentity:async()=>id}}}),
 store:env=>createActionStore(env.ACCESS_DB),
 habilitado:env=>env.APP_R84_ENABLE==='true',
});
