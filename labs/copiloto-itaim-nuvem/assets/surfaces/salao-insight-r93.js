import {esc} from '../components/ui.js';
import {salonProduct} from './salon-product-display.js';
const e=esc,mins=(t,n)=>Number.isFinite(t)&&t>0&&t<=n?Math.floor((n-t)/60000):null,short=m=>m===null?'—':m>=60?Math.floor(m/60)+'h'+String(m%60).padStart(2,'0'):m+'m',seller=(s,a)=>a?.valid?a.sessions.get(s?.ref)?.seller??null:null;
export function tableSignals(s,now){
 if(!s)return [];
 const opened=mins(s.abertura,now),last=mins(s.last,now),out=[],seen=new Map(),ids=new Set();
 let repeated=null,duplicateRef=false;
 for(const i of s.rows??[]){
  if(i.item_ref){if(ids.has(i.item_ref))duplicateRef=true;ids.add(i.item_ref)}
  if(!i.sku||!i.item_ref||!Number.isFinite(i.lancado)||i.lancado<s.abertura||i.lancado>now||!Number.isFinite(i.quantidade))continue;
  const key=JSON.stringify([i.sku,i.lancado,i.quantidade,i.comanda_ref??null]);
  if(seen.has(key)&&seen.get(key)!==i.item_ref)repeated??=salonProduct(i);else seen.set(key,i.item_ref);
 }
 if(duplicateRef)out.push({kind:'data',reason:'Registro de item repetido na leitura.',advice:'Confira a comanda original antes de considerar a quantidade.'});
 else if(repeated)out.push({kind:'item',reason:'Lançamentos idênticos de '+repeated+' no mesmo horário.',advice:'Confirme se foram pedidos separados ou uma duplicidade. Não estorne automaticamente.'});
 if(s.unknownTimes>0)out.push({kind:'data',reason:'Há lançamento sem horário confirmado.',advice:'Confira a comanda; o intervalo real pode ser menor.'});
 if(!s.rows?.length&&opened!==null&&opened>=10)out.push({kind:'service',reason:'Mesa aberta há '+opened+' min, sem lançamento nesta leitura.',advice:'Confirme se o primeiro pedido já foi anotado.'});
 else if(last!==null&&last>=25&&!s.unknownTimes)out.push({kind:'service',reason:'Último lançamento há '+last+' min.',advice:'Passe na mesa e verifique se desejam pedir mais alguma coisa ou solicitar a conta.'});
 return out;
}
export function mapTableR93(a,s,now,actors){
 const c=s?{fill:'#39745d',stroke:'#d1e4d7',ink:'#fffaf0'}:{fill:'#e3dbcc',stroke:'#9b917f',ink:'#413d35'},stay=s?mins(s.abertura,now):null,last=s?mins(s.last,now):null,person=seller(s,actors),signals=tableSignals(s,now),compact=a.h<78,people=s?.pessoas??'—',nick=person?(person.length>Math.floor(a.w/9)?person.slice(0,Math.max(2,Math.floor(a.w/9)-1))+'…':person):'—';
 const label='Mesa '+a.n+' · '+(s?'Atendimento registrado · '+people+' pessoas · abertura '+short(stay)+' · vendedor '+(person??'não identificado')+' · último lançamento '+short(last)+(signals.length?' · conferir: '+signals[0].reason:''):'Sem confirmação');
 const txt=(y,size,value,extra='')=>'<text x="'+a.x+'" y="'+y+'" text-anchor="middle" fill="'+c.ink+'" font-size="'+size+'" '+extra+'>'+e(value)+'</text>';
 const main=s?(compact?txt(a.y-2,13,a.n+'·'+people+'p','font-weight="700"')+txt(a.y+12,11,nick)+ '<text x="'+a.x+'" y="'+(a.y+a.h/2+13)+'" text-anchor="middle" fill="#233b31" font-size="12" font-weight="700">'+e(short(stay)+' · '+short(last))+'</text>':txt(a.y-22,18,a.n+' · '+people+'p','font-weight="700"')+txt(a.y-4,14,nick)+txt(a.y+13,15,'T '+short(stay),'data-table-stay="'+a.n+'"')+txt(a.y+30,14,'Ú '+short(last))):txt(a.y+8,a.h<=46?23:29,a.n,'font-weight="700"');
 return '<a href="#/copiloto?unidade=ITAIM&amp;menu=salao&amp;salao_view=mesa&amp;mesa='+a.n+'" aria-label="'+e(label)+'"><g data-mesa="'+a.n+'" data-estado="'+(s?'abertura_candidata':'desconhecido')+'" data-x="'+a.x+'" data-y="'+a.y+'"><title>'+e(label)+'</title>'+(Array.isArray(a.alvo)&&a.alvo[0]>=a.w&&a.alvo[1]>=a.h?'<rect class="salon-hit" x="'+(a.x-a.alvo[0]/2)+'" y="'+(a.y-a.alvo[1]/2)+'" width="'+a.alvo[0]+'" height="'+a.alvo[1]+'" fill="transparent" pointer-events="all"/>':'')+'<rect x="'+(a.x-a.w/2)+'" y="'+(a.y-a.h/2)+'" width="'+a.w+'" height="'+a.h+'" rx="'+(a.tipo==='balcao'?17:10)+'" fill="'+c.fill+'" stroke="'+c.stroke+'" stroke-width="2.5"/>'+main+(signals.length?'<circle cx="'+(a.x+a.w/2-7)+'" cy="'+(a.y-a.h/2+7)+'" r="4.5" fill="#f2c06d" stroke="#44341c" stroke-width="1"/>':'')+'</g></a>';
}
export function tableAdviceR93(s,actors,now){
 if(!s)return '';const signals=tableSignals(s,now),p=seller(s,actors);
 return '<section class="salon-table-card">'+(p?'':'<small>Garçom não identificado na leitura.</small>')+''+(signals.length?'<h4>Vale conferir</h4>'+signals.map(x=>'<p><strong>'+e(x.reason)+'</strong><br>'+e(x.advice)+'</p>').join('')+'<small>Sugestões baseadas nos registros; lançamento não comprova serviço.</small>':'<p><small>Nenhum sinal específico nesta leitura parcial.</small></p>')+'</section>';
}
export function resultsR93(r){
 const metric=(name,value)=>'<div><small>'+e(name)+'</small><b>'+e(Number.isFinite(value)?value:'—')+'</b></div>';
 return '<section class="salon-table-card"><h3>Mesas abertas agora</h3><div class="sv-metrics">'+metric('Mesas observadas',r?.mesas?.length)+metric('Pessoas registradas',r?.pessoas)+metric('Unidades observadas',r?.unidades)+'</div><small>Só as mesas abertas neste instante. O total do dia está em “Hoje até agora”.</small></section><section class="salon-table-card"><h3>Resultados e planejamento</h3><p><a href="/historico?refino=fechamentos">Fechamentos por dia e turno</a></p><p><a href="#/copiloto?unidade=ITAIM&amp;menu=previsao">Previsão oficial por praça e turno</a></p><p><a href="/historico?refino=periodo">Histórico e comparações</a></p></section>';
}
