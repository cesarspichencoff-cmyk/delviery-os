// Le o registro interno (log) de UM DVR num periodo: ligou, desligou, reiniciou, falha de HD. SO LEITURA. Nao imprime usuario, IP nem senha.
// Usuario e senha SO por variavel de ambiente (DVR_U, DVR_P). Uso: node registro_dvr.js <ip> "2026-12-22 00:00:00" "2026-12-22 23:59:59" [System|Storage|Alarm|tudo]   (horas no relogio do DVR; sem tipo = System, que e curto)
const http=require('http'),crypto=require('crypto');const[,,ip,de,ate,tipo='System']=process.argv,tudo=tipo==='tudo';const{DVR_U:u,DVR_P:p}=process.env;const md5=s=>crypto.createHash('md5').update(s).digest('hex');
const pede=(path,h)=>new Promise(ok=>{const r=http.get({host:ip,path,headers:h||{},timeout:15000},x=>{let b='';x.setEncoding('latin1');x.on('data',d=>b+=d);x.on('end',()=>ok({c:x.statusCode,b,w:x.headers['www-authenticate']}))});r.on('timeout',()=>r.destroy(Error('demorou')));r.on('error',e=>ok({c:0,b:e.message}))});
const g=(w,k)=>(w.match(new RegExp(k+'="?([^",]*)'))||[])[1];
async function ler(path){const d=await pede(path);if(!d.w)return d;const re=g(d.w,'realm'),no=g(d.w,'nonce'),op=g(d.w,'opaque'),cn=crypto.randomBytes(8).toString('hex'),r=md5(`${md5(`${u}:${re}:${p}`)}:${no}:00000001:${cn}:auth:${md5('GET:'+path)}`);
  return pede(path,{Authorization:`Digest username="${u}", realm="${re}", nonce="${no}", uri="${path}", response="${r}", qop=auth, nc=00000001, cnonce="${cn}"`+(op?`, opaque="${op}"`:'')})}
(async()=>{const e=s=>s.replace(/ /g,'%20');const a=await ler(`/cgi-bin/log.cgi?action=startFind&condition.StartTime=${e(de)}&condition.EndTime=${e(ate)}${tudo?'':'&condition.Type='+tipo}`);
  if(a.c!==200){console.log('recusado',a.c,a.b.slice(0,80).trim());process.exit(1)}
  const t=(a.b.match(/token=(\d+)/)||[])[1],n=+(a.b.match(/count=(\d+)/)||[])[1]||0;let l=[];
  for(let i=0;i<400&&l.length<n;i++){const r=await ler(`/cgi-bin/log.cgi?action=doFind&token=${t}&count=100`);const m={};for(const x of r.b.split(/\r?\n/)){const k=x.match(/^items\[(\d+)\]\.(Time|Type|Detail[^=]*)=(.*)$/);if(k)(m[k[1]]=m[k[1]]||{})[k[2]]=k[3]}const v=Object.values(m);if(!v.length)break;l.push(...v)}
  await ler(`/cgi-bin/log.cgi?action=stopFind&token=${t}`);
  const c={};l.forEach(x=>c[x.Type]=(c[x.Type]||0)+1);console.log(`${n} registros, ${l.length} lidos | tipos:`,Object.entries(c).sort((x,y)=>y[1]-x[1]).map(x=>x.join(' ')).join(', '));
  const quer=!tudo?/./:/boot|shut|power|start|stop|abnormal|exception|hdd|disk|storage|upgrade|crash|time/i;
  l.filter(x=>quer.test(x.Type)).sort((x,y)=>x.Time<y.Time?-1:1).slice(-120).forEach(x=>console.log(x.Time,x.Type,Object.entries(x).filter(y=>/^Detail/.test(y[0])&&!/user|address|ip|name/i.test(y[0])).map(y=>y[0].replace('Detail.','')+'='+y[1]).join(' ').slice(0,140)))})();
