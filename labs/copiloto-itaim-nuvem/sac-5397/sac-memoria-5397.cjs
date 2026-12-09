'use strict';
// SAC pela MEMÓRIA DA PÁGINA do Gestor (alternativa E2, HOMOLOGACAO_SUPERVISIONADA_SAC_AUTOMACOES_20261206.md §G.1): a lista
// de conversas vem do contexto do chat que o próprio Gestor mantém montado (allChannels), com a gaveta FECHADA — sem
// clique, sem tecla, sem navegação, sem rede: dois Runtime.evaluate na aba de expedição do Edge do robô (9333).
//
// Vínculo conversa↔pedido (medido 06/12, gaveta fechada, 18/18 canais): a url do canal carrega o id do pedido. O código
// curto vem do leitor LOCAL do Gestor (o mesmo da R84/núcleo): id_interno → codigo_curto, só se for único. Sem vínculo,
// a conversa aparece sem código (nunca se deduz por aproximação).
// Identidade da loja (Q-032): a MESMA expressão do identidade-loja-gestor.mjs, na mesma passada; o montador confere o pino.
// Privacidade: o texto da última mensagem só é trazido quando o autor é o cliente, cortado em 200 caracteres, e só serve
// para o assunto no montador (que devolve `trecho: ""`). Nada é gravado; nada sai do caixa.
// Saída: o mesmo formato de robo-gestor.mensagens() ({ cobertura:'leitura', lista, lido_em, loja, completa, ... }),
// para o montador sac-chat-r115.mjs não mudar.
const http = require('http'), path = require('path'), { pathToFileURL } = require('url');
const LEITOR = 'C:/Users/Tata/DeliveryOS-ReaderV3-Preflight/Revisao-Copiloto-Relatorios-20261120/copiloto/dist/src/platform/leitura/pedidos-do-gestor-local.js';
const DADOS_GESTOR = 'C:/Users/Tata/AppData/Roaming/Gestor de Pedidos';

// 09/12: o contexto do chat do Gestor não tem hasNext/hasMore; o fim da lista mora na consulta do Sendbird
// (channelListQuery.hasNext/_hasNext, medido false com 0 canais). Só vale com o contexto inicializado e sem carga em curso;
// sem esses sinais a lista segue "não completa", como antes.
/** Avaliada na aba do Gestor. Devolve canais com ids (UUID) achados na url, não lidas, hora/tipo/autor da última mensagem. */
const EXPR_CANAIS = String.raw`(()=>{const vis=e=>!!(e.offsetWidth||e.offsetHeight);
const gaveta=[...document.querySelectorAll('button,[role=tab]')].some(e=>vis(e)&&/^Entregador$/.test((e.innerText||'').trim()));
const rootEl=document.getElementById('root');const ck=rootEl&&Object.keys(rootEl).find(k=>k.startsWith('__reactContainer$'));
let raiz=ck?rootEl[ck]:null;if(raiz&&raiz.stateNode&&raiz.stateNode.current)raiz=raiz.stateNode.current;
let ctx=null,n=0;const pilha=raiz?[raiz]:[],vistos=new Set();
while(pilha.length&&n<40000&&!ctx){const f=pilha.pop();if(!f||vistos.has(f))continue;vistos.add(f);n++;const p=f.memoizedProps;
 if(p&&typeof p==='object'&&p.value&&Array.isArray(p.value.allChannels))ctx=p.value;if(f.sibling)pilha.push(f.sibling);if(f.child)pilha.push(f.child);}
if(!ctx)return {canais:null,gaveta_aberta:gaveta};
let rid='';try{rid=String((JSON.parse(localStorage.getItem('restaurantIds')||'[]')||[])[0]||'').toLowerCase()}catch{}
const q=ctx.channelListQuery&&typeof ctx.channelListQuery==='object'?ctx.channelListQuery:null;
const fimQ=q&&ctx.initialized===true&&ctx.loading!==true&&q._isLoading!==true&&q.isLoading!==true?[q.hasNext,q._hasNext].find(v=>typeof v==='boolean'):undefined;
const fim=['hasNext','hasMore'].map(k=>ctx[k]).find(v=>typeof v==='boolean')??fimQ;
const canais=ctx.allChannels.slice(0,200).map(c=>{const url=String(c._url||c.url||'');const u=c.lastMessage||null;
 const tipo=u?String(u.messageType||u._messageType||''):'';const sid=String(u&&u.sender&&u.sender.userId||'').toLowerCase();const loja=!!(rid&&sid.includes(rid));
 return {ids:(url.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi)||[]).map(x=>x.toLowerCase()).filter(x=>x!==rid),
  nao_lidas:Number(c.unreadMessageCount)||0,criado_em:u&&Number(u.createdAt)||null,tipo,loja,
  trecho:u&&tipo!=='admin'&&!loja&&typeof u.message==='string'?u.message.slice(0,200):''}});
return {canais,gaveta_aberta:gaveta,lista_sem_proxima:fim===false};})()`;

const hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const diaSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

