'use strict';
// Instalação NOTURNA da Q-049 no caixa (depois das 23h05). node instalar-q049.cjs <pasta-do-pacote> [--aplicar]
// Sem --aplicar: só confere (pasta viva, sha de cada arquivo, âncora do capture, pacote) e diz o que faria.
// Com --aplicar: guarda os originais em _backup-q049-<hora>, escreve produtor + contrato + memória dos vínculos e liga a
// memória no capture (uma linha, depois do order_context aceito). Ponte e capture são processos curtos: valem no ciclo
// seguinte, sem reiniciar nada. Confere cada sha escrito e importa os módulos novos num processo à parte.
// Rollback: node instalar-q049.cjs <pacote> --desfazer <pasta-backup>  (devolve os 3 arquivos originais e apaga o novo).
// Nunca imprime conteúdo de dado; não toca em impressora, Teknisa, SQL ou Gestor.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{execFileSync}=require('child_process');
const [pac,modo,bk]=process.argv.slice(2);const APLICAR=modo==='--aplicar',DESFAZER=modo==='--desfazer';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const ANTES={'contexto-comanda-sem-api.candidate.mjs':'110b917bdb3109c41ef448bbe27fb41d25785ab6ac27db947098018d2e6d3ea7','contrato-detalhado-embalagens-r2.candidate.mjs':'eae6f4a24962c14622bd28a812b8c688dc39aabacc60c81061803759746b9bae'};
const NOVOS={'contexto-comanda-sem-api.candidate.mjs':'805540bfe6a965d636f385f025d63693b2eaee8f08c4a52fdf7ff4c5fd9d2bc7','contrato-detalhado-embalagens-r2.candidate.mjs':'d4748e9b77bff76a0f484081f672b058e1e2c7c432c4ce261eff59cddc2dc7b9','vinculos-comprovados-r1.mjs':'43ffb8fd3d01fd1a6a31854b61ceab5122f92c682d31f16f1507a785fd4edc5d'};
const CAPTURE='capture-gestor-integrado-r77d.lab.mjs',ANCORA='if(validOrderContext(local.order_context,o.delivery)&&local.order_context.length)o.order_context=local.order_context;';
const LIGA=ANCORA+'try{guardarVinculos(o.order_context,o.delivery)}catch{}',IMPORT="import {guardarVinculos} from './vinculos-comprovados-r1.mjs';\n";
const r={at:new Date().toISOString(),modo:APLICAR?'APLICAR':DESFAZER?'DESFAZER':'CONFERIR',checks:[]},ok=m=>r.checks.push(m);
const fim=c=>{console.log(JSON.stringify(r,null,1));process.exit(c)};
try{
 if(!pac||!fs.existsSync(pac))throw Error('pacote ausente');
 const dirs=JSON.parse(fs.readFileSync('C:/Users/Tata/Documents/TATA_LEITURAS_0912/ponte-dirs.json','utf8'));
 const D=dirs.find(d=>{try{return sha(fs.readFileSync(path.join(d,CAPTURE))).length&&fs.existsSync(path.join(d,'contexto-comanda-sem-api.candidate.mjs'))}catch{return false}});
 if(!D)throw Error('pasta viva do capture não encontrada');r.pasta='DIR#'+dirs.indexOf(D);
 if(DESFAZER){if(!bk||!fs.existsSync(bk))throw Error('backup ausente');for(const f of [...Object.keys(ANTES),CAPTURE])fs.copyFileSync(path.join(bk,f),path.join(D,f));fs.rmSync(path.join(D,'vinculos-comprovados-r1.mjs'),{force:true});
  for(const [f,h] of Object.entries(ANTES))if(sha(fs.readFileSync(path.join(D,f)))!==h)throw Error('rollback não bateu: '+f);r.estado='DESFEITO';fim(0)}
 for(const [f,h] of Object.entries(NOVOS))if(sha(fs.readFileSync(path.join(pac,f)))!==h)throw Error('pacote difere: '+f);ok('pacote: 3 arquivos com o sha esperado');
 const vivos=Object.fromEntries(Object.keys(ANTES).map(f=>[f,sha(fs.readFileSync(path.join(D,f)))]));
 const jaNovo=Object.entries(NOVOS).filter(([f])=>f in ANTES).every(([f,h])=>vivos[f]===h);
 if(!jaNovo)for(const [f,h] of Object.entries(ANTES))if(vivos[f]!==h)throw Error('arquivo vivo mudou desde 09/12 (não aplicar por cima): '+f);
 const cap=fs.readFileSync(path.join(D,CAPTURE),'utf8'),ligado=cap.includes('guardarVinculos(');
 if(!ligado&&cap.split(ANCORA).length!==2)throw Error('âncora do capture ausente ou repetida');r.capture_sha=sha(cap);
 ok(jaNovo&&ligado?'já instalado':'vivos = os de 09/12; âncora do capture única');
 if(!APLICAR){r.estado=jaNovo&&ligado?'JA_INSTALADO':'PRONTO_PARA_APLICAR';fim(0)}
 if(jaNovo&&ligado){r.estado='JA_INSTALADO';fim(0)}
 const B=path.join(D,'_backup-q049-'+new Date().toISOString().replace(/[:.]/g,'-'));fs.mkdirSync(B);for(const f of [...Object.keys(ANTES),CAPTURE])fs.copyFileSync(path.join(D,f),path.join(B,f));r.backup=B;ok('originais guardados');
 for(const f of Object.keys(NOVOS)){const tmp=path.join(D,f+'.q049.tmp');fs.copyFileSync(path.join(pac,f),tmp);fs.renameSync(tmp,path.join(D,f))}
 const novoCap=IMPORT+cap.replace(ANCORA,()=>LIGA),tc=path.join(D,CAPTURE+'.q049.tmp');fs.writeFileSync(tc,novoCap);
 try{execFileSync(process.execPath,['--check',tc],{windowsHide:true,stdio:'pipe'})}catch{fs.rmSync(tc,{force:true});throw Error('capture novo não compila')}
 fs.renameSync(tc,path.join(D,CAPTURE));
 for(const [f,h] of Object.entries(NOVOS))if(sha(fs.readFileSync(path.join(D,f)))!==h)throw Error('escrito difere: '+f);ok('3 arquivos escritos com o sha do pacote; capture ligado');
 const prova=execFileSync(process.execPath,['--input-type=module','-e',"const C=await import('file:///'+process.argv[1].replace(/\\\\/g,'/')+'/contrato-detalhado-embalagens-r2.candidate.mjs');const V=await import('file:///'+process.argv[1].replace(/\\\\/g,'/')+'/vinculos-comprovados-r1.mjs');console.log(typeof C.validOrderContext,typeof V.guardarVinculos)",D],{encoding:'utf8',windowsHide:true}).trim();
 if(prova!=='function function')throw Error('módulos novos não importam');ok('contrato e memória importam no processo à parte');
 r.estado='APLICADO';r.desfazer='node instalar-q049.cjs <pacote> --desfazer "'+B+'"';fim(0);
}catch(e){r.estado='FALHOU';r.erro=String(e.message).slice(0,200);fim(1)}
