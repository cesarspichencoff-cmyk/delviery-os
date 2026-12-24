// Fixa o endereco de rede de UM DVR (tira do automatico), para o roteador nao trocar e deixar mosaico e vigias sem camera.
// Motivo: em 23/12 as 20:47:55 o roteador deu outro endereco ao DVR-A (.52 -> .54) e o mosaico e o vigia ficaram 4 h sem as 6 cameras dele, calados.
// So mexe em DhcpEnable e IPAddress; mascara, saida e DNS ficam como estao. A gravacao nao para. Usuario e senha SO por DVR_U/DVR_P.
// Uso: node fixar_endereco_dvr.js <ip de agora> ver | fixar <ip desejado> | automatico
const http=require('http'),net=require('net'),crypto=require('crypto'),fs=require('fs');const[,,ip,modo,alvo]=process.argv,{DVR_U:u,DVR_P:p}=process.env,B='C:/TATA_Visual/backup_inicial/';
const md5=s=>crypto.createHash('md5').update(s).digest('hex'),g=(w,k)=>(w.match(new RegExp(k+'="?([^",]*)'))||[])[1],dorme=s=>new Promise(r=>setTimeout(r,s*1e3));
const cru=(h,path,hd)=>new Promise(ok=>{const r=http.get({host:h,path,headers:hd||{},timeout:8000,agent:false},x=>{let b='';x.setEncoding('utf8');x.on('data',y=>b+=y);x.on('end',()=>ok({c:x.statusCode,b,w:x.headers['www-authenticate']}))});r.on('timeout',()=>r.destroy(Error('demorou')));r.on('error',e=>ok({c:0,b:e.code||e.message}))});
async function ped(h,path){let r=await cru(h,path);if(!r.w)return r;const re=g(r.w,'realm'),no=g(r.w,'nonce'),op=g(r.w,'opaque'),cn=crypto.randomBytes(8).toString('hex'),resp=md5(`${md5(`${u}:${re}:${p}`)}:${no}:00000001:${cn}:auth:${md5('GET:'+path)}`);
  return cru(h,path,{Authorization:`Digest username="${u}", realm="${re}", nonce="${no}", uri="${path}", response="${resp}", qop=auth, nc=00000001, cnonce="${cn}"`+(op?`, opaque="${op}"`:'')})}
const rede=async h=>{const r=await ped(h,'/cgi-bin/configManager.cgi?action=getConfig&name=Network');if(r.c!==200)return{erro:r.c+' '+String(r.b).slice(0,60)};const o={};for(const l of r.b.split(/\r?\n/)){const m=l.match(/^table\.Network\.eth0\.(DhcpEnable|IPAddress|SubnetMask|DefaultGateway|PhysicalAddress)=(.*)$/);if(m)o[m[1]]=m[2]}return o};
const abre=(h,porta)=>new Promise(ok=>{const s=net.connect({host:h,port:porta});const f=r=>{s.destroy();ok(r)};s.setTimeout(1500,()=>f(false));s.on('connect',()=>f(true));s.on('error',e=>f(e.code==='ECONNREFUSED'))});
(async()=>{if(!u||!p||!net.isIP(ip||''))return console.log('uso: DVR_U/DVR_P no ambiente; node fixar_endereco_dvr.js <ip> ver|fixar <ip>|automatico');
  const a=await rede(ip);console.log('agora',JSON.stringify(a));if(a.erro||!a.IPAddress||modo==='ver'||!modo)return;
  let q;if(modo==='automatico')q='Network.eth0.DhcpEnable=true';else if(modo==='fixar'&&net.isIP(alvo||'')&&alvo.split('.').slice(0,3).join('.')===ip.split('.').slice(0,3).join('.')){
    if(alvo!==ip&&((await abre(alvo,80))||(await abre(alvo,37777))||(await abre(alvo,445))))return console.log('PAREI: ja ha aparelho respondendo em',alvo);
    q=`Network.eth0.IPAddress=${alvo}&Network.eth0.DhcpEnable=false`}else return console.log('PAREI: modo ou endereco invalido');
  const f=`${B}rede_${ip.split('.')[3]}_${new Date().toISOString().slice(0,19).replace(/\D/g,'')}.json`;fs.writeFileSync(f,JSON.stringify(a,null,1));console.log('estado de antes guardado em',f);
  const r=await ped(ip,'/cgi-bin/configManager.cgi?action=setConfig&'+q);console.log('resposta',r.c,String(r.b).trim().slice(0,60),'(0 e normal quando o endereco muda no meio)');
  const novo=modo==='fixar'?alvo:ip;for(let i=0;i<12;i++){await dorme(5);const d=await rede(novo);if(!d.erro){console.log('depois',novo,JSON.stringify(d));return}console.log((i+1)*5+' s:',d.erro)}
  console.log('NAO RESPONDEU em',novo,'- conferir',ip,await abre(ip,80))})();
