// node regra_camera_teste.js            casos sinteticos
// node regra_camera_teste.js <pasta>    repassa os guarda_*.csv reais e diz quantos avisos teriam saido
const R=require('./regra_camera.js'),fs=require('fs'),m=x=>x*6e4;let av=[];
const nova=()=>{av=[];return R({nome:(d,c)=>c===15?undefined:'cam'+c,aviso:t=>av.push(t),semEscuro:new Set(['B3'])})};
if(process.argv[2]){const d=process.argv[2],n=[],r=R({nome:(d,c)=>`${d}${c}`,aviso:t=>n.push(t),semEscuro:new Set(['B3'])});let ult=0;
  for(const f of fs.readdirSync(d).filter(f=>/^guarda_\d{8}\.csv$/.test(f)).sort())for(const l of fs.readFileSync(d+'/'+f,'utf8').split(/\r?\n/)){const p=l.split(',');if(p.length<5)continue;const t=Date.parse(p[0]);if(!t)continue;
    if(ult&&t-ult>m(20)){r.dvr(ult,'A',false);r.dvr(ult,'B',false);r.dvr(t,'A',true);r.dvr(t,'B',true)}else for(let x=ult+3e4;ult&&x<t;x+=3e4)r.tique(x);ult=t;const a=n.length;r.ev(t,p[1],+p[2],p[3],p[4]);r.tique(t);if(n.length>a)console.log(p[0],n[n.length-1])}
  console.log(n.length+' avisos no periodo');process.exit(0)}
let ruim=0;const ok=(q,c)=>{console.log((c?'ok  ':'FALHOU ')+q);if(!c)ruim++};
let r=nova();r.ev(0,'A',4,'VideoLoss','Start');r.tique(m(9));ok('9 min sem sinal: nada',av.length===0);r.tique(m(10));ok('10 min sem sinal: 1 aviso',av.length===1);r.tique(m(60));ok('nao repete',av.length===1);
r=nova();for(let i=0;i<30;i++){r.ev(m(i),'A',4,'VideoBlind','Start');r.ev(m(i)+2e4,'A',4,'VideoBlind','Stop');r.tique(m(i)+3e4)}ok('piscando: nada',av.length===0);
r=nova();r.ev(0,'B',3,'VideoBlind','Start');r.tique(m(60));ok('camera que escurece todo dia: nada',av.length===0);r.ev(m(60),'B',3,'VideoLoss','Start');r.tique(m(71));ok('a mesma, sem sinal: avisa',av.length===1);
const H=h=>new Date(2000,0,1,h).getTime(),gente=(t,...c)=>c.forEach(x=>r.ev(t,'B',x,'SmartMotionHuman','Start'));
r=nova();r.ev(H(0),'A',6,'VideoBlind','Start');gente(H(0)+m(9),9,10);r.tique(H(0)+m(11));ok('luz apagada a meia-noite: nada',av.length===0);
r=nova();r.ev(H(14),'A',6,'VideoBlind','Start');gente(H(14)+m(9),9);r.tique(H(14)+m(11));ok('escura de dia, gente em 1 camera so: nada',av.length===0);gente(H(14)+m(11),10);r.tique(H(14)+m(12));ok('escura de dia com a loja cheia: avisa',av.length===1);
r=nova();r.ev(0,'A',15,'VideoLoss','Start');r.tique(m(60));ok('canal sem camera: nada',av.length===0);
r=nova();r.ev(0,'B',16,'StorageFailure','Start');ok('disco: na hora',av.length===1);
r=nova();r.ev(0,'A',4,'VideoLoss','Start');r.dvr(m(5),'A',false);r.dvr(m(8),'A',true);r.tique(m(30));ok('gravador reiniciou no meio: nada',av.length===0);
r=nova();r.dvr(0,'A',false);r.dvr(0,'B',false);r.tique(m(14));ok('rede caiu 14 min: nada',av.length===0);r.tique(m(15));r.tique(m(99));ok('rede caiu 15 min: 1 aviso para os dois',av.length===1&&/dois/.test(av[0]));
r=nova();r.ev(0,'A',4,'VideoLoss','Start');r.tique(m(10));r.ev(m(20),'A',4,'VideoLoss','Stop');r.ev(m(1500),'A',4,'VideoLoss','Start');r.tique(m(1510));ok('no dia seguinte avisa de novo',av.length===2);
process.exit(ruim?1:0);
