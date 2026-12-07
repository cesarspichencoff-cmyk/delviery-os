// Ações do canal R84 de hoje (07/12, missão final): o que a equipe CONFIRMOU pelo gesto e o caixa executou.
// Fonte: /api/acoes/hoje (mesma porta do dono do canal de ações), só código curto do pedido, tipo, n e resultado —
// nada de cliente. Serve para separar, nas Sacolas, PREVISÃO (mínima/exata) de CONFIRMADO (aviso enviado no chat).
import {regraDeVolumes} from './volumes-academia-v124.js';
const VALIDADE_MS=30_000;
export function confirmadasDe(lista){const m=new Map();for(const x of Array.isArray(lista)?lista:[])if(x&&x.type==='AVISO'&&['SENT','ALREADY_SENT'].includes(x.result)&&/^\d{4}$/.test(x.code)&&Number.isInteger(x.n)&&x.n>=2&&x.n<=9)m.set(x.code,x.n);return m}
export function criarAcoesHoje(render,fetcher=(...a)=>fetch(...a),clock=Date.now){
 let lista=null,em=-Infinity,voo=null,assinatura='';
 async function buscar(){if(voo)return voo;voo=(async()=>{try{const r=await fetcher('/api/acoes/hoje',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});const b=r.ok?await r.json():null;const nova=Array.isArray(b?.acoes)?b.acoes:null;const sig=JSON.stringify(nova);lista=nova;em=clock();if(sig!==assinatura){assinatura=sig;render?.()}}catch{em=clock()}finally{voo=null}})();return voo}
 return {confirmadas(){if(clock()-em>VALIDADE_MS)void buscar();return lista?confirmadasDe(lista):null},invalidar(){em=-Infinity},buscar,get lista(){return lista}};
}
/** Sacolas previstas pela regra da Academia para o aviso (só quando a regra dá 2 ou mais). */
export function sacolasPrevistas(v,code){const xs=(v?.delivery?.orders??[]).filter(o=>o.codigo_curto===code);if(xs.length!==1)return null;let r=null;try{r=regraDeVolumes(xs[0])}catch{return null}const n=r?.group==='MULTIPLE_RULE'?r.minimum:null;return Number.isInteger(n)&&n>=2&&n<=9?n:null}
