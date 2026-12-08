import {agora as __agoraLeitura} from './relogio-leitura.js';
// Tatá conversa (08/12, missão final do Assistente). Determinística, local e gratuita: nenhuma IA paga, nenhum serviço novo.
// Não recalcula nada que já existe. Junta numa leitura só (panorama) o que os motores já produzem:
//   · avisos e ciclo de vida ............ assistente-turno.candidatos + ciclo-pedido (pronto apaga preparo etc.)
//   · expedição, motoboys, rota própria . expedicao-agora.modeloExpedicao (TV de motoboys do Gestor, Entregas)
//   · ritmo das praças, risco, gargalo .. inteligencia-medias (tempos medidos; histórico gravado desde 06/12)
//   · sacolas, item único, só quentes ... turno-alertas (motor de montagem/Academia via relatórios de impressão)
//   · próximos 15/30/60 min ............. previsao-intradiaria.modeloSetorial (referência histórica por janela)
//   · demanda do dia .................... /api/previsao-diaria (motor preditivo, já publicado; só lido)
// Cada frase diz o que é: FATO (observado nesta leitura), ESTIMATIVA (pelo ritmo medido hoje), PREVISÃO (modelo ou
// referência histórica, nunca fato), LIMITE (o que a nuvem não sabe). Sem leitura atual, a resposta diz isso e não
// conclui "tudo bem". Nenhuma causa é afirmada: mostra evidência e o que conferir.
import {candidatos} from './assistente-turno.js';
import {limparLeitura} from './ciclo-pedido.js';
import {modeloExpedicao} from './expedicao-agora.js';
import {inteligenciaMedias,PRACAS} from './inteligencia-medias.js';
import {turnoSignals} from './turno-alertas.js';
import {modeloSetorial} from './previsao-intradiaria.js';

export const PERGUNTAS=Object.freeze([
 {id:'atencao',texto:'O que merece minha atenção agora?'},
 {id:'atraso',texto:'Por que estamos atrasando?'},
 {id:'praca',texto:'Qual praça precisa de ajuda?'},
 {id:'priorizar',texto:'Quais pedidos devo priorizar?'},
 {id:'comparar',texto:'Como estamos comparados com outros dias?'},
 {id:'motoboys',texto:'Vamos precisar de mais motoboys?'},
 {id:'antecipar',texto:'O que antecipar nos próximos 15, 30 e 60 minutos?'},
 {id:'montagem',texto:'O que separar na montagem?'}
]);
const SEMANA=['outros domingos','outras segundas','outras terças','outras quartas','outras quintas','outras sextas','outros sábados'];
const dow=t=>new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(t)+'T12:00:00Z').getUTCDay();
const hora=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(t);
const diaSP=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(t);
const TURNO={ALMOCO:'almoço',JANTAR:'jantar'};
const ident=o=>(o.sequence?'Comanda '+o.sequence+' · ':'')+'iFood '+o.code;
const lista=xs=>xs.length<=1?xs.join(''):xs.slice(0,-1).join(', ')+' e '+xs.at(-1);
const plural=(n,um,muitos)=>n+' '+(n===1?um:muitos);
export const TENDENCIA_MIN=20;

/** Setor de quem está usando, pelo menu aberto. */
export function setorDoMenu(menu){
 if(['delivery','rua','motoboys','sacolas','atendimento','imprimir','entregas'].includes(menu))return 'delivery';
 if(menu==='salao')return 'salao';
 if(['gestao','relatorios','fontes','previsao','tvs'].includes(menu))return 'gerencia';
 return 'producao';
}
const fresca=(v,now)=>v?.schema==='deliveryos-real-viewmodels@1'&&v.unit==='ITAIM'&&Number.isSafeInteger(v.observed_at)&&v.observed_at<=now&&now-v.observed_at<=46000;
/** Previsão do dia (motor preditivo já publicado). Só o que o contrato garante; hoje, emitida antes do dia começar. */
export function previsaoDoDia(z,now){
 const f=z?.forecast,d=diaSP(now);
 if(f?.schema!=='tata.forecast.app.v1'||f.unit!=='ITAIM'||f.target!==d||f.authority!==false||!Number.isSafeInteger(f.issued)||f.issued>now||!Array.isArray(f.rows))return null;
 const canal=c=>{const x=f.channels?.[c];return x&&Number.isFinite(x.total)&&x.total>=0?{total:x.total,itens:x.count}:null};
 const fam=new Map();for(const r of f.rows)if(r?.channel==='delivery'&&Number.isFinite(r.qty)&&typeof r.family==='string'&&r.family.trim())fam.set(r.family,(fam.get(r.family)??0)+r.qty);
 return {modelo:f.model,emitida:f.issued,delivery:canal('delivery'),salao:canal('salon'),familias:[...fam].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([nome,qtd])=>({nome,qtd}))};
}
// Ritmo pior que a referência: desde quando, nesta tela (para separar pontual de persistente).
const desdePior=new Map();
function registrarRitmo(med,now){if(!med)return;for(const x of med.pracas){if(x.relacao==='pior'){if(!desdePior.has(x.id))desdePior.set(x.id,now)}else desdePior.delete(x.id)}}
export function _zerarRitmo(){desdePior.clear()}

