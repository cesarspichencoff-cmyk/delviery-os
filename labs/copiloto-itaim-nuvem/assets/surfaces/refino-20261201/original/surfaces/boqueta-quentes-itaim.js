import {agora as __agoraLeitura} from '../../../relogio-leitura.js';
import { esc } from "../components/ui.js";
import { sequenciaTeknisa, rotaItaim } from "./turno-itaim.js";
import { resumoCandidatosSushiQuentes } from "./fluxo-fisico-itaim.js";

/**
 * Boqueta Quentes: ponto de passagem entre Cozinha Quentes e Sushi Quentes.
 * Somente leitura observada, sem inventar estado de fritura ou confirmar
 * recebimento de peça. Pedido INTEIRO só fica pronto no Gestor.
 */
const PRAÇAS = Object.freeze(["cozinha_quentes", "enrolados_quentes"]);
const HORA = iso => Number.isFinite(Date.parse(iso||""))
  ? new Date(iso).toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit",second:"2-digit"})
  : "indisponível";
const intPos = n => Number.isSafeInteger(n)&&n>0?n:0;
const detalhe = i => [...(i.opcoes||[]),...(i.observacoes||[]).map(x=>x?.texto||""),...(i.conferir_observacao?["Observação sinalizada, texto indisponível nesta leitura"]:[])].filter(Boolean);
const urgencia = p => (Number.isFinite(p?.preparo?.passou_min) && p.preparo.passou_min>0) ? 3 :
  p?.entregador?.situacao === "na loja" ? 2 :
  Number.isFinite(p?.preparo?.faltam_min) && p.preparo.faltam_min<=5 ? 2 : 1;
