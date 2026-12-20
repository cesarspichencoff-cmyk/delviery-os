// Leitura SEM credencial dos DVRs (nenhum login tentado, nenhum dado enviado alem de pedidos anonimos):
//  - ONVIF GetSystemDateAndTime (pela norma ONVIF nao exige autenticacao) -> relogio do DVR vs relogio do PC
//  - ONVIF GetDeviceInformation sem credencial (responde 401; anotado)
//  - RTSP OPTIONS (sem DESCRIBE, sem credencial) -> cabecalho Server e metodos
//  - HTTP GET / -> cabecalhos
// Uso: node probe_sem_login.js 192.168.0.52 192.168.0.60   (o relogio do PC precisa estar em NTP para o desvio ser absoluto)
const http=require('http'),net=require('net');
const soap=b=>`<?xml version="1.0" encoding="UTF-8"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Body xmlns:tds="http://www.onvif.org/ver10/device/wsdl">${b}</s:Body></s:Envelope>`;
function post(host,path,body){return new Promise(r=>{const t0=Date.now();const q=http.request({host,port:80,path,method:'POST',timeout:4000,headers:{'Content-Type':'application/soap+xml; charset=utf-8','Content-Length':Buffer.byteLength(body)}},res=>{let d='';res.on('data',c=>d+=c);res.on('end',()=>r({st:res.statusCode,h:res.headers,d,t0,t1:Date.now()}))});q.on('error',e=>r({err:e.message}));q.on('timeout',()=>{q.destroy();r({err:'timeout'})});q.end(body)})}
function get(host,path){return new Promise(r=>{const q=http.get({host,port:80,path,timeout:4000},res=>{let d='';res.on('data',c=>d+=c);res.on('end',()=>r({st:res.statusCode,h:res.headers,len:d.length,d:d.slice(0,400)}))});q.on('error',e=>r({err:e.message}));q.on('timeout',()=>{q.destroy();r({err:'timeout'})})})}
function rtspOptions(host){return new Promise(r=>{const s=net.connect(554,host);let d='';s.setTimeout(4000,()=>{s.destroy();r(d||'timeout')});s.on('connect',()=>s.write(`OPTIONS rtsp://${host}:554/ RTSP/1.0\r\nCSeq: 1\r\nUser-Agent: probe\r\n\r\n`));s.on('data',c=>{d+=c;if(d.includes('\r\n\r\n')){s.destroy();r(d)}});s.on('error',e=>r('erro '+e.message))})}
const tag=(x,t)=>{const m=x.match(new RegExp('<[^>]*:?'+t+'>([^<]*)<'));return m?m[1]:'?'};
(async()=>{for(const h of process.argv.slice(2)){
 console.log('==== '+h);
 const a=await post(h,'/onvif/device_service',soap('<tds:GetSystemDateAndTime/>'));
 if(a.err)console.log('ONVIF data/hora: erro',a.err);else{
  const u=a.d.match(/UTCDateTime>([\s\S]*?)<\/[^>]*UTCDateTime/);const l=a.d.match(/LocalDateTime>([\s\S]*?)<\/[^>]*LocalDateTime/);
  const p=x=>x?`${tag(x[1],'Year')}-${tag(x[1],'Month')}-${tag(x[1],'Day')} ${tag(x[1],'Hour')}:${tag(x[1],'Minute')}:${tag(x[1],'Second')}`:'?';
  console.log('ONVIF GetSystemDateAndTime HTTP',a.st,'| tipo',tag(a.d,'DateTimeType'),'| DST',tag(a.d,'DaylightSavings'),'| TZ',tag(a.d,'TZ'));
  console.log('  DVR UTC  :',p(u),' | DVR local:',p(l));
  console.log('  PC  UTC  :',new Date((a.t0+a.t1)/2).toISOString(),' (meio da requisicao)');
  if(u){const x=u[1];const dv=Date.UTC(+tag(x,'Year'),+tag(x,'Month')-1,+tag(x,'Day'),+tag(x,'Hour'),+tag(x,'Minute'),+tag(x,'Second'));console.log('  DESVIO DVR - PC (s):',((dv-(a.t0+a.t1)/2)/1000).toFixed(1))}}
 const c=await post(h,'/onvif/device_service',soap('<tds:GetDeviceInformation/>'));
 console.log('ONVIF GetDeviceInformation sem credencial: HTTP',c.st||c.err, c.st===200?('fab='+tag(c.d,'Manufacturer')+' modelo='+tag(c.d,'Model')+' fw='+tag(c.d,'FirmwareVersion')):'(exige autenticacao - esperado)');
 const g=await get(h,'/');console.log('HTTP / :',g.st||g.err,'server=',g.h&&g.h.server,'len=',g.len);
 const o=await rtspOptions(h);console.log('RTSP OPTIONS:',String(o).split('\r\n').filter(x=>/RTSP\/|Server|Public/i.test(x)).join(' | '));
}})();
