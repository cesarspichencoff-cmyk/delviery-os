import {agora as __agoraLeitura} from './relogio-leitura.js';
// Exact commercial line identity, never a physical service event. Reuse the original V117 engine in laboratory.
import {avaliarServico} from './salao-etapas-v117.js';
const hex=(x,n)=>typeof x==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(x),time=(x,n)=>Number.isSafeInteger(x)&&x>0&&x<=n;
export function sequenciaObservada(v,now=__agoraLeitura()){
 if(v?.schema!=='deliveryos-salao-observacao@1'||v.unit!=='ITAIM'||v.status!=='OBSERVED_SHADOW'||v.complete!==false||v.autoriza_producao!==false||!time(v.observed_at,now)||now-v.observed_at>180000||!Array.isArray(v.mesas)||!Array.isArray(v.linhas)||v.mesas.length>1000||v.linhas.length>6000)return null;
 const sessions=new Map(),refs=new Set(),rev=new Set();
 for(const s of v.mesas){if(!Number.isSafeInteger(s.mesa)||s.mesa<=0||sessions.has(s.mesa)||!hex(s.ref,24)||refs.has(s.ref)||!time(s.abertura,v.observed_at))return null;sessions.set(s.mesa,s);refs.add(s.ref)}
 const items=new Set(),by=new Map([...sessions.keys()].map(k=>[k,[]]));
 for(const i of v.linhas){if(!sessions.has(i.mesa)||!hex(i.item_ref,24)||items.has(i.item_ref)||i.sessao_ref!==sessions.get(i.mesa).ref||!hex(i.observacao_rev,64)||rev.has(i.observacao_rev)||!Number.isFinite(i.quantidade)||i.quantidade<=0||i.quantidade>100000||i.lancado!==null&&(!time(i.lancado,v.observed_at)||i.lancado<sessions.get(i.mesa).abertura))return null;items.add(i.item_ref);rev.add(i.observacao_rev);by.get(i.mesa).push({...i,estado_servico:null,etapa:null,rodada:null})}
 return {observedAt:v.observed_at,coverage:false,physical:null,authority:false,tables:[...sessions.values()].map(s=>({mesa:s.mesa,ref:s.ref,items:by.get(s.mesa).sort((a,b)=>(a.lancado??Infinity)-(b.lancado??Infinity)||a.item_ref.localeCompare(b.item_ref))}))};
}
export function avaliarSequenciaLab(v,contract,now=__agoraLeitura()){
 const s=sequenciaObservada(v,now),unavailable={state:'BLOCKED',alerts:[],physical:null,authority:false};
 if(!s||contract?.mode!=='LAB_ONLY'||contract.approved!==true||contract.unit!=='ITAIM'||contract.physicalAuthority!==false||!Array.isArray(contract.policies)||!Array.isArray(contract.events))return unavailable;
 const rows=s.tables.flatMap(t=>t.items),by=new Map(rows.map(i=>[i.item_ref,i]));
 if(contract.policies.length!==rows.length||new Set(contract.policies.map(p=>p.item_ref)).size!==rows.length||contract.events.length>rows.length*5)return unavailable;
 const policies=[];for(const p of contract.policies){const i=by.get(p.item_ref);if(!i||p.sessao_ref!==i.sessao_ref||p.observacao_rev!==i.observacao_rev)return unavailable;policies.push({ref:i.observacao_rev,etapa:p.etapa,rodada:p.rodada,retido:p.retido,bebida_primeiro:p.bebida_primeiro,prazo_preparo_ms:p.prazo_preparo_ms,prazo_servico_ms:p.prazo_servico_ms})}
 const events=[];for(const e of contract.events){const i=by.get(e.item_ref);if(!i||e.sessao_ref!==i.sessao_ref||e.observacao_rev!==i.observacao_rev||e.authority!=='laboratorio')return unavailable;events.push({ref:i.observacao_rev,sessao:i.sessao_ref,recibo:e.recibo,tipo:e.tipo,em:e.em,autoridade:'laboratorio'})}
 const r=avaliarServico({modo:'simulacao',observado_em:s.observedAt,sessions:s.tables.map(t=>({ref:t.ref,mesa:t.mesa})),linhas:rows.map(i=>({...i,ref:i.observacao_rev,sessao:i.sessao_ref,estado:'lancado_observado'}))},{modo:'simulacao',unidade:'ITAIM',status:'aprovado_laboratorio',itens:policies,eventos:events},now);
 if(r.estado!=='simulacao')return unavailable;
 const lookup=new Map(rows.map(i=>[i.observacao_rev,i]));
 return {state:'LAB_ONLY',physical:null,authority:false,alerts:r.alertas.map(a=>({...a,item_ref:lookup.get(a.ref)?.item_ref??null})),lines:r.linhas.map(i=>({item_ref:lookup.get(i.ref)?.item_ref,observacao_rev:i.ref,etapa:i.etapa,rodada:i.rodada,estado_servico:i.estado_servico}))};
}
