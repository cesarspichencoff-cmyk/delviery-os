// Mutantes de Prazos com lista carregada (06/12-e). node qa/mutantes-prazos-vigencia.cjs <assets>
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]||'assets'),F='surfaces/prazos-vigencia.js';
const M=[
 ["if (!vg) return consultaPrazos(d, n);","if (vg || !vg) return consultaPrazos(d, n);",'regra desligada'],
 ["const t0 = Math.min(n, vg.lista_capturada_em + 3000);","const t0 = n;",'classifica no agora, evidência velha'],
 ["p.groups.VENCIDO = pendentes.filter(o => o.deadline !== null && o.deadline <= n);","p.groups.VENCIDO = p.groups.VENCIDO;",'prazo vencido depois da leitura não entra'],
 ["o.deadline - n <= 300000);","o.deadline - n <= 3000000);",'próximos 5 min vira 50 min'],
 ["const pendentes = [...p.groups.VENCIDO, ...p.groups.PROXIMO, ...p.groups.FUTURO];","const pendentes = [...p.groups.VENCIDO, ...p.groups.PROXIMO, ...p.groups.FUTURO, ...p.groups.A_CONFERIR];",'a conferir vira atingido'],
 ["p.na_leitura_de = vg.lista_capturada_em;","",'tela não diz de quando é'],
 ["for (const o of p.groups.VENCIDO) for (const k of o.stations)","for (const o of []) for (const k of o.stations)",'praças não recalculadas'],
];
let cegos=0;
for(const [a,b,nome] of M){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mutp-'));fs.cpSync(src,tmp,{recursive:true});
 const s=fs.readFileSync(path.join(tmp,F),'utf8');if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,F),s.replace(a,()=>b));
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'prazos-vigencia.test.mjs'),tmp],{encoding:'utf8'});
 const morto=r.status!==0;if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+r.stdout.trim().split('\n').pop());
 fs.rmSync(tmp,{recursive:true,force:true});
}
console.log(M.length-cegos+'/'+M.length+' mortos');process.exitCode=cegos?1:0;
