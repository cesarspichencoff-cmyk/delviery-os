'use strict';
// Mutantes da Q-048 (09/12): cada um desfaz UMA parte da correção da impressão; qa/impressao-um-toque.cjs tem de reprovar
// todos e aprovar o controle. node qa/mutantes-impressao-um-toque.cjs <corpo-api-real.json>  (sem corpo: PULADO)
const fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process');
const raiz=path.join(__dirname,'..'),corpo=process.argv[2]||'';
if(!corpo||!fs.existsSync(corpo)){console.log('PULADO leitura real ausente — nada foi provado');process.exit(0)}
const F='surfaces/impressao-seletiva-ui.js';
const M=[
 ['controle',null,[]],
 ['bilhete rápido volta a ser trocado pelo aviso no beforeprint',F,["win.addEventListener('beforeprint',()=>{if(!root||rapido)return;","win.addEventListener('beforeprint',()=>{if(!root)return;"]],
 ['prévia não é consumida depois de imprimir',F,["enviado=Date.now();show()}});","enviado=Date.now()}});"]],
 ['sem aviso de enviado e de como pedir outra cópia',F,["enviado?'Enviado à impressão às '","false?'Enviado à impressão às '"]],
 ['praça manda imprimir duas vezes (documento duplicado)','operacao-real.js',["setTimeout(()=>selectivePrint.printNow(bilhete,'80'),0)","setTimeout(()=>{selectivePrint.printNow(bilhete,'80');selectivePrint.printNow(bilhete,'80')},0)"]]
];
// Em paralelo (o teste intercepta toda a rede: nenhuma porta real é aberta), para caber no limite do publicador.
const {spawn}=require('child_process');void spawnSync;
const rodar=([nome,arq,[de,para]])=>new Promise(res=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mut-um-toque-'));fs.cpSync(path.join(raiz,'assets'),path.join(tmp,'assets'),{recursive:true});
 if(arq){const f=path.join(tmp,'assets',arq),s=fs.readFileSync(f,'utf8');if(s.split(de).length!==2){fs.rmSync(tmp,{recursive:true,force:true});return res({nome,arq,invalido:true})}fs.writeFileSync(f,s.replace(de,()=>para))}
 const p=spawn(process.execPath,[path.join(raiz,'qa','impressao-um-toque.cjs'),path.join(tmp,'assets'),corpo],{windowsHide:true});let out='';p.stdout.on('data',d=>out+=d);
 const morre=setTimeout(()=>p.kill(),360000);p.on('close',status=>{clearTimeout(morre);fs.rmSync(tmp,{recursive:true,force:true});res({nome,arq,status,out})})});
(async()=>{let pegos=0,ok=true;
 for(const r of await Promise.all(M.map(rodar))){
  if(r.invalido){console.log('MUTANTE INVÁLIDO '+r.nome);ok=false;continue}
  const fim=r.out.trim().split('\n').pop(),falhas=r.out.split('\n').filter(l=>l.startsWith('FAIL')).map(l=>l.slice(5,90));
  if(!r.arq){if(r.status!==0){ok=false;console.log('CONTROLE REPROVOU: '+fim+' '+falhas.join(' | '))}else console.log('controle: '+fim)}
  else if(r.status!==0&&falhas.length&&!falhas.some(f=>f.startsWith('execução'))){pegos++;console.log('pego: '+r.nome+' → '+falhas.slice(0,2).join(' | '))}
  else{ok=false;console.log((r.status!==0?'FALHA DE EXECUÇÃO: ':'CEGO: ')+r.nome+' '+falhas.join(' | '))}
 }
 console.log((ok?'APROVADO ':'REPROVADO ')+pegos+'/'+(M.length-1)+' mutantes pegos');process.exit(ok?0:1)})();
