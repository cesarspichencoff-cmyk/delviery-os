/** Internal platform withdrawal authority. No endpoint exposed by this module alone. */
import { withdrawalId } from "../../entregas/consent/location-withdrawal";
import type { SqlClient } from "../persistence/sql-client";
import { tratarIdentidadeDelegadaTermo, type PilotIdentityRouteDeps } from "./rota-identidade-delegada-piloto";
import type { RespostaDaRota } from "./rota-ingestao";

export const ROTA_RETIRADA_LOCALIZACAO = "/api/device/location-withdrawal";
const valid=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9_.:-]{1,128}$/.test(x);
const deny=(status:number,code:string):RespostaDaRota=>({status,corpo:{ok:false,code}});
export async function tratarRetiradaLocalizacao(
 authorization:string|undefined, unit:string|undefined, input:unknown,
 deps:PilotIdentityRouteDeps & {sql:SqlClient}
):Promise<RespostaDaRota>{
 const verified=await tratarIdentidadeDelegadaTermo(authorization,unit,deps);
 if(verified.status!==200)return verified;
 const i=verified.corpo;
 if(i.ok!==true||i.role!=="motoboy_interno"||i.audience!=="deliveryos-pilot-term-write"||
    i.scope!=="entregas:term:write"||!valid(i.actor_id)||!valid(i.unit_id)||!valid(i.device_id)||i.unit_id!==unit)
   return deny(403,"wrong_identity");
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==1||
    (input as Record<string,unknown>).withdraw!==true)return deny(400,"explicit_withdrawal_required");
 const id=withdrawalId(i.unit_id,i.actor_id);
 try{
   const rows=await deps.sql.query("SELECT * FROM identity.record_location_withdrawal($1,$2,$3,$4)",
     [i.unit_id,i.actor_id,i.device_id,id]);
   const row=rows[0];
   if(rows.length!==1||!row||row.withdrawal_id!==id||!valid(row.device_id))return deny(503,"withdrawal_storage_unconfirmed");
   const recorded=row.withdrawn_at instanceof Date?row.withdrawn_at:new Date(String(row.withdrawn_at));
   if(!Number.isFinite(recorded.getTime()))return deny(503,"withdrawal_storage_unconfirmed");
   return {status:200,corpo:{ok:true,withdrawal_id:id,unit_id:i.unit_id,rider_id:i.actor_id,recorded_at:recorded.toISOString(),capture:false}};
 }catch{return deny(503,"withdrawal_storage_unconfirmed")}
}
