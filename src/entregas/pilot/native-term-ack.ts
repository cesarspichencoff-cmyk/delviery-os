/** Native term receipt guard. The identity MUST come from a verified, purpose-specific
 * delegation, never a body claim or the existing event-write token.
 * Does not issue credentials or enable GPS. */
import { acknowledgementId, ACK_SCHEMA_VERSION, type AcknowledgementStore } from "../consent/acknowledgement";
import { hashTerm, isPublishable, type LocationTerm } from "../consent/term";
import { handleTermAcknowledge } from "./device-api";

export const NATIVE_TERM_SCOPE = "entregas:term:write";
export const NATIVE_TERM_AUDIENCE = "deliveryos-pilot-term-write";
type Identity = { actor_id:string; device_id:string; unit_id:string; role:string; scope:string; aud:string };
const fields = new Set(["acknowledgement_id","rider_id","unit_id","term_version","term_material_version","term_hash","status","accepted_at","device_id","app_version","language","origin","correlation_id","schema_version"]);
const valid = (v:unknown):v is string => typeof v==="string" && v.length>0 && v.length<=256 && v.trim()===v;
const deny = (status:number,code:string) => ({status,body:{ok:false,code}});
export function handleAuthenticatedNativeTermAck(args:{
  input:Record<string,unknown>; identity:Identity|null; term:LocationTerm;
  store:AcknowledgementStore; now:Date;
}) {
  const {input,identity:i,term,store,now}=args;
  if(!i || i.scope!==NATIVE_TERM_SCOPE || i.aud!==NATIVE_TERM_AUDIENCE) return deny(401,"term_delegation_required");
  if(i.role!=="motoboy_interno" || ![i.actor_id,i.device_id,i.unit_id].every(valid)) return deny(403,"wrong_term_identity");
  if(!isPublishable(term)) return deny(409,"term_not_publishable");
  if(!input || typeof input!=="object" || Array.isArray(input) || Object.keys(input).some(k=>!fields.has(k))) return deny(400,"invalid_ack_fields");
  if(![...fields].every(k=>valid(input[k]))) return deny(400,"incomplete_ack");
  if(input.rider_id!==i.actor_id || input.device_id!==i.device_id || input.unit_id!==i.unit_id || term.unit_id!==i.unit_id) return deny(403,"wrong_term_identity");
  if(input.term_hash!==hashTerm(term) || input.term_version!==term.version || input.term_material_version!==term.material_version || input.language!==term.language) return deny(409,"term_changed");
  if(!["accepted","declined"].includes(String(input.status)) || input.origin!=="rider_app" || input.schema_version!==ACK_SCHEMA_VERSION) return deny(400,"invalid_ack_status_or_schema");
  const acceptedAt=Date.parse(String(input.accepted_at));
  if(!Number.isFinite(acceptedAt)||!Number.isFinite(now.getTime())||acceptedAt>now.getTime()+30000) return deny(400,"invalid_ack_clock");
  const id=acknowledgementId({rider_id:i.actor_id,unit_id:i.unit_id,device_id:i.device_id,term_material_version:term.material_version,term_hash:hashTerm(term)});
  if(input.acknowledgement_id!==id) return deny(400,"wrong_ack_id");
  const prior=store.all().find(r=>r.acknowledgement_id===id);
  if(prior && (prior.status!==input.status || prior.rider_id!==i.actor_id || prior.device_id!==i.device_id || prior.unit_id!==i.unit_id || prior.term_hash!==input.term_hash || prior.term_version!==term.version || prior.term_material_version!==term.material_version)) return deny(409,"ack_conflict_requires_review");
  try {
    const result=handleTermAcknowledge({input,actor:{actor_id:i.actor_id,role:i.role},term,store,now});
    if(result.status!==200) return result;
    const record=store.all().find(r=>r.acknowledgement_id===id);
    if(!record || record.status!==input.status || record.rider_id!==i.actor_id || record.device_id!==i.device_id) return deny(503,"ack_receipt_unconfirmed");
    return {...result,body:{...result.body,record:{acknowledgement_id:record.acknowledgement_id,rider_id:record.rider_id,device_id:record.device_id,unit_id:record.unit_id,term_hash:record.term_hash,status:record.status}}};
  } catch {return deny(503,"ack_storage_unconfirmed");}
}
