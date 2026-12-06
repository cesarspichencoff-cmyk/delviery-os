import {agora as __agoraLeitura} from './relogio-leitura.js';
import {orderIdentity} from './order-identity-r60.js';
import {esc} from "../components/ui.js";
import {GRUPOS_COZINHA,grupoComercialCozinha} from "./grupos-cozinha-v112.js";
import {planejarCozinha} from "./motor-reposicao-v112.js";
import {paginaObservada} from "./tv-rotacao.js";
const n=v=>v==null?"—":String(v), norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
const clock=iso=>new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"}).format(new Date(iso));
const safeRef=v=>typeof v==="string"&&/^[a-z0-9]{1,12}$/i.test(v)?v:null;
const byName=new Map(GRUPOS_COZINHA.flatMap(g=>g.itens.map(i=>[norm(i.nome),i.sku])));
byName.set("hot roll tata","9.50.00.080.00");byName.set("tuna shisso tartar","9.10.05.060.00");
function leituraFixture(o,resolve,demonstracao,observed=false){
 const grupos=GRUPOS_COZINHA.map(g=>({...g,itens:g.itens.map(i=>({...i,delivery:null,salao:null,total:null}))})),outros=[],seen=new Set();
 const ok=(demonstracao||observed)&&o?.disponivel===true&&o.leitura_velha===false&&o.conferencia_ativa===true&&Array.isArray(o.previa_por_praca?.grupos);
 if(ok)for(const g of o.previa_por_praca.grupos)for(const i of g.itens??[]){
  if(i.etapa!=="em preparo"||!Number.isSafeInteger(i.quantidade)||i.quantidade<=0)continue;
  const p=resolve(o,i.chave_gestor);if(!p||p.etapa!=="em preparo")continue;
  const code=grupoComercialCozinha(i.codigo_produto)?i.codigo_produto:(!i.codigo_produto?byName.get(norm(i.produto)):null);
  const item=grupos.flatMap(g=>g.itens).find(s=>s.sku===code);
  if(item)item.delivery=(item.delivery??0)+i.quantidade;
  // Final dishes in the kitchen remain in the order queue even if they need a shared component.
  if(g.praca==="cozinha_quentes"||(g.praca==="enrolados_quentes"&&!item)){
   outros.push({canal:"delivery",praca:g.praca,produto:i.produto,quantidade:i.quantidade,pedido_ref:i.chave_gestor,referencia:safeRef(p.teknisa?.sequencia),ifood:safeRef(p.codigo),necessario_ate:null,idade:Number.isFinite(p.minutos)?p.minutos:null,observacao_critica:i.conferir_observacao===true||Boolean(i.observacoes?.length),atrasado:null})
  }
 }
 outros.sort((a,b)=>(b.idade??-1)-(a.idade??-1));
 return {estado:ok?"simulacao_parcial":"indisponivel",grupos_comerciais:grupos,componentes:[],outros,cobertura_cozinha:ok&&o.previa_por_praca.grupos.some(g=>g.praca==="cozinha_quentes")};
}
function total(g,k){return g.itens.every(i=>i[k]!=null)?g.itens.reduce((v,i)=>v+i[k],0):null}
function card(g,p){
 const commercial=total(g,"total"),hasAny=g.itens.some(i=>i.delivery!=null||i.salao!=null);
 const action=p?.acao??"Aguardando saldo e parâmetros";
 return '<article class="ct-card" data-componente="'+esc(g.id)+'"><header><h2>'+esc(g.nome)+'</h2><div class="ct-total"><b>'+esc(n(commercial))+'</b><small>unidades comerciais*</small></div></header><div class="ct-matrix"><span>Produto</span><span>Delivery</span><span>Salão</span><span>Total</span>'+g.itens.map(i=>'<strong>'+esc(i.nome)+'</strong><b>'+esc(n(i.delivery))+'</b><b>'+esc(n(i.salao))+'</b><b>'+esc(n(i.total))+'</b>').join("")+'</div><div class="ct-saldo"><span>Necessidade física <b>'+esc(n(p?.total))+'</b></span><span>Disponível <b>'+esc(n(p?.disponivel))+'</b></span><span>Em preparo <b>'+esc(n(p?.em_preparo))+'</b></span><span>Faltam <b>'+esc(n(p?.descoberto))+'</b></span></div><div class="ct-action" data-risco="'+(p?.lote!=null?"sugestao":p?.acao?.includes("Prazo em risco")?"atraso":"neutro")+'"><b>'+esc(action)+'</b>'+(p?.lote!=null?'<strong> · '+esc(p.lote+" "+p.unidade)+'</strong>':'')+'</div><div class="ct-next">'+(p?.previsao?'Próxima hora '+esc(clock(p.previsao.inicio)+'–'+clock(p.previsao.fim))+' · <b>'+esc(n(p.previsao.total))+'</b> '+esc(p.unidade??"")+' · D '+esc(n(p.previsao.delivery))+' / S '+esc(n(p.previsao.salao)):'Próxima hora · sem previsão válida')+'</div>'+(!hasAny?'<small class="ct-coverage">Sem leitura comercial confirmada</small>':'')+'</article>';
}
function fila(m,modo,agora,salonKitchen=''){
 const all=(m.outros??[]).filter(i=>i.praca!=="enrolados_quentes"),page=paginaObservada(all,{agora,limite:8,clock:i=>Number.isFinite(i.idade)?-i.idade:null}),rows=modo==="fila"?all:page.rows,remaining=all.length-rows.length;
 return '<section class="ct-fila" data-fila-cozinha><header><div><span class="ct-kicker">COMANDAS · CONTROLE INDIVIDUAL</span><h2>Pratos da cozinha</h2></div><b class="ct-fila-total">'+esc(m.cobertura_cozinha===false?'—':all.length)+'</b></header><p class="ct-fila-note">'+(m.estado==="simulacao_integral"?"Ordem por prazo · linhas pendentes":"Prévia parcial · verificar fonte")+'</p><div class="ct-fila-list">'+rows.map((i,j)=>'<article class="ct-order" data-atrasado="'+(i.atrasado===true?"sim":"nao")+'"><div class="ct-order-meta"><b>'+esc(orderIdentity({sequence:i.referencia,ifood:i.ifood}))+'</b><span>'+esc(i.canal==="salao"?"SALÃO":"DELIVERY")+'</span><strong>'+esc(i.necessario_ate?clock(i.necessario_ate):i.idade!=null?i.idade+" min":"Prazo a conferir")+'</strong></div><div class="ct-order-item"><b>'+esc(i.quantidade)+'</b><span>'+esc(i.produto??i.sku)+'</span></div>'+(i.atrasado===true?'<strong class="ct-alerta">ATRASADO</strong>':'')+(i.observacao_critica?'<strong class="ct-alerta">Conferir observação na comanda</strong>':'')+'</article>').join("")+(!rows.length?'<p>Sem linhas visíveis nesta leitura; cobertura deve ser conferida.</p>':'')+'</div>'+(remaining?'<p class="ct-more">+'+esc(remaining)+' linhas adicionais · página '+esc(page.pagina)+'/'+esc(page.paginas)+' · alternância na atualização</p>':'')+((m.outros??[]).some(i=>i.praca==='enrolados_quentes')?'<p><a href="#/copiloto?unidade=ITAIM&tela=boqueta-quentes">Consultar outros itens de Sushi Quentes</a></p>':'')+'<a class="ct-link" href="#/copiloto?unidade=ITAIM&tela=cozinha-v112'+(modo==="fila"?'':'&modo=fila')+'">'+(modo==="fila"?'Voltar ao painel integrado':'Abrir fila completa')+'</a>'+salonKitchen+'</section>';
}
export function telaCozinhaTV(o,resolve,{demonstracao=false,observed=false,source=null,modo="tv",agora=__agoraLeitura(),termometro=null,salonKitchen=''}={}){
 const model=demonstracao?planejarCozinha(source,{agora}):null;
 const m=model&&model.estado!=="indisponivel"?model:leituraFixture(o,resolve,demonstracao,observed);if(observed&&!demonstracao&&m.estado==="simulacao_parcial")m.estado="observado_parcial";
 const groups=m.grupos_comerciais??GRUPOS_COZINHA;
 const isFull=modo==="fila";
 return '<main class="cozinha-tv" data-cozinha-v112="'+esc(m.estado)+'" data-modo="'+(isFull?"fila":"tv")+'"><header class="ct-topo"><div><span class="ct-kicker">TATÁ OS · ITAIM</span><h1>Cozinha</h1></div><div class="ct-topo-info"><strong>'+esc(clock(agora))+'</strong><span>'+esc(demonstracao?"HOMOLOGAÇÃO · SIMULAÇÃO":m.estado==="observado_parcial"?"DELIVERY · LEITURA PARCIAL":"FONTE NÃO HOMOLOGADA")+'</span></div></header><div class="ct-body">'+'<!-- produção própria primeiro -->'+fila(m,modo,agora,salonKitchen)+(isFull?"":termometro??'<section class="ct-grupos"><div class="ct-heading"><h2>Reposição por produto</h2><span>Delivery + Salão</span></div><div class="ct-grid">'+groups.map(g=>card(g,m.componentes.find(c=>c.id===g.id))).join("")+'</div></section>')+'</div><footer class="ct-footer">* Unidades comerciais, não peças. Saldo e lotes exigem medição física. — significa desconhecido. Nenhuma ação automática. <a href="#/copiloto?unidade=ITAIM&amp;menu=mapa">Voltar ao Agora</a></footer></main>';
}
