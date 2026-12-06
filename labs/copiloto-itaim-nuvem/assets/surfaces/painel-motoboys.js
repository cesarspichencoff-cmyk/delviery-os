import {orderIdentity} from './order-identity-r60.js';
/**
 * Painel dos entregadores (pedido do César, 20/11/2026): uma tela ligada na loja, para quem espera o pedido.
 * Só os entregadores que o Gestor registrou NA LOJA, com o pedido em preparo ou pronto. Cada linha diz o
 * número do pedido no iFood, o nome do entregador (primeiro nome e inicial, vindo do Gestor), há quanto tempo
 * ele está na loja e a previsão máxima de entrega ao cliente que o iFood passa. Nada de cliente, itens,
 * endereço, código de retirada ou número da Teknisa.
 *
 * Linhagem visual: o mesmo fundo, tipos e cores do Copiloto (Spectral nos nomes, Hanken nos números, Plex Mono
 * nos rótulos; verde Tatá para "pronto"), sem âmbar — o painel é para acalmar, não para cobrar. Leitura parada
 * não vira painel: sem número velho na tela de quem espera.
 */
import { esc } from "../components/ui.js";

/** Linhas por coluna numa TV 16:9; o que passar disso vira "+ N" no rodapé, nunca some calado. */
export const LINHAS_POR_COLUNA = 7;
const horaSP = ms => new Date(ms - 3 * 3600_000).toISOString().slice(11, 16);
const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);

/** Quem aparece: entregador na loja, pedido ativo em preparo ou pronto. Prontos e em preparo, maior espera primeiro. */
export function entregadoresNaLoja(o) {
  const linhas = (o?.pedidos ?? []).filter(p => p.ativo && p.entregador?.situacao === "na loja" && (p.etapa === "em preparo" || p.etapa.startsWith("pronto")))
    .map(p => ({ codigo: p.codigo, nome: p.entregador.nome || null, ha_min: p.entregador.ha_min, entrega_ate: p.entrega_ate ?? null,
      pronto: p.etapa.startsWith("pronto") }))
    .sort((a, b) => (b.ha_min ?? -1) - (a.ha_min ?? -1) || a.codigo.localeCompare(b.codigo));
  return { prontos: linhas.filter(l => l.pronto), preparo: linhas.filter(l => !l.pronto) };
}

function linha(l) {
  const espera = l.ha_min == null ? "na loja" : l.ha_min === 0 ? "chegou agora" : "na loja há " + l.ha_min + " min";
  return '<li class="pm-linha"><span class="pm-codigo">' + esc(orderIdentity({ifood:l.codigo,ifoodOnly:true})) + "</span>" +
    '<span class="pm-quem"><span class="pm-nome">' + esc(l.nome ?? "Entregador iFood") + '</span><span class="pm-espera">' + esc(espera) + "</span></span>" +
    '<span class="pm-entrega"><span class="pm-rotulo">entrega até</span><strong class="pm-hora">' + esc(l.entrega_ate ?? "—") + "</strong></span></li>";
}

function coluna(id, titulo, dica, linhas) {
  const vistas = linhas.slice(0, LINHAS_POR_COLUNA), resto = linhas.length - vistas.length;
  return '<section class="pm-coluna" data-coluna="' + id + '" aria-labelledby="pm-' + id + '"><header class="pm-coluna__cabeca"><h2 id="pm-' + id + '">' + esc(titulo) +
    '<span class="pm-contagem">' + esc(linhas.length) + "</span></h2><p>" + esc(dica) + "</p></header>" +
    (vistas.length ? '<ol class="pm-lista">' + vistas.map(linha).join("") + "</ol>" : '<p class="pm-vazio">Nenhum pedido aqui agora.</p>') +
    (resto > 0 ? '<p class="pm-mais">+ ' + esc(plural(resto, "entregador", "entregadores")) + " nesta lista</p>" : "") + "</section>";
}

