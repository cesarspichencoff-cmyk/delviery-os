// Contagem única de pedidos (11/12): Pedidos do dia = Gestor (almoço + jantar + fora de turno) + App + Celular;
// Ativos = Gestor (preparo + prontos + rota + aceite); Teknisa e lista do leitor só como conferência.
// Só muda exibição e rótulo: nenhum leitor, contrato ou ingestão é tocado.  node qa/contagem-unica.test.mjs [assets]
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import os from 'node:os';
const src=path.resolve(process.argv[2]||'assets');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'contagem-'));fs.cpSync(src,tmp,{recursive:true});fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}');
globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
const imp=f=>import(pathToFileURL(path.join(tmp,f)).href);
const {pedidosDoDia,overviewToday,clearOverview}=await imp('surfaces/resumo-dia-agora.js');
const {modeloExpedicao,expedicaoAgoraView}=await imp('surfaces/expedicao-agora.js');
const {resumoSacolas,sacolasResumoView}=await imp('surfaces/sacolas-resumo.js');
const {fluxoObservado}=await imp('surfaces/fluxo-itaim.js');
const {panorama}=await imp('surfaces/tata-conversa.js');
const {leituraCentral}=await imp('inteligencia-tata.js');
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const now=Date.UTC(2026,11,11,23,0,0),dia='2026-12-11';
const gd=(l,d,o)=>({schema:'deliveryos-gestor-daily@1',unit:'ITAIM',day:dia,authority:false,source_at:now-20000,lunch:l,dinner:d,outside:o,total:l+d+o});
const cc=(app,phone)=>({schema:'deliveryos-channel-counts@1',unit:'ITAIM',day:dia,observed_at:now-30000,app,phone,coverage_complete:false});
const od=n=>({schema:'deliveryos-operational-daily@1',day:dia,coverage_complete:false,operational_authority:false,observed_at:now-60000,known_orders:n});
const gs=(preparo,prontos,rota,aceite)=>({schema:'deliveryos-gestor-status@1',unit:'ITAIM',source:'LOCAL_5397_GESTOR_VM',authority:false,coverage:'ACTIVE_ROWS_RECONCILED',source_at:now-15000,preparo,prontos,rota,aceite,chegada:0,ativos:preparo+prontos+rota+aceite});
const vm=x=>({schema:'deliveryos-real-viewmodels@1',unit:'ITAIM',demonstracao:false,somente_leitura:true,operational_authority:false,observed_at:now-5000,...x});

{const x=pedidosDoDia(vm({gestor_daily:gd(72,204,0),channel_counts:cc(2,1)}),now);
 t('pedidos do dia: 72 + 204 + 0 (Gestor) + 2 (App) + 1 (Celular) = 279',x&&x.total===279&&x.ifood===276&&x.app===2&&x.celular===1&&x.completo===true);}
{const x=pedidosDoDia(vm({gestor_daily:gd(72,204,3),channel_counts:cc(2,1)}),now);t('pedidos do dia: fora de turno entra na soma',x.total===282&&x.fora===3);}
t('pedidos do dia: sem Gestor é null, nunca a Teknisa no lugar',pedidosDoDia(vm({operational_daily:od(277),channel_counts:cc(2,1)}),now)===null);
{const g=gd(72,204,0);g.total=999;t('pedidos do dia: Gestor com partes que não fecham é null',pedidosDoDia(vm({gestor_daily:g}),now)===null);}
{const g=gd(72,204,0);g.source_at=now-120000;t('pedidos do dia: Gestor velho (mais de 90 s) é null',pedidosDoDia(vm({gestor_daily:g}),now)===null);}
{const x=pedidosDoDia(vm({gestor_daily:gd(72,204,0)}),now);t('pedidos do dia: sem App/Celular, total só do iFood e marcado incompleto',x.total===276&&x.completo===false&&x.app===null);}

clearOverview();
{const h=overviewToday(vm({gestor_daily:gd(72,204,0),channel_counts:cc(2,1),operational_daily:od(277)}),now);
 t('Resumo do dia: manchete é 279 pedidos no Delivery',/data-pedidos-dia><strong>279<\/strong> pedidos hoje no Delivery: iFood pelo Gestor, App da casa e Celular/.test(h));
 t('Resumo do dia: Teknisa continua lida e aparece como conferência (277, 2 a menos)',/data-conferencia-teknisa><small>Conferência: a Teknisa leu 277 comandas até .*2 a menos que o total, a conferir/.test(h));
 t('Resumo do dia: Teknisa não é manchete',!/<strong>277<\/strong>/.test(h));
 t('Resumo do dia: App e Celular seguem nas caixas',/App da casa<\/small><strong>2</.test(h)&&/Celular \/ WhatsApp<\/small><strong>1</.test(h));
 t('Resumo do dia: Salão agora segue no lugar',/<h3>Salão agora<\/h3>/.test(h));}
