// Testes da lista do delivery no servidor (revisão 06/12-e).
// node qa/vigente.test.mjs <pasta-servidor-completa> [pasta-capturas-reais]
// A pasta do servidor precisa dos módulos de dados (fora do Git); a do lab serve. Capturas reais ficam fora do Git;
// sem elas, o bloco real é PULADO em voz alta.
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';
const dir=path.resolve(process.argv[2]),capt=process.argv[3];
const {deliveryVigente,reobservadoEm,guardarUltimaLista,lerUltimaLista,MAX_CARREGAR_MS}=await import(pathToFileURL(path.join(dir,'delivery-vigente-20261206.mjs')).href);
const {deliveryObserved}=await import(pathToFileURL(path.join(dir,'adaptadores-salao-atores-r9.mjs')).href);
let pass=0,fail=0,skip=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};

const CAP=Date.UTC(2026,11,6,0,30,0);// 21h30 em São Paulo
const ord=(k,obs)=>({ref:'r'+k,revisao:1,codigo_curto:k,observado_em:obs,itens:[],retido:false});
const lista=(mudou,cap=CAP)=>({status:'OBSERVED_PARTIAL',latest_observed_at:mudou,orders:[ord('101',mudou-60000),ord('102',mudou)],retained:2});
const saude=(cap=CAP,ok=true)=>({verdict:ok?'HEALTHY':'DEGRADED',recent_progress:true,checked_at:cap-2000,last_success_s:20,heartbeat_s:2,checkpoint_s:20});
const pac=(o={})=>({unit:'ITAIM',operational_authority:false,captured_at:CAP,delivery:lista(CAP-150000),delivery_health:saude(),...o});

// 1. A trava da nuvem: lista com 150 s sem mudança, pergunta 40 s depois da captura.
{const v=pac(),agora=CAP+40000;
 t('reproduz: no relógio real a lista some (como no ar até 05/12)',deliveryObserved(v,agora).status==='UNKNOWN');
 const o=deliveryVigente(v,null,agora);
 t('corrige: leitor provou leitura há 22 s, a lista fica',o.status==='OBSERVED_PARTIAL'&&o.orders.length===2);
 t('a última mudança continua a da fonte (nada rejuvenesce)',o.latest_observed_at===CAP-150000&&o.orders[1].observado_em===CAP-150000);
 t('lista própria do pacote não é marcada como carregada',!('vigencia_servidor' in o));}
// Sem prova do leitor vale a lente de 05/12: a lista vale no instante da captura (+5 s), não no relógio de quem pergunta.
t('sem prova do leitor: lista que mudou há 200 s some',deliveryVigente(pac({delivery:lista(CAP-200000),delivery_health:null}),null,CAP+40000).status==='UNKNOWN');
t('com prova do leitor: a mesma lista de 200 s fica',deliveryVigente(pac({delivery:lista(CAP-200000)}),null,CAP+40000).status==='OBSERVED_PARTIAL');
t('sem prova do leitor: lista de 150 s vale pela lente da captura',deliveryVigente(pac({delivery_health:null}),null,CAP+40000).status==='OBSERVED_PARTIAL');
t('leitor fora de HEALTHY: some',deliveryVigente(pac({delivery:lista(CAP-200000),delivery_health:saude(CAP,false)}),null,CAP+40000).status==='UNKNOWN');
t('progresso recente falso: some',deliveryVigente(pac({delivery:lista(CAP-200000),delivery_health:{...saude(),recent_progress:false}}),null,CAP+40000).status==='UNKNOWN');
t('último lote há mais de 180 s: sem prova',reobservadoEm(pac({delivery_health:{...saude(),last_success_s:181}}))===null);
t('saúde datada no futuro da captura: sem prova',reobservadoEm(pac({delivery_health:{...saude(),checked_at:CAP+6000}}))===null);
t('pacote com 200 s: volta ao relógio real e a lista cai mesmo com prova',deliveryVigente(pac(),null,CAP+200000).status==='UNKNOWN');
t('lista de 10 min sem mudança e último lote há 190 s: cai',deliveryVigente(pac({delivery:lista(CAP-600000),delivery_health:{...saude(),last_success_s:190}}),null,CAP+3000).status==='UNKNOWN');