function rotulo(p) {
  if((Number.isFinite(p?.preparo?.passou_min) && p.preparo.passou_min>0))return p.preparo.passou_min+" min além do prazo";
  if(Number.isFinite(p?.preparo?.faltam_min))return "Prazo em "+p.preparo.faltam_min+" min";
  return "Prazo a conferir";
}
export function modeloBoquetaQuentes(o) {
  if(o?.disponivel!==true||o.leitura_velha||o.conferencia_ativa===false||!Array.isArray(o.pedidos)||!Array.isArray(o.previa_por_praca?.grupos))
    return {valido:false,motivo:"Leitura indisponível ou defasada. Não movimentar componentes a partir desta tela."};
  const ps=new Map(o.pedidos.filter(p=>p.ativo&&p.etapa==="em preparo"&&p.chave_gestor).map(p=>[p.chave_gestor,p]));
  const grupos=PRAÇAS.map(praca=>{
    const g=o.previa_por_praca.grupos.find(x=>x.praca===praca);
    const porPedido=new Map();
    for(const i of g?.itens||[]){
      const p=ps.get(i.chave_gestor);
      if(!p||i.etapa!=="em preparo")continue;
      const c=porPedido.get(i.chave_gestor)||{p,itens:[],risco:urgencia(p)};
      c.itens.push(i);porPedido.set(i.chave_gestor,c);
    }
    const comandas=[...porPedido.values()].sort((a,b)=>b.risco-a.risco||
      (b.p.preparo?.passou_min??-1)-(a.p.preparo?.passou_min??-1) ||
      (a.p.hora||"").localeCompare(b.p.hora||""));
    return {praca,rotulo:g?.rotulo||(praca==="cozinha_quentes"?"Cozinha Quentes":"Sushi Quentes"),classificada:!!g,
      comandas,quantidade:comandas.reduce((n,c)=>n+c.itens.reduce((v,i)=>v+intPos(i.quantidade),0),0)};
  });
  // Candidatos comerciais apenas da etapa Sushi Quentes: Cozinha não duplica vendas.
  // Sem ficha validada, não converter número de produtos em camarões, frituras ou lotes.
  const candidatos=resumoCandidatosSushiQuentes(o.previa_por_praca.grupos,ps);
  return {valido:true,grupos,referencias:candidatos.candidatos,
    outrasUnidades:candidatos.outrosNaPraca,
    candidatoApenasDelivery:true,roteiroAprovado:false,
    lidoEm:o.gravado_em||o.lido_em,
    pendentes:(o.previa_por_praca.pendentes||[]).filter(i=>ps.has(i.chave_gestor)).length};
}
function linha(i) {
  return '<li><b>'+esc(intPos(i.quantidade)||"Qtd?")+' × '+esc(i.produto||"Conferir item")+'</b>'+
    (detalhe(i).length?'<small>'+detalhe(i).map(esc).join(" · ")+'</small>':"")+'</li>';
}
function cartao(c) {
  const p=c.p,seq=sequenciaTeknisa(p)||"a conferir";
  return '<article class="bq-pedido" data-urgencia="'+esc(c.risco)+'">'+
    '<header><strong class="bq-seq">'+esc(seq)+'</strong><div><b>Teknisa</b><small>iFood #'+esc(p.codigo||"—")+'</small></div>'+
    '<span>'+esc(rotulo(p))+(p.entregador?.situacao==="na loja"?" · MOTOBOY NA LOJA":"")+'</span></header>'+
    '<ul>'+c.itens.map(linha).join("")+'</ul></article>';
}
export function telaBoquetaQuentes(o) {
  const m=modeloBoquetaQuentes(o);
  const href=tela=>esc(rotaItaim("/copiloto?unidade=ITAIM",{tela}));
  const tabs='<nav class="bq-nav"><a href="'+href("boqueta")+'">Boqueta geral</a><a href="'+href("sushi-enrolados")+'">Sushi · Enrolados</a>'+
    '<a href="#/copiloto?unidade=ITAIM&menu=sacolas">Sacolas</a><a href="#/copiloto?unidade=ITAIM&menu=mapa">Agora</a></nav>';
  const top='<header class="bq-top"><div><small>TATÁ ITAIM · PASSAGEM DE QUENTES · SOMENTE LEITURA</small>'+
    '<h1>Boqueta Quentes</h1><p>Fluxo físico: Cozinha → Sushi Quentes → Boqueta. Duas etapas não são duas vendas. Ambos os postos também atendem salão, ainda não observado aqui.</p></div>'+
    '<b>Gestor '+esc(HORA(m.lidoEm))+'</b></header>';
  if(!m.valido)return '<main class="bq-quentes" data-bq-estado="parado">'+tabs+top+'<p class="bq-alerta" role="alert">'+esc(m.motivo)+'</p></main>';
  const termometro='<section class="bq-termometro" aria-label="Sinais para reposição">'+
    '<h2>Demanda candidata de fritura</h2><p>Produtos comerciais do delivery observados em Sushi Quentes; nomes ainda dependem de ficha. Não são camarões, lotes fritos ou reposição autorizada.</p>'+
    '<ul>'+m.referencias.map(x=>'<li><strong>'+esc(x.nome)+'</strong><b>'+esc(x.quantidadeComercial)+' produtos</b><small>'+esc(x.pedidos)+' comandas</small></li>').join("")+'</ul>'+
    '<p>'+esc(m.outrasUnidades)+' unidades comerciais de outros produtos de Sushi Quentes ficaram fora desta triagem. Cozinha e Sushi Quentes compartilham equipe/capacidade com salão, mas o salão NÃO está nesta leitura. Não duplicar vendas entre etapas nem mandar fritar por esta estimativa.</p></section>';
  const praca=g=>'<section class="bq-praca"><header><h2>'+esc(g.rotulo)+'</h2><b>'+esc(g.comandas.length)+' comandas · '+esc(g.quantidade)+' unidades nesta praça</b></header>'+
    (g.classificada?g.comandas.map(cartao).join("")||'<p>Nenhum item em preparo nesta praça.</p>':
      '<p role="status">Classificação desta praça indisponível; consultar comanda.</p>')+'</section>';
  const idadeFonte=Number.isFinite(Date.parse(m.lidoEm||"")) ? Math.max(0,Math.round((__agoraLeitura()-Date.parse(m.lidoEm))/1000)) : null;
  const avisoFonte=idadeFonte!==null&&idadeFonte>90?'<p class="bq-alerta" role="status">Gestor gravou há '+esc(idadeFonte)+' segundos. Verifique os dados antes de agir.</p>':"";
  const alerta=m.pendentes?'<p class="bq-alerta">'+esc(m.pendentes)+' item(ns) sem praça definida na leitura geral; conferir no caixa.</p>':"";
  return '<main class="bq-quentes" data-bq-estado="observado">'+tabs+top+avisoFonte+alerta+
    '<div class="bq-grid">'+m.grupos.map(praca).join("")+termometro+'</div>'+
    '<footer>Produção e recebimento físicos não são inferidos. Visto da Boqueta geral continua separado; pedido pronto é confirmado pelo iFood.</footer></main>';
}
