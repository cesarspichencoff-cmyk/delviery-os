// Mutantes da revisão dos avisos da Tatá (06/12). node qa/mutantes-tata-revisao.cjs <assets>
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]||'assets'),F='surfaces/assistente-turno.js';
const M=[
 ["<strong>'+escR(k.replace(/-/g,' '))","<strong>'+(k.replace(/-/g,' '))",'nome do tipo sem escape'],
 ["seg=(s.segura[k]??0)>now","seg=(s.segura[k]??0)>0",'espera vencida continua segurada'],
 ["(mudo||seg?' <button","(true?' <button",'Reativar em todo tipo'],
 ["delete s.mudo[kind];delete s.segura[kind];","delete s.mudo[kind];",'reativar não desfaz a espera'],
 ["s.seguidas[kind]=0;save(s);return true}","s.seen={};save(s);return true}",'reativar apaga o que já foi dispensado'],
 ["if(!(kind in s.mudo)&&!(kind in s.segura))return false;","",'reativar sem nada a reativar'],
 ["timeZone:'America/Sao_Paulo',hour:","timeZone:'UTC',hour:",'hora fora de São Paulo'],
 ["dispensado '+escR(u.dispensados)","dispensado '+escR(u.abertos)",'troca dispensado por aberto'],
 ["",'','controle (sem mudança)'],
];
let cegos=0;
for(const [a,b,nome] of M){const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mutt-'));fs.cpSync(src,tmp,{recursive:true});
 const ctrl=a==='';if(!ctrl){const s=fs.readFileSync(path.join(tmp,F),'utf8');if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,F),s.replace(a,()=>b))}
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'tata-revisao.test.mjs'),tmp],{encoding:'utf8'}),morto=r.status!==0,ult=r.stdout.trim().split('\n').pop();
 if(ctrl){console.log((morto?'CONTROLE FALHOU ':'CONTROLE OK ')+ult);if(morto)cegos++}else{if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+ult)}
 fs.rmSync(tmp,{recursive:true,force:true})}
console.log((M.length-1-cegos)+'/'+(M.length-1)+' mortos + controle');process.exitCode=cegos?1:0;
