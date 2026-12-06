// Shared read-only transport contract. No credentials, raw IDs or free text.
const fields=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===keys.slice().sort().join('|');
const n=x=>Number.isSafeInteger(x)&&x>=0, quantity=x=>Number.isFinite(x)&&x>=0&&x<=1e7;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const encoder=new TextEncoder();
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
export const canonical=x=>JSON.stringify(canon(x));
export const bytes=x=>encoder.encode(canonical(x));
export function validObservation(o,now){
 if(!fields(o,['schema','unit','observed_at','mode','coverage_complete','operational_authority','combined_total','salao','delivery'])||o.schema!=='deliveryos-itaim-source-observation@1'||o.unit!=='ITAIM'||o.mode!=='SHADOW_READ_ONLY'||o.coverage_complete!==false||o.operational_authority!==false||o.combined_total!==null||!n(o.observed_at)||o.observed_at>now||now-o.observed_at>180000)return false;
 const s=o.salao,d=o.delivery;
 const sa=s?.status==='UNKNOWN'?fields(s,['status','sessions','lines','units'])&&s.sessions===null&&s.lines===null&&s.units===null:fields(s,['status','sessions','lines','units','ageSeconds'])&&s.status==='OBSERVED_SHADOW'&&n(s.sessions)&&s.sessions<=1000&&n(s.lines)&&s.lines<=30000&&quantity(s.units)&&n(s.ageSeconds)&&s.ageSeconds*1000+now-o.observed_at<=180000;
 const de=d?.status==='UNKNOWN'?fields(d,['status','retainedIfood','dailyTotal'])&&d.retainedIfood===null&&d.dailyTotal===null:fields(d,['status','retainedIfood','ageSeconds','dailyTotal'])&&d.status==='OBSERVED_PARTIAL'&&n(d.retainedIfood)&&d.retainedIfood<=250&&n(d.ageSeconds)&&d.ageSeconds*1000+now-o.observed_at<=180000&&d.dailyTotal===null;
 return sa&&de;
}
export function validEnvelope(e,now){return fields(e,['schema','source','issued_at','sequence','observation'])&&e.schema==='deliveryos-signed-observation@1'&&e.source==='itaim-reader-bridge'&&n(e.sequence)&&e.sequence>0&&n(e.issued_at)&&e.issued_at<=now&&now-e.issued_at<=60000&&e.observation?.observed_at<=e.issued_at&&validObservation(e.observation,now)}
export async function verifyEnvelope(e,signature,key,now=Date.now()){
 if(!validEnvelope(e,now)||!(signature instanceof Uint8Array)||signature.length!==64)return false;
 try{return await crypto.subtle.verify('Ed25519',key,signature,bytes(e))}catch{return false}
}
// Caller persists watermark atomically with accepted record. No write on replay.
export function transition(last,e){if(!n(e?.sequence)||!n(e?.observation?.observed_at))return false;return !last||(e.sequence>last.sequence&&e.observation.observed_at>last.observed_at)}

// A source can expire before its companion. Never refresh its original observation time.
export function observationForRead(o,now){
 if(!o||!validObservation(o,o.observed_at)||!Number.isFinite(now)||now<o.observed_at||now-o.observed_at>180000)return null;
 const age=now-o.observed_at;
 const s=o.salao.status==='OBSERVED_SHADOW'&&o.salao.ageSeconds*1000+age>180000?{status:'UNKNOWN',sessions:null,lines:null,units:null}:o.salao;
 const d=o.delivery.status==='OBSERVED_PARTIAL'&&o.delivery.ageSeconds*1000+age>180000?{status:'UNKNOWN',retainedIfood:null,dailyTotal:null}:o.delivery;
 const v={...o,salao:s,delivery:d};return validObservation(v,now)?v:null;
}
