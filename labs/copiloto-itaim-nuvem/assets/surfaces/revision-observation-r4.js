import {agora as __agoraLeitura} from './relogio-leitura.js';
import {orderIdentityFor} from './order-identity-r60.js';
// Separate, signed consultation evidence. Never changes delivery status or operational authority.
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x),time=x=>Number.isSafeInteger(x)&&x>0,keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const day=n=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(n);
export function validRevisionObservations(a,captured,now,delivery){
 if(!time(captured)||!time(now)||captured>now||now-captured>180000||!keys(a,'authority,basis,day,rows,schema,unit')||a.schema!=='deliveryos-revision-observations@1'||a.unit!=='ITAIM'||a.authority!==false||a.basis!=='V1_SAME_HASH_STABLE_COUNT_ADVANCED'||a.day!==day(captured)||a.day!==day(now)||!Array.isArray(a.rows)||a.rows.length<1||a.rows.length>250)return false;
 const refs=new Set(),base=delivery?.status==='OBSERVED_PARTIAL'&&Array.isArray(delivery.orders)?new Map(delivery.orders.map(o=>[o.ref,o])):null;
 for(const x of a.rows){
  if(!keys(x,'codigo_curto,emitted_at,ref,reobserved_after,reobserved_before,retido,revision')||!hex(x.ref,24)||!hex(x.revision,64)||refs.has(x.ref)||!(x.codigo_curto===null||typeof x.codigo_curto==='string'&&/^[0-9A-Za-z]{1,12}$/.test(x.codigo_curto))||![true,false].includes(x.retido)||!time(x.emitted_at)||!time(x.reobserved_after)||!time(x.reobserved_before)||x.emitted_at>x.reobserved_before||x.emitted_at>captured||x.reobserved_after>=x.reobserved_before||x.reobserved_before>captured||x.reobserved_before-x.reobserved_after>30000||now-x.reobserved_before>30000)return false;
  if(base){const o=base.get(x.ref);if(!o||o.revisao!==x.revision||o.codigo_curto!==x.codigo_curto||o.observado_em!==x.emitted_at||o.retido!==x.retido)return false}
  refs.add(x.ref)
 }return true
}
export function revisionObservationView(v,now=__agoraLeitura(),query='',ref=null){
 const a=v?.revision_observations;if(v?.schema!=='deliveryos-real-viewmodels@1'||v.unit!=='ITAIM'||v.demonstracao!==false||v.somente_leitura!==true||v.operational_authority!==false||!validRevisionObservations(a,v.observed_at,now,v.delivery))return '';
 const clock=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(t);
 const esc=x=>String(x??'sem código externo').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const rows=a.rows.filter(x=>(!ref||x.ref===ref)&&(!query||x.codigo_curto===query));
 return '<section class="real-card" data-revision-observations><h2>Comandas consultadas</h2><p>'+a.rows.length+' revisões idênticas confirmadas pelo Reader nesta amostra. Não comprova pedido ativo, preparo, entrega ou conversa. Nenhuma ação liberada.</p>'+(!rows.length?'<p>Nenhuma revisão correspondente na amostra.</p>':rows.map(x=>'<article data-revision-row><strong>'+esc(orderIdentityFor(v,x,now))+'</strong><p>Emissão original: '+clock(x.emitted_at)+' · reobservação entre '+clock(x.reobserved_after)+' e '+clock(x.reobserved_before)+'</p><small>'+(x.retido?'Retida pelo leitor':'Sem bloqueio identificado na revisão')+'</small></article>').join(''))+'</section>';
}