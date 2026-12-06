// Testes de unidade: relógio explícito e continuidade da lista (revisão 05/12-d). node qa/continuidade.test.mjs
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import os from 'node:os';
// A raiz do repositório é CommonJS: os módulos da tela rodam numa cópia marcada como ESM.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'continuidade-'));fs.mkdirSync(path.join(tmp,'surfaces'));fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}');
for(const f of ['surfaces/relogio-leitura.js','surfaces/continuidade-lista.js'])fs.copyFileSync(path.resolve(process.argv[2]||'assets',f),path.join(tmp,f));
const A=p=>pathToFileURL(path.join(tmp,p)).href;
const {agora,comLente,avaliadoEm}=await import(A('surfaces/relogio-leitura.js'));
const {criarContinuidade,reobservadoEm,avisoVigencia}=await import(A('surfaces/continuidade-lista.js'));
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const C=Date.UTC(2026,11,6,0,0,0);// 21:00 em São Paulo
const health=(o={})=>({verdict:'HEALTHY',recent_progress:true,checked_at:C-2000,last_success_s:20,heartbeat_s:4,checkpoint_s:2,...o});
const lista=(mudou,n=3)=>({status:'OBSERVED_PARTIAL',day:'2026-12-05',latest_observed_at:mudou,retained:n,lines:n,dailyTotal:null,orders:Array.from({length:n},(_,i)=>({ref:'r'+i,observado_em:mudou-i*1000,codigo_curto:'000'+i,itens:[],prazo:null}))});
const UNK={status:'UNKNOWN',orders:null,stations:null,retained:null,dailyTotal:null,pending:null,actions:false};
const pac=(cap,delivery,h=health({checked_at:cap-2000}))=>({observed_at:cap,delivery,delivery_health:h});

// Relógio
const real=Date.now();t('fora da lente: agora() = relógio real',Math.abs(agora()-real)<50);
t('dentro da lente: agora() = lente',comLente(123456789,()=>agora())===123456789);
t('Date.now global intocado dentro da lente',comLente(1,()=>Math.abs(Date.now()-real)<1000));
t('lente aninhada restaura a anterior',comLente(5,()=>{comLente(9,()=>{});return agora()})===5);
t('exceção dentro da lente restaura',(()=>{try{comLente(7,()=>{throw 1})}catch{}return avaliadoEm()===null})());
t('lente inválida = relógio real',comLente(NaN,()=>Math.abs(agora()-Date.now())<50));

// reobservadoEm
t('reob = checked_at - last_success',reobservadoEm(pac(C,UNK))===C-2000-20000);
t('reob nunca depois da captura',reobservadoEm(pac(C,UNK,health({checked_at:C+3000,last_success_s:0})))===C);
t('sem prova: DEGRADED',reobservadoEm(pac(C,UNK,health({verdict:'DEGRADED'})))===null);
t('sem prova: sem progresso recente',reobservadoEm(pac(C,UNK,health({recent_progress:false})))===null);
t('sem prova: saúde velha (>180 s antes da captura)',reobservadoEm(pac(C,UNK,health({checked_at:C-181000})))===null);
t('sem prova: saúde do futuro',reobservadoEm(pac(C,UNK,health({checked_at:C+6000})))===null);
t('sem prova: último sucesso > 180 s',reobservadoEm(pac(C,UNK,health({last_success_s:181})))===null);

