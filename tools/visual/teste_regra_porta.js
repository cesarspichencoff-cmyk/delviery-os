// Teste da regra da porta da peixaria (copia, em JavaScript, da classe Porta do porta_dav.ps1): roda um dia de medidas em segundos, sem video e sem o vigia.
// Mudou a regra no porta_dav.ps1? Mude aqui igual, rode nas quatro amostras e so depois passe para o vigia. As amostras ficam em C:\TATA_Visual\provas\amostras_porta (so numeros).
// Uso: node teste_regra_porta.js <medidas.txt> [lista de referencia] [passo]     imprime o que muda contra a referencia e o que muda quando o bloco de 2 min comeca em outro segundo, como ao vivo
//      node teste_regra_porta.js <medidas.txt> --lista                           imprime a lista (hora inicial, hora final, letras) para virar referencia
const fs=require('fs');const arq=process.argv[2],ref=process.argv[3]||'',passo=+process.argv[4]||10,T0=Date.now();
const F=[];for(const l of fs.readFileSync(arq,'utf8').split(/\r?\n/)){const c=l.split(';');if(c.length<4||!c[2].includes(','))continue;const [h,m,s]=c[1].split(':').map(Number);F.push({t:h*3600+m*60+s,h:c[1].replace(/:/g,''),v:c[2].split(',').map(Number)})}
for(let i=1,d=0;i<F.length;i++){F[i].t+=d;if(F[i].t<F[i-1].t-43200){d+=86400;F[i].t+=86400}}
const Raz=v=>{const p=Math.max(1,v[6]);return [v[1]/p,v[2]/p,v[3]/p,v[4]/p,v[6]]},Igual=(a,b)=>Math.abs(a[0]-b[0])<.03&&Math.abs(a[1]-b[1])<.03&&Math.abs(a[4]/b[4]-1)<.05;
const Luz=v=>v[7]<30?1:v[7]>=95?2:0,Troc=v=>{const c=v[7];return (c>=20&&c<40)||(c>=95&&c<120)||c>=160};
for(const f of F){f.q=Raz(f.v);f.st=Luz(f.v)}
class Fx{constructor(l){this.q=[];this.s=[];for(const x of l)this.add(x)}pos(x){let a=0,b=this.s.length;while(a<b){const m=(a+b)>>1;if(this.s[m]<x)a=m+1;else b=m}return a}add(x){this.q.push(x);this.s.splice(this.pos(x),0,x);if(this.q.length>150){const y=this.q.shift();this.s.splice(this.pos(y),1)}}med(){return this.s[this.s.length>>1]}}
function corre(desl,bloco=120){const Bs=[null,null,null],Ini=[null,null,null];let Fo=[],uL=-99,uS=-1,parada=0,apr=0;
 const Troca=(st,l)=>{Bs[st]=[0,1,2,3,4].map(i=>new Fx(l.map(x=>x[i])))};
 const Letra=(q,B)=>{if(q[4]<60)return 'L';const k=[0,1,2,3,4].map(x=>q[x]/B[x].med()),mi=Math.min(k[1],k[2],k[3]),cl=Math.abs(k[4]-1);if(k[0]>=1.10&&mi<0.75&&cl<=0.25)return 'F';if(cl>0.12||mi>1.10)return 'L';if(k[0]>=1.10&&mi<0.85)return 'F';if(k[0]>=1.22||(k[0]>=1.18&&k[1]>=1.09))return 'S';if(Math.min(k[0],k[1])<=0.62)return 'E';return k[0]<0.72||mi<0.80?'M':''};
 const Confere=(st,q,i,j)=>{if(j-i-1<2)return;const l=[q];let erra=Letra(q,Bs[st])!=='';for(let x=i+1;x<=i+2;x++){const y=F[x].q;if(F[x].st!==st||y[4]<60||!Igual(q,y))return;if(Letra(y,Bs[st])!=='')erra=true;l.push(y)}if(q[4]>=60&&erra){Troca(st,l);apr++}};
 const Olha=(i,j)=>{const f=F[i],q=f.q,st=f.st,seg=f.t;if(st!==uS){if(uS>=0){uL=seg;if(parada>=2&&Bs[st])Confere(st,q,i,j)}uS=st;Fo=[]}const B=Bs[st];if(!B)return '';
  let m=Letra(q,B);if((m==='S'||m==='M')&&Troc(f.v))m='L';if(m==='L')uL=seg;if(m==='M'&&seg-uL>=0&&seg-uL<=12)m='L';if(m==='')parada++;else if(m!=='L')parada=0;
  if(m===''){for(let x=0;x<5;x++)B[x].add(q[x]);Fo=[];return m}
  if(q[4]<60||(Fo.length&&!Igual(Fo[0],q)))Fo=[];if(q[4]>=60)Fo.push(q);if(Fo.length>=(m==='E'||m==='F'?300:30)){Troca(st,Fo);Fo=[]}return m};
 const out=[];let g=null,i=0;while(i<F.length){const b=Math.floor((F[i].t-desl)/bloco);let j=i;while(j<F.length&&Math.floor((F[j].t-desl)/bloco)===b)j++;
  for(let x=i;x<j;x++){const f=F[x];if(Bs[f.st])continue;const l=Ini[f.st]=Ini[f.st]||[];if(f.v[6]<60||(l.length&&!Igual(l[0],f.q)))l.length=0;if(f.v[6]>=60)l.push(f.q);if(l.length>=8)Troca(f.st,l.slice())}
  for(let x=i;x<j;x++){const m=Olha(x,j);if(!m||m==='L')continue;const f=F[x];if(!g||f.t-g.fim>8){g={h:f.h,ini:f.t,q:''};out.push(g)}g.fim=f.t;g.fh=f.h;g.q+=m}i=j}
 return {out,apr}}
const cur=q=>q.replace(/(.)\1{11,}/g,(m,c)=>c+'x'+m.length),bate=(a,l)=>l.some(x=>x.ini<=a.fim+8&&x.fim>=a.ini-8);
const inteiro=corre(0,1e9),I=inteiro.out.map(g=>g.h+' '+g.fh+' '+g.q);
if(ref==='--lista'){console.log(I.join('\n'));process.exit(0)}
console.log(arq.split(/[\\/]/).pop(),'quadros',F.length,'| passagens',I.length,'| reaprendeu a luz',inteiro.apr,'vezes');
if(ref){const R=fs.readFileSync(ref,'utf8').split(/\r?\n/).filter(Boolean);console.log('some:',R.filter(x=>!I.includes(x)).map(cur).join(' | ')||'nada');console.log('aparece:',I.filter(x=>!R.includes(x)).map(cur).join(' | ')||'nada')}
let n=0,ap=0,so=0;const quem={},some={};for(let d=0;d<120;d+=passo){const r=corre(d);n++;for(const g of r.out)if(!bate(g,inteiro.out)){ap++;quem[g.h]=(quem[g.h]||0)+1}for(const g of inteiro.out)if(!bate(g,r.out)){so++;some[g.h]=(some[g.h]||0)+1}}
console.log('em',n,'comecos de bloco: a mais',ap,JSON.stringify(quem),'| a menos',so,JSON.stringify(some),'| levou',((Date.now()-T0)/1000).toFixed(1),'s');
