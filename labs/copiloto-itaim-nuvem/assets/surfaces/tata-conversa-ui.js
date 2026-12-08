// Perguntar à Tatá (08/12). Um botão discreto no topo abre uma janela com as perguntas da operação; a resposta vem de
// tata-conversa.js (determinística, local, sem IA paga) e se atualiza a cada leitura sem piscar: só troca o conteúdo
// quando o texto muda. O balão de avisos aprovado não muda. A previsão do dia é lida do motor preditivo já publicado
// (/api/previsao-diaria) só quando a janela abre, no máximo a cada 10 min, e aparece sempre marcada como previsão.
import {PERGUNTAS,panorama,responder,previsaoDoDia} from './tata-conversa.js';

const ROTULO={fato:'Agora',estimativa:'Estimativa',previsao:'Previsão',acao:'Fazer',limite:'Limite'};
const SETOR={delivery:'Delivery',producao:'Produção',salao:'Salão',gerencia:'Gerência'};
const PREVISAO_MS=10*60_000;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hora=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(t);

/** HTML de uma resposta (exportado para teste). */
export function respostaView(r){
 return '<h3>'+esc(r.titulo)+'</h3><ul class="tata-conversa__itens">'+r.itens.map(x=>'<li data-tipo="'+esc(x.tipo)+'"><span>'+esc(ROTULO[x.tipo]??x.tipo)+'</span><p>'+esc(x.texto)+'</p></li>').join('')+'</ul>';
}

export function ligarConversa({assistant=null,setor=()=>'producao',fetcher=(...a)=>fetch(...a),doc=globalThis.document}={}){
 if(!doc?.querySelector)return {atualizar(){},abrir(){},estado:()=>null};
 let leitura=null,agora=null,fresca=false,pergunta='atencao',ultimoHtml='',prev=null,prevEm=0,prevBusy=false,dlg=null,btn=null;
 function montar(){
  if(dlg)return true;
  const tools=doc.querySelector('.real-header-tools');if(!tools)return false;
  btn=doc.createElement('button');btn.type='button';btn.id='tata-perguntar';btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-controls','tata-conversa');btn.setAttribute('aria-label','Perguntar à Tatá');
  btn.innerHTML='<img src="icons/tata-simbolo.svg" alt="" width="22" height="22"><span>Perguntar</span>';
  tools.insertBefore(btn,tools.querySelector('.real-session-menu'));
  dlg=doc.createElement('dialog');dlg.id='tata-conversa';dlg.setAttribute('aria-labelledby','tata-conversa-titulo');
  dlg.innerHTML='<div class="tata-conversa__topo"><img src="icons/tata-simbolo.svg" alt="" width="28" height="28"><div><h2 id="tata-conversa-titulo">Perguntar à Tatá</h2><small data-c="contexto"></small></div><button type="button" data-c="fechar" aria-label="Fechar">Fechar</button></div>'+
   '<section data-c="resposta" aria-live="polite"></section>'+
   '<h3 class="tata-conversa__outras">Outras perguntas</h3><nav class="tata-conversa__perguntas" aria-label="Perguntas">'+PERGUNTAS.map(p=>'<button type="button" data-q="'+p.id+'" aria-pressed="false">'+esc(p.texto)+'</button>').join('')+'</nav>'+
   '<form data-c="livre"><label for="tata-conversa-texto">Ou escreva</label><div><input id="tata-conversa-texto" type="text" maxlength="140" autocomplete="off" placeholder="Ex.: qual praça está atrasando?"><button type="submit">Perguntar</button></div></form>'+
   '<p class="tata-conversa__legenda">Agora = visto nesta leitura · Estimativa = pelo ritmo medido hoje · Previsão = modelo ou histórico, não é fato · A decisão é de quem está na operação.</p>';
  doc.body.appendChild(dlg);
  btn.addEventListener('click',abrir);
  dlg.querySelector('[data-c=fechar]').addEventListener('click',()=>dlg.close());
  dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
  dlg.addEventListener('close',()=>{btn.setAttribute('aria-expanded','false');btn.focus?.()});
  for(const b of dlg.querySelectorAll('[data-q]'))b.addEventListener('click',()=>{pergunta=b.dataset.q;dlg.querySelector('#tata-conversa-texto').value='';desenhar(true);dlg.scrollTop=0});
  dlg.querySelector('[data-c=livre]').addEventListener('submit',e=>{e.preventDefault();const t=dlg.querySelector('#tata-conversa-texto').value.trim();if(t){pergunta=t;desenhar(true);dlg.scrollTop=0}});
  return true;
 }
 async function buscarPrevisao(){
  if(prevBusy||Date.now()-prevEm<PREVISAO_MS)return;prevBusy=true;
  try{const q=await fetcher('/api/previsao-diaria',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(7000)});
   prev=q.ok?previsaoDoDia(await q.json(),Date.now()):null;prevEm=Date.now()}catch{prev=null;prevEm=Date.now()-PREVISAO_MS+60_000}
  finally{prevBusy=false}
  if(dlg?.open)desenhar(false);
 }
 function desenhar(forcar){
  if(!dlg)return;
  const s=setor(),now=agora??Date.now();
  let estados=null;try{estados=assistant?.estados?.()??null}catch{}
  const pan=panorama(fresca?leitura:{observed_at:leitura?.observed_at},now,{estados,setor:s,previsaoDia:prev});
  const r=responder(pergunta,pan);
  const html=respostaView(r);
  const ctx='Setor: '+(SETOR[s]??s)+(pan.semLeitura?' · sem leitura atual':' · leitura das '+hora(pan.observado));
  const c=dlg.querySelector('[data-c=contexto]');if(c.textContent!==ctx)c.textContent=ctx;
  for(const b of dlg.querySelectorAll('[data-q]')){const on=String(b.dataset.q===r.intencao&&PERGUNTAS.some(p=>p.id===pergunta));if(b.getAttribute('aria-pressed')!==on)b.setAttribute('aria-pressed',on)}
  if(forcar||html!==ultimoHtml){dlg.querySelector('[data-c=resposta]').innerHTML=html;ultimoHtml=html}
 }
 function abrir(){if(!montar())return;pergunta='atencao';dlg.querySelector('#tata-conversa-texto').value='';desenhar(true);
  if(!dlg.open){try{dlg.showModal()}catch{dlg.setAttribute('open','')}}
  btn.setAttribute('aria-expanded','true');dlg.querySelector('[data-q=atencao]')?.focus?.();buscarPrevisao()}
 montar();
 return {
  atualizar(v,now,fresh){leitura=v??null;agora=now;fresca=!!fresh&&!!v;if(!dlg&&!montar())return;if(dlg.open)desenhar(false)},
  abrir,
  estado:()=>({pergunta,aberta:!!dlg?.open,previsao:prev})
 };
}
