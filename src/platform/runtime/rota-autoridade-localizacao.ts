/** Read-only GPS authority. Withdrawal is rider/unit scoped, never device scoped. */
import {verifyWebConsentRead} from "../../entregas/foundation/web-consent-read";
import { withdrawalId } from "../../entregas/consent/location-withdrawal";
import { tratarIdentidadeDoDispositivo, type DepsDaIdentidadeDoDispositivo } from "./rota-identidade-dispositivo";
import { tratarIdentidadeDelegadaPiloto, tratarIdentidadeDelegadaTermo, type PilotIdentityRouteDeps } from "./rota-identidade-delegada-piloto";
import type { SqlClient } from "../persistence/sql-client";
import type { RespostaDaRota } from "./rota-ingestao";
export const ROTA_AUTORIDADE_LOCALIZACAO="/api/device/location-authority";
export async function tratarAutoridadeLocalizacao(
  headers:Record<string,string|string[]|undefined>,
  deps:{device:DepsDaIdentidadeDoDispositivo;delegation:PilotIdentityRouteDeps;sql:SqlClient;webReadSecrets?:ReadonlyMap<string,string>}
):Promise<RespostaDaRota>{
  const auth=typeof headers.authorization==="string"?headers.authorization:undefined;
  const unit=typeof headers["x-entregas-unit"]==="string"?headers["x-entregas-unit"]:undefined;
  const purpose=headers["x-entregas-purpose"];
  let verified:RespostaDaRota;
  if(purpose==="device")verified=await tratarIdentidadeDoDispositivo(headers,deps.device);
  else if(purpose==="event")verified=await tratarIdentidadeDelegadaPiloto(auth,unit,deps.delegation);
  else if(purpose==="term")verified=await tratarIdentidadeDelegadaTermo(auth,unit,deps.delegation);
  else if(purpose==="web_consent") {
    if(!deps.webReadSecrets?.size)return {status:503,corpo:{ok:false,code:"web_consent_read_not_configured"}};
    const c=verifyWebConsentRead(auth?.replace(/^Bearer\s+/i,""),deps.webReadSecrets,deps.delegation.now());
    if(!c||!auth||!/^Bearer\s+\S+$/i.test(auth))return {status:401,corpo:{ok:false,code:"web_consent_assertion_invalid"}};
    if(c.unit_id!==unit)return {status:403,corpo:{ok:false,code:"authority_identity_mismatch"}};
    try{
      const d=await deps.delegation.registry.find(c.device_id);
      if(!d||d.state!=="active"||d.actor_id!==c.actor_id||d.unit_id!==c.unit_id||d.role!=="motoboy_interno"||d.device_id!==c.device_id)return {status:403,corpo:{ok:false,code:"web_consent_device_not_bound"}};
      verified={status:200,corpo:{ok:true,actor_id:c.actor_id,unit_id:c.unit_id,device_id:c.device_id}};
    }catch{return {status:503,corpo:{ok:false,code:"location_authority_unknown"}}}
  }
  else return {status:400,corpo:{ok:false,code:"authority_purpose_required"}};
  if(verified.status!==200)return verified;
  const i=verified.corpo;
  const valid=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v);
  if(i.ok!==true||!valid(i.actor_id)||!valid(i.unit_id)||!valid(i.device_id)||i.unit_id!==unit)
    return {status:403,corpo:{ok:false,code:"authority_identity_mismatch"}};
  try{
    const rows=await deps.sql.query("SELECT withdrawal_id,withdrawn_at FROM identity.location_capture_authority WHERE unit_id=$1 AND rider_id=$2",[i.unit_id,i.actor_id]);
    if(rows.length>1)throw Error("ambiguous authority");
    const row=rows[0];
    let state:"not_withdrawn"|"withdrawn"="not_withdrawn";
    if(row&&(row.withdrawal_id!==null||row.withdrawn_at!==null)){
      if(row.withdrawal_id!==withdrawalId(i.unit_id,i.actor_id)||!Number.isFinite(new Date(String(row.withdrawn_at)).getTime()))throw Error("invalid authority");
      state="withdrawn";
    }
    return {status:200,corpo:{ok:true,authority_version:"location-authority@1",state,unit_id:i.unit_id,rider_id:i.actor_id,device_id:i.device_id}};
  }catch{return {status:503,corpo:{ok:false,code:"location_authority_unknown",retryable:true}}}
}
