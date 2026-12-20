// Para cada derrubada de sessao ("disconnect by realPlayHandler invalid"), qual canal disparou (erro 85 imediatamente antes).
// Separa quedas "frias" (sessao estava estavel; primeira falha em >=5 min) de falhas em cascata durante reconexao.
const fs=require('fs');
const L=fs.readFileSync('C:\\TATA_Visual\\evidencias\\errorLog_copia.txt','utf8').split(/\r?\n/).filter(l=>/^\d{4}-/.test(l));
const t=l=>Date.parse(l.slice(0,19).replace(' ','T'));
const ev=[];let lastCh=null;
for(const l of L){
 const m=l.match(/RealPlayHandle not accquired.*device id (\d) name ([\d.]+)(?: channel id (\d+) channel name ([^.]+))?/);
 if(m){lastCh={ts:l.slice(0,19),dev:m[2],chid:m[3]||'?',nome:(m[4]||'?').trim()};continue}
 if(/disconnect by realPlayHandler invalid/.test(l)&&lastCh){ev.push({...lastCh,t:t(l)});lastCh=null}
}
for(let i=0;i<ev.length;i++){const e=ev[i];const prev=ev.slice(0,i).reverse().find(x=>x.dev===e.dev);e.fria=!prev||(e.t-prev.t)>5*60e3;}
const grp=(arr,f)=>{const o={};for(const r of arr){const k=f(r);o[k]=(o[k]||0)+1}return Object.entries(o).sort((a,b)=>b[1]-a[1])};
console.log('derrubadas totais',ev.length,'| frias',ev.filter(e=>e.fria).length);
for(const dev of ['192.168.0.60','192.168.0.52']){
 const f=ev.filter(e=>e.dev===dev&&e.fria);console.log('\n== '+dev+' quedas frias:',f.length);
 console.log('canal gatilho:',grp(f,e=>e.nome+'(id'+e.chid+')').map(([k,v])=>k+'='+v).join('  '));
 console.log('hora do dia:',grp(f,e=>e.ts.slice(11,13)+'h').sort().map(([k,v])=>k+'='+v).join(' '));
 console.log('ultimas 15:',f.slice(-15).map(e=>e.ts.slice(5,16)+' '+e.nome).join(' | '));
}
