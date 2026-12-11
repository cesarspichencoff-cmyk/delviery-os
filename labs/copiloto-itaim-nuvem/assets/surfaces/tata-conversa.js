import {agora as __agoraLeitura} from './relogio-leitura.js';
// Tatá conversa (08/12, missão final do Assistente). Determinística, local e gratuita: nenhuma IA paga, nenhum serviço novo.
// Não recalcula nada que já existe. Junta numa leitura só (panorama) o que os motores já produzem:
//   · avisos e ciclo de vida ............ assistente-turno.candidatos + ciclo-pedido (pronto apaga preparo etc.)
//   · expedição, motoboys, rota própria . expedicao-agora.modeloExpedicao (TV de motoboys do Gestor, Central/Entregas)
//   · ritmo das praças, risco, gargalo .. inteligencia-medias (tempos medidos; histórico gravado desde 06/12)
//   · sacolas, item único, só quentes ... turno-alertas (motor de montagem/Academia via relatórios de impressão)
//   · próximos 15/30/60 min ............. previsao-intradiaria.modeloSetorial (referência histórica por janela)
//   · demanda do dia .................... /api/previsao-diaria (motor preditivo, já publicado; só lido)
//   · entrada × saída, preparo × saída .. horários do iFood que já vêm na mesma leitura (delivery.orders)
// Cada frase diz o que é: FATO (observado nesta leitura), ESTIMATIVA (pelo ritmo medido hoje), PREVISÃO (modelo ou
// referência histórica, nunca fato), LIMITE (o que a nuvem não sabe). Sem leitura atual, a resposta diz isso e não
// conclui "tudo bem". Nenhuma causa é afirmada: mostra evidência e o que conferir. Quando nada pede intervenção, diz isso.
import {candidatos} from './assistente-turno.js';
import {limparLeitura} from './ciclo-pedido.js';
import {modeloExpedicao} from './expedicao-agora.js';
import {inteligenciaMedias,PRACAS} from './inteligencia-medias.js';
import {turnoSignals} from './turno-alertas.js';
import {modeloSetorial} from './previsao-intradiaria.js';
import {estadoDelivery} from './janela-delivery.js';
import {pedidosDoDia} from './resumo-dia-agora.js';

// setores: onde a pergunta aparece na lista. Qualquer pergunta escrita é respondida com o que a sessão já recebe.
// curto: o rótulo do atalho (sugestão); texto: a pergunta inteira, que vira o título da resposta.
export const PERGUNTAS=Object.freeze([
 {id:'atencao',texto:'O que merece minha atenção agora?',curto:'O que importa agora'},
 {id:'problema',texto:'Qual é o maior problema agora?',curto:'Maior problema'},
 {id:'tempo',texto:'Onde estamos perdendo tempo?',curto:'Onde perdemos tempo'},
 {id:'praca',texto:'Qual praça precisa de ajuda?',curto:'Praça que precisa de ajuda'},
 {id:'priorizar',texto:'Quais pedidos devo priorizar?',curto:'O que priorizar'},
 {id:'motoboys',texto:'Temos motoboys suficientes?',curto:'Motoboys bastam?'},
 {id:'antecipar',texto:'O que devo antecipar?',curto:'O que antecipar'},
 {id:'mudou',texto:'O que mudou nos últimos minutos?',curto:'O que mudou'},
 {id:'demanda',texto:'A produção está dando conta da entrada?',curto:'Dando conta da entrada?'},
 {id:'comparar',texto:'Como estamos em relação ao habitual?',curto:'Comparar com o habitual'},
 {id:'atraso',texto:'Por que estamos atrasando?',curto:'Por que atrasa'},
 {id:'montagem',texto:'O que separar na montagem?',curto:'Montagem'}
]);
const SEMANA=['outros domingos','outras segundas','outras terças','outras quartas','outras quintas','outras sextas','outros sábados'];
const dow=t=>new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(t)+'T12:00:00Z').getUTCDay();
const hora=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(t);
const diaSP=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(t);
const TURNO={ALMOCO:'almoço',JANTAR:'jantar'};
const MIN=60_000;
const ident=o=>(o.sequence?'Comanda '+o.sequence+' · ':'')+'iFood '+o.code;
const lista=xs=>xs.length<=1?xs.join(''):xs.slice(0,-1).join(', ')+' e '+xs.at(-1);
const plural=(n,um,muitos)=>n+' '+(n===1?um:muitos);
const mediana=xs=>{const s=[...xs].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:Math.round((s[m-1]+s[m])/2)};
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
/** Reservas do Get In (09/12-ab): o agregado que o caixa publica da coleta D+1 (feita na véspera), lido na mesma
 *  consulta da previsão do dia e com a mesma permissão. Só contagens: nunca nome, mesa, telefone ou observação.
 *  Reserva registrada não é comparecimento nem capacidade. Ausente = não lido (nunca "zero reservas"). */
export function reservasDoDia(z,now){
 const ns=x=>Number.isSafeInteger(x)&&x>=0,bloco=b=>!!b&&['reservas','pessoas','reservas_confirmadas','pessoas_confirmadas'].every(k=>ns(b[k]));
 const ok=(r,d)=>r?.schema==='tata.reservas.dia.v1'&&r.unit==='ITAIM'&&r.day===d&&r.scope==='VISIBLE_RESERVATIONS_NOT_ATTENDANCE'&&r.authority===false&&Number.isSafeInteger(r.captured)&&r.captured<=now&&bloco(r.total)?
  {coletado:r.captured,total:r.total,turnos:Object.fromEntries(['almoco','jantar','outros'].map(k=>[k,bloco(r.turnos?.[k])?r.turnos[k]:null])),duplicidades:ns(r.duplicidades)?r.duplicidades:0}:null;
 const d=diaSP(now),am=new Date(Date.parse(d+'T12:00:00Z')+86400000).toISOString().slice(0,10),x={hoje:ok(z?.reservas?.dia,d),amanha:ok(z?.reservas?.seguinte,am)};
 return x.hoje||x.amanha?x:null;
}
const diaMes=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit'}).format(t);
export function linhaReservas(rotulo,x){
 const tu=x.turnos,p=(k,n)=>tu[k]?.reservas?n+' '+plural(tu[k].reservas,'reserva','reservas')+' ('+plural(tu[k].pessoas,'pessoa','pessoas')+')':null;
 return rotulo+': '+plural(x.total.reservas,'reserva','reservas')+', '+plural(x.total.pessoas,'pessoa','pessoas')+(x.total.reservas?' — '+[p('almoco','almoço'),p('jantar','jantar'),p('outros','outros horários')].filter(Boolean).join(' · '):'')+
  '. Confirmadas: '+x.total.reservas_confirmadas+' ('+plural(x.total.pessoas_confirmadas,'pessoa','pessoas')+'). Get In, coletado em '+diaMes(x.coletado)+' às '+hora(x.coletado)+'.';
}
// Ritmo pior que a referência: desde quando, nesta tela (para separar pontual de persistente).
const desdePior=new Map();
function registrarRitmo(med,now){if(!med)return;for(const x of med.pracas){if(x.relacao==='pior'){if(!desdePior.has(x.id))desdePior.set(x.id,now)}else desdePior.delete(x.id)}}
export function _zerarRitmo(){desdePior.clear()}

