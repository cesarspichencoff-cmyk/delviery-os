// Integração da revisão 06/12-f: receptor publicado (receiver-lente) + cadeia de releitura, sobre SQLite real
// (node:sqlite, mesmo SQL do D1) e Ed25519 real (chave gerada aqui, nunca a da ponte).
// Pacotes DERIVADOS DO REAL: a lista real das 21h06 e o pacote real cortado pelo caixa, repetido com todos os
// carimbos de 13 dígitos deslocados (cadência medida ~25 s). Fora do Git.
// node qa/cadeia-integracao.mjs <pasta-servidor-completa> <pasta-com-antes-1.json-e-unknown-1.json>
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import {DatabaseSync} from 'node:sqlite';
const dir=path.resolve(process.argv[2]),reais=path.resolve(process.argv[3]);
const imp=f=>import(pathToFileURL(path.join(dir,f)).href);
const {detailReceiver,schemaDetail}=await imp('receiver-lente-20261205.mjs');
const {canonical,bytes}=await imp('contrato-gestor-dispatch-overview-r77.candidate.mjs');
const {deliveryVigente}=await imp('delivery-vigente-20261206.mjs');
const LACUNA_MS=180_000; // literal: o teste não herda o limite do módulo
const {registrarCadeia,lerCadeia,vigenteComCadeia,proximoEstado,schemaCadeia}=await imp('delivery-cadeia-20261206.mjs');
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
function d1(sqlite){return {prepare(sql){const st=sqlite.prepare(sql);let a=[];const api={bind:(...x)=>{a=x;return api},
 run:async()=>{const r=st.run(...a);return {meta:{changes:Number(r.changes)}}},first:async()=>st.get(...a)??null};return api}}}
const {publicKey,privateKey}=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
const antes=JSON.parse(fs.readFileSync(path.join(reais,'antes-1.json'),'utf8')),corte=JSON.parse(fs.readFileSync(path.join(reais,'unknown-1.json'),'utf8'));
const desloca=(x,ms)=>Array.isArray(x)?x.map(y=>desloca(y,ms)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,/(_at|_em)$/.test(k)&&Number.isSafeInteger(v)&&v>1e12?v+ms:desloca(v,ms)])):x;
async function pacote(obs,emitido){const e={issued_at:emitido,observation:obs,schema:'deliveryos-signed-detail@1',sequence:obs.captured_at,source:'itaim-reader-detail'};
 const sig=new Uint8Array(await crypto.subtle.sign('Ed25519',privateKey,bytes(e)));return canonical({envelope:e,signature:Buffer.from(sig).toString('hex')})}
const pedido=raw=>new Request('https://tata/api/reader-detail/ingest',{method:'POST',headers:{'Content-Type':'application/json'},body:raw});
function banco(comCadeia=true){const s=new DatabaseSync(':memory:');s.exec(schemaDetail);if(comCadeia)s.exec(schemaCadeia);return {s,db:d1(s)}}
// Mesma fiação do worker gerado: registra só depois de 200 e devolve a resposta original.
async function ingerir(b,obs,agora,registrar=true){const req=pedido(await pacote(obs,obs.captured_at+1000)),copia=req.clone(),res=await detailReceiver({db:b.db,key:publicKey,clock:()=>agora}).ingest(req);const est=res.status===200&&registrar?await registrarCadeia(b.db,copia):null;return {status:res.status,est,copia}}
async function api(b,agora){const r=await detailReceiver({db:b.db,key:publicKey,clock:()=>agora}).read(true);const v=r.status===200?await r.json():null;return {v,vc:vigenteComCadeia(v,v?await lerCadeia(b.db):null,agora)}}
const c0=antes.captured_at,N0=antes.delivery.orders.length,OC=antes.order_context.length,PA=antes.packaging_advice.length;
const passo=25_000,corteEm=k=>desloca(corte,(k-1)*passo); // k=1 → o pacote real cortado (c0+60 s)
// Lista inteira em outro instante: TODO carimbo de 13 dígitos (prazos inclusive), para continuar válida no contrato.
const deslocaTudo=(x,ms)=>Array.isArray(x)?x.map(y=>deslocaTudo(y,ms)):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,Number.isSafeInteger(v)&&v>1e12?v+ms:deslocaTudo(v,ms)])):x;

