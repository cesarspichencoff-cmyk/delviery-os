// Casa Tatá (R7, Q-034): só passagem para as funcionalidades existentes. node qa/casa-tata.test.mjs [assets]
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
const src=path.resolve(process.argv[2]??path.join(path.dirname(fileURLToPath(import.meta.url)),'..','assets')),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'casa-'));
fs.cpSync(path.join(src,'surfaces'),path.join(tmp,'surfaces'),{recursive:true});fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}');process.on('exit',()=>fs.rmSync(tmp,{recursive:true,force:true}));
const {managementHub,CASA_TATA}=await import(pathToFileURL(path.join(tmp,'surfaces','management-hub-r19.js')).href);
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const PERMITIDOS=['https://tata-academia-jogo.vercel.app/','https://lideres.tatasushi.tech/compliance/kpis/rh/escalas.html','https://lideres.tatasushi.tech/compliance/kpis/rh/comunicacao.html','https://lideres.tatasushi.tech/compliance/kpis/tatahouse/cardapio.html'];
const ext=h=>[...h.matchAll(/href="(https:[^"]+)"/g)].map(m=>m[1]);
// 08/12-v: a Casa Tatá saiu da Operação do Delivery OS (a entrada principal é a TATÁ Central, provada em central-v.test.mjs);
// a Gestão (menu=gestao, aberta pela Central) continua com ela, e a Operação não tem nenhum link externo.
{const h=managementHub(null,'operacao');t('operacao: sem Casa Tatá e sem link externo (foi para a TATÁ Central)',ext(h).length===0&&!['Academia','Escalas','Comunicados','Refeitório'].some(k=>h.includes(k))&&h.includes('href="/central"'))}
for(const area of ['gestao']){const h=managementHub(null,area);
 t(area+': as quatro funcionalidades aparecem (Academia, Escalas, Comunicados, Refeitório)',['Academia','Escalas','Comunicados','Refeitório'].every(k=>h.includes(k)));
 t(area+': só os quatro endereços permitidos, nenhum outro externo',JSON.stringify(ext(h).sort())===JSON.stringify([...PERMITIDOS].sort()));
 t(area+': toda passagem externa abre em aba nova sem referrer nem opener',(h.match(/href="https:[^"]+"/g)||[]).length===(h.match(/target="_blank" rel="noopener noreferrer"/g)||[]).length);
 t(area+': nenhum parâmetro vai junto (nem sessão, nem pedido, nem loja)',ext(h).every(u=>!u.includes('?')&&!u.includes('#')));}
t('TVs não recebem a Casa Tatá',!managementHub(null,'tvs').includes('data-casa-tata'));
t('lista congelada',Object.isFrozen(CASA_TATA)&&CASA_TATA.length===4);
t('navegação interna intacta (Prazos, Expedição)',['menu=atrasos','menu=rua'].every(k=>managementHub(null,'operacao').includes(k)));
// 08/12 (homologação, item 3 do César): o Salão é módulo próprio, entra pela TATÁ Central; o Delivery OS não leva ao Salão.
t('Delivery OS não mistura o Salão na navegação (o endereço antigo segue em JS)',!managementHub(null,'operacao').includes('menu=salao')&&/menu==='salao'/.test(fs.readFileSync(path.join(src,'operacao-real.js'),'utf8')));
// 08/12 (homologação, item 6): Montagem leva à tela que a montagem usa (sacolas, aviso, Pronto); a bancada bloqueada e a
// cópia (volumes) saem da navegação, sem perder o endereço; cada destino aparece uma vez só.
{const h=managementHub(null,'operacao'),alvos=[...h.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);t('Operação: Montagem aponta para sacolas; sem bancada bloqueada, sem volumes, sem destino repetido',/Montagem · sacolas e avisos/.test(h)&&!/menu=boqueta|menu=volumes/.test(h)&&new Set(alvos).size===alvos.length&&/menu==='boqueta'/.test(fs.readFileSync(path.join(src,'operacao-real.js'),'utf8')))}
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