// Continuidade
{const c=criarContinuidade({memoria:false});const v=pac(C,lista(C-170000));const o=c.aplicar(v);
 t('lista válida: vigência = último lote saudável',o.delivery.latest_observed_at===C-22000);
 t('lista válida: mudança original preservada',o.delivery.ultima_mudanca_em===C-170000&&o.delivery.vigencia.carregada===false);
 t('lista válida: pacote de entrada não é alterado',v.delivery.latest_observed_at===C-170000&&!('vigencia' in v.delivery));
 t('lista válida: pedidos não rejuvenescem',o.delivery.orders[0].observado_em===C-170000);
 const o2=c.aplicar(pac(C+25000,UNK));
 t('UNKNOWN com leitor saudável: segue a última lista, marcada',o2.delivery.status==='OBSERVED_PARTIAL'&&o2.delivery.vigencia.carregada===true&&o2.delivery.orders.length===3);
 t('carregada: vigência = lote do pacote novo',o2.delivery.latest_observed_at===C+25000-22000);
 t('carregada: diz de quando é a lista',o2.delivery.vigencia.lista_capturada_em===C);
 t('carregada: aviso visível',avisoVigencia(o2.delivery,x=>new Date(x).toISOString().slice(11,19)).includes('data-lista-carregada'));
 t('lista própria: sem aviso',avisoVigencia(o.delivery,String)==='');
 const o3=c.aplicar(pac(C+50000,UNK,health({checked_at:C+48000,verdict:'STALLED'})));
 t('UNKNOWN com leitor STALLED: lista cai',o3.delivery.status==='UNKNOWN');
 const o4=c.aplicar(pac(C+15*60000+1,UNK,health({checked_at:C+15*60000-1000})));
 t('mais de 15 min desde a lista: cai',o4.delivery.status==='UNKNOWN');
 const o5=c.aplicar(pac(C+16*60000,UNK,health({checked_at:C+16*60000-1000})));
 t('e não volta depois de largada',o5.delivery.status==='UNKNOWN');}
{const c=criarContinuidade({memoria:false});const D=Date.UTC(2026,11,6,2,59,50);// 23:59:50 em São Paulo
 c.aplicar(pac(D,lista(D-10000)));const outroDia=D+40000;// 00:00:30 do dia seguinte, 40 s depois
 t('virada do dia: não carrega lista de ontem',c.aplicar(pac(outroDia,UNK,health({checked_at:outroDia-1000}))).delivery.status==='UNKNOWN');}
{const c=criarContinuidade({memoria:false});c.aplicar(pac(C,lista(C-10000)));
 t('pacote mais velho que a lista guardada: não carrega',c.aplicar(pac(C-1000,UNK,health({checked_at:C-2000}))).delivery.status==='UNKNOWN');}
{const c=criarContinuidade({memoria:false});c.aplicar(pac(C,lista(C-10000)));c.limpar();
 t('limpar (sessão encerrada) larga a lista',c.aplicar(pac(C+20000,UNK,health({checked_at:C+18000}))).delivery.status==='UNKNOWN');}
{const c=criarContinuidade({memoria:false});
 t('sem lista anterior: UNKNOWN passa como veio',c.aplicar(pac(C,UNK)).delivery===UNK);
 t('pacote sem observed_at passa intacto',c.aplicar({delivery:UNK}).delivery===UNK);}
// Lista que o servidor já carregou (06/12-e).
{const c=criarContinuidade({memoria:false}),capt=C-5*60000,srv={...lista(C-7*60000),vigencia_servidor:{carregada:true,lista_capturada_em:capt}};
 const x=c.aplicar(pac(C,srv)).delivery;
 t('servidor carregou: a tela marca como carregada',x.vigencia.carregada===true);
 t('servidor carregou: a hora mostrada é a da captura da lista',x.vigencia.lista_capturada_em===capt);
 t('servidor carregou: aviso de vigência aparece',/data-lista-carregada/.test(avisoVigencia(x,y=>String(y))));
 const depois=c.aplicar(pac(capt+15*60000+1000,UNK));
 t('servidor carregou: a janela de 15 min conta da captura da lista, não do pacote',depois.delivery===UNK);}
{const c=criarContinuidade({memoria:false});c.aplicar(pac(C,lista(C-30000)));
 const velho={...lista(C-9*60000),vigencia_servidor:{carregada:true,lista_capturada_em:C-8*60000}},x=c.aplicar(pac(C+20000,velho)).delivery;
 t('carregada mais velha não substitui a guardada mais nova',c.aplicar(pac(C+40000,UNK)).delivery.orders[0].observado_em===C-30000&&x.vigencia.carregada===true);}
{const c=criarContinuidade({memoria:false}),x=c.aplicar(pac(C,{...lista(C-10000),vigencia_servidor:{carregada:true,lista_capturada_em:C+60000}})).delivery;
 t('marca do servidor com captura no futuro é ignorada',x.vigencia.carregada===false&&x.vigencia.lista_capturada_em===C);}
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
