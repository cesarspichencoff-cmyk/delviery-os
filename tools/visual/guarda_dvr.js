// Ouvinte permanente do(s) DVR(s): pessoa, camera tampada, sem sinal, falha de HD. So leitura, sem imagem, sem tela, funciona com o monitor desligado.
// Usuario e senha por ambiente (G_A_U/G_A_P, G_B_U/G_B_P), postos pelo guarda_dvr.ps1 a partir do cofre cifrado. Um login recusado = para aquele DVR por 40 min.
// Grava: evidencias\guarda_AAAAMMDD.csv (hora do PC, DVR, camera, codigo, inicio/fim) e evidencias\guarda_alertas.txt (so o que importa).
// Regra loja vazia: "fechou" = 20 min sem pessoa nem movimento INTERNO depois das 22:30; dai ate as 05:30 pessoa interna = ALERTA; primeira pessoa depois das 05:30 = "abriu".
// Aviso no celular: ainda NAO ligado; aqui so registra. Nada e julgado como furto: o texto diz o que a camera viu.
const http=require('http'),crypto=require('crypto'),fs=require('fs'),E='C:/TATA_Visual/evidencias/',ATE=process.argv[2]?new Date(process.argv[2]):null,T0=Date.now();
const N={A:{1:'corredor dos armarios',2:'lavagem',3:'preparo',4:'estoque',6:'corredor da bancada',7:'cozinha quente'},B:{3:'salao da frente',4:'salao',5:'sushibar',6:'salao',8:'patio',9:'bar',10:'caixa',11:'grade dos motoboys',12:'balcao',13:'cozinha',14:'balcao',16:'corredor da peixaria'}};
const DV={A:{ip:'192.168.0.52',u:process.env.G_A_U,p:process.env.G_A_P},B:{ip:'192.168.0.60',u:process.env.G_B_U,p:process.env.G_B_P}};
const FORA_VAZIA=new Set(['B11','B8','B3']); // grade, patio e salao da frente veem rua ou vidro: contam para ALERTA de pessoa, nao para decidir se a loja esvaziou
const md5=s=>crypto.createHash('md5').update(s).digest('hex'),g=(w,k)=>(w.match(new RegExp(k+'="?([^",]*)'))||[])[1],hm=d=>d.toTimeString().slice(0,5),iso=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,19);
let ult=Date.now(),fechada=false,ultAl={},vistos={},ativos=new Set();
const al=t=>{const l=`${iso(new Date())} ${t}`;fs.appendFileSync(E+'guarda_alertas.txt',l+'\r\n');console.log(l)};
const noite=d=>{const m=d.getHours()*60+d.getMinutes();return m>=1350||m<330};
function ev(d,cod,ac,c){const t=new Date(),k=d+c,nome=N[d][c];fs.appendFileSync(`${E}guarda_${iso(t).slice(0,10).replace(/-/g,'')}.csv`,`${iso(t)},${d},${c},${cod},${ac}\r\n`);
  if(/VideoBlind|StorageFailure|StorageNotExist/.test(cod)&&ac==='Start')return al(`${cod==='VideoBlind'?'camera tampada ou escura':'problema no HD'}: DVR-${d} canal ${c} ${nome||''}`);
  if(cod==='VideoLoss'&&ac==='Start'&&nome&&Date.now()-T0>6e4)return al(`camera sem sinal: DVR-${d} canal ${c} ${nome}`); // canais sem camera e o estado inicial nao contam
  if(nome&&!FORA_VAZIA.has(k)&&/SmartMotionHuman|VideoMotion/.test(cod)){if(ac==='Start')ativos.add(k+cod);else{ativos.delete(k+cod);if(!fechada)ult=Date.now()}} // movimento que comecou e nao parou ainda conta
  if(!nome||ac!=='Start')return;const pessoa=cod==='SmartMotionHuman',interna=!FORA_VAZIA.has(k);
  if(pessoa&&fechada){if(noite(t)){if(Date.now()-(ultAl[k]||0)>3e5){ultAl[k]=Date.now();al(`ALERTA pessoa com a loja vazia: DVR-${d} canal ${c} ${nome}`)}}else if(interna){fechada=false;al(`abriu: primeira pessoa em ${nome}`)}}
  if(interna&&(pessoa||cod==='VideoMotion')&&!fechada)ult=Date.now()}
setInterval(()=>{if(ATE&&new Date()>ATE){al('guarda encerrado no prazo');process.exit(0)}const t=new Date();if(ativos.size&&!fechada)ult=Date.now();if(!fechada&&noite(t)&&vistos.B&&Date.now()-ult>12e5){fechada=true;al(`fechou: ultimo movimento interno as ${hm(new Date(ult))}`)}if(fechada&&!noite(t)&&t.getHours()>=11){fechada=false}},3e4);
function liga(d){const D=DV[d];if(!D.u)return al(`DVR-${d}: sem usuario comum guardado, nao vigiado`);const cod='SmartMotionHuman,VideoMotion,VideoBlind,VideoLoss,StorageFailure,StorageNotExist',path=`/cgi-bin/eventManager.cgi?action=attach&codes=[${cod}]&heartbeat=20`;
  let feito=false;const volta=(s,m)=>{if(feito)return;feito=true;for(const a of [...ativos])if(a[0]===d)ativos.delete(a);if(vistos[d]!==false){vistos[d]=false;al(`DVR-${d} desconectado (${m}), tento de novo em ${s} s`)}setTimeout(()=>liga(d),s*1000)};
  const ab=(h,ok)=>{const r=http.get({host:D.ip,path,headers:h},ok);r.setTimeout(6e4,()=>{volta(30,'sem resposta');r.destroy()});r.on('error',e=>volta(30,e.code))};
  ab({},r=>{const w=r.headers['www-authenticate'];r.resume();if(!w)return volta(60,'resposta '+r.statusCode);const re=g(w,'realm'),no=g(w,'nonce'),cn=crypto.randomBytes(8).toString('hex'),resp=md5(`${md5(`${D.u}:${re}:${D.p}`)}:${no}:00000001:${cn}:auth:${md5('GET:'+path)}`);
    ab({Authorization:`Digest username="${D.u}", realm="${re}", nonce="${no}", uri="${path}", response="${resp}", qop=auth, nc=00000001, cnonce="${cn}"`},r=>{if(r.statusCode===401){r.resume();return volta(2400,'login recusado')}if(r.statusCode!==200){r.resume();return volta(120,'resposta '+r.statusCode)}
      vistos[d]=true;al(`DVR-${d} conectado`);let b='';r.setEncoding('latin1');r.on('data',x=>{b+=x;let m;const re=/Code=(\w+);action=(\w+);index=(\d+)[^\r\n]*\r?\n/g;let fim=0;while((m=re.exec(b))){ev(d,m[1],m[2],+m[3]+1);fim=re.lastIndex}b=b.slice(fim).slice(-4000)});r.on('end',()=>volta(10,'fim'));r.on('close',()=>volta(10,'caiu'))})})}
liga('A');liga('B');
