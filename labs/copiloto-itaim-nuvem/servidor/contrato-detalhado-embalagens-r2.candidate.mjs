import {validOperationalReport} from './operational-daily-r5.candidate.mjs';
// V124 detailed source contract. Owner-only; read-only; no free text or native identifiers.
import {canonical,bytes} from './transporte-dois-leitores-v1.mjs';
export {canonical,bytes};
const keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===k.split(' ').sort().join('|');
const n=x=>Number.isSafeInteger(x)&&x>=0;
const q=x=>Number.isFinite(x)&&x>0&&x<=100000;
const code=(x,l=32)=>x===null||(typeof x==='string'&&x.length>=1&&x.length<=l&&/^[A-Za-z0-9.]+$/.test(x));
const hex=(x,l)=>typeof x==='string'&&x.length===l&&/^[a-f0-9]+$/.test(x);
const station=x=>x===null||(typeof x==='string'&&/^[a-z_]{2,32}$/.test(x));
const date=(x,max)=>n(x)&&x<=max;
const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
const SUFIXO_CLASSES=new Set(['correspondencia_comprovada','complemento_nao_lido_pela_teknisa']); // Q-049 (09/12)
const evidenceClasses=new Set(['correspondencia_comprovada','complemento_nao_lido_pela_teknisa','observacao_nao_lida_pela_teknisa','observacao_divergente','relacoes_nao_confirmadas']);
const unknownEvidence=()=>({estado:'UNKNOWN',evento:null,em:null,classe:null});
const validEvidence=(g,max)=>keys(g,'estado evento em classe')&&(g.estado==='UNKNOWN'?g.evento===null&&g.em===null&&g.classe===null:g.estado==='TERMINAL_RECORDED'&&['CONCLUDED','CANCELLED'].includes(g.evento)&&date(g.em,max)&&evidenceClasses.has(g.classe));
const validCachePreparation=(p,max)=>keys(p,'cache_written_at confirmed_at basis')&&p.basis==='CACHE_ONLY'&&date(p.cache_written_at,max)&&max-p.cache_written_at<=90000&&date(p.confirmed_at,max)&&max-p.confirmed_at<=7200000;
const validForecast=(p,max)=>keys(p,'basis scope day issued_at history_cutoff issue_sha256 history_days models official authority live_adjustment')&&p.basis==='V134_FROZEN_EXPERIMENT'&&p.scope==='MES_PKR_LOG_OBSERVED'&&p.day===day(max)&&p.history_cutoff===day(Date.parse(p.day+'T12:00:00Z')-86400000)&&date(p.issued_at,max)&&day(p.issued_at)===p.day&&p.issued_at<Date.parse(p.day+'T10:45:00-03:00')&&hex(p.issue_sha256,64)&&n(p.history_days)&&p.history_days>=8&&p.history_days<=1000&&p.official===false&&p.authority===false&&p.live_adjustment===false&&keys(p.models,'fixed calendar_analog seasonal_trend')&&Object.values(p.models).every(x=>keys(x,'hourly timed')&&Number.isFinite(x.timed)&&x.timed>=0&&x.timed<=100000&&Array.isArray(x.hourly)&&x.hourly.length===24&&x.hourly.every(y=>Number.isFinite(y)&&y>=0&&y<=100000)&&Math.abs(x.hourly.reduce((a,b)=>a+b,0)-x.timed)<=.001);
const validAcademia=p=>p===null||(keys(p,'basis minimum exact internal cans bottles physical action_authorized')&&p.basis==='ACADEMIA_PINNED_EXACT_MATCH'&&Number.isSafeInteger(p.minimum)&&p.minimum>=1&&p.minimum<=9&&(p.exact===null||Number.isSafeInteger(p.exact)&&p.exact>=p.minimum&&p.exact<=9)&&[p.internal,p.cans,p.bottles].every(x=>typeof x==='boolean')&&(p.minimum<2||p.cans||p.bottles)&&(p.minimum!==1||p.internal||p.exact===1)&&p.physical===null&&p.action_authorized===false);
const validProgress=(p,max)=>p===null||(keys(p,'basis state ready_at last_at match physical')&&p.basis==='PROVIDER_EVENT_EXACT_REVISION'&&['READY_RECORDED','DEPARTURE_RECORDED','READY_HISTORY_ONLY'].includes(p.state)&&date(p.ready_at,max)&&date(p.last_at,max)&&p.ready_at>0&&p.last_at>=p.ready_at&&(p.state!=='READY_RECORDED'||p.ready_at===p.last_at)&&evidenceClasses.has(p.match)&&p.physical===null);
const validPackaging=p=>p===null||(keys(p,'basis review rule_count internal_separation size physical_count action_authorized')&&p.basis==='EXACT_REVISION_DOCUMENT_RULE'&&p.physical_count===null&&p.action_authorized===false&&(p.review==='ONE_BAG_RULE'?p.rule_count===1&&p.internal_separation===null&&[null,'P','M','G'].includes(p.size):p.review==='MEASURE_EXTERNAL_BAGS'&&p.rule_count===null&&p.internal_separation===true&&p.size===null));
const validTiming=(p,max)=>p===null||((keys(p,'inicio deadline ready latest claim kind physical')||keys(p,'inicio deadline ready latest claim kind physical cache_preparation'))&&(!Object.hasOwn(p,'cache_preparation')||p.ready===null&&validCachePreparation(p.cache_preparation,max))&&p.kind==='PROVIDER_RECORDED_TIMING'&&p.physical===null&&date(p.inicio,max)&&date(p.latest,max)&&p.deadline-p.inicio>=60000&&p.deadline-p.inicio<=14400000&&n(p.deadline)&&p.deadline%1000===p.inicio%1000&&(p.ready===null||date(p.ready,max)&&p.ready>=p.inicio)&&typeof p.claim==='string'&&/^[A-Z][A-Z0-9_]{1,60}$/.test(p.claim)&&p.claim!=='CANCELLED');
const healthAge=x=>x===null||(n(x)&&x<=2592000);
const validHealth=(h,max)=>keys(h,'verdict checked_at heartbeat_s last_success_s checkpoint_s recent_progress')&&['HEALTHY','DEGRADED','STALLED','DOWN','FATAL','UNKNOWN'].includes(h.verdict)&&date(h.checked_at,max)&&max-h.checked_at<=180000&&[h.heartbeat_s,h.last_success_s,h.checkpoint_s].every(healthAge)&&h.recent_progress===(h.verdict==='HEALTHY'&&h.heartbeat_s!==null&&h.heartbeat_s<=30&&h.last_success_s!==null&&h.last_success_s<=180&&h.checkpoint_s!==null&&h.checkpoint_s<=180);
const salonReasons=new Set(['DEFERRED_PROTECT_OPERATION','SOURCE_ERROR','FEED_ERROR','FEED_CATCHING_UP','NO_CAPTURE_YET','STALE_OR_UNAVAILABLE','SOURCE_CHANGED','SOURCE_UNAVAILABLE']);
const unknownS=(reason=null)=>({status:'UNKNOWN',mesas:null,linhas:null,...(salonReasons.has(reason)?{reason}:{})});
const unknownD=()=>({status:'UNKNOWN',orders:null,lines:null,retained:null,dailyTotal:null});
// 06/12 (contrato v2): a lista vale pela última RELEITURA PROVADA, não só pela última MUDANÇA de pedido. A prova é a
// delivery_health assinada do MESMO pacote, já validada acima por validHealth: recent_progress=true só existe com
// HEALTHY e as duas idades inteiras <= 180 s. Vale o instante mais antigo entre o último sucesso e o checkpoint; precisa
// estar a <= 180 s do relógio de quem valida e no mesmo dia da lista. Como a mudança já passou de 180 s, a releitura é
// necessariamente posterior a ela. latest_observed_at continua sendo a última mudança; lista vazia continua inválida.
const releituraProvada=(v,d,now)=>{const h=v.delivery_health;if(h?.recent_progress!==true)return false;const reob=h.checked_at-1000*Math.max(h.last_success_s,h.checkpoint_s);return now-reob<=180000&&day(reob)===d.day};
function validateDetailBase(v,now){
 if(!(keys(v,'schema unit captured_at mode coverage_complete operational_authority combined_total salao delivery')||keys(v,'schema unit captured_at mode coverage_complete operational_authority combined_total salao delivery delivery_health')||keys(v,'schema unit captured_at mode coverage_complete operational_authority combined_total salao delivery forecast')||keys(v,'schema unit captured_at mode coverage_complete operational_authority combined_total salao delivery delivery_health forecast'))||v.schema!=='deliveryos-detail@1'||v.unit!=='ITAIM'||v.mode!=='SHADOW_READ_ONLY'||v.coverage_complete!==false||v.operational_authority!==false||v.combined_total!==null||!date(v.captured_at,now)||now-v.captured_at>180000)return false;
 if(Object.hasOwn(v,'forecast')&&!validForecast(v.forecast,v.captured_at))return false;
 if(Object.hasOwn(v,'delivery_health')&&!validHealth(v.delivery_health,v.captured_at))return false;
 const s=v.salao,d=v.delivery;
 if(s?.status==='UNKNOWN'){if(!(keys(s,'status mesas linhas')||keys(s,'status mesas linhas reason')&&salonReasons.has(s.reason))||s.mesas!==null||s.linhas!==null)return false;}
 else{
  if(!keys(s,'status observed_at source_sha256 feed_sha256 mesas linhas pending conflicts')||s.status!=='OBSERVED_SHADOW'||!date(s.observed_at,v.captured_at)||now-s.observed_at>180000||!hex(s.source_sha256,64)||!hex(s.feed_sha256,64)||!Array.isArray(s.mesas)||s.mesas.length>1000||!Array.isArray(s.linhas)||s.linhas.length>6000||!n(s.pending)||!n(s.conflicts))return false;
  const ids=new Set(),sessionRefs=new Map();for(const x of s.mesas){if(!keys(x,'mesa ref pessoas abertura')||!n(x.mesa)||x.mesa<1||ids.has(x.mesa)||!hex(x.ref,24)||!(x.pessoas===null||n(x.pessoas))||!date(x.abertura,s.observed_at))return false;ids.add(x.mesa);sessionRefs.set(x.mesa,x.ref)}
  const lineRefs=new Set(),hasIdentity=s.linhas.some(x=>Object.hasOwn(x,'item_ref')||Object.hasOwn(x,'sessao_ref')||Object.hasOwn(x,'observacao_rev'));
  if(hasIdentity&&new Set(sessionRefs.values()).size!==sessionRefs.size)return false;
  for(const x of s.linhas){if(!(hasIdentity?keys(x,'mesa comanda_ref sku quantidade lancado praca_referencia item_ref sessao_ref observacao_rev')&&hex(x.item_ref,24)&&!lineRefs.has(x.item_ref)&&x.sessao_ref===sessionRefs.get(x.mesa)&&hex(x.observacao_rev,64):keys(x,'mesa comanda_ref sku quantidade lancado praca_referencia'))||!ids.has(x.mesa)||!hex(x.comanda_ref,12)||!code(x.sku)||!q(x.quantidade)||!(x.lancado===null||date(x.lancado,s.observed_at))||!station(x.praca_referencia))return false;if(hasIdentity)lineRefs.add(x.item_ref)}
 }
 if(d?.status==='UNKNOWN'){if(!keys(d,'status orders lines retained dailyTotal')||d.orders!==null||d.lines!==null||d.retained!==null||d.dailyTotal!==null)return false;}
 else{
  if(!keys(d,'status day latest_observed_at orders lines retained dailyTotal')||d.status!=='OBSERVED_PARTIAL'||d.day!==day(v.captured_at)||!date(d.latest_observed_at,v.captured_at)||now-d.latest_observed_at>180000&&!releituraProvada(v,d,now)||!Array.isArray(d.orders)||d.orders.length>250||d.retained!==d.orders.length||!n(d.lines)||d.lines>6000||d.dailyTotal!==null)return false;
  let count=0,latest=0;const seen=new Set();for(const x of d.orders){if(!(keys(x,'ref codigo_curto revisao observado_em turno retido itens')||keys(x,'ref codigo_curto revisao observado_em turno retido itens gestor')||keys(x,'ref codigo_curto revisao observado_em turno retido itens gestor prazo')||keys(x,'ref codigo_curto revisao observado_em turno retido itens gestor prazo embalagem')||keys(x,'ref codigo_curto revisao observado_em turno retido itens gestor prazo embalagem andamento')||keys(x,'ref codigo_curto revisao observado_em turno retido itens gestor prazo embalagem andamento academia'))||(Object.hasOwn(x,'academia')&&(!validAcademia(x.academia)||x.academia!==null&&x.retido!==false))||(Object.hasOwn(x,'andamento')&&(!validProgress(x.andamento,v.captured_at)||x.andamento!==null&&x.gestor?.estado==='TERMINAL_RECORDED'))||(Object.hasOwn(x,'embalagem')&&(!validPackaging(x.embalagem)||x.embalagem!==null&&x.retido!==false))||(Object.hasOwn(x,'prazo')&&!validTiming(x.prazo,v.captured_at))||(Object.hasOwn(x,'gestor')&&!validEvidence(x.gestor,v.captured_at))||!hex(x.ref,24)||seen.has(x.ref)||!code(x.codigo_curto,12)||!hex(x.revisao,64)||!date(x.observado_em,d.latest_observed_at)||![null,'ALMOCO','JANTAR'].includes(x.turno)||![null,true,false].includes(x.retido)||!Array.isArray(x.itens)||x.itens.length>200)return false;seen.add(x.ref);latest=Math.max(latest,x.observado_em);count+=x.itens.length;for(const i of x.itens){if(!keys(i,'sku codigo_arvore quantidade praca_referencia')||!code(i.sku)||!code(i.codigo_arvore)||!(i.quantidade===null||q(i.quantidade))||!station(i.praca_referencia))return false}}
  if(!d.orders.length||latest!==d.latest_observed_at||count!==d.lines)return false;
 }
 return true;
}
function timingProjection(p,max,offset){if(!p)return null;const {cache_preparation,...rest}=p;if(!validTiming(rest,max))return null;const cache=cache_preparation?{...cache_preparation,cache_written_at:cache_preparation.cache_written_at-offset}:null;return cache&&validCachePreparation(cache,max)&&rest.ready===null?{...rest,cache_preparation:cache}:rest}
export function projectDetail(v,offset=0){
 const s=v.salao,d=v.delivery,t=x=>x===null?null:x-offset;
 const projected={schema:'deliveryos-detail@1',unit:'ITAIM',captured_at:t(v.captured_at),mode:'SHADOW_READ_ONLY',coverage_complete:false,operational_authority:false,combined_total:null,...(v.delivery_health&&validHealth({...v.delivery_health,checked_at:t(v.delivery_health.checked_at)},t(v.captured_at))?{delivery_health:{...v.delivery_health,checked_at:t(v.delivery_health.checked_at)}}:{}),...(validForecast(v.forecast,t(v.captured_at))?{forecast:v.forecast}:{}),
 salao:s.status==='OBSERVED_SHADOW'?{status:s.status,observed_at:t(s.observed_at),source_sha256:s.source_sha256,feed_sha256:s.feed_sha256,pending:s.pending,conflicts:s.conflicts,mesas:s.mesas.map(x=>({mesa:x.mesa,ref:x.ref,pessoas:x.pessoas,abertura:x.abertura})),linhas:s.linhas.map(x=>({mesa:x.mesa,comanda_ref:x.comanda_ref,...(Object.hasOwn(x,'item_ref')?{item_ref:x.item_ref,sessao_ref:x.sessao_ref,observacao_rev:x.observacao_rev}:{}),sku:x.sku,quantidade:x.quantidade,lancado:x.lancado,praca_referencia:x.praca_referencia}))}:unknownS(s.reason),
 delivery:d.status==='OBSERVED_PARTIAL'?{status:d.status,day:d.day,latest_observed_at:t(d.latest_observed_at),orders:d.orders.map(x=>({ref:x.ref,codigo_curto:x.codigo_curto,revisao:x.revisao,gestor:x.gestor?.estado==='TERMINAL_RECORDED'&&validEvidence(x.gestor,t(v.captured_at))?x.gestor:unknownEvidence(),prazo:timingProjection(x.prazo,t(v.captured_at),offset),embalagem:x.retido===false&&validPackaging(x.embalagem)?x.embalagem:null,academia:x.retido===false&&validAcademia(x.academia)?x.academia:null,andamento:x.gestor?.estado!=='TERMINAL_RECORDED'&&validProgress(x.andamento,t(v.captured_at))?x.andamento:null,observado_em:t(x.observado_em),turno:x.turno,retido:x.retido,itens:x.itens.map(i=>({sku:i.sku,codigo_arvore:i.codigo_arvore,quantidade:i.quantidade,praca_referencia:i.praca_fonte==='SHADOW_DECISION_EXACT_REVISION'?i.praca_referencia:null}))})),lines:d.lines,retained:d.retained,dailyTotal:null}:unknownD()};
 // Validate each independently before signing; a bad channel cannot suppress its companion.
 const now=projected.captured_at,base={...projected,salao:unknownS(),delivery:unknownD()};
 if(!validateDetail(base,now))return base;
 if(!validateDetail({...base,salao:projected.salao},now))projected.salao=unknownS();
 if(!validateDetail({...base,delivery:projected.delivery},now))projected.delivery=unknownD();
 return projected;
}
export function readDetail(v,now){
 if(!v||!validateDetail(v,v.captured_at)||!date(v.captured_at,now)||now-v.captured_at>180000)return null;
 const o={...v,salao:v.salao.status==='OBSERVED_SHADOW'&&now-v.salao.observed_at>180000?unknownS('STALE_OR_UNAVAILABLE'):v.salao,delivery:v.delivery.status==='OBSERVED_PARTIAL'&&now-v.delivery.latest_observed_at>180000?unknownD():v.delivery};
 if(Object.hasOwn(o,'operational_daily')&&!validOperationalReport(o.operational_daily,now))delete o.operational_daily;
 if(o.delivery.status!=='OBSERVED_PARTIAL'){delete o.order_context;delete o.packaging_advice;}
 return validateDetail(o,now)?o:null;
}
export async function verifyDetail(e,sig,key,now){
 if(!keys(e,'schema source issued_at sequence observation')||e.schema!=='deliveryos-signed-detail@1'||e.source!=='itaim-reader-detail'||!n(e.sequence)||e.sequence!==e.observation?.captured_at||!date(e.issued_at,now)||now-e.issued_at>60000||e.issued_at<e.sequence||!validateDetail(e.observation,now)||!(sig instanceof Uint8Array)||sig.length!==64)return false;
 try{return await crypto.subtle.verify('Ed25519',key,sig,bytes(e))}catch{return false}
}
export function validateDetail(v,now){if(!v||typeof v!=='object'||Array.isArray(v))return false;const {operational_daily,order_context,packaging_advice,...base}=v;return validateDetailBase(base,now)&&(!Object.hasOwn(v,'operational_daily')||validOperationalReport(operational_daily,v.captured_at))&&(!Object.hasOwn(v,'order_context')||validOrderContext(order_context,v.delivery))&&(!Object.hasOwn(v,'packaging_advice')||validPackagingAdvice(packaging_advice,v.delivery));}
export function validOrderContext(a,d){
 if(!Array.isArray(a)||a.length>250||d?.status!=='OBSERVED_PARTIAL'||!Array.isArray(d.orders))return false;
 const orders=new Map(d.orders.map(o=>[o.ref,o])),codes=new Map(),seen=new Set(),suffixes=new Set();
 for(const o of d.orders)codes.set(o.codigo_curto,(codes.get(o.codigo_curto)??0)+1);
 for(const x of a){if(!(keys(x,'ref revision native_suffix notes options match printed_sequence action_authorized')||keys(x,'ref revision native_suffix notes options match printed_sequence action_authorized bancada_review')&&['CROSSWALK','IDENTITY_OR_REVISION','CACHE_STALE','TIME_IDENTITY','PROVIDER_CHRONOLOGY','ORDER_EXCEPTION','LINE_COMPLETENESS','STATION_MAPPING','ORDER_NOTES_UNPROVEN','OPTIONS_OR_LINE_IDENTITY','LINE_IDENTITY','NOTES_DIVERGE','PROVIDER_READY_OR_TERMINAL','LIFECYCLE_UNPROVEN','CONTENT_MATCH_NOT_PHYSICAL','UNAVAILABLE'].includes(x.bancada_review)&&(x.bancada_review!=='CONTENT_MATCH_NOT_PHYSICAL'||x.match==='correspondencia_comprovada'))||!hex(x.ref,24)||!hex(x.revision,64)||seen.has(x.ref)||!evidenceClasses.has(x.match)||!['CHECK_IN_GESTOR','PRESENT_IN_GESTOR','NONE_RECORDED_IN_GESTOR_ITEMS'].includes(x.notes)||!['PRESENT_IN_GESTOR','NONE_RECORDED'].includes(x.options)||x.printed_sequence!==null||x.action_authorized!==false)return false;
 const o=orders.get(x.ref);if(!o||o.revisao!==x.revision||o.retido!==false||!o.codigo_curto||codes.get(o.codigo_curto)!==1)return false;
 if(x.native_suffix!==null&&(!SUFIXO_CLASSES.has(x.match)||typeof x.native_suffix!=='string'||!/^\d{3}$/.test(x.native_suffix)||suffixes.has(x.native_suffix)))return false;
 if(x.native_suffix!==null)suffixes.add(x.native_suffix);
 seen.add(x.ref);
 }
 return true;
}
const RULE_SIZES=Object.freeze({"PRESERVE_FOUR_450_RULE":["P"],"UP_TO_FOUR_450_IN_P":["P"],"SINGLE_HOT_1500_IN_G":["G"],"UP_TO_FOUR_SAME_TEMP_1500_IN_G":["G"],"SINGLE_SAKE_720_G":["G"],"SINGLE_FOOD_1500_AND_SEPARATE_SAKE_720":["G","G"],"PAIR_450_750_COLD_M":["M"],"PAIR_240_450_COLD_P":["P"],"PAIR_450_COLD_650_HOT_M":["M"],"COLD_CAN350_ON_COLD_450_P":["P"],"COLD_240_TWO_450_P":["P"],"COLD_1500_750_G":["G"],"COLD_1500_450_G":["G"],"COLD_1500_240_G":["G"]});
const validSizes=s=>Array.isArray(s)&&s.length>=1&&s.length<=9&&s.every(x=>['P','M','G'].includes(x));
const validOptions=a=>Array.isArray(a)&&a.length<=3&&a.every(x=>x&&Object.keys(x).sort().join(',')==='basis,legacy_count_conflict,legacy_size_conflict,sizes'&&validSizes(x.sizes)&&['ALL_ESTIMATED_PROFILES_LEGACY_RELAXED','NOMINAL_CLEARANCE_ONLY','NOMINAL_CLEARANCE_AND_LEGACY_RELAXED','ACADEMIA_COUNT_CONFLICT'].includes(x.basis)&&typeof x.legacy_count_conflict==='boolean'&&typeof x.legacy_size_conflict==='boolean');
const validAdviceExtension=x=>{
 const extended=Object.hasOwn(x,'reference_rule');
 if(!extended)return x.state!=='HUMAN_RULE_REFERENCE'||x.sizes?.join()==='P';
 if(!['NONE','SEPARATE_HOT_COLD','CAN_ON_COLD_BOX'].includes(x.placement)||typeof x.legacy_count_conflict!=='boolean'||!validOptions(x.conditional_options))return false;
 if(x.state==='HUMAN_RULE_REFERENCE'){if(typeof x.reference_rule!=='string'||!Object.hasOwn(RULE_SIZES,x.reference_rule)||x.sizes?.join()!==RULE_SIZES[x.reference_rule].join())return false;
 if(x.placement!==(x.reference_rule==='PAIR_450_COLD_650_HOT_M'?'SEPARATE_HOT_COLD':x.reference_rule==='COLD_CAN350_ON_COLD_450_P'?'CAN_ON_COLD_BOX':'NONE'))return false;
 }else if(x.reference_rule!==null||x.placement!=='NONE')return false;
 return x.state==='REVIEW'||x.conditional_options.length===0;
};

