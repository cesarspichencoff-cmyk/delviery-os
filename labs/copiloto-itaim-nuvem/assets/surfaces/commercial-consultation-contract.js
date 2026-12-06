import {stripCommercialSequences,validCommercialSequences} from './native-sequence-proof-r70.js';
// Read-only commercial snapshot. Fresh reobservation is NOT a new emission, a physical state or permission.
import {validRevisionObservations} from './revision-observation-r4.js';
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const code=(x,n)=>x===null||typeof x==='string'&&x.length>0&&x.length<=n&&/^[A-Za-z0-9.]+$/.test(x);
const t=x=>Number.isSafeInteger(x)&&x>0;
const qty=x=>x===null||Number.isFinite(x)&&x>0&&x<=100000;
const station=x=>x===null||typeof x==='string'&&/^[a-z_]{2,32}$/.test(x);
const day=n=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(n);
export const providerEvents=new Set(['PLACED','CONFIRMED','READY_TO_PICKUP','GOING_TO_ORIGIN','ARRIVED_AT_ORIGIN','DISPATCHED','COLLECTED','ARRIVED_AT_DESTINATION','DELIVERED','CONCLUDED','CANCELLED']);
export const terminalEvents=new Set(['CONCLUDED','CANCELLED']);
const matchClasses=new Set(['correspondencia_comprovada','complemento_nao_lido_pela_teknisa','observacao_nao_lida_pela_teknisa','observacao_divergente','relacoes_nao_confirmadas']);
const packaging=p=>p===null||(keys(p,'action_authorized,basis,internal_separation,physical_count,review,rule_count,size')&&p.basis==='EXACT_REVISION_DOCUMENT_RULE'&&p.physical_count===null&&p.action_authorized===false&&(p.review==='ONE_BAG_RULE'?p.rule_count===1&&p.internal_separation===null&&[null,'P','M','G'].includes(p.size):p.review==='MEASURE_EXTERNAL_BAGS'&&p.rule_count===null&&p.internal_separation===true&&p.size===null));
const academia=p=>p===null||(keys(p,'action_authorized,basis,bottles,cans,exact,internal,minimum,physical')&&p.basis==='ACADEMIA_PINNED_EXACT_MATCH'&&p.physical===null&&p.action_authorized===false&&Number.isSafeInteger(p.minimum)&&p.minimum>=1&&p.minimum<=9&&(p.exact===null||Number.isSafeInteger(p.exact)&&p.exact>=p.minimum&&p.exact<=9)&&[p.internal,p.cans,p.bottles].every(x=>typeof x==='boolean')&&(p.minimum<2||p.cans||p.bottles)&&(p.minimum!==1||p.internal||p.exact===1));
const fields=i=>[i.sku,i.codigo_arvore,i.quantidade,i.praca_referencia];
export function validConsultation(x,proof,captured,now,primary){
 if(!validCommercialSequences(x))return false;x=stripCommercialSequences(x);
 if(!validRevisionObservations(proof,captured,now,primary)||!keys(x,'authority,basis,day,rows,schema,unit')||x.schema!=='deliveryos-commercial-consultation@1'||x.unit!=='ITAIM'||x.day!==day(captured)||x.authority!==false||x.basis!=='EXACT_REOBSERVED_REVISION_AND_OPTIONAL_PROVIDER_CACHE'||!Array.isArray(x.rows)||!x.rows.length||x.rows.length>250)return false;
 const byRef=new Map(proof.rows.map(r=>[r.ref,r])),seen=new Set();let lines=0;
 for(const r of x.rows){
  if(!keys(r,'academia,codigo_curto,emitted_at,items,packaging,provider,ref,retido,revision,turno')||!hex(r.ref,24)||seen.has(r.ref)||!hex(r.revision,64)||!code(r.codigo_curto,12)||!t(r.emitted_at)||![true,false].includes(r.retido)||![null,'ALMOCO','JANTAR'].includes(r.turno)||!Array.isArray(r.items)||r.items.length>200)return false;
  const p=byRef.get(r.ref);if(!p||p.revision!==r.revision||p.codigo_curto!==r.codigo_curto||p.emitted_at!==r.emitted_at||p.retido!==r.retido)return false;
  if(!packaging(r.packaging)||!academia(r.academia)||r.retido!==false&&(r.packaging!==null||r.academia!==null))return false;
  if(primary?.status==='OBSERVED_PARTIAL'){const o=primary.orders?.find(o=>o.ref===r.ref);if(!o||o.revisao!==r.revision||!Array.isArray(o.itens)||!o.itens.every(i=>i&&typeof i==='object')||JSON.stringify(o.itens?.map(fields))!==JSON.stringify(r.items.map(fields)))return false}
  if(r.provider!==null){const g=r.provider;if(!keys(g,'cache_at,event,event_at,match,timing')||!providerEvents.has(g.event)||!matchClasses.has(g.match)||!t(g.cache_at)||g.cache_at>captured||captured-g.cache_at>90000||now-g.cache_at>90000||!t(g.event_at)||g.event_at>captured||r.retido!==false)return false;if(g.timing!==null){const z=g.timing;if(!keys(z,'deadline,inicio,ready')||!t(z.inicio)||z.inicio>g.event_at||!t(z.deadline)||z.deadline-z.inicio<60000||z.deadline-z.inicio>14400000||!(z.ready===null||t(z.ready)&&z.ready>=z.inicio&&z.ready<=g.event_at)||g.event==='CANCELLED')return false}}
  seen.add(r.ref);lines+=r.items.length;if(lines>6000)return false;
  for(const i of r.items)if(!keys(i,'codigo_arvore,praca_referencia,quantidade,sku')||!code(i.sku,32)||!code(i.codigo_arvore,32)||!qty(i.quantidade)||!station(i.praca_referencia))return false;
 }
 return true;
}
export function trimConsultation(x,proof,captured,now,primary){
 if(!validConsultation(x,proof,captured,captured,primary))return null;
 const y={...x,rows:x.rows.map(r=>r.provider&&now-r.provider.cache_at>90000?{...r,provider:null}:r)};
 return validConsultation(y,proof,captured,now,primary)?y:null;
}