// 2. A trava do caixa: pacote sem lista; o servidor guardou a última válida.
const sem={status:'UNKNOWN',orders:null,actions:false};
const guardada=(capturada,mudou)=>({sequence:capturada,captured_at:capturada,delivery:lista(mudou,capturada)});
{const g=guardada(CAP-60000,CAP-200000),o=deliveryVigente(pac({delivery:sem}),g,CAP+3000);
 t('caixa cortou a lista: o servidor devolve a guardada',o.status==='OBSERVED_PARTIAL'&&o.orders.length===2);
 t('marcada como carregada, com a hora da captura dela',o.vigencia_servidor?.carregada===true&&o.vigencia_servidor.lista_capturada_em===CAP-60000);
 t('pedidos com o carimbo original',o.latest_observed_at===CAP-200000&&o.orders[0].observado_em===CAP-260000);}
t('limite do módulo é 15 min',MAX_CARREGAR_MS===15*60000);
t('sem prova do leitor: não carrega nem lista recente',deliveryVigente(pac({delivery:sem,delivery_health:null}),guardada(CAP-30000,CAP-40000),CAP+3000).status==='UNKNOWN');
t('sem prova do leitor: não carrega',deliveryVigente(pac({delivery:sem,delivery_health:null}),guardada(CAP-60000,CAP-200000),CAP+3000).status==='UNKNOWN');
t('guardada há mais de 15 min: não carrega',deliveryVigente(pac({delivery:sem}),guardada(CAP-15*60000-1,CAP-15*60000-1),CAP+3000).status==='UNKNOWN');
t('guardada há 15 min exatos: carrega',deliveryVigente(pac({delivery:sem}),guardada(CAP-15*60000,CAP-15*60000-10000),CAP+3000).status==='OBSERVED_PARTIAL');
{const C2=Date.UTC(2026,11,6,3,5,0),g={sequence:1,captured_at:C2-10*60000,delivery:lista(C2-11*60000,C2-10*60000)};// 23h55 → 00h05
 t('virou o dia em São Paulo: não carrega',deliveryVigente(pac({captured_at:C2,delivery:sem,delivery_health:saude(C2)}),g,C2+3000).status==='UNKNOWN');}
t('guardada depois da captura atual: não carrega',deliveryVigente(pac({delivery:sem}),guardada(CAP+1000,CAP-100000),CAP+3000).status==='UNKNOWN');
t('guardada com mudança depois da própria captura: recusa',deliveryVigente(pac({delivery:sem}),{sequence:1,captured_at:CAP-60000,delivery:lista(CAP-1000)},CAP+3000).status==='UNKNOWN');
t('guardada inválida: não carrega',deliveryVigente(pac({delivery:sem}),{sequence:1,captured_at:CAP-60000,delivery:{status:'UNKNOWN'}},CAP+3000).status==='UNKNOWN');
t('pacote com lista própria nunca é trocado pela guardada',deliveryVigente(pac({delivery:lista(CAP-10000)}),guardada(CAP-60000,CAP-200000),CAP+3000).orders[1].observado_em===CAP-10000);

// 3. Guardar e ler nunca quebram a ingestão.
{const gravados=[];const db={prepare:sql=>({bind:(...a)=>({run:async()=>{gravados.push([sql,a]);return {meta:{changes:1}}}}),first:async()=>null})};
 const req=obs=>new Request('https://x/api/reader-detail/ingest',{method:'POST',body:JSON.stringify({envelope:{source:'itaim-reader-detail',sequence:7,issued_at:1,schema:'s',observation:obs},signature:'0'.repeat(128)})});
 t('guarda a lista válida do pacote aceito',await guardarUltimaLista(db,req(pac()))===true&&gravados.length===1&&gravados[0][1][2]===CAP&&JSON.parse(gravados[0][1][3]).orders.length===2);
 t('não guarda pacote sem lista',await guardarUltimaLista(db,req(pac({delivery:sem})))===false&&gravados.length===1);
 t('não guarda de outra fonte',await guardarUltimaLista(db,new Request('https://x',{method:'POST',body:JSON.stringify({envelope:{source:'outra',sequence:8,observation:pac()}})}))===false);
 t('corpo ilegível: devolve false, não lança',await guardarUltimaLista(db,new Request('https://x',{method:'POST',body:'{'}))===false);
 const quebrado={prepare:()=>{throw Error('no such table')}};
 t('tabela ausente na gravação: devolve false, não lança',await guardarUltimaLista(quebrado,req(pac()))===false);
 t('tabela ausente na leitura: null (continuidade desligada)',await lerUltimaLista(quebrado)===null);
 t('sequência menor não sobrescreve (cláusula WHERE presente)',/WHERE excluded\.sequence>reader_delivery_vigente\.sequence/.test(gravados[0][0]));}