// 1. Turno calmo: lista real e 40 cortes seguidos (~17 min), nenhum pedido muda.
{const b=banco();let r=await ingerir(b,antes,c0+1500);t('lista real aceita e cadeia iniciada',r.status===200&&r.est==='LISTA');
 let todos=true,base=new Set(),min=Infinity,comandas=true,sacolas=true,eRule=null;
 for(let k=1;k<=40;k++){const o=corteEm(k);r=await ingerir(b,o,o.captured_at+1500);if(r.status!==200||r.est!=='CADEIA')todos=false;
  const x=await api(b,o.captured_at+3000);base.add(x.vc.delivery?.vigencia_servidor?.base);min=Math.min(min,x.vc.delivery?.orders?.length??0);
  if(x.vc.blocos?.order_context?.length!==OC)comandas=false;if(x.vc.blocos?.packaging_advice?.length!==PA)sacolas=false;
  if(k===40)eRule=deliveryVigente(x.v,{sequence:c0,captured_at:c0,delivery:antes.delivery},o.captured_at+3000);}
 t('40 cortes aceitos, a cadeia avançou em todos',todos);
 t('a lista não sumiu em nenhuma das 40 leituras ('+min+' pedidos no mínimo)',min===N0);
 t('todas pela cadeia, nenhuma pela contingência',base.size===1&&base.has('cadeia'));
 t('prova da comanda da mesma leitura junto da lista em todas ('+OC+')',comandas);
 t('sacolas da mesma leitura junto da lista em todas ('+PA+')',sacolas);
 t('reproduz: a regra só de 15 min (e) já teria derrubado a lista aos 16 min',eRule?.status==='UNKNOWN');
 const x=await api(b,corteEm(40).captured_at+3000),d=x.vc.delivery;
 t('nenhum pedido rejuvenescido',d.latest_observed_at===antes.delivery.latest_observed_at&&d.orders.every((o,i)=>o.observado_em===antes.delivery.orders[i].observado_em));
 t('lista carregada não autoriza ação',d.vigencia_servidor.autoriza_acao===false);
 t('marca a hora da lista e da última releitura',d.vigencia_servidor.lista_capturada_em===c0&&d.vigencia_servidor.reobservado_ate>c0+15*60_000);
 // 2. Replay e fora de ordem: recusados pelo receptor, cadeia intacta.
 const antesEstado=JSON.stringify(await lerCadeia(b.db));
 r=await ingerir(b,corteEm(40),corteEm(40).captured_at+2000);t('replay recusado e cadeia intacta',r.status!==200&&JSON.stringify(await lerCadeia(b.db))===antesEstado);
 r=await ingerir(b,corteEm(20),corteEm(40).captured_at+2500);t('pacote atrasado (fora de ordem) não mexe na cadeia',(r.status!==200||r.est==='FORA_DE_ORDEM')&&JSON.stringify(await lerCadeia(b.db))===antesEstado);
 // 3. Lacuna: o leitor some 6 min e volta saudável. A cadeia quebra e não se recompõe sem lista nova.
 const volta=desloca(corteEm(40),6*60_000);r=await ingerir(b,volta,volta.captured_at+1500,false);
 {const z=await api(b,volta.captured_at+3000);t('gravação da cadeia falhou no pacote da lacuna: a cadeia do pacote anterior não vale para ele',z.vc.delivery.vigencia_servidor?.base!=='cadeia');}
 t('lacuna de 6 min quebra a cadeia',await registrarCadeia(b.db,r.copia)==='QUEBRA');
 let y=await api(b,volta.captured_at+3000);t('depois da lacuna e fora da contingência: sem lista (UNKNOWN), sem comanda carregada',y.vc.delivery.status==='UNKNOWN'&&y.vc.blocos===null);
 const seguinte=desloca(volta,passo);r=await ingerir(b,seguinte,seguinte.captured_at+1500);t('releitura curta depois da quebra não recompõe a cadeia',r.est==='QUEBRA');
 // 4. Lista nova reinicia a cadeia.
 const nova=deslocaTudo(antes,(seguinte.captured_at-c0)+passo);r=await ingerir(b,nova,nova.captured_at+1500);t('lista nova reinicia a cadeia ('+r.status+'/'+r.est+')',r.est==='LISTA');
 const corteN=desloca(seguinte,2*passo);r=await ingerir(b,corteN,corteN.captured_at+1500);y=await api(b,corteN.captured_at+3000);
 t('e volta a carregar pela cadeia com a lista nova',r.est==='CADEIA'&&y.vc.delivery.vigencia_servidor?.base==='cadeia'&&y.vc.delivery.vigencia_servidor.lista_capturada_em===nova.captured_at);}

