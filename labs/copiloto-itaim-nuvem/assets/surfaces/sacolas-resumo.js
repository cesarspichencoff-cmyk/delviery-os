import {agora as __agoraLeitura} from './relogio-leitura.js';
// Sacolas, revisão 05/12-d: um resumo que separa PREVISÃO de CONFIRMADO, antes das listas que já existiam.
// Hoje o sistema tem duas previsões independentes e nenhuma contagem confirmada:
//  - regra de montagem (`regraDeVolumes`: documento da revisão + regra Academia de latas/garrafas);
//  - encaixe simulado (`packaging_advice`: caixas de catálogo em sacolas de catálogo, folga nominal, kits não
//    confirmados).
// Todo contrato de leitura exige `physical_count === null`: a montagem real não chega ao sistema. Por isso o
// confirmado é sempre "sem registro". Nunca vira zero, nunca vira a previsão.
// Divergência = as duas previsões, para o mesmo pedido, dão número de sacolas diferente. Isso mostra o quanto a
// previsão é instável, mas não diz qual está certa.
import {regraDeVolumes} from './volumes-academia-v124.js';
import {adviceByRevision} from './embalagem-advice-ui.js';
import {validGestorStatus} from './gestor-status-native.contract.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

/** Contagens das duas previsões e onde divergem. Exportado para teste. */
export function resumoSacolas(v,now=__agoraLeitura()){
 const orders=v?.delivery?.status==='OBSERVED_PARTIAL'&&Array.isArray(v.delivery.orders)?v.delivery.orders:null;
 if(!orders)return null;
 const ativos=orders.filter(o=>o.gestor?.estado!=='TERMINAL_RECORDED'),advice=adviceByRevision(v,now);
 const regra={uma:0,duas_ou_mais:0,separacao:0,divergentes:0,sem_regra:0},encaixe={consistente:0,referencia:0,conferir:0,incompleto:0,sem_simulacao:0};
 let comparaveis=0,divergem=0,separacaoSimula2=0;const exemplos=[];
 for(const o of ativos){
  const r=regraDeVolumes(o);
  if(r.group==='ONE_BAG_RULE')regra.uma++;else if(r.group==='MULTIPLE_RULE')regra.duas_ou_mais++;else if(r.group==='MEASURE_EXTERNAL_BAGS')regra.separacao++;else if(r.group==='RULE_CONFLICT')regra.divergentes++;else regra.sem_regra++;
  const a=advice.get(o.ref+'|'+o.revisao);
  if(!a)encaixe.sem_simulacao++;else if(a.state==='CONSISTENT_SIMULATION')encaixe.consistente++;else if(a.state==='HUMAN_RULE_REFERENCE')encaixe.referencia++;else if(a.state==='REVIEW')encaixe.conferir++;else encaixe.incompleto++;
  if(r.group==='MEASURE_EXTERNAL_BAGS'&&a&&['CONSISTENT_SIMULATION','HUMAN_RULE_REFERENCE'].includes(a.state)&&a.sizes.length>=2)separacaoSimula2++;
  const nRegra=r.group==='ONE_BAG_RULE'?1:r.group==='MULTIPLE_RULE'?r.minimum:null;
  const nEncaixe=a&&['CONSISTENT_SIMULATION','HUMAN_RULE_REFERENCE'].includes(a.state)?a.sizes.length:null;
  if(nRegra!==null&&nEncaixe!==null){comparaveis++;
   // MULTIPLE_RULE é mínimo: só diverge se o encaixe der menos que o mínimo.
   const diverge=r.group==='MULTIPLE_RULE'?nEncaixe<nRegra:nEncaixe!==nRegra;
   if(diverge){divergem++;if(exemplos.length<5)exemplos.push({codigo:o.codigo_curto??null,regra:r.group==='MULTIPLE_RULE'?'mínimo '+nRegra:String(nRegra),encaixe:a.sizes.join(' + ')})}}
 }
 // Regra única (11/12): "ativos" oficiais vêm só do Gestor (preparo + prontos + rota + aguardando aceite). A lista do
 // leitor só traz o estado do Gestor quando é encerramento; o que sobra aqui é "sem encerramento registrado", não ativo.
 const g=validGestorStatus(v?.gestor_status,v?.observed_at,now)?v.gestor_status:null;
 return {ativos:ativos.length,ativos_gestor:g?g.preparo+g.prontos+g.rota+g.aceite:null,regra,encaixe,comparaveis,divergem,exemplos,separacao_simula_2_ou_mais:separacaoSimula2,confirmados:null};
}

