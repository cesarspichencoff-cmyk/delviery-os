// Expedição agora (revisão 05/12-d). Um modelo só, usado pela tela Expedição e pela assistente Tatá.
// Cruza, por código iFood, o que as fontes observaram nesta leitura:
//   TV de motoboys do Gestor (entregador na loja, etapa, minutos), TV de produção (minutos em preparo, prazo,
//   praças dos itens, sequência da comanda), status do Gestor (contagens) e viagens próprias (Entregas).
// Nenhuma causa é afirmada: a tela diz o que está junto no mesmo pedido e qual ação concreta cabe.
// Limiares são REGRAS CANDIDATAS (não validadas em turno): ver docs/execution/COPILOTO_ITAIM_REVISAO_0512_D.md.
import {agora as __agoraLeitura} from './relogio-leitura.js';
import {validMotoboys} from './motoboys-tv-contract.js';
import {validProduction} from './production-tv-contract.js';
import {validGestorStatus} from './gestor-status-native.contract.js';
import {esc} from '../components/ui.js';

export const REGRAS = Object.freeze({
  MOTOBOY_ESPERA_MIN: 5,      // entregador na loja há 5 min ou mais …
  FOLGA_CRITICA_MIN: 3,       // … e o pedido dele já passou do prazo ou faltam 3 min ou menos
  ENTREGA_PARADA_MIN: 5,      // pronto com o entregador na loja há 5 min ou mais
  PRONTO_ATENCAO_MIN: 10,     // pronto sem sair há 10 min ou mais
  PRONTO_CONFERIR_MIN: 45,    // pronto há 45 min ou mais sem saída: mais provável que tenha saído sem registro
  PREPARO_ATRASO_MIN: 10,     // passou 10 min do prazo
  PREPARO_LONGO_MIN: 40,      // 40 min ou mais em preparo
  GARGALO_PEDIDOS: 3,         // praça presente em 3 ou mais pedidos no limite …
  GARGALO_PARTE: 0.5,         // … e em pelo menos metade deles
  NO_LIMITE_FOLGA_MIN: 5,     // "no limite": passou do prazo ou faltam 5 min ou menos
});
export const PRACAS = {combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem',sobremesa:'Sobremesa',unknown:'Praça a conferir'};
const ORDEM_PRACA = Object.keys(PRACAS);
// Vocabulário do contrato dispatch-overview (servidor/dispatch-overview-itaim.mjs); "encerrada" já sai na fonte.
const ESTADO_VIAGEM = {preparando_saida:'saindo', em_rota:'em rota', retornando:'retornando', sem_atualizacao:'sem atualização do aparelho'};
const hora = t => new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(t);
const ident = (seq, code) => (seq ? 'Comanda ' + seq + ' · ' : '') + 'iFood ' + code;
const pracasDe = o => o ? [...new Set((o.items ?? []).map(i => i.station))].sort((a, b) => ORDEM_PRACA.indexOf(a) - ORDEM_PRACA.indexOf(b)) : [];
const nomesPracas = l => l.map(s => PRACAS[s] ?? s).join(', ');

export function modeloExpedicao(v, now = __agoraLeitura()) {
  const cap = v?.observed_at;
  if (v?.unit !== 'ITAIM' || !Number.isSafeInteger(cap) || cap > now || now - cap > 46000) return null;
  const m = validMotoboys(v.motoboys_tv, cap, now) ? v.motoboys_tv : null;
  const p = validProduction(v.production_tv, cap, now) && Array.isArray(v.production_tv.orders) ? v.production_tv : null;
  const g = validGestorStatus(v.gestor_status, cap, now) ? v.gestor_status : null;
  const t = v.dispatch_overview, rotaPropria = t && Number.isSafeInteger(t.observed_at) && t.observed_at <= now && now - t.observed_at <= 120000 && Array.isArray(t.trips) && t.trips.length <= 30 ? t : null;
  const prod = new Map((p?.orders ?? []).map(o => [o.code, o]));
  const R = REGRAS, agir = [], naLoja = [], prontos = [], conferir = [], atrasados = [];
  const vistos = new Set();
  if (m) {
    for (const r of m.rows) {
      const o = prod.get(r.codigo), id = ident(o?.sequence, r.codigo), min = r.ha_min ?? 0, nome = r.nome || 'Entregador';
      if (/^pronto/.test(r.etapa) && /entregador na loja/.test(r.etapa)) {
        vistos.add(r.codigo);
        const x = {tipo:'entregar', code:r.codigo, id, minutos:min, nome, nivel: min >= R.ENTREGA_PARADA_MIN ? 'critico' : 'normal',
          fato: nome + ' na loja há ' + min + ' min · pedido pronto', acao: 'Entregar o pedido ao motoboy'};
        (x.nivel === 'critico' ? agir : naLoja).push(x);
      } else if (r.etapa === 'em preparo' && r.nome) {
        vistos.add(r.codigo);
        const sinal = m.signals.find(s => s.codigo === r.codigo && s.etapa === 'em preparo');
        const passou = o?.passed ?? sinal?.passou_min ?? null, folga = o?.remaining ?? null, emPreparo = o?.minutes ?? sinal?.minutos ?? null, pr = pracasDe(o);
        const apertado = (passou !== null && passou > 0) || (folga !== null && folga <= R.FOLGA_CRITICA_MIN);
        const nivel = min >= R.MOTOBOY_ESPERA_MIN && apertado ? 'critico' : min >= 2 * R.MOTOBOY_ESPERA_MIN ? 'atencao' : 'normal';
        const prazo = passou ? 'passou ' + passou + ' min do prazo' : folga !== null ? 'faltam ' + folga + ' min para o prazo' : 'prazo não observado';
        const x = {tipo:'esperando', code:r.codigo, id, minutos:min, nome, nivel, pracas:pr,
          fato: nome + ' na loja há ' + min + ' min · pedido ' + (emPreparo !== null ? emPreparo + ' min em preparo, ' : 'em preparo, ') + prazo,
          acao: nivel === 'normal' ? '' : pr.length ? 'Puxar nas praças: ' + nomesPracas(pr) : 'Conferir o preparo na comanda'};
        if (nivel === 'normal' && pr.length) x.fato += ' · praças: ' + nomesPracas(pr);
        (nivel === 'normal' ? naLoja : agir).push(x);
      }
    }
    for (const s of m.signals) {
      if (vistos.has(s.codigo)) continue;
      const o = prod.get(s.codigo), id = ident(o?.sequence, s.codigo);
      if (s.etapa === 'pronto' && Number.isSafeInteger(s.pronto_ha_min)) {
        const min = s.pronto_ha_min;
        if (min >= R.PRONTO_CONFERIR_MIN) conferir.push({tipo:'conferir-saida', code:s.codigo, id, minutos:min, nivel:'info',
          fato: 'Consta pronto há ' + min + ' min, sem saída registrada', acao: 'Conferir no Gestor se já saiu'});
        else prontos.push({tipo:'pronto', code:s.codigo, id, minutos:min, nivel: min >= R.PRONTO_ATENCAO_MIN ? 'atencao' : 'normal',
          fato: 'Pronto há ' + min + ' min, sem entregador na loja', acao: min >= R.PRONTO_ATENCAO_MIN ? 'Confirmar a chegada do entregador' : ''});
      } else if (s.etapa === 'em preparo') {
        const passou = s.passou_min ?? o?.passed ?? null, min = s.minutos ?? o?.minutes ?? null, pr = pracasDe(o);
        if ((passou ?? 0) >= R.PREPARO_ATRASO_MIN || (min ?? 0) >= R.PREPARO_LONGO_MIN)
          atrasados.push({tipo:'preparo', code:s.codigo, id, minutos: Math.max(passou ?? 0, min ?? 0), nivel:'atencao', pracas:pr,
            fato: (min !== null ? min + ' min em preparo' : 'em preparo') + (passou ? ', passou ' + passou + ' min do prazo' : ''),
            acao: pr.length ? 'Ver nas praças: ' + nomesPracas(pr) : 'Conferir a comanda'});
      }
    }
  }
  // Concentração nas praças (fato de contagem, não causa): pedidos em preparo no limite do prazo.
  let gargalos = [];
  if (p) {
    const noLimite = p.orders.filter(o => (o.passed ?? 0) > 0 || (o.remaining !== null && o.remaining <= R.NO_LIMITE_FOLGA_MIN));
    const conta = new Map();
    for (const o of noLimite) for (const s of pracasDe(o)) if (s !== 'unknown') conta.set(s, (conta.get(s) ?? 0) + 1);
    gargalos = [...conta].filter(([, n]) => n >= R.GARGALO_PEDIDOS && n / noLimite.length >= R.GARGALO_PARTE)
      .sort((a, b) => b[1] - a[1]).map(([s, n]) => ({tipo:'gargalo', praca:s, nome:PRACAS[s] ?? s, pedidos:n, total:noLimite.length, nivel:'atencao',
        fato: n + ' de ' + noLimite.length + ' pedidos no limite do prazo passam por ' + (PRACAS[s] ?? s), acao: 'Olhar a fila de ' + (PRACAS[s] ?? s)}));
  }
  const ordem = {critico:0, atencao:1, info:2, normal:3};
  agir.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || b.minutos - a.minutos);
  for (const l of [naLoja, prontos, conferir, atrasados]) l.sort((a, b) => b.minutos - a.minutos);
  return {
    capturado_em: cap,
    fontes: {motoboys: m?.source_at ?? null, producao: p?.source_at ?? null, gestor: g?.source_at ?? null, rota_propria: rotaPropria?.observed_at ?? null},
    resumo: g ? {preparo:g.preparo, prontos:g.prontos, rota:g.rota, aceite:g.aceite, ativos:g.preparo + g.prontos + g.rota + g.aceite, chegada:g.chegada} : null,
    agir, naLoja, prontos, conferir, atrasados, gargalos,
    rota: {proprias: rotaPropria ? rotaPropria.trips : null, ifood: g ? g.rota : null},
  };
}

