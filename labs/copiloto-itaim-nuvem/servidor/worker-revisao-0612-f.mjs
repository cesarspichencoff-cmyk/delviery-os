// Entrada única da linhagem tata-delivery-os (revisão 06/12-f): Estação Tatá R6 + revisão e + cadeia de releitura.
import app from './worker-session-r101-cadeia.mjs';
import {retryNavigation} from './agora-reconexao-r2-20261205.mjs';
import {detailReceiver} from './receiver-lente-20261205.mjs';
import {salaoV120} from './adaptadores-salao-atores-r9.mjs';
import {validGestorStatus} from './gestor-status-native.contract.mjs';
import {validProduction} from './production-tv-contract-r74.candidate.mjs';
import {createStationRoute} from './station-operational-r6-20261205.mjs';
const station=createStationRoute({salaoV120,validGestorStatus,validProduction,readSnapshot:async env=>{const r=await detailReceiver({db:env.ACCESS_DB}).read(true);return r.status===200?await r.json():null;}});
export default {async fetch(request,env,ctx){const s=await station(request,env);if(s)return s;return retryNavigation(request,await app.fetch(request,env,ctx));}};
