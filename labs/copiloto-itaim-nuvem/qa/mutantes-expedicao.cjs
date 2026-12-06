// Mutantes do modelo de expedição e da assistente: cada um quebra uma regra; o teste tem de reprovar todos.
// Cópia temporária da árvore, nunca no lugar.  node qa/mutantes-expedicao.cjs <assets> <api-body-real.json>
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]||'assets'),real=process.argv[3];
const E='surfaces/expedicao-agora.js',A='surfaces/assistente-turno.js';
const M=[
 [E,"const nivel = min >= R.MOTOBOY_ESPERA_MIN && apertado ? 'critico'","const nivel = min >= 0 && apertado ? 'critico'",'motoboy recém-chegado vira crítico'],
 [E,"(folga !== null && folga <= R.FOLGA_CRITICA_MIN)","(folga !== null && folga <= 30)",'folga larga vira crítica'],
 [E,"if (min >= R.PRONTO_CONFERIR_MIN) conferir.push","if (min >= 9999) conferir.push",'pronto há horas vira alerta'],
 [E,"if (vistos.has(s.codigo)) continue;","",'pedido aparece duas vezes'],
 [E,"acao: nivel === 'normal' ? '' : pr.length","acao: pr.length",'motoboy com folga ganha ação'],
 [E,"n / noLimite.length >= R.GARGALO_PARTE","n / noLimite.length >= 0",'gargalo sem proporção'],
 [E,"now - cap > 46000) return null;","now - cap > 4600000) return null;",'leitura velha ainda gera modelo'],
 [E,"metric('Com entregador na loja', x.resumo.chegada)","metric('Com entregador na loja', x.resumo.preparo)",'contagem trocada'],
 [A,"return out.sort((a,b)=>NIVEL[a.nivel]-NIVEL[b.nivel]||b.degrau-a.degrau);","return out;",'Tatá sem prioridade'],
 [A,"add(a.tipo,a.nivel==='critico'?'critico':'atencao'","add(a.tipo,'info'",'crítico rebaixado a informativo'],
];
let cegos=0;
for(const [f,a,b,nome] of M){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mutx-'));fs.cpSync(src,tmp,{recursive:true});
 const s=fs.readFileSync(path.join(tmp,f),'utf8');if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,f),s.replace(a,()=>b));
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'expedicao.test.mjs'),tmp,real],{encoding:'utf8'});
 const morto=r.status!==0;if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+r.stdout.trim().split('\n').pop());
 fs.rmSync(tmp,{recursive:true,force:true});
}
console.log(M.length-cegos+'/'+M.length+' mortos');process.exitCode=cegos?1:0;