// 5. Leitor sem prova (DEGRADED): quebra; dentro de 15 min vale só a contingência, marcada.
{const b=banco();await ingerir(b,antes,c0+1500);const o=corteEm(1);o.delivery_health={...o.delivery_health,verdict:'DEGRADED',recent_progress:false};
 const r=await ingerir(b,o,o.captured_at+1500);const x=await api(b,o.captured_at+3000);
 t('leitor sem prova quebra a cadeia',r.est==='QUEBRA');
 t('sem prova do leitor nem a contingência carrega',x.vc.delivery.status==='UNKNOWN');
 const o2=corteEm(2);await ingerir(b,o2,o2.captured_at+1500);const x2=await api(b,o2.captured_at+3000);
 t('leitor volta com prova dentro de 15 min: lista pela CONTINGÊNCIA, marcada',x2.vc.delivery.vigencia_servidor?.base==='contingencia'&&x2.vc.delivery.orders.length===N0&&x2.vc.delivery.vigencia_servidor.autoriza_acao===false);}

// 6. Tabela ausente: ingestão segue 200, nada carrega (como antes da e).
{const b=banco(false);let r=await ingerir(b,antes,c0+1500);t('sem a tabela: ingestão 200 e registro só FALHA',r.status===200&&r.est==='FALHA');
 const o=corteEm(1);r=await ingerir(b,o,o.captured_at+1500);const x=await api(b,o.captured_at+3000);t('sem a tabela: lista cortada fica UNKNOWN, sem erro',r.status===200&&x.vc.delivery.status==='UNKNOWN');}

// 7. Duas ingestões simultâneas: o estado nunca volta para trás.
{const b=banco();await ingerir(b,antes,c0+1500);const o1=corteEm(1),o2=corteEm(2);
 const reqs=[o1,o2].map(o=>({o,req:pedido('')}));
 const mk=async o=>{const req=pedido(await pacote(o,o.captured_at+1000));return {req,copia:req.clone()}};
 const a=await mk(o1),c=await mk(o2);const R=detailReceiver({db:b.db,key:publicKey,clock:()=>o2.captured_at+1500});
 const s1=await R.ingest(a.req),s2=await R.ingest(c.req);const est=await Promise.all([registrarCadeia(b.db,c.copia),registrarCadeia(b.db,a.copia)]);
 const e=await lerCadeia(b.db);t('simultâneas: '+est.join('/')+'; estado na sequência mais nova ou intacto, nunca para trás',(s1.status===200&&s2.status===200)&&e.ultima_sequence>=o1.captured_at&&(e.ultima_sequence===o2.captured_at||est.includes('CONCORRENTE')||est.includes('FORA_DE_ORDEM')));}

// 8. Regras puras: troca de dia, lacuna exata, lista malformada.
{const L={status:'OBSERVED_PARTIAL',latest_observed_at:0,orders:[]};const h=(cap,ls)=>({verdict:'HEALTHY',recent_progress:true,checked_at:cap-1000,last_success_s:ls,heartbeat_s:5,checkpoint_s:2});
 const D=Date.UTC(2026,11,7,2,59,0); // 23h59 em São Paulo
 let s=proximoEstado(null,D,{captured_at:D,delivery:{...L,latest_observed_at:D-10_000},delivery_health:h(D,5)});
 const n=D+90_000,s2=proximoEstado(s,n,{captured_at:n,delivery:{status:'UNKNOWN'},delivery_health:h(n,5)});
 t('virada do dia quebra a cadeia',s2.cadeia_ok===0);
 const L2=D-3*3600_000;s=proximoEstado(null,L2,{captured_at:L2,delivery:{...L,latest_observed_at:L2-1000},delivery_health:h(L2,0)});
 const ok=L2-1000+LACUNA_MS+1000,s3=proximoEstado(s,ok,{captured_at:ok,delivery:{status:'UNKNOWN'},delivery_health:h(ok,0)});
 t('lacuna de exatamente 180 s mantém',s3.cadeia_ok===1);
 const nok=L2-1000+LACUNA_MS+2000,s4=proximoEstado(s,nok,{captured_at:nok,delivery:{status:'UNKNOWN'},delivery_health:h(nok,0)});
 t('lacuna acima de 180 s quebra',s4.cadeia_ok===0);
 const m=L2+30_000,s5=proximoEstado(s,m,{captured_at:m,delivery:{status:'OBSERVED_PARTIAL',orders:null},delivery_health:h(m,0)});
 t('lista malformada não vira lista e quebra a cadeia',s5.cadeia_ok===0&&s5.lista_sequence===s.lista_sequence);
 t('duplicado devolve null',proximoEstado(s,L2,{captured_at:L2,delivery:L})===null);}
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
