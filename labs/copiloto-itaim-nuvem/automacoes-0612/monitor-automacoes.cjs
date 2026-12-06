'use strict';
// Observa os primeiros disparos reais do Pronto/aviso automáticos (06/12, missão final). Só leitura: GET /nucleo/estado
// a cada 60 s e as linhas novas do livro (sem código de cliente além do código curto do pedido). Para sozinho em 12 h.
const fs = require('fs'), path = require('path');
const LIVRO = 'C:\Users\Tata\DeliveryOS-ReaderV3-Preflight\Ensaio-Copiloto-d5282034\_arquivo\acoes-itaim\livro-acoes.jsonl';
const SAIDA = path.join(__dirname, 'MONITOR_AUTOMACOES.jsonl'), FIM = Date.now() + 12 * 3600e3;
let pos = fs.existsSync(LIVRO) ? fs.statSync(LIVRO).size : 0, ult = '';
const reg = o => fs.appendFileSync(SAIDA, JSON.stringify({ em: new Date().toISOString(), ...o }) + '\n');
reg({ inicio: true, pid: process.pid, livro_bytes: pos });
async function passo() {
  let e = null; try { const r = await fetch('http://127.0.0.1:5397/nucleo/estado', { signal: AbortSignal.timeout(5000) }); e = await r.json(); } catch (x) { e = { erro: x.message }; }
  const resumo = e.erro ? e : { pronto: e.prontoAutomatico, aviso: e.avisoAutomatico, vinculo: e.vinculo, ev: e.evidencia && { p: e.evidencia.prontosConfirmados, a: e.evidencia.avisosComprovados, inc: e.evidencia.incertosAbertos, susp: e.evidencia.suspensas }, aConferir: (e.aConferir || []).length };
  const k = JSON.stringify(resumo); if (k !== ult) { reg({ estado: resumo }); ult = k; }
  try { const t = fs.statSync(LIVRO).size; if (t > pos) { const fd = fs.openSync(LIVRO, 'r'), b = Buffer.alloc(t - pos); fs.readSync(fd, b, 0, b.length, pos); fs.closeSync(fd); pos = t;
    for (const l of b.toString('utf8').split('\n').filter(Boolean)) { try { const j = JSON.parse(l); reg({ livro: { tipo: j.tipo, codigo: j.codigo, estado: j.estado, origem: j.origem ?? j.modo ?? null, motivo: j.motivo ?? j.resultado ?? null } }); } catch { reg({ livro_linha_invalida: l.length }); } } } } catch {}
}
(async () => { while (Date.now() < FIM) { await passo(); await new Promise(r => setTimeout(r, 60000)); } reg({ fim: true }); })();
