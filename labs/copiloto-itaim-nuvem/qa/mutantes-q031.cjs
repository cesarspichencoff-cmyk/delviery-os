// Mutantes da ponte de nomes e da guarda Q-031 (sacolas-q031/ponte-nomes-academia.mjs). node qa/mutantes-q031.cjs
'use strict';const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const F=path.join(__dirname,'..','sacolas-q031','ponte-nomes-academia.mjs'),orig=fs.readFileSync(F,'utf8');
const M=[
 ["if (p && p.family !== 'bebida') return p.nome; }","if (p) return p.nome; }",'bebida atravessa pelo sufixo (Sprite vira 1 sacola exata)'],
 ["return p && (p.family !== 'bebida' || lataNoNome(p.nome)) ? explicito : nome;","return p ? explicito : nome;",'ponte explícita para bebida que o motor não conta'],
 ["if (produto(nome)) return nome;","",'nome que já casa é reescrito'],
 ["&& !motivos.includes(MOTIVO_GARRAFA)) return","&& true) return",'garrafa vista pelo motor ainda vai a conferir'],
 ["if (garrafa && total > garrafas &&","if (garrafa &&",'garrafa sozinha vai a conferir'],
 ["ml(l.produto.nome) >= 700","ml(l.produto.nome) >= 100",'garrafa pequena conta como grande'],
 ["if (latas >= 6 &&","if (latas >= 7 &&",'limite de latas 7'],
 ["['refrigerante', 'agua', 'cerveja', 'cha'].includes(l.produto.subfamily) || ","",'só lata pelo nome (repete a cegueira do motor)'],
 ["return 'q031_entrada_invalida';","return null;",'entrada inválida vale em silêncio'],
 ["","",'controle'],
];
let cegos=0;
try{for(let i=0;i<M.length;i++){const [a,b,nome]=M[i],ctrl=i===M.length-1;
 if(!ctrl){if(orig.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(F,orig.replace(a,()=>b))}else fs.writeFileSync(F,orig);
 const r=spawnSync(process.execPath,[path.join(__dirname,'q031-ponte.test.mjs')],{encoding:'utf8'}),morto=r.status!==0,ult=r.stdout.trim().split('\n').pop();
 if(ctrl){console.log((morto?'CONTROLE FALHOU ':'CONTROLE OK ')+ult);if(morto)cegos++}else{if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+ult)}}}
finally{fs.writeFileSync(F,orig)}
console.log((M.length-1-cegos)+'/'+(M.length-1)+' mortos + controle');process.exitCode=cegos?1:0;
