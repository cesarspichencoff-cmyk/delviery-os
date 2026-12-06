import {agora as __agoraLeitura} from './relogio-leitura.js';
// Exact catalog SKU; historical reference plus seven manager-confirmed stations. No physical action authority.
import {esc} from "../components/ui.js";
import {observarRestaurante} from "./observacao-restaurante.js";
import {paginaObservada} from "./tv-rotacao.js";
const catalog=new Map([["9100000000","EBI SPICY"],["9100001000","SHIMEJI"],["9100002000","NASU NO MISSO"],["9100003000","GUIOZA"],["9100004000","SHITAKE"],["9100005000","SHIMEJI E SHITAKE"],["9100008000","EDAMAME"],["9100009000","GUIOZA DE CAMARAO"],["9100010000","TEMPURA DE MILHO"],["9650000000","BEEF COM NIRA"],["9650002000","SALMAO GRELHADO"],["9650003000","BLACK COD NO MISSO"],["9650004000","KATSUDON"],["9650005000","YAKISOBA DE MIGNON"],["9650006000","YAKISOBA DE FRANGO"],["9650007000","YAKISOBA MISTO"],["9650008000","YAKISOBA DE LEGUMES"],["9650009000","YAKISOBA DE FRUTOS DO MAR"],["9650010000","SPICY LAMEN"],["9650011000","TOKYO LAMEN"],["9650012000","FRANGO TERIYAKI"],["9650013000","TEMPURA DE CAMARAO"],["9650014000","TEMPURA MISTO"],["9650015000","TEMPURA DE VEGETAIS"],["9650016000","TEPPANYAKI DE ANCHOVA"],["9650016500","TEPPANYAKI DE FRANGO"],["9650017000","TEPPANYAKI DE FILE MIGNON"],["9650017100","TEPPANYAKI DE LULA E NIRA"],["9650018000","GYUKATSU"],["9650018100","TEPPANYAKI DE CAMARAO"],["9650019100","TONKATSU"],["9650019200","CHICKENKATSU"],["9750002000","MISSOSHIRO"],["9800000000","FISHKATSU KIDS"]]);
const normalize=s=>typeof s==="string"&&/^[0-9A-Z.]{1,24}$/.test(s)?s.replaceAll(".",""):null;
export function kitchenSalonRows(s,now=__agoraLeitura()){
 const v=observarRestaurante(s,null,{agora:now});
 if(!v.salon)return {available:false,rows:[],units:null};
 const rows=s.linhas.filter(x=>catalog.has(normalize(x.sku))&&x.praca==="Não mapeada").map(x=>({name:catalog.get(normalize(x.sku)),mesa:x.mesa,quantity:x.quantidade,at:Number.isFinite(x.lancado)&&x.lancado<=now?x.lancado:null}));
 return {available:true,rows,units:rows.reduce((a,x)=>a+x.quantity,0)};
}
export function kitchenSalonView(s,mode,now=__agoraLeitura()){
 const m=kitchenSalonRows(s,now),page=paginaObservada(m.rows,{agora:now,limite:6,clock:i=>i.at}),rows=mode==="fila"?m.rows:page.rows;
 return '<section class="ct-salon-reference" data-kitchen-salon-reference><header class="ct-heading"><h2>Salão · pratos da cozinha</h2><b>'+esc(m.available?m.units:"—")+'</b></header><p class="ct-fila-note">Produtos lançados no salão.</p>'+(!m.available?'<p>Sem leitura atual do Salão.</p>':!rows.length?'<p>Sem produtos identificados.</p>':'<div class="ct-fila-list">'+rows.map(x=>'<article class="ct-order" data-kitchen-salon-item><div class="ct-order-meta"><b>Mesa '+esc(x.mesa)+'</b><span>SALÃO</span><strong>'+esc(x.at===null?"Horário a conferir":Math.floor((now-x.at)/60000)+" min desde lançamento")+'</strong></div><div class="ct-order-item"><b>'+esc(x.quantity)+'</b><span>'+esc(x.name)+'</span></div></article>').join("")+'</div>')+(mode!=="fila"&&m.rows.length>rows.length?'<p class="ct-more">Página '+esc(page.pagina)+'/'+esc(page.paginas)+' · '+esc(m.rows.length-rows.length)+' linhas adicionais</p>':'')+'</section>';
}
