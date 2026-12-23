/** Pilot-to-platform confirmation; no local receipt can be returned as remote success. */
import { handleWithdrawal, withdrawalId, type WithdrawalStore } from "../consent/location-withdrawal";

type Identity={actor_id:string;unit_id:string;device_id:string;role:string;scope:string;aud:string};
type Input={input:unknown;identity:Identity;store:WithdrawalStore;now:Date;bearer:string;platformBaseUrl:string;fetchImpl?:typeof fetch};
const pending=()=>({status:503,body:{ok:false,code:"withdrawal_storage_unconfirmed",retryable:true,capture:false}});

export async function confirmPlatformWithdrawal(p:Input){
  const local=handleWithdrawal(p.input,p.identity,p.store,p.now);
  // A valid explicit request is blocked locally immediately, even if the platform is offline.
  // A local write failure is fail-closed; still attempt the authoritative remote withdrawal.
  if(local.status!==200&&local.status!==503)return local;
  let endpoint:string;
  try{
    const u=new URL(p.platformBaseUrl);
    if((u.protocol !== "https:" && !(u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)))||u.username||u.password||u.search||u.hash)return pending();
    endpoint=new URL("/api/device/location-withdrawal",u).toString();
  }catch{return pending()}
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),5000);
  try{
    const response=await (p.fetchImpl??fetch)(endpoint,{method:"POST",redirect:"error",signal:controller.signal,
      headers:{"content-type":"application/json",authorization:"Bearer "+p.bearer,"x-entregas-unit":p.identity.unit_id},
      body:JSON.stringify({withdraw:true})});
    if(response.status!==200)return pending();
    const b=await response.json() as Record<string,unknown>;
    if(!b||typeof b!=="object"||Array.isArray(b)||b.ok!==true||b.capture!==false||
       b.unit_id!==p.identity.unit_id||b.rider_id!==p.identity.actor_id||
       b.withdrawal_id!==withdrawalId(p.identity.unit_id,p.identity.actor_id)||
       typeof b.recorded_at!=="string"||!Number.isFinite(Date.parse(b.recorded_at))||
       new Date(b.recorded_at).toISOString()!==b.recorded_at)return pending();
    if(local.status!==200||!p.store.blocked(p.identity.unit_id,p.identity.actor_id))return pending();
    return {status:200,body:{ok:true,withdrawal_id:b.withdrawal_id,unit_id:b.unit_id,rider_id:b.rider_id,recorded_at:b.recorded_at,capture:false}};
  }catch{return pending()}finally{clearTimeout(timer)}
}
