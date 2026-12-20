// Por dia e dispositivo: tentativas de StartChannel, falhas RealPlay, conexoes completas, erros de verificacao/SDK
// Uso: node daily60.js <copia do errorLog>
const fs=require('fs');const d={};
for(const l of fs.readFileSync(process.argv[2],'utf8').split(/\r?\n/)){
 const m=l.match(/^(\d{4}-\d{2}-\d{2})/);if(!m)continue;const dev=(l.match(/192\.168\.0\.(52|60)/)||[])[0]||(l.match(/device id (\d)|Device ID: (\d)/)||[]).slice(1).filter(Boolean).map(x=>x==='1'?'192.168.0.52':'192.168.0.60')[0];if(!dev)continue;
 const k=m[1]+' '+dev;d[k]=d[k]||{start:0,rpfail:0,conn:0,verify:0,nosup:0,illegal:0,offline:0};const o=d[k];
 if(/StartChannel for device/.test(l))o.start++; if(/RealPlayHandle not/.test(l))o.rpfail++; if(/Connection completed/.test(l))o.conn++;
 if(/verify returned data/.test(l))o.verify++; if(/does not support this/.test(l))o.nosup++; if(/User parameter is illegal/.test(l))o.illegal++; if(/not online/.test(l))o.offline++;}
console.log('dia        dispositivo   start rpfail conn verify nosup illegal offline');
for(const k of Object.keys(d).sort()){const o=d[k];console.log(k.padEnd(25),...Object.values(o).map(v=>String(v).padStart(6)))}
