// Varredura TCP minima, so leitura, apenas nos DVRs da LAN. Uso: node portscan.js 192.168.0.52 192.168.0.60
const net=require('net');
const hosts=process.argv.slice(2);
const ports=[21,22,23,80,443,554,1935,2000,3800,5000,8000,8080,8081,8443,8554,9000,34567,37777,37778,37810,49152];
function probe(h,p){return new Promise(r=>{const s=net.connect({host:h,port:p});let done=false;const fin=v=>{if(!done){done=true;s.destroy();r(v)}};s.setTimeout(1500,()=>fin(false));s.on('connect',()=>fin(true));s.on('error',()=>fin(false));});}
(async()=>{for(const h of hosts){const open=[];await Promise.all(ports.map(async p=>{if(await probe(h,p))open.push(p)}));console.log(h,'abertas:',open.sort((a,b)=>a-b).join(','));}})();