/** Uma leitura do turno, montada a partir dos motores existentes. */
export function panorama(v,now=__agoraLeitura(),{estados=null,setor='producao',previsaoDia=null}={}){
 if(!fresca(v,now))return {semLeitura:true,observado:Number.isSafeInteger(v?.observed_at)?v.observed_at:null,setor,previsaoDia};
 const vl=estados?limparLeitura(v,estados):v;
 let avisos=[],exp=null,med=null,sinais=[];
 try{avisos=candidatos(v,now,estados,{setor})}catch{}
 try{exp=modeloExpedicao(vl,now)}catch{}
 try{med=inteligenciaMedias(vl,now)}catch{}
 try{sinais=turnoSignals(vl,now)??[]}catch{}
 registrarRitmo(med,now);
 const sinal=id=>sinais.find(s=>s.id===id)?.list??null;
 // Pedidos em preparo (lista do Gestor, já sem os que passaram de fase) com a ESTIMATIVA de quanto falta pelo ritmo medido.
 const tipico=new Map((med?.pracas??[]).filter(x=>x.base!==null).map(x=>[x.id,x.agora??x.base]));
 const p=vl.production_tv?.status==='OBSERVED_PARTIAL'&&med?.producaoLida?vl.production_tv:null;
 const emPreparo=(p?.orders??[]).map(o=>{const est=[...new Set(o.items.map(i=>i.station).filter(s=>Object.hasOwn(PRACAS,s)))];
  const esperado=est.length&&est.every(s=>tipico.has(s))?Math.max(...est.map(s=>tipico.get(s))):null;
  return {code:o.code,sequence:o.sequence,minutos:o.minutes,folga:o.remaining,passou:o.passed,motoboy:o.courier,pracas:est.map(s=>PRACAS[s]),falta:esperado!==null&&Number.isFinite(o.minutes)?Math.max(0,esperado-o.minutes):null}});
 const proximos=[15,30,60].map(h=>({h,prontos:emPreparo.filter(x=>x.falta!==null&&x.falta<=h).length,semEstimativa:emPreparo.filter(x=>x.falta===null).length}));
 const pracas=(med?.acumulo??[]).map(a=>{const r=med.pracas.find(x=>x.id===a.id);const desde=desdePior.get(a.id)??null;
  return {id:a.id,nome:a.rotulo,comandas:a.comandas,unidades:a.unidades,maisAntiga:a.maisAntiga,relacao:r?.relacao??'sem_base',agora:r?.agora??null,base:r?.base??null,fonte:r?.fonte??null,dias:r?.dias??null,
   piorHaMin:desde===null?null:Math.round((now-desde)/60000)}}).sort((a,b)=>b.unidades-a.unidades);
 const proprias=exp?.rota.proprias??null;
 const logistica={fonteMotoboys:exp?.fontes.motoboys??null,naLoja:(exp?.naLoja.length??0)+(exp?.agir.filter(a=>a.tipo==='esperando'||a.tipo==='entregar').length??0),
  esperandoPreparo:[...(exp?.agir??[]),...(exp?.naLoja??[])].filter(a=>a.tipo==='esperando'),entregar:[...(exp?.agir.filter(a=>a.tipo==='entregar')??[]),...(exp?.naLoja.filter(a=>a.tipo==='entregar')??[])],
  prontosParados:exp?.prontos.filter(a=>a.nivel==='atencao')??[],prontos:exp?.prontos??[],ifoodRota:exp?.rota.ifood??null,resumo:exp?.resumo??null,
  proprias:proprias===null?null:proprias.map(t=>({nome:t.rider||'Motoboy',estado:t.state,paradas:t.stops,entregues:t.delivered}))};
 const montagem={sacolas:sinal('sacolas'),itemUnico:sinal('item-unico'),soQuentes:sinal('so-quentes')};
 const setorial=s=>{try{const m=modeloSetorial(v,s,{agora:now});return m&&m.rows.length?m:null}catch{return null}};
 return {semLeitura:false,observado:v.observed_at,setor,turno:med?.turno??null,avisos,emPreparo,proximos,estimavel:emPreparo.some(x=>x.falta!==null),pracas,gargalo:med?.gargalo??null,
  pedidos:med?.pedidos??[],producaoLida:!!med?.producaoLida,temposLidos:!!med?.temposLidos,amostra:med?.amostra??0,habitual:med?.habitual??null,produtos:med?.produtos??[],
  logistica,montagem,ref:{delivery:setorial('delivery'),salao:setorial('salao')},previsaoDia,diaSemana:dow(now),agora:now};
}

