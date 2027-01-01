// Ouvinte permanente dos 2 DVRs: pessoa, camera tampada, sem sinal, falha de HD. So leitura, sem imagem, sem tela, funciona com o monitor desligado.
// Usuario e senha por ambiente (G_A_U/G_A_P, G_B_U/G_B_P), postos pelo guarda_dvr.ps1 a partir do cofre cifrado. Um login recusado = para aquele DVR por 40 min.
// Grava: evidencias\guarda_AAAAMMDD.csv (hora do PC, DVR, camera, codigo, inicio/fim, posicao da pessoa na imagem) e guarda_alertas.txt (so o que importa).
// Aviso no celular, SO texto, sem nome de pessoa: pessoa com a loja vazia (regra_vazia.js) e camera ou gravador parado (regra_camera.js). Pelo ntfy; o codigo vem de G_AVISO (cofre).
// Mandar um texto: node guarda_dvr.js --aviso "texto" ["titulo"]
const http=require('http'),https=require('https'),crypto=require('crypto'),fs=require('fs'),X=process.env,E=X.G_SAIDA||'C:/TATA_Visual/evidencias/',ATE=process.argv[2]&&process.argv[2][0]!=='-'?new Date(process.argv[2]):null,T0=Date.now();
const N={A:{1:'corredor dos armarios',2:'lavagem',3:'preparo',4:'estoque',6:'corredor da bancada',7:'cozinha quente'},B:{3:'salao da frente',4:'salao',5:'sushibar',6:'salao',8:'patio',9:'bar',10:'caixa',11:'grade dos motoboys',12:'balcao',13:'cozinha',14:'balcao',16:'corredor da peixaria'}};
const DV={A:{ip:X.G_A_IP||'192.168.0.52',u:X.G_A_U,p:X.G_A_P},B:{ip:X.G_B_IP||'192.168.0.60',u:X.G_B_U,p:X.G_B_P}},PORTA=+X.G_PORTA||80;
const FORA=new Set(['B11','B8','B3']); // grade, patio e salao da frente veem rua ou vidro
const ACENTO={salao:'salão',balcao:'balcão',patio:'pátio',armarios:'armários'};
const md5=s=>crypto.createHash('md5').update(s).digest('hex'),g=(w,k)=>(w.match(new RegExp(k+'="?([^",]*)'))||[])[1],iso=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,19);
// Arquivo aberto por outro programa (leitura do PowerShell, planilha) recusa a gravacao: em 24/12 09:07 isso derrubou o vigia por 8 min. Agora a linha espera na memoria e entra depois, sem perder.
const fila={};function grava(f,l){fila[f]=(fila[f]||'')+l;try{fs.appendFileSync(f,fila[f]);delete fila[f]}catch(e){if(fila[f].length>4e6)fila[f]=fila[f].slice(-3e6)}}
const al=t=>{const l=`${iso(new Date())} ${t}`;grava(E+'guarda_alertas.txt',l+'\r\n');console.log(l)};
process.on('uncaughtException',e=>{al(`vigia caiu por erro: ${e.message}`);process.exit(4)}); // a tarefa do Windows religa em ate 10 min; aqui fica o motivo
function aviso(texto,titulo='Pessoa com a loja vazia',n=0,fim=()=>{}){if(!X.G_AVISO){al('aviso NAO enviado: sem codigo do celular');return fim(false)}
  const corpo=JSON.stringify({topic:X.G_AVISO,title:titulo,message:texto.replace(/salao|balcao|patio|armarios/g,m=>ACENTO[m]),priority:4,tags:['eyes']}),u=new URL(X.G_AVISO_URL||'https://ntfy.sh/');let ja=false;
  const res=(ok,m)=>{if(ja)return;ja=true;if(ok){al(`aviso enviado ao celular${n?` (tentativa ${n+1})`:''}`);return fim(true)}if(n<5){setTimeout(()=>aviso(texto,titulo,n+1,fim),[5,15,30,60,120][n]*1e3)}else{al(`aviso NAO enviado depois de 6 tentativas (${m})`);fim(false)}};
  const r=(u.protocol==='http:'?http:https).request(u,{method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(corpo)}},s=>{s.resume();s.on('end',()=>res(s.statusCode===200,'resposta '+s.statusCode))});r.setTimeout(15e3,()=>r.destroy(new Error('demorou')));r.on('error',e=>res(false,e.code||e.message));r.end(corpo)}
if(process.argv[2]==='--aviso')return aviso(process.argv[3]||'Teste. Se você leu isto, o aviso funciona.',process.argv[4]||'Teste do aviso',0,ok=>process.exit(ok?0:1));
// Religado em menos de 30 min: continua sabendo se a loja estava fechada (ultima linha "abriu" ou "fechou").
let jaFechada=false;try{const m=Math.max(...fs.readdirSync(E).filter(f=>/^guarda_\d{8}\.csv$/.test(f)).map(f=>fs.statSync(E+f).mtimeMs));
  if(T0-m<18e5){const l=fs.readFileSync(E+'guarda_alertas.txt','utf8').split(/\r?\n/).filter(x=>/^\S+ (abriu|fechou):/.test(x)).pop();jaFechada=!!l&&/^\S+ fechou:/.test(l)}}catch{}
