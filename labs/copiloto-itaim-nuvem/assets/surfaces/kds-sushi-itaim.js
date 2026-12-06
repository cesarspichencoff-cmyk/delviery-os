import {agora as __agoraLeitura} from './relogio-leitura.js';
import {nativeWindow} from './native-window-r71.js';
import {renderSushiTV} from "./producao-canais-v112.js";
import { esc } from "../components/ui.js";
import { sequenciaTeknisa, rotaItaim } from "./turno-itaim.js";
import { sinaisDeFluxo } from "./sinais-fluxo-itaim.js";

/**
 * KDS Sushi Itaim (somente leitura, MVP).
 * Fila e ranking sao independentes: a janela tem até 40 comandas; ordenar por
 * urgencia nunca altera o conjunto. Nenhum estado local equivale a PRONTO no iFood.
 */
export const KDS_LIMITE = 40;
export const KDS_VERSAO = "kds-sushi-v1-20261122";
const GRUPOS = Object.freeze({
  combinados: ["combinados", "duplas"],
  enrolados: ["enrolados"],
});
const nomes = { combinados: "Combinados + Duplas", enrolados: "Enrolados" };
const horario = s => {
  const d = Date.parse(s || "");
  return Number.isFinite(d) ? new Date(d).toLocaleTimeString("pt-BR", { timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit",second:"2-digit" }) : "não identificada";
};
const seguro = x => Number.isSafeInteger(x) && x >= 0 ? x : null;
const formato = p => sequenciaTeknisa(p) || "a conferir";
const chave = p => p?.chave_gestor || "";
const ordem = (a,b) => {
  const sa=sequenciaTeknisa(a),sb=sequenciaTeknisa(b);
  // Sequencias nao-confirmadas ficam no fim; entre elas o horario e desempate.
  if(sa && sb && sa!==sb) return Number(sa)-Number(sb);
  if(sa && !sb) return -1;
  if(!sa && sb) return 1;
  return String(a.hora||"").localeCompare(String(b.hora||"")) ||
    String(a.codigo||"").localeCompare(String(b.codigo||""));
};
const mins = p => seguro(p.minutos);
const atraso = p => seguro(p.preparo?.passou_min);
const faltam = p => seguro(p.preparo?.faltam_min);
const courier = p => {
  const c=p.entregador;
  // So rotular presença se a fonte confirmar literalmente, sem inferir por nome/alocacao.
  return c?.na_loja === true || c?.presente_na_loja === true ||
    c?.localizacao === "na_loja" || c?.situacao === "na loja" || c?.situacao === "na_loja";
};
const itemElegivel = i => i?.etapa === "em preparo" &&
  typeof i.produto === "string" && i.produto.trim() &&
  Number.isSafeInteger(i.quantidade) && i.quantidade > 0 && typeof i.chave_gestor === "string";
const idade = p => mins(p) === null ? "tempo a conferir" : mins(p) + " min";
const nivel = p => atraso(p)!==null && atraso(p)>0 ? "critico" :
  (faltam(p)!==null && faltam(p)<=5) || (mins(p)!==null && mins(p)>=25) ? "atencao" : "normal";
const score = p => (atraso(p)!==null && atraso(p)>0 ? 50+Math.min(atraso(p),45):0) +
  (faltam(p)!==null && faltam(p)<=5 ? 20:0) +
  (mins(p)!==null && mins(p)>=30 ? 25 : mins(p)!==null && mins(p)>=20 ? 15 : 0) +
  (courier(p)?20:0);
const detalhe = i => [
  ...(Array.isArray(i.opcoes)?i.opcoes:[]),
  ...(Array.isArray(i.observacoes)?i.observacoes.map(x=>typeof x==="string"?x:x?.texto):[]),
  ...(i.conferir_observacao?["Conferir observação na comanda"]:[])
].filter(Boolean).map(s=>String(s));

/**
 * Estado somente em memoria desta aba: a falta de um pedido numa leitura
 * parcial NAO prova que ele ficou pronto. A vaga nao e liberada sem um
 * estado terminal visto na fonte. Recarregar a pagina reabre do snapshot.
 */
export function criarMemoriaKdsSushi() {
  return { registros:new Map(), janela:[], itensPorModo:new Map(), dia:null };
}
const memoriaOperacional = criarMemoriaKdsSushi();
const fimConfirmado = p => p && (String(p.etapa||"").startsWith("pronto") ||
  ["saiu para entrega","entregador no destino","concluido","cancelado","cancelada"].includes(p.etapa));
/** Snapshot deterministico compartilhavel entre as duas telas. */
export function modeloKdsSushi(o, modo="combinados", memoria=null) {
  const valido=o?.disponivel===true && o?.leitura_velha!==true &&
    o.conferencia_ativa !== false && Array.isArray(o.pedidos) && Array.isArray(o.previa_por_praca?.grupos);
  if(!valido) return { valido:false,motivo:"Leitura atual indisponível ou defasada. Consulte a comanda física e o Gestor.", modo, versao:KDS_VERSAO };
  const limite=o.coordenacao_kds?.limite===40?40:30;
  const unicos=new Map();
  for(const p of o.pedidos){
    if(p?.etapa!=="em preparo" || p.ativo!==true || !chave(p) || unicos.has(chave(p))) continue;
    unicos.set(chave(p),p);
  }
  let fila,janela,foraDaJanela,ausentes=0;
  // A janela da porta 5397 governa todas as telas no mesmo endereço.
  // A memória da aba é apenas cache de detalhes, nunca decide quem entra/sai.
  const shared=o.coordenacao_kds;
  const compartilhada=shared?.versao===1 && shared.confiavel===true &&
    Array.isArray(shared.janela) && shared.janela.length<=KDS_LIMITE &&
    shared.janela.every(x=>/^[a-f0-9]{64}$/.test(x?.chave||""));
  if (compartilhada) {
    if(memoria?.dia && shared.dia && memoria.dia!==shared.dia) memoria.itensPorModo.clear();
    const antigos=memoria?.registros||new Map(),novos=new Map();
    for(const slot of shared.janela) {
      const atual=unicos.get(slot.chave),salvo=antigos.get(slot.chave);
      const reserva={chave_gestor:slot.chave,teknisa:{sequencia:slot.sequencia||null},
        codigo:slot.codigo||"",hora:"",minutos:null,preparo:null,etapa:"em preparo",ativo:true};
      novos.set(slot.chave,{p:atual||salvo?.p||reserva,ausente:!!slot.ausente||!atual});
    }
    if(memoria) {memoria.registros=novos;memoria.janela=[...novos.keys()];memoria.dia=shared.dia;}
    fila=[...unicos.values()].sort(ordem);
    janela=[...novos.values()].map(x=>x.p);
    ausentes=[...novos.values()].filter(x=>x.ausente).length;
    foraDaJanela=Number.isSafeInteger(shared.em_espera)?shared.em_espera:0;
  } else if (memoria) {
    const gravado=Date.parse(o.gravado_em||"");
    const dia=Number.isFinite(gravado) ? new Intl.DateTimeFormat("en-CA",
      {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(gravado)) : null;
    if (memoria.dia && dia && memoria.dia!==dia) {
      memoria.registros.clear();memoria.janela=[];memoria.itensPorModo.clear();
    }
    if (dia) memoria.dia=dia;
    const vistos=new Map(o.pedidos.filter(p=>chave(p)).map(p=>[chave(p),p]));
    for (const [id,rec] of memoria.registros) {
      const p=vistos.get(id);
      if (fimConfirmado(p)) {
        memoria.registros.delete(id);
        memoria.janela=memoria.janela.filter(k=>k!==id);
        for(const cache of memoria.itensPorModo.values()) cache.delete(id);
      } else if (unicos.has(id)) {
        rec.p=unicos.get(id);rec.ausente=false;
      } else rec.ausente=true;
    }
    for(const [id,p] of unicos) if(!memoria.registros.has(id))
      memoria.registros.set(id,{p,ausente:false});
    fila=[...memoria.registros.values()].map(r=>r.p).sort(ordem);
    const atuais=new Set(memoria.janela);
    for(const p of fila) {
      if(memoria.janela.length>=limite)break;
      if(!atuais.has(chave(p))){memoria.janela.push(chave(p));atuais.add(chave(p));}
    }
    janela=memoria.janela.map(id=>memoria.registros.get(id)?.p).filter(Boolean);
    foraDaJanela=Math.max(0,fila.length-janela.length);
    ausentes=janela.filter(p=>memoria.registros.get(chave(p))?.ausente).length;
  } else {
    fila=[...unicos.values()].sort(ordem);
    janela=fila.slice(0,limite);
    foraDaJanela=Math.max(0,fila.length-janela.length);
  }
  // A janela FIFO é global na leitura desta aba; ranking reordena só os cartões.
  const chaves=new Set(janela.map(chave));
  const definidos=new Set(GRUPOS[modo] || GRUPOS.combinados);
  const todos=new Map();
  const pendentes=[];
  for(const g of o.previa_por_praca.grupos){
    for(const i of g.itens || []){
      if(!chaves.has(i.chave_gestor) || !itemElegivel(i)) continue;
      if(!definidos.has(g.praca)) continue;
      if(!todos.has(i.chave_gestor)) todos.set(i.chave_gestor,[]);
      todos.get(i.chave_gestor).push({...i,praca:g.praca});
    }
  }
  if(memoria) {
    const cache=memoria.itensPorModo.get(modo)||new Map();
    for(const [id,itens] of todos) cache.set(id,itens);
    for(const p of janela) {
      const id=chave(p);
      if(!todos.has(id) && memoria.registros.get(id)?.ausente && cache.has(id)) todos.set(id,cache.get(id));
    }
    memoria.itensPorModo.set(modo,cache);
    for(const p of janela) {
      const id=chave(p);
      if(compartilhada && !todos.has(id) && memoria.registros.get(id)?.ausente)
        todos.set(id,[{sinal:"sem_detalhe",produto:"Conferir itens no Gestor",quantidade:0,praca:"a_conferir"}]);
    }
  }
  for(const i of o.previa_por_praca.pendentes || []) if(chaves.has(i.chave_gestor) && i.etapa==="em preparo") pendentes.push(i);
  const comandas=janela.filter(p=>todos.has(chave(p))).map(p=>{
    const ausente=!!memoria?.registros.get(chave(p))?.ausente;
    return {p, id:chave(p), seq:formato(p), itens:todos.get(chave(p)),
      pontos:score(p),nivel:ausente?"verificar":nivel(p),minutos:mins(p),atraso:atraso(p),
      ausente,motoboyConfirmado:!ausente && courier(p)};
  }).sort((a,b)=>Number(b.ausente)-Number(a.ausente) || b.pontos-a.pontos || ordem(a.p,b.p));
  const produtos=new Map();
  for(const c of comandas.filter(c=>!c.ausente))for(const i of c.itens){
    const id=JSON.stringify([i.praca,i.codigo_produto||"",i.produto]);
    const prev=produtos.get(id)||{nome:i.produto,praca:i.praca,quantidade:0,pedidos:new Set(),piorAtraso:0};
    prev.quantidade+=i.quantidade;prev.pedidos.add(c.id);prev.piorAtraso=Math.max(prev.piorAtraso,c.atraso||0);produtos.set(id,prev);
  }
  return {valido:true,versao:KDS_VERSAO,modo,nome:nomes[modo]||nomes.combinados,
    limite,intervalo:nativeWindow(o).range,janelaTotal:janela.length,janelaChaves:janela.map(chave),filaTotal:fila.length,foraDaJanela,ausentes,
    comandas,pendentes:pendentes.length,gravadoEm:o.gravado_em||null,lidoEm:o.lido_em||null,
    compartilhada, sincronizacao:compartilhada?"servidor_5397":"memoria_local",
    atrasoAlto:comandas.filter(c=>c.nivel==="critico").length,
    produtos:[...produtos.values()].map(x=>({...x,pedidos:x.pedidos.size})).sort((a,b)=>
      b.piorAtraso-a.piorAtraso || b.quantidade-a.quantidade || a.nome.localeCompare(b.nome,"pt-BR"))};
}
const rota = (m) => rotaItaim("/copiloto?unidade=ITAIM",{tela:"sushi-"+m});
const barras = () => '<nav class="kds-sushi__abas" aria-label="Selecionar posto de sushi">' +
  '<a href="'+esc(rota("combinados"))+'">Combinados + Duplas</a>' +
  '<a href="'+esc(rota("enrolados"))+'">Enrolados</a>' +
  '<a href="#/copiloto?unidade=ITAIM&menu=mapa">Agora</a></nav>';
const situacao = c => c.ausente ? "SEM CONFIRMAÇÃO · CONFERIR NO GESTOR" : c.atraso!==null && c.atraso>0 ? "ATRASO "+c.atraso+" MIN" :
  faltam(c.p)!==null && faltam(c.p)<=5 ? "PRAZO "+faltam(c.p)+" MIN" : "EM PREPARO";
function produtoHtml(i){
  if(i.sinal==="sem_detalhe")return '<li class="kds-sushi__pendente"><strong>Itens ainda não disponíveis nesta tela · consultar Gestor</strong></li>';
  const notas=detalhe(i);
  return '<li><strong>'+esc(String(i.quantidade))+' × '+esc(i.produto)+'</strong>'+
    (notas.length?'<span class="kds-sushi__obs">'+notas.map(esc).join(" · ")+'</span>':"")+'</li>';
}
function comandaHtml(c, sinalExcecao=false,{compacta=false}={}){
  const itens=compacta?c.itens.slice(0,2):c.itens;
  const ocultos=c.itens.length-itens.length;
  const notas=compacta&&itens.some(i=>detalhe(i).length>0);
  return '<article class="kds-sushi__comanda" data-risco="'+esc(c.nivel)+'" data-seq="'+esc(c.seq)+'" data-canal="delivery">'+
    '<div class="kds-sushi__cartao-topo"><strong class="kds-sushi__seq">'+esc(c.seq)+'</strong>'+
    '<div class="kds-sushi__id">DELIVERY · Teknisa<br><small>iFood #'+esc(c.p.codigo||"—")+'</small></div>'+
    '<strong class="kds-sushi__idade">'+esc(c.ausente?"conferir":idade(c.p))+'</strong></div>'+
    '<div class="kds-sushi__sinais"><span>'+esc(situacao(c))+'</span>'+
    (c.motoboyConfirmado?'<span>MOTOBOY NA LOJA</span>':"")+
    '</div>'+(sinalExcecao?'<p class="kds-sushi__conferencia">Conferir passagem entre praças · conclusão física não confirmada.</p>':"")+
    '<ul class="kds-sushi__itens">'+itens.map(i=>compacta?'<li><strong>'+esc(i.quantidade)+' × '+esc(i.produto)+'</strong></li>':produtoHtml(i)).join("")+'</ul>'+(ocultos?'<p class="st-more">+'+esc(ocultos)+' itens · fila completa</p>':"")+(compacta&&(notas||c.itens.some(i=>detalhe(i).length))?'<p class="st-alerta">Conferir observações na fila completa</p>':"")+'</article>';
}
function agregadoHtml(p){
  return '<li class="kds-sushi__agregado"><strong>'+esc(p.quantidade)+' × '+esc(p.nome)+'</strong>'+
    '<small>'+esc(p.pedidos)+' comandas'+(p.piorAtraso>0?' · pior atraso '+esc(p.piorAtraso)+' min':"")+'</small></li>';
}
function faixaPrevisao15m(o,v) {
  const publicada=o?.previsao_publicada;
  if(publicada?.versao_contrato===1 && publicada.fonte==="arquivo_aprovado" &&
    Number.isSafeInteger(publicada.pedidos_15m) && publicada.pedidos_15m>=0) {
    return '<p class="kds-sushi__previsao"><b>Previsão diária '+esc(publicada.modelo)+'</b> · '+
      esc(publicada.inicio)+'–'+esc(publicada.fim)+': cerca de '+esc(publicada.pedidos_15m)+
      ' pedidos iFood. Fonte: '+esc(publicada.referencia)+'. Planejamento, não são comandas confirmadas.</p>';
  }
  const validas = v?.ritmo && Number.isSafeInteger(v.ritmo.proximos_15) && v.ritmo.proximos_15 >= 0 &&
    v.ritmo.proximos_15 < 1000 && v.dia &&
    Number.isFinite(Date.parse(o?.gravado_em||""));
  if(!validas) return "";
  const dia = new Intl.DateTimeFormat("en-CA",
    {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(o.gravado_em));
  if(v.dia!==dia) return "";
  return '<p class="kds-sushi__previsao"><b>Próximos 15 min</b> · ritmo recente sugere aproximadamente '+
    esc(v.ritmo.proximos_15)+' pedidos iFood. Projeção, não são comandas confirmadas.</p>';
}
export function telaKdsSushi(o,modo="combinados",previsao=null,tv=null){
  const m=modeloKdsSushi(o,modo,memoriaOperacional);
  const painel='<header class="kds-sushi__cabeca"><div><small>TATÁ OS · SUSHI · SOMENTE LEITURA</small><h1>'+
    esc(m.nome || nomes[modo] || "Produção Sushi")+'</h1></div>'+
    '<div class="kds-sushi__status"><b>'+esc(m.valido?m.janelaTotal:"—")+' / '+esc(m.limite??30)+'</b><small>Comandas '+esc(m.intervalo??'—')+'</small><small>janela observada · leitura '+esc(horario(m.gravadoEm))+'</small></div></header>';
  if(!m.valido&&tv)return renderSushiTV(m,{...tv,comandaHtml});
  if(!m.valido)return '<main class="kds-sushi" data-kds-fonte="parada">'+barras()+painel+
    '<p class="kds-sushi__erro" role="alert">'+esc(m.motivo)+'</p></main>';
  const sinais=sinaisDeFluxo(o,{chaves:m.janelaChaves,posto:modo});
  const verificacoes=new Set(sinais.valido?sinais.riscoComandas.map(x=>x.id):[]);
  const foco=sinais.valido&&sinais.maior?
    '<span class="kds-sushi__foco">Pressão observada: <b>'+esc(sinais.maior.nome)+'</b> · '+
    esc(sinais.maior.urgentes)+' comandas com prazo crítico · '+
    esc(sinais.maior.unidades)+' unidades na janela. Não indica conclusão física.</span>':"";
  const atrasoFonte = Number.isFinite(Date.parse(m.gravadoEm || "")) ? Math.max(0, Math.round((__agoraLeitura()-Date.parse(m.gravadoEm))/1000)) : null;
  const avisoFonte = atrasoFonte !== null && atrasoFonte > 90 ? '<p class="kds-sushi__aviso" role="status">Leitura com '+esc(atrasoFonte)+' segundos desde a gravação do Gestor. Confirme a situação antes de produzir.</p>' : "";
  const alertas=(m.ausentes?'<p class="kds-sushi__aviso" role="alert">'+esc(m.ausentes)+
    ' comanda(s) sumiram desta leitura sem estado Pronto confirmado. CONFERIR NO GESTOR E NA COMANDA. A vaga continua reservada.</p>':"")+
    (m.pendentes?'<p class="kds-sushi__aviso" role="note">'+
    esc(m.pendentes)+' item(ns) ainda sem praça definida nas comandas da janela — conferir no caixa.</p>':"");
  if(tv)return renderSushiTV(m,{...tv,comandaHtml,verificacoes,alertas,foco,avisoFonte,previsaoHtml:faixaPrevisao15m(o,previsao)});
  const lista=m.comandas.length?m.comandas.map(c=>comandaHtml(c,verificacoes.has(c.id))).join(""):
    '<p class="kds-sushi__vazio">Nenhum item desta praça em preparo nas comandas da janela atuais.</p>';
  return '<main class="kds-sushi" data-kds-fonte="observada" data-kds-versao="'+esc(m.versao)+'">'+
    barras()+painel+faixaPrevisao15m(o,previsao)+avisoFonte+alertas+
    '<div class="kds-sushi__resumo"><span>'+esc(m.comandas.length)+' comandas desta praça</span><span>'+
    esc(m.atrasoAlto)+' atrasadas</span><span>'+esc(m.foraDaJanela)+' além da janela na leitura</span>'+
    '<span>'+esc(m.compartilhada?"Janela compartilhada · caixa 5397":"Janela local · conferir entre telas")+'</span>'+foco+'</div>'+
    '<div class="kds-sushi__corpo"><section class="kds-sushi__cards" aria-label="Comandas por urgência">'+lista+
    '</section><aside class="kds-sushi__demanda"><h2>Produzir nesta janela</h2><p>Quantidade por produto · comandas observadas</p>'+
    (m.produtos.length?'<ol>'+m.produtos.slice(0,16).map(agregadoHtml).join("")+'</ol>':'<p>Sem itens nesta praça.</p>')+
    '</aside></div><footer class="kds-sushi__rodape">Ordem visual por risco; sequência original preservada. Sai da fila apenas ao deixar o estado “em preparo” na fonte. '+
    'Janela limitada aos pedidos observados nesta leitura (pode não cobrir todo o turno). Leitura do Gestor '+esc(horario(m.gravadoEm))+' · versão '+esc(m.versao)+'. Atualização do Copiloto: 15 s.</footer></main>';
}