export function validPackagingAdvice(a,d){
 if(!Array.isArray(a)||a.length>250||d?.status!=='OBSERVED_PARTIAL'||!Array.isArray(d.orders))return false;
 const rows=new Map(d.orders.map(x=>[x.ref,x])),seen=new Set();
 for(const x of a){if(!(keys(x,'ref revision state sizes estimated_dimensions kits_unconfirmed legacy_size_conflict physical_count action_authorized')||keys(x,'ref revision state sizes estimated_dimensions kits_unconfirmed legacy_size_conflict physical_count action_authorized reference_rule placement legacy_count_conflict conditional_options'))||!validAdviceExtension(x)||!hex(x.ref,24)||!hex(x.revision,64)||seen.has(x.ref)||x.physical_count!==null||x.action_authorized!==false||![x.estimated_dimensions,x.kits_unconfirmed,x.legacy_size_conflict].every(v=>typeof v==='boolean'))return false;
 const o=rows.get(x.ref);if(!o||o.revisao!==x.revision||o.retido!==false||o.gestor?.estado==='TERMINAL_RECORDED'||['READY_RECORDED','DEPARTURE_RECORDED'].includes(o.andamento?.state))return false;
 if(x.state==='CONSISTENT_SIMULATION'||x.state==='HUMAN_RULE_REFERENCE'){if(!Array.isArray(x.sizes)||!x.sizes.length||x.sizes.length>9||!x.sizes.every(s=>['P','M','G'].includes(s)))return false;if(o.academia?.exact!=null&&x.sizes.length!==o.academia.exact||o.academia?.minimum!=null&&x.sizes.length<o.academia.minimum)return false;}
 else if(!['REVIEW','SOURCE_INCOMPLETE'].includes(x.state)||x.sizes!==null)return false;
 seen.add(x.ref);
 }return true;
}