/**
 * Fluxo do delivery pelos horários do iFood que já vêm na leitura (delivery.orders): quantos pedidos ENTRARAM e quantos
 * ficaram PRONTOS por janela (demanda × capacidade observadas, não previstas); quanto tempo vai do pedido ao pronto
 * (preparo) e do pronto à saída (expedição), em mediana da última hora; prontos esperando retirada agora.
 * Cancelados ficam fora. Sem a lista de pedidos, null.
 */
export function fluxoDelivery(v,now){
 const os=Array.isArray(v?.delivery?.orders)?v.delivery.orders:null;if(!os)return null;
 const ok=x=>Number.isSafeInteger(x)&&x>0&&x<=now;
 const vivos=os.filter(o=>o&&o.gestor?.evento!=='CANCELLED'&&o.prazo?.claim!=='CANCELLED'&&o.prazo);
 const entradas={},saidas={};
 for(const h of [15,30,60]){entradas[h]=vivos.filter(o=>ok(o.prazo.inicio)&&o.prazo.inicio>now-h*MIN).length;
  saidas[h]=vivos.filter(o=>ok(o.prazo.ready)&&o.prazo.ready>now-h*MIN&&(!ok(o.prazo.inicio)||o.prazo.ready>=o.prazo.inicio)).length}
 const prep=vivos.filter(o=>ok(o.prazo.ready)&&ok(o.prazo.inicio)&&o.prazo.ready>now-60*MIN).map(o=>Math.round((o.prazo.ready-o.prazo.inicio)/MIN)).filter(m=>m>=1&&m<=180);
 const saida=o=>o.prazo.claim==='DISPATCHED'&&ok(o.prazo.latest)?o.prazo.latest:o.andamento?.state==='DEPARTURE_RECORDED'&&ok(o.andamento.last_at)?o.andamento.last_at:null;
 const exp=vivos.map(o=>{const s=saida(o),r=o.andamento?.ready_at??o.prazo.ready;return s!==null&&ok(r)&&s>now-60*MIN&&s>=r?Math.round((s-r)/MIN):null}).filter(m=>m!==null&&m<=120);
 // Só o que o iFood ainda diz "pronto para retirar": outro estado com horário de pronto antigo é registro parado, não fila.
 const esperando=vivos.filter(o=>o.prazo.claim==='READY_TO_PICKUP'&&ok(o.prazo.ready)&&now-o.prazo.ready<=90*MIN&&o.gestor?.evento!=='CONCLUDED')
  .map(o=>({code:o.codigo_curto,min:Math.max(0,Math.round((now-o.prazo.ready)/MIN))})).sort((a,b)=>b.min-a.min);
 return {entradas,saidas,producao:prep.length>=3?{mediana:mediana(prep),n:prep.length}:null,expedicao:exp.length>=3?{mediana:mediana(exp),n:exp.length}:null,esperandoRetirada:esperando};
}

/** Uma leitura do turno, montada a partir dos motores existentes. memoria: criarMemoriaTurno() para "o que mudou". */
export function panorama(v,now=__agoraLeitura(),{estados=null,setor='producao',previsaoDia=null,reservasDia=null,memoria=null}={}){
 if(!fresca(v,now))return {semLeitura:true,observado:Number.isSafeInteger(v?.observed_at)?v.observed_at:null,setor,previsaoDia,reservasDia};
 const vl=estados?limparLeitura(v,estados):v;
 let avisos=[],exp=null,med=null,sinais=[],fluxo=null;
 try{avisos=candidatos(v,now,estados,{setor})}catch{}
 try{exp=modeloExpedicao(vl,now)}catch{}
 try{med=inteligenciaMedias(vl,now)}catch{}
 try{sinais=turnoSignals(vl,now)??[]}catch{}
 try{fluxo=fluxoDelivery(v,now)}catch{}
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
 const proprias=exp?.rota.proprias??null,dov=proprias===null?null:v?.dispatch_overview??null,comVolta=!!dov&&Object.hasOwn(dov,'riders_registered');
 const logistica={fonteMotoboys:exp?.fontes.motoboys??null,naLoja:(exp?.naLoja.length??0)+(exp?.agir.filter(a=>a.tipo==='esperando'||a.tipo==='entregar').length??0),
  esperandoPreparo:[...(exp?.agir??[]),...(exp?.naLoja??[])].filter(a=>a.tipo==='esperando'),entregar:[...(exp?.agir.filter(a=>a.tipo==='entregar')??[]),...(exp?.naLoja.filter(a=>a.tipo==='entregar')??[])],
  prontosParados:exp?.prontos.filter(a=>a.nivel==='atencao')??[],prontos:exp?.prontos??[],ifoodRota:exp?.rota.ifood??null,resumo:exp?.resumo??null,
  proprias:proprias===null?null:proprias.map(t=>({nome:t.rider||'Motoboy',estado:t.state,paradas:t.stops,entregues:t.delivered,
   volta:comVolta&&Number.isSafeInteger(t.return_at)?t.return_at:null,baseVolta:comVolta&&['gps','plano','plano_vencido'].includes(t.return_basis)?t.return_basis:null})),
  // Q-042: a Central do caixa manda só a hora prevista de volta (com a base) e quantos motoboys da casa estão cadastrados.
  comVolta,cadastrados:comVolta&&Number.isSafeInteger(dov.riders_registered)?dov.riders_registered:null};
 const montagem={sacolas:sinal('sacolas'),itemUnico:sinal('item-unico'),soQuentes:sinal('so-quentes')};
 const setorial=s=>{try{const m=modeloSetorial(v,s,{agora:now});return m&&m.rows.length?m:null}catch{return null}};
 const hoje=diaSP(now),gd=v.gestor_daily,od=v.operational_daily,sl=v.salao;
 const gestorDia=gd?.day===hoje&&Number.isSafeInteger(gd.total)&&gd.total>=0?{almoco:gd.lunch??null,jantar:gd.dinner??null,total:gd.total}:null;
 // 11/12 contagem única: Pedidos do dia = Gestor (iFood) + App + Celular, pela mesma regra do Resumo do dia; Teknisa fica como conferência.
 if(gestorDia){const u=pedidosDoDia(v,now);if(u){gestorDia.fora=u.fora;gestorDia.app=u.app;gestorDia.celular=u.celular;gestorDia.unificado=u.total;gestorDia.completo=u.completo}}
 const embalagensDia=od?.day===hoje&&Array.isArray(od.packaging)&&Number.isSafeInteger(od.known_orders)?{pedidos:od.known_orders,itens:[...od.packaging].filter(x=>typeof x?.code==='string'&&Number.isSafeInteger(x.quantity)&&x.quantity>0).sort((a,b)=>b.quantity-a.quantity)}:null;
 const salao=typeof sl?.status==='string'&&sl.status.startsWith('OBSERVED')&&Array.isArray(sl.mesas)?{mesas:sl.mesas.length,pessoas:sl.mesas.reduce((n,m)=>n+(Number.isSafeInteger(m?.pessoas)?m.pessoas:0),0)}:null;
 // Q-046 (09/12-y): o resumo do chat do Gestor que o caixa manda (contagens, espera, código iFood ligado pelo Gestor).
 const at=v.atendimento,atendimento=at&&Number.isSafeInteger(at.lido_em)&&at.lido_em<=now&&now-at.lido_em<=180000&&Number.isSafeInteger(at.aguardando)&&Number.isSafeInteger(at.nao_lidas)&&Array.isArray(at.comandas)?
  {aguardando:at.aguardando,naoLidas:at.nao_lidas,maisAntiga:Number.isSafeInteger(at.mais_antiga_min)?at.mais_antiga_min:null,antigas:Number.isSafeInteger(at.antigas)?at.antigas:0,parcial:at.parcial!==false,lido:at.lido_em,
   comandas:at.comandas.filter(c=>typeof c?.codigo==='string'&&/^\d{4}$/.test(c.codigo)).map(c=>({codigo:c.codigo,espera:Number.isSafeInteger(c.espera_min)?c.espera_min:null,naoLida:c.nao_lida===true,emAndamento:c.em_andamento===true}))}:null;
 const pan={semLeitura:false,observado:v.observed_at,setor,turno:med?.turno??null,avisos,emPreparo,proximos,estimavel:emPreparo.some(x=>x.falta!==null),pracas,gargalo:med?.gargalo??null,
  pedidos:med?.pedidos??[],producaoLida:!!med?.producaoLida,temposLidos:!!med?.temposLidos,amostra:med?.amostra??0,habitual:med?.habitual??null,produtos:med?.produtos??[],
  logistica,montagem,ref:{delivery:setorial('delivery'),salao:setorial('salao')},previsaoDia,reservasDia,diaSemana:dow(now),agora:now,fluxo,gestorDia,embalagensDia,salao,atendimento};
 // 09/12-ae: pausa programada, falha de leitura e ausência real de pedidos, pela mesma regra da tela do Delivery.
 try{pan.delivery=estadoDelivery(v,now)}catch{pan.delivery=null}
 if(memoria)pan.mudancas=mudancas(memoria.pontos(),pan);
 return pan;
}

