// Entrada da revisão 07/12-q: a p inteira + a saúde do caixa na Gerência (saude-caixa-q.mjs). Mesma identidade, mesma lista
// de admitidos e mesmo cadastro da p; a ingestão usa a MESMA chave pública da ponte do caixa. Nenhum segredo ou binding novo.
import p from './worker-revisao-0712-p.mjs';
import o from './worker-revisao-0712-o.mjs';
import {saudeCaixa,lojaD1} from './saude-caixa-q.mjs';
import {perfilComAviso} from './acoes-setores-p.mjs';
import {sessoesEquipe} from './sessoes-equipe-o.mjs';
import {createFirebase} from './firebase-auth-persist-r101.candidate.mjs';
import {createInitialGate} from './firebase-initial-gate-r101.candidate.mjs';
import {criarCadastro} from './cadastro-access-r101.candidate.mjs';
import cfg from './firebase-config-lab.json';
const fb=env=>createFirebase({apiKey:cfg.apiKey,sessions:sessoesEquipe(env.ACCESS_DB)});
export default saudeCaixa(p,{
 chave:async env=>{const k=env.READER_BRIDGE_PUBLIC_KEY;if(!/^[a-f0-9]{64}$/.test(k??''))return null;return crypto.subtle.importKey('raw',Uint8Array.from(k.match(/../g),x=>parseInt(x,16)),{name:'Ed25519'},false,['verify'])},
 loja:env=>lojaD1(env.ACCESS_DB),
 // A porta do dono é a mesma das TVs: o canal de ações da o (antes da camada da p, que abre o canal ao aviso da equipe).
 dono:async(req,env,ctx)=>{const u=new URL(req.url);const r=await o.fetch(new Request(u.origin+'/api/actions/capability',{method:'GET',headers:req.headers}),env,ctx);await r.body?.cancel();return r.status===200},
 gerenteIndividual:async(req,env)=>{const id=await fb(env).identity(req);if(!id||await createInitialGate(env.ACCESS_DB).admits(id,{strict:true}))return false;
  const conta=(await criarCadastro({db:env.ACCESS_DB,ctx:{access:{getIdentity:async()=>id}}}).identity({strict:true}))?.account??null;return perfilComAviso(conta)==='gerencia'},
});
