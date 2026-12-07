'use strict';
// GATILHO PELO EVENTO DO GESTOR (07/12/2026, decisão do César: "o Pronto deve utilizar o evento operacional válido mais
// simples, sem repetir uma ação já realizada no Gestor"; "o aviso de sacolas deve aproveitar o motor existente e o fluxo
// real da montagem"). Roda dentro da 5397, ao lado do núcleo, e só usa o que já existe:
//   · PRONTO: o evento é o Pronto que a equipe dá no próprio Gestor (READY_TO_PICKUP nos arquivos locais). O DeliveryOS
//     registra esse Pronto no livro (origem GESTOR, CONFIRMADO). Nenhum clique: o robô nunca repete o que o Gestor já tem.
//   · AVISO: no mesmo Pronto (fim real da montagem), se o motor de sacolas publicou para ESTE pedido uma quantidade EXATA
//     de 2 a 9, agenda o aviso automático pelo núcleo (janela de cancelamento, revalidação, livro, suspensão por tipo).
//     A quantidade é PREVISTA pelo motor, registrada como tal (base PREVISTA_EXATA); nunca vira "conferida".
//     Motor com "mínimo", "a conferir", sem publicação, leitura velha ou pedido fora da janela: nada é enviado.
// Falha em qualquer leitura = nada acontece (fail-closed). Nenhum dado de cliente é gravado ou exposto.
const crypto = require('crypto'), http = require('http');
const sha = x => crypto.createHash('sha256').update(String(x)).digest('hex');
const JANELA_MS = 15 * 60e3, FRESCOR_MS = 180e3;

function lerPrevisaoHttp({ porta = 5298, timeoutMs = 8000 } = {}) {
  return new Promise(ok => {
    const q = http.get({ host: '127.0.0.1', port: porta, path: '/api/copiloto?unit_id=ITAIM&pedidos=1', headers: { accept: 'application/json' }, timeout: timeoutMs }, r => {
      const partes = []; let n = 0;
      r.on('data', d => { n += d.length; if (n < 20e6) partes.push(d); });
      r.on('end', () => { if (r.statusCode !== 200) return ok(null); try { ok(JSON.parse(Buffer.concat(partes).toString('utf8'))); } catch { ok(null); } });
    });
    q.on('error', () => ok(null)); q.on('timeout', () => { q.destroy(); ok(null); });
  });
}

/** Do snapshot do Copiloto: Map chave_gestor → {exatas, minimo}, só se a leitura for fresca. */
function previsoesDoSnapshot(json, agora) {
  const op = json?.operacao_ifood ?? null, med = op?.medicao_itaim ?? json?.medicao_itaim ?? null;
  const gravado = Date.parse(op?.gravado_em ?? json?.gravado_em ?? '');
  if (!Number.isFinite(gravado) || agora - gravado > FRESCOR_MS || gravado > agora + 60e3) return { motivo: 'previsao_velha', mapa: null };
  if (!med || !Array.isArray(med.duas_sacolas)) return { motivo: 'previsao_ausente', mapa: null };
  const mapa = new Map();
  for (const s of med.duas_sacolas) if (s && /^[a-f0-9]{64}$/.test(String(s.chave_gestor || ''))) mapa.set(s.chave_gestor, { exatas: s.exatas ?? null, minimo: s.minimo ?? null });
  return { motivo: null, mapa };
}

function criarGatilho({ nucleo, fonte, livro, chaveDe, config, lerPrevisao = lerPrevisaoHttp, relogio = Date.now, registrar = () => {} }) {
  const inicio = relogio(), tentados = new Set();
  const cont = { ciclos: 0, prontos_registrados: 0, avisos_agendados: 0, sem_previsao_exata: 0, previsao_indisponivel: 0, recusados: {}, ultimo_ciclo: null, inicio: new Date(inicio).toISOString() };
  const recusa = m => { cont.recusados[m] = (cont.recusados[m] || 0) + 1; };
  async function ciclo() {
    cont.ciclos++; const agora = relogio(); cont.ultimo_ciclo = new Date(agora).toISOString();
    const f = fonte.ler(); if (f.estado !== 'lido') return;
    // Pedidos cujo Pronto no Gestor aconteceu depois que este gatilho subiu e há no máximo 15 min (nunca um acúmulo antigo).
    const novos = f.pedidos.filter(p => { const t = Date.parse(p?.eventos?.READY_TO_PICKUP || ''); return Number.isFinite(t) && t >= inicio - 2000 && agora - t <= JANELA_MS && t <= agora + 60e3 && /^\d{4}$/.test(String(p.codigo_curto)) && p.id_interno; });
    if (!novos.length) return;
    let prev = null;
    for (const p of novos) {
      const id = String(p.id_interno).toLowerCase(), e = p.eventos || {};
      // PRONTO: registra o evento do Gestor (uma vez). Nunca sobrescreve o que o robô ou uma pessoa já registrou.
      const kp = chaveDe('PRONTO', id);
      if (!livro.estado(kp)) { livro.gravar({ chave: kp, tipo: 'PRONTO', origem: 'GESTOR', codigo: String(p.codigo_curto), idInterno: id, estado: 'CONFIRMADO', eventoEm: e.READY_TO_PICKUP, motivo: 'pronto_dado_no_gestor' }); cont.prontos_registrados++; }
      // AVISO: uma tentativa por pedido.
      const ka = chaveDe('AVISO', id); if (tentados.has(ka) || livro.estado(ka)) continue;
      if (e.CANCELLED || e.CONCLUDED) { tentados.add(ka); recusa(e.CANCELLED ? 'cancelado' : 'concluido'); continue; }
      const c = config(); if (c.avisoAutomatico !== true) { recusa('automatico_desligado'); continue; }
      if (prev === null) { const j = await lerPrevisao(); prev = j ? previsoesDoSnapshot(j, relogio()) : { motivo: 'previsao_indisponivel', mapa: null }; }
      if (!prev.mapa) { cont.previsao_indisponivel++; recusa(prev.motivo); continue; } // tenta de novo no próximo ciclo
      const s = prev.mapa.get(sha(p.id_interno)) || prev.mapa.get(sha(id));
      const n = s && Number.isInteger(s.exatas) ? s.exatas : null;
      if (!(n >= 2 && n <= 9)) { tentados.add(ka); cont.sem_previsao_exata++; continue; } // 1 sacola, "mínimo" ou "a conferir": o gesto continua.
      tentados.add(ka);
      const r = nucleo.automatico({ tipo: 'AVISO', codigo: String(p.codigo_curto), conferencia: { gatilho: 'GESTOR_PRONTO', base: 'PREVISTA_EXATA', volumes: n } });
      if (r?.estado === 'agendado') { cont.avisos_agendados++; registrar({ passo: 'aviso_agendado', n }); } else recusa(r?.motivo || 'desconhecido');
    }
  }
  let timer = null, rodando = false;
  const iniciar = (ms = 15000) => { if (timer) return; timer = setInterval(async () => { if (rodando) return; rodando = true; try { await ciclo(); } catch { recusa('erro_ciclo'); } finally { rodando = false; } }, ms); timer.unref?.(); };
  return { ciclo, iniciar, estado: () => ({ ...cont, recusados: { ...cont.recusados } }) };
}
module.exports = { criarGatilho, previsoesDoSnapshot, lerPrevisaoHttp };
