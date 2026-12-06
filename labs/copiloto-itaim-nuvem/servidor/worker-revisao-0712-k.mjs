// Entrada da revisão 07/12-k da linhagem tata-delivery-os: a entrada f inteira (Estação R6 + sessão + cadeia), com as
// telas informativas na frente. Rotas da TV: /tv, /tv/a/*, /api/tv/quadro. Todo o resto segue para a f sem mudança.
import f from './worker-revisao-0612-f.mjs';
import {createTVRoute} from './tv-quadro-k.mjs';
import {detailReceiver} from './receiver-lente-20261205.mjs';
import {salaoV120} from './adaptadores-salao-atores-r9.mjs';
import {referenceForToday} from './antecipacao-r29-adapter.candidate.mjs';
const tv=createTVRoute({salaoV120,referenceForToday,readSnapshot:async env=>{const r=await detailReceiver({db:env.ACCESS_DB}).read(true);return r.status===200?await r.json():null;}});
export default {async fetch(request,env,ctx){const t=await tv(request,env);if(t)return t;return f.fetch(request,env,ctx);}};
