/** Necessary, not sufficient, condition for GPS: fresh canonical non-withdrawal. */
type Identity={unit_id:string;actor_id:string|null;device_id:string};
export type LocationAuthority="withdrawn"|"not_withdrawn"|"unknown"|"device_not_authorized";
export async function readLocationAuthority(p:{platformBaseUrl:string;authorization:string|undefined;identity:Identity;purpose:"device"|"event"|"term"|"web_consent";fetchImpl?:typeof fetch}):Promise<LocationAuthority>{
 if(!p.authorization||!p.identity.actor_id)return "unknown";
 let endpoint:string;
 try{const u=new URL(p.platformBaseUrl);if((u.protocol !== "https:" && !(u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)))||u.username||u.password||u.search||u.hash)return "unknown";endpoint=new URL("/api/device/location-authority",u).toString()}catch{return "unknown"}
 const c=new AbortController();const timer=setTimeout(()=>c.abort(),2000);
 try{
   const res=await (p.fetchImpl??fetch)(endpoint,{method:"GET",redirect:"error",signal:c.signal,headers:{
     authorization:p.authorization,"x-entregas-unit":p.identity.unit_id,"x-entregas-purpose":p.purpose
   }});
   // Só no pedido da própria página do motoboy: o aparelho existe, mas ninguém o autorizou ainda.
   if(res.status===403&&p.purpose==="web_consent"){
     const refused=await res.json() as Record<string,unknown>;
     return refused.code==="web_consent_device_not_bound"?"device_not_authorized":"unknown";
   }
   if(res.status!==200)return "unknown";
   const b=await res.json() as Record<string,unknown>;
   if(b.ok!==true||b.authority_version!=="location-authority@1"||b.unit_id!==p.identity.unit_id||b.rider_id!==p.identity.actor_id||b.device_id!==p.identity.device_id)return "unknown";
   return b.state==="withdrawn"||b.state==="not_withdrawn"?b.state:"unknown";
 }catch{return "unknown"}finally{clearTimeout(timer)}
}
