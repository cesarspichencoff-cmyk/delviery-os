// Mutantes da continuidade e do relógio: cada um tira uma proteção; o teste tem de reprovar todos.
// Roda numa cópia temporária da árvore (nunca muta no lugar). node qa/mutantes-continuidade.cjs [assets]
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]||'assets');
const M=[
 ["surfaces/continuidade-lista.js","carregada: srv !== null, base:","carregada: false, base:","lista do servidor sem marca de carregada"],
 ["surfaces/continuidade-lista.js","capt = srv ?? v.observed_at;","capt = v.observed_at;","lista do servidor reinicia a janela"],
 ["surfaces/continuidade-lista.js","if (!g0(guardada, capt)) {","if (true) {","carregada velha substitui a guardada nova"],
 ["surfaces/continuidade-lista.js","&& d.vigencia_servidor.lista_capturada_em <= v.observed_at ?","?","aceita captura do futuro"],
 ['surfaces/continuidade-lista.js',"h.verdict !== 'HEALTHY' || ",'','carrega com leitor fora de HEALTHY'],
 ['surfaces/continuidade-lista.js','&& v.observed_at - g.capturado_em <= MAX_CARREGAR_MS','','carrega para sempre'],
 ['surfaces/continuidade-lista.js','&& g.dia === dia(v.observed_at)','','carrega lista de ontem'],
 ['surfaces/continuidade-lista.js','return Math.min(t, cap);','return t + 60000;','reobservação depois da captura'],
 ['surfaces/continuidade-lista.js','const mudou = d.latest_observed_at, vig = Math.max(mudou, reob ?? mudou), capt','const mudou = d.latest_observed_at, vig = mudou, capt','vigência volta a ser a última mudança'],
 ['surfaces/continuidade-lista.js',"if (!x?.carregada) return '';","if (!x) return '';",'aviso aparece em lista própria'],
 ['surfaces/relogio-leitura.js','try { return fn(); } finally { lente = anterior; }','return fn();','lente vaza depois da renderização'],
];
let cegos=0;
for(const [f,a,b,nome] of M){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mut-'));fs.mkdirSync(path.join(tmp,'surfaces'));
 for(const g of ['surfaces/relogio-leitura.js','surfaces/continuidade-lista.js'])fs.copyFileSync(path.join(src,g),path.join(tmp,g));
 const s=fs.readFileSync(path.join(tmp,f),'utf8');if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,f),s.replace(a,()=>b));
 const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,'continuidade.test.mjs'),tmp],{encoding:'utf8'});
 const morto=r.status!==0;if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+(r.stdout.trim().split('\n').pop()));
 fs.rmSync(tmp,{recursive:true,force:true});
}
console.log(M.length-cegos+'/'+M.length+' mortos');process.exitCode=cegos?1:0;
