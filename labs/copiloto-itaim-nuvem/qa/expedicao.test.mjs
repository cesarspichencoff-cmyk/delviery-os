// Testes do modelo de expedição e dos candidatos da Tatá (revisão 05/12-d).
// node qa/expedicao.test.mjs <assets> <api-body-real.json>
// O pacote real é lido do D1 (só leitura) e fica fora do Git; sem ele, os casos reais são PULADOS em voz alta.
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import os from 'node:os';
const src=path.resolve(process.argv[2]||'assets'),realFile=process.argv[3];
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'expedicao-'));fs.cpSync(src,tmp,{recursive:true});fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}');
globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
const {modeloExpedicao,expedicaoAgoraView,REGRAS}=await import(pathToFileURL(path.join(tmp,'surfaces/expedicao-agora.js')).href);
const {candidatos}=await import(pathToFileURL(path.join(tmp,'surfaces/assistente-turno.js')).href);
let pass=0,fail=0,skip=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};

if(realFile&&fs.existsSync(realFile)){
 const v=JSON.parse(fs.readFileSync(realFile,'utf8')),now=v.observed_at+3000,x=modeloExpedicao(v,now);
 t('real: modelo existe',!!x);
 t('real: um só caso para agir (1149, comanda 058)',x.agir.length===1&&x.agir[0].code==='1149'&&x.agir[0].id==='Comanda 058 · iFood 1149');
 t('real: 1149 é crítico pelo motoboy esperando 14 min e prazo passado',x.agir[0].nivel==='critico'&&/há 14 min/.test(x.agir[0].fato)&&/passou 5 min do prazo/.test(x.agir[0].fato));
 t('real: ação concreta com as praças do pedido',x.agir[0].acao==='Puxar nas praças: Duplas, Enrolados, Sushi Quentes');
 t('real: motoboys com folga não viram alerta (8 na loja, sem ação)',x.naLoja.length===8&&x.naLoja.filter(y=>y.tipo==='esperando').every(y=>y.acao===''));
 t('real: pronto há 112 e 47 min vão para conferir, não para alerta',x.conferir.map(y=>y.code).sort().join()==='3429,6109'&&x.conferir.every(y=>y.nivel==='info'));
 t('real: prontos aguardando = 8818 e 7082, em atenção',x.prontos.map(y=>y.code).join()==='8818,7082'&&x.prontos.every(y=>y.nivel==='atencao'));
 t('real: 1478 não aparece duas vezes (pronto com entregador na loja)',[...x.agir,...x.naLoja,...x.prontos,...x.conferir].filter(y=>y.code==='1478').length===1);
 t('real: contagens do Gestor',x.resumo&&x.resumo.preparo===42&&x.resumo.prontos===11&&x.resumo.rota===11&&x.resumo.chegada===9);
 t('real: entrega própria em rota',Array.isArray(x.rota.proprias)&&x.rota.proprias.length===1);
 t('real: gargalos respeitam a regra (≥3 pedidos e ≥ metade)',x.gargalos.every(g=>g.pedidos>=REGRAS.GARGALO_PEDIDOS&&g.pedidos/g.total>=REGRAS.GARGALO_PARTE));
 const c=candidatos(v,now);
 t('real: Tatá começa pelo crítico 1149',c[0].key==='esperando:1149'&&c[0].nivel==='critico');
 t('real: críticos antes de atenção antes de informativo',c.every((y,i)=>i===0||({critico:0,atencao:1,info:2})[c[i-1].nivel]<=({critico:0,atencao:1,info:2})[y.nivel]));
 t('real: "conferir saída" é um aviso só, informativo',c.filter(y=>y.kind==='conferir-saida').length===1&&c.find(y=>y.kind==='conferir-saida').nivel==='info');
 t('real: nenhum aviso para motoboy com folga',!c.some(y=>['3351','9929','6292','8025','9940','1089'].some(k=>y.key.endsWith(':'+k))));
 t('real: tela sem dado de cliente além do nome do entregador já exibido',!/Rua|Av\.|telefone|CEP/i.test(expedicaoAgoraView(v,now)));
}else{skip++;console.log('PULADO casos reais: pacote do D1 ausente (passe o caminho como 2º argumento)')}

