'use strict';
// Mutantes da rota local do SAC (sac-5397/sac-loja-5397.cjs e o gancho do instalador). Cada mutante tem de derrubar
// qa/sac-loja-5397.test.mjs; o arquivo original volta byte a byte no fim (conferido por SHA).  node qa/mutantes-sac-loja.cjs
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawnSync}=require('child_process');
const D=path.join(__dirname,'..','sac-5397'),F={r:path.join(D,'sac-loja-5397.cjs'),i:path.join(D,'instalar-sac-loja.cjs')};
const ORIG={r:fs.readFileSync(F.r),i:fs.readFileSync(F.i)},sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const M=[
 ['r','outra unidade aceita',"if (u.searchParams.get('unit_id') !== 'ITAIM')","if (false)"],
 ['r','lista fechada de assets aberta',"if (arq !== 'sac-loja.html' && !ASSETS.has(arq))","if (false)"],
 ['r','sem reaproveitar a leitura',"agora() - ultimo.em < cacheMs","agora() - ultimo.em < 0"],
 ['r','sem juntar leituras simultaneas',"if (emVoo) return emVoo;",""],
 ['r','indisponivel responde 200',"responder(res, ok ? 200 : 503,","responder(res, 200,"],
 ['r','CSP fora da tela',"arq === 'sac-loja.html' ? { 'content-security-policy': CSP, 'referrer-policy': 'no-referrer' } : undefined","undefined"],
 ['r','escrita aceita',"if (req.method !== 'GET') {","if (false) {"],
 ['i','gancho sem conferir a ordem',"if (!(iHost > 0 && iHost < iRota && iRota < iMetodo && iRota < iApi))","if (false)"],
 ['i','gancho aplicado duas vezes',"if (t.includes('SAC_LOJA_INDISPONIVEL')) return { ok: false, motivo: 'gancho_ja_aplicado' };",""]
];
let mortos=0,cegos=[];
try{
 const base=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'sac-loja-5397.test.mjs')],{encoding:'utf8'});
 if(base.status!==0){console.log('CONTROLE FALHOU: a suite nao passa no original');process.exit(1)}
 console.log('controle: original passa');
 for(const [k,nome,de,para] of M){const s=ORIG[k].toString('utf8');if(s.split(de).length!==2){console.log('MUTANTE INVALIDO (ancora)',nome);cegos.push(nome);continue}
  fs.writeFileSync(F[k],s.replace(de,para));
  const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'sac-loja-5397.test.mjs')],{encoding:'utf8'});
  fs.writeFileSync(F[k],ORIG[k]);
  if(r.status!==0){mortos++;console.log('MORTO',nome,'<-',(r.stdout.match(/FAIL [^\n]*/)||['?'])[0])}else{cegos.push(nome);console.log('CEGO',nome)}}
}finally{fs.writeFileSync(F.r,ORIG.r);fs.writeFileSync(F.i,ORIG.i)}
const intacto=sha(fs.readFileSync(F.r))===sha(ORIG.r)&&sha(fs.readFileSync(F.i))===sha(ORIG.i);
console.log(mortos+'/'+M.length+' mortos; originais intactos: '+intacto);process.exit(cegos.length||!intacto?1:0);
