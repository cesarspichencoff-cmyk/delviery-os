// Pasta de ocorrencias por mes, no proprio computador: C:\TATA_Visual\ocorrencias\2026-12\ com as fotos e um RESUMO_2026-12.txt (uma linha por ocorrencia). A copia para o Drive do dono e feita por fora, este programa nao envia nada.
// Uso: node ocorrencias.js                                          refaz os ultimos 6 dias completos; pode rodar quantas vezes quiser, nao duplica. Ligado toda noite pelo ocorrencias.ps1.
//      node ocorrencias.js juntar "2026-12-24 21:30" foto.jpg "Desconto sem cliente na mesa 8"      poe na pasta algo que uma pessoa ja conferiu
// Entra: pessoa com a loja vazia (foto tirada da gravacao na hora do aviso), quem entrou SEM japona na peixaria (paginas do quem_entrou.ps1), camera sem sinal, problema no HD, gravador fora por 10 min, vigia parado por 30 min.
// Nao entra: comer escondido e furto. Os testes so apontaram gente que nao fazia nada de errado (dossie, 9.1.10). Aqui nao ha nome nem acusacao: e o que a camera viu, para uma pessoa olhar.
// Guarda 3 meses fechados mais o atual (MESES); pasta mais velha e apagada sozinha.
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process'),X=process.env,BASE=X.TATA_BASE||'C:/TATA_Visual/',OC=BASE+'ocorrencias/',EV=BASE+'evidencias/',MESES=3,DIAS=6;
const p2=n=>String(n).padStart(2,'0'),dia=d=>`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`,soma=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n),AGORA=X.TATA_AGORA?new Date(X.TATA_AGORA):new Date();
const linhas=f=>{try{return fs.readFileSync(f,'latin1').split(/\r?\n/).filter(Boolean)}catch(e){if(e.code==='ENOENT')return null;throw e}};
const pasta=d=>{const p=OC+d.slice(0,7)+'/';fs.mkdirSync(p,{recursive:true});return p},rot=(d,h)=>`${d.slice(8,10)}/${d.slice(5,7)} ${h}`;
const dura=s=>s>=5400?`${(s/3600).toFixed(1).replace('.',',')} h`:`${Math.round(s/60)} min`,MARCA='[conferido por pessoa]';
// foto de 6 momentos em volta do aviso, tirada da gravacao; devolve '' ou o motivo de nao ter saido
function foto(dvr,canal,quando,saida){if(fs.existsSync(saida))return'';const t=new Date(+new Date(quando)-5e3),q=`${dia(t)} ${p2(t.getHours())}:${p2(t.getMinutes())}:${p2(t.getSeconds())}`,dav=BASE+'tmp/ocorrencia.dav';
  try{if(X.TATA_FOTO){execFileSync(process.execPath,[X.TATA_FOTO,dvr,canal,q,saida]);return fs.existsSync(saida)?'':'nao saiu imagem'}
    const ps=a=>execFileSync('powershell',['-NoProfile','-ExecutionPolicy','Bypass','-File',...a],{encoding:'latin1',windowsHide:true,timeout:18e4,stdio:['ignore','pipe','ignore']});
    const r=ps([BASE+'scripts/clipe_dvr.ps1','-Dvr',dvr,'-Canal',String(canal),'-Quando',q,'-Seg','20','-Saida',dav]);if(!/"levou_s"/.test(r))return'o gravador nao tem imagem dessa hora';
    ps([BASE+'scripts/folha_dav.ps1','-Dav',dav,'-Saida',saida,'-Em','1,4,7,10,13,16','-L','640','-Col','3','-Desvio',String(+((r.match(/relogio_do_dvr":"([+-]?\d+)/)||[])[1]||0))]);return fs.existsSync(saida)?'':'nao saiu imagem'
  }catch(e){return'falhou, tento de novo amanha'}finally{try{fs.unlinkSync(dav)}catch(e){}}}
