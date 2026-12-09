'use strict';
// Correção do SAC (09/12, commit 8c1cae80): o fim da lista de canais vem de channelListQuery._hasNext. Troca SÓ o
// sac-memoria-5397.cjs da pasta sac-loja da 5397, com SHA-256 antes/depois, backup e MANIFESTO.json atualizado.
// NÃO reinicia: o reinício é o já homologado "node instalar-sac-loja.cjs reiniciar" (janela noturna, R84 IDLE, sem pedido).
// No caixa: node instalar-sac-memoria-0912.cjs <arquivo-novo> [--aplicar | --desfazer]
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{execFileSync}=require('child_process');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const DIR='C:\Users\Tata\DeliveryOS-ReaderV3-Preflight\Ensaio-Copiloto-d5282034\sac-loja',ALVO=path.join(DIR,'sac-memoria-5397.cjs'),MAN=path.join(DIR,'MANIFESTO.json');
const BK='C:\Users\Tata\DeliveryOS-Ensaio\claude-0612\sac-loja-rollback';
const ANTES='2357683d90f0dd13486e78c6977f16b5ba2c6dfb926e3bcda43ff972e864350c',DEPOIS='a86fae3003474f6b18ca5c6eaf2251951643626884c2c1ee891ec69935c5a540';
const [novo,modo]=process.argv.slice(2),r={at:new Date().toISOString(),modo:modo||'--conferir'};
const fim=c=>{console.log(JSON.stringify(r));process.exit(c)};
try{
 const vivo=sha(fs.readFileSync(ALVO));r.vivo=vivo===ANTES?'ANTES':vivo===DEPOIS?'DEPOIS':'DESCONHECIDO';
 if(modo==='--desfazer'){const b=path.join(BK,'sac-memoria-5397.cjs.'+ANTES.slice(0,12));if(sha(fs.readFileSync(b))!==ANTES)throw Error('backup difere');
  fs.copyFileSync(b,ALVO);const m=JSON.parse(fs.readFileSync(MAN,'utf8'));m.arquivos['sac-memoria-5397.cjs']=ANTES;fs.writeFileSync(MAN,JSON.stringify(m,null,1));r.estado='DESFEITO_REINICIO_PENDENTE';fim(0)}
 if(!novo||sha(fs.readFileSync(novo))!==DEPOIS)throw Error('arquivo novo ausente ou com sha diferente');
 if(r.vivo==='DEPOIS'){r.estado='JA_INSTALADO';fim(0)}if(r.vivo!=='ANTES')throw Error('arquivo vivo mudou desde 09/12');
 try{execFileSync(process.execPath,['--check',novo],{stdio:'pipe',windowsHide:true})}catch{throw Error('novo não compila')}
 if(modo!=='--aplicar'){r.estado='PRONTO_PARA_APLICAR';fim(0)}
 fs.mkdirSync(BK,{recursive:true});const b=path.join(BK,'sac-memoria-5397.cjs.'+ANTES.slice(0,12));if(!fs.existsSync(b))fs.copyFileSync(ALVO,b);
 fs.copyFileSync(MAN,path.join(BK,'MANIFESTO.json.antes-0912'));
 const tmp=ALVO+'.0912.tmp';fs.copyFileSync(novo,tmp);fs.renameSync(tmp,ALVO);
 const m=JSON.parse(fs.readFileSync(MAN,'utf8'));m.arquivos['sac-memoria-5397.cjs']=DEPOIS;fs.writeFileSync(MAN,JSON.stringify(m,null,1));
 if(sha(fs.readFileSync(ALVO))!==DEPOIS)throw Error('escrito difere');r.estado='APLICADO_REINICIO_PENDENTE';r.backup=b;fim(0);
}catch(e){r.estado='FALHOU';r.erro=String(e.message).slice(0,160);fim(1)}
