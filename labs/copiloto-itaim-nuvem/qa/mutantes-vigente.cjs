// Mutantes da lista do delivery no servidor (06/12-e): cada um quebra uma regra; o teste tem de reprovar todos.
// node qa/mutantes-vigente.cjs <pasta-servidor-completa> [capturas-reais]
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]),real=process.argv[3],F='delivery-vigente-20261206.mjs';
const M=[
 ["latest_observed_at: Math.max(d.latest_observed_at, reob ?? d.latest_observed_at) } }, t);","latest_observed_at: d.latest_observed_at } }, t);",'portão volta a medir só a última mudança'],
 ["export const MAX_CARREGAR_MS = 15 * 60_000;","export const MAX_CARREGAR_MS = 150 * 60_000;",'janela de carga de 2h30'],
 ["&& dia(ultima.captured_at) === dia(v.captured_at)","",'carrega lista de outro dia'],
 ["vigencia_servidor: { carregada: true, lista_capturada_em: ultima.captured_at } }","vigencia_servidor: undefined }",'lista carregada sem marca'],
 ["h.recent_progress !== true) return null;","false) return null;",'aceita leitor sem progresso'],
 ["const t = lensAt(v, now),","const t = now,",'volta ao relógio real'],
 ["return o.status === 'OBSERVED_PARTIAL' ? { ...o, latest_observed_at: d.latest_observed_at } : o;","return o.status === 'OBSERVED_PARTIAL' ? { ...o, latest_observed_at: Math.max(d.latest_observed_at, reob ?? 0) } : o;",'rejuvenesce a última mudança'],
 ["&& ultima.captured_at <= v.captured_at","",'carrega lista do futuro'],
 ["  } catch { return false; }\n}\n\n/** Lista guardada","  } finally {}\n}\n\n/** Lista guardada",'gravação pode lançar na ingestão'],
 ["if (reob !== null && (!d || d.status === 'UNKNOWN')","if ((!d || d.status === 'UNKNOWN')",'carrega sem prova do leitor'],
];
let cegos=0;
for(const [a,b,nome] of M){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mutv-'));fs.cpSync(src,tmp,{recursive:true});
 const s=fs.readFileSync(path.join(tmp,F),'utf8');if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,F),s.replace(a,()=>b));
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'vigente.test.mjs'),tmp,...(real?[real]:[])],{encoding:'utf8'});
 const morto=r.status!==0;if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+r.stdout.trim().split('\n').pop());
 fs.rmSync(tmp,{recursive:true,force:true});
}
console.log(M.length-cegos+'/'+M.length+' mortos');process.exitCode=cegos?1:0;