// Sintéticos de borda.
const C=Date.UTC(2026,11,6,0,0,0),day='2026-12-05';
const moto=(rows,signals,at=C-30000)=>({schema:'deliveryos-motoboys-tv@1',unit:'ITAIM',source:'LOCAL_5397_GESTOR_VM',source_at:at,authority:false,coverage:'PARTIAL',rows,signals});
const prod=(orders,at=C-30000)=>({schema:'deliveryos-production-tv@1',unit:'ITAIM',authority:false,source_at:at,day,status:'OBSERVED_PARTIAL',reason:null,revision:1,slots:[],waiting:orders.length,orders});
const it=(...s)=>s.map(station=>({station,quantity:1,sku:null,note:false}));
const pk=(o={})=>({unit:'ITAIM',observed_at:C,motoboys_tv:moto([{codigo:'1111',entrega_ate:null,etapa:'em preparo',ha_min:6,nome:'Ana'}],[]),production_tv:prod([{key:'a'.repeat(64),code:'1111',courier:true,hour:null,sequence:'101',minutes:20,passed:null,remaining:2,items:it('combinados')}]),...o});
{const x=modeloExpedicao(pk(),C+2000);t('folga de 2 min com motoboy há 6 min: crítico',x.agir[0]?.nivel==='critico'&&x.agir[0].acao==='Puxar nas praças: Combinados');}
{const x=modeloExpedicao(pk({production_tv:prod([{key:'a'.repeat(64),code:'1111',courier:true,hour:null,sequence:'101',minutes:20,passed:null,remaining:4,items:it('combinados')}])}),C+2000);t('folga de 4 min: não é crítico',x.agir.length===0&&x.naLoja.length===1);}
{const x=modeloExpedicao(pk({motoboys_tv:moto([{codigo:'1111',entrega_ate:null,etapa:'em preparo',ha_min:4,nome:'Ana'}],[])}),C+2000);t('motoboy há 4 min: não é crítico',x.agir.length===0);}
{const x=modeloExpedicao(pk({production_tv:prod([],C-100000)}),C+2000);t('produção velha: sem praça inventada, ação de conferir',x.agir[0]?.acao==='Conferir o preparo na comanda'||x.naLoja[0]?.acao==='');}
{const x=modeloExpedicao(pk({motoboys_tv:null}),C+2000);t('sem TV de motoboys: nada para agir e a tela diz',x.agir.length===0&&/sem leitura agora/.test(expedicaoAgoraView(pk({motoboys_tv:null}),C+2000)));}
t('captura com mais de 46 s: sem modelo',modeloExpedicao(pk(),C+47000)===null);
t('captura no futuro: sem modelo',modeloExpedicao(pk(),C-1)===null);
{const x=modeloExpedicao(pk({motoboys_tv:moto([{codigo:'2222',entrega_ate:null,etapa:'pronto · entregador na loja',ha_min:5,nome:'Bia'}],[])}),C+2000);t('pronto com entregador há 5 min: crítico "entregar"',x.agir[0]?.tipo==='entregar'&&x.agir[0].nivel==='critico');}
{const x=modeloExpedicao(pk({motoboys_tv:moto([],[{codigo:'3333',etapa:'pronto',minutos:50,passou_min:null,pronto_ha_min:44}])}),C+2000);t('pronto há 44 min: atenção',x.prontos[0]?.nivel==='atencao'&&x.conferir.length===0);}
{const x=modeloExpedicao(pk({motoboys_tv:moto([],[{codigo:'3333',etapa:'pronto',minutos:50,passou_min:null,pronto_ha_min:45}])}),C+2000);t('pronto há 45 min: conferir no Gestor',x.conferir[0]?.code==='3333'&&x.prontos.length===0);}
{const os=['1','2','3','4'].map(k=>({key:k.repeat(64),code:'000'+k,courier:false,hour:null,sequence:null,minutes:30,passed:k==='4'?null:2,remaining:k==='4'?20:null,items:it('enrolados_quentes',k==='1'?'duplas':'cozinha_quentes')}));
 const x=modeloExpedicao(pk({production_tv:prod(os),motoboys_tv:moto([],[])}),C+2000);
 t('gargalo: Sushi Quentes em 3 de 3 no limite',x.gargalos[0]?.praca==='enrolados_quentes'&&x.gargalos[0].pedidos===3&&x.gargalos[0].total===3);
 t('gargalo: Cozinha Quentes em 2 de 3 não chega a 3 pedidos',!x.gargalos.some(g=>g.praca==='cozinha_quentes'));}
{const os=['1','2','3','4','5','6','7'].map(k=>({key:k.repeat(64),code:'000'+k,courier:false,hour:null,sequence:null,minutes:30,passed:2,remaining:null,items:it(Number(k)<=3?'duplas':'combinados')}));
 const x=modeloExpedicao(pk({production_tv:prod(os),motoboys_tv:moto([],[])}),C+2000);
 t('gargalo: Duplas em 3 de 7 não é concentração; Combinados em 4 de 7 é',!x.gargalos.some(g=>g.praca==='duplas')&&x.gargalos.some(g=>g.praca==='combinados'&&g.pedidos===4));}
{const g={schema:'deliveryos-gestor-status@1',unit:'ITAIM',source:'LOCAL_5397_GESTOR_VM',source_at:C-30000,authority:false,coverage:'ACTIVE_ROWS_RECONCILED',preparo:5,prontos:2,rota:3,aceite:0,chegada:1,ativos:10};
 const h=expedicaoAgoraView(pk({gestor_status:g}),C+2000);
 t('tela: cada contagem no seu lugar',['Em preparo</small><strong>5<','Prontos</small><strong>2<','Em rota</small><strong>3<','Com entregador na loja</small><strong>1<'].every(k=>h.includes(k)));}
{const v=pk({production_tv:prod([]),motoboys_tv:moto([],[{codigo:'5555',etapa:'pronto',minutos:40,passou_min:null,pronto_ha_min:30},{codigo:'6666',etapa:'em preparo',minutos:50,passou_min:null,pronto_ha_min:null}])});
 const c=candidatos(v,C+2000);t('Tatá: dentro do mesmo nível, o que está pior primeiro (preparo 50 min antes de pronto 30 min)',c[0]?.key==='preparo:6666'&&c[1]?.key==='pronto:5555');}
fs.rmSync(tmp,{recursive:true,force:true});
console.log(pass+'/'+(pass+fail)+(skip?' · '+skip+' bloco PULADO':''));process.exitCode=fail?1:0;
