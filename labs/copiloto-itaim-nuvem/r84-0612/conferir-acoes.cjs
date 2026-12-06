// SÓ LEITURA, no caixa: o que o executor R83/R84 registrou desde um instante. Conta linhas e valores de estado/tipo do
// livro de ações e da telemetria; nunca imprime pedido, cliente, texto de mensagem nem UUID.
// node conferir-acoes.cjs [desde-ISO]     (padrão: 2026-12-02T00:00:00Z)
'use strict'; const fs = require('fs'), path = require('path');
const B = 'C:\\Users\\Tata\\DeliveryOS-ReaderV3-Preflight\\Ensaio-Copiloto-d5282034';
const ARQ = { livro: path.join(B, '_arquivo', 'acoes-itaim', 'livro-acoes.jsonl'), telemetria: path.join(B, 'robo-actions-r83.jsonl') };
const desde = Date.parse(process.argv[2] ?? '2026-12-02T00:00:00Z'); if (!Number.isFinite(desde)) throw Error('data');
const CAMPOS = /^(estado|status|state|resultado|result|tipo|type|acao|action|etapa|stage|origem|source)$/i;
const quando = j => { for (const k of ['em', 'at', 'ts', 'timestamp', 'criado_em', 'created_at', 'registrado_em']) { const t = typeof j[k] === 'number' ? j[k] : Date.parse(j[k]); if (Number.isFinite(t)) return t; } return null; };
const out = {};
for (const [nome, f] of Object.entries(ARQ)) {
  if (!fs.existsSync(f)) { out[nome] = 'AUSENTE'; continue; }
  const st = fs.statSync(f), linhas = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
  const r = { linhas: linhas.length, modificado: st.mtime.toISOString(), desde: 0, sem_hora: 0, valores: {} };
  for (const l of linhas) { let j; try { j = JSON.parse(l); } catch { r.ilegiveis = (r.ilegiveis || 0) + 1; continue; }
    const t = quando(j); if (t === null) r.sem_hora++; else if (t < desde) continue; r.desde++;
    for (const [k, v] of Object.entries(j)) if (CAMPOS.test(k) && (typeof v === 'string' && v.length <= 40 && /^[A-Za-z_:-]+$/.test(v))) r.valores[k + '=' + v] = (r.valores[k + '=' + v] || 0) + 1; }
  out[nome] = r;
}
console.log(JSON.stringify({ desde: new Date(desde).toISOString(), ...out }, null, 1));