const vistos={},R=require('./regra_vazia.js')({nome:(d,c)=>N[d][c],fora:FORA,log:al,aviso,agora:T0,jaFechada}),C=require('./regra_camera.js')({nome:(d,c)=>{const n=N[d][c];return n&&n.replace(/salao|balcao|patio|armarios/g,m=>ACENTO[m])},log:al,aviso,semEscuro:new Set(['B3'])});
function ev(d,cod,ac,c,dados){const t=new Date(),nome=N[d][c],pos=[...(dados||'').matchAll(/"Rect"\s*:\s*\[([^\]]*)\]/g)].map(m=>m[1].replace(/[\s,]+/g,' ').trim()).join('|');
  grava(`${E}guarda_${iso(t).slice(0,10).replace(/-/g,'')}.csv`,`${iso(t)},${d},${c},${cod},${ac},${pos}\r\n`);
  if(/VideoBlind|StorageFailure|StorageNotExist/.test(cod)&&ac==='Start')return al(`${cod==='VideoBlind'?'camera tampada ou escura':'problema no HD'}: DVR-${d} canal ${c} ${nome||''}`);
  if(cod==='VideoLoss'&&ac==='Start'&&nome&&Date.now()-T0>6e4)return al(`camera sem sinal: DVR-${d} canal ${c} ${nome}`); // canais sem camera e o estado inicial nao contam
  C.ev(t.getTime(),d,c,cod,ac);R.ev(t.getTime(),d,c,cod,ac)}
setInterval(()=>{for(const f in fila)grava(f,'');if(ATE&&new Date()>ATE){al('guarda encerrado no prazo');process.exit(0)}R.tique(Date.now(),vistos.B===true);C.tique(Date.now())},3e4);
// Le "Code=...;action=...;index=...;data={ ... }" mesmo quando chega em pedacos; devolve o que sobrou no buffer
function ler(b,d){for(;;){const i=b.indexOf('Code=');if(i<0)return b.slice(-20);const nl=b.indexOf('\n',i);if(nl<0)return b.slice(i);const lin=b.slice(i,nl).trim();let fim=nl+1,dados='';
  if(/;data=\{$/.test(lin)){const z=b.indexOf('\n}',nl-1);if(z<0&&b.length-i<8000)return b.slice(i);if(z>=0){dados=b.slice(nl,z);fim=z+2}}
  const m=/Code=(\w+);action=(\w+);index=(\d+)/.exec(lin);b=b.slice(fim);if(m)ev(d,m[1],m[2],+m[3]+1,dados)}}
function liga(d){const D=DV[d];if(!D.u)return al(`DVR-${d}: sem usuario comum guardado, nao vigiado`);const cod='SmartMotionHuman,VideoMotion,VideoBlind,VideoLoss,StorageFailure,StorageNotExist',path=`/cgi-bin/eventManager.cgi?action=attach&codes=[${cod}]&heartbeat=20`;
  let feito=false;const volta=(s,m)=>{if(feito)return;feito=true;R.caiu(d);C.dvr(Date.now(),d,false);if(vistos[d]!==false){vistos[d]=false;al(`DVR-${d} desconectado (${m}), tento de novo em ${s} s`)}setTimeout(()=>liga(d),s*1000)};
  const ab=(h,ok)=>{const r=http.get({host:D.ip,port:PORTA,path,headers:h},ok);r.setTimeout(6e4,()=>{volta(30,'sem resposta');r.destroy()});r.on('error',e=>volta(30,e.code))};
  ab({},r=>{const w=r.headers['www-authenticate'];r.resume();if(!w)return volta(60,'resposta '+r.statusCode);const re=g(w,'realm'),no=g(w,'nonce'),cn=crypto.randomBytes(8).toString('hex'),resp=md5(`${md5(`${D.u}:${re}:${D.p}`)}:${no}:00000001:${cn}:auth:${md5('GET:'+path)}`);
    ab({Authorization:`Digest username="${D.u}", realm="${re}", nonce="${no}", uri="${path}", response="${resp}", qop=auth, nc=00000001, cnonce="${cn}"`},r=>{if(r.statusCode===401){r.resume();return volta(2400,'login recusado')}if(r.statusCode!==200){r.resume();return volta(120,'resposta '+r.statusCode)}
      vistos[d]=true;C.dvr(Date.now(),d,true);al(`DVR-${d} conectado`);let b='';r.setEncoding('latin1');r.on('data',x=>{b=ler(b+x,d)});r.on('end',()=>volta(10,'fim'));r.on('close',()=>volta(10,'caiu'))})})}
// Uma copia so: a porta local serve de trava. A lista de processos nao serve, porque a tarefa do Windows nao enxerga a linha de comando de programa elevado.
const trava=require('net').createServer();trava.on('error',()=>{console.log('ja ha um vigia ligado');process.exit(3)});
trava.listen({port:+X.G_TRAVA||47811,host:'127.0.0.1',exclusive:true},()=>{fs.writeFileSync(E+'guarda.pid',String(process.pid));if(jaFechada)al('vigia religado com a loja fechada');liga('A');liga('B')});
