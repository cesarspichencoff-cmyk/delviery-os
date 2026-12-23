import {createHash} from "node:crypto";
import type {AckStorage} from "./acknowledgement";
export type Withdrawal={withdrawal_id:string;rider_id:string;unit_id:string;device_id:string;recorded_at:string;schema:"location-withdrawal@1"};
const valid=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v);
export function withdrawalId(unit:string,rider:string):string{return createHash("sha256").update(JSON.stringify(["location-withdrawal@1",unit,rider])).digest("hex")}
export class WithdrawalStore {
 private readonly records=new Map<string,Withdrawal>();
 private uncertain=false;
 constructor(private readonly storage:AckStorage){
  try{for(const line of storage.readLines()){if(!line.trim())continue;const x=JSON.parse(line) as Withdrawal;
   if(x.schema!=="location-withdrawal@1"||![x.unit_id,x.rider_id,x.device_id].every(valid)||x.withdrawal_id!==withdrawalId(x.unit_id,x.rider_id)||!Number.isFinite(Date.parse(x.recorded_at)))throw Error("invalid ledger");
   if(!this.records.has(x.withdrawal_id))this.records.set(x.withdrawal_id,x);
  }}catch{this.uncertain=true}
 }
 blocked(unit:string,rider:string):boolean{return this.uncertain||!valid(unit)||!valid(rider)||this.records.has(withdrawalId(unit,rider))}
 withdraw(unit:string,rider:string,device:string,now:Date):Withdrawal {
  if(![unit,rider,device].every(valid)||!Number.isFinite(now.getTime()))throw Error("invalid identity");
  const id=withdrawalId(unit,rider),prior=this.records.get(id);
  if(this.uncertain)throw Error("ledger unavailable");
  if(prior)return {...prior};
  const r:Withdrawal={withdrawal_id:id,unit_id:unit,rider_id:rider,device_id:device,recorded_at:now.toISOString(),schema:"location-withdrawal@1"};
  try{this.storage.appendLine(JSON.stringify(r));}catch(e){this.uncertain=true;throw e}
  this.records.set(id,r);return {...r};
 }
}
export function handleWithdrawal(input:unknown,identity:{actor_id:string;unit_id:string;device_id:string;role:string;scope:string;aud:string}|null,store:WithdrawalStore,now:Date){
 const deny=(status:number,code:string)=>({status,body:{ok:false,code}});
 if(!identity||identity.scope!=="entregas:term:write"||identity.aud!=="deliveryos-pilot-term-write")return deny(401,"term_delegation_required");
 if(identity.role!=="motoboy_interno"||![identity.actor_id,identity.unit_id,identity.device_id].every(valid))return deny(403,"wrong_identity");
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==1||(input as Record<string,unknown>).withdraw!==true)return deny(400,"explicit_withdrawal_required");
 try{const rec=store.withdraw(identity.unit_id,identity.actor_id,identity.device_id,now);return {status:200,body:{ok:true,withdrawal_id:rec.withdrawal_id,unit_id:rec.unit_id,rider_id:rec.rider_id,recorded_at:rec.recorded_at,capture:false}}}catch{return deny(503,"withdrawal_storage_unconfirmed")}
}