// 07/12: o pedido vinculado pelo UUID do canal leva o CONTEXTO do próprio Gestor (situação, horários dos eventos,
// previsão, quantidade de itens). Nunca nome, telefone, endereço ou texto; tudo do leitor local, nada sai do caixa.
const EVENTOS_SAC = { confirmado: 'CONFIRMED', pronto: 'READY_TO_PICKUP', entregador_na_loja: 'ARRIVED_AT_ORIGIN', saiu: 'DISPATCHED', no_destino: 'ARRIVED_AT_DESTINATION', concluido: 'CONCLUDED', cancelado: 'CANCELLED' };
function contextoPedido(p) {
  const horarios = {};
  for (const [n, k] of Object.entries(EVENTOS_SAC)) { const x = Date.parse(p?.eventos?.[k]); if (Number.isSafeInteger(x) && x > 0) horarios[n] = x; }
  const prev = Date.parse(p?.entrega_prevista);
  return { ultimo_evento: typeof p?.ultimo_evento === 'string' && /^[A-Z_]{3,40}$/.test(p.ultimo_evento) ? p.ultimo_evento : null, horarios,
    entrega_prevista: Number.isSafeInteger(prev) && prev > 0 ? prev : null, itens: Array.isArray(p?.itens) ? p.itens.length : null,
    entrega_por: p?.entrega_por === 'IFOOD' ? 'ifood' : p?.entrega_por === 'MERCHANT' ? 'loja' : null };
}
/** Pura: valor da página + pedidos do leitor local → formato de robo-gestor.mensagens(). */
function deMemoria(v, pedidosLocais, now = Date.now()) {
  if (!v || typeof v !== 'object' || v.erro) return { cobertura: 'indisponivel', motivo: 'memoria_indisponivel' };
  if (!Array.isArray(v.canais)) return { cobertura: 'indisponivel', motivo: 'memoria_sem_conversas' };
  const porId = new Map();
  for (const p of Array.isArray(pedidosLocais) ? pedidosLocais : []) {
    const id = String(p?.id_interno || '').toLowerCase(), c = String(p?.codigo_curto ?? '');
    if (!id || !/^\d{4}$/.test(c)) continue;
    porId.set(id, porId.has(id) && porId.get(id)?.codigo !== c ? null : { codigo: c, pedido: p });
  }
  const hoje = diaSP.format(now);
  const lista = v.canais.map(c => {
    const achados = (Array.isArray(c?.ids) ? c.ids : []).map(i => porId.get(String(i).toLowerCase())).filter(Boolean);
    const cods = [...new Set(achados.map(x => x.codigo))];
    const t = Number(c?.criado_em), temHora = Number.isSafeInteger(t) && t > 0 && t <= now + 60_000;
    const antiga = temHora ? diaSP.format(t) !== hoje : true;
    const autor = c?.tipo === 'admin' ? 'ifood' : c?.loja === true ? 'loja' : c?.tipo ? 'cliente' : 'desconhecido';
    return { codigo: cods.length === 1 ? cods[0] : '', pedido: cods.length === 1 ? contextoPedido(achados[0].pedido) : null, hora: temHora && !antiga ? hhmm.format(t) : null, antiga, autor,
      nao_lidas: Number.isSafeInteger(c?.nao_lidas) && c.nao_lidas >= 0 ? c.nao_lidas : 0, trecho: autor === 'cliente' && typeof c?.trecho === 'string' ? c.trecho : '' };
  });
  return { cobertura: 'leitura', origem: 'memoria', lista, lido_em: new Date(now).toISOString(), loja: v.loja ?? null,
    completa: v.lista_sem_proxima === true, gaveta_aberta: v.gaveta_aberta === true, nao_lidas: { clientes: null } };
}

const getJson = (porta, c) => new Promise((ok, erro) => { http.get({ host: '127.0.0.1', port: porta, path: c, timeout: 4000 }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => { try { ok(JSON.parse(b)); } catch (e) { erro(e); } }); }).on('error', erro).on('timeout', function () { this.destroy(new Error('timeout')); }); });
async function avaliar(porta, exprs) {
  const abas = (await getJson(porta, '/json/list')).filter(t => { try { const u = new URL(t.url); return t.type === 'page' && u.origin === 'https://gestordepedidos.ifood.com.br' && u.hash === '#/home/order-display/expedition'; } catch { return false; } });
  if (abas.length !== 1) return { erro: 'abas_' + abas.length };
  const ws = new WebSocket(abas[0].webSocketDebuggerUrl);
  try {
    await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = () => erro(new Error('ws')); setTimeout(() => erro(new Error('ws_timeout')), 4000); });
    const res = {}; let id = 0;
    for (const [k, expr] of Object.entries(exprs)) {
      const meu = ++id;
      const r = await new Promise((ok, erro) => { ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id === meu) ok(m); }; ws.send(JSON.stringify({ id: meu, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } })); setTimeout(() => erro(new Error('eval_timeout')), 5000); });
      res[k] = r.result?.result?.value ?? null;
    }
    return res;
  } finally { try { ws.close(); } catch {} }
}

/** Leitor pronto para criar({ memoria }) do sac-loja-5397.cjs. */
function criarLeitorMemoria({ porta = 9333, dir = __dirname, pedidos = () => require(LEITOR).lerPedidosDoGestorLocal(DADOS_GESTOR).pedidos, agora = Date.now } = {}) {
  let idt = null;
  return async function lerMemoria() {
    idt ??= import(pathToFileURL(path.join(dir, 'identidade-loja-gestor.mjs')).href);
    const { EXPR_IDENTIDADE } = await idt;
    let v; try { v = await avaliar(porta, { canais: EXPR_CANAIS, loja: EXPR_IDENTIDADE }); } catch (e) { return { cobertura: 'indisponivel', motivo: 'memoria_indisponivel' }; }
    if (v.erro) return { cobertura: 'indisponivel', motivo: 'sem_gestor' };
    let locais = []; try { locais = pedidos() || []; } catch {}
    return deMemoria({ ...(v.canais || {}), loja: v.loja }, locais, agora());
  };
}
module.exports = { deMemoria, criarLeitorMemoria, EXPR_CANAIS, contextoPedido };
