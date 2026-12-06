// Teste da releitura confirmada (06/12, contrato v2), no caixa, contra os módulos REAIS do lab. Pedidos SINTÉTICOS (nenhum dado de
// cliente). Primeiro reproduz o defeito na r6; depois prova a r7.  node teste-releitura-r7.mjs <pasta-lab>
import {pathToFileURL} from 'node:url';import path from 'node:path';
const dir=path.resolve(process.argv[2]),imp=n=>import(pathToFileURL(path.join(dir,n)).href);
const r6=await imp('consolidado-leitores-independent-hours-r6.candidate.mjs'),r7=await imp('consolidado-leitores-releitura-r7.candidate.mjs'),{confirmacaoDeLeitura}=await imp('confirmacao-leitura-r7.mjs');
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const SP=(h,m,s=0,d=6)=>Date.UTC(2026,11,d,h+3,m,s),day='2026-12-06',N=SP(20,0);
const row=(k,mudouHa)=>({chave:'0001|01|'+k+'|1',dia:day,origem:'DLV_IFO',observado_em:new Date(N-mudouHa).toISOString(),itens:[{codigo:'9500006000',codigo_arvore:'9500006000',quantidade:2}],revisao:String(k%10).repeat(64),codigo_curto:'0'+k,turno:'JANTAR',retido:true});
const src=rows=>({estado:'lido',invalidos:0,pedidos:rows});
const lista=[row(101,200_000),row(102,260_000)];
// 1. Reprodução: nenhum pedido muda há 200 s → r6 perde a lista.
t('REPRODUZ: r6 marca HISTORICAL_PARTIAL após 200 s sem mudança',r6.deliveryModel(src(lista),N,day).status==='HISTORICAL_PARTIAL');
// 2. r7 sem prova de leitura = r6, campo a campo.
t('r7 sem confirmação é idêntica à r6',JSON.stringify(r7.deliveryModel(src(lista),N,day))===JSON.stringify(r6.deliveryModel(src(lista),N,day)));
// 3. Releitura confirmada há 10 s mantém a lista e NÃO mexe na última mudança (contrato v2).
const v=r7.deliveryModel(src(lista),N,day,undefined,undefined,undefined,undefined,undefined,undefined,null,N-10_000);
t('r7 com releitura confirmada há 10 s mantém a lista',v.status==='OBSERVED_PARTIAL'&&v.orders.length===2);
t('latest_observed_at continua a última MUDANÇA (o contrato v2 exige = max(observado_em))',v.latest_observed_at===N-200_000);
t('última alteração continua por pedido (observado_em)',v.orders[0].observado_em===N-200_000&&v.orders[1].observado_em===N-260_000);
// 4. Bordas (150 s na captura: folga para o recebimento na nuvem, que exige <= 180 s no relógio dela).
const est=(c,rows=lista,now=N)=>r7.deliveryModel(src(rows),now,day,undefined,undefined,undefined,undefined,undefined,undefined,null,c);
t('confirmação de 151 s não vale',est(N-151_000).status==='HISTORICAL_PARTIAL');
t('confirmação de exatamente 150 s vale',est(N-150_000).status==='OBSERVED_PARTIAL');
t('confirmação no futuro não vale',est(N+5_000).status==='HISTORICAL_PARTIAL');
t('confirmação de ontem não vale',est(SP(23,59,0,5),lista,SP(0,1,0,6)).status!=='OBSERVED_PARTIAL');
const nova=est(N-100_000,[row(103,30_000)]);t('mudança mais nova que a confirmação: latest = a mudança',nova.status==='OBSERVED_PARTIAL'&&nova.latest_observed_at===N-30_000);
const vazio=est(N-10_000,[]);t('sem pedidos e leitor confirmado: continua sem lista (nada inventado)',vazio.status!=='OBSERVED_PARTIAL'&&vazio.orders.length===0);
t('checkpoint inválido continua UNKNOWN mesmo com confirmação',r7.deliveryModel({estado:'erro'},N,day,undefined,undefined,undefined,undefined,undefined,undefined,null,N-1000).status==='UNKNOWN');
// 5. Prova de leitura vinda da saúde.
const H={verdict:'HEALTHY',recent_progress:true,checked_at:N,heartbeat_s:5,last_success_s:20,checkpoint_s:40};
t('saúde saudável: confirmação usa a idade mais antiga',confirmacaoDeLeitura(H)===N-40_000);
t('DEGRADED não confirma',confirmacaoDeLeitura({...H,verdict:'DEGRADED'})===null);
t('sem progresso recente não confirma',confirmacaoDeLeitura({...H,recent_progress:false})===null);
t('idade acima de 180 s não confirma',confirmacaoDeLeitura({...H,checkpoint_s:181})===null);
t('saúde ausente não confirma',confirmacaoDeLeitura(null)===null&&confirmacaoDeLeitura({...H,last_success_s:null})===null);
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
