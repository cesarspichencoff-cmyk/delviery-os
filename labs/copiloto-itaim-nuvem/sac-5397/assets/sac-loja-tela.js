// Tela local do SAC (5397): busca /api/sac/chat e desenha com a MESMA sacListView da revisão i. Sem regra própria.
import {sacListView} from './sac-list-r114.js';
const alvo=document.getElementById('real-content'),lido=document.getElementById('sac-lido');
const hora=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(t);
let ocupado=false;
async function ler(){
 if(ocupado)return;ocupado=true;let x=null;
 try{const r=await fetch('/api/sac/chat?unit_id=ITAIM',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(8000)});
  x=(r.ok||r.status===503)&&(r.headers.get('content-type')||'').includes('application/json')?await r.json():null;}
 catch{x=null}
 finally{ocupado=false}
 alvo.innerHTML=sacListView(x,Date.now(),null);
 lido.textContent=Number.isFinite(x?.lido_em)?'Leitura das '+hora(x.lido_em)+'.':'';
}
ler();setInterval(()=>{if(!document.hidden)ler()},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)ler()});
