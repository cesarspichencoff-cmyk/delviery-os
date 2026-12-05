// Revisão César 05/12 (c), parte 2: sequência da comanda na impressão e garçom na visão de mesa.
'use strict';
const fs=require('fs'),path=require('path');
const dir=process.argv[2];if(!dir)throw Error('uso: node aplicar2.cjs <pasta-assets>');
const files=new Map();const get=f=>{if(!files.has(f))files.set(f,fs.readFileSync(path.join(dir,f),'utf8'));return files.get(f)};
function swap(f,a,b,count=1){const s=get(f);const n=s.split(a).length-1;if(n!==count)throw Error(f+': âncora encontrada '+n+'x (esperado '+count+'): '+a.slice(0,90));files.set(f,s.split(a).join(b))}
// A. Sequência confirmada: o pedido precisa estar no bloco de delivery válido desta leitura, com a mesma
//    revisão que o leitor comprovou no contexto da comanda. A idade da ÚLTIMA MUDANÇA do pedido (observado_em)
//    deixava de fora todo pedido parado há mais de 3 min — 197 de 201 no turno de 05/12 —, e a impressão saía sem comanda.
swap('surfaces/order-identity-r60.js','||!Number.isSafeInteger(o.observado_em)||o.observado_em>now||now-o.observado_em>180000)return null;','||!Number.isSafeInteger(o.observado_em)||o.observado_em>now)return null;');
// B. Impressão: linha sem sequência recebe a sequência que a PRÓPRIA FONTE emparelhou com o código iFood
//    (TV de produção do Gestor: pedidos e janela KDS; delivery: contexto comprovado da comanda).
//    Só quando todas as fontes concordam numa sequência única; conflito ou ausência = segue "Comanda —".
swap('surfaces/impressao-seletiva-observada.js',"const result=[...RELATORIOS","const pairs=new Map(),pair=(c,s)=>{if(typeof c!=='string'||typeof s!=='string'||!/^\\d{3}$/.test(s))return;const k=pairs.get(c);if(k===undefined)pairs.set(c,s);else if(k!==s)pairs.set(c,null)};\n if(p){for(const o of p.orders)pair(o.code,o.sequence);for(const s of p.slots??[])if(!s.absent)pair(s.code,s.sequence)}\n if(ok&&v.delivery?.status==='OBSERVED_PARTIAL'&&Array.isArray(v.delivery.orders))for(const o of v.delivery.orders){if(o.retido!==false)continue;const s=confirmedSequence(v,o,now);if(s)pair(o.codigo_curto,s)}\n const fill=y=>y.sequence||!y.code||!pairs.get(y.code)?y:{...y,sequence:pairs.get(y.code)};\n const result=[...RELATORIOS");
swap('surfaces/impressao-seletiva-observada.js','return {...x,titulo:TITLES[x.id]??x.titulo,available:rows!==null,rows,at,notice}','return {...x,titulo:TITLES[x.id]??x.titulo,available:rows!==null,rows:rows&&rows.map(fill),at,notice}');
// C. Salão, visão de mesa: lançamento sem garçom na fonte fica dito, igual à visão de comandas.
swap('surfaces/salao-reader-v120.js','chronologyView(ll.filter(i=>i.mesa===m),r?.observed_at,i=>itemActors(i,actors))','chronologyView(ll.filter(i=>i.mesa===m),r?.observed_at,i=>itemActors(i,actors)||\'<small>Lançamento sem identificação na fonte</small>\')');
// D. Folha de estilo da revisão.
const css=get('operacao-real.css');files.set('operacao-real.css',css+'\n'+fs.readFileSync(path.join(__dirname,'novos','operacao-real.extra.css'),'utf8'));
for(const f of ['surfaces/turno-alertas.js','surfaces/assistente-turno.js'])files.set(f,fs.readFileSync(path.join(__dirname,'novos',f),'utf8'));
for(const [f,s] of files)fs.writeFileSync(path.join(dir,f),s);
console.log(JSON.stringify({ok:true,changed:[...files.keys()]}));
