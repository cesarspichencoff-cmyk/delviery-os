import {agora as __agoraLeitura} from '../relogio-leitura.js';
import {nativeVM} from './tv-suite.js';
import {validMotoboys} from './motoboys/motoboys-tv-contract.js';
const stations={'sushi-combinados':['combinados','duplas'],'sushi-enrolados':['enrolados'],cozinha:['cozinha_quentes'],'boqueta-quentes':['cozinha_quentes','enrolados_quentes'],'sushi-quentes':['enrolados_quentes'],boqueta:['montagem_outros'],bar:['bar_bebidas']};
export function prioridadeMotoboy(v,mode,now=__agoraLeitura()){
 const o=nativeVM(v,now),m=v?.motoboys_tv,keys=stations[mode]??(['combinados','duplas','enrolados','cozinha_quentes','enrolados_quentes','bar_bebidas','montagem_outros'].includes(mode)?[mode]:null);if(!o||!keys||!validMotoboys(m,v.observed_at,now)||m.source_at!==v.production_tv.source_at)return {state:'UNAVAILABLE',priority:null};
 const visible=new Set(o.coordenacao_kds.janela.filter(s=>!s.ausente).map(s=>s.chave)),counts=new Map(),byCode=new Map(m.rows.map(r=>[r.codigo,r])),items=new Map();
 for(const p of o.pedidos)counts.set(p.codigo,(counts.get(p.codigo)??0)+1);
 for(const g of o.previa_por_praca.grupos)if(keys.includes(g.praca))for(const i of g.itens){const a=items.get(i.chave_gestor)??[];a.push(i);items.set(i.chave_gestor,a)}
 const candidates=[];let unknown=0;
 for(const p of o.pedidos){if(!visible.has(p.chave_gestor)||counts.get(p.codigo)!==1||p.entregador?.situacao!=='na loja'||!items.has(p.chave_gestor))continue;const r=byCode.get(p.codigo);if(!r||r.etapa!=='em preparo')continue;if(r.ha_min===null){unknown++;continue}candidates.push({sequence:p.teknisa.sequencia,code:p.codigo,wait:Math.min(1440,r.ha_min+Math.floor(Math.max(0,now-m.source_at)/60000)),observedWait:r.ha_min,passed:p.preparo.passou_min,remaining:p.preparo.faltam_min,items:items.get(p.chave_gestor).map(i=>({name:i.produto,qty:i.quantidade})),authority:false})}
 candidates.sort((a,b)=>b.observedWait-a.observedWait||(b.passed??-1)-(a.passed??-1)||(a.remaining??Infinity)-(b.remaining??Infinity)||a.code.localeCompare(b.code));
 return {state:candidates.length?'OBSERVED':unknown?'WAIT_UNKNOWN':'NO_MATCH',priority:candidates[0]??null,unknownWait:unknown}
}
