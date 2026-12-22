// Ouve os eventos que o DVR ja gera (movimento, pessoa, camera tampada, sem sinal), SO LEITURA e sem imagem. Uma tentativa de login.
// Uso: DVR_U e DVR_P no ambiente; node ouvir_dvr.js <ip> <segundos> [codigos]. Imprime contagem por codigo e canal e as 5 primeiras linhas.
const http=require('http'),crypto=require('crypto');const[,,ip,seg='20',cod='VideoMotion,SmartMotionHuman,SmartMotionVehicle,VideoBlind,VideoLoss,CrossLineDetection,CrossRegionDetection,StorageFailure']=process.argv;const{DVR_U:u,DVR_P:p}=process.env;
const md5=s=>crypto.createHash('md5').update(s).digest('hex'),path=`/cgi-bin/eventManager.cgi?action=attach&codes=[${cod}]&heartbeat=5`,g=(w,k)=>(w.match(new RegExp(k+'="?([^",]*)'))||[])[1];
const ab=h=>new Promise((ok,no)=>http.get({host:ip,path,headers:h||{},timeout:10000},ok).on('error',no));
(async()=>{let r=await ab();const w=r.headers['www-authenticate'];r.resume();if(!w){console.log(ip,'resposta',r.statusCode);process.exit(1)}
 const re=g(w,'realm'),no=g(w,'nonce'),cn=crypto.randomBytes(8).toString('hex'),resp=md5(`${md5(`${u}:${re}:${p}`)}:${no}:00000001:${cn}:auth:${md5('GET:'+path)}`);
 r=await ab({Authorization:`Digest username="${u}", realm="${re}", nonce="${no}", uri="${path}", response="${resp}", qop=auth, nc=00000001, cnonce="${cn}"`});if(r.statusCode!==200){console.log(ip,'recusado',r.statusCode);process.exit(1)}
 const n={},v=[];let b=0,hb=0;r.setEncoding('latin1');r.on('data',d=>{b+=d.length;if(/Heartbeat/i.test(d))hb++;for(const m of d.matchAll(/Code=(\w+);action=(\w+);index=(\d+)/g)){const k=`${m[1]}/${m[2]} canal ${+m[3]+1}`;n[k]=(n[k]||0)+1;if(v.length<5)v.push(new Date().toTimeString().slice(0,8)+' '+m[0])}});
 setTimeout(()=>{console.log(ip,`conectado, ${b} bytes, ${hb} sinais de vida |`,Object.entries(n).map(([k,q])=>k+' x'+q).join(', ')||'nenhum evento');console.log(v.join('\n'));process.exit(0)},seg*1000)})().catch(e=>{console.log(ip,'erro',e.code);process.exit(1)});
