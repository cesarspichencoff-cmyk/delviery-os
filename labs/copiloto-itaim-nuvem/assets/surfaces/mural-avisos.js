// Mural de avisos da gerência nas estações touch (09/12-af, missão Central). Só lê /api/central/avisos: o servidor devolve
// os avisos em vigor para o setor da estação logada (Delivery, Salão, Sushi, Bar) e nada para outras contas. Visual
// próprio (papel creme com alfinete, abaixo do cabeçalho), nunca o balão nem a cor das notificações da Kai; não toca, não
// pisca, não abre sozinho. Sem leitura: o mural some (nunca mostra um aviso velho como se valesse agora).
const MS=120000;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const hm=ms=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);
const PINO='<svg class="mural-aviso__ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 10h3l7.5-4.5v13L7 14H4z"/><path d="M7 14v4.5h3"/><path d="M18 9.5a3.5 3.5 0 0 1 0 5"/></svg>';
export function muralHTML(avisos,agora=Date.now()){
 const vivos=(Array.isArray(avisos)?avisos:[]).filter(a=>a&&typeof a.titulo==='string'&&Number.isFinite(a.inicio)&&a.inicio<=agora&&(a.fim==null||a.fim>agora));
 if(!vivos.length)return '';
 return '<section class="mural" aria-label="Avisos da gerência">'+vivos.slice(0,3).map(a=>'<article class="mural-aviso mural-aviso--'+(a.prioridade==='alta'?'alta':'normal')+'">'+PINO+'<div><b>'+esc(a.titulo)+'</b>'+(a.texto?'<p>'+esc(a.texto).replace(/\n/g,'<br>')+'</p>':'')+'<small>'+(a.prioridade==='alta'?'Prioridade · ':'')+'Aviso da gerência'+(a.fim?' · até '+hm(a.fim):'')+'</small></div></article>').join('')+(vivos.length>3?'<p class="mural-mais">e mais '+(vivos.length-3)+' na Central</p>':'')+'</section>';
}
async function ler(){
 const alvo=document.getElementById('mural-avisos');if(!alvo||document.visibilityState!=='visible')return;
 let j=null;try{const r=await fetch('/api/central/avisos',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000)});j=r.ok?await r.json():null}catch{j=null}
 alvo.innerHTML=j?.lugar?muralHTML(j.avisos):'';
}
if(typeof document!=='undefined'){
 const h=document.querySelector('.real-header');
 if(h&&!document.getElementById('mural-avisos')){const d=document.createElement('div');d.id='mural-avisos';h.insertAdjacentElement('afterend',d)}
 void ler();setInterval(()=>void ler(),MS);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void ler()});
}
