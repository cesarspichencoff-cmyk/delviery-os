// Mutantes da cadeia de releitura (06/12-f). node qa/mutantes-cadeia.cjs <servidor> <reais>
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]||'servidor'),reais=path.resolve(process.argv[3]),F='delivery-cadeia-20261206.mjs';
// Fora da lista, equivalente: tirar `reob !== null` da regra de continuidade. Sem prova, dia(null) é 1970 e nunca
// coincide com o dia da lista, então a cadeia quebra igual. A guarda fica explícita por defesa em profundidade.
// Também equivalente: tirar `cad.ultima_sequence === v.captured_at` da leitura. Cadeia de pacote anterior só passaria
// se a releitura dela estivesse a menos de 180 s da lente (frescor de deliveryObserved) e no mesmo dia; o teste
// 'gravação da cadeia falhou no pacote da lacuna' cobre o caso material.
const M=[
 ["reob - atual.reobservado_ate <= LACUNA_MS","true",'sem limite de lacuna'],
 ["export const LACUNA_MS = 180_000;","export const LACUNA_MS = 179_000;",'lacuna mais curta que a do contrato'],
 ["&& dia(reob) === dia(atual.lista_captured_at);",";",'atravessa o dia'],
 ["const segue = atual.cadeia_ok === 1 &&","const segue =",'quebra não é permanente'],
 ["&& cortada(o.delivery) && reob !== null","&& reob !== null",'lista malformada estende a cadeia'],
 ["if (atual && seq <= atual.ultima_sequence) return null;","",'aceita fora de ordem'],
 ["blocos: cad.blocos };\n  }","blocos: null };\n  }",'comanda não volta com a lista'],
 ["autoriza_acao: false } }, blocos: cad.blocos };\n  }\n  const x","autoriza_acao: true } }, blocos: cad.blocos };\n  }\n  const x",'lista carregada autoriza ação'],
 ["base: 'contingencia'","base: 'cadeia'",'contingência disfarçada de cadeia'],
 [": `${''}`",": `${''}`",'controle (sem mudança)'],
];
let cegos=0;const ctrl=M.length-1;
for(let i=0;i<M.length;i++){const [a,b,nome]=M[i];
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mutc-'));fs.cpSync(src,tmp,{recursive:true});
 const s=fs.readFileSync(path.join(tmp,F),'utf8');if(i!==ctrl){if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,F),s.replace(a,()=>b))}
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'cadeia-integracao.mjs'),tmp,reais],{encoding:'utf8'});
 const morto=r.status!==0,ult=r.stdout.trim().split('\n').pop();
 if(i===ctrl){console.log((morto?'CONTROLE FALHOU ':'CONTROLE OK ')+ult);if(morto)cegos++}
 else{if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+ult)}
 fs.rmSync(tmp,{recursive:true,force:true});
}
console.log((M.length-1-cegos)+'/'+(M.length-1)+' mortos + controle');process.exitCode=cegos?1:0;
