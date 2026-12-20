// Resumo do monitor_saude.csv: ultimas linhas, quedas do DVR-B, media de CPU. Somente leitura.
// Uso: node status_monitor.js [desde ISO]
const fs=require('fs');
const desde=process.argv[2]||'2026-12-20T12:47';
const L=fs.readFileSync('C:\\TATA_Visual\\evidencias\\monitor_saude.csv','utf8').trim().split(/\r?\n/);
const h=L[0].split(',');const rows=L.slice(1).map(l=>{const v=l.split(',');const o={};h.forEach((k,i)=>o[k]=v[i]);return o}).filter(r=>r.ts>=desde&&r.simnext_pid!=='erro');
console.log('agora',new Date().toString(),'| amostras desde',desde,':',rows.length);
const n=x=>parseFloat(x);const cpu=rows.map(r=>n(r.simnext_cpu_pct)).filter(x=>!isNaN(x));
console.log('cpu simnext media',(cpu.reduce((a,b)=>a+b,0)/cpu.length).toFixed(1),'min',Math.min(...cpu),'max',Math.max(...cpu));
const ram=rows.map(r=>n(r.ram_livre_mb));console.log('ram livre media',(ram.reduce((a,b)=>a+b,0)/ram.length).toFixed(0),'min',Math.min(...ram));
const pids=[...new Set(rows.map(r=>r.simnext_pid))];console.log('pids simnext',pids.join(' '));
let ev=[],prev=null;for(const r of rows){const k=r.tiles_52+'/'+r.tiles_60;if(k!==prev){ev.push(r.ts+' tiles52/60='+k);prev=k}}
console.log('mudancas de estado ('+ev.length+'):');console.log(ev.slice(-40).join('\n'));
console.log('ultimas:');rows.slice(-5).forEach(r=>console.log(Object.values(r).join(',')));
