import {grupoComercialCozinha,gruposComerciaisCozinha} from "./grupos-cozinha-v112.js";
// Projection only. No network, storage, clock or external effects.
const C=["hot","ebiten","skin","shiso"],CHANNELS=["delivery","salao"],PRACAS=["combinados","duplas","enrolados","enrolados_quentes","cozinha_quentes","bar_bebidas","montagem_outros","sobremesa"];
const id=v=>typeof v==="string"&&/^[a-z0-9_.:|-]{1,128}$/i.test(v),hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const qty=(v,max=100000)=>Number.isSafeInteger(v)&&v>=0&&v<=max, positive=v=>qty(v)&&v>0;
const when=v=>typeof v==="string"&&/(Z|[+-]\d\d:\d\d)$/.test(v)?Date.parse(v):NaN;
function sp(ms){const p=new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(ms)),g=k=>p.find(x=>x.type===k)?.value;return {day:g("year")+"-"+g("month")+"-"+g("day"),min:Number(g("hour"))*60+Number(g("minute"))}}
function turn(ms){const a=sp(ms),d=new Date(a.day+"T12:00:00Z").getUTCDay(),end=d===0||d===6?990:900;return a.min>=660&&a.min<end?"almoco":a.min>=1080&&a.min<1380?"jantar":"fora"}
const fresh=(t,now,limit)=>Number.isFinite(t)&&t<=now&&now-t<=limit;
function catalogo(c){if(c?.status!=="aprovado_laboratorio"||!hash(c.sha256)||!id(c.versao)||!Array.isArray(c.skus))return null;const m=new Map();for(const s of c.skus){if(!id(s.sku)||m.has(s.sku)||!PRACAS.includes(s.praca)||!Array.isArray(s.componentes)||new Set(s.componentes.map(x=>x.id)).size!==s.componentes.length||s.componentes.some(x=>!C.includes(x.id)||!positive(x.quantidade)||!id(x.unidade)))return null;m.set(s.sku,s)}return m}
function canal(s,canal,cat,catalog,now,context){
 if(s?.schema!=="tata-itaim-demanda-validada@1"||s.unidade!=="ITAIM"||s.canal!==canal||s.data!==context.data||s.turno!==context.turno||s.cobertura!=="integral"||s.pendencia!=="nao_atendida_sem_reserva"||s.modo!=="simulacao"||s.catalogo_sha256!==catalog.sha256||!hash(s.source_hash)||!fresh(when(s.observado_em),now,90000)||!Array.isArray(s.linhas))return null;
 const seen=new Set(),lines=[];
 for(const l of s.linhas){const sku=cat.get(l?.sku),due=when(l?.necessario_ate);if(!hash(l?.pedido_ref)||!hash(l?.linha_ref)||!id(l?.revisao)||seen.has(l.linha_ref)||!sku||!positive(l.quantidade)||!Number.isFinite(due)||sp(due).day!==context.data||l.estado!=="pendente_confirmado"||typeof l.observacao_critica!=="boolean")return null;seen.add(l.linha_ref);lines.push({...l,due,sku,canal})}
 return {lines,t:when(s.observado_em)}
}
function politica(p,component,units,now){return p?.status==="aprovado_laboratorio"&&p.componente===component&&p.unidade===units&&hash(p.sha256)&&positive(p.lote_max)&&positive(p.lote_min)&&p.lote_min<=p.lote_max&&Number.isSafeInteger(p.frescor_ms)&&p.frescor_ms>0&&Number.isSafeInteger(p.preparo_ms)&&p.preparo_ms>0&&p.frescor_ms<=86400000&&p.preparo_ms<=3600000&&Number.isSafeInteger(p.margem_ms)&&p.margem_ms>=0&&p.margem_ms<=p.frescor_ms&&fresh(when(p.medicao_em),now,90000)&&qty(p.capacidade_livre)&&p.capacidade_livre<=p.lote_max}
function saldo(s,component,unit,now){if(s?.componente!==component||s.unidade!==unit||s.cobertura!=="integral"||s.modo!=="simulacao"||!hash(s.source_hash)||!fresh(when(s.observado_em),now,90000)||!Array.isArray(s.lotes))return null;const seen=new Set(),out=[];for(const l of s.lotes){const ready=when(l.pronto_em),expires=when(l.valido_ate);if(!hash(l.lote_ref)||seen.has(l.lote_ref)||!positive(l.quantidade_livre)||!Number.isFinite(ready)||!Number.isFinite(expires)||expires<=ready||!["disponivel","em_preparo"].includes(l.estado)||(l.estado==="disponivel"&&ready>now)||(l.estado==="em_preparo"&&ready<=now))return null;seen.add(l.lote_ref);if(expires>now)out.push({...l,ready,expires,rest:l.quantidade_livre})}return out}
function demanda(lines,component){const r=[];for(const l of lines){const c=l.sku.componentes.find(x=>x.id===component);if(c){const q=l.quantidade*c.quantidade;if(!positive(q))return null;r.push({canal:l.canal,qty:q,unit:c.unidade,due:l.due,critica:l.observacao_critica,ref:l.linha_ref})}}return r.sort((a,b)=>a.due-b.due||a.ref.localeCompare(b.ref))}
function prever(f,cat,catalog,component,unit,now,context){
 if(f?.status!=="aprovado_laboratorio"||f.modo!=="simulacao"||f.unidade!=="ITAIM"||f.data!==context.data||f.turno!==context.turno||f.catalogo_sha256!==catalog.sha256||!hash(f.source_hash)||!id(f.modelo)||f.tipo!=="novas_demandas_sem_pedidos_existentes"||!Number.isFinite(when(f.congelado_em))||when(f.congelado_em)>now||!Array.isArray(f.faixas))return null;
 const start=Math.ceil(now/900000)*900000, result={delivery:0,salao:0,inicio:new Date(start).toISOString(),fim:new Date(start+3600000).toISOString()},seen=new Set();
 if(f.faixas.length!==8)return null;
 for(const a of f.faixas){const t=when(a.inicio),key=a.canal+"|"+t;if(!CHANNELS.includes(a.canal)||seen.has(key)||!Number.isFinite(t)||t<start||t>=start+3600000||(t-start)%900000!==0||when(a.fim)!==t+900000||turn(t)!==context.turno||turn(t+899999)!==context.turno||sp(t).day!==context.data||!Array.isArray(a.skus)||a.cobertura!=="integral")return null;seen.add(key);const sk=new Set();for(const i of a.skus){const sku=cat.get(i.sku);if(!sku||sk.has(i.sku)||!qty(i.quantidade))return null;sk.add(i.sku);const c=sku.componentes.find(x=>x.id===component);if(c){if(c.unidade!==unit)return null;const q=c.quantidade*i.quantidade;if(!qty(q))return null;result[a.canal]+=q}}}
 return {...result,total:result.delivery+result.salao};
}
export function planejarCozinha(x,{agora}={}){
 const fail=motivo=>({estado:"indisponivel",motivo,componentes:[],pracas:[],outros:[],previsao:null});
 if(!Number.isFinite(agora)||x?.modo!=="simulacao"||x.unidade!=="ITAIM"||!["almoco","jantar"].includes(x.turno)||x.turno!==turn(agora)||x.data!==sp(agora).day)return fail("contexto");
 const cat=catalogo(x.catalogo);if(!cat)return fail("catalogo");
 const snapshots=Object.fromEntries(CHANNELS.map(c=>[c,canal(x.canais?.[c],c,cat,x.catalogo,agora,x)]));
 if(snapshots.delivery&&snapshots.salao&&Math.abs(snapshots.delivery.t-snapshots.salao.t)>30000)return fail("leituras_nao_sincronizadas");
 const lines=CHANNELS.flatMap(c=>snapshots[c]?.lines??[]),full=CHANNELS.every(c=>snapshots[c]);
 if(new Set(lines.map(l=>l.linha_ref)).size!==lines.length||new Set(lines.map(l=>l.pedido_ref+"|"+l.canal)).size!==new Set(lines.map(l=>l.pedido_ref)).size)return fail("identidade_ambigua");
 const components=C.map(k=>{
  const unitList=new Set([...cat.values()].flatMap(s=>s.componentes.filter(c=>c.id===k).map(c=>c.unidade))),unit=unitList.size===1?[...unitList][0]:null;
  const dm=demanda(lines,k),r={id:k,unidade:unit,delivery:null,salao:null,total:null,disponivel:null,em_preparo:null,descoberto:null,lote:null,acao:"Conferir fonte",previsao:null};
  if(!unit||!dm||dm.some(a=>a.unit!==unit))return r;
  for(const c of CHANNELS)if(snapshots[c])r[c]=dm.filter(l=>l.canal===c).reduce((v,l)=>v+l.qty,0);
  r.total=full?r.delivery+r.salao:null;
  r.previsao=prever(x.previsao,cat,x.catalogo,k,unit,agora,x);
  const stock=saldo(x.saldos?.[k],k,unit,agora),p=x.politicas?.[k];
  if(stock){r.disponivel=stock.filter(l=>l.estado==="disponivel").reduce((v,l)=>v+l.rest,0);r.em_preparo=stock.filter(l=>l.estado==="em_preparo").reduce((v,l)=>v+l.rest,0)}
  if(!full||!stock||!politica(p,k,unit,agora)||stock.some(l=>l.expires-l.ready>p.frescor_ms)){r.acao="Conferir cobertura, saldo e parâmetros";return r}
  if(x.turno==="jantar"&&p.recurso_compartilhado!==true){r.acao="Conferir distribuição das equipes no jantar";return r}
  if(dm.some(l=>l.critica)){r.acao="Conferir restrição ou observação";return r}
  let shortage=0,immediate=0,tooLate=false;for(const a of dm){let rem=a.qty;for(const l of stock.filter(l=>l.ready<=a.due&&l.expires>Math.max(a.due,agora)).sort((a,b)=>a.expires-b.expires)){const n=Math.min(rem,l.rest);l.rest-=n;rem-=n;if(!rem)break}shortage+=rem;if(rem&&a.due<agora+p.preparo_ms)tooLate=true;if(rem&&a.due<=agora+p.preparo_ms+p.margem_ms)immediate+=rem}
  r.descoberto=shortage;
  if(tooLate){r.acao="Prazo em risco · conferir prioridade";return r}
  if(!shortage){r.acao="Acompanhar consumo";return r}
  const proposed=Math.min(immediate,p.lote_max,p.capacidade_livre);if(proposed<p.lote_min){r.acao=immediate===0?"Preparar insumos, aguardar demanda":"Conferir lote mínimo/capacidade";return r}
  r.lote=proposed;r.acao="Sugestão de lote · confirmar com a praça";return r;
 });
 // Shared fryer capacity is not a separate capacity for each product.
 const proposals=components.filter(c=>c.lote!==null);
 if(proposals.length>1)for(const c of proposals){c.lote=null;c.acao="Conferir disputa de capacidade da fritadeira"}
 const pracas=PRACAS.map(praca=>{const out={praca,delivery:null,salao:null,total:null};for(const c of CHANNELS)if(snapshots[c])out[c]=lines.filter(l=>l.canal===c&&l.sku.praca===praca).reduce((a,l)=>a+l.quantidade,0);out.total=full?out.delivery+out.salao:null;return out});
 const outros=lines.filter(l=>l.sku.praca==="cozinha_quentes"||((l.sku.praca==="enrolados_quentes"||l.sku.componentes.length>0)&&!grupoComercialCozinha(l.sku.sku))).sort((a,b)=>a.due-b.due||a.linha_ref.localeCompare(b.linha_ref)).map(l=>({canal:l.canal,sku:l.sku.sku,produto:typeof l.sku.nome==="string"&&l.sku.nome.trim()?l.sku.nome.slice(0,100):l.sku.sku,quantidade:l.quantidade,pedido_ref:l.pedido_ref,linha_ref:l.linha_ref,necessario_ate:new Date(l.due).toISOString(),atrasado:l.due<agora,observacao_critica:l.observacao_critica}));
 return {estado:full?"simulacao_integral":"simulacao_parcial",componentes:components,producao:lines.map(l=>({canal:l.canal,sku:l.sku.sku,produto:typeof l.sku.nome==="string"&&l.sku.nome.trim()?l.sku.nome.slice(0,100):l.sku.sku,praca:l.sku.praca,quantidade:l.quantidade,pedido_ref:l.pedido_ref,linha_ref:l.linha_ref,necessario_ate:new Date(l.due).toISOString(),atrasado:l.due<agora,observacao_critica:l.observacao_critica})).sort((a,b)=>a.necessario_ate.localeCompare(b.necessario_ate)||a.linha_ref.localeCompare(b.linha_ref)),grupos_comerciais:gruposComerciaisCozinha(lines,snapshots,cat),pracas,outros,previsao:"separada_da_demanda_confirmada"};
}

export function turnoLocalV112(ms){return Number.isFinite(ms)?turn(ms):"fora"}
