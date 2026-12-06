import * as old from './contrato-detalhado-box-r3.candidate.mjs';
import {validRevisionObservations} from './revision-observation-contract-r4.mjs';
export {canonical,bytes,projectDetail,validOrderContext,validPackagingAdvice,validBoxReferences} from './contrato-detalhado-box-r3.candidate.mjs';
export {validRevisionObservations};
export function validateDetail(v,now){
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const {revision_observations,...base}=v;
 return old.validateDetail(base,now)&&(!Object.hasOwn(v,'revision_observations')||validRevisionObservations(revision_observations,base.captured_at,base.captured_at,base.delivery));
}
export function readDetail(v,now){
 if(!v||!validateDetail(v,v.captured_at))return null;
 const {revision_observations,...base}=v,o=old.readDetail(base,now);if(!o)return null;
 if(Object.hasOwn(v,'revision_observations')&&validRevisionObservations(revision_observations,o.captured_at,now,o.delivery))o.revision_observations=revision_observations;
 return validateDetail(o,now)?o:null;
}
export async function verifyDetail(e,sig,key,now){
 if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).sort().join(',')!=='issued_at,observation,schema,sequence,source'||e.schema!=='deliveryos-signed-detail@1'||e.source!=='itaim-reader-detail'||!Number.isSafeInteger(e.sequence)||e.sequence!==e.observation?.captured_at||!Number.isSafeInteger(e.issued_at)||e.issued_at>now||now-e.issued_at>60000||e.issued_at<e.sequence||!validateDetail(e.observation,now)||Object.hasOwn(e.observation,'revision_observations')&&!validRevisionObservations(e.observation.revision_observations,e.observation.captured_at,now,e.observation.delivery)||!(sig instanceof Uint8Array)||sig.length!==64)return false;
 try{return await crypto.subtle.verify('Ed25519',key,sig,old.bytes(e))}catch{return false}
}
