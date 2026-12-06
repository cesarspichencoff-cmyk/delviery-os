// Revisão 05/12-d: relógio explícito (sem trocar Date.now global) + continuidade da lista do delivery.
// Aplica sobre a árvore publicada f0c90e87. Cada troca exige a âncora exata o número de vezes esperado; se faltar,
// para sem escrever nada. Idempotência: recusa rodar sobre árvore já migrada.
// Uso: node aplicar.cjs <pasta-assets>
'use strict';
const fs = require('fs'), path = require('path');
const dir = process.argv[2]; if (!dir) throw Error('uso: node aplicar.cjs <pasta-assets>');
const files = new Map();
const get = f => { if (!files.has(f)) files.set(f, fs.readFileSync(path.join(dir, f), 'utf8')); return files.get(f); };
function swap(f, a, b, count = 1) { const s = get(f); const n = s.split(a).length - 1; if (n !== count) throw Error(f + ': âncora encontrada ' + n + 'x (esperado ' + count + '): ' + a.slice(0, 90)); files.set(f, s.split(a).join(b)); }
const main = 'operacao-real.js', REAL = '__RELOGIO_REAL__()';
if (get(main).includes('relogio-leitura.js')) throw Error('árvore já migrada');

// 1. A lente deixa de trocar Date.now global: a tela avalia validade por um relógio explícito do produto.
swap(main, ' const realNow=Date.now,real=realNow(),lens=lensNow(real);\n lensBusy=true;if(lens!==null)Date.now=()=>lens;\n try{renderLens0()}finally{Date.now=realNow;lensBusy=false}',
  ' const real=' + REAL + ',lens=lensNow(real);\n lensBusy=true;\n try{comLente(lens,renderLens0)}finally{lensBusy=false}');
swap(main, 'function holdOrDrop(){const real=Date.now();', 'function holdOrDrop(){const real=' + REAL + ';');
swap(main, "import {attentionStrip} from './surfaces/turno-alertas.js';",
  "import {attentionStrip} from './surfaces/turno-alertas.js';\nimport {comLente} from './surfaces/relogio-leitura.js';\nimport {criarContinuidade,avisoVigencia} from './surfaces/continuidade-lista.js';\nconst continuidade=criarContinuidade();");

// 2. Continuidade da lista: a lista vale até o último lote saudável do leitor, não só até a última mudança.
swap(main, 'lastGoodR88.observe(v);recentReadFailures=0;readFailingSince=null;change=evidenceChange(data,v);data=v;',
  'const vv=continuidade.aplicar(v);lastGoodR88.observe(vv);recentReadFailures=0;readFailingSince=null;change=evidenceChange(data,vv);data=vv;');
swap(main, 'lastGoodR88.clear();', 'lastGoodR88.clear();continuidade.limpar();', 2);
// Lista carregada diz de quando é, nas consultas que dependem dela.
swap(main, "if(menu==='atrasos'){updateAgora(content,deadlineView(d,v)+attentionStrip(v));return}",
  "if(menu==='atrasos'){updateAgora(content,avisoVigencia(d,clockS)+deadlineView(d,v)+attentionStrip(v));return}");
swap(main, "if(menu==='rua'){updateAgora(content,attentionStrip(v)+shippingView(d,v));return}",
  "if(menu==='rua'){updateAgora(content,avisoVigencia(d,clockS)+attentionStrip(v)+shippingView(d,v));return}");
swap(main, "if(menu==='sacolas'||menu==='volumes'){preserveDetails(content,adviceView(v)+",
  "if(menu==='sacolas'||menu==='volumes'){preserveDetails(content,avisoVigencia(d,clockS)+adviceView(v)+");
swap(main, "+'<p>'+esc(d.retained)+' pedidos consultados.</p>", "+avisoVigencia(d,clockS)+'<p>'+esc(d.retained)+' pedidos consultados.</p>");
// Mensagem honesta quando, mesmo assim, não há lista (tela recém-aberta em horário calmo).
swap(main, "deliveryHealth(v).recent?'Sem pedidos recentes disponíveis.'",
  "deliveryHealth(v).recent?'Leitor saudável, mas nenhum pedido mudou nos últimos 3 min e esta tela ainda não tem a lista. Ela volta com o próximo pedido.'");

// 3. Migração mecânica: todo Date.now() do grafo de módulos da tela passa a ler o relógio da leitura.
//    Fora da renderização ele devolve o relógio real; bibliotecas e o navegador nunca são afetados.
const graph = new Set(), q = [main];
while (q.length) { const f = q.pop(); if (graph.has(f)) continue; graph.add(f); const s = get(f);
  for (const m of s.matchAll(/(?:import|export)[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
    const t = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1] || m[2])); if (fs.existsSync(path.join(dir, t))) q.push(t); } }
let migrated = 0;
for (const f of graph) {
  if (f === 'surfaces/relogio-leitura.js' || f === 'surfaces/continuidade-lista.js') continue;
  const s = get(f); if (!s.includes('Date.now()')) continue;
  if (s.includes('__agoraLeitura')) throw Error(f + ': nome reservado já em uso');
  let rel = path.posix.relative(path.posix.dirname(f), 'surfaces/relogio-leitura.js'); if (!rel.startsWith('.')) rel = './' + rel;
  const n = s.split('Date.now()').length - 1; migrated += n;
  files.set(f, "import {agora as __agoraLeitura} from '" + rel + "';\n" + s.split('Date.now()').join('__agoraLeitura()'));
}
// O instante real (status, segurar/largar leitura) continua real, explicitamente.
files.set(main, get(main).split(REAL).join('Date.now()'));
if (get(main).includes('Date.now=')) throw Error('ainda há troca global de Date.now');

for (const [f, s] of files) fs.writeFileSync(path.join(dir, f), s);
console.log(JSON.stringify({ ok: true, grafo: graph.size, alterados: files.size, chamadas_migradas: migrated }));
