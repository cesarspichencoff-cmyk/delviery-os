// Mutantes do resumo de Sacolas: cada um quebra uma regra; o teste tem de reprovar todos.
// node qa/mutantes-sacolas.cjs <assets> <api-body-real.json>
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]||'assets'),real=process.argv[3],F='surfaces/sacolas-resumo.js';
const M=[
 ["confirmados:null}","confirmados:0}",'confirmado vira zero'],
 ["<strong>Confirmado na montagem: sem registro.</strong>","<strong>Confirmado na montagem: '+esc(x.ativos)+'.</strong>",'previsão apresentada como confirmado'],
 ["o.gestor?.estado!=='TERMINAL_RECORDED'","true",'encerrado entra na conta'],
 ["a.sizes.length>=2)separacaoSimula2++","a.sizes.length>=1)separacaoSimula2++",'separação com 1 sacola conta como 2+'],
 ["else if(a.state==='CONSISTENT_SIMULATION')encaixe.consistente++;","else if(a.state)encaixe.consistente++;",'revisão vira simulação consistente'],
 ["if(!a)encaixe.sem_simulacao++;","if(!a)encaixe.consistente++;",'sem simulação vira consistente'],
 ["v?.delivery?.status==='OBSERVED_PARTIAL'&&","",'lista indisponível vira zero pedidos'],
];
let cegos=0;
for(const [a,b,nome] of M){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'muts-'));fs.cpSync(src,tmp,{recursive:true});
 const s=fs.readFileSync(path.join(tmp,F),'utf8');if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,F),s.replace(a,()=>b));
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'sacolas.test.mjs'),tmp,real],{encoding:'utf8'});
 const morto=r.status!==0;if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+r.stdout.trim().split('\n').pop());
 fs.rmSync(tmp,{recursive:true,force:true});
}
console.log(M.length-cegos+'/'+M.length+' mortos');process.exitCode=cegos?1:0;
