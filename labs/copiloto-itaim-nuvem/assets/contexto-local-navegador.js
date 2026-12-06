/**
 * Faixa leve e única no Copiloto Itaim. Nenhuma tela, rotina do iFood,
 * login, posição do usuário ou novo estado de produção.
 */
const q=s=>document.querySelector(s);
let snapshot=null,fetching=null;
const HOLDER='contexto-live-itaim';
const WAZE='https://embed.waze.com/pt-BR/iframe?zoom=14&lat=-23.58260&lon=-46.67840';
const CET='https://www.cetsp.com.br/transito-agora/transito-nas-principais-vias.aspx';
const CGE='https://www.cgesp.org/v3/estacao.jsp?POSTO=1000635';
const HH=raw=>{
 const ms=Date.parse(raw||'');
 return Number.isFinite(ms)?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',
  hour:'2-digit',minute:'2-digit'}).format(new Date(ms)):null;
};
const setText=(el,value)=>{if(el&&el.textContent!==value)el.textContent=value;};
const liveView=()=>document.body.classList.contains('modo-itaim')&&
 !document.body.classList.contains('modo-painel')&&!!q('#superficie')&&(()=>{const p=new URLSearchParams(location.hash.split('?')[1]);return !p.has('tela')&&['previsao','fontes'].includes(p.get('menu'))})();
function make(){
 const bar=document.createElement('div');
 bar.id=HOLDER;
 bar.className='org-contexto-externo';
 bar.setAttribute('aria-label','Condições externas para o Itaim, fonte e horário de consulta');
 const m=document.createElement('div');m.className='org-contexto-externo__linha';
 const w=document.createElement('span');w.className='org-contexto-externo__clima';
 const t=document.createElement('span');t.className='org-contexto-externo__transito';
 const details=document.createElement('details');details.className='org-contexto-externo__mapa';
 const sum=document.createElement('summary');sum.textContent='Ver trânsito no mapa';
 const inside=document.createElement('div');inside.className='org-contexto-externo__mapa-corpo';
 const explanation=document.createElement('p');
 explanation.textContent='Mapa Waze centralizado no TATÁ Itaim (Rua João Cachoeira, 278), usando localização pública aproximada. Não é ETA do motoboy nem comprovação do efeito sobre cada entrega.';
 inside.append(explanation);
 const a=document.createElement('a');a.href=CET;a.target='_blank';a.rel='noopener noreferrer';
 a.textContent='CET · condições da Zona Oeste';
 inside.append(a);
 details.append(sum,inside);
 details.addEventListener('toggle',()=>{
  if(!details.open||inside.querySelector('.org-contexto-externo__frame'))return;
  const frame=document.createElement('a');
  frame.className='org-contexto-externo__frame';
  frame.title='Mapa Waze centralizado na Rua João Cachoeira, 278, Itaim Bibi';
  frame.loading='lazy';
  frame.referrerPolicy='no-referrer';
  frame.href=WAZE;frame.target='_blank';frame.rel='noopener noreferrer';frame.textContent='Abrir mapa Waze em nova aba';
  inside.prepend(frame);
 });
 const source=document.createElement('small');source.className='org-contexto-externo__fonte';
 const sourceW=document.createElement('a');sourceW.href=CGE;sourceW.target='_blank';
 sourceW.rel='noopener noreferrer';sourceW.textContent='CGE Pinheiros';
 const sourceT=document.createElement('a');sourceT.href=CET;sourceT.target='_blank';
 sourceT.rel='noopener noreferrer';sourceT.textContent='CET Zona Oeste';
 const sep=document.createTextNode(' · ');
 source.append(sourceW,sep,sourceT);
 m.append(w,t,details);
 bar.append(m,source);
 return bar;
}
function ensure(){
 const host=q('#superficie');
 if(!host)return;
 let b=q('#'+HOLDER);
 if(!liveView()){if(b)b.remove();return;}
 if(!b){
  b=make();
  const target=host.querySelector('.turno-conteudo');if(!target)return;target.append(b);
 }
 render(b);
}
function render(el=q('#'+HOLDER)){
 if(!el)return;
 const w=el.querySelector('.org-contexto-externo__clima'),
       t=el.querySelector('.org-contexto-externo__transito');
 const age=snapshot?.atualizado_em?Date.now()-Date.parse(snapshot.atualizado_em):Infinity;
 if(!snapshot||!Number.isFinite(age)||age<0||age>11*60_000){
   setText(w,'Itaim · temperatura regional aguardando fonte');
   setText(t,'Trânsito Oeste · sem leitura verificada');
   el.dataset.estado='indisponivel';return;
 }
 const c=snapshot.clima,tr=snapshot.transito;
 const hora=HH(snapshot.consultado_em)||'—';
 const deg=typeof c?.temperatura_c==='number'&&c.temperatura_c>=-5&&c.temperatura_c<=50;
 const hum=typeof c?.umidade_pct==='number'&&c.umidade_pct>=0&&c.umidade_pct<=100;
 setText(w,deg?('Itaim · ref. CGE Pinheiros · '+c.temperatura_c.toFixed(1).replace('.',',')+' °C'+
  (hum?' · UR '+Math.round(c.umidade_pct)+'%':'')+' · consulta '+hora):
  ('Itaim · temperatura regional indisponível · consulta '+hora));
 w.title='Local da operação: Rua João Cachoeira, 278, Itaim Bibi. A temperatura exibida é da estação CGE Pinheiros, NÃO medida no restaurante. Hora exibida é a da consulta, não do sensor.';
 const km=tr?.estado==='regional_sem_hora_medicao'&&typeof tr.lentidao_km==='number'&&
   tr.lentidao_km>=0&&tr.lentidao_km<=900;
 setText(t,km?('CET Oeste · '+tr.lentidao_km.toFixed(1).replace('.',',')+
 ' km de lentidão · consulta '+hora):
 ('CET Oeste · sem medição confirmada · consulta '+hora));
 t.title='Indicador regional, não é velocidade nem tempo de trajeto. Serviço detalhado pode estar indisponível.';
 el.dataset.estado=deg||km?'parcial':'indisponivel';
}
async function update(){
 if(fetching||!liveView()||document.hidden)return fetching;
 fetching=(async()=>{
  try{
   const controller=new AbortController();
   const alarm=setTimeout(()=>controller.abort(),8500);
   try{
    const r=await fetch('/api/contexto-local',{cache:'no-store',
      headers:{accept:'application/json'},signal:controller.signal});
    if(!r.ok)throw Error('source_status');
    const data=await r.json();
    if(data.versao!=='ambiente-itaim-v1-20261123'||data.unidade!=='ITAIM')
      throw Error('source_format');
    snapshot=data;
   }finally{clearTimeout(alarm)}
  }catch{snapshot=null}
  ensure();
 })().finally(()=>{fetching=null});
 return fetching;
}
const host=q('#superficie');
if(host){
 const obs=new MutationObserver(()=>ensure());
 obs.observe(host,{childList:true,subtree:true});
 ensure();
 setInterval(()=>{if(liveView())void update()},75_000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void update()});
 window.addEventListener('online',()=>void update());
 window.addEventListener('hashchange',()=>{queueMicrotask(ensure);setTimeout(update,100)});
 // Não consulta fonte externa quando o usuário está fora do Copiloto do Itaim.
 setTimeout(()=>{if(liveView())void update()},1000);
}
