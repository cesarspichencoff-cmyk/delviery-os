// Linhas do errorLog (copia) numa janela de tempo, sem stack trace. Uso: node janela_log.js 2026-12-20T12:56 2026-12-20T13:04
const fs=require('fs');const [,,a,b]=process.argv;const A=a.replace('T',' '),B=b.replace('T',' ');
const L=fs.readFileSync('C:\\TATA_Visual\\evidencias\\errorLog_copia.txt','utf8').split(/\r?\n/);
console.log('linhas no arquivo',L.length,'| primeira',L[0].slice(0,23),'| ultima com data',(L.filter(l=>/^\d{4}-/.test(l)).at(-1)||'').slice(0,23));
let n=0;for(const l of L){const ts=l.slice(0,19);if(!/^\d{4}-/.test(ts)||ts<A||ts>B)continue;n++;const p=l.split('|');console.log(ts.slice(11),p[2],p[4],'::',p.slice(5).join('|').replace(/Full stack:.*/,'').slice(0,170))}
console.log('total na janela',n);
