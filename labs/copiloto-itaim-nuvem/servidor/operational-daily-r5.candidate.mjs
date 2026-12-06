// Compact read-only aggregate: no order identities, customer information, money or free text.
const keys=(o,s)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===s.split(' ').sort().join('|');
const n=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000;
const q=x=>Number.isFinite(x)&&x>=0&&x<=1000000;
const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
const sku=x=>typeof x==='string'&&/^[A-Za-z0-9.]{1,32}$/.test(x);
const resource=x=>typeof x==='string'&&/^(BAG|BOX)_[A-Z0-9]{1,20}$/.test(x);
const validList=(a,limit,code)=>Array.isArray(a)&&a.length<=limit&&a.every(x=>keys(x,'code quantity')&&code(x.code)&&q(x.quantity))&&new Set(a.map(x=>x.code)).size===a.length;
export function validOperationalReport(v,now){
 return !!(keys(v,'schema day observed_at known_orders known_units products packaging coverage_complete operational_authority')&&v.schema==='deliveryos-operational-daily@1'&&v.day===day(now)&&Number.isSafeInteger(v.observed_at)&&v.observed_at>0&&v.observed_at<=now&&now-v.observed_at<=480000&&n(v.known_orders)&&q(v.known_units)&&validList(v.products,1000,sku)&&validList(v.packaging,100,resource)&&v.coverage_complete===false&&v.operational_authority===false);
}
export function projectOperationalReport(doc,now,offset=0){
 if(doc?.schema!=='deliveryos.operational-observation-report.v1'||doc.coverage_complete!==false||doc.operational_authority!==false||doc.source!=='READER_SHADOW_ENVELOPES'||doc.effects?.database_write!==false||doc.financial?.revenue_brl!==null||!Array.isArray(doc.products)||!Array.isArray(doc.resources?.bags)||!Array.isArray(doc.resources?.boxes))return null;
 const v={schema:'deliveryos-operational-daily@1',day:doc.day,observed_at:Date.parse(doc.observed_at)-offset,known_orders:doc.knownOrders,known_units:doc.knownSoldUnits,products:doc.products.map(x=>({code:x.productCode,quantity:x.quantity})),packaging:[...doc.resources.bags,...doc.resources.boxes].map(x=>({code:x.resourceKey,quantity:x.quantity})),coverage_complete:false,operational_authority:false};
 return validOperationalReport(v,now)?v:null;
}