// ── O que mudou: memória curta das leituras NESTA tela (nada é gravado fora do navegador) ──────────────────────────
const resumo=pan=>({t:pan.observado,preparo:pan.producaoLida?pan.emPreparo.length:null,atrasados:pan.producaoLida?pan.emPreparo.filter(x=>x.passou>0).length:null,
 esperando:pan.logistica.fonteMotoboys!==null?pan.logistica.esperandoPreparo.length:null,parados:pan.logistica.fonteMotoboys!==null?pan.logistica.prontosParados.length:null,
 gargalo:pan.gargalo?.id??null,piores:pan.pracas.filter(p=>p.relacao==='pior').map(p=>p.id),nomes:Object.fromEntries(pan.pracas.map(p=>[p.id,p.nome])),
 ent:pan.fluxo?.entradas[30]??null,sai:pan.fluxo?.saidas[30]??null});
export function criarMemoriaTurno({janelaMin=45}={}){
 const pontos=[];
 return {registrar(pan){if(!pan||pan.semLeitura)return;if(pontos.length&&pan.observado<=pontos.at(-1).t)return;pontos.push(resumo(pan));while(pontos[0].t<pan.observado-janelaMin*MIN)pontos.shift()},
  pontos:()=>pontos.slice(),limpar(){pontos.length=0}};
}
/** Compara a leitura atual com a de ~10 min atrás (no mínimo 5 min). Só muda o que passou de um limiar. */
export function mudancas(pontos,pan,{minMin=5,alvoMin=10}={}){
 if(pan.semLeitura)return null;
 const a=resumo(pan),velhos=pontos.filter(p=>p.t<=a.t-minMin*MIN);
 if(!velhos.length)return {semBase:true,desde:pontos[0]?.t??a.t};
 const alvo=a.t-alvoMin*MIN,b=velhos.reduce((x,y)=>Math.abs(y.t-alvo)<Math.abs(x.t-alvo)?y:x),it=[];
 const tem=k=>a[k]!==null&&b[k]!==null,seta=k=>b[k]+' → '+a[k];
 if(tem('preparo')&&Math.abs(a.preparo-b.preparo)>=5)it.push({texto:'Em preparo: '+seta('preparo')+' pedidos.',pior:a.preparo>b.preparo});
 if(tem('atrasados')&&a.atrasados!==b.atrasados&&(b.atrasados===0||a.atrasados===0||Math.abs(a.atrasados-b.atrasados)>=2))it.push({texto:'Além do prazo: '+seta('atrasados')+'.',pior:a.atrasados>b.atrasados});
 if(tem('esperando')&&Math.abs(a.esperando-b.esperando)>=2)it.push({texto:'Entregadores esperando pedido: '+seta('esperando')+'.',pior:a.esperando>b.esperando});
 if(tem('parados')&&a.parados!==b.parados&&(b.parados===0||a.parados===0||Math.abs(a.parados-b.parados)>=2))it.push({texto:'Prontos sem entregador: '+seta('parados')+'.',pior:a.parados>b.parados});
 const nome=id=>a.nomes[id]??b.nomes[id]??PRACAS[id]??id;
 if(a.gargalo!==b.gargalo)it.push(a.gargalo?{texto:(b.gargalo?'O acúmulo passou de '+nome(b.gargalo)+' para '+nome(a.gargalo):nome(a.gargalo)+' começou a acumular')+'.',pior:true}:{texto:nome(b.gargalo)+' deixou de acumular.',pior:false});
 for(const id of a.piores.filter(x=>!b.piores.includes(x)))it.push({texto:nome(id)+' ficou mais lenta que o próprio normal.',pior:true});
 for(const id of b.piores.filter(x=>!a.piores.includes(x)))it.push({texto:nome(id)+' voltou ao próprio ritmo.',pior:false});
 if(tem('ent')&&tem('sai')){const d=(a.ent-a.sai)-(b.ent-b.sai);if(Math.abs(d)>=6)it.push({texto:(d>0?'A entrada passou a superar a saída':'A saída alcançou a entrada')+' (30 min: '+b.ent+'/'+b.sai+' → '+a.ent+'/'+a.sai+' entraram/prontos).',pior:d>0})}
 return {semBase:false,base:b.t,minutos:Math.round((a.t-b.t)/MIN),itens:it};
}

