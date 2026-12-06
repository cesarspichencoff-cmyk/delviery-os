// Ensaio da releitura (contrato v2) no caixa. node ensaio-v2.cjs [--instalar|--desfazer]  (padrão: ensaio + preparar + teste)
'use strict';const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process'),{createHash}=require('crypto');
const H=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex'),AQUI=__dirname,LAB='C:\Users\Tata\DeliveryOS-V124-Integracao-Lab';
const ESPERA={'gerar-contrato-v2.cjs':'00c033a011a5fc03cbb55b58e2acfa3840938767497890c870e9d32b3602a2f0','instalar-releitura-r7.cjs':'5896e6d4f94940404e896f60623e9fd68a1741ffed8c1aac4323164b8d2476f1','teste-releitura-r7.mjs':'5cc9f8d5cbcb9f31e83e38e7ebc3e8b3f096ebadd769213dda441cb827f49980'};
const out=[];const log=x=>{out.push(x);fs.appendFileSync(path.join(AQUI,'ensaio-v2.log'),x+'\n')};
for(const [f,x] of Object.entries(ESPERA)){const y=H(path.join(AQUI,f));log(f+' '+(y===x?'OK':'DIFERE '+y))}
const run=(a)=>{const r=spawnSync(process.execPath,a,{encoding:'utf8',windowsHide:true,timeout:120000,cwd:AQUI});log('$ '+a.map(x=>path.basename(x)).join(' ')+' → '+r.status+'\n'+(r.stdout||'')+(r.stderr||'').slice(-800));return r.status};
const V2=path.join(AQUI,'contrato-v2.mjs'),modo=process.argv[2];
if(!fs.existsSync(V2))run([path.join(AQUI,'gerar-contrato-v2.cjs'),path.join(LAB,'contrato-detalhado-embalagens-r2.candidate.mjs'),V2]);
log('v2 '+(fs.existsSync(V2)?H(V2):'AUSENTE'));
if(modo==='--instalar'||modo==='--desfazer')run([path.join(AQUI,'instalar-releitura-r7.cjs'),LAB,V2,modo]);
else{run([path.join(AQUI,'instalar-releitura-r7.cjs'),LAB,V2,'--ensaio']);run([path.join(AQUI,'instalar-releitura-r7.cjs'),LAB,V2,'--preparar']);run(['--no-warnings',path.join(AQUI,'teste-releitura-r7.mjs'),LAB])}
log('FIM '+new Date().toISOString());
