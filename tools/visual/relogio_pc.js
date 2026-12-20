// Desvio do relogio do Lucas-PC contra o cabecalho Date de servidores HTTPS publicos (precisao ~1 s). Somente leitura.
// Preferir: w32tm /stripchart /computer:a.ntp.br /samples:3 /dataonly  (precisao de ms)
const https=require('https');
const hosts=['www.google.com','www.microsoft.com','www.cloudflare.com'];
(async()=>{for(const h of hosts){await new Promise(r=>{const t0=Date.now();const q=https.request({host:h,method:'HEAD',path:'/',timeout:5000},res=>{const t1=Date.now();const d=Date.parse(res.headers.date);console.log(h,'Date=',res.headers.date,'| desvio PC-servidor (s):',(((t0+t1)/2-d)/1000).toFixed(1),'(+-0.5 resolucao)');r()});q.on('error',e=>{console.log(h,'erro',e.message);r()});q.on('timeout',()=>{q.destroy();console.log(h,'timeout');r()});q.end()})}})();
