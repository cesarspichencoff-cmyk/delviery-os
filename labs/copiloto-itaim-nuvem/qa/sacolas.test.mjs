// Testes do resumo de Sacolas (revisão 05/12-d): previsão nunca vira confirmado.
// node qa/sacolas.test.mjs <assets> <api-body-real.json>   (pacote real fora do Git; sem ele, PULADO em voz alta)
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import os from 'node:os';
const src=path.resolve(process.argv[2]||'assets'),realFile=process.argv[3];
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sacolas-'));fs.cpSync(src,tmp,{recursive:true});fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}');
globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
const {resumoSacolas,sacolasResumoView}=await import(pathToFileURL(path.join(tmp,'surfaces/sacolas-resumo.js')).href);
let pass=0,fail=0,skip=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const semNumeroConfirmado=h=>!/confirmad[oa]s?\W{0,20}\d/i.test(h.replace(/confirmada pelo César/g,''));

if(realFile&&fs.existsSync(realFile)){
 const v=JSON.parse(fs.readFileSync(realFile,'utf8')),now=v.observed_at+3000,x=resumoSacolas(v,now),h=sacolasResumoView(v,now);
 t('real: 82 pedidos ativos',x.ativos===82);
 t('real: regra 34 uma · 28 separação · 20 sem regra · 0 latas/garrafas',x.regra.uma===34&&x.regra.separacao===28&&x.regra.sem_regra===20&&x.regra.duas_ou_mais===0);
 t('real: encaixe 45 consistente · 5 referência · 18 conferir · 2 incompleto · 12 sem simulação',x.encaixe.consistente===45&&x.encaixe.referencia===5&&x.encaixe.conferir===18&&x.encaixe.incompleto===2&&x.encaixe.sem_simulacao===12);
 t('real: cada pedido conta uma vez em cada previsão',Object.values(x.regra).reduce((a,b)=>a+b)===x.ativos&&Object.values(x.encaixe).reduce((a,b)=>a+b)===x.ativos);
 t('real: 12 pedidos de separação têm 2+ sacolas no encaixe e ficam fora da lista de 2+',x.separacao_simula_2_ou_mais===12&&/encaixe simula 2 ou mais sacolas em 12/.test(h));
 t('real: as duas previsões concordam nos 23 comparáveis',x.comparaveis===23&&x.divergem===0);
 t('real: confirmado é "sem registro", nunca um número',x.confirmados===null&&/Confirmado na montagem: sem registro/.test(h)&&semNumeroConfirmado(h));
 t('real: tela sem dado de cliente',!/Rua|Av\.|telefone|CEP|@/i.test(h));
}else{skip++;console.log('PULADO casos reais: pacote do D1 ausente')}

const C=Date.UTC(2026,11,6,0,0,0);
const emb=review=>({action_authorized:false,basis:'EXACT_REVISION_DOCUMENT_RULE',internal_separation:review==='MEASURE_EXTERNAL_BAGS',physical_count:null,review,rule_count:null,size:null});
const ord=(code,review,extra={})=>({ref:'r'+code,revisao:1,codigo_curto:code,retido:false,embalagem:emb(review),academia:null,...extra});
const pk=orders=>({unit:'ITAIM',observed_at:C,delivery:{status:'OBSERVED_PARTIAL',orders},packaging_advice:[]});
{const x=resumoSacolas(pk([ord('101','ONE_BAG_RULE'),ord('102','MEASURE_EXTERNAL_BAGS'),ord('103','ONE_BAG_RULE',{gestor:{estado:'TERMINAL_RECORDED'}})]),C);
 t('sintético: encerrado no Gestor fica fora',x.ativos===2&&x.regra.uma===1&&x.regra.separacao===1);
 t('sintético: sem simulação conta como tal, não como consistente',x.encaixe.sem_simulacao===2&&x.encaixe.consistente===0);}
{const x=resumoSacolas(pk([ord('201','ONE_BAG_RULE',{retido:true})]),C);t('sintético: pedido retido não ganha regra',x.regra.sem_regra===1&&x.regra.uma===0);}
t('sem lista do delivery: sem resumo',resumoSacolas({unit:'ITAIM',delivery:{status:'UNKNOWN',orders:null}},C)===null);
t('delivery UNKNOWN com lista velha anexada: sem resumo',resumoSacolas({unit:'ITAIM',delivery:{status:'UNKNOWN',orders:[ord('301','ONE_BAG_RULE')]}},C)===null);
t('sem lista do delivery: a tela diz que não há o que mostrar',/Nenhuma previsão nem confirmação/.test(sacolasResumoView({unit:'ITAIM',delivery:{status:'UNKNOWN',orders:null}},C)));
{const h=sacolasResumoView(pk([]),C);t('lista vazia: confirmado continua "sem registro"',/sem registro/.test(h)&&semNumeroConfirmado(h));}
// 06/12: a explicação antiga dizia que quente e frio iam em sacolas separadas; a regra do César de 05/10/2026,
// gravada no motor da Academia (commit 248923d4), é separação DENTRO da sacola. A frase 'latas e garrafas' saiu com ela.
t('a explicação nomeia as causas conhecidas',['medidas de catálogo','1500','450 + 750','05/10/2026','6 ou mais latas','Q-031'].every(k=>sacolasResumoView(pk([]),C).includes(k)))
// 06/12 (Q-031): a 1500 (SE23 quentes, CB13 sushi) e os pares 450+750, 240+450 e 450+650 foram CONFIRMADOS pelo César em
// 26/11 (CHECKPOINT_EMBALAGENS_MODELOS_CONFIRMADOS e _PARES_CONFIRMADOS no laboratório do caixa). A tela dizia "ainda não
// confirmado": era falso. A asserção antiga só exigia as palavras; esta exige que a tela não negue o que foi decidido.
{const h=sacolasResumoView(pk([]),C);t('1500 e pares aparecem como confirmados, nunca como pendentes',/SE23 para os quentes e quadrada CB13 para o sushi/.test(h)&&/450 \+ 750 frios = 1 M/.test(h)&&!/ainda não foi confirmado|Ainda não há regra confirmada/.test(h))}
{const h=sacolasResumoView(pk([ord('401','MEASURE_EXTERNAL_BAGS')]),C);t('quente/frio é separação dentro da sacola, nunca sacolas separadas',/separados dentro da sacola/.test(h)&&!/em sacolas separadas/.test(h))};
fs.rmSync(tmp,{recursive:true,force:true});
console.log(pass+'/'+(pass+fail)+(skip?' · '+skip+' bloco PULADO':''));process.exitCode=fail?1:0;
