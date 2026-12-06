// Revisão dos avisos da Tatá (06/12): contadores do aparelho, silêncio e espera visíveis, Reativar desfaz só isso.
// node qa/tata-revisao.test.mjs <assets>   (SINTÉTICO: estado montado à mão no localStorage simulado)
import {pathToFileURL} from 'node:url';import path from 'node:path';import fs from 'node:fs';import os from 'node:os';
const src=path.resolve(process.argv[2]||'assets');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tata-rev-'));fs.cpSync(src,tmp,{recursive:true});fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}');
const mem=new Map();globalThis.localStorage={getItem:k=>mem.has(k)?mem.get(k):null,setItem:(k,v)=>mem.set(k,String(v))};
const {revisaoAvisosView,reativarTipo}=await import(pathToFileURL(path.join(tmp,'surfaces/assistente-turno.js')).href);
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const KEY='tata-assistente-turno-v2',N=Date.UTC(2026,11,6,23,0,0);// 20h00 em São Paulo
const put=s=>mem.set(KEY,JSON.stringify(s)),get=()=>JSON.parse(mem.get(KEY));
t('sem uso: diz que não há nada hoje',/Nenhum aviso aberto ou dispensado hoje/.test(revisaoAvisosView(N)));
put({day:'2026-12-06',seen:{'pronto-parado:r1':2},seguidas:{'pronto-parado':3,'praca-limite':0},mudo:{'so-quentes':1},segura:{'pronto-parado':N+20*60_000},uso:{'pronto-parado':{abertos:1,dispensados:3},'so-quentes':{abertos:0,dispensados:3},'motoboy-esperando':{abertos:4,dispensados:0}}});
let h=revisaoAvisosView(N);
t('mostra aberto e dispensado por tipo',/pronto parado<\/strong>: aberto 1 · dispensado 3/.test(h)&&/motoboy esperando<\/strong>: aberto 4 · dispensado 0/.test(h));
t('informativo silenciado aparece como tal',/so quentes<\/strong>: aberto 0 · dispensado 3 · <em>silenciado até o fim do dia/.test(h));
t('atenção segurada mostra até que horas (horário de São Paulo)',/seguro até 20:20/.test(h));
t('Reativar só onde há silêncio ou espera',(h.match(/data-tata-reativar=/g)||[]).length===2&&!/data-tata-reativar="motoboy-esperando"/.test(h));
t('espera vencida não aparece como segurada',!/seguro até/.test(revisaoAvisosView(N+21*60_000)));
t('reativar tipo sem silêncio nem espera não muda nada',reativarTipo('motoboy-esperando',N)===false);
t('reativar desfaz o silêncio',reativarTipo('so-quentes',N)===true&&!('so-quentes' in get().mudo));
t('reativar desfaz a espera e zera as seguidas',reativarTipo('pronto-parado',N)===true&&!('pronto-parado' in get().segura)&&get().seguidas['pronto-parado']===0);
t('aviso já dispensado continua dispensado (seen intacto) e os contadores ficam',get().seen['pronto-parado:r1']===2&&get().uso['pronto-parado'].dispensados===3);
t('depois de reativar, não sobra botão',!/data-tata-reativar=/.test(revisaoAvisosView(N)));
t('virada do dia: estado de ontem não aparece',/Nenhum aviso aberto ou dispensado hoje/.test(revisaoAvisosView(Date.UTC(2026,11,7,3,1,0))));
put({day:'2026-12-06',seen:{},seguidas:{},mudo:{'<img src=x onerror=alert(1)>':1},segura:{},uso:{}});
h=revisaoAvisosView(N);t('nome de tipo hostil sai escapado',!/<img/.test(h)&&/&lt;img/.test(h));
fs.rmSync(tmp,{recursive:true,force:true});console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
