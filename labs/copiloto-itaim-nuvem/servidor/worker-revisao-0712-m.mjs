// Entrada da revisão 07/12-m: a l inteira + as leituras de ações de hoje e do histórico de desempenho (acoes-historico-rota-m.mjs).
import l from './worker-revisao-0712-l.mjs';
import {acoesHistoricoRoute} from './acoes-historico-rota-m.mjs';
const rota=acoesHistoricoRoute(l);
export default {async fetch(request,env,ctx){const r=await rota(request,env,ctx);if(r)return r;return l.fetch(request,env,ctx)}};
