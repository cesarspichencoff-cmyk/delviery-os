// Quem ENTROU na peixaria sem japona. A prova e a propria pessoa: vista no corredor, chegando a porta (esquerda, ao lado da japona) e SUMINDO por ela. Quem so para, passa, lava a mao ou sai nao conta.
// Depois le a COR DO TRONCO nos quadros do caminho (azul-marinho = japona). Sem rosto, sem nome, sem rede: roda inteiro no Lucas-PC.
// Uso (pelo quem_entrou.ps1): node quem_entrou.js <pedido.csv> <saida.csv>
//   pedido: hora,imagem,colunas,quadros    cada imagem e uma tira de quadros de 270x281, um a cada 0,5 s
//   saida:  hora,JAPONA|SEM|DUVIDA,quadro antes,quadro na porta,quadro em que ja sumiu,roupas lidas    uma linha por pessoa que entrou; tira sem entrada nao gera linha
//   SEM so sai quando NENHUM quadro do caminho parece japona e pelo menos 2 foram lidos. O resto e DUVIDA: nunca vira 'sem japona' por palpite.
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url'),IA=process.env.TATA_IA||'C:/TATA_Visual/ia/',ort=require(IA+'ort.wasm.min.js'),lerJpg=require(IA+'jpeg_ler.js');
const W=270,H=281,PASSO=272,TOPO=22,N=640;
const abre=f=>{const i=lerJpg(fs.readFileSync(f),{useTArray:true,formatAsRGBA:false,maxMemoryUsageInMB:900});return{w:i.width,h:i.height,d:i.data}};
function corta(i,x0,y0){const q=new Uint8Array(W*H*3);for(let y=0;y<H&&y0+y<i.h;y++)q.set(i.d.subarray(((y0+y)*i.w+x0)*3,((y0+y)*i.w+Math.min(i.w,x0+W))*3),y*W*3);return q}
// quatro quadros por vez em uma imagem de 640: um quarto do tempo e o mesmo resultado
function mosaico(qs){const t=new Float32Array(3*N*N).fill(114/255);qs.forEach((q,n)=>{const ox=(n%2)*320+25,oy=(n>>1)*320+19;for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=(y*W+x)*3,b=(oy+y)*N+ox+x;t[b]=q[a]/255;t[b+N*N]=q[a+1]/255;t[b+2*N*N]=q[a+2]/255}});return t}
const area=b=>(b[2]-b[0])*(b[3]-b[1]),iou=(a,b)=>{const w=Math.min(a[2],b[2])-Math.max(a[0],b[0]),h=Math.min(a[3],b[3])-Math.max(a[1],b[1]);return w>0&&h>0?w*h/(area(a)+area(b)-w*h):0};
function pessoas(o,n,qtd){const m=o.dims[2],d=o.data,c=[];for(let i=0;i<m;i++){const s=d[4*m+i];if(s<.25)continue;const x=d[i],y=d[m+i],w=d[2*m+i],h=d[3*m+i];c.push({b:[x-w/2,y-h/2,x+w/2,y+h/2,s],k:Array.from({length:17},(_,j)=>[d[(5+3*j)*m+i],d[(6+3*j)*m+i],d[(7+3*j)*m+i]])})}
  c.sort((a,b)=>b.b[4]-a.b[4]);const f=[];for(const z of c)if(!f.some(y=>iou(y.b,z.b)>.6))f.push(z);const r=Array.from({length:qtd},()=>[]);
  for(const z of f){const q=Math.floor((z.b[1]+z.b[3])/2/320)*2+Math.floor((z.b[0]+z.b[2])/2/320);if(!(q>=0&&q<qtd))continue;const ox=(q%2)*320+25,oy=(q>>1)*320+19;r[q].push({b:[z.b[0]-ox,z.b[1]-oy,z.b[2]-ox,z.b[3]-oy,z.b[4]],k:z.k.map(p=>[p[0]-ox,p[1]-oy,p[2]])})}return r}
const media=a=>a.reduce((x,y)=>x+y,0)/a.length,mediana=a=>{a.sort((x,y)=>x-y);const m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2};
// tronco: dos ombros ao quadril quando os pontos aparecem; senao, uma faixa da caixa. Calca jeans tambem e azul-escura: por isso so o tronco conta
function tronco({b,k}){const[x0,y0,x1,y1]=b,w=x1-x0,h=y1-y0,s=[k[5],k[6]].filter(p=>p[2]>.4),q=[k[11],k[12]].filter(p=>p[2]>.4);
  if(s.length&&q.length){const ys=media(s.map(p=>p[1])),yq=media(q.map(p=>p[1])),xs=[...s,...q].map(p=>p[0]);if(yq-ys>14){const m=media(xs),l=Math.max(Math.max(...xs)-Math.min(...xs),.45*(yq-ys));return[Math.max(x0,m-l/2),ys+.1*(yq-ys),Math.min(x1,m+l/2),ys+.85*(yq-ys)].map(Math.trunc)}}
  return[x0+.2*w,y0+.24*h,x1-.2*w,y0+.5*h].map(Math.trunc)}
