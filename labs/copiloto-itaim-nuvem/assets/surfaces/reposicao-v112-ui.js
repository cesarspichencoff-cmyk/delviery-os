import {esc} from "../components/ui.js";
import {planejarCozinha,turnoLocalV112} from "./motor-reposicao-v112.js";
const labels={hot:"Hot Roll",ebiten:"Ebiten",skin:"Skin",shiso:"Shiso"},n=v=>v===null||v===undefined?"—":String(v);
const clock=iso=>new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"}).format(new Date(iso));
const ptext=(p)=>esc(p.acao);
export function telaReposicaoV112(source,agora=Date.now()){
 const m=planejarCozinha(source,{agora});if(m.estado==="indisponivel")return "";
 return '<main class="kds-sushi" data-cozinha-v112="'+esc(m.estado)+'"><h2>Cozinha · lotes e reposição</h2><p>SIMULAÇÃO · receitas, quantidades físicas e prazos fictícios. Não executar na operação.</p><div class="kds-sushi__corpo"><section class="kds-sushi__cards">'+m.componentes.map(p=>'<article class="turno-pergunta" data-componente="'+esc(p.id)+'"><h3>'+esc(labels[p.id])+'</h3><p><strong>'+esc(n(p.total))+'</strong> necessários · '+esc(p.unidade??"unidade a validar")+'</p><p>Delivery '+esc(n(p.delivery))+' · Salão '+esc(n(p.salao))+'</p><p>Disponível '+esc(n(p.disponivel))+' · Em preparo '+esc(n(p.em_preparo))+' · Descoberto '+esc(n(p.descoberto))+'</p><p><strong>'+ptext(p)+'</strong>'+(p.lote!==null?' · '+esc(n(p.lote))+' '+esc(p.unidade):'')+'</p><p>'+(p.previsao?'Demanda adicional estimada '+esc(clock(p.previsao.inicio)+'–'+clock(p.previsao.fim))+': '+esc(n(p.previsao.total))+' · Delivery '+esc(n(p.previsao.delivery))+' / Salão '+esc(n(p.previsao.salao)):'Próxima hora: sem previsão válida')+'</p></article>').join("")+'</section><aside class="kds-sushi__demanda"><h2>Demais pratos · prazo</h2>'+m.outros.map(p=>'<article><strong>'+esc(clock(p.necessario_ate)+' · '+p.canal)+'</strong><p>'+esc(p.quantidade+' × '+p.sku)+(p.observacao_critica?' · conferir observação':'')+'</p></article>').join("")+'</aside></div><p>O saldo é livre de reservas; lotes não são ordens de produção. Previsão não entra na demanda confirmada.</p></main>'
}
export function resumoAlmocoV112(source,pracas,agora=Date.now()){
 if(turnoLocalV112(agora)!=="almoco")return "";
 const m=planejarCozinha(source,{agora}),a=m.pracas.filter(p=>pracas.includes(p.praca)),sum=k=>a.length&&a.every(p=>p[k]!==null)?a.reduce((v,p)=>v+p[k],0):null;
 return '<section class="turno-pergunta" data-almoco-compartilhado><h3>Almoço · produção compartilhada</h3><p>Delivery '+esc(n(sum("delivery")))+' · Salão '+esc(n(sum("salao")))+' · Total '+esc(n(sum("total")))+' unidades comerciais pendentes.</p><p>'+(m.estado==="simulacao_integral"?'Simulação · fonte conjunta de laboratório. Não altera a fila original de Sushi.':'Salão ao vivo não validado; fila delivery original preservada. Não interpretar ausência como zero.')+'</p></section>'
}
export function resumoSalaoAoVivoV112(source,agora=Date.now()){
 const m=planejarCozinha(source,{agora}),a=m.pracas;
 if(!a.length||a.some(p=>p.salao===null))return '<p data-salao-live="indisponivel">Salão ao vivo: aguardando fonte validada.</p>';
 return '<section data-salao-live="simulacao"><h4>Salão agora · simulação</h4><p>'+esc(a.reduce((v,p)=>v+p.salao,0))+' unidades comerciais pendentes no cenário. Não é fechamento nem quantidade vendida.</p><ul>'+a.filter(p=>p.salao>0).map(p=>'<li>'+esc(p.praca+' · '+p.salao)+'</li>').join("")+'</ul></section>'
}
