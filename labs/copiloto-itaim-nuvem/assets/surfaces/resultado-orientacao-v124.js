import {agora as __agoraLeitura} from './relogio-leitura.js';
// Owner browser, bounded prospective observation. No customer data, no network, no causal claim.
import {prazoVisivel} from './prazos-v124.js';
const WINDOW=180000,RETENTION=86400000,LIMIT=250,hex=(s,l)=>typeof s==='string'&&s.length===l&&/^[a-f0-9]+$/.test(s),time=(v,n)=>Number.isSafeInteger(v)&&v>0&&v<=n;
const schema='deliveryos-orientation-outcomes@1';
const status=new Set(['OPEN','READY_RECORDED_AFTER_DISPLAY','CANCELLED_RECORDED','REVISION_CHANGED','DEADLINE_CHANGED','EXPIRED_UNOBSERVED','ALREADY_READY_AT_DISPLAY']);
const eligible=(v,n)=>v?.schema==='deliveryos-real-viewmodels@1'&&v.unit==='ITAIM'&&v.demonstracao===false&&v.somente_leitura===true&&v.operational_authority===false&&time(v.observed_at,n)&&n-v.observed_at<=WINDOW&&v.delivery?.status==='OBSERVED_PARTIAL'&&time(v.delivery.latest_observed_at,n)&&n-v.delivery.latest_observed_at<=WINDOW&&Array.isArray(v.delivery.orders);
const freshState=()=>({schema,rows:[]});
function validRow(x,n){return x&&hex(x.ref,24)&&hex(x.rev,64)&&time(x.displayed,n)&&time(x.snapshot,x.displayed)&&time(x.deadline,x.displayed)&&time(x.lastSeen,n)&&x.lastSeen>=x.snapshot&&status.has(x.status)&&(x.ready===null||time(x.ready,n))&&Object.keys(x).sort().join('|')==='deadline|displayed|lastSeen|ready|ref|rev|snapshot|status'}
export function updateOutcomes(previous,v,focus,n=__agoraLeitura(),visible=false){
 const prior=previous?.schema===schema&&Array.isArray(previous.rows)&&previous.rows.length<=LIMIT&&previous.rows.every(x=>validRow(x,n))?previous.rows:[];
 const rows=prior.filter(x=>n-x.displayed<RETENTION).map(x=>({...x}));
 const orders=new Map();let qualified=eligible(v,n);
 if(qualified)for(const o of v.delivery.orders){if(!hex(o?.ref,24)||!hex(o.revisao,64)||orders.has(o.ref)){qualified=false;break}orders.set(o.ref,o)}
 for(const x of rows){
  if(x.status!=='OPEN')continue;
  if(n-x.displayed>WINDOW){x.status='EXPIRED_UNOBSERVED';continue}
  if(!qualified||v.observed_at<=x.lastSeen)continue;
  x.lastSeen=v.observed_at;const o=orders.get(x.ref);if(!o)continue; // disappearance is not a result
  if(o.revisao!==x.rev){x.status='REVISION_CHANGED';continue}
  if(o.gestor?.estado==='TERMINAL_RECORDED'&&o.gestor.evento==='CANCELLED'&&time(o.gestor.em,v.observed_at)&&o.gestor.em>=x.displayed){x.status='CANCELLED_RECORDED';continue}
  const p=prazoVisivel(o,v.observed_at);if(!p)continue;
  if(p.deadline!==x.deadline){x.status='DEADLINE_CHANGED';continue}
  if(p.ready!==null&&time(p.ready,v.observed_at)){x.ready=p.ready;x.status=p.ready>x.displayed?'READY_RECORDED_AFTER_DISPLAY':'ALREADY_READY_AT_DISPLAY'}
 }
 if(visible&&qualified&&focus?.id==='deadline'&&focus.authorizesAction===false&&hex(focus.ref,24)&&rows.length<LIMIT){
  const o=orders.get(focus.ref),p=prazoVisivel(o,n);
  if(o&&p?.attention&&p.ready===null&&o.codigo_curto&&v.delivery.orders.filter(y=>y.codigo_curto===o.codigo_curto).length===1&&!rows.some(x=>x.ref===o.ref&&x.rev===o.revisao&&x.deadline===p.deadline))rows.push({ref:o.ref,rev:o.revisao,displayed:n,snapshot:v.observed_at,deadline:p.deadline,lastSeen:v.observed_at,ready:null,status:'OPEN'});
 }
 return {schema,rows};
}
export function summarizeOutcomes(s){const counts={};for(const x of s?.rows??[])counts[x.status]=(counts[x.status]??0)+1;return {displayed:s?.rows?.length??0,readyAfter:counts.READY_RECORDED_AFTER_DISPLAY??0,open:counts.OPEN??0,unobserved:(counts.EXPIRED_UNOBSERVED??0)+(counts.REVISION_CHANGED??0)+(counts.DEADLINE_CHANGED??0)+(counts.ALREADY_READY_AT_DISPLAY??0),cancelled:counts.CANCELLED_RECORDED??0,scope:'ESTE_NAVEGADOR_24H',causalEffect:null,physicalCompletion:null,readByHuman:null};}
// Single read/write transaction serializes tabs. No persistent storage if unavailable.
let database;
function db(){if(!globalThis.indexedDB)return Promise.reject(Error('STORAGE_UNAVAILABLE'));if(!database)database=new Promise((resolve,reject)=>{const r=indexedDB.open('deliveryos-owner-observations-v124',1);r.onupgradeneeded=()=>r.result.createObjectStore('journal');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('STORAGE_BLOCKED'))});return database}
export async function observeOutcome(v,focus,n,visible){try{const d=await db();return await new Promise((resolve,reject)=>{const t=d.transaction('journal','readwrite'),s=t.objectStore('journal'),r=s.get('itaim');let result;t.oncomplete=()=>resolve(result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);r.onsuccess=()=>{const next=updateOutcomes(r.result??freshState(),v,focus,n,visible);result=summarizeOutcomes(next);s.put(next,'itaim')}})}catch{return null}}
export async function clearOutcomes(){try{const d=await db();await new Promise((resolve,reject)=>{const t=d.transaction('journal','readwrite');t.objectStore('journal').delete('itaim');t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error)})}catch{}}
