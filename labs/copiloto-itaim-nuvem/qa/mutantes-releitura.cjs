// Mutantes do contrato v2 (releitura provada, 06/12). node qa/mutantes-releitura.cjs <servidor> <reais>
// Cada mutante altera UMA condição de `releituraProvada` ou da linha que a usa; o teste tem de reprovar.
// Fora da lista, por serem implicadas por validHealth (que roda antes, linha da delivery_health): veredito HEALTHY,
// idades inteiras e não nulas (recent_progress=true só existe com elas). E `reob >= latest_observed_at`: com a
// mudança a mais de 180 s e a releitura a no máximo 180 s, a releitura é necessariamente posterior.
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]||'servidor'),reais=path.resolve(process.argv[3]),F='contrato-detalhado-embalagens-r2.candidate.mjs';
const M=[
 ["||now-d.latest_observed_at>180000&&!releituraProvada(v,d,now)||","||now-d.latest_observed_at>180000||",'volta ao contrato v1 (só a mudança conta)'],
 ["if(h?.recent_progress!==true)return false;","if(!h)return false;",'aceita saúde sem progresso recente'],
 ["if(h?.recent_progress!==true)return false;","",'aceita sem saúde'],
 ["Math.max(h.last_success_s,h.checkpoint_s)","Math.min(h.last_success_s,h.checkpoint_s)",'usa a idade mais nova (não conservador)'],
 ["Math.max(h.last_success_s,h.checkpoint_s)","h.last_success_s",'ignora o checkpoint'],
 ["return now-reob<=180000&&","return now-reob<=181000&&",'janela da releitura maior que 180 s'],
 ["return now-reob<=180000&&","return now-reob<180000&&",'borda de 180 s excluída'],
 ["&&day(reob)===d.day};","};",'releitura de outro dia vale'],
 ["const releituraProvada=(v,d,now)=>{","const releituraProvada=(v,d,now)=>{now=v.captured_at;",'relógio do pacote no lugar do servidor'],
 ["if(!d.orders.length||latest!==","if(latest!==",'lista vazia passa (guarda pré-existente)'],
 ["","",'controle (nenhuma mudança)'],
];
let cegos=0;const ctrl=M.length-1;
for(let i=0;i<M.length;i++){const [a,b,nome]=M[i];
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mutr-'));fs.cpSync(src,tmp,{recursive:true});
 const s=fs.readFileSync(path.join(tmp,F),'utf8');if(i!==ctrl){if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,F),s.replace(a,()=>b))}
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'releitura-contrato.test.mjs'),tmp,reais],{encoding:'utf8'});
 const morto=r.status!==0,ult=r.stdout.trim().split('\n').pop();
 if(i===ctrl){console.log((morto?'CONTROLE FALHOU ':'CONTROLE OK ')+ult);if(morto)cegos++}
 else{if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+ult)}
 fs.rmSync(tmp,{recursive:true,force:true});
}
console.log((M.length-1-cegos)+'/'+(M.length-1)+' mortos + controle');process.exitCode=cegos?1:0;
