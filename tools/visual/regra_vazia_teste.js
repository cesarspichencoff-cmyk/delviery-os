// Prova da regra_vazia.js com eventos SINTETICOS (nenhum dado real). Uso: node regra_vazia_teste.js
const criar=require('./regra_vazia.js'),N={A:{4:'estoque',7:'cozinha quente'},B:{8:'pátio',10:'caixa',11:'grade'}};let falhas=0;
const T=(s,dia)=>new Date(`2026-12-${dia||(s<'12'?23:22)}T${s}:00`).getTime();
function noite(eventos,ate='06:30',ini='22:00',ligado=()=>true){const L=[],P=[];let t=T(ini);const h=()=>new Date(t).toTimeString().slice(0,5);
  const r=criar({nome:(d,c)=>N[d]&&N[d][c],fora:new Set(['B11','B8']),log:m=>L.push(h()+' '+m),aviso:m=>P.push(h()+' '+m),agora:t});
  const E=eventos.map(([s,...e])=>[T(s.slice(0,5))+(+(s.slice(6)||0))*1e3,...e]).sort((a,b)=>a[0]-b[0]);
  for(;t<=T(ate);t+=5e3){while(E.length&&E[0][0]<=t){const [q,...e]=E.shift();r.ev(q,...e)}if(t%3e4===0)r.tique(t,ligado(h()))}return{L,P}}
const ok=(n,c,x)=>{console.log((c?'ok   ':'FALHA')+' '+n+(c?'':' -> '+JSON.stringify(x)));if(!c)falhas++};
const H='SmartMotionHuman',M='VideoMotion',gente=(a,z,d,c)=>[[a,d,c,H,'Start'],[z,d,c,H,'Stop']];
let r=noite([...gente('22:10','00:23','B',10)]);ok('fecha 20 min depois da ultima pessoa',r.L.length===1&&/^00:4[34] fechou: ultimo movimento interno as 00:23/.test(r.L[0])&&!r.P.length,r);
r=noite([...gente('22:10','00:23','B',10),...gente('03:12','03:13','A',4),...gente('03:12:40','03:14','A',7),...gente('03:13','03:15','B',10)]);
ok('pessoa as 03:12: aviso em 15 a 30 s',r.P[0]==='03:12 estoque, 03:12',r.P);ok('cameras seguintes viram 1 aviso so',r.P.length===2&&/^03:14 também: cozinha quente 03:12, caixa 03:13$/.test(r.P[1]),r.P);
r=noite([...gente('22:10','00:23','B',10),...gente('02:00','02:01','A',4),...gente('02:05','02:06','A',4),...gente('02:10','02:11','A',4)]);ok('mesma camera repetindo nao repete aviso',r.P.length===1,r.P);
r=noite([...gente('22:10','00:23','B',10),...gente('02:00','02:01','A',4),...gente('04:00','04:01','A',4)]);ok('outro episodio, 2 h depois, avisa de novo',r.P.length===2,r.P);
r=noite([...gente('22:10','00:23','B',10),...gente('03:00','03:01','B',11),...gente('03:02','03:03','B',8)]);ok('camera de rua ou vidro nao avisa, so registra',!r.P.length&&r.L.filter(x=>/sem aviso/.test(x)).length===2,r);
r=noite([...gente('22:10','00:23','B',10),...gente('06:05','06:06','A',4),...gente('06:09','06:10','A',7)]);ok('06:05 e 06:09 em duas cameras e abertura, sem aviso',!r.P.length&&/^06:09 abriu/.test(r.L[2]),r);
r=noite([...gente('22:10','00:23','B',10),...gente('06:20','06:21','A',4),...gente('06:23','06:24','A',4),...gente('07:12','07:13','A',4)],'10:59');ok('mesma camera repetindo de manha nao abre a loja',!r.P.length&&!r.L.some(x=>/abriu:/.test(x)),r);
r=noite([...gente('22:10','00:23','B',10),...gente('06:20','06:21','A',4)],'11:59');ok('passou das 11:00 sem ninguem: segue fechada',!r.P.length&&!r.L.some(x=>/abriu:/.test(x)),r);
{const L=[],P=[],t0=T('11:30'),c=criar({nome:(d,c)=>N[d]&&N[d][c],fora:new Set(['B11']),log:m=>L.push(m),aviso:m=>P.push(m),agora:t0,jaFechada:true});c.tique(t0+3e4,true);
c.ev(t0+6e4,'A',4,H,'Start');c.ev(t0+7e4,'A',4,H,'Stop');const antes=P.length;c.ev(t0+9e4,'A',7,H,'Start');c.ev(t0+12e4,'B',10,H,'Start');ok('dia fechado, 11:31: duas cameras dao 1 aviso e so 1',antes===0&&P.length===1&&!c.fechada,{L,P})}
r=noite([...gente('22:10','00:40','B',10),...gente('00:50','00:51','A',4)]);ok('ainda tem gente trabalhando 00:50: sem aviso',!r.P.length,r);
r=noite([...gente('22:10','00:23','B',10),['00:30','A',7,M,'Start'],...gente('03:12','03:13','A',4)]);ok('movimento preso (luz, maquina) nao desliga a protecao',/ultima PESSOA interna as 00:23/.test(r.L[0])&&r.P.length===1,r);
r=noite([...gente('22:10','23:00','B',10)],'06:30','22:00',h=>h>'01:00'&&h<'12:00');ok('DVR sem ligacao nao "fecha" ate voltar',/^01:0/.test(r.L[0]),r.L);
r=noite([...gente('21:00','21:01','B',10)],'22:29','20:00');ok('21h parada nao e loja vazia',!r.L.length,r.L);
r=noite([...gente('02:10','02:11','A',4)],'05:00','01:30');ok('vigia religado 01:30 volta a proteger em 20 min',r.P.length===1,r);
r=noite([...gente('22:10','00:23','B',10),...gente('01:51:20','01:51:31','A',4)]);ok('inseto (um sinal de 11 s, sozinho): so registro',!r.P.length&&/01:51 pessoa vista uma vez/.test(r.L[1])&&/01:5[45] nao confirmou, sem aviso: estoque 01:51/.test(r.L[2]),r);
r=noite([...gente('22:10','00:23','B',10),...gente('01:51:20','01:51:31','A',4),...gente('01:52:10','01:52:21','A',7)]);ok('dois sinais curtos em 50 s: avisa',r.P.length===1&&r.P[0]==='01:52 estoque, 01:51; cozinha quente, 01:52',r);
r=noite([...gente('22:10','00:23','B',10),...gente('01:51:20','01:51:31','A',4),...gente('01:56:00','01:56:11','A',4)]);ok('dois sinais curtos com 5 min entre eles: sem aviso',!r.P.length&&r.L.filter(x=>/nao confirmou/.test(x)).length===2,r);
r=noite([...gente('22:10','00:23','B',10),...gente('01:51:20','01:51:37','A',4)]);ok('um sinal de 17 s: avisa',r.P.length===1&&/^01:51 estoque, 01:51$/.test(r.P[0]),r);
r=noite([...gente('22:10','00:23','B',10),['01:51:20','A',4,H,'Start']]);ok('sinal que nao termina: avisa',r.P.length===1,r);
console.log(falhas?`${falhas} FALHA(S)`:'todas passaram');process.exit(falhas?1:0);
