// Mao repetida perto da boca, ou mao que vai a cintura/bolso logo depois de mexer na prateleira: separa os momentos do dia que valem ser OLHADOS por uma pessoa. Nao diz que alguem errou.
// Uso (pelo momentos_suspeitos.ps1): node momentos_suspeitos.js <lista.csv> <saida.csv> [max]
//   lista: jpg,largura,altura,colunas,topo,hora1;hora2;...   (folhas de quadros-chave, 1 a cada ~2 s, de um pedaco da imagem)
//   saida: tipo,hora,nota,jpg:indice jpg:indice ...          um momento por linha, do mais forte para o mais fraco, com ate 6 quadros; x,y,lado do recorte no fim
// Medido em 23/12 na A6: 36 momentos em 5h20 e NENHUM era alguem comendo. Serve para reduzir 15 h de video a uma folha; quem decide e uma pessoa.
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url'),IA=process.env.TATA_IA||'C:/TATA_Visual/ia/',ort=require(IA+'ort.wasm.min.js'),lerJpg=require(IA+'jpeg_ler.js'),N=640;
const abre=f=>{const i=lerJpg(fs.readFileSync(f),{useTArray:true,formatAsRGBA:false,maxMemoryUsageInMB:1200,maxResolutionInMP:200});return{w:i.width,h:i.height,d:i.data}};
const area=b=>(b[2]-b[0])*(b[3]-b[1]),iou=(a,b)=>{const w=Math.min(a[2],b[2])-Math.max(a[0],b[0]),h=Math.min(a[3],b[3])-Math.max(a[1],b[1]);return w>0&&h>0?w*h/(area(a)+area(b)-w*h):0};
function mos(im,cels,W,H){const t=new Float32Array(3*N*N).fill(114/255),e=Math.min(1,320/W,320/H),w=Math.floor(W*e),h=Math.floor(H*e);cels.forEach(([x0,y0],n)=>{const ox=(n%2)*320+((320-w)>>1),oy=(n>>1)*320+((320-h)>>1);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const sx=x0+Math.floor(x/e),sy=y0+Math.floor(y/e);if(sx>=im.w||sy>=im.h)continue;const a=(sy*im.w+sx)*3,b=(oy+y)*N+ox+x;t[b]=im.d[a]/255;t[b+N*N]=im.d[a+1]/255;t[b+2*N*N]=im.d[a+2]/255}});return{t,e,w,h}}
function gente(o,qtd,{e,w,h}){const m=o.dims[2],d=o.data,c=[];for(let i=0;i<m;i++){const s=d[4*m+i];if(s<.5)continue;const x=d[i],y=d[m+i],a=d[2*m+i],b=d[3*m+i];c.push({b:[x-a/2,y-b/2,x+a/2,y+b/2,s],k:Array.from({length:17},(_,j)=>[d[(5+3*j)*m+i],d[(6+3*j)*m+i],d[(7+3*j)*m+i]])})}
  c.sort((a,b)=>b.b[4]-a.b[4]);const f=[];for(const z of c)if(!f.some(y=>iou(y.b,z.b)>.6))f.push(z);const r=Array.from({length:qtd},()=>[]);
  for(const z of f){const q=Math.floor((z.b[1]+z.b[3])/2/320)*2+Math.floor((z.b[0]+z.b[2])/2/320);if(!(q>=0&&q<qtd))continue;const ox=(q%2)*320+((320-w)>>1),oy=(q>>1)*320+((320-h)>>1),X=v=>(v-ox)/e,Y=v=>(v-oy)/e;r[q].push({b:[X(z.b[0]),Y(z.b[1]),X(z.b[2]),Y(z.b[3]),z.b[4]],k:z.k.map(p=>[X(p[0]),Y(p[1]),p[2]])})}return r}
const D=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),v=(p,m=.5)=>p[2]>m;
// distancias em larguras de ombro: mao ate a boca e mao ate o quadril; e se a outra hora a mao estava esticada para longe do corpo
function mede({k}){const e=[];if(v(k[5],.4)&&v(k[6],.4))e.push(D(k[5],k[6]));for(const[a,b]of[[5,7],[6,8],[7,9],[8,10]])if(v(k[a],.4)&&v(k[b],.4))e.push(1.1*D(k[a],k[b]));if(!e.length)return null;const esc=Math.max(...e),r={esc,boca:9,quadril:9,longe:0};
  for(const[o,c,p,q]of[[5,7,9,11],[6,8,10,12]]){if(!v(k[p]))continue;let[x,y]=k[p],sobe=0;if(v(k[c],.4)){x+=.3*(k[p][0]-k[c][0]);y+=.3*(k[p][1]-k[c][1]);sobe=(k[c][1]-k[p][1])/Math.max(1,D(k[c],k[p]))}
    if(v(k[0])&&sobe>.5)r.boca=Math.min(r.boca,Math.hypot(x-k[0][0],y-k[0][1])/esc);if(v(k[q]))r.quadril=Math.min(r.quadril,Math.hypot(x-k[q][0],y-k[q][1])/esc);if(v(k[o]))r.longe=Math.max(r.longe,D(k[o],k[p])/esc)}return r}
