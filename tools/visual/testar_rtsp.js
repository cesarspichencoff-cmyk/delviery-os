// Testa UM endereco RTSP, so leitura: DESCRIBE, SETUP, PLAY por 5 s, TEARDOWN. Conta bytes e quadros; nao guarda imagem.
// O endereco com usuario e senha vem SO da variavel RTSP_URL e nunca e impresso. Uma unica tentativa de login.
const net=require('net'),crypto=require('crypto');
const u=new URL(process.env.RTSP_URL.replace(/^rtsp:/,'http:')),user=decodeURIComponent(u.username),pw=decodeURIComponent(u.password);
const base=`rtsp://${u.hostname}:${u.port||554}${u.pathname}${u.search}`,md5=s=>crypto.createHash('md5').update(s).digest('hex');
let auth=null,seq=0,buf=Buffer.alloc(0),wait=null,bytes=0,quadros=0,sess='',t0=Date.now();
const s=net.connect(+(u.port||554),u.hostname);s.setTimeout(8000,()=>{console.log('sem resposta');process.exit(1)});s.on('error',e=>{console.log('erro',e.code);process.exit(1)});
const cab=(m,uri)=>{if(!auth)return'';if(auth.basic)return`Authorization: Basic ${Buffer.from(user+':'+pw).toString('base64')}\r\n`;
  const r=md5(md5(`${user}:${auth.realm}:${pw}`)+':'+auth.nonce+':'+md5(`${m}:${uri}`));return`Authorization: Digest username="${user}", realm="${auth.realm}", nonce="${auth.nonce}", uri="${uri}", response="${r}"\r\n`};
const req=(m,uri,h='')=>new Promise(ok=>{wait=ok;s.write(`${m} ${uri} RTSP/1.0\r\nCSeq: ${++seq}\r\n${cab(m,uri)}${sess?`Session: ${sess}\r\n`:''}${h}\r\n`)});
s.on('data',d=>{buf=Buffer.concat([buf,d]);for(;;){if(!buf.length)return;
  if(buf[0]===0x24){if(buf.length<4)return;const n=buf.readUInt16BE(2);if(buf.length<4+n)return;if(buf[1]===0){bytes+=n;if(buf[5]&0x80)quadros++}buf=buf.subarray(4+n);continue}
  const i=buf.indexOf('\r\n\r\n');if(i<0)return;const h=buf.subarray(0,i).toString(),L=+((h.match(/Content-Length:\s*(\d+)/i)||[])[1]||0);if(buf.length<i+4+L)return;
  const b=buf.subarray(i+4,i+4+L).toString();buf=buf.subarray(i+4+L);if(wait){const w=wait;wait=null;w({c:+h.slice(9,12),h,b})}}});
s.on('connect',async()=>{let r=await req('DESCRIBE',base,'Accept: application/sdp\r\n');
  if(r.c===401){const g=k=>(r.h.match(new RegExp(k+'="([^"]*)"'))||[])[1];auth=/Digest/i.test(r.h)?{realm:g('realm'),nonce:g('nonce')}:{basic:1};r=await req('DESCRIBE',base,'Accept: application/sdp\r\n')}
  console.log(`login/descricao: ${r.c} em ${Date.now()-t0} ms`);if(r.c!==200)process.exit(1);
  const v=r.b.slice(r.b.indexOf('m=video')),ctl=(v.match(/a=control:(\S+)/)||[])[1]||'trackID=0';console.log('video:',(v.match(/a=rtpmap:\S+ (\S+)/)||[])[1],(v.match(/a=framerate:(\S+)/)||[])[1]||'?','qps | audio:',/m=audio/.test(r.b)?'sim':'nao');
  const cb=((r.h.match(/Content-Base:\s*(\S+)/i)||[])[1]||base).replace(/\/$/,'');
  r=await req('SETUP',/^rtsp:/.test(ctl)?ctl:cb+'/'+ctl,'Transport: RTP/AVP/TCP;unicast;interleaved=0-1\r\n');sess=((r.h.match(/Session:\s*([^;\r\n]+)/i)||[])[1]||'');
  r=await req('PLAY',cb+'/','Range: npt=0.000-\r\n');console.log('play:',r.c);const a=Date.now();
  setTimeout(()=>{const k=(Date.now()-a)/1000;console.log(`${quadros} quadros em ${k.toFixed(1)} s (${(quadros/k).toFixed(1)}/s), ${Math.round(bytes*8/k/1000)} kbps`);s.write(`TEARDOWN ${cb}/ RTSP/1.0\r\nCSeq: ${++seq}\r\n${cab('TEARDOWN',cb+'/')}Session: ${sess}\r\n\r\n`);setTimeout(()=>process.exit(0),300)},5000)});