clearOverview();
{const h=overviewToday(vm({operational_daily:od(277)}),now);t('Resumo do dia: sem Gestor mostra "—", não 277',/data-pedidos-dia><strong>—<\/strong>/.test(h)&&/Teknisa leu 277 comandas/.test(h));}
clearOverview();
{const v=vm({gestor_daily:gd(72,204,0),channel_counts:cc(2,1)});v.observed_at=now-60000;t('Resumo do dia: leitura geral velha não mostra total',/<strong>—<\/strong> Pedidos do dia sem leitura/.test(overviewToday(v,now)));}

{const v=vm({gestor_status:gs(30,10,8,1),delivery:{status:'OBSERVED_PARTIAL',orders:[]}}),m=modeloExpedicao(v,now);
 t('Expedição: ativos do Gestor incluem aguardando aceite (30+10+8+1 = 49)',m&&m.resumo.ativos===49&&m.resumo.aceite===1);
 const h=expedicaoAgoraView(v,now);t('Expedição: tela mostra "Ativos no Gestor: 49"',/data-ativos-gestor="49"/.test(h)&&/Ativos no Gestor: <b>49<\/b>/.test(h));}

{const emb={action_authorized:false,basis:'EXACT_REVISION_DOCUMENT_RULE',internal_separation:false,physical_count:null,review:'ONE_BAG_RULE',rule_count:null,size:null};
 const orders=Array.from({length:75},(_,i)=>({ref:'r'+i,revisao:1,codigo_curto:String(1000+i),retido:false,embalagem:emb,academia:null}));
 const v={unit:'ITAIM',observed_at:now-5000,delivery:{status:'OBSERVED_PARTIAL',orders},packaging_advice:[],gestor_status:gs(30,10,8,1)};
 const x=resumoSacolas(v,now),h=sacolasResumoView(v,now);
 t('Sacolas: previsão continua sobre a lista do leitor (75) e mostra Ativos no Gestor (49)',x.ativos===75&&x.ativos_gestor===49);
 t('Sacolas: rótulo explica a diferença (26 a mais, a conferir)',/data-ativos-gestor="49"><strong>Ativos no Gestor: 49\.<\/strong>/.test(h)&&/26 a mais que o Gestor, a conferir/.test(h));
 const y=resumoSacolas({...v,gestor_status:undefined},now);t('Sacolas: sem leitura do Gestor, ativos_gestor é null e a previsão não muda',y.ativos_gestor===null&&y.ativos===75&&/sem leitura agora/.test(sacolasResumoView({...v,gestor_status:undefined},now)));}

{const r=fluxoObservado({snapshot:vm({gestor_status:gs(30,10,8,1)}),now}),h=typeof r==='string'?r:JSON.stringify(r);
 t('Agora: linha "Ativos no Gestor: 49 · inclui 1 aguardando aceite" ao lado das 3 caixas',/data-ativos-gestor=\\?"49/.test(h)&&/inclui 1 aguardando aceite/.test(h));}
{const v=vm({gestor_daily:gd(72,204,0),channel_counts:cc(2,1),operational_daily:od(277)}),p=panorama(v,now);
 t('Kai: panorama leva o total único (279) e as partes',p.gestorDia&&p.gestorDia.unificado===279&&p.gestorDia.total===276&&p.gestorDia.app===2&&p.gestorDia.celular===1);
 const L=leituraCentral(v,now,{perfil:'gerencia'}),it=(L?.itens||[]).find(i=>i.id==='pedidos-dia'),txt=JSON.stringify(it||{});
 t('Kai: item do dia diz "Pedidos do dia no Delivery: 279 (iFood pelo Gestor 276, App 2, Celular 1)"',/Pedidos do dia no Delivery: 279 \(iFood pelo Gestor 276, App 2, Celular 1\)/.test(txt));}
const fv=fs.readFileSync(path.resolve(src,'../servidor/fontes-reais-view.mjs'),'utf8');
t('Fontes reais: lista do leitor rotulada como no máximo 250, não total do dia',/no máximo 250, não é o total do dia/.test(fv)&&!/Registros iFood retidos no leitor</.test(fv));

console.log(pass+'/'+(pass+fail));if(fail)process.exit(1);
