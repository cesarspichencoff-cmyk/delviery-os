// Entrada da revisão 07/12-l: a k inteira + a rota da Gerência com os links das TVs (gerencia-tvs-rota-l.mjs).
import k from './worker-revisao-0712-k.mjs';
import {gerenciaTVsRoute} from './gerencia-tvs-rota-l.mjs';
const gerencia=gerenciaTVsRoute(k);
export default {async fetch(request,env,ctx){const g=await gerencia(request,env,ctx);if(g)return g;return k.fetch(request,env,ctx)}};
