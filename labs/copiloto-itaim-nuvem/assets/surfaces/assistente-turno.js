// Assistente do turno (mascote Tatá): um aviso por vez, só a partir de sinais observados nesta leitura.
// Aprende com o uso da equipe: tipo de aviso dispensado 3 vezes seguidas sem abrir fica em silêncio
// até o fim do dia (e diz isso). Nada de nota, reclamação ou chat: essas fontes não chegam à nuvem.
import {turnoSignals} from './turno-alertas.js';
const DAY=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(Date.now());
const KEY='tata-assistente-turno-v1';
const load=()=>{try{const s=JSON.parse(localStorage.getItem(KEY)??'null');if(s&&s.day===DAY())return s}catch{}return {day:DAY(),seen:{},ignored:{},muted:{}}};
const save=s=>{try{localStorage.setItem(KEY,JSON.stringify(s))}catch{}};
const RULES=[
 {kind:'pronto-parado',min:15,text:x=>x.id+' está pronto há '+x.minutes+' min e não saiu. Vale olhar a expedição.'},
 {kind:'motoboy-esperando',min:5,text:x=>x.detail.split(' · ')[0]+' · '+x.id+' ainda em preparo. Dá para puxar na praça?'},
 {kind:'preparo-longo',min:40,text:x=>x.id+': '+x.detail+'. Fique de olho neste pedido.'},
 {kind:'sacolas',min:0,text:x=>x.id+' vai em '+x.detail.replace(' de referência','')+'. Separe antes de chamar o motoboy.'}
];
const BULK=[{kind:'so-quentes',at:5,text:n=>n+' pedidos só de quentes em preparo agora. Sushi Quentes e Cozinha vão apertar.'}];
export function createAssistant(){
 let state=load(),shown=null,timer=null;
 const host=()=>{let el=document.getElementById('tata-assistente');if(!el){el=document.createElement('aside');el.id='tata-assistente';el.setAttribute('role','status');el.setAttribute('aria-live','polite');el.hidden=true;document.body.appendChild(el)}return el};
 function hide(){clearTimeout(timer);const el=document.getElementById('tata-assistente');if(el){el.hidden=true;el.innerHTML=''}shown=null}
 function dismiss(opened){if(!shown)return;state=load();const k=shown.kind;state.seen[shown.key]=1;
  if(opened)state.ignored[k]=0;else{state.ignored[k]=(state.ignored[k]??0)+1;if(state.ignored[k]>=3)state.muted[k]=1}
  save(state);const muted=!opened&&state.muted[k];hide();
  if(muted){const el=host();el.innerHTML='<img src="icons/tata-simbolo.svg" alt="" width="28" height="28"><p>Entendi: não aviso mais «'+k.replace('-',' ')+'» hoje. Continua nas bolinhas.</p>';el.hidden=false;timer=setTimeout(hide,6000)}}
 function show(c){const el=host();shown=c;
  el.innerHTML='<img src="icons/tata-simbolo.svg" alt="" width="28" height="28"><p></p><div><button type="button" data-a="ver">Ver</button><button type="button" data-a="ok" aria-label="Dispensar aviso">Ok</button></div>';
  el.querySelector('p').textContent=c.text;el.hidden=false;
  el.querySelector('[data-a=ver]').onclick=()=>{const d=document.getElementById('turno-sinal-'+c.kind);dismiss(true);if(d){d.open=true;d.scrollIntoView({behavior:'smooth',block:'center'})}else location.hash='#/copiloto?unidade=ITAIM&menu=agora'};
  el.querySelector('[data-a=ok]').onclick=()=>dismiss(false);
  clearTimeout(timer);timer=setTimeout(()=>{if(shown===c)hide()},45000)}
 return {
  update(v,now,fresh){
   if(!fresh){if(shown)hide();return}
   let s;try{s=turnoSignals(v,now)}catch{s=null}if(!s)return;
   state=load();const by=Object.fromEntries(s.map(x=>[x.id,x]));const cands=[];
   for(const r of RULES){if(state.muted[r.kind])continue;for(const x of by[r.kind]?.list??[])if((x.minutes??0)>=r.min)cands.push({kind:r.kind,key:r.kind+':'+x.key,text:r.text(x),weight:(x.minutes??0)})}
   for(const b of BULK){const n=by[b.kind]?.list?.length??0;const step=Math.floor(n/b.at);if(!state.muted[b.kind]&&step>=1)cands.push({kind:b.kind,key:b.kind+':'+step,text:b.text(n),weight:0})}
   if(shown&&!cands.some(c=>c.key===shown.key))hide();if(shown)return;
   const next=cands.filter(c=>!state.seen[c.key]).sort((a,b)=>RULES.findIndex(r=>r.kind===a.kind)-RULES.findIndex(r=>r.kind===b.kind)||b.weight-a.weight)[0];
   if(next)show(next);
  },
  clear(){hide()}
 };
}
