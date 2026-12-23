/** Short-lived pilot assertion, restricted to consent authority READ only.
 * Uses the existing unit-scoped read key with a domain-separated MAC.
 * The registered device is checked by platform; this is not proof of possession.
 */
import {createHmac,timingSafeEqual} from "node:crypto";
import {isUsablePlatformReadSecret} from "./platform-read-assertion";
export type WebConsentClaims={v:"web-consent-read@1";unit_id:string;actor_id:string;device_id:string;role:"motoboy_interno";iat:number;exp:number};
const valid=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9_.:-]{1,128}$/.test(x);
const mac=(b:string,key:string)=>createHmac("sha256",key).update("web-consent-authority@1:"+b).digest("base64url");
export function issueWebConsentRead(o:{unit_id:string;actor_id:string;device_id:string;role:string;secret:string;now:Date}):string{
 if(!isUsablePlatformReadSecret(o.secret)||o.role!=="motoboy_interno"||![o.unit_id,o.actor_id,o.device_id].every(valid))throw Error("invalid web consent identity");
 const iat=Math.floor(o.now.getTime()/1000);
 if(!Number.isSafeInteger(iat))throw Error("invalid clock");
 const claims:WebConsentClaims={v:"web-consent-read@1",unit_id:o.unit_id,actor_id:o.actor_id,device_id:o.device_id,role:"motoboy_interno",iat,exp:iat+30};
 const b=Buffer.from(JSON.stringify(claims)).toString("base64url");
 return "ca1."+b+"."+mac(b,o.secret);
}
export function verifyWebConsentRead(token:string|undefined,keys:ReadonlyMap<string,string>,now:Date):WebConsentClaims|null{
 try{
 if(!token||token.length>2048)return null;
 const parts=token.split(".");
 if(parts.length!==3||parts[0]!=="ca1"||!parts.slice(1).every(x=>/^[A-Za-z0-9_-]+$/.test(x)))return null;
 const b=parts[1],raw=Buffer.from(b,"base64url");
 if(raw.toString("base64url")!==b)return null;
 const c=JSON.parse(raw.toString("utf8")) as WebConsentClaims;
 if(!c||c.v!=="web-consent-read@1"||c.role!=="motoboy_interno"||![c.unit_id,c.actor_id,c.device_id].every(valid))return null;
 const key=keys.get(c.unit_id);
 if(!key||!isUsablePlatformReadSecret(key))return null;
 const a=Buffer.from(parts[2]),z=Buffer.from(mac(b,key));
 if(a.length!==z.length||!timingSafeEqual(a,z))return null;
 const n=Math.floor(now.getTime()/1000);
 if(![n,c.iat,c.exp].every(Number.isSafeInteger)||c.iat>n+5||c.exp<=n||c.exp<=c.iat||c.exp-c.iat>30)return null;
 return c;
 }catch{return null}
}
