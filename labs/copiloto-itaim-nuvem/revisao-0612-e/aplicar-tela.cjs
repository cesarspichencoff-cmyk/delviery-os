// Revisão 06/12-e, tela: Prazos com lista carregada não cala prazo atingido. Âncora exata ou para sem gravar.
// (A continuidade que respeita a lista carregada pelo servidor já foi editada direto em surfaces/continuidade-lista.js.)
// Uso: node aplicar-tela.cjs <pasta-assets>
'use strict';
const fs=require('fs'),path=require('path');
const dir=process.argv[2];if(!dir)throw Error('uso: node aplicar-tela.cjs <pasta-assets>');
const f=path.join(dir,'operacao-real.js');let s=fs.readFileSync(f,'utf8');
if(s.includes('prazos-vigencia.js'))throw Error('já aplicada');
function trocar(a,b){const n=s.split(a).length-1;if(n!==1)throw Error('âncora '+n+'x: '+a.slice(0,80));s=s.replace(a,()=>b)}
trocar("import {consultaPrazos} from './surfaces/consulta-prazos-v124.js';","import {consultaPrazos} from './surfaces/consulta-prazos-v124.js';\nimport {prazosNaVigencia} from './surfaces/prazos-vigencia.js';");
trocar("const p=consultaPrazos(d);if(!p)return '<p>Prazos sem leitura disponível.</p>';","const p=prazosNaVigencia(d);if(!p)return '<p>Prazos sem leitura disponível.</p>';");
trocar("<h2>Prazos do iFood</h2><p>'+esc(p.retained)+' pedidos consultados.</p>'","<h2>Prazos do iFood</h2><p>'+esc(p.retained)+' pedidos consultados.</p>'+(p.na_leitura_de?'<p class=\"real-notice\" data-prazos-carregados>Situação dos pedidos na leitura das '+esc(clock(p.na_leitura_de))+'; prazo que venceu depois disso já está em «Prazo atingido». Confira no Gestor.</p>':'')");
fs.writeFileSync(f,s);console.log(JSON.stringify({ok:true}));
