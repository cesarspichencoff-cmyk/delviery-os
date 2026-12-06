// Revisão 05/12-d, parte 3: Sacolas separa previsão de confirmado. Resumo no topo; as listas antigas ficam abaixo
// com nome do que são (regra de montagem × encaixe simulado). Âncora exata ou para sem gravar.
// Uso: node aplicar3.cjs <pasta-assets>
'use strict';
const fs=require('fs'),path=require('path');
const dir=process.argv[2];if(!dir)throw Error('uso: node aplicar3.cjs <pasta-assets>');
const files=new Map();const get=f=>{if(!files.has(f))files.set(f,fs.readFileSync(path.join(dir,f),'utf8'));return files.get(f)};
function swap(f,a,b){const s=get(f);const n=s.split(a).length-1;if(n!==1)throw Error(f+': âncora '+n+'x: '+a.slice(0,90));files.set(f,s.replace(a,()=>b))}
const main='operacao-real.js',adv='surfaces/embalagem-advice-ui.js';
if(get(main).includes('sacolas-resumo.js'))throw Error('parte 3 já aplicada');
swap(main,"import {expedicaoAgoraView} from './surfaces/expedicao-agora.js';","import {expedicaoAgoraView} from './surfaces/expedicao-agora.js';\nimport {sacolasResumoView} from './surfaces/sacolas-resumo.js';");
swap(main,"preserveDetails(content,avisoVigencia(d,clockS)+adviceView(v)+boxReferenceView(v)+packagingView(d,v))","preserveDetails(content,avisoVigencia(d,clockS)+sacolasResumoView(v)+packagingView(d,v)+adviceView(v)+boxReferenceView(v))");
swap(main,"<h2>Conferência de sacolas</h2><p>Confira as sacolas na montagem.</p><p>'+esc(rows.length)+' pedidos a conferir.</p></section>'","<h2>Regra de montagem · por pedido</h2><p>Previsão pela regra do documento; confira na bancada.</p></section>'");
swap(main,"ONE_BAG_RULE:'Sugestão: 1 sacola',UNKNOWN:'Embalagem a conferir'}","ONE_BAG_RULE:'Previsão: 1 sacola',UNKNOWN:'Sem regra aplicável'}");
swap(main,"MULTIPLE_RULE:'Sugestão: 2+ sacolas'","MULTIPLE_RULE:'Previsão: 2+ sacolas (latas ou garrafas)'");
swap(main,"MEASURE_EXTERNAL_BAGS:'Conferir separação'","MEASURE_EXTERNAL_BAGS:'Separação quente/frio · sem número'");
swap(adv,"<h2>Sugestão de montagem</h2><p>Sugestão · confira na montagem.</p>","<h2>Encaixe simulado · por pedido</h2><p>Simulação com medidas de catálogo, sem medição física; confira na montagem.</p>");
swap(adv,"CONSISTENT_SIMULATION:'Sugestões consistentes'","CONSISTENT_SIMULATION:'Simulação consistente'");
for(const [f,s] of files)fs.writeFileSync(path.join(dir,f),s);
console.log(JSON.stringify({ok:true,changed:[...files.keys()]}));
