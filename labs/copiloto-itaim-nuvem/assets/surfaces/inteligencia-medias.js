import {agora as __agoraLeitura} from './relogio-leitura.js';
// Inteligência operacional pelas médias (missão final, César 06/12). Só tempos MEDIDOS, nada estimado:
//  - Tempo de uma comanda = pronto registrado no iFood − início registrado (prazo.inicio → prazo.ready), o gesto da equipe.
//    É tempo de comanda, não de produto. Por isso só vira tempo de PRAÇA quando a comanda tem itens de produção de uma
//    praça só, e só vira tempo de PRODUTO quando a comanda tem um único item de produção (uma unidade). Comanda mista não
//    entra em média nenhuma; praça desconhecida exclui a comanda.
//  - Contexto: mesmo turno (almoço × jantar) e mesmo canal (Delivery iFood). "Típico" = mediana do turno de hoje até 45
//    min atrás; "agora" = mediana dos prontos dos últimos 45 min. Só compara com amostra mínima (4 e 3 comandas).
//  - Média habitual de outros dias: a nuvem não guarda tempo de preparo histórico; não é inventada. Quando existir, entra
//    como `habitual` sem mudar as regras abaixo.
//  - Cada praça e cada produto é comparado só com ele mesmo: 12 → 8 min é melhora; 6 → 13 min é desvio.
import {validProduction} from './production-tv-contract.js';
import {referenceProductName} from './nomes-referencia-v73.js';
export const PRACAS={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha'};
const APOIO=new Set(['bar_bebidas','montagem_outros','sobremesa']);
export const JANELA_MS=45*60_000,MIN_BASE=4,MIN_AGORA=3;
const hora=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'});
export const turnoDe=t=>Number(hora.format(t))<16?'ALMOCO':'JANTAR';
// 07/12: referência histórica (GET /api/historico/desempenho), gravada pela nuvem dia a dia. Sem ela, vale o turno de hoje.
let HABITUAL=null;
export function definirHabitual(h){HABITUAL=h&&typeof h==='object'&&h.referencias?h:null}
const diaSP=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
export function referenciaDoTurno(now,h=HABITUAL){const r=h?.dia===diaSP.format(now)?h.referencias?.[turnoDe(now)]:null;return r&&r.dias>0?r:null}
const refOk=r=>r&&Number.isFinite(r.mediana)&&Number.isFinite(r.p25)&&Number.isFinite(r.p75)&&r.n>0;
const mediana=xs=>{if(!xs.length)return null;const s=[...xs].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
const min=ms=>Math.round(ms/60000);
const ok=(v,now)=>v?.schema==='deliveryos-real-viewmodels@1'&&v.unit==='ITAIM'&&v.demonstracao===false&&v.somente_leitura===true&&v.operational_authority===false&&Number.isSafeInteger(v.observed_at)&&v.observed_at<=now&&now-v.observed_at<=46000;
/** Tempos medidos de comandas prontas, classificados por praça exclusiva e por produto único. */
export function temposMedidos(v,now=__agoraLeitura()){
 const d=v?.delivery;if(!ok(v,now)||d?.status!=='OBSERVED_PARTIAL'||!Array.isArray(d.orders))return null;
 const turno=turnoDe(now),out=[];
 for(const o of d.orders){
  const p=o?.prazo;if(o?.turno!==turno||o.retido===true||o.gestor?.evento==='CANCELLED'||p?.kind!=='PROVIDER_RECORDED_TIMING')continue;
  if(!Number.isSafeInteger(p.inicio)||!Number.isSafeInteger(p.ready)||p.ready<p.inicio||p.ready>now||p.ready-p.inicio>3*3600_000)continue;
  const itens=(o.itens??[]).filter(i=>!APOIO.has(i?.praca_referencia));
  if(!itens.length||itens.some(i=>!Object.hasOwn(PRACAS,i.praca_referencia)||!Number.isFinite(i.quantidade)))continue;
  const pracas=new Set(itens.map(i=>i.praca_referencia));
  out.push({ms:p.ready-p.inicio,ready:p.ready,praca:pracas.size===1?[...pracas][0]:null,
   produto:itens.length===1&&itens[0].quantidade===1&&itens[0].sku?String(itens[0].sku):null,nome:itens.length===1?(referenceProductName(itens[0].sku)??itens[0].produto??null):null});
 }
 return {turno,tempos:out};
}
function comparar(xs,now,ref=null){
 if(refOk(ref)){const ag=xs.filter(x=>x.ready>now-JANELA_MS).map(x=>x.ms),a=ag.length>=MIN_AGORA?mediana(ag)/60000:null;let relacao=a===null?'sem_agora':'normal';
  if(a!==null){if(a>=Math.max(ref.p75+2,ref.mediana+4))relacao='pior';else if(a<=Math.min(ref.p25-1,ref.mediana-3))relacao='melhor'}
  return {base:Math.round(ref.mediana),nBase:ref.n,dias:ref.dias,fonte:'historico',agora:a===null?null:Math.round(a),nAgora:ag.length,relacao}}
 const base=xs.filter(x=>x.ready<=now-JANELA_MS).map(x=>x.ms),agora=xs.filter(x=>x.ready>now-JANELA_MS).map(x=>x.ms);
 const b=base.length>=MIN_BASE?mediana(base):null,a=agora.length>=MIN_AGORA?mediana(agora):null;
 let relacao='sem_base';
 if(b!==null&&a!==null){const dif=a-b;relacao=a>=b*1.3&&dif>=4*60000?'pior':a<=b*.8&&-dif>=3*60000?'melhor':'normal'}
 return {base:b===null?null:min(b),nBase:base.length,fonte:'turno',agora:a===null?null:min(a),nAgora:agora.length,relacao};
}
/** Leitura completa para Foco e Assistente. null = sem leitura atual (nunca "tudo normal"). */
export function inteligenciaMedias(v,now=__agoraLeitura()){
 if(!ok(v,now))return null;
 const t=temposMedidos(v,now),ref=referenciaDoTurno(now);
 const pracas=Object.keys(PRACAS).map(id=>({id,rotulo:PRACAS[id],...comparar(t?t.tempos.filter(x=>x.praca===id):[],now,ref?.praca?.[id])}));
 const porProduto=new Map();for(const x of t?.tempos??[])if(x.produto){const g=porProduto.get(x.produto)??{sku:x.produto,nome:x.nome??'SKU '+x.produto,xs:[]};g.xs.push(x);porProduto.set(x.produto,g)}
 const produtos=[...porProduto.values()].map(g=>({sku:g.sku,nome:g.nome,...comparar(g.xs,now,ref?.produto?.[g.sku])})).filter(p=>p.relacao!=='sem_base'&&p.relacao!=='sem_agora');
 const p=validProduction(v.production_tv,v.observed_at,now)&&v.production_tv.status==='OBSERVED_PARTIAL'?v.production_tv:null;
 const tipico=new Map(pracas.filter(x=>x.base!==null).map(x=>[x.id,x.agora??x.base]));
 const acumulo=Object.keys(PRACAS).map(id=>({id,rotulo:PRACAS[id],unidades:0,comandas:0,maisAntiga:null}));
 const pedidos=[];
 if(p)for(const o of p.orders){
  const its=o.items.filter(i=>Object.hasOwn(PRACAS,i.station));if(!its.length)continue;
  const est=[...new Set(its.map(i=>i.station))];
  for(const s of est){const a=acumulo.find(x=>x.id===s);a.comandas++;a.unidades+=its.filter(i=>i.station===s).reduce((n,i)=>n+(Number.isFinite(i.quantity)?i.quantity:0),0);if(Number.isFinite(o.minutes))a.maisAntiga=Math.max(a.maisAntiga??0,o.minutes)}
  const esperado=est.every(s=>tipico.has(s))?Math.max(...est.map(s=>tipico.get(s))):null;
  const falta=esperado!==null&&Number.isFinite(o.minutes)?Math.max(0,esperado-o.minutes):null;
  const unidades=its.reduce((n,i)=>n+(Number.isFinite(i.quantity)?i.quantity:0),0);
  const atrasado=o.passed!==null&&o.passed>0,risco=!atrasado&&o.remaining!==null&&falta!==null&&falta>o.remaining;
  if(!atrasado&&!risco&&o.courier!==true)continue;
  const lenta=est.map(s=>pracas.find(x=>x.id===s)).filter(x=>x?.relacao==='pior');
  const score=(o.courier===true?400:0)+(atrasado?200+o.passed*4:0)+(risco?100+(falta-o.remaining)*4:0)+unidades*2+lenta.length*30;
  pedidos.push({code:o.code,sequence:o.sequence,pracas:est.map(s=>PRACAS[s]),unidades,minutos:o.minutes,passou:atrasado?o.passed:null,faltaPrazo:o.remaining,
   esperadoFalta:falta,motoboy:o.courier===true,atrasado,risco,lentas:lenta.map(x=>x.rotulo),score});
 }
 pedidos.sort((a,b)=>b.score-a.score||String(a.code).localeCompare(String(b.code)));
 // Gargalo: praça mais carregada, com pelo menos 2× a segunda ou com desvio de tempo; só se houver produção lida.
 const carga=[...acumulo].sort((a,b)=>b.unidades-a.unidades);
 const gargalo=p&&carga[0].unidades>=6&&(carga[0].unidades>=2*Math.max(1,carga[1].unidades)||pracas.find(x=>x.id===carga[0].id)?.relacao==='pior')?carga[0]:null;
 return {turno:turnoDe(now),producaoLida:!!p,temposLidos:!!t,amostra:t?.tempos.length??0,pracas,produtos,acumulo,pedidos,gargalo,habitual:ref?{dias:ref.dias,comanda:ref.comanda}:null};
}
const ident=x=>(x.sequence?'Comanda '+x.sequence+' · ':'')+'iFood '+x.code;
const TURNO={ALMOCO:'almoço',JANTAR:'jantar'};
const tipico=x=>x.fonte==='historico'?'típico do turno em '+x.dias+(x.dias===1?' dia anterior':' dias anteriores'):'típico de hoje';
/** Frases curtas e acionáveis (para o Assistente). Uma por fato; sem fato, nada. */
export function sugestoes(r){
 if(!r)return [];const out=[],t=TURNO[r.turno];
 for(const x of r.pracas){
  if(x.relacao==='pior')out.push({kind:'desvio-praca',nivel:'atencao',key:'desvio-praca:'+x.id,degrau:Math.floor((x.agora-x.base)/4),alvo:{menu:'pracas',area:x.id},
   text:x.rotulo+' mais lenta que o normal do '+t+': comandas só de '+x.rotulo+' levando '+x.agora+' min até o pronto ('+tipico(x)+': '+x.base+' min). Veja se falta gente, insumo ou se há comanda travada na praça.'});
  else if(x.relacao==='melhor')out.push({kind:'melhora-praca',nivel:'info',key:'melhora-praca:'+x.id,degrau:Math.floor((x.base-x.agora)/4),alvo:{menu:'pracas',area:x.id},
   text:x.rotulo+' mais rápida que o normal do '+t+': '+x.agora+' min agora contra '+x.base+' min ('+tipico(x)+'). Se outra praça estiver apertada, dá para remanejar ajuda daqui.'});
 }
 for(const x of r.produtos)if(x.relacao==='pior')out.push({kind:'desvio-produto',nivel:'atencao',key:'desvio-produto:'+x.sku,degrau:Math.floor((x.agora-x.base)/4),alvo:{menu:'agora'},
  text:x.nome+' sozinho na comanda está levando '+x.agora+' min ('+tipico(x)+': '+x.base+' min). É o tempo da comanda com só este item, referência indireta do preparo. Confira se há gargalo nesse preparo.'});
 const r1=r.pedidos.find(x=>x.risco&&!x.motoboy);
 if(r1)out.push({kind:'risco-atraso',nivel:'atencao',key:'risco-atraso:'+r1.code,degrau:Math.floor((r1.esperadoFalta-r1.faltaPrazo)/3),alvo:{menu:'rua',code:r1.code},
  text:ident(r1)+': prazo em '+r1.faltaPrazo+' min, mas '+r1.pracas.join(' + ')+' no ritmo de hoje precisa de cerca de '+r1.esperadoFalta+' min para fechar uma comanda assim ('+r1.unidades+' itens em preparo). Priorize esta comanda.'});
 if(r.gargalo)out.push({kind:'gargalo-praca',nivel:'atencao',key:'gargalo-praca:'+r.gargalo.id,degrau:Math.floor(r.gargalo.unidades/6),alvo:{menu:'pracas',area:r.gargalo.id},
  text:r.gargalo.rotulo+' concentra '+r.gargalo.unidades+' itens em '+r.gargalo.comandas+' comandas'+(r.gargalo.maisAntiga!==null?' (a mais antiga há '+r.gargalo.maisAntiga+' min)':'')+'. É o gargalo agora: reforce essa praça antes das outras.'});
 return out;
}
const escH=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/** Foco do Delivery: o que merece atenção agora, por relevância (não por tempo decorrido). */
export function focoDelivery(v,now=__agoraLeitura(),prontosParados=null){
 const r=inteligenciaMedias(v,now);
 if(!r||!r.producaoLida)return '<section class="real-card foco-delivery" data-foco-delivery="sem-leitura"><span class="foco-delivery__rotulo">Foco</span><p role="status">Sem leitura atual da produção. Não dá para dizer que está tudo em dia: confira no Gestor.</p></section>';
 const itens=[];
 for(const x of r.pedidos.slice(0,3)){
  const fato=x.motoboy?'motoboy na loja e o pedido ainda em preparo':x.atrasado?x.passou+' min além do prazo':'prazo em '+x.faltaPrazo+' min, ritmo atual pede ~'+x.esperadoFalta+' min';
  const acao=x.motoboy?'termine e libere este primeiro':x.atrasado?'priorize as praças '+x.pracas.join(' + '):'adiante '+x.pracas.join(' + ');
  itens.push({nivel:x.motoboy||x.atrasado&&x.passou>=10?'critico':'atencao',titulo:ident(x),texto:fato+' · '+x.unidades+' itens em preparo'+(x.lentas.length?' · '+x.lentas.join(', ')+' abaixo do ritmo':'')+'. '+acao[0].toUpperCase()+acao.slice(1)+'.',href:'#/copiloto?unidade=ITAIM&menu=delivery&ref='+encodeURIComponent(x.code)});
 }
 if(r.gargalo&&itens.length<3)itens.push({nivel:'atencao',titulo:'Gargalo · '+r.gargalo.rotulo,texto:r.gargalo.unidades+' itens em '+r.gargalo.comandas+' comandas. Reforce esta praça.',href:'#/copiloto?unidade=ITAIM&menu=pracas&area='+r.gargalo.id});
 if(Number.isFinite(prontosParados)&&prontosParados>0&&itens.length<3)itens.push({nivel:'atencao',titulo:prontosParados+(prontosParados===1?' pronto parado':' prontos parados'),texto:'Pronto há 10 min ou mais sem sair. Chame o motoboy ou confira a expedição.',href:'#/copiloto?unidade=ITAIM&menu=rua'});
 const desvios=r.pracas.filter(x=>x.relacao==='pior').map(x=>x.rotulo+' '+x.agora+' min (típico '+x.base+')');
 const melhoras=r.pracas.filter(x=>x.relacao==='melhor').map(x=>x.rotulo+' '+x.agora+' min (típico '+x.base+')');
 const ritmo=(desvios.length?'<p class="foco-delivery__ritmo" data-ritmo="pior">Abaixo do ritmo: '+escH(desvios.join(' · '))+'</p>':'')+(melhoras.length?'<p class="foco-delivery__ritmo" data-ritmo="melhor">Acima do ritmo: '+escH(melhoras.join(' · '))+'</p>':'');
 const nota='<small>'+(r.habitual?'Referência: '+r.habitual.dias+(r.habitual.dias===1?' dia anterior':' dias anteriores')+' do '+TURNO[r.turno]+(r.habitual.comanda?' (mediana de '+r.habitual.comanda.mediana+' min em '+r.habitual.comanda.n+' comandas)':'')+' e '+r.amostra+' comandas de hoje. ':'Referência: comandas do '+TURNO[r.turno]+' de hoje ('+r.amostra+' com início e pronto registrados); o histórico de outros dias está se formando (gravado desde 06/12). ')+'Tempo de comanda, não de produto; produto sozinho na comanda é referência indireta.</small>';
 if(!itens.length)return '<section class="real-card foco-delivery" data-foco-delivery="ok"><span class="foco-delivery__rotulo">Foco</span><p>Dentro do esperado: nenhum pedido atrasado, em risco ou com motoboy esperando.</p>'+ritmo+nota+'</section>';
 return '<section class="real-card foco-delivery" data-foco-delivery="atencao"><span class="foco-delivery__rotulo">Foco</span><ol class="foco-delivery__lista">'+itens.map(i=>'<li data-nivel="'+i.nivel+'"><a href="'+escH(i.href)+'"><strong>'+escH(i.titulo)+'</strong><span>'+escH(i.texto)+'</span></a></li>').join('')+'</ol>'+ritmo+nota+'</section>';
}
