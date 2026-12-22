// Le a configuracao de UM DVR por HTTP, SO LEITURA (recusa qualquer acao que nao seja get/list/factory). Nao baixa imagem.
// Usuario e senha SO por variavel de ambiente (DVR_U, DVR_P); nunca impressos. Segredos das respostas sao cortados antes de gravar.
// Uso: node ler_dvr.js <ip> <pasta de saida>. Para no primeiro login recusado, para nao bloquear o usuario.
const http=require('http'),crypto=require('crypto'),fs=require('fs');const[,,ip,out]=process.argv;const{DVR_U:u,DVR_P:p}=process.env;fs.mkdirSync(out,{recursive:true});
const md5=s=>crypto.createHash('md5').update(s).digest('hex');let ch=null,nc=0;const ag=new http.Agent({keepAlive:true,maxSockets:1});
const cru=(path,h)=>new Promise(ok=>{const r=http.get({host:ip,path,headers:h||{},agent:ag,timeout:12000},x=>{let b='';x.setEncoding('latin1');x.on('data',d=>b+=d);x.on('end',()=>ok({c:x.statusCode,b,w:x.headers['www-authenticate']}))});r.on('timeout',()=>r.destroy());r.on('error',e=>ok({c:0,b:String(e.code)}))});
const g=(w,k)=>(w.match(new RegExp(k+'="?([^",]*)'))||[])[1];
const cab=path=>{const n=(++nc).toString(16).padStart(8,'0'),cn=crypto.randomBytes(8).toString('hex'),a=md5(`${u}:${ch.realm}:${p}`),b=md5('GET:'+path);
  const r=ch.qop?md5(`${a}:${ch.nonce}:${n}:${cn}:auth:${b}`):md5(`${a}:${ch.nonce}:${b}`);
  return{Authorization:`Digest username="${u}", realm="${ch.realm}", nonce="${ch.nonce}", uri="${path}", response="${r}"`+(ch.qop?`, qop=auth, nc=${n}, cnonce="${cn}"`:'')+(ch.opaque?`, opaque="${ch.opaque}"`:'')}};
const novo=w=>{ch={realm:g(w,'realm'),nonce:g(w,'nonce'),qop:/qop/.test(w),opaque:g(w,'opaque')};nc=0};
let entrou=false;
async function ler(path){if(!/action=(get|list|factory)/i.test(path)&&!/mediaFileFind\.cgi\?action=(find|close|destroy)/.test(path))throw Error('so leitura');
  {const r=await cru(path);if(!r.w)return r;novo(r.w)} // desafio novo a cada pedido: este DVR nao aceita reaproveitar
  let r=await cru(path,cab(path));if(r.c===401&&entrou&&/stale="?true/i.test(r.w||'')){novo(r.w);r=await cru(path,cab(path))}
  if(r.c===200)entrou=true;return r}
const corta=t=>t.replace(/^(.*(password|passwd|pwd|secret|token|serial|uuid|sn|authcode|psk|key|username|mac|physicaladdress)[^=\r\n]*=).+$/gim,(l,a)=>/(NeedPass|KeyFrame|MACFilter)/i.test(a)?l:a+'[cortado]');
const cfg='ChannelTitle General Locales NTP Encode MotionDetect SmartMotionDetect VideoAnalyseRule VideoAnalyseGlobal Record RecordMode MediaGlobal Network UPnP T2UServer Email AlarmServer StorageNotExist StorageFailure StorageLowSpace LossDetect BlindDetect NetAbort IPConflict LoginFailureAlarm Telnet SSHD Web HTTPS RTSP SNMP DDNS DVRIP AccessFilter AutoMaintain Alarm PushNotification MobilePush HddGroup SmartEncode'.split(' ');
const outros={modelo:'magicBox.cgi?action=getDeviceType',versao:'magicBox.cgi?action=getSoftwareVersion',hora:'global.cgi?action=getCurrentTime',discos:'storageDevice.cgi?action=getDeviceAllInfo',usuarios:'userManager.cgi?action=getUserInfoAll',grupos:'userManager.cgi?action=getGroupInfoAll',conectados:'userManager.cgi?action=getActiveUserInfoAll',eventos:'eventManager.cgi?action=getExposureEvents'};
if(process.argv[4]==='retencao')(async()=>{const q=async x=>(await ler('/cgi-bin/mediaFileFind.cgi?action='+x)).b;const linhas=[];
  for(const c of process.argv[5].split(',')){const o=((await q('factory.create')).match(/result=(\d+)/)||[])[1];if(!o){console.log('canal',c,'sem busca');break}
    const f=await q('findFile&object='+o+'&condition.Channel='+c+'&condition.StartTime=2026-01-01%2000:00:00&condition.EndTime=2026-12-31%2023:59:59&condition.Types[0]=dav');const r=f.trim()==='OK'?await q('findNextFile&object='+o+'&count=1'):f;
    linhas.push(c+': '+((r.match(/StartTime=(\S+ \S+)/)||[])[1]||r.trim().slice(0,60)));await q('close&object='+o);await q('destroy&object='+o)}
  console.log('mais antiga por canal |',linhas.join(' | '));process.exit(0)})();else (async()=>{const l=[];const um=async(n,path)=>{const r=await ler('/cgi-bin/'+path);if(r.c===200)fs.writeFileSync(`${out}/${n}.txt`,corta(r.b));l.push(`${n}:${r.c}${r.c===200?'/'+r.b.split('\n').length:''}`);
    if(r.c===401||r.c===0){console.log('RECUSADO/ERRO '+r.c+' em '+n+' '+r.b.slice(0,120)+', parei');process.exit(1)}return r};
  const m=await um('modelo',outros.modelo);console.log(m.c,m.b.trim());delete outros.modelo;
  for(const[n,x]of Object.entries(outros))await um(n,x);for(const c of cfg)await um('cfg_'+c,'configManager.cgi?action=getConfig&name='+c);
  for(let c=1;c<=16;c++)await um('ia_canal'+c,`devVideoAnalyse.cgi?action=getcaps&channel=${c}`);console.log(l.join(' '));process.exit(0)})();