function doDia(d){const r=[],S={},P=pasta(d),A=linhas(EV+'guarda_alertas.txt')||[],hoje=A.filter(l=>l.startsWith(d)),poe=(h,t,f)=>r.push(`${rot(d,h)}  ${t}${f?`  foto: ${f}`:''}`);
  for(const l of hoje){const h=l.slice(11,16),hs=l.slice(11,19).replace(/:/g,'h').replace(/h(\d\d)$/,'m$1'),t=l.slice(20);let m;
    if(m=t.match(/^ALERTA (?:pessoa com a loja vazia|continua): DVR-(\w) canal (\d+) (.*)/)){const f=`${d}_${hs}_loja_vazia_${m[1]}${m[2]}.jpg`,x=foto(m[1],m[2],l.slice(0,19),P+f);poe(h,`Pessoa com a loja vazia: ${m[3]} (camera ${m[1]}${m[2]})${x?`  sem foto: ${x}`:''}`,x?'':f)}
    else if(m=t.match(/^camera sem sinal: DVR-(\w) canal (\d+) (.*)/)){const k=m[1]+m[2],q=S[k]=S[k]||{n:0,de:h,nome:m[3]};q.n++;q.ate=h}
    else if(m=t.match(/^problema no HD: DVR-(\w)/))poe(h,`Problema no HD do gravador ${m[1]}`)}
  // camera que cai e volta a tarde toda vira UMA linha
  for(const k in S){const q=S[k];poe(q.de,`Camera sem sinal: ${q.nome} (camera ${k})${q.n>1?`, ${q.n} vezes, a ultima as ${q.ate}`:''}`)}
  // gravador fora: do "desconectado" ate o proximo "conectado" do mesmo DVR, mesmo que volte em outro dia
  A.forEach((l,i)=>{const m=l.startsWith(d)&&l.match(/DVR-(\w) desconectado/);if(!m)return;const v=A.slice(i+1).find(x=>x.includes(`DVR-${m[1]} conectado`)),s=((v?new Date(v.slice(0,19)):AGORA)-new Date(l.slice(0,19)))/1e3;if(s>=600)poe(l.slice(11,16),`Gravador ${m[1]} fora por ${dura(s)}${v?'':' e ainda nao voltou'}`)});
  // vigia parado: sempre ha movimento na rua; 30 min sem nenhum evento dos dois gravadores = computador desligado ou vigia parado
  const C=linhas(`${EV}guarda_${d.replace(/-/g,'')}.csv`)||[],T=[d+'T00:00:00',...C.map(l=>l.slice(0,19)),`${d}T23:59:59`];for(let i=1;i<T.length;i++){const s=(new Date(T[i])-new Date(T[i-1]))/1e3;if(s>=1800)poe(T[i-1].slice(11,16),`Vigia parado por ${dura(s)} (computador desligado?): nada foi vigiado nesse tempo`)}
  // so quem ENTROU de verdade sem japona, com a prova em 3 momentos (quem_entrou.ps1)
  const j=(linhas(EV+'peixaria_sem_japona.csv')||[]).find(l=>l.startsWith(d+','));if(j){const[,n,sem,com,duv]=j.split(',').map(Number),f2=[];for(let k=1;;k++){const o=`${BASE}clipes/peixaria/SEM_JAPONA_${d}_${k}.jpg`,f=`${d}_peixaria_SEM_JAPONA_${k}.jpg`;if(fs.existsSync(o))fs.copyFileSync(o,P+f);if(!fs.existsSync(P+f))break;f2.push(f)}
    poe('--:--',`Peixaria: ${sem} entradas SEM japona, de ${n} vistas (${com} com japona, ${duv} sem certeza da roupa)`,f2.join(', '))}
  return r}
// linha que uma pessoa ja conferiu vale mais que a automatica da mesma foto
function escreve(mes,troca){const f=`${pasta(mes+'-01')}RESUMO_${mes}.txt`,ant=(linhas(f)||[]).filter(l=>/^\d\d\/\d\d /.test(l)&&!troca(l));const arq=l=>l.split('foto: ')[1],visto=new Set(ant.filter(l=>l.includes(MARCA)).map(arq).filter(Boolean));return novas=>{const L=[...new Set([...ant,...novas.filter(l=>l.includes(MARCA)||!visto.has(arq(l)))])].sort();fs.writeFileSync(f,[`OCORRENCIAS DE ${mes.slice(5)}/${mes.slice(0,4)}: ${L.length} linhas. O que a camera viu, para uma pessoa olhar.`,'',...L,''].join('\r\n'),'latin1');return L.length}}
function limpa(){const lim=new Date(AGORA.getFullYear(),AGORA.getMonth()-MESES,1);for(const n of fs.existsSync(OC)?fs.readdirSync(OC):[])if(/^\d{4}-\d\d$/.test(n)&&new Date(n+'-01T00:00:00')<lim){for(const a of fs.readdirSync(OC+n))fs.unlinkSync(`${OC}${n}/${a}`);fs.rmdirSync(OC+n);console.log('passou do prazo, apagado:',n)}}
if(process.argv[2]==='juntar'){const[,,,q,arq,txt]=process.argv;if(!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(q||'')||!fs.existsSync(arq||'')||!txt){console.log('uso: juntar "AAAA-MM-DD hh:mm" foto.jpg "texto"');process.exit(1)}
  const d=q.slice(0,10),f=`${d}_${q.slice(11).replace(':','h')}_conferido_${path.basename(arq)}`;fs.copyFileSync(arq,pasta(d)+f);escreve(d.slice(0,7),()=>false)([`${rot(d,q.slice(11))}  ${txt} ${MARCA}  foto: ${f}`]);console.log('guardado',f)}
else{const D=Array.from({length:DIAS},(_,i)=>dia(soma(AGORA,i-DIAS))),R={};for(const d of D){if(!(linhas(EV+'guarda_alertas.txt')||[]).some(l=>l.slice(0,10)<=d))continue;(R[d.slice(0,7)]=R[d.slice(0,7)]||{d:[],l:[]}).d.push(rot(d,''));R[d.slice(0,7)].l.push(...doDia(d))}
  for(const m in R)console.log(m,escreve(m,l=>!l.includes(MARCA)&&R[m].d.some(x=>l.startsWith(x)))(R[m].l),'linhas no resumo');limpa()}
