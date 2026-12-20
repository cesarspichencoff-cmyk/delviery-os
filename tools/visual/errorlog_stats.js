// Estatistica do errorLog (copia) do SIM Next. Uso: node errorlog_stats.js <arquivo>
const fs=require('fs');
const lines=fs.readFileSync(process.argv[2],'utf8').split(/\r?\n/);
const rx=/^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}):\d{2}\.\d+\|([\d.]+)\|(\w+)\|([^|]+)\|([^|]+)\|(.*)$/;
const rows=[];
for(const l of lines){const m=l.match(rx);if(!m)continue;const msg=m[8];
 const dev=(msg.match(/192\.168\.\d+\.\d+/)||['-'])[0];const ch=(msg.match(/(ch \d+|Canal\d+|CAM \d+)/)||['-'])[0];
 const kind=msg.replace(/192\.168\.\d+\.\d+/g,'IP').replace(/(ch \d+|Canal\d+|CAM \d+)/g,'CH').replace(/Full stack:.*/,'').slice(0,100);
 rows.push({d:m[1],h:+m[2],ver:m[4],lvl:m[5],src:m[6].split('.').pop(),fn:m[7],dev,ch,kind});}
const grp=(arr,f)=>{const o={};for(const r of arr){const k=f(r);o[k]=(o[k]||0)+1}return Object.entries(o).sort((a,b)=>b[1]-a[1])};
const pr=(t,e,n=30)=>{console.log('--- '+t);for(const [k,v] of e.slice(0,n))console.log(String(v).padStart(6),k)};
console.log('entradas',rows.length,'periodo',rows[0]&&rows[0].d,'->',rows.at(-1)&&rows.at(-1).d,'versoes',[...new Set(rows.map(r=>r.ver))].join(','));
pr('por dia',grp(rows,r=>r.d).sort((a,b)=>a[0]<b[0]?-1:1),40);
pr('por funcao+tipo',grp(rows,r=>r.fn+' :: '+r.kind),25);
const lim=new Date(Date.now()-7*864e5).toISOString().slice(0,10);const w=rows.filter(r=>r.d>=lim);
pr('por dispositivo 7d',grp(w,r=>r.dev));
pr('por dispositivo+funcao 7d',grp(w,r=>r.dev+' '+r.fn),20);
pr('canal .60 7d',grp(w.filter(r=>r.dev==='192.168.0.60'),r=>r.ch),20);
pr('canal .52 7d',grp(w.filter(r=>r.dev==='192.168.0.52'),r=>r.ch),20);
const hoje=new Date().toISOString().slice(0,10);
pr('hoje por hora/dispositivo',grp(rows.filter(r=>r.d===hoje),r=>String(r.h).padStart(2,'0')+'h '+r.dev).sort((a,b)=>a[0]<b[0]?-1:1),50);
