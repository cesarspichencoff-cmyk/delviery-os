// Quem entrou na peixaria, com e sem japona: em cada entrada acha a pessoa que esta na porta e le a COR DO TRONCO (azul-marinho = japona). Sem rosto, sem nome, sem rede: roda inteiro no Lucas-PC.
// Uso (pelo quem_entrou.ps1): node quem_entrou.js <pedido.csv> <saida.csv>
//   pedido: hora,imagem,colunas,quadros,valem    cada imagem tem quadros de 270x281 (os do vigia da porta); valem = quais quadros mostram a ENTRADA, ex. 2-3-4
//   saida:  hora,roupa,azul,x,y,largura,altura   recorte da pessoa dentro da imagem. Quem nao aparece perto da porta sai 'sem figura': nunca vira 'sem japona' por palpite.
// Medido em 23/12 (384 registros de entrada): 8 lidas como japona e as 8 eram (conferidas na imagem).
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
// a japona pendurada ao lado da porta parece gente: e a mesma imagem, no mesmo lugar, em outro quadro da mesma entrada
function parada(qs,j,p){const[x0,y0,x1,y1]=dentro(tronco(p));let menor=1;qs.forEach((c,m)=>{if(m===j)return;let s=0,n=0,d=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const a=(y*W+x)*3;s+=c[a]+c[a+1]+c[a+2];n++;if(Math.max(Math.abs(c[a]-qs[j][a]),Math.abs(c[a+1]-qs[j][a+1]),Math.abs(c[a+2]-qs[j][a+2]))>32)d++}if(n&&s/n/3>=8)menor=Math.min(menor,d/n)});return menor}
const pendurada=b=>b[0]>=76&&b[2]<=146&&b[2]-b[0]<=60&&b[3]<=246; // balancando com a porta: estreita, no cabide, e a barra nao chega ao chao (quem esta em pe ali pisa em 250 ou mais)
// quem encosta na porta (mao, corpo ou caixa na coluna da porta); vale mais quem tem os pes na altura dela
function escolhe(qs,gente,vale){const c=[];for(const j of vale)for(const p of gente[j]||[]){const b=p.b;if(b[4]<.35)continue;
    const mao=[p.k[9],p.k[10]].some(m=>m[2]>.35&&m[0]<118&&m[1]>90&&m[1]<235),perto=b[0]<=112&&b[3]>=200;if(!mao&&!perto)continue;const m=mede(qs[j],p);if(!m)continue;
    if(/JAPONA|preta/.test(roupa(m))&&(pendurada(b)||(b[0]>=85&&b[2]<=146&&b[2]-b[0]<=52&&parada(qs,j,p)<.3)))continue;const pes=b[0]<=112&&b[3]>=205&&b[3]<=264;c.push({nota:b[0]+.35*(b[2]-b[0])-(pes?35:perto?10:0)-10*b[4],j,p,m})}
  c.sort((a,b)=>a.nota-b.nota);const e=c[0];
  // quem tira a japona do cabide e veste ali mesmo, na porta: vale o quadro seguinte, ja vestido (de corpo inteiro, para nao confundir com a do cabide)
  return e&&roupa(e.m)!=='JAPONA'&&c.find(z=>z.j>e.j&&z.p.b[4]>=.6&&z.p.b[2]-z.p.b[0]>=55&&z.p.b[3]>=205&&roupa(z.m)==='JAPONA')||e}
function roupa(m){if(m.claro>=.45)return'clara';if(m.viva>=.25)return'azul viva';if(m.quente>=.45)return'vermelha';if(m.azul===null||m.escuro<.5)return'outra';if(m.azul>=9||m.jap>=.35)return'JAPONA';if(m.azul>=3.5&&(m.braco===null||m.braco<.25))return'JAPONA?';return'preta'}
async function principal(){const t0=Date.now(),[,,pedido,saida]=process.argv;ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths={mjs:pathToFileURL(path.resolve(IA,'ort-wasm-simd-threaded.mjs')).href};ort.env.wasm.wasmBinary=fs.readFileSync(IA+'ort-wasm-simd-threaded.wasm');
  const s=await ort.InferenceSession.create(fs.readFileSync(IA+'pessoa.onnx'),{executionProviders:['wasm'],graphOptimizationLevel:'all'}),fila=[],R=[];
  const roda=async()=>{const l=fila.splice(0,4);if(!l.length)return;const o=await s.run({[s.inputNames[0]]:new ort.Tensor('float32',mosaico(l.map(z=>z.q)),[1,3,N,N])});pessoas(o[s.outputNames[0]],N,l.length).forEach((g,i)=>{l[i].e.gente[l[i].j]=g})};
  // recorte em pe, com folga, sempre na mesma proporcao (88 x 150)
  const recorte=(b,[x,y])=>{const h=Math.min(H,Math.max(b[3]-b[1],110)*1.12),w=h*88/150,x0=Math.max(0,Math.min(W-w,(b[0]+b[2])/2-w/2)),y0=Math.max(0,Math.min(H-h,b[1]-.05*h));return[x+x0,y+y0,w,h].map(Math.round)};
  const pronto=e=>{if(e.saiu||!e.qs||!e.vale.every(j=>e.gente[j]))return;const c=escolhe(e.qs,e.gente,e.vale);e.saiu=c?[roupa(c.m),c.m.azul===null?'':Math.round(c.m.azul),...recorte(c.p.b,e.pos[c.j])]:['sem figura'];if(process.env.TATA_GENTE)fs.appendFileSync(process.env.TATA_GENTE,JSON.stringify({hora:e.hora,vale:e.vale,gente:e.gente})+'\n');e.qs=null};
  for(const l of fs.readFileSync(pedido,'utf8').split(/\r?\n/)){const[hora,arq,col,n,vale]=l.split(',');if(!vale)continue;const e={hora,vale:vale.split('-').map(Number),pos:Array.from({length:+n},(_,i)=>[PASSO*(i%col),TOPO+(H+2)*Math.floor(i/col)]),gente:{}};R.push(e);
    let i;try{i=abre(arq)}catch(x){e.saiu=['sem figura'];continue}e.pos=e.pos.filter(([x,y])=>x+W<=i.w&&y+H<=i.h+3);e.vale=e.vale.filter(j=>j<e.pos.length);e.qs=e.pos.map(([x,y])=>corta(i,x,y));if(!e.vale.length){e.saiu=['sem figura'];continue}
    for(const j of e.vale){fila.push({e,j,q:e.qs[j]});if(fila.length===4)await roda()}R.slice(-3).forEach(pronto)}
  while(fila.length)await roda();R.forEach(pronto);fs.writeFileSync(saida,R.map(e=>[e.hora,...e.saiu].join(',')).join('\r\n')+'\r\n');
  const c={};R.forEach(e=>c[e.saiu[0]]=(c[e.saiu[0]]||0)+1);console.log(JSON.stringify({entradas:R.length,...c,levou_s:Math.round((Date.now()-t0)/1e3)}));process.exit(0)}
if(require.main===module)principal().catch(e=>{console.log('ERRO',e.message);process.exit(2)});else module.exports={escolhe,roupa,mede,pendurada,W,H};