const fato=texto=>({tipo:'fato',texto}),estimativa=texto=>({tipo:'estimativa',texto}),previsao=texto=>({tipo:'previsao',texto}),acao=texto=>({tipo:'acao',texto}),limite=texto=>({tipo:'limite',texto});
const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
/** Pergunta livre → uma das perguntas que a Tatá sabe responder (regras simples, sem IA). */
export function intencao(pergunta){
 const q=norm(pergunta);
 if(/sacola|embalag|montag|separ|conferen/.test(q))return 'montagem';
 if(/motoboy|entregador|expedi|logist|saida|despach|rota/.test(q))return 'motoboys';
 if(/antecip|proxim|\b(15|30|60)\b|prever|previs|vai acontecer|daqui/.test(q))return 'antecipar';
 if(/compar|terca|segunda|quarta|quinta|sexta|sabado|domingo|semana|ontem|habitual|outros dias|normal\b/.test(q))return 'comparar';
 if(/atras|demor|lent|por que|porque|motivo|causa/.test(q))return 'atraso';
 if(/praca|ajuda|reforc|gargalo|cozinha|enrolad|combinad|dupla|quente/.test(q))return 'praca';
 if(/prioriz|primeiro|qual pedido|quais pedidos|comanda|urgente/.test(q))return 'priorizar';
 if(/atenc|agora|importa|merece|foco|resumo|como esta|situacao/.test(q))return 'atencao';
 return null;
}
const semLeitura=pan=>[limite('Sem leitura atual da operação'+(pan.observado?' (última às '+hora(pan.observado)+')':'')+'. Não dá para dizer que está tudo bem: confira no Gestor até a leitura voltar.')];
const linhaPedido=x=>ident(x)+': '+(x.motoboy?'motoboy na loja e ainda em preparo':x.passou?x.passou+' min além do prazo':x.faltaPrazo!==null&&x.faltaPrazo!==undefined?'prazo em '+x.faltaPrazo+' min, ritmo pede ~'+x.esperadoFalta+' min':'em preparo')+' · '+lista(x.pracas);