// ── Síntese: o estado da operação numa frase, com o problema mais importante à frente ────────────────────────────
/** Título — detalhe, numa frase só (sem dois-pontos em sequência). */
const junta=p=>p.titulo+' — '+p.detalhe.charAt(0).toLowerCase()+p.detalhe.slice(1);
/** Problemas desta leitura, do mais grave ao menos grave. Cada um com a ação proporcional e a pergunta que aprofunda. */
export function problemas(pan){
 if(pan.semLeitura)return [];
 const out=[],L=pan.logistica,es=L.fonteMotoboys!==null?L.esperandoPreparo.length:0,pp=L.fonteMotoboys!==null?L.prontosParados.length:0,g=pan.gargalo;
 const at=pan.producaoLida?pan.emPreparo.filter(x=>x.passou>0).sort((a,b)=>b.passou-a.passou):[];
 if(es>=3&&es>pp)out.push({id:'aperto-producao',nivel:es>=5?'critico':'atencao',peso:90+es,titulo:'Aperto na produção',
  detalhe:plural(es,'entregador esperando','entregadores esperando')+' pedido em preparo'+(g?'; '+g.rotulo+' concentra '+g.unidades+' itens':'')+'.',
  acao:'Puxe primeiro os pedidos com entregador esperando'+(g?' e reforce '+g.rotulo:'')+'.',pergunta:'priorizar'});
 else if(es>=1)out.push({id:'entregador-esperando',nivel:'atencao',peso:60+es,titulo:es===1?'Entregador esperando pedido':es+' entregadores esperando pedido',
  detalhe:'Na loja, com o pedido ainda em preparo: '+L.esperandoPreparo.slice(0,2).map(a=>a.id).join(', ')+'.',acao:'Puxe esse'+(es>1?'s pedidos':' pedido')+' antes dos outros.',pergunta:'priorizar'});
 if(at.length){const x=at[0],grave=at.length>=3||x.passou>=15;
  out.push({id:'atrasados',nivel:grave?'critico':'atencao',peso:(grave?85:55)+at.length,titulo:at.length===1?'Um pedido além do prazo':at.length+' pedidos além do prazo',
   detalhe:'O mais atrasado: '+ident(x)+', '+x.passou+' min além'+(x.pracas.length?' ('+lista(x.pracas)+')':'')+'.',
   acao:at.length>=3?'Siga a ordem de prioridade e veja qual praça segura esses pedidos.':'Acompanhe '+(x.sequence?'a Comanda '+x.sequence:'o iFood '+x.code)+' até sair.',pergunta:at.length>=3?'priorizar':'atraso'})}
 if(pp>=2)out.push({id:'prontos-parados',nivel:pp>=4?'critico':'atencao',peso:(pp>=4?80:58)+pp,titulo:'Prontos esperando saída',
  detalhe:plural(pp,'pronto','prontos')+' há 10 min ou mais sem entregador.',acao:'Confirme a chegada do entregador no Gestor; se for entrega própria, avalie chamar mais um motoboy.',pergunta:'motoboys'});
 const lenta=pan.pracas.find(p=>p.relacao==='pior'&&p.piorHaMin!==null&&p.piorHaMin>=TENDENCIA_MIN&&p.comandas>0);
 if(g)out.push({id:'gargalo',nivel:'atencao',peso:50+g.unidades/4,titulo:g.rotulo+' acumulando',detalhe:g.unidades+' itens em '+g.comandas+' comandas'+(g.maisAntiga!==null&&g.maisAntiga!==undefined?', a mais antiga há '+g.maisAntiga+' min':'')+'.',
  acao:'Reforce '+g.rotulo+' antes das outras praças.',pergunta:'praca'});
 if(lenta&&lenta.id!==g?.id)out.push({id:'praca-lenta',nivel:'atencao',peso:45,titulo:lenta.nome+' abaixo do próprio ritmo',detalhe:lenta.agora+' min por comanda contra '+lenta.base+' min, há '+lenta.piorHaMin+' min.',
  acao:'Veja se '+lenta.nome+' precisa de mais uma pessoa ou de insumo.',pergunta:'praca'});
 const f=pan.fluxo;
 if(f&&f.entradas[30]>=12&&f.entradas[30]-f.saidas[30]>=8)out.push({id:'entrada-maior',nivel:'atencao',peso:40,titulo:'Entrada maior que a saída',
  detalhe:f.entradas[30]+' pedidos entraram e '+f.saidas[30]+' ficaram prontos nos últimos 30 min.',acao:'Se continuar assim, a fila de preparo cresce: antecipe reforço na praça mais carregada.',pergunta:'demanda'});
 if(f?.expedicao&&f.expedicao.mediana>=8)out.push({id:'saida-lenta',nivel:'atencao',peso:35,titulo:'Saída lenta depois do pronto',detalhe:'Mediana de '+f.expedicao.mediana+' min do pronto à saída ('+f.expedicao.n+' saídas na última hora).',
  acao:'Olhe a retirada: chegada do entregador e conferência de saída.',pergunta:'tempo'});
 const A=pan.atendimento,vivas=A?A.comandas.filter(c=>c.emAndamento).sort((a,b)=>(b.espera??-1)-(a.espera??-1)):[];
 if(A&&(A.naoLidas>0||vivas.length)){const c=vivas[0],pm=A.parcial?'Pelo menos ':'';
  out.push({id:'cliente-aguardando',nivel:'atencao',peso:52+Math.min(A.naoLidas+vivas.length,6),titulo:c?'Cliente esperando resposta':A.naoLidas===1&&!A.parcial?'Conversa de cliente sem leitura':'Conversas de cliente sem leitura',
   detalhe:(c?'iFood '+c.codigo+', pedido em andamento, '+(c.espera!==null?'espera há '+c.espera+' min':'esperando')+(c.naoLida?' sem leitura':'')+'.'+(A.aguardando>1?' '+pm+plural(A.aguardando,'conversa','conversas')+' de hoje aguardando no total.':'')
    :pm+plural(A.naoLidas,'conversa não lida','conversas não lidas')+' no chat do Gestor'+(A.maisAntiga!==null?'; a mais antiga espera há '+A.maisAntiga+' min':'')+'.')+' Leitura do chat às '+hora(A.lido)+'.',
   acao:'Responda pelo chat do Gestor de Pedidos'+(c?', começando pelo iFood '+c.codigo:'')+'.',pergunta:'atencao'})}
 // Setor: produção não recebe o que é só da expedição; salão vê a pressão da cozinha, não a fila de entregadores.
 const fora={producao:['prontos-parados','saida-lenta','cliente-aguardando'],salao:['prontos-parados','saida-lenta','entregador-esperando','cliente-aguardando']}[pan.setor]??[];
 const so=out.filter(p=>!fora.includes(p.id));
 if(pan.setor==='salao')for(const p of so)if(p.id==='aperto-producao')p.acao='A produção está pressionada pelo delivery: acompanhe na praça os pedidos do salão.';
 return so.sort((a,b)=>(b.nivel==='critico')-(a.nivel==='critico')||b.peso-a.peso);
}
/** Estado da operação: sem_leitura · parcial · calmo · atencao · critico, com título e detalhe curtos. */
export function sintese(pan){
 if(pan.semLeitura)return {estado:'sem_leitura',titulo:'Sem leitura atual',detalhe:(pan.observado?'A última foi às '+hora(pan.observado)+'. ':'')+'Não dá para afirmar nada até ela voltar; confira no Gestor.',problemas:[],acao:null};
 const ps=problemas(pan);
 if(ps.length){const p=ps[0];return {estado:p.nivel,titulo:p.titulo,detalhe:p.detalhe+(ps.length>1?' Mais '+plural(ps.length-1,'ponto de atenção','pontos de atenção')+'.':''),problemas:ps,acao:p.acao}}
 if(!pan.producaoLida){const d=pan.delivery;if(d&&['PAUSA_PROGRAMADA','RETOMANDO','FALHA_DE_LEITURA'].includes(d.estado))return {estado:'parcial',titulo:d.titulo,detalhe:d.texto,problemas:[],acao:null};
  return {estado:'parcial',titulo:'Leitura parcial',detalhe:'A lista de preparo do Gestor não chegou: sem ela, não vejo atraso de preparo, o que não quer dizer que não haja.',problemas:[],acao:null}}
 const f=pan.fluxo,partes=['nenhum pedido além do prazo'];
 if(pan.logistica.fonteMotoboys!==null)partes.push('nenhum entregador esperando');
 if(pan.atendimento&&!pan.atendimento.parcial&&pan.atendimento.aguardando===0&&['delivery','gerencia'].includes(pan.setor))partes.push('nenhum cliente aguardando resposta no chat');
 if(f&&f.entradas[30]>0)partes.push('entrada e saída próximas em 30 min ('+f.entradas[30]+' e '+f.saidas[30]+')');
 return {estado:'calmo',titulo:pan.emPreparo.length?'Operação fluindo':'Sem pedidos em preparo',detalhe:partes.join(', ').replace(/^n/,'N')+'. Nenhuma intervenção necessária agora.',problemas:[],acao:null};
}
/** Indicadores curtos para o setor, só os que a leitura tem. tom: neutro · atencao · critico. */
export function sinais(pan){
 if(pan.semLeitura)return [];
 const L=pan.logistica,f=pan.fluxo,at=pan.producaoLida?pan.emPreparo.filter(x=>x.passou>0).length:null,top=pan.pracas.find(p=>p.comandas>0);
 const todos={
  preparo:pan.producaoLida?{id:'preparo',rotulo:'Em preparo',valor:String(pan.emPreparo.length),tom:'neutro'}:null,
  atrasados:at===null?null:{id:'atrasados',rotulo:'Além do prazo',valor:String(at),tom:at>=3?'critico':at?'atencao':'neutro'},
  carga:pan.producaoLida&&top?{id:'carga',rotulo:'itens em '+top.nome,valor:String(top.unidades),tom:pan.gargalo?.id===top.id?'atencao':'neutro'}:null,
  esperando:L.fonteMotoboys!==null?{id:'esperando',rotulo:'Motoboy esperando',valor:String(L.esperandoPreparo.length),tom:L.esperandoPreparo.length>=3?'critico':L.esperandoPreparo.length?'atencao':'neutro'}:null,
  parados:L.fonteMotoboys!==null?{id:'parados',rotulo:'Prontos parados',valor:String(L.prontosParados.length),tom:L.prontosParados.length>=2?'atencao':'neutro'}:null,
  rota:L.resumo&&Number.isSafeInteger(L.resumo.rota)?{id:'rota',rotulo:'Em rota',valor:String(L.resumo.rota),tom:'neutro'}:null,
  fluxo:f?{id:'fluxo',rotulo:'Entrada · saída 30 min',valor:f.entradas[30]+' · '+f.saidas[30],tom:f.entradas[30]>=12&&f.entradas[30]-f.saidas[30]>=8?'atencao':'neutro'}:null,
  mesas:pan.salao?{id:'mesas',rotulo:'Mesas abertas',valor:String(pan.salao.mesas),tom:'neutro'}:null};
 const ordem={producao:['preparo','atrasados','carga','esperando'],delivery:['parados','esperando','rota','fluxo'],salao:['mesas','preparo','atrasados','carga'],gerencia:['preparo','atrasados','fluxo','rota']}[pan.setor]??['preparo','atrasados','carga','esperando'];
 return ordem.map(k=>todos[k]).filter(Boolean);
}
const BASE_SETOR={producao:['priorizar','praca','antecipar','mudou'],delivery:['motoboys','tempo','montagem','mudou'],salao:['praca','antecipar','atraso','mudou'],gerencia:['problema','demanda','comparar','mudou']};
/** Perguntas sugeridas agora: primeiro as que aprofundam os problemas desta leitura, depois as do setor. */
export function sugestoes(pan,atual=null,n=4){
 const ids=pan.semLeitura?['antecipar','mudou']:[...problemas(pan).map(p=>p.pergunta),...(BASE_SETOR[pan.setor]??BASE_SETOR.producao),'atencao','antecipar'];
 return [...new Set(ids)].filter(id=>id!==atual).slice(0,n);
}

