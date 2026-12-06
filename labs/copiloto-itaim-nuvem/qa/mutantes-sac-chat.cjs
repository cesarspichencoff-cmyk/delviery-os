// Mutantes do montador do SAC (sac-5397/sac-chat-r115.mjs). node qa/mutantes-sac-chat.cjs
'use strict';const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const F=path.join(__dirname,'..','sac-5397','sac-chat-r115.mjs'),orig=fs.readFileSync(F,'utf8');
const M=[
 ["if (!atestadoValido(atestado, now)) return indisponivel('loja_nao_comprovada', lido);","",'publica sem atestado (responde a Q-032 por código)'],
 ["&& Number.isSafeInteger(a.valido_ate) && now <= a.valido_ate","",'atestado não vence'],
 ["a.unit_id === 'ITAIM' && ","",'atestado de outra loja vale'],
 ["trecho: '',\n      estado","trecho: c?.trecho ?? '',\n      estado",'vaza o trecho do cliente'],
 ["assunto: autor === 'cliente' ? assunto(c?.trecho) : null","assunto: assunto(c?.trecho)",'classifica mensagem da loja'],
 ["const estado = nl > 0 ? 'nao_lida' :","const estado =",'ignora não lidas'],
 ["ultima_em: antiga ? null : instanteDaHora","ultima_em: instanteDaHora",'espera em conversa de outro dia'],
 ["estado_leitura: completa ? 'ok' : 'parcial'","estado_leitura: 'ok'",'lista incompleta vira completa'],
 ["MOTIVOS[robo?.cobertura] ?? motivoCurto(robo?.motivo) ?? 'robo_parado'","MOTIVOS[robo?.cobertura] ?? robo?.motivo ?? 'robo_parado'",'motivo livre passa'],
 ["|| lido > now + 60_000","",'leitura do futuro aceita'],
 ["['restricao', 'Restrição alimentar', /alerg|","['restricao', 'Restrição alimentar', /alergia|",'classificador diverge do oficial'],
 ["","",'controle'],
];
let cegos=0;
try{for(let i=0;i<M.length;i++){const [a,b,nome]=M[i],ctrl=i===M.length-1;
 if(!ctrl){if(orig.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(F,orig.replace(a,()=>b))}else fs.writeFileSync(F,orig);
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'sac-chat-r115.test.mjs')],{encoding:'utf8'});const morto=r.status!==0,ult=r.stdout.trim().split('\n').pop();
 if(ctrl){console.log((morto?'CONTROLE FALHOU ':'CONTROLE OK ')+ult);if(morto)cegos++}else{if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+ult)}}}
finally{fs.writeFileSync(F,orig)}
console.log((M.length-1-cegos)+'/'+(M.length-1)+' mortos + controle');process.exitCode=cegos?1:0;
