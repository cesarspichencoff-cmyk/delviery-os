import {agora as __agoraLeitura} from './relogio-leitura.js';
import {esc} from "../components/ui.js";
import {planejarCozinha,turnoLocalV112} from "./motor-reposicao-v112.js";
const n=v=>v==null?"—":String(v),clock=t=>new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"}).format(new Date(t));
const POSTOS={combinados:["combinados","duplas"],enrolados:["enrolados"]};
export function projecaoCanais(source,pracas,{agora=__agoraLeitura(),demonstracao=false}={}){
 const m=demonstracao?planejarCozinha(source,{agora}):null;
 const a=m?.pracas?.filter(p=>pracas.includes(p.praca))??[],sum=k=>a.length&&a.every(p=>p[k]!==null)?a.reduce((v,p)=>v+p[k],0):null;
 const rows=(m?.producao??[]).filter(l=>pracas.includes(l.praca));
 const produtos=new Map();
 for(const l of rows){const k=l.praca+"|"+l.sku;if(!produtos.has(k))produtos.set(k,{sku:l.sku,nome:l.produto,praca:l.praca,delivery:sum("delivery")===null?null:0,salao:sum("salao")===null?null:0,total:null});const p=produtos.get(k);p[l.canal]+=l.quantidade;}
 for(const p of produtos.values())p.total=p.delivery!==null&&p.salao!==null?p.delivery+p.salao:null;
 return {delivery:sum("delivery"),salao:sum("salao"),total:sum("total"),estado:m?.estado??"indisponivel",rows,produtos:[...produtos.values()].sort((a,b)=>(b.total??b.delivery??b.salao??0)-(a.total??a.delivery??a.salao??0)||a.nome.localeCompare(b.nome,"pt-BR"))};
}
export function resumoProducaoCanais(source,pracas,opts={}){
 const m=projecaoCanais(source,pracas,opts);
 const almoco=turnoLocalV112(opts.agora??__agoraLeitura())==="almoco";
 return '<section class="pc-strip" data-producao-canais'+(almoco?' data-almoco-compartilhado':'')+'><h3>'+esc(almoco?"Almoço · produção compartilhada":"Produção · canais separados")+'</h3><p>Delivery '+esc(n(m.delivery))+' · Salão '+esc(n(m.salao))+' · Total '+esc(n(m.total))+' unidades comerciais pendentes.</p><small>'+esc(m.estado==="simulacao_integral"?"Cenário V112 independente da janela iFood; não é movimento real.":"Projeção conjunta indisponível. A fila do iFood abaixo é exclusivamente delivery; salão desconhecido.")+'</small></section>';
}
function metric(label,value){return '<div class="st-metric"><span>'+esc(label)+'</span><b>'+esc(n(value))+'</b></div>'}
function cardSalon(r){
 return '<article class="st-salao-card" data-canal="salao" data-atrasado="'+(r.atrasado?"sim":"nao")+'"><header><b>Ref. lab '+esc(r.pedido_ref.slice(-8))+'</b><span>SALÃO</span><strong>'+esc(clock(r.necessario_ate))+'</strong></header><p><b>'+esc(r.quantidade)+'</b> '+esc(r.produto)+'</p>'+(r.atrasado?'<strong class="st-alerta">ATRASADO</strong>':'')+(r.observacao_critica?'<strong class="st-alerta">Conferir observação na comanda</strong>':'')+'</article>';
}
export function renderSushiTV(m,{source,demonstracao=false,agora=__agoraLeitura(),modo="tv",comandaHtml,verificacoes=new Set(),alertas="",foco="",avisoFonte="",previsaoHtml=""}={}){
 const full=modo==="fila",pracas=POSTOS[m.modo]??POSTOS.combinados,p=projecaoCanais(source,pracas,{agora,demonstracao});
 const jantar=turnoLocalV112(agora)==="jantar";
 const d=m.valido?m.comandas??[]:[],s=jantar?[]:p.rows.filter(l=>l.canal==="salao"),dVisible=full?d:d.slice(0,4),sVisible=full?s:s.slice(0,3);
 const path="#/copiloto?unidade=ITAIM&tela=sushi-"+m.modo,scope=!jantar&&p.produtos.length?"Demanda V112 · cenário separado da janela":"Produtos observados · janela delivery";
 const produtos=jantar?(m.produtos??[]).map(i=>({nome:i.nome,delivery:i.quantidade,salao:null,total:null})):p.produtos.length?p.produtos:(m.produtos??[]).map(i=>({nome:i.nome,delivery:i.quantidade,salao:null,total:null}));
 const pr=full?produtos:produtos.slice(0,6);
 const dl=d.filter(c=>!c.ausente).reduce((a,c)=>a+c.itens.reduce((v,i)=>v+(Number.isSafeInteger(i.quantidade)?i.quantidade:0),0),0);
 return '<main class="kds-sushi sushi-tv" data-kds-fonte="'+(m.valido?"observada":"parada")+'" data-kds-versao="'+esc(m.versao??"")+'" data-modo="'+(full?"fila":"tv")+'"><header class="st-top"><div><span class="st-kicker">TATÁ OS · ITAIM · '+(demonstracao?"HOMOLOGAÇÃO":"SOMENTE LEITURA")+'</span><h1>Sushi · '+esc(m.nome??(m.modo==="enrolados"?"Enrolados":"Combinados + Duplas"))+'</h1></div><div class="st-window"><b>'+esc(m.valido?m.janelaTotal:"—")+' / '+esc(m.limite??30)+'</b><small>Comandas '+esc(m.intervalo??'—')+'</small><span>Janela global delivery</span><small>'+esc(m.valido?(m.compartilhada?"Compartilhada":"Local · conferir entre telas"):"Fonte indisponível")+'</small></div></header>'+
 '<div class="st-metrics" data-producao-canais'+(turnoLocalV112(agora)==="almoco"?' data-almoco-compartilhado':'')+'>'+metric("Delivery · V112",p.delivery)+(jantar?metric("Salão · tela própria",null)+metric("Total delivery · janela",m.valido?dl:null):metric("Salão · V112",p.salao)+metric("Total · V112",p.total))+'<div class="st-context"><b>'+esc(turnoLocalV112(agora)==="almoco"?"Almoço · produção compartilhada":"Canais separados")+'</b><span>'+esc(jantar?"Jantar · produção delivery exclusiva":p.estado==="simulacao_integral"?"Delivery "+n(p.delivery)+" · Salão "+n(p.salao)+" · Total "+n(p.total)+" unidades comerciais · cenário independente":"Projeção conjunta indisponível · não é zero")+'</span></div></div>'+
 (!m.valido?'<p class="st-alerta" role="alert">'+esc(m.motivo??"Leitura indisponível")+'</p>':'')+avisoFonte+alertas+
 '<div class="st-body"><section class="st-delivery"><header class="st-section-head"><div><span class="st-kicker">DELIVERY · JANELA ORIGINAL</span><h2>Comandas</h2></div><b>'+esc(d.length)+'</b></header><p class="st-note">'+esc(m.valido?dl+" unidades observadas · "+m.atrasoAlto+" atrasadas · "+m.foraDaJanela+" além da janela":"Leitura indisponível")+'</p>'+(full?foco+previsaoHtml:"")+
 '<div class="st-cards">'+dVisible.map(c=>comandaHtml(c,verificacoes.has(c.id),{compacta:!full})).join("")+(!dVisible.length?'<p class="st-note">Sem comandas visíveis nesta leitura.</p>':'')+'</div>'+(d.length>dVisible.length?'<p class="st-more">+'+esc(d.length-dVisible.length)+' comandas na fila completa</p>':'')+'</section>'+
 (jantar?'<section class="st-salao"><p class="st-note">Salão em tela própria no jantar. <a href="#/copiloto?unidade=ITAIM&menu=salao&salao_view=producao">Abrir Salão</a></p>':'<section class="st-salao"><header class="st-section-head"><div><span class="st-kicker">SALÃO · FONTE INDEPENDENTE</span><h2>Comandas</h2></div><b>'+esc(p.salao===null?"—":new Set(s.map(r=>r.pedido_ref)).size)+'</b></header><p class="st-note">'+esc(p.salao===null?"Reader salão ainda não homologado.":"Simulação · fora da janela compartilhada de delivery.")+'</p><div class="st-salao-list">'+sVisible.map(cardSalon).join("")+'</div>'+(s.length>sVisible.length?'<p class="st-more">+'+esc(s.length-sVisible.length)+' linhas na fila completa</p>':''))+
 '<section class="st-products"><h2>Quantidade por produto</h2><p class="st-note">'+esc(scope)+'</p><div class="st-matrix"><span>Produto</span><span>Delivery</span><span>Salão</span><span>Total</span>'+pr.map(i=>'<strong>'+esc(i.nome)+'</strong><b>'+esc(n(i.delivery))+'</b><b>'+esc(n(i.salao))+'</b><b>'+esc(n(i.total))+'</b>').join("")+'</div>'+(produtos.length>pr.length?'<p class="st-more">+'+esc(produtos.length-pr.length)+' produtos na fila completa</p>':'')+'</section></section></div>'+
 '<footer class="st-footer"><a href="'+esc(path+(full?"":"&modo=fila"))+'">'+(full?"Voltar à TV":"Fila completa · comandas e produtos")+'</a><a href="#/copiloto?unidade=ITAIM&menu=mapa">Agora</a><a href="#/copiloto?unidade=ITAIM&tela=sushi-'+(m.modo==="enrolados"?"combinados":"enrolados")+'">Trocar posto</a><small>Atualização 15 s · — desconhecido · sem ação automática</small></footer></main>';
}