const fato=texto=>({tipo:'fato',texto}),estimativa=texto=>({tipo:'estimativa',texto}),previsao=texto=>({tipo:'previsao',texto}),acao=texto=>({tipo:'acao',texto}),limite=texto=>({tipo:'limite',texto});
const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
/** Pergunta livre → uma das perguntas que a Tatá sabe responder (regras simples, sem IA). A ordem importa. */
export function intencao(pergunta){
 const q=norm(pergunta);
 if(/reserva|get ?in\b/.test(q))return 'reservas';
 if(/mudou|mudanc|novidade|piorou|melhorou|ultimos minutos|de novo\b|o que ha de novo/.test(q))return 'mudou';
 if(/sacola|embalag|montag|separ|conferen/.test(q))return 'montagem';
 if(/perdendo tempo|onde .*tempo|onde .*demor|tempo .*(expedi|saida|preparo)|(expedi\w*|saida) .*(lent|demor)/.test(q))return 'tempo';
 if(/dando conta|entrada|capacidade|demanda|volume|quantos pedidos|entrou|entraram/.test(q))return 'demanda';
 if(/problema|travad|travando|pior coisa|mais grave/.test(q))return 'problema';
 if(/motoboy|entregador|moto\b|expedi|logist|saida|despach|rota/.test(q))return 'motoboys';
 if(/antecip|proxim|\b(15|30|60)\b|prever|previs|vai acontecer|daqui|preparar para/.test(q))return 'antecipar';
 if(/compar|terca|segunda|quarta|quinta|sexta|sabado|domingo|semana|ontem|habitual|costum|outros dias|normal\b|desempenho/.test(q))return 'comparar';
 if(/atras|demor|lent|por que|porque|motivo|causa/.test(q))return 'atraso';
 if(/praca|ajuda|reforc|gargalo|cozinha|enrolad|combinad|dupla|quente/.test(q))return 'praca';
 if(/prioriz|primeiro|qual pedido|quais pedidos|comanda|urgente/.test(q))return 'priorizar';
 if(/atenc|agora|importa|merece|foco|resumo|como esta|situacao|tudo bem|como vamos/.test(q))return 'atencao';
 return null;
}
const semLeitura=pan=>[limite('Sem leitura atual da operação'+(pan.observado?' (última às '+hora(pan.observado)+')':'')+'. Não dá para dizer que está tudo bem: confira no Gestor até a leitura voltar.')];
const linhaPedido=x=>ident(x)+': '+(x.motoboy?'motoboy na loja e ainda em preparo':x.passou?x.passou+' min além do prazo':x.faltaPrazo!==null&&x.faltaPrazo!==undefined?'prazo em '+x.faltaPrazo+' min, ritmo pede ~'+x.esperadoFalta+' min':'em preparo')+' · '+lista(x.pracas);
const EMB=c=>/^BAG_/.test(c)?'sacola '+c.slice(4):/^BOX_/.test(c)?'embalagem '+c.slice(4):c;