// 4. O worker gerado muda só o previsto.
{const a=fs.readFileSync(path.join(dir,'worker-session-r101-lente.mjs'),'utf8'),b=fs.readFileSync(path.join(dir,'worker-session-r101-vigente.mjs'),'utf8');
 const la=a.split('\n'),lb=b.split('\n');t('sessão nova = publicada + 1 import, e 3 linhas trocadas',lb.length===la.length+1&&lb.filter(l=>!la.includes(l)).length===4);
 t('a ingestão guarda só depois de 200 e devolve a resposta original',b.includes("const copia=req.clone(),res=await detailReceiver({db:env.ACCESS_DB,key}).ingest(req);if(res.status===200)await guardarUltimaLista(env.ACCESS_DB,copia);return res"));
 t('não sobra deliveryObserved(v) no relógio real',!b.includes('delivery:deliveryObserved(v)'));}

// 5. Pacotes reais capturados ao vivo (só leitura, fora do Git).
if(capt&&fs.existsSync(capt)){
 const us=fs.readdirSync(capt).filter(f=>/^unknown-\d+\.json$/.test(f));
 if(!us.length){skip++;console.log('PULADO reais: nenhum UNKNOWN capturado ainda')}
 for(const f of us){const seq=f.match(/\d+/)[0],u=JSON.parse(fs.readFileSync(path.join(capt,f),'utf8')),af=path.join(capt,'antes-'+seq+'.json');
  if(!fs.existsSync(af)){skip++;console.log('PULADO real '+seq+': sem lista anterior');continue}
  const a=JSON.parse(fs.readFileSync(af,'utf8')),g={sequence:a.captured_at,captured_at:a.captured_at,delivery:a.delivery};
  const o=deliveryVigente(u,g,u.captured_at+3000);
  t('real '+seq+': caixa mandou UNKNOWN, leitor '+(u.delivery_health?.verdict??'?')+'; lista anterior de '+Math.round((u.captured_at-a.captured_at)/1000)+' s',u.delivery?.status!=='OBSERVED_PARTIAL');
  t('real '+seq+': servidor devolve a lista anterior, carregada, '+(o.orders?.length??0)+' pedidos',o.status==='OBSERVED_PARTIAL'&&o.vigencia_servidor?.carregada===true&&o.orders.length===a.delivery.orders.length);}
 const bom=path.join(capt,'ultimo-bom.json');
 if(fs.existsSync(bom)){const b=JSON.parse(fs.readFileSync(bom,'utf8'));const ch=b.delivery.latest_observed_at;
  t('real último bom: a lista própria passa no instante da captura',deliveryVigente(b,null,b.captured_at+3000).status==='OBSERVED_PARTIAL');
  const pior=b.captured_at+85000;t('real último bom: 85 s depois da captura ('+Math.round((pior-ch)/1000)+' s desde a última mudança) a lista '+(deliveryObserved(b,pior).status==='UNKNOWN'?'sumia e agora fica':'já ficava'),deliveryVigente(b,null,pior).status==='OBSERVED_PARTIAL'||reobservadoEm(b)===null);}
}else{skip++;console.log('PULADO reais: pasta de capturas ausente')}
console.log(pass+'/'+(pass+fail)+(skip?' · '+skip+' PULADO':''));process.exitCode=fail?1:0;
