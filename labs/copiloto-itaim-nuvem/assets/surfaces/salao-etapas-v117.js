// Pure laboratory service projection. No inferred physical events, no writes.
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const stages=["bebida","entrada","principal","sobremesa","outro"];
const order=["liberado","preparo","pronto","recebido","servido"];
const finite=Number.isFinite;
export function avaliarServico(p,contrato,agora){
 const unavailable={estado:"indisponivel",mesas:[],alertas:[],linhas:[]};
 if(p?.modo!=="simulacao"||contrato?.modo!=="simulacao"||contrato.unidade!=="ITAIM"||contrato.status!=="aprovado_laboratorio"||!finite(agora)||!finite(p.observado_em)||p.observado_em>agora||agora-p.observado_em>180000||!Array.isArray(contrato.itens)||!Array.isArray(contrato.eventos))return unavailable;
 const current=p.sessions??[],source=p.linhas??[],refs=new Map(source.map(i=>[i.ref,i]));
 if(refs.size!==source.length||new Set(current.map(s=>s.ref)).size!==current.length)return unavailable;
 const policy=new Map(),ev=new Map(),seen=new Set();
 for(const a of contrato.itens){if(!hash(a.ref)||!refs.has(a.ref)||policy.has(a.ref)||!stages.includes(a.etapa)||!hash(a.rodada)||typeof a.retido!=="boolean"||typeof a.bebida_primeiro!=="boolean"||!Number.isSafeInteger(a.prazo_preparo_ms)||a.prazo_preparo_ms<=0||!Number.isSafeInteger(a.prazo_servico_ms)||a.prazo_servico_ms<=0)return unavailable;policy.set(a.ref,a)}
 for(const e of contrato.eventos){const l=refs.get(e.ref);if(!l||!policy.has(e.ref)||!hash(e.recibo)||seen.has(e.recibo)||e.sessao!==l.sessao||!order.includes(e.tipo)||!finite(e.em)||!finite(l.lancado)||e.em<l.lancado||e.em>agora||e.autoridade!=="laboratorio")return unavailable;seen.add(e.recibo);const a=ev.get(e.ref)??[];a.push(e);ev.set(e.ref,a)}
 const rows=[];
 for(const l of source){if(l.estado!=="lancado_observado"||!current.some(s=>s.ref===l.sessao))continue;const a=policy.get(l.ref),events=(ev.get(l.ref)??[]).sort((a,b)=>a.em-b.em);let last=-1,prev=-Infinity;
 for(const e of events){const idx=order.indexOf(e.tipo);if(idx!==last+1||e.em<prev)return unavailable;last=idx;prev=e.em}
 const state=last>=0?order[last]:a?.retido?"retido":"desconhecido";
 const r={...l,etapa:a?.etapa??"desconhecida",rodada:a?.rodada??null,estado_servico:state,liberado:events.find(e=>e.tipo==="liberado")?.em??null,pronto:events.find(e=>e.tipo==="pronto")?.em??null,servido:events.find(e=>e.tipo==="servido")?.em??null,alertas:[]};
 const alert=(tipo,prioridade,motivo,desde)=>r.alertas.push({tipo,prioridade,motivo,desde,mesa:l.mesa,sessao:l.sessao,ref:l.ref,praca:l.praca});
 if(a&&["liberado","preparo"].includes(state)&&agora-r.liberado>a.prazo_preparo_ms)alert("prazo_preparo",3,"Conferir prazo de preparo na praça",r.liberado);
 if(a&&["pronto","recebido"].includes(state)&&agora-r.pronto>a.prazo_servico_ms)alert("prazo_servico",4,"Prato pronto · conferir expedição e serviço",r.pronto);
 rows.push(r);
 }
 for(const r of rows){const a=policy.get(r.ref);if(!a?.bebida_primeiro||!["principal","entrada"].includes(r.etapa)||!["pronto","recebido","servido"].includes(r.estado_servico))continue;const bebidas=rows.filter(b=>b.sessao===r.sessao&&b.rodada===r.rodada&&b.etapa==="bebida"&&b.estado_servico!=="retido"&&b.estado_servico!=="servido");
 if(bebidas.length)r.alertas.push({tipo:"bebida",prioridade:4,motivo:"Bebida da mesma rodada sem serviço confirmado · conferir bar",desde:r.pronto,mesa:r.mesa,sessao:r.sessao,ref:r.ref,praca:"BAR"});
 }
 const conflicts=new Set(current.filter(s=>current.filter(t=>t.mesa===s.mesa).length>1).map(s=>s.mesa));
 const alerts=rows.flatMap(r=>r.alertas).filter(a=>!conflicts.has(a.mesa)).sort((a,b)=>b.prioridade-a.prioridade||(a.desde??Infinity)-(b.desde??Infinity)||a.mesa-b.mesa);
 const mesas=current.filter(s=>!conflicts.has(s.mesa)).map(s=>({mesa:s.mesa,sessao:s.ref,linhas:rows.filter(r=>r.sessao===s.ref),alertas:alerts.filter(a=>a.sessao===s.ref)}));
 return {estado:"simulacao",mesas,alertas:alerts,linhas:rows};
}
