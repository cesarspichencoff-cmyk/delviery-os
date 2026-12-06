import {agora as __agoraLeitura} from './relogio-leitura.js';
// The lab ledger may refine a verification, never assert physical absence or authorize release.
import {candidatosBancada} from './bancada-compartilhada-ui-v124.js';
import {prazoVisivel} from './prazos-v124.js';
const labels={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem',sobremesa:'Sobremesa'};
const hex=(x,n)=>typeof x==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(x);
const fresh=(x,n)=>Number.isSafeInteger(x)&&x<=n&&n-x<=30000;
export function candidateForFocus(v,focus,n=__agoraLeitura()){
 if(focus?.id!=='deadline'||!focus.ref||!fresh(v?.observed_at,n))return null;
 const candidate=candidatosBancada(v,n).find(x=>x.ref===focus.ref);
 const o=v?.delivery?.orders?.find(x=>x.ref===focus.ref);
 if(!candidate||!prazoVisivel(o,n)?.attention)return null;
 return candidate;
}
export function refineBancadaFocus(v,focus,receipt,readAt,n=__agoraLeitura()){
 const c=candidateForFocus(v,focus,n);
 if(!c||!fresh(readAt,n)||receipt?.state!=='OBSERVED_ATTESTATIONS_LAB'||receipt.ref!==c.ref||receipt.revision!==c.revision||!hex(receipt.epoch,64)||receipt.physicalAuthority!==false||receipt.actionAuthorized!==false||receipt.noticeEligible!==false||!Array.isArray(receipt.parts)||receipt.parts.length<1||receipt.parts.length>8)return null;
 const o=v.delivery.orders.find(x=>x.ref===c.ref),expected=new Set(Array.isArray(o.itens)?o.itens.map(x=>x.praca_referencia):[null]);
 if(expected.has(null)||expected.has(undefined)||expected.size!==receipt.parts.length||new Set(receipt.parts.map(x=>x.station)).size!==expected.size||receipt.parts.some(p=>!expected.has(p.station)||!Object.hasOwn(labels,p.station)||typeof p.received!=='boolean'||p.received!==(p.receipt?.value===1)||p.receipt&&(p.receipt.part!==p.station||p.receipt.kind!=='PART'||!Number.isSafeInteger(p.receipt.sequence)||p.receipt.sequence<1||!Number.isSafeInteger(p.receipt.at)||p.receipt.at>n)))return null;
 const missing=receipt.parts.filter(p=>!p.received),received=receipt.parts.length-missing.length,base={...c,received,total:receipt.parts.length,mode:'LAB_ONLY',authorizesAction:false,physical:null};
 if(!missing.length)return {...base,id:'all_attested',message:'Todos os vistos registrados. Conferir montagem e pronto no Gestor.'};
 if(received>0&&missing.length===1)return {...base,id:'last_unconfirmed',station:missing[0].station,message:'Única praça sem visto registrado: '+labels[missing[0].station]+'. Confirmar na boqueta; não prova que a parte esteja ausente.'};
 return {...base,id:'insufficient',message:'Vistos insuficientes para identificar uma única parte. Conferir as praças envolvidas.'};
}
export function createBancadaFocusLoader(fetcher=fetch){
 let lastKey='',cache=null,inflight=false,generation=0,target=null,lastAttempt=0;
 const draw=()=>{const x=target;if(!x?.host?.isConnected)return;const r=cache?refineBancadaFocus(x.v,x.focus,cache.receipt,cache.at):null;x.host.replaceChildren();const p=document.createElement('p');p.textContent=r?r.message:'Sem visto compartilhado válido para a revisão atual.';x.host.append(p);if(r){const a=document.createElement('a');a.href='#/copiloto?unidade=ITAIM&menu=boqueta&ref='+encodeURIComponent(r.ref);a.textContent='Conferir boqueta · '+r.code;x.host.append(a)}};
 return function update(host,v,focus,enabled){
  if(!host||!enabled){generation++;lastKey='';cache=null;inflight=false;target=null;lastAttempt=0;return}
  target={host,v,focus};
  const candidate=candidateForFocus(v,focus),k=candidate?candidate.ref+'|'+candidate.revision:'';
  if(k!==lastKey){generation++;lastKey=k;cache=null;inflight=false;lastAttempt=0}
  if(!candidate){host.textContent='Sem comanda prioritária elegível para conferir vistos no laboratório.';return}
  draw();if(inflight||__agoraLeitura()-lastAttempt<10000)return;
  inflight=true;lastAttempt=__agoraLeitura();const gen=generation;
  void(async()=>{try{const cap=await fetcher('/api/bancada/capacidade',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(5000)}),c=cap.ok?await cap.json():null;if(gen!==generation||!target?.host?.isConnected)return;if(c?.enabled!==true||c.mode!=='LAB_ONLY'||c.physicalAuthority!==false||c.externalActions!==false){cache=null;draw();return}const r=await fetcher('/api/bancada/consulta',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref:candidate.ref,revision:candidate.revision}),signal:AbortSignal.timeout(5000)}),receipt=r.ok?await r.json():null;if(gen===generation&&target?.host?.isConnected){cache={receipt,at:__agoraLeitura()};draw()}}catch{if(gen===generation){cache=null;draw()}}finally{if(gen===generation)inflight=false}})()
 }
}
