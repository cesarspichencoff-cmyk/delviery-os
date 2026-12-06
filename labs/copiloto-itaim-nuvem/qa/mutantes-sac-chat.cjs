// Mutantes do montador do SAC (sac-5397/sac-chat-r115.mjs) e da identidade da loja (identidade-loja-gestor.mjs, Q-032).
// node qa/mutantes-sac-chat.cjs
// Fora da lista por ser EQUIVALENTE: trocar `idt?.ok` por `idt` na escolha da fonte (a identidade contrária já saiu na
// linha anterior, então idt não nulo ali é sempre ok).
'use strict';const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const D=path.join(__dirname,'..','sac-5397'),FS={c:path.join(D,'sac-chat-r115.mjs'),i:path.join(D,'identidade-loja-gestor.mjs')},ORIG={c:fs.readFileSync(FS.c,'utf8'),i:fs.readFileSync(FS.i,'utf8')};
const M=[
 ["if (!fonte) return indisponivel('loja_nao_comprovada', lido);","",'publica sem atestado nem sessão conferida (responde a Q-032 por código)'],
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
 ["if (idt && !idt.ok) return","if (false) return",'identidade contrária não bloqueia (atestado vence o fato)','c'],
 ["if (l.restaurant_ids.length > 1) return { ok: false, motivo: 'multiloja' };","",'multiloja passa (só a primeira loja conta)','i'],
 ["if (id !== pino.merchant_id) return { ok: false, motivo: 'loja_diferente' };","",'merchantId da sessão não conferido','i'],
 ["if (!r || r.id !== pino.merchant_id) return","if (!r) return",'registro de outra loja aceito','i'],
 ["r.short_id !== pino.short_id || ","",'shortId não conferido','i'],
 ["|| r.numero !== pino.numero ","",'número da rua não conferido','i'],
 ["|| String(r.cep ?? '').replace(/\\D/g, '') !== pino.cep","",'CEP não conferido','i'],
 ["registros:Array.isArray(ids)?ids.slice(0,5).map(reg):[]","registros:Array.isArray(ids)?ids.slice(0,5).map(reg):[],usuario:localStorage.getItem('user/singleton')",'expressão vaza o usuário e o token','i'],
 ["","",'controle'],
];
let cegos=0;
const repor=()=>{for(const k in FS)fs.writeFileSync(FS[k],ORIG[k])};
try{for(let i=0;i<M.length;i++){const [a,b,nome,q='c']=M[i],ctrl=i===M.length-1;repor();
 if(!ctrl){if(ORIG[q].split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(FS[q],ORIG[q].replace(a,()=>b))}
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'sac-chat-r115.test.mjs')],{encoding:'utf8'});const morto=r.status!==0,ult=r.stdout.trim().split('\n').pop();
 if(ctrl){console.log((morto?'CONTROLE FALHOU ':'CONTROLE OK ')+ult);if(morto)cegos++}else{if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+ult)}}}
finally{repor()}
console.log((M.length-1-cegos)+'/'+(M.length-1)+' mortos + controle');process.exitCode=cegos?1:0;
