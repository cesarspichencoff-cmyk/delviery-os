// Revisão 05/12-d, parte 2: Expedição reorganizada (agir agora, prontos, motoboys na loja, rota, praças) e estilo
// dos níveis da assistente. Mesmo padrão: âncora exata ou para sem gravar.  Uso: node aplicar2.cjs <pasta-assets>
'use strict';
const fs=require('fs'),path=require('path');
const dir=process.argv[2];if(!dir)throw Error('uso: node aplicar2.cjs <pasta-assets>');
const files=new Map();const get=f=>{if(!files.has(f))files.set(f,fs.readFileSync(path.join(dir,f),'utf8'));return files.get(f)};
function swap(f,a,b,count=1){const s=get(f);const n=s.split(a).length-1;if(n!==count)throw Error(f+': âncora encontrada '+n+'x (esperado '+count+'): '+a.slice(0,90));files.set(f,s.split(a).join(b))}
const main='operacao-real.js';
if(get(main).includes('expedicao-agora.js'))throw Error('parte 2 já aplicada');
swap(main,"import {comLente} from './surfaces/relogio-leitura.js';","import {comLente} from './surfaces/relogio-leitura.js';\nimport {expedicaoAgoraView} from './surfaces/expedicao-agora.js';");
// Expedição não depende da lista do delivery: abre pelo Gestor (motoboys, produção, contagens) e pelas Entregas.
swap(main,"if(['atrasos','rua'].includes(menu)&&v?.delivery?.status!=='OBSERVED_PARTIAL'){updateAgora(content,attentionStrip(v));return}",
 "if(menu==='rua'&&v?.delivery?.status!=='OBSERVED_PARTIAL'){updateAgora(content,expedicaoAgoraView(v));return}\n if(menu==='atrasos'&&v?.delivery?.status!=='OBSERVED_PARTIAL'){updateAgora(content,attentionStrip(v));return}");
swap(main,"if(menu==='rua'){updateAgora(content,avisoVigencia(d,clockS)+attentionStrip(v)+shippingView(d,v));return}",
 "if(menu==='rua'){updateAgora(content,expedicaoAgoraView(v)+'<details class=\"real-card\" id=\"exp-historico\"><summary>Histórico do dia no iFood</summary>'+avisoVigencia(d,clockS)+shippingView(d,v)+'</details>');return}");
// Histórico: sai a contagem de encerrados e o grupo "Status indisponível" (não ajudam a decidir nada no turno).
swap(main,"return '<section class=\"real-card\"><h2>Expedição</h2><p>Status no iFood · '+esc(e.closed)+' encerrados/cancelados.</p></section>'+Object.entries(e.groups).map(",
 "return Object.entries(e.groups).filter(([k])=>k!=='UNKNOWN').map(");
const css=get('operacao-real.css');
files.set('operacao-real.css',css+`
/* Revisão 05/12-d: níveis da assistente e da Expedição */
#tata-assistente .tata-assistente__texto{flex:1;gap:2px}
#tata-assistente small[data-nivel-rotulo]{font:700 11px/1.2 system-ui;letter-spacing:.04em;text-transform:uppercase;opacity:.8}
#tata-assistente[data-nivel=critico]{border-left:6px solid #b3261e;background:#f4d6cc}
#tata-assistente[data-nivel=atencao]{border-left:6px solid #b97800}
.expedicao-agora .exp-lista{list-style:none;padding:0;margin:6px 0 12px}
.expedicao-agora .exp-lista li{padding:8px 10px;margin:6px 0;border-radius:10px;background:rgba(255,255,255,.04);border-left:4px solid transparent}
.expedicao-agora .exp-lista li[data-nivel=critico]{border-left-color:#e0674f;background:rgba(224,103,79,.12)}
.expedicao-agora .exp-lista li[data-nivel=atencao]{border-left-color:#e0a73a}
.expedicao-agora .exp-lista li strong{display:inline-block;margin-top:4px}
`);
for(const [f,s] of files)fs.writeFileSync(path.join(dir,f),s);
console.log(JSON.stringify({ok:true,changed:[...files.keys()]}));