/** Sinais discretos para os motoboys da casa, SEM alterar o estado do pedido. */
export function sinaisInternosMotoboys(o) {
  if (!o?.disponivel || o.leitura_velha) return { parados: [], conferir: [] };
  const ativos = (o.pedidos || []).filter(p => p.ativo && p.codigo);
  const parados = ativos.filter(p => p.etapa?.startsWith("pronto") &&
    Number.isFinite(p.pronto_ha_min) && p.pronto_ha_min >= 10)
    .sort((a,b) => b.pronto_ha_min-a.pronto_ha_min);
  const conferir = ativos.filter(p => p.etapa === "em preparo" &&
    ((Number.isFinite(p.preparo?.passou_min) && p.preparo.passou_min >= 10) ||
      (Number.isFinite(p.minutos) && p.minutos >= 35)))
    .sort((a,b) => (b.preparo?.passou_min??-1)-(a.preparo?.passou_min??-1) ||
      (b.minutos??0)-(a.minutos??0));
  return { parados, conferir };
}
function sinaisParaEquipe(o) {
  const s = sinaisInternosMotoboys(o);
  if (!s.parados.length && !s.conferir.length) return "";
  const bloco = (titulo,casos,formato) => !casos.length ? "" :
    '<div class="pm-andon__grupo"><h3>'+esc(titulo)+'</h3><ul>'+
    casos.slice(0,3).map(p=>'<li><strong>'+esc(orderIdentity({ifood:p.codigo,ifoodOnly:true}))+'</strong><span>'+esc(formato(p))+'</span></li>').join("")+
    (casos.length>3?'<li>+'+esc(casos.length-3)+' outros pedidos: conferir no Gestor</li>':"")+
    '</ul></div>';
  return '<aside class="pm-andon" aria-label="Avisos para motoboys da casa"><h2>Conferir com a equipe</h2>'+
    bloco("PRONTO HÁ MUITO TEMPO",s.parados,p=>
      "Pronto confirmado há "+p.pronto_ha_min+" min · verificar retirada")+
    bloco("CONFIRA SE JÁ ESTÁ PRONTO",s.conferir,p=>
      "Ainda EM PREPARO no Gestor"+(Number.isFinite(p.preparo?.passou_min)?
        " · "+p.preparo.passou_min+" min além do prazo":" · tempo fora do padrão"))+
    '</aside>';
}

/** A tela inteira. `agora` em ms: só para o relógio do topo. */
export function painelDosMotoboys(o, agora) {
  const lida = o?.disponivel && !o.leitura_velha;
  const atualizado = o?.gravado_em && Number.isFinite(Date.parse(o.gravado_em)) ? horaSP(Date.parse(o.gravado_em)) : null;
  const topo = '<header class="pm-topo"><div class="pm-marca"><span class="pm-marca__sistema">DeliveryOS</span><span class="pm-marca__casa">Tatá · Itaim</span></div>' +
    '<h1 class="pm-titulo">Entregadores na loja</h1><time class="pm-relogio" aria-label="Hora agora">' + esc(horaSP(agora)) + "</time></header>";
  if (!lida) {
    return '<div class="painel-motoboys" data-estado="parado">' + topo + '<div class="pm-aviso"><p class="pm-aviso__frase">Atualizando os pedidos…</p>' +
      (atualizado ? "<p>Última leitura às " + esc(atualizado) + ".</p>" : "") + "</div></div>";
  }
  const { prontos, preparo } = entregadoresNaLoja(o);
  const corpo = prontos.length + preparo.length
    ? '<div class="pm-colunas">' + coluna("pronto", "Pronto", "retire no balcão", prontos) + coluna("preparo", "Em preparo", "passa para Pronto quando a cozinha terminar", preparo) + "</div>"
    : '<div class="pm-aviso"><p class="pm-aviso__frase">Nenhum entregador esperando agora.</p><p>Quando o iFood registrar sua chegada, seu pedido aparece aqui.</p></div>';
  return '<div class="painel-motoboys" data-estado="lido">' + topo + corpo + sinaisParaEquipe(o) +
    '<footer class="pm-rodape"><span class="pm-ponto" aria-hidden="true"></span>Dados do iFood' + (atualizado ? " · atualizado às " + esc(atualizado) : "") +
    " · a entrega até é a previsão que o iFood passa ao cliente</footer></div>";
}