const dentro=([x0,y0,x1,y1])=>[Math.max(0,x0),Math.max(0,y0),Math.min(W,x1),Math.min(H,y1)];
function mede(q,p){const[x0,y0,x1,y1]=dentro(tronco(p)),br=[];let n=0,esc=0,viva=0,jap=0,quente=0,claro=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const a=(y*W+x)*3,R=q[a],G=q[a+1],B=q[a+2],v=Math.max(R,G,B),s=v-Math.min(R,G,B),d=B-R,e=B-G,vi=d>=40&&v>=85&&e>=8,qu=R-B>=45&&v>=70&&R-G>=25;n++;if(v<95){esc++;br.push(d)}
    if(vi)viva++;if(v>=30&&v<=110&&d>=11&&d<=52&&e>=1&&!vi)jap++;if(qu)quente++;if(v>=120&&s<70&&!vi&&!qu)claro++}
  if(n<60)return null;const ante=[];for(const[c,m]of[[7,9],[8,10]]){const A=p.k[c],B=p.k[m];if(!(A[2]>.45&&B[2]>.45))continue;let t=0,pele=0;for(let i=0;i<=12;i++)for(let dx=-2;dx<=2;dx++){const x=Math.trunc(A[0]+(B[0]-A[0])*i/12+dx),y=Math.trunc(A[1]+(B[1]-A[1])*i/12);if(x<0||y<0||x>=W||y>=H)continue;const a=(y*W+x)*3;t++;if(q[a]-q[a+2]>=18&&q[a]>=75&&q[a]-q[a+1]>=6)pele++}if(t)ante.push(pele/t)}
  return{escuro:esc/n,azul:br.length>40?mediana(br):null,braco:ante.length?Math.max(...ante):null,viva:viva/n,jap:jap/n,quente:quente/n,claro:claro/n}}
const cx=b=>(b[0]+b[2])/2,naPorta=b=>b[0]<=96&&b[2]<=136; // naPorta: ja cortada pelo batente
// peneira: so calcula os quadros em volta de quando algo se mexe na porta. NAO PROVADA AINDA: vem desligada (0 = calcula tudo). Para testar: TATA_PENEIRA=6
const LIM=+(process.env.TATA_PENEIRA??0),ANTES=10,DEPOIS=6;
function mexeu(qs){let a=null;return qs.map(q=>{const v=[];for(let y=90;y<276;y+=4)for(let x=20;x<150;x+=4){const i=(y*W+x)*3;v.push((q[i]+q[i+1]+q[i+2])/3)}const c=a?v.filter((z,i)=>Math.abs(z-a[i])>18).length:0;a=v;return 100*c/v.length})}
function peneira(qs){const m=LIM>0?mexeu(qs):null,v=qs.map(()=>!m);if(m)m.forEach((x,j)=>{if(x>=LIM)for(let k=Math.max(0,j-ANTES);k<=Math.min(qs.length-1,j+DEPOIS);k++)v[k]=true});return v}
// segue cada pessoa quadro a quadro e devolve as que sumiram pela porta
function entradas(gente,n){const Q=Array.from({length:n},(_,j)=>(gente[j]||[]).filter(p=>p.b[4]>=.3).map(p=>({j,b:p.b,p})));
  // o que fica no mesmo lugar (japona no cabide, alguem sentado no banco) sai da conta
  const todos=Q.flat();for(const z of todos){const v=new Set();for(const y of todos)if(Math.abs(y.j-z.j)<=20&&iou(z.b,y.b)>.6)v.add(y.j);z.fixa=v.size>=7}
  const T=[];for(let j=0;j<n;j++){const par=[],ut=new Set(),uz=new Set(),L=Q[j].filter(z=>!z.fixa);
    for(const t of T){const u=t[t.length-1];if(j-u.j>2)continue;for(const z of L){const d=Math.abs(cx(u.b)-cx(z.b)),dy=Math.min(Math.abs(u.b[3]-z.b[3]),Math.abs(u.b[1]-z.b[1]));if(d>75||dy>60||(naPorta(u.b)&&iou(u.b,z.b)<.2))continue;par.push([d+.7*dy+15*(j-u.j-1),t,z])}}
    par.sort((a,b)=>a[0]-b[0]);for(const[,t,z]of par){if(ut.has(t)||uz.has(z))continue;ut.add(t);uz.add(z);t.push(z)}
    for(const z of L)if(!uz.has(z))T.push([z])}
  return T.filter(t=>{const f=t[t.length-1],b=f.b;if(t.length<2||n-1-f.j<2||!gente[f.j+1]||!gente[f.j+2])return false; // quadro pulado pela peneira nao prova que a pessoa sumiu
    if(b[0]>96||b[2]>168||b[2]<105||b[3]<195||b[3]>272||b[3]-b[1]<90)return false; // a ultima vez vista foi na coluna da porta, com os pes na altura dela
    if(Math.max(...t.slice(-5,-1).map(z=>cx(z.b)))-cx(b)<16)return false;            // veio do corredor para a esquerda
    return![1,2].some(k=>Q[f.j+k].some(z=>!z.fixa&&Math.abs(cx(z.b)-cx(b))<45&&Math.abs(z.b[3]-b[3])<35))})} // e nao continua ali
