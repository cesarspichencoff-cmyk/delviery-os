import * as old from './contrato-detalhado-embalagens-r2.candidate.mjs';
import {validBoxReferences} from './box-reference-contract-r3.mjs';
export {canonical,bytes,projectDetail,validOrderContext,validPackagingAdvice} from './contrato-detalhado-embalagens-r2.candidate.mjs';
export {validBoxReferences};
const has=v=>Object.hasOwn(v,'box_references');
export function validateDetail(v,now){
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const {box_references,...base}=v;
 return old.validateDetail(base,now)&&(!has(v)||validBoxReferences(box_references,base.delivery,v.captured_at,base.packaging_advice));
}
export function readDetail(v,now){
 if(!v||!validateDetail(v,v.captured_at))return null;
 const {box_references,...base}=v;const o=old.readDetail(base,now);if(!o)return null;
 if(has(v)&&o.delivery.status==='OBSERVED_PARTIAL'){
  const refs=box_references.filter(x=>validBoxReferences([x],o.delivery,now,o.packaging_advice));
  if(refs.length&&validBoxReferences(refs,o.delivery,now,o.packaging_advice))o.box_references=refs;
 }
 return validateDetail(o,now)?o:null;
}
export async function verifyDetail(e,sig,key,now){
 if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).sort().join(',')!=='issued_at,observation,schema,sequence,source'||e.schema!=='deliveryos-signed-detail@1'||e.source!=='itaim-reader-detail'||!Number.isSafeInteger(e.sequence)||e.sequence!==e.observation?.captured_at||!Number.isSafeInteger(e.issued_at)||e.issued_at>now||now-e.issued_at>60000||e.issued_at<e.sequence||!validateDetail(e.observation,now)||!(sig instanceof Uint8Array)||sig.length!==64)return false;
 try{return await crypto.subtle.verify('Ed25519',key,sig,old.bytes(e))}catch{return false}
}