const linha=(rotulo,n)=>n?'<li>'+esc(rotulo)+': <strong>'+esc(n)+'</strong></li>':'';
export function sacolasResumoView(v,now=__agoraLeitura(),confirmadas=null){
 const x=resumoSacolas(v,now);
 if(!x)return '<section class="real-card" data-sacolas-resumo><h2>Sacolas</h2><p>Sem lista de pedidos nesta leitura. Nenhuma previsão nem confirmação a mostrar.</p></section>';
 const r=x.regra,e=x.encaixe;
 return '<section class="real-card" data-sacolas-resumo><h2>Sacolas · só previsão</h2>'
  +(confirmadas instanceof Map&&confirmadas.size?'<p data-sacolas-confirmado><strong>Confirmado pela equipe hoje: '+esc(confirmadas.size)+' '+(confirmadas.size===1?'pedido':'pedidos')+'</strong> (aviso de sacolas enviado pelo canal do caixa): '+[...confirmadas].slice(-8).map(([c,n])=>'#'+esc(c)+' · '+esc(n)+' sacolas').join(' · ')+'. Os demais seguem só previsão.</p>':'<p data-sacolas-confirmado><strong>Confirmado na montagem: sem registro.</strong> A contagem física das sacolas não chega ao sistema; tudo abaixo é previsão para conferir na bancada. Conferiu? Use “Avisar sacolas” acima: o aviso confirmado passa a contar aqui.</p>')
  +'<p data-ativos-gestor="'+esc(x.ativos_gestor??'')+'"><strong>Ativos no Gestor: '+(x.ativos_gestor===null?'sem leitura agora':esc(x.ativos_gestor))+'.</strong> A previsão abaixo usa a lista do leitor: '+esc(x.ativos)+' pedidos sem encerramento registrado'+(x.ativos_gestor!==null&&x.ativos>x.ativos_gestor?', '+esc(x.ativos-x.ativos_gestor)+' a mais que o Gestor, a conferir':'')+'.</p>'+'<h3>Previsão pela regra de montagem · '+esc(x.ativos)+' pedidos da lista do leitor</h3><ul>'
  +linha('1 sacola',r.uma)+linha('2 ou mais sacolas (latas ou garrafas)',r.duas_ou_mais)+(r.separacao?'<li>Quente e frio separados dentro da sacola, sacolas externas a medir no balcão: <strong>'+esc(r.separacao)+'</strong>'+(x.separacao_simula_2_ou_mais?' · o encaixe simula 2 ou mais sacolas em '+esc(x.separacao_simula_2_ou_mais):'')+'</li>':'')+linha('Regras divergentes',r.divergentes)+linha('Sem regra aplicável',r.sem_regra)+'</ul>'
  +'<h3>Encaixe simulado das caixas</h3><ul>'
  +linha('Simulação consistente',e.consistente)+linha('Regra de referência confirmada pelo César',e.referencia)+linha('Encaixe a conferir',e.conferir)+linha('Dados incompletos',e.incompleto)+linha('Sem simulação',e.sem_simulacao)+'</ul>'
  +(x.comparaveis?'<p data-sacolas-divergencia>As duas previsões discordam em <strong>'+esc(x.divergem)+' de '+esc(x.comparaveis)+'</strong> pedidos comparáveis'+(x.exemplos.length?' (ex.: '+x.exemplos.map(y=>'comanda '+esc(y.codigo??'sem código')+': regra '+esc(y.regra)+' × encaixe '+esc(y.encaixe)).join('; ')+')':'')+'.</p>':'')
  +'<details><summary>Por que a previsão erra</summary><ul>'
  +'<li>Quente e frio vão separados <em>dentro</em> da sacola, sem sacola a mais (regra do César de 05/10/2026, gravada no motor da Academia). Sacola externa a mais só para 6 ou mais latas ou vinho/saquê de 720 ml junto de outros itens; fora disso, quando o motor não prova a quantidade, ela fica para medir no balcão.</li><li>O motor só reconhece lata quando o nome diz «lata» (Fanta Guaraná 350 ml e Sprite 350 ml não contam) e, como os saquês de 720 ml não se chamam «vinho» nem «saquê», essa regra não dispara para nenhum deles. Item cujo nome no iFood difere do catálogo da Academia (ex.: «COCA COLA ZERO 350ML - UN» × «Coca Cola Zero Lata 350ml») deixa o pedido inteiro a conferir. Corrigir o motor é decisão da Academia (Q-031): a previsão de 2 ou mais pode ficar abaixo do real.</li>'
  +'<li>O encaixe usa medidas de catálogo, sem folga nem flexibilidade da sacola: não houve medição física.</li>'
  +'<li>Caixa 1500: retangular SE23 para os quentes e quadrada CB13 para o sushi (confirmado pelo César em 26/11). Pares confirmados no mesmo dia já entram no encaixe como regra de referência: 450 + 750 frios = 1 M; 240 + 450 frios = 1 P; 450 fria + 650 quente = 1 M, com separação interna. Composição fora dessas fica a conferir.</li>'
  +'<li>Kits e combinados entram pela regra do documento; a quantidade de kits não está confirmada.</li>'
  +'</ul></details></section>';
}
