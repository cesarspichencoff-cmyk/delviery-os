'use strict';
// SAC da loja servido pela 5397 — transporte T2 do CONTRATO_SAC_CHAT_R11_4.md §2. O chat NUNCA sai do caixa: não existe
// rota equivalente no Cloudflare, e esta só responde a 127.0.0.1:5397 (a 5397 recusa qualquer outro Host antes daqui).
//
//   GET /api/sac/chat?unit_id=ITAIM  → 200 com deliveryos-sac-chat@1 (ok/parcial), 503 com o mesmo schema quando não há
//                                      leitura (robô parado, Gestor fechado, loja não comprovada…), 400 outra unidade.
//   GET /sac                         → tela local: a MESMA sacListView da revisão i, sem nada novo de regra.
//   GET /sac-assets/<arquivo>        → só a lista fechada ASSETS (fecho de imports da sacListView + CSS + tela).
//
// Só leitura: nenhuma conversa é aberta (o robô lê só a lista), nada é escrito, `trecho` sai sempre "" (sac-chat-r115).
// Uma leitura em voo por vez e reaproveitada por `cacheMs`: a tela pedir a cada 30 s não multiplica o trabalho do robô.
// Se este módulo falhar ao carregar, a 5397 segue exatamente como antes (o gancho é protegido por try/catch).
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const SCHEMA = 'deliveryos-sac-chat@1';
const ASSETS = new Set(['sac-list-r114.js', 'relogio-leitura.js', 'order-identity-r60.js', 'commercial-consultation-contract.js',
  'native-sequence-proof-r70.js', 'revision-observation-r4.js', 'sac-loja.css', 'sac-loja-tela.js']);
const TIPOS = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8' };
const JSON_T = 'application/json; charset=utf-8';
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const indisponivel = motivo => ({ schema: SCHEMA, unit_id: 'ITAIM', estado_leitura: 'indisponivel', ...(motivo ? { motivo } : {}) });

// 06/12 (missão final): `memoria` (sac-memoria-5397.cjs) é a fonte PRIMÁRIA — a lista sai da memória da página, gaveta
// fechada. A leitura do robô pela gaveta (`mensagens`) só entra se a memória falhar, e no máximo uma vez a cada
// `gavetaMinMs`: nunca em laço. Sem `memoria`, o comportamento é o de antes (só `mensagens`).
function criar({ mensagens, memoria = null, dir = __dirname, agora = Date.now, cacheMs = 15000, gavetaMinMs = 5 * 60_000 } = {}) {
  if (typeof mensagens !== 'function') throw new TypeError('mensagens obrigatorio');
  let montador = null, ultimo = null, emVoo = null, ultimaGaveta = -Infinity;
  const carregar = () => montador ??= import(pathToFileURL(path.join(dir, 'sac-chat-r115.mjs')).href).then(m => m.montarSacChat);
  async function fonte() {
    if (typeof memoria !== 'function') return mensagens();
    let m = null; try { m = await memoria(); } catch {}
    if (m && m.cobertura === 'leitura') return m;
    if (agora() - ultimaGaveta >= gavetaMinMs) { ultimaGaveta = agora(); return mensagens(); }
    return m || { cobertura: 'indisponivel', motivo: 'memoria_indisponivel' };
  }
  async function ler() {
    if (ultimo && agora() - ultimo.em >= 0 && agora() - ultimo.em < cacheMs) return ultimo.v;
    if (emVoo) return emVoo;
    emVoo = (async () => {
      try { const [montar, robo] = await Promise.all([carregar(), fonte()]); const v = montar(robo, { now: agora() }); ultimo = { em: agora(), v }; return v; }
      finally { emVoo = null; }
    })();
    return emVoo;
  }
  const cab = (tipo, extra) => ({ 'content-type': tipo, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra });
  const responder = (res, status, tipo, corpo, extra) => { res.writeHead(status, cab(tipo, extra)); res.end(corpo); };
  const nossa = p => p === '/api/sac/chat' || p === '/sac' || p === '/sac/' || p.startsWith('/sac-assets/');
  function tratar(req, res, u) {
    if (!nossa(u.pathname)) return false;
    if (req.method !== 'GET') { responder(res, 405, JSON_T, '{"erro":"somente_consulta"}'); return true; }
    if (u.pathname === '/api/sac/chat') {
      if (u.searchParams.get('unit_id') !== 'ITAIM') { responder(res, 400, JSON_T, JSON.stringify(indisponivel('unidade_invalida'))); return true; }
      ler().then(v => {
        const valido = v && v.schema === SCHEMA && v.unit_id === 'ITAIM';
        const ok = valido && (v.estado_leitura === 'ok' || v.estado_leitura === 'parcial');
        responder(res, ok ? 200 : 503, JSON_T, JSON.stringify(valido ? v : indisponivel('erro_leitura')));
      }, () => responder(res, 503, JSON_T, JSON.stringify(indisponivel('erro_leitura'))));
      return true;
    }
    const arq = u.pathname.startsWith('/sac-assets/') ? u.pathname.slice('/sac-assets/'.length) : 'sac-loja.html';
    if (arq !== 'sac-loja.html' && !ASSETS.has(arq)) { responder(res, 404, 'text/plain; charset=utf-8', 'nao encontrado'); return true; }
    const caminho = arq === 'sac-loja.html' ? path.join(dir, arq) : path.join(dir, 'assets', arq);
    fs.readFile(caminho, (e, b) => e ? responder(res, 404, 'text/plain; charset=utf-8', 'nao encontrado')
      : responder(res, 200, TIPOS[path.extname(arq)], b, arq === 'sac-loja.html' ? { 'content-security-policy': CSP, 'referrer-policy': 'no-referrer' } : undefined));
    return true;
  }
  return { tratar, ler };
}
module.exports = { criar, ASSETS, SCHEMA, CSP };