function roupaDoCaminho(qs,t){const r=t.slice(-6).filter(z=>z.b[4]>=.5&&z.b[3]-z.b[1]>=100&&z.b[2]-z.b[0]>=42).map(z=>{const m=mede(qs[z.j],z.p);return m&&roupa(m)}).filter(Boolean),j=r.filter(x=>x==='JAPONA').length,q=r.filter(x=>x==='JAPONA?').length;
  return[j>=2||(j&&j+q>=r.length/2)?'JAPONA':!j&&!q&&r.length>=2?'SEM':'DUVIDA',r.join(' ')]}
function roupa(m){if(m.claro>=.45)return'clara';if(m.viva>=.25)return'azul viva';if(m.quente>=.45)return'vermelha';if(m.azul===null||m.escuro<.5)return'outra';if(m.azul>=9||m.jap>=.35)return'JAPONA';if(m.azul>=3.5&&(m.braco===null||m.braco<.25))return'JAPONA?';return'preta'}
async function principal(){const t0=Date.now(),[,,pedido,saida]=process.argv;ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths={mjs:pathToFileURL(path.resolve(IA,'ort-wasm-simd-threaded.mjs')).href};ort.env.wasm.wasmBinary=fs.readFileSync(IA+'ort-wasm-simd-threaded.wasm');
  const s=await ort.InferenceSession.create(fs.readFileSync(IA+'pessoa.onnx'),{executionProviders:['wasm'],graphOptimizationLevel:'all'}),fila=[],R=[];
  let vistos=0,total=0;const roda=async()=>{const l=fila.splice(0,4);if(!l.length)return;vistos+=l.length;const o=await s.run({[s.inputNames[0]]:new ort.Tensor('float32',mosaico(l.map(z=>z.q)),[1,3,N,N])});pessoas(o[s.outputNames[0]],N,l.length).forEach((g,i)=>{l[i].e.gente[l[i].j]=g})};
  const pronto=e=>{if(e.saiu||!e.qs||!e.ver.every((v,j)=>!v||e.gente[j]))return;const n=e.qs.length;e.saiu=entradas(e.gente,n).map(t=>{const f=t[t.length-1].j,[r,l]=roupaDoCaminho(e.qs,t),a=t.slice(-5,-1).sort((x,y)=>area(y.b)*(y.b[3]<270?1:.6)-area(x.b)*(x.b[3]<270?1:.6))[0];return[r,a.j,f,Math.min(n-1,f+2),l]});if(process.env.TATA_GENTE)fs.appendFileSync(process.env.TATA_GENTE,JSON.stringify({hora:e.hora,gente:e.gente})+'\n');e.qs=null};
  for(const l of fs.readFileSync(pedido,'utf8').split(/\r?\n/)){const[hora,arq,col,n]=l.split(',');if(!n)continue;const e={hora,gente:{}};R.push(e);let i;try{i=abre(arq)}catch(x){e.saiu=[];e.erro=1;continue}
    e.qs=[];for(let k=0;k<+n;k++){const x=PASSO*(k%col),y=TOPO+(H+2)*Math.floor(k/col);if(y+H<=i.h+3)e.qs.push(corta(i,x,y))}
    const qs=e.qs;e.ver=peneira(qs);total+=qs.length;for(let j=0;j<qs.length;j++){if(!e.ver[j])continue;fila.push({e,j,q:qs[j]});if(fila.length===4)await roda()}R.slice(-2).forEach(pronto)}
  while(fila.length)await roda();R.forEach(pronto);const S=R.flatMap(e=>e.saiu.map(x=>[e.hora,...x]));fs.writeFileSync(saida,S.map(x=>x.join(',')).join('\r\n')+'\r\n');
  const c={};S.forEach(x=>c[x[1]]=(c[x[1]]||0)+1);console.log(JSON.stringify({tiras:R.length,quadros:total,calculados:vistos,entraram:S.length,...c,erro:R.filter(e=>e.erro).length,levou_s:Math.round((Date.now()-t0)/1e3)}));process.exit(0)}
if(require.main===module)principal().catch(e=>{console.log('ERRO',e.message);process.exit(2)});else module.exports={entradas,mexeu,peneira,roupa,mede,W,H};
