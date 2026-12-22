// Entradas/saidas da peixaria pelo RASTRO (rastro_b16.ps1), cruzadas com a japona (sentido_*.csv). HIPOTESE ate ter teste rotulado.
// Regra (Cesar, 22/12): quem anda no corredor e some a esquerda, na zona da porta, entrou. Quem aparece ali vindo do nada, saiu.
// Uso: node rastro_eventos.js <rastro.csv> [--sentido=<sentido.csv>] [--porta=5,1,8,9] [--corredor=5,0,14,12] [--tudo] [--mapa]
//   porta/corredor = col0,lin0,col1,lin1 em zonas de ~10 px (22x13). Porta = retangulo A, confirmado por Cesar em 22/12; os limites finos dependem do teste.
// Existe MAIS DE UMA japona (Cesar, 22/12): japona da porta no lugar NAO prova entrada sem japona. Por isso sai tambem a cor da pessoa
//   (azul = B-R dos pontos em movimento), na ida e na volta. Sem limite definido ate o teste rotular com e sem japona.
const fs=require('fs');const a=process.argv.slice(2);const arq=a.find(x=>!x.startsWith('--'));
const op=(k,d)=>{const m=a.find(x=>x.startsWith('--'+k+'='));return m?m.slice(k.length+3):d};const cx=(k,d)=>op(k,d).split(',').map(Number);
const P=cx('porta','5,1,8,9'),C=cx('corredor','5,0,14,12'),GAP=+op('gap','2'),QUIETO=+op('quieto','3'),DVR=+op('relogioDvr','206');
const ZC=22,dentro=(z,b)=>{const c=z%ZC,l=(z/ZC)|0;return c>=b[0]&&c<=b[2]&&l>=b[1]&&l<=b[3]};
const T=s=>new Date(s).getTime()/1000,hms=t=>new Date(t*1000).toTimeString().slice(0,8);
const L=fs.readFileSync(arq,'utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(','));
// maior grupo ligado de zonas em movimento dentro do corredor = a pessoa; posicao = centro ponderado
function pessoa(mot){const M=mot.split('|').filter(Boolean).map(x=>x.split(':').map(Number)).filter(([i])=>dentro(i,C)),cor=new Map(M.map(x=>[x[0],x[2]]));const z=new Map(M.map(x=>[x[0],x[1]]));let melhor=null;
  while(z.size){const [k]=z.keys();const g=[],f=[k];const peso=new Map();peso.set(k,z.get(k));z.delete(k);
    while(f.length){const q=f.pop();g.push(q);for(const dl of[-1,0,1])for(const dc of[-1,0,1]){const c=q%ZC+dc,n=q+dl*ZC+dc;if(c<0||c>=ZC)continue;if(z.has(n)){peso.set(n,z.get(n));z.delete(n);f.push(n)}}}
    const s=[...peso.values()].reduce((x,y)=>x+y,0);if(!melhor||s>melhor.s){let X=0,Y=0,A=0;for(const[i,v]of peso){X+=(i%ZC)*v;Y+=((i/ZC)|0)*v;A+=cor.get(i)*v}melhor={s,n:g.length,x:X/s,y:Y/s,az:A/s}}}
  return melhor&&melhor.n>=2?melhor:null}
const tr=[];let cur=null;const buracos=[],quietos=[];let nr=0;
for(const f of L){const t=T(f[0]);if(f[2]!=='ok'){buracos.push(t);cur=null;continue}
  if(f[1]==='q'){const novo=f[7]?f[7].split('|').map(Number):[];quietos.push({t,novo,luz:f[8]!==undefined&&f[8]!==''?f[8]+'r'+nr:(novo.length>150?'acesa':'apagada')});if(+f[5])nr++}
  if(f[1]!=='m'||+f[3]>100)continue;const p=pessoa(f[6]);if(!p)continue;
  if(cur&&t-cur.f<=GAP){cur.p.push({t,...p});cur.f=t}else{cur={i:t,f:t,p:[{t,...p}]};tr.push(cur)}}
// corredor vazio de cada estado de luz: zonas 'novas' em mais da metade das leituras quietas. Parado na porta = diferente DESSE vazio.
const vazio={};for(const q of quietos){const v=vazio[q.luz]||(vazio[q.luz]={n:0,z:Array(286).fill(0)});v.n++;q.novo.forEach(z=>v.z[z]++)}
const presenca=q=>{const v=vazio[q.luz],s=new Set(q.novo);let n=0;for(let z=0;z<286;z++)if(dentro(z,P)&&s.has(z)!==(v.z[z]>v.n/2))n++;return n};
const na=p=>p.x>=P[0]&&p.x<=P[2]+.5&&p.y>=P[1]&&p.y<=P[3];
if(a.includes('--mapa')){const g=k=>{const m=Array(286).fill(0);for(const r of tr){if(r.p.length<4)continue;const q=k(r);m[Math.round(q.y)*ZC+Math.round(q.x)]++}for(let l=0;l<13;l++)console.log('  '+m.slice(l*ZC,l*ZC+ZC).map(v=>v?String(v).padStart(4):'   .').join(''))};
  console.log('onde os rastros COMECAM');g(r=>r.p[0]);console.log('onde os rastros TERMINAM');g(r=>r.p[r.p.length-1]);}
// japona: so afirma com luz normal (rotulos: no lugar lum~65 azul~+21; fora lum~115). Luz baixa/modo noturno = nao da para dizer.
let J=[];if(op('sentido')){const S=fs.readFileSync(op('sentido'),'utf8').trim().split(/\r?\n/),H=S[0].split(','),il=H.indexOf('lum'),ia=H.indexOf('azul');
  J=S.slice(1).map(l=>l.split(',')).filter(f=>f[1]==='B16_japona'&&f[2]==='ok'&&+f[4]<=4).map(f=>({t:T(f[0]),e:+f[il]>=95?'fora':(+f[il]>=50&&+f[il]<=90&&+f[ia]>=14?'no_lugar':'?')}))}
function japona(t0,t1){const v=J.filter(j=>j.t>=t0&&j.t<=t1);if(v.length<2)return 'japona: sem leitura';const n=e=>v.filter(j=>j.e===e).length;
  if(n('no_lugar')>=.8*v.length)return 'japona da porta NAO saiu (pode estar com outra: ver o video)';if(n('fora')>=.5*v.length)return 'japona da porta saiu';return 'japona: nao da para dizer (luz)'}
const med=v=>{v=v.filter(x=>!isNaN(x)).sort((x,y)=>x-y);return v.length?Math.round(v[v.length>>1]):null};
const cor=(r,t0,t1)=>med(r.p.filter(p=>p.t>=t0&&p.t<=t1).map(p=>p.az));
const ev=[];
for(let i=0;i<tr.length;i++){const r=tr[i],prox=tr[i+1],ant=tr[i-1];if(r.p.length<4)continue;
  const ult=r.p.slice(-3),pri=r.p.slice(0,3),forai=pri.filter(p=>!na(p)).length>=2,foraf=ult.filter(p=>!na(p)).length>=2;
  if(buracos.some(b=>b>r.f-1&&b<r.f+QUIETO+3))continue;
  if(!foraf&&(!prox||prox.i-r.f>=QUIETO)&&r.p.some(p=>!na(p))&&forai){
    // parou de mexer na porta: sumiu, ou ficou parado ali? parado continua "novo" em relacao ao fundo
    const q=quietos.find(q=>q.t>r.f+.5&&q.t<r.f+8);const nv=q?presenca(q):null;
    ev.push({t:r.f,k:nv===null?'sumiu_sem_conferir':nv>=8?'parado_na_porta':'ENTROU',az:cor(r,r.f-3,r.f)})}
  else if(!pri.every(p=>!na(p))&&!forai&&foraf&&(!ant||r.i-ant.f>=QUIETO))ev.push({t:r.i,k:'SAIU',az:cor(r,r.i,r.i+3)})}
let n=0;console.log(`rastros ${tr.filter(r=>r.p.length>=4).length} | porta ${P} corredor ${C} | HIPOTESE sem teste rotulado: nao usar para advertir`);
for(let i=0;i<ev.length;i++){const e=ev[i];if(e.k!=='ENTROU'&&!a.includes('--tudo'))continue;
  let s=ev.slice(i+1).find(x=>x.k==='SAIU'||x.k==='ENTROU');if(s&&s.k!=='SAIU')s=null;const fim=s&&s.t-e.t<3600?s.t:null;if(e.k==='ENTROU')n++;
  console.log(`${hms(e.t)}  ${e.k}${e.k==='ENTROU'?`  ${fim?'ficou '+Math.round(fim-e.t)+' s':'tempo nao medido (saida nao vista ou mais de uma pessoa)'}  | cor azul ida ${e.az??'?'} volta ${fim?s.az??'?':'?'} | ${japona(e.t+3,fim?Math.max(fim-2,e.t+14):e.t+30)}`:''}  -> video DVR-B Canal16 ~${hms(e.t+DVR)}`)}
console.log('entradas:',n);