const R={
 atencao(pan){
  const out=[],av=pan.avisos.filter(c=>c.nivel!=='info'),ps=problemas(pan),nv=n=>n==='critico'?'Crítico · ':'Atenção · ',linhas=av.slice(0,3).map(c=>({n:c.nivel,t:c.text}));
  // Nunca contradiz a síntese do topo: o que os problemas viram e os avisos do balão não cobrem entra aqui (atraso visto só
  // na lista de preparo, entrada maior que a saída, saída lenta, praça abaixo do próprio ritmo). Pedido já citado não repete.
  const dito=av.map(c=>c.text).join(' '),cods=t=>[...String(t).matchAll(/iFood (\d{4})/g)].map(m=>m[1]);let ppDito=av.some(c=>c.kind==='pronto');
  for(const p of ps){const cs=cods(p.detalhe);
   if(cs.length&&cs.every(c=>dito.includes('iFood '+c)))continue;
   if(p.id==='gargalo'&&dito.includes(pan.gargalo.rotulo))continue;
   if(p.id==='prontos-parados'){if(ppDito)continue;ppDito=true}
   linhas.push({n:p.nivel,t:junta(p)})}
  linhas.sort((a,b)=>(b.n==='critico')-(a.n==='critico'));for(const l of linhas.slice(0,6))out.push(fato(nv(l.n)+l.t));
  if((pan.setor==='delivery'||pan.setor==='gerencia')&&!ppDito){const pp=pan.logistica.prontosParados.length;if(pp)out.push(fato(plural(pp,'pronto parado','prontos parados')+' há 10 min ou mais sem entregador.'))}
  if(!out.length)out.push(fato(pan.producaoLida?'Nada pedindo intervenção agora: nenhum pedido atrasado, em risco ou com motoboy esperando nesta leitura.':'Sem aviso agora, mas a lista de preparo do Gestor está sem leitura: não dá para garantir que está tudo em dia.'));
  const g=pan.gargalo;if(g)out.push(acao('Reforce '+g.rotulo+': '+g.unidades+' itens em '+g.comandas+' comandas.'));
  const p30=pan.proximos.find(x=>x.h===30);if(pan.estimavel&&p30?.prontos>=3)out.push(estimativa('Pelo ritmo de hoje, cerca de '+p30.prontos+' pedidos devem ficar prontos nos próximos 30 min. Deixe a expedição pronta.'));
  return out},
 problema(pan){
  const ps=problemas(pan),out=[];
  if(!ps.length){
   if(!pan.producaoLida)return [limite('A lista de preparo do Gestor está sem leitura: não consigo apontar o maior problema de produção agora.')];
   return [fato('Nenhum problema relevante nesta leitura: nada além do prazo, nenhum entregador esperando, nenhuma praça acumulando.'),acao('Nenhuma intervenção necessária agora. Siga o ritmo normal.')]}
  const p=ps[0];out.push(fato(junta(p)),acao(p.acao));
  for(const x of ps.slice(1,3))out.push(fato('Depois: '+junta(x)));
  if(!pan.producaoLida)out.push(limite('Sem a lista de preparo do Gestor: atrasos de preparo podem não aparecer.'));
  return out},
 tempo(pan){
  const f=pan.fluxo,out=[];
  if(!f)return [limite('Sem os horários do iFood nesta leitura: não consigo separar preparo de expedição.')];
  const at=pan.producaoLida?pan.emPreparo.filter(x=>x.passou>0).length:null,es=pan.logistica.esperandoPreparo.length,P=f.producao,E=f.expedicao,W=f.esperandoRetirada;
  if(P)out.push(fato('Preparo: mediana de '+P.mediana+' min do pedido ao pronto ('+plural(P.n,'pedido pronto','pedidos prontos')+' na última hora).'));
  else out.push(limite('Poucos pedidos ficaram prontos na última hora para medir o preparo.'));
  if(E)out.push(fato('Expedição: mediana de '+E.mediana+' min do pronto à saída ('+plural(E.n,'saída registrada','saídas registradas')+' na última hora).'));
  else out.push(limite('Menos de 3 saídas com o horário do pronto registradas na última hora: não meço a expedição agora.'));
  if(W.length)out.push(fato(W.length===1?'1 pronto esperando retirada agora, há '+W[0].min+' min.':W.length+' prontos esperando retirada agora, o mais antigo há '+W[0].min+' min.'));
  if(at)out.push(fato(plural(at,'pedido','pedidos')+' em preparo além do prazo'+(es?' e '+plural(es,'entregador esperando','entregadores esperando')+' pedido':'')+'.'));
  const expLenta=(E&&E.mediana>=8)||W.filter(w=>w.min>=10).length>=2,prodLenta=(at??0)>=2||es>=2;
  if(expLenta&&prodLenta)out.push(acao('Há espera dos dois lados: preparo atrasado e pronto parado. Comece pelos pedidos com entregador esperando.'));
  else if(expLenta)out.push(acao('O tempo está indo depois do pronto: olhe a retirada (chegada do entregador e conferência de saída).'));
  else if(prodLenta)out.push(acao('O tempo está no preparo; depois do pronto a saída está'+(E?' ágil ('+E.mediana+' min)':' sem fila')+'. Foque nas praças.'));
  else if(at===null)out.push(limite('Sem a lista de preparo do Gestor: não vejo atraso de preparo agora, o que não quer dizer que não haja.'));
  else out.push(fato('Nenhum dos dois lados está segurando pedido agora.'));
  out.push(limite('Tempos registrados no iFood: mostram onde o tempo passa, não o motivo.'));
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
  const E=pan.fluxo?.expedicao;if(at.length&&E&&E.mediana<=4)out.push(fato('O atraso é de preparo, não de saída: depois do pronto, a mediana até sair é '+E.mediana+' min.'));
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
  if(L.esperandoPreparo.length)out.push(fato(plural(L.esperandoPreparo.length,'entregador esperando','entregadores esperando')+' pedido em preparo: '+L.esperandoPreparo.slice(0,2).map(a=>a.id).join(', ')+(L.esperandoPreparo.length>2?' e mais '+(L.esperandoPreparo.length-2):'')+'.'));
  if(L.prontosParados.length)out.push(fato(plural(L.prontosParados.length,'pronto parado','prontos parados')+' há 10 min ou mais sem entregador.'));
  if(L.resumo)out.push(fato('Gestor: '+L.resumo.prontos+' prontos, '+L.resumo.rota+' em rota, '+L.resumo.chegada+' com entregador na loja.'));
  if(L.proprias)out.push(fato(L.proprias.length?'Entregas próprias: '+L.proprias.map(t=>t.nome+' '+({preparando_saida:'saindo',em_rota:'em rota',retornando:'retornando',sem_atualizacao:'sem atualização'}[t.estado]??'a conferir')).join(', ')+'.':'Nenhuma entrega própria em rota.'));
  const p30=pan.estimavel?pan.proximos.find(x=>x.h===30)?.prontos??0:0;if(pan.estimavel)out.push(estimativa('Pelo ritmo de hoje, cerca de '+plural(p30,'pedido deve ficar pronto','pedidos devem ficar prontos')+' em 30 min.'));
  // Falta de motoboy = pronto sem entregador. Entregador esperando pedido é o contrário: falta pedido, não motoboy.
  // O que é iFood e o que é entrega própria a leitura não separa nos prontos parados: a ação diz as duas saídas.
  if(L.fonteMotoboys!==null){const pp=L.prontosParados.length,es=L.esperandoPreparo.length;
   if(es>=3&&es>pp)out.push(acao('Agora o aperto está na produção, não nos motoboys: '+es+' entregadores esperando pedido em preparo'+(pp?' contra '+plural(pp,'pronto parado','prontos parados'):'')+'. Puxe esses pedidos primeiro (Quais pedidos devo priorizar?).'));
   else if(pp>=2)out.push(acao('Pode faltar entregador: '+pp+' prontos sem entregador há 10 min ou mais'+(p30>=3?' e mais ~'+p30+' ficando prontos em 30 min':'')+'. Se forem de entrega própria, avalie chamar mais motoboys ou acionar o Entregas; se forem iFood, confirme a chegada do entregador no Gestor.'));
   else if(pp===1)out.push(acao('Atenção a um pronto sem entregador; ainda não indica falta de motoboy.'));
   else out.push(fato('Nenhum pronto esperando entregador agora'+(p30>=4?', mas ~'+p30+' devem ficar prontos em 30 min: confira quem está disponível.':': por enquanto não falta entregador.')))}
  if(L.comVolta&&L.proprias){
   for(const t of L.proprias){if(t.baseVolta==='plano_vencido')out.push(limite(t.nome+' passou da volta prevista pelo plano de saída; a Central ainda não tem hora nova.'));
    else if(t.volta!==null)out.push(estimativa(t.nome+' deve voltar por volta das '+hora(t.volta)+(t.baseVolta==='gps'?' (Central: posição real e ruas).':' (Central: plano de saída).')))}
   if(L.cadastrados!==null)out.push(fato('Motoboys da casa: '+plural(L.cadastrados,'cadastrado','cadastrados')+'; '+plural(L.proprias.length,'viagem própria aberta','viagens próprias abertas')+'.'));
   out.push(limite('A Central não registra quem está no turno: quem não está em viagem não é, só por isso, motoboy livre.'))}
  else out.push(limite('A nuvem não vê quantos motoboys próprios estão livres nem a hora de retorno; a Central do caixa mostra isso.'));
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
  const rv=pan.reservasDia?.hoje;if(rv?.total.reservas)out.push(fato(linhaReservas('Reservas de hoje',rv)));
  const g=pan.gargalo;if(g)out.push(acao('Antes de tudo: '+g.rotulo+' já concentra '+g.unidades+' itens.'));
  const f=pan.fluxo;if(f&&f.entradas[30]>=12&&f.entradas[30]-f.saidas[30]>=8)out.push(acao('Entraram '+f.entradas[30]+' pedidos e ficaram prontos '+f.saidas[30]+' em 30 min: prepare reforço antes que a fila cresça.'));
  const sac=(pan.montagem.sacolas??[]).length;if(sac)out.push(acao('Montagem: '+plural(sac,'pedido com duas ou mais sacolas','pedidos com duas ou mais sacolas')+' a caminho; separe as sacolas.'));
  out.push(limite('Previsão e referência não são fila: servem para se preparar, não para cobrar a equipe.'));
  return out},
 mudou(pan){
  const m=pan.mudancas;
  if(!m)return [limite('Ainda não acompanho esta tela há tempo suficiente para dizer o que mudou.')];
  if(m.semBase)return [limite('Acompanho a operação nesta tela desde '+hora(m.desde)+'. Com 5 minutos de leitura consigo dizer o que mudou.')];
  if(!m.itens.length)return [fato('Nada relevante mudou nos últimos '+m.minutos+' min (desde '+hora(m.base)+').'),limite('Mudanças pequenas (menos de 5 pedidos em preparo, 2 entregadores) não entram.')];
  const piorou=m.itens.filter(x=>x.pior).length,melhorou=m.itens.length-piorou;
  return [...m.itens.map(x=>fato(x.texto)),fato(piorou&&!melhorou?'Em resumo: piorou desde '+hora(m.base)+'.':melhorou&&!piorou?'Em resumo: melhorou desde '+hora(m.base)+'.':'Mudanças nos dois sentidos desde '+hora(m.base)+'.'),limite('Comparado com a leitura das '+hora(m.base)+', nesta tela.')]},
 demanda(pan){
  const f=pan.fluxo,out=[];
  if(!f)return [limite('Sem os horários dos pedidos do iFood nesta leitura: não comparo entrada e saída.')];
  out.push(fato('Últimos 30 min: entraram '+plural(f.entradas[30],'pedido','pedidos')+' e '+plural(f.saidas[30],'ficou pronto','ficaram prontos')+'. Última hora: '+f.entradas[60]+' e '+f.saidas[60]+'.'));
  const s=f.entradas[30]-f.saidas[30],top=pan.pracas.find(p=>p.comandas>0);
  if(f.entradas[30]>=12&&s>=8)out.push(acao('A entrada está maior que a saída: se continuar, a fila de preparo cresce. Antecipe reforço em '+(top?top.nome:'a praça mais carregada')+'.'));
  else if(f.saidas[30]-f.entradas[30]>=8)out.push(fato('A produção está tirando mais do que entra: a fila está diminuindo.'));
  else if(f.entradas[60]===0)out.push(fato('Nenhum pedido novo do iFood na última hora.'));
  else{const at=pan.producaoLida?pan.emPreparo.filter(x=>x.passou>0).length:0,es=pan.logistica.esperandoPreparo.length;
   if(at||es)out.push(fato((s<=3?'Entrada e saída no mesmo ritmo nos últimos 30 min':'Entrou mais do que ficou pronto ('+f.entradas[30]+' e '+f.saidas[30]+')')+', mas a produção está atrasada: '+[at?plural(at,'pedido além do prazo','pedidos além do prazo'):null,es?plural(es,'entregador esperando pedido','entregadores esperando pedido'):null].filter(Boolean).join(' e ')+'.'));
   else if(s>=4)out.push(fato('Entrou mais do que ficou pronto ('+f.entradas[30]+' e '+f.saidas[30]+'), ainda sem atraso: vale acompanhar a fila.'));
   else out.push(fato('Entrada e saída próximas: a produção está acompanhando a demanda.'))}
  if(pan.gestorDia){const g=pan.gestorDia;out.push(fato('Hoje no Gestor: '+(g.almoco??'—')+' pedidos no almoço e '+(g.jantar??'—')+' no jantar até agora (contagem parcial).'+(Number.isSafeInteger(g.unificado)?' Pedidos do dia no Delivery: '+g.unificado+(g.completo?' (iFood '+g.total+', App '+g.app+', Celular '+g.celular+')':' (só iFood, App e Celular sem leitura agora)')+'.':'')))}
  const pd=pan.previsaoDia;if(pd?.delivery)out.push(previsao('Previsão do dia para o delivery: ~'+Math.round(pd.delivery.total)+' itens (modelo '+pd.modelo+'). É do dia inteiro: não vira meta por hora.'));
  const r30=pan.ref.delivery?.rows.find(r=>r.id==='30');if(r30&&Number.isFinite(r30.d))out.push(previsao('Referência histórica para '+r30.start+'–'+r30.end+': ~'+Math.round(r30.d)+' pedidos de delivery.'));
  out.push(limite('Contagem pelos pedidos do iFood vistos nesta leitura; cancelados ficam de fora. Salão e app da casa não entram.'));
  return out},
 reservas(pan){
  const r=pan.reservasDia,out=[];
  if(r?.hoje)out.push(fato(linhaReservas('Hoje',r.hoje)));else out.push(limite('Sem leitura de reservas do Get In para hoje nesta nuvem: não digo que não há reservas.'));
  if(r?.amanha)out.push(fato(linhaReservas('Amanhã',r.amanha)));
  if(r?.hoje?.duplicidades)out.push(fato('O Get In marcou '+plural(r.hoje.duplicidades,'possível duplicidade','possíveis duplicidades')+' hoje: confira no Get In.'));
  out.push(limite('Reserva registrada não é comparecimento nem capacidade. Reserva feita depois da coleta não aparece aqui; nomes e mesas ficam no Get In.'));
  return out},
 montagem(pan){
  const m=pan.montagem,out=[];
  if(m.sacolas===null)out.push(limite('Sem leitura da regra de sacolas agora.'));
  else if(m.sacolas.length)out.push(acao('Duas ou mais sacolas: '+m.sacolas.slice(0,4).map(x=>x.id+' ('+x.detail+')').join(' · ')+(m.sacolas.length>4?' e mais '+(m.sacolas.length-4):'')+'.'));
  else out.push(fato('Nenhum pedido ativo com duas ou mais sacolas pela regra de montagem.'));
  if(m.soQuentes?.length)out.push(fato(plural(m.soQuentes.length,'pedido só de quentes','pedidos só de quentes')+' em preparo: confira a temperatura na saída.'));
  if(m.itemUnico?.length)out.push(fato(plural(m.itemUnico.length,'comanda com um item só','comandas com um item só')+': confira que nada ficou para trás.'));
  const pr=pan.logistica.prontos.length;if(pr)out.push(fato(plural(pr,'pronto aguardando','prontos aguardando')+' retirada: monte e feche estes primeiro.'));
  const ed=pan.embalagensDia;if(ed?.itens.length){const bx=ed.itens.filter(x=>!/^BAG_/.test(x.code)).slice(0,3),bg=ed.itens.filter(x=>/^BAG_/.test(x.code));
   out.push(fato('Saíram hoje, em '+ed.pedidos+' pedidos conhecidos: '+[...bx.map(x=>x.quantity+' '+EMB(x.code)),bg.length?'sacolas '+bg.map(x=>x.quantity+' '+x.code.slice(4)).join(', '):null].filter(Boolean).join(' · ')+'. Confira o estoque dessas.'))}
  out.push(limite('Sacolas pela regra de montagem (Academia), de referência: a conferência na bancada decide.'));
  return out}
};
/** Resposta determinística: {intencao, titulo, itens:[{tipo,texto}]}. */
export function responder(pergunta,pan){
 const id=PERGUNTAS.some(p=>p.id===pergunta)?pergunta:intencao(pergunta);
 if(!id)return {intencao:null,titulo:'Ainda não sei responder isso',itens:[limite('Eu respondo sobre: '+PERGUNTAS.map(p=>p.texto.replace('?','').toLowerCase()).join('; ')+'.')]};
 const titulo=id==='reservas'?'Quantas reservas temos?':PERGUNTAS.find(p=>p.id===id).texto;
 if(pan.semLeitura&&id!=='reservas'){const it=semLeitura(pan);if(id==='antecipar'&&pan.previsaoDia)it.push(...R.antecipar({...pan,producaoLida:false,ref:{},montagem:{sacolas:null},gargalo:null,fluxo:null}).filter(x=>x.tipo==='previsao'));return {intencao:id,titulo,itens:it}}
 // 09/12-ae: sem a lista de preparo, a resposta começa dizendo se é pausa programada, retomada ou falha de leitura.
 const d=pan.delivery,ctx=id!=='reservas'&&!pan.producaoLida&&d&&['PAUSA_PROGRAMADA','RETOMANDO','FALHA_DE_LEITURA'].includes(d.estado)?[limite(d.texto)]:[];
 return {intencao:id,titulo,itens:[...ctx,...R[id](pan)]};
}