const seg=t=>{const[h,m,s]=t.split(':').map(Number);return(h<3?h+24:h)*3600+m*60+s};
// junta as leituras em momentos: boca = 3 ou mais quadros em ate 20 s um do outro; bolso = mao esticada na prateleira e, em ate 6 s, no quadril por 2 quadros
function momentos(L){const M=[];let g=[];const fecha=()=>{const n=new Set(g.map(a=>a.t)).size;if(n>=3)M.push({tipo:'boca',nota:n+(.4-Math.min(...g.map(a=>a.m.boca)))*5,q:g});g=[]};
  for(const a of L)if(a.m.boca<.4){if(g.length&&seg(a.t)-seg(g[g.length-1].t)>20)fecha();g.push(a)}fecha();
  for(let i=0;i<L.length;i++){const a=L[i];if(a.m.longe<1.7||a.m.quadril<.6)continue;const p=L.slice(i+1,i+12).filter(b=>{const d=seg(b.t)-seg(a.t);return d>0&&d<=6&&b.m.quadril<.28&&b.m.longe<1.5&&Math.abs(b.p.b[0]-a.p.b[0])<a.m.esc*3});if(new Set(p.map(b=>b.t)).size<2)continue;const u=M.find(z=>z.tipo==='bolso'&&Math.abs(seg(z.q[0].t)-seg(a.t))<30);if(!u)M.push({tipo:'bolso',nota:2+(.28-Math.min(...p.map(b=>b.m.quadril)))*8,q:[a,...p]})}
  return M.sort((a,b)=>b.nota-a.nota)}
async function principal(){const t0=Date.now(),[,,lista,saida,max]=process.argv;ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths={mjs:pathToFileURL(path.resolve(IA,'ort-wasm-simd-threaded.mjs')).href};ort.env.wasm.wasmBinary=fs.readFileSync(IA+'ort-wasm-simd-threaded.wasm');
  const s=await ort.InferenceSession.create(fs.readFileSync(IA+'pessoa.onnx'),{executionProviders:['wasm'],graphOptimizationLevel:'all'}),L=[];let nq=0;
  for(const l of fs.readFileSync(lista,'utf8').split(/\r?\n/).filter(Boolean)){const[arq,W,H,col,topo,hs]=l.split(',');let im;try{im=abre(arq)}catch(x){console.log('sem imagem',arq,x.message);continue}const T=hs.split(';');
    for(let i=0;i<T.length;i+=4){const cs=T.slice(i,i+4).map((_,j)=>[((i+j)%col)*(+W+2),+topo+Math.floor((i+j)/col)*(+H+2)]),M=mos(im,cs,+W,+H),o=await s.run({[s.inputNames[0]]:new ort.Tensor('float32',M.t,[1,3,N,N])});
      gente(o[s.outputNames[0]],cs.length,M).forEach((g,j)=>{nq++;for(const p of g){if(p.b[3]-p.b[1]<60)continue;const m=mede(p);if(m)L.push({t:T[i+j],arq,i:i+j,p,m})}})}}
  const M=momentos(L).slice(0,+max||30);fs.writeFileSync(saida,M.map(z=>{const u=[...new Map(z.q.map(a=>[a.t,a])).values()],passo=Math.max(1,u.length/6),q=u.filter((_,i)=>Math.floor(i/passo)!==Math.floor((i-1)/passo)).slice(0,6),b=z.q.map(a=>a.p.b),x0=Math.min(...b.map(c=>c[0])),y0=Math.min(...b.map(c=>c[1])),x1=Math.max(...b.map(c=>c[2])),y1=Math.max(...b.map(c=>c[3]));
    return[z.tipo,z.q[0].t,z.nota.toFixed(1),q.map(a=>`${a.arq}|${a.i}|${a.t}`).join(' '),[x0,y0,x1-x0,y1-y0].map(Math.round).join(' ')].join(',')}).join('\r\n')+'\r\n');
  console.log(JSON.stringify({quadros:nq,leituras:L.length,momentos:M.length,levou_s:Math.round((Date.now()-t0)/1e3)}));process.exit(0)}
if(require.main===module)principal().catch(e=>{console.log('ERRO',e.stack);process.exit(2)});else module.exports={momentos,mede};