const R={
 atencao(pan){
  const out=[],av=pan.avisos.filter(c=>c.nivel!=='info');
  if(av.length)for(const c of av.slice(0,3))out.push(fato((c.nivel==='critico'?'Crítico · ':'Atenção · ')+c.text));
  if(pan.setor==='delivery'||pan.setor==='gerencia'){const pp=pan.logistica.prontosParados.length;if(pp&&!av.some(c=>c.kind==='pronto'))out.push(fato(plural(pp,'pronto parado','prontos parados')+' há 10 min ou mais sem entregador.'))}
  if(!out.length)out.push(fato(pan.producaoLida?'Nada pedindo intervenção agora: nenhum pedido atrasado, em risco ou com motoboy esperando nesta leitura.':'Sem aviso agora, mas a lista de preparo do Gestor está sem leitura: não dá para garantir que está tudo em dia.'));
  const g=pan.gargalo;if(g)out.push(acao('Reforce '+g.rotulo+': '+g.unidades+' itens em '+g.comandas+' comandas.'));
  const p30=pan.proximos.find(x=>x.h===30);if(pan.estimavel&&p30?.prontos>=3)out.push(estimativa('Pelo ritmo de hoje, cerca de '+p30.prontos+' pedidos devem ficar prontos nos próximos 30 min. Deixe a expedição pronta.'));
  return out},
 atraso(pan){
  const out=[],at=pan.emPreparo.filter(x=>x.passou>0),es=pan.logistica.esperandoPreparo;
  if(!pan.producaoLida)return [limite('A lista de preparo do Gestor está sem leitura agora: não vejo atraso de preparo, o que não quer dizer que não haja.')];
  if(!at.length&&!es.length&&!pan.pracas.some(p=>p.relacao==='pior'))return [fato('Nesta leitura não há pedido além do prazo nem praça abaixo do ritmo dela.')];
  if(at.length)out.push(fato(plural(at.length,'pedido','pedidos')+' em preparo além do prazo, o mais atrasado com '+Math.max(...at.map(x=>x.passou))+' min.'));
  const conta=new Map();for(const x of at)for(const p of x.pracas)conta.set(p,(conta.get(p)??0)+1);
  const top=[...conta].sort((a,b)=>b[1]-a[1]);if(top.length)out.push(fato('Os atrasados passam por: '+top.map(([p,n])=>p+' ('+n+')').join(', ')+'.'));
  for(const p of pan.pracas.filter(p=>p.relacao==='pior'))out.push(fato(p.nome+' fechando comandas em '+p.agora+' min contra '+p.base+' min ('+(p.fonte==='historico'?'típico de '+plural(p.dias,'dia anterior','dias anteriores'):'típico de hoje')+')'+(p.piorHaMin!==null?'; '+(p.piorHaMin>=TENDENCIA_MIN?'persistente: há '+p.piorHaMin+' min nesta tela':(p.piorHaMin<1?'apareceu nesta leitura':'pontual por enquanto: há '+p.piorHaMin+' min')):'')+'.'));
  const g=pan.gargalo;if(g)out.push(fato(g.rotulo+' concentra '+g.unidades+' itens em '+g.comandas+' comandas (a mais antiga há '+(g.maisAntiga??'—')+' min).'));
  if(es.length)out.push(fato(plural(es.length,'motoboy esperando','motoboys esperando')+' pedido ainda em preparo.'));
  out.push(limite('Isto é o que aparece junto com o atraso, não a causa. Confira na praça: gente, insumo ou comanda travada.'));
  return out},
 praca(pan){
  if(!pan.producaoLida)return [limite('Sem leitura da lista de preparo agora: não dá para dizer qual praça está carregada.')];
  const ativas=pan.pracas.filter(p=>p.comandas>0);if(!ativas.length)return [fato('Nenhuma praça de produção com comanda em preparo nesta leitura.')];
  const out=[],ajuda=pan.gargalo?pan.pracas.find(p=>p.id===pan.gargalo.id):ativas.find(p=>p.relacao==='pior')??null;
  if(ajuda)out.push(acao(ajuda.nome+' precisa de ajuda: '+ajuda.unidades+' itens em '+ajuda.comandas+' comandas'+(ajuda.relacao==='pior'?', abaixo do próprio ritmo ('+ajuda.agora+' min contra '+ajuda.base+')':'')+'.'));
  else out.push(fato('Nenhuma praça destoa: a carga está distribuída e nenhuma está abaixo do próprio ritmo.'));
  out.push(fato('Carga agora: '+ativas.map(p=>p.nome+' '+plural(p.unidades,'item','itens')).join(' · ')+'.'));
  const folga=pan.pracas.filter(p=>p.id!==ajuda?.id&&(p.relacao==='melhor'||p.comandas===0)).map(p=>p.nome);
  if(ajuda&&folga.length)out.push(acao('Dá para remanejar de: '+lista(folga)+(pan.pracas.some(p=>p.relacao==='melhor')?' (mais rápida que o normal ou sem fila).':' (sem fila agora).')));
  return out},
 priorizar(pan){
  if(!pan.producaoLida)return [limite('Sem leitura da lista de preparo agora: não consigo ordenar os pedidos.')];
  const ps=pan.pedidos.slice(0,5);if(!ps.length)return [fato('Nenhum pedido atrasado, em risco ou com motoboy esperando. Siga a ordem normal das comandas.')];
  return [...ps.map((x,i)=>acao((i+1)+'. '+linhaPedido(x)+'.')),limite('Ordem: motoboy esperando, depois mais atrasado, depois risco pelo ritmo de hoje, depois tamanho. Atualiza a cada leitura.')]},
 comparar(pan){
  const out=[],d=SEMANA[pan.diaSemana],t=TURNO[pan.turno]??'turno';
  if(pan.habitual)out.push(fato('Referência: '+plural(pan.habitual.dias,'dia gravado','dias gravados')+' do '+t+(pan.habitual.comanda?' (comanda típica de '+pan.habitual.comanda.mediana+' min)':'')+'.'));
  out.push(limite('O histórico não separa por dia da semana: começou em 06/12 e junta os dias do mesmo turno. Comparar só com '+d+' exige algumas semanas gravadas.'));
  const com=pan.pracas.filter(p=>p.base!==null&&p.agora!==null);
  if(com.length)for(const p of com)out.push(fato(p.nome+': '+p.agora+' min agora contra '+p.base+' min ('+(p.relacao==='pior'?'mais lenta':p.relacao==='melhor'?'mais rápida':'no normal')+')'+'.'));
  else out.push(limite('Ainda sem comandas suficientes hoje para comparar o ritmo das praças ('+pan.amostra+' com início e pronto registrados).'));
  for(const x of pan.produtos.filter(x=>x.relacao==='pior').slice(0,2))out.push(fato(x.nome+' sozinho na comanda: '+x.agora+' min contra '+x.base+' min.'));
  return out},
 motoboys(pan){
  const L=pan.logistica,out=[];
  if(L.fonteMotoboys===null)out.push(limite('TV de motoboys do Gestor sem leitura agora: não sei quem está na loja.'));
  if(L.entregar.length)out.push(fato(plural(L.entregar.length,'pedido pronto','pedidos prontos')+' com o entregador na loja: entregue primeiro.'));
  if(L.esperandoPreparo.length)out.push(fato(plural(L.esperandoPreparo.length,'entregador esperando','entregadores esperando')+' pedido em preparo: '+L.esperandoPreparo.slice(0,2).map(a=>a.id).join(', ')+'.'));
  if(L.prontosParados.length)out.push(fato(plural(L.prontosParados.length,'pronto parado','prontos parados')+' há 10 min ou mais sem entregador.'));
  if(L.resumo)out.push(fato('Gestor: '+L.resumo.prontos+' prontos, '+L.resumo.rota+' em rota, '+L.resumo.chegada+' com entregador na loja.'));
  if(L.proprias)out.push(fato(L.proprias.length?'Entregas próprias: '+L.proprias.map(t=>t.nome+' '+({preparando_saida:'saindo',em_rota:'em rota',retornando:'retornando',sem_atualizacao:'sem atualização'}[t.estado]??'a conferir')).join(', ')+'.':'Nenhuma entrega própria em rota.'));
  const p30=pan.estimavel?pan.proximos.find(x=>x.h===30)?.prontos??0:0;if(pan.estimavel)out.push(estimativa('Pelo ritmo de hoje, cerca de '+plural(p30,'pedido deve ficar pronto','pedidos devem ficar prontos')+' em 30 min.'));
  // Falta de motoboy = pronto sem entregador. Entregador esperando pedido é o contrário (falta pedido, não motoboy).
  // Falta de motoboy = pronto sem entregador. Entregador esperando pedido é o contrário: falta pedido, não motoboy.
  // O que é iFood e o que é entrega própria a leitura não separa nos prontos parados: a ação diz as duas saídas.
  if(L.fonteMotoboys!==null){const pp=L.prontosParados.length,es=L.esperandoPreparo.length;
   if(es>=3&&es>pp)out.push(acao('Agora o aperto está na produção, não nos motoboys: '+es+' entregadores esperando pedido em preparo'+(pp?' contra '+plural(pp,'pronto parado','prontos parados'):'')+'. Puxe esses pedidos primeiro (Quais pedidos devo priorizar?).'));
   else if(pp>=2)out.push(acao('Pode faltar entregador: '+pp+' prontos sem entregador há 10 min ou mais'+(p30>=3?' e mais ~'+p30+' ficando prontos em 30 min':'')+'. Se forem de entrega própria, avalie chamar mais motoboys ou acionar o Entregas; se forem iFood, confirme a chegada do entregador no Gestor.'));
   else if(pp===1)out.push(acao('Atenção a um pronto sem entregador; ainda não indica falta de motoboy.'));
   else out.push(fato('Nenhum pronto esperando entregador agora'+(p30>=4?', mas ~'+p30+' devem ficar prontos em 30 min: confira quem está disponível.':'.')))}
  out.push(limite('A nuvem não vê quantos motoboys próprios estão livres nem a hora de retorno; a Central do caixa mostra isso.'));
  return out},
 antecipar(pan){
  const out=[];
  if(pan.producaoLida&&!pan.emPreparo.length)out.push(fato('Nenhum pedido em preparo na lista do Gestor agora.'));
  else if(pan.producaoLida&&!pan.estimavel)out.push(limite('Ainda sem ritmo medido hoje (comandas com início e pronto registrados): não estimo quando '+(pan.emPreparo.length===1?'o pedido em preparo fica pronto':'os '+pan.emPreparo.length+' pedidos em preparo ficam prontos')+'.'));
  else if(pan.producaoLida)for(const x of pan.proximos)out.push(estimativa('Próximos '+x.h+' min: ~'+plural(x.prontos,'pedido pronto','pedidos prontos')+' pelo ritmo de hoje'+(x.semEstimativa?' ('+x.semEstimativa+' sem ritmo medido)':'')+'.'));
  else out.push(limite('Sem leitura da lista de preparo: não estimo o que fica pronto.'));
  const rd=pan.ref.delivery,rs=pan.ref.salao,fmt=n=>Number.isFinite(n)?Math.round(n):'—';
  if(rd||rs){for(const h of ['15','30','60']){const a=rd?.rows.find(r=>r.id===h),b=rs?.rows.find(r=>r.id===h);out.push(previsao('Referência histórica '+(a??b).start+'–'+(a??b).end+': '+[a&&Number.isFinite(a.d)?'delivery ~'+fmt(a.d)+' pedidos':null,b&&Number.isFinite(b.s)?'salão ~'+fmt(b.s)+' itens':null].filter(Boolean).join(' · ')+'.'))}}
  else out.push(limite('A referência histórica por janela (15/30/60 min) não chegou nesta leitura.'));
  const pd=pan.previsaoDia;if(pd)out.push(previsao('Previsão do dia (modelo '+pd.modelo+', emitida às '+hora(pd.emitida)+'): '+[pd.delivery?'delivery ~'+fmt(pd.delivery.total)+' itens':null,pd.salao?'salão ~'+fmt(pd.salao.total)+' itens':null].filter(Boolean).join(' · ')+(pd.familias.length?'; no delivery puxam '+pd.familias.map(f=>f.nome).join(', '):'')+'.'));
  const g=pan.gargalo;if(g)out.push(acao('Antes de tudo: '+g.rotulo+' já concentra '+g.unidades+' itens.'));
  const sac=(pan.montagem.sacolas??[]).length;if(sac)out.push(acao('Montagem: '+plural(sac,'pedido com duas ou mais sacolas','pedidos com duas ou mais sacolas')+' a caminho; separe as sacolas.'));
  out.push(limite('Previsão e referência não são fila: servem para se preparar, não para cobrar a equipe.'));
  return out},
 montagem(pan){
  const m=pan.montagem,out=[];
  if(m.sacolas===null)out.push(limite('Sem leitura da regra de sacolas agora.'));
  else if(m.sacolas.length)out.push(acao('Duas ou mais sacolas: '+m.sacolas.slice(0,4).map(x=>x.id+' ('+x.detail+')').join(' · ')+(m.sacolas.length>4?' e mais '+(m.sacolas.length-4):'')+'.'));
  else out.push(fato('Nenhum pedido ativo com duas ou mais sacolas pela regra de montagem.'));
  if(m.soQuentes?.length)out.push(fato(plural(m.soQuentes.length,'pedido só de quentes','pedidos só de quentes')+' em preparo: confira a temperatura na saída.'));
  if(m.itemUnico?.length)out.push(fato(plural(m.itemUnico.length,'comanda com um item só','comandas com um item só')+': confira que nada ficou para trás.'));
  const pr=pan.logistica.prontos.length;if(pr)out.push(fato(plural(pr,'pronto aguardando','prontos aguardando')+' retirada: monte e feche estes primeiro.'));
  out.push(limite('Sacolas pela regra de montagem (Academia), de referência: a conferência na bancada decide.'));
  return out}
};
/** Resposta determinística: {intencao, titulo, itens:[{tipo,texto}]}. */
export function responder(pergunta,pan){
 const id=PERGUNTAS.some(p=>p.id===pergunta)?pergunta:intencao(pergunta);
 if(!id)return {intencao:null,titulo:'Ainda não sei responder isso',itens:[limite('Eu respondo sobre: '+PERGUNTAS.map(p=>p.texto.replace('?','').toLowerCase()).join('; ')+'.')]};
 const titulo=PERGUNTAS.find(p=>p.id===id).texto;
 if(pan.semLeitura){const it=semLeitura(pan);if(id==='antecipar'&&pan.previsaoDia)it.push(...R.antecipar({...pan,producaoLida:false,ref:{},montagem:{sacolas:null},gargalo:null}).filter(x=>x.tipo==='previsao'));return {intencao:id,titulo,itens:it}}
 return {intencao:id,titulo,itens:R[id](pan)};
}