const li = x => '<li data-nivel="' + esc(x.nivel) + '" data-exp-code="' + esc(x.code ?? x.praca ?? '') + '"><b>' + esc(x.id ?? x.nome) + '</b> · ' + esc(x.fato) + (x.acao ? '<br><strong>' + esc(x.acao) + '</strong>' : '') + '</li>';
const bloco = (titulo, lista, vazio, extra = '') => '<h3>' + esc(titulo) + ' · ' + esc(lista.length) + '</h3>' + (lista.length ? '<ul class="exp-lista">' + lista.map(li).join('') + '</ul>' : '<p>' + esc(vazio) + '</p>') + extra;

export function expedicaoAgoraView(v, now = __agoraLeitura()) {
  const x = modeloExpedicao(v, now);
  if (!x) return '<section class="real-card" data-expedicao><h2>Expedição agora</h2><p>Sem leitura atual do Itaim.</p></section>';
  const f = x.fontes, metric = (l, n) => '<div class="refino-metric"><small>' + esc(l) + '</small><strong>' + esc(n ?? '—') + '</strong></div>';
  const resumo = x.resumo ? '<div class="refino-metrics">' + metric('Em preparo', x.resumo.preparo) + metric('Prontos', x.resumo.prontos) + metric('Em rota', x.resumo.rota) + metric('Com entregador na loja', x.resumo.chegada) + '</div><p class="agora-ativos" data-ativos-gestor="' + esc(x.resumo.ativos) + '"><small>Ativos no Gestor: <b>' + esc(x.resumo.ativos) + '</b>' + (x.resumo.aceite ? ' · inclui ' + esc(x.resumo.aceite) + ' aguardando aceite' : '') + '</small></p>' : '<p>Contagens do Gestor sem leitura agora.</p>';
  const semMotoboys = f.motoboys === null ? '<p>TV de motoboys do Gestor sem leitura agora: sem como dizer quem está na loja.</p>' : '';
  const propria = x.rota.proprias === null ? '<p>Entregas próprias: sem leitura agora.</p>'
    : x.rota.proprias.length ? '<ul class="exp-lista">' + x.rota.proprias.map(tr => '<li><b>' + esc(tr.rider || 'Motoboy') + '</b> · ' + esc(ESTADO_VIAGEM[tr.state] ?? 'estado a conferir') + ' · ' + esc(tr.stops) + ' parada(s), ' + esc(tr.delivered) + ' entregue(s)</li>').join('') + '</ul>'
    : '<p>Nenhuma entrega própria em rota.</p>';
  return '<section class="real-card expedicao-agora" data-expedicao><h2>Expedição agora</h2><small>Gestor às ' + esc(f.motoboys ? hora(f.motoboys) : f.gestor ? hora(f.gestor) : '—') + ' · leitura das ' + esc(hora(x.capturado_em)) + '</small>' + resumo + semMotoboys
    + bloco('Agir agora', x.agir, 'Nada pedindo intervenção na expedição nesta leitura.')
    + bloco('Prontos aguardando retirada', x.prontos, 'Nenhum pronto parado sem entregador.')
    + bloco('Motoboys na loja', x.naLoja, 'Nenhum outro entregador na loja.')
    + '<h3>Em rota</h3><p>iFood: ' + esc(x.rota.ifood ?? '—') + ' em rota pelo Gestor.</p>' + propria
    + (x.atrasados.length ? '<details id="exp-atrasados"><summary>Preparo além do prazo, sem entregador na loja · ' + esc(x.atrasados.length) + '</summary><ul class="exp-lista">' + x.atrasados.map(li).join('') + '</ul></details>' : '')
    + (x.gargalos.length ? '<details id="exp-gargalos" open><summary>Concentração nas praças · ' + esc(x.gargalos.length) + '</summary><ul class="exp-lista">' + x.gargalos.map(li).join('') + '</ul><small>Contagem dos pedidos em preparo que passaram do prazo ou têm até ' + REGRAS.NO_LIMITE_FOLGA_MIN + ' min. Mostra onde eles se juntam; não diz o porquê.</small></details>' : '')
    + (x.conferir.length ? '<details id="exp-conferir"><summary>Conferir no Gestor · ' + esc(x.conferir.length) + '</summary><ul class="exp-lista">' + x.conferir.map(li).join('') + '</ul><small>Prontos há ' + REGRAS.PRONTO_CONFERIR_MIN + ' min ou mais sem saída registrada: o mais comum é ter saído sem baixa. Não contam como alerta.</small></details>' : '')
    + '</section>';
}
