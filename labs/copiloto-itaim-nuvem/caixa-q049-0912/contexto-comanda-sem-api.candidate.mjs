import {bancadaReview} from './bancada-review-local.candidate.mjs';
// Shared read-only order context. No new reader, query, provider action or customer text.
import {createHash} from 'node:crypto';
const hex=(x,n)=>typeof x==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(x),code=x=>typeof x==='string'&&/^[0-9A-Za-z]{1,12}$/.test(x);
const ref=x=>createHash('sha256').update('deliveryos-observation|'+x).digest('hex').slice(0,24);
const exact='correspondencia_comprovada',eligible=new Set([exact,'observacao_nao_lida_pela_teknisa','observacao_divergente','complemento_nao_lido_pela_teknisa','relacoes_nao_confirmadas']);
// Q-049 (César, 09/12): a sequência também sai quando a identidade está comprovada e só os complementos não foram lidos
// pela Teknisa; a classe vai junto e a tela avisa à parte. Nenhuma outra classe ganha sequência.
const SUFIXO=new Set([exact,'complemento_nao_lido_pela_teknisa']);
const suffix=x=>/^0001\|01\|[^|]+\|[0-9]*([0-9]{3})$/.exec(x??'')?.[1]??null;
const add=(m,k)=>{if(k!==null&&k!==undefined)m.set(k,(m.get(k)??0)+1)};
export function orderContext(pairs,orders,day,review=null){
 const out=new Map(),codes=new Map(),suffixes=new Map(),keys=new Map(),gestorIds=new Map(),providerCodes=new Map();
 if(!Array.isArray(pairs)||!Array.isArray(orders)||orders.length>250)return out;
 for(const t of orders){if(t?.dia!==day||t.origem!=='DLV_IFO')continue;add(codes,t.codigo_curto);add(suffixes,suffix(t.chave));add(keys,t.chave)}
 for(const p of pairs){add(gestorIds,p?.gestor?.id_interno);add(providerCodes,p?.gestor?.codigo_curto)}
 for(const p of pairs){const g=p?.gestor,t=p?.teknisa;if(!eligible.has(p?.classe)||!g||!t||t.dia!==day||t.origem!=='DLV_IFO'||!hex(t.revisao,64)||t.retido!==false||!code(g.codigo_curto)||g.codigo_curto!==t.codigo_curto||!g.id_interno||keys.get(t.chave)!==1||codes.get(t.codigo_curto)!==1||gestorIds.get(g.id_interno)!==1||providerCodes.get(g.codigo_curto)!==1)continue;
 const k=t.chave+'|'+t.revisao;if(out.has(k))return new Map();
 const s=suffix(t.chave),native=SUFIXO.has(p.classe)&&s!==null&&suffixes.get(s)===1?s:null,hasNotes=Array.isArray(g.itens)&&g.itens.some(i=>typeof i?.observacao==='string'&&i.observacao.trim().length>0),hasOptions=Array.isArray(g.itens)&&g.itens.some(i=>Array.isArray(i?.opcoes)&&i.opcoes.length>0);
 const noteState=['observacao_nao_lida_pela_teknisa','observacao_divergente'].includes(p.classe)?'CHECK_IN_GESTOR':hasNotes?'PRESENT_IN_GESTOR':'NONE_RECORDED_IN_GESTOR_ITEMS';
 out.set(k,{...(review?{bancada_review:bancadaReview(p,{...review,day,codeUnique:true})}:{}),ref:ref(t.chave),revision:t.revisao,native_suffix:native,notes:noteState,options:hasOptions?'PRESENT_IN_GESTOR':'NONE_RECORDED',match:p.classe,printed_sequence:null,action_authorized:false});
 }
 return out;
}