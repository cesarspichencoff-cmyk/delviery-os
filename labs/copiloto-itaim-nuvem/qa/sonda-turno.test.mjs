// Classificação da sonda passiva do turno (06/12). SINTÉTICO. node qa/sonda-turno.test.mjs <monitor>
import {pathToFileURL} from 'node:url';import path from 'node:path';
const {classificar}=await import(pathToFileURL(path.join(path.resolve(process.argv[2]||'monitor'),'sonda-turno.mjs')).href);
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const SP=(h,m,d=6)=>Date.UTC(2026,11,d,h+3,m,0);// horário de São Paulo (UTC−3)
const N=SP(20,0),cap=N-20_000;
t('lista na leitura atual = direta',classificar({ds:'OBSERVED_PARTIAL',cap,np:12},N).fonte==='direta');
t('cadeia íntegra na leitura atual = cadeia',classificar({ds:'UNKNOWN',cap,ck:1,cu:cap,cl:N-600_000},N).fonte==='cadeia');
t('cadeia de pacote anterior não vale',classificar({ds:'UNKNOWN',cap,ck:1,cu:cap-25_000,cl:N-600_000},N).fonte==='ausente');
t('cadeia quebrada com lista de 10 min = contingência',classificar({ds:'UNKNOWN',cap,ck:0,cu:cap,cl:N-600_000,vc:N-600_000},N).fonte==='contingencia');
t('lista de 16 min sem cadeia, no horário = ausente',classificar({ds:'UNKNOWN',cap,ck:0,vc:N-16*60_000},N).fonte==='ausente');
t('fora do horário (23h30) = fechamento programado, não indisponibilidade',classificar({ds:'UNKNOWN',cap:SP(23,29)},SP(23,30)).fonte==='fechamento');
t('antes das 10h30 = fechamento',classificar({ds:'UNKNOWN',cap:SP(10,29)},SP(10,29)).fonte==='fechamento');
t('10h30 já é horário',classificar({ds:'UNKNOWN',cap:SP(10,30)},SP(10,30)).noHorario===true);
t('contingência não atravessa o dia',classificar({ds:'UNKNOWN',cap:SP(0,5,7),vc:SP(23,58)},SP(0,5,7)).fonte!=='contingencia');
t('cadeia não atravessa o dia',classificar({ds:'UNKNOWN',cap:SP(0,1,7),ck:1,cu:SP(0,1,7),cl:SP(23,59)},SP(0,1,7)).fonte!=='cadeia');
const c=classificar({ds:'OBSERVED_PARTIAL',cap,np:3,so:N-90_000,bo:N-5000,hb:N-3600_000,sn:7,cab:'x'},N);
t('idades em segundos e sem dado de cliente',c.idade_leitura_s===20&&c.idade_salao_s===90&&c.idade_r84_s===3600&&!Object.keys(c).some(k=>/email|nome|telefone|endereco/i.test(k)));
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
