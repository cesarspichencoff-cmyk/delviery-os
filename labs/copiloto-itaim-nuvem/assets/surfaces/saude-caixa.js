// Gerência · saúde do caixa (revisão 07/12-q). Uma linha discreta no topo da Gestão: "tudo funcionando" quando está tudo
// bem; só quando algo pesa na operação aparece o problema, desde quando, o impacto, o que a recuperação tentou e como está.
// Lê /api/gerencia/saude-caixa (só gerência; para os demais a rota responde 401 e nada aparece). Relê a cada 60 s.
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RELER_MS=60_000;
const hm=iso=>{if(!iso)return '—';const d=new Date(iso);if(Number.isNaN(+d))return '—';return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d).replace(':','h')};
const dia=iso=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit'}).format(new Date(iso));
const quando=(iso,agora)=>{if(!iso)return '—';const hoje=dia(new Date(agora).toISOString())===dia(iso);return (hoje?'':dia(iso)+' ')+hm(iso)};
let estado={dados:null,lido:0,carregando:false},redesenhar=()=>{},buscar=(...a)=>fetch(...a);
export function ligarSaude(render,fetcher){redesenhar=render;if(fetcher)buscar=fetcher}
async function ler(){
 estado.carregando=true;
 try{const r=await buscar('/api/gerencia/saude-caixa',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
  estado={dados:r.ok?await r.json():null,lido:Date.now(),carregando:false}}
 catch{estado={...estado,lido:Date.now(),carregando:false}}
 redesenhar();
}
export function cartaoSaude(agora=Date.now()){
 if(!estado.carregando&&agora-estado.lido>RELER_MS)ler();
 if(!estado.dados)return ''; // 401 (não é gerência), erro ou ainda lendo: nada aparece
 const d=estado.dados,s=d.saude;
 if(d.estado==='SEM_NOTICIA'){
  const desde=s?.em??d.recebido_em;
  return '<section class="saude-caixa saude-caixa--alerta" data-saude-caixa role="status"><b>Caixa sem comunicação</b> desde '+esc(quando(desde,agora))+'. Impacto: as telas e as automações podem estar paradas. O supervisor do caixa religa sozinho o que estiver fora; se o caixa estiver desligado, ligue e entre no Windows.</section>';
 }
 const fora=Object.values(s?.componentes??{}).filter(c=>!c.ok).length;
 if(!s?.problemas?.length)return '<p class="saude-caixa saude-caixa--ok" data-saude-caixa><small>Caixa: '+(fora?esc(fora)+' componente(s) se recuperando, sem impacto na operação':'tudo funcionando')+' · conferido às '+esc(hm(s?.em))+'</small></p>';
 return '<section class="saude-caixa saude-caixa--alerta" data-saude-caixa role="status"><b>Caixa: '+esc(s.problemas.length)+(s.problemas.length===1?' problema':' problemas')+'</b> · conferido às '+esc(hm(s.em))+'<ul>'+
  s.problemas.map(p=>'<li><b>'+esc(p.problema)+'</b> desde '+esc(quando(p.desde,agora))+'. Impacto: '+esc(p.impacto)+'. Recuperação: '+esc(p.tentativa)+'. Agora: '+esc(p.situacao)+'.</li>').join('')+'</ul></section>';
}
