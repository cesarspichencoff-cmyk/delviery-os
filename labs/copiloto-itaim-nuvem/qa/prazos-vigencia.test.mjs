// Prazos com lista carregada (06/12-e): prazo atingido não some porque a evidência envelheceu.
// node qa/prazos-vigencia.test.mjs <assets>
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import os from 'node:os';
const src=path.resolve(process.argv[2]||'assets');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'prazosv-'));fs.cpSync(src,tmp,{recursive:true});fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}');
const {prazosNaVigencia}=await import(pathToFileURL(path.join(tmp,'surfaces/prazos-vigencia.js')).href);
const {consultaPrazos}=await import(pathToFileURL(path.join(tmp,'surfaces/consulta-prazos-v124.js')).href);
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const CAP=Date.UTC(2026,11,6,0,6,0),N=CAP+60000;
const ord=(code,{deadline,latest=CAP-130000,ready=null,claim='PREPARATION_STARTED',praca='duplas'})=>({ref:'r'+code,codigo_curto:code,retido:false,observado_em:CAP-120000,
 itens:[{praca_referencia:praca}],gestor:{estado:'UNKNOWN',evento:null},prazo:{kind:'PROVIDER_RECORDED_TIMING',physical:null,inicio:CAP-40*60000,latest,deadline,ready,claim,cache_preparation:null}});
const orders=[ord('1001',{deadline:CAP-60000}),ord('1002',{deadline:CAP+30000,praca:'combinados'}),ord('1003',{deadline:CAP+4*60000}),ord('1004',{deadline:CAP+20*60000}),
 ord('1005',{deadline:CAP-5*60000,ready:CAP-6*60000}),ord('1006',{deadline:CAP-60000,latest:CAP-400000,claim:'PREPARATION_STARTED'})];
const lista={status:'OBSERVED_PARTIAL',latest_observed_at:CAP+40000,orders};
const carregada={...lista,vigencia:{carregada:true,lista_capturada_em:CAP,mudou_em:CAP-120000,reobservado_em:CAP+40000}};
const ids=rows=>rows.map(r=>r.code).join(',');
{const antes=consultaPrazos(lista,N);t('reproduz: sem a regra, o vencido some (evidência velha) → "Prazo atingido · 0"',antes.groups.VENCIDO.length===0);}
const p=prazosNaVigencia(carregada,N);
t('vencido na leitura continua atingido',p.groups.VENCIDO.some(r=>r.code==='1001'));
t('prazo que venceu depois da leitura entra em atingido',p.groups.VENCIDO.some(r=>r.code==='1002'));
t('atingido = 1001 e 1002, por prazo',ids(p.groups.VENCIDO)==='1001,1002');
t('próximos 5 min recalculado com a hora atual (1003)',ids(p.groups.PROXIMO)==='1003');
t('futuro continua futuro (1004)',ids(p.groups.FUTURO)==='1004');
t('pronto registrado continua pronto (1005)',p.groups.PRONTO_DENTRO.some(r=>r.code==='1005')&&!p.groups.VENCIDO.some(r=>r.code==='1005'));
t('sem evidência já na leitura: segue a conferir, não vira atingido (1006)',p.groups.A_CONFERIR.some(r=>r.code==='1006')&&!p.groups.VENCIDO.some(r=>r.code==='1006'));
t('praças recalculadas sobre os atingidos',JSON.stringify(p.byStation)==='[{"station":"combinados","count":1},{"station":"duplas","count":1}]');
t('a tela sabe de quando é a situação',p.na_leitura_de===CAP);
t('lista própria (não carregada): igual a consultaPrazos',JSON.stringify(prazosNaVigencia(lista,N))===JSON.stringify(consultaPrazos(lista,N)));
t('lista própria não ganha marca de leitura antiga',prazosNaVigencia(lista,N).na_leitura_de===undefined);
t('sem lista: null',prazosNaVigencia({status:'UNKNOWN',orders:null},N)===null);
t('carregada com captura no futuro da tela: avaliada no agora, nunca depois',(()=>{const x=prazosNaVigencia({...carregada,vigencia:{...carregada.vigencia,lista_capturada_em:N+60000}},N);return x===null||x.groups.VENCIDO.every(r=>r.deadline<=N)})());
fs.rmSync(tmp,{recursive:true,force:true});
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
