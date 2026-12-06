import {agora as __agoraLeitura} from './relogio-leitura.js';
// Pure pagination driven by the existing 15s refresh. Pin the earliest known observation, not an inferred urgent order.
export function paginaObservada(rows,{agora=__agoraLeitura(),limite=4,clock=()=>null}={}){
 const all=[...rows].map((r,i)=>({r,i,t:clock(r)})).sort((a,b)=>(Number.isFinite(a.t)?a.t:Infinity)-(Number.isFinite(b.t)?b.t:Infinity)||a.i-b.i).map(x=>x.r);
 if(!Number.isFinite(agora)||!Number.isSafeInteger(limite)||limite<2)throw Error("INVALID_PAGINATION");
 if(all.length<=limite)return {rows:all,pagina:1,paginas:1,adicionais:0,pinned:false};
 const rest=all.slice(1),size=limite-1,paginas=Math.ceil(rest.length/size),index=((Math.floor(agora/15000)%paginas)+paginas)%paginas;
 return {rows:[all[0],...rest.slice(index*size,(index+1)*size)],pagina:index+1,paginas,adicionais:all.length-1-Math.min(size,rest.length-index*size),pinned:true};
}