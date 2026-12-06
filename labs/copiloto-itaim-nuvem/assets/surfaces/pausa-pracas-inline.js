// Gestão de praças integrada ao DeliveryOS Itaim. Sem escrita no Gestor/iFood.
import { catalogoPracasItaim } from './pausa-catalogo-itaim.js';
const PA=[['combinados','Combinados'],['duplas','Duplas'],['enrolados','Enrolados'],['enrolados_quentes','Sushi Quentes'],['cozinha_quentes','Cozinha'],['bar_bebidas','Bar'],['montagem_outros','Montagem'],['sobremesa','Sobremesas'],['almoco_executivo','Almoço executivo']];
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let praca='enrolados',fonte=null,ocupado=false;
function ativa(){const p=new URLSearchParams(location.hash.split('?')[1]);return /^#\/copiloto(?:\?|$)/.test(location.hash)&&p.get('unidade')==='ITAIM'&&p.get('menu')==='pracas'&&!p.has('tela')}
function referencia(id){return catalogoPracasItaim.filter(x=>x.praca===id||(x.dependentes||[]).includes(id))}
function numero(id){
 if(!fonte?.disponivel||fonte.leitura_velha||fonte.conferencia_ativa===false)return null;
 if(id==='almoco_executivo'||id==='sobremesa')return null;
 const gr=(fonte.previa_por_praca?.grupos||[]).filter(g=>g.praca===id);
 if(!gr.length)return null;
 const itens=gr.flatMap(g=>g.itens||[]).filter(x=>x.etapa==='em preparo');
 const unidades=itens.reduce((n,x)=>n+(Number.isSafeInteger(x.quantidade)&&x.quantidade>0?x.quantidade:0),0);
 const pedidos=new Set(itens.map(x=>x.chave_gestor).filter(Boolean)).size;
 const atrasados=(fonte.medicao_itaim?.atrasos_por_praca||[]).filter(x=>x.praca===id).reduce((n,x)=>n+(Array.isArray(x.pedidos)?x.pedidos.length:0),0);
 return{unidades,pedidos,atrasados};
}
function css(){
 if(document.querySelector('style[data-pausa-inline]'))return;
 const s=document.createElement('style');s.dataset.pausaInline='sim';
 s.textContent=[
 '.pausa-itaim{margin:12px 0 15px;background:#1b2733;color:#edf2f8;border:1px solid #526274;border-radius:12px;font:14px system-ui,-apple-system,sans-serif}',
 '.pausa-itaim>summary{cursor:pointer;padding:16px;min-height:38px}.pausa-itaim strong{font-weight:700}.pausa-interno{padding:0 14px 16px}',
 '.pausa-aviso{background:#342b20;color:#f3dab0;border-radius:9px;padding:12px;line-height:1.5}',
 '.pausa-contagem{margin:10px 0;color:#c3d2df;font-size:13px}.pausa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(142px,1fr));gap:8px}',
 '.pausa-grid button{background:#283a49;color:#f5f6f7;border:1px solid #657d90;padding:12px;border-radius:9px;text-align:left;cursor:pointer;min-height:64px}',
 '.pausa-grid button[aria-pressed=true]{border:2px solid #e8c47c;background:#454130}.pausa-grid small{display:block;color:#b8c8d8;margin-top:4px}',
 '.pausa-detalhe{margin-top:14px;background:#233240;border:1px solid #455e72;border-radius:10px;padding:13px}',
 '.pausa-detalhe p{line-height:1.5}.pausa-detalhe summary{padding:10px;cursor:pointer}.pausa-detalhe ol{max-height:250px;overflow:auto;padding-left:23px}',
 '.pausa-detalhe li{padding:4px 0}.pausa-detalhe a,.pausa-detalhe button{display:inline-block;margin:7px 8px 3px 0;padding:11px;border-radius:8px;background:#e2eaf1;color:#142534;border:1px solid #a3b3c0;font-size:13px;text-decoration:none;font-weight:bold;cursor:pointer}',
 '@media(max-width:530px){.pausa-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.pausa-detalhe a,.pausa-detalhe button{display:block;text-align:center}}'
 ].join('');
 document.head.append(s);
}
function montar(){
 css();
 const main=$('conteudo'),superficie=$('superficie');if(!main||!superficie)return;
 if(!$('pausa-itaim')){const p=document.createElement('details');p.className='pausa-itaim';p.id='pausa-itaim';
 p.innerHTML='<summary><strong>Pausar por praça</strong> · acompanhamento ao vivo e pausa assistida</summary><div class="pausa-interno">'+
 '<p class="pausa-aviso"><b>Consulta operacional.</b> O Copiloto não altera a disponibilidade no iFood. Para pausar de fato, aplique no Gestor e confira os produtos. Não considere uma praça pausada pelo clique nesta tela.</p>'+
 '<div id="pausa-fonte" class="pausa-contagem">Aguardando leitura da fonte.</div><div id="pausa-opcoes" class="pausa-grid"></div><div id="pausa-detalhe"></div></div>';
 main.append(p);botoes();detalhe();}
 $('pausa-itaim').hidden=!ativa();
}
function botoes(){
 const a=$('pausa-opcoes');if(!a)return;
 a.innerHTML=PA.map(([id,rotulo])=>{const n=numero(id);
 const texto=n?n.pedidos+' pedidos · '+n.unidades+' unidades'+(n.atrasados?' · '+n.atrasados+' atrasados':''):'Sem medição confirmada';
 return '<button type="button" data-pausa-id="'+esc(id)+'" aria-pressed="'+(id===praca?'true':'false')+'"><b>'+esc(rotulo)+'</b><small>'+esc(texto)+'</small></button>';}).join('');
}
function detalhe(){
 const a=$('pausa-detalhe');if(!a)return;const rot=PA.find(x=>x[0]===praca)?.[1]||praca,r=referencia(praca),n=numero(praca);
 const texto=n?n.pedidos+' pedidos em preparo, '+n.unidades+' unidades, '+n.atrasados+' atrasados':'Sem medição da praça nesta leitura.';
 const ex=r.filter(x=>x.codigo).length;
 const especial=praca==='almoco_executivo'?'<p><b>Almoço executivo</b> é agrupamento comercial, não praça. Verifique os combos e suas dependências antes da mudança.</p>':'';
 a.innerHTML='<div class="pausa-detalhe"><h3>'+esc(rot)+' · preparar pausa</h3><p><b>Operação agora:</b> <span id="pausa-contagem-live">'+esc(texto)+'</span></p>'+
 '<p><b>Lista de referência:</b> '+r.length+' produtos; '+ex+' com código histórico. O cadastro real do iFood pode ter outros itens, opções e combos.</p>'+especial+
 '<details><summary>Ver itens para conferir ('+r.length+')</summary><ol>'+r.map(x=>'<li>'+esc(x.nome)+' · '+esc(x.codigo||'sem código confirmado')+' · '+esc(x.origem)+'</li>').join('')+'</ol></details>'+
 '<p class="pausa-aviso">Para pausar de verdade: abra o Gestor, escolha os produtos/categoria, verifique combos e complementos e confirme a indisponibilidade. A tela não envia a pausa automaticamente.</p>'+
 '<button type="button" data-pausa-copiar>Copiar lista de conferência</button><a href="https://gestordepedidos.ifood.com.br/" rel="noopener noreferrer" target="_blank">Abrir Gestor para pausar</a>'+
 '<p id="pausa-retorno" class="pausa-contagem">Pausa real: não executada.</p></div>';
}
function status(erro=false){
 const x=$('pausa-fonte');if(!x)return;
 if(erro||!fonte?.disponivel||fonte.leitura_velha){x.textContent='Dados do Gestor ausentes ou antigos. Não interpretar como zero pedidos.';return;}
 const d=Date.parse(fonte.lido_em||fonte.gravado_em||'');
 const h=Number.isFinite(d)?new Date(d).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'}):'horário desconhecido';
 x.textContent=(document.getElementById('aviso-homologacao')?'Cenário fictício · ':'Leitura do Gestor · ')+h+(fonte.conferencia_ativa===false?' · Teknisa sem conferência':'')+' · atualiza em 15 segundos';
}
async function atualizar(){
 if(!ativa()||document.hidden||ocupado)return;
 ocupado=true;
 try{const r=await fetch('/api/copiloto?unit_id=ITAIM&pedidos=1',{cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('SEM_REDE');const j=await r.json();fonte=j.operacao_ifood;status(false);}
 catch{fonte=null;status(true);}finally{ocupado=false;botoes();const a=$('pausa-contagem-live'),n=numero(praca);if(a)a.textContent=n?n.pedidos+' pedidos em preparo, '+n.unidades+' unidades, '+n.atrasados+' atrasados':'Sem medição da praça nesta leitura.';}
}
document.addEventListener('click',async ev=>{
 const b=ev.target instanceof Element?ev.target.closest('[data-pausa-id],[data-pausa-copiar]'):null;
 if(!b||!$('pausa-itaim')?.contains(b))return;
 if(b.dataset.pausaId){praca=b.dataset.pausaId;botoes();detalhe();return;}
 const r=referencia(praca),nome=PA.find(x=>x[0]===praca)?.[1]||praca;
 const texto=['TATÁ ITAIM · CONFERÊNCIA DA PRAÇA '+nome,'NÃO É PROVA DE PAUSA NO IFOOD',...r.map(x=>(x.codigo||'SEM CÓDIGO')+' · '+x.nome)].join('\n');
 const retorno=$('pausa-retorno');try{await navigator.clipboard.writeText(texto);if(retorno)retorno.textContent='Lista copiada: conferir e pausar manualmente no Gestor.';}
 catch{if(retorno)retorno.textContent='Cópia indisponível: use a lista acima para conferir no Gestor.';}
});
function ligar(){montar();if(ativa())void atualizar();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ligar,{once:true});else ligar();
window.addEventListener('hashchange',ligar);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)ligar()});
setInterval(()=>{montar();void atualizar()},15000);
