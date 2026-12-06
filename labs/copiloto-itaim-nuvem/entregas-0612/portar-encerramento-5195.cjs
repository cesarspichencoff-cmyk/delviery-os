'use strict';
// PORTA o encerramento administrativo seguro (repo 0c8bb518, testado E1–E12) para a console da 5195, que é de outra
// linhagem (dispatch-intake-candidate-20261203: rota, intake, roster do servidor). Substituições ANCORADAS: cada âncora
// existe exatamente uma vez no arquivo de origem de SHA conhecido, ou nada é gerado. Não instala nada: grava em <saida>.
//   node portar-encerramento-5195.cjs <console.js da 5195> <saida.js>
// O que muda, e só isto: (1) constantes e funções do painel; (2) a linha "como foi encerrada" na lista (só aparece se o
// servidor mandar `close`; o servidor da 5195 ainda não manda, então hoje não aparece nada); (3) o botão só onde o
// domínio aceita (em_rota, retornando, sem_atualizacao), continua escondido do operador de expedição, e abre um painel
// com motivo de 10+ caracteres e a declaração "não confirma entrega"; (4) o envio leva o motivo escrito.
const fs = require('fs'), crypto = require('crypto');
const ORIGEM_SHA = '806465513C9C2F46';
function trocar(s, de, para, rotulo) {
  const n = s.split(de).length - 1;
  if (n !== 1) throw Error('ANCORA_' + rotulo + '_' + n);
  return s.replace(de, () => para);
}
function portar(src) {
  let s = src;
  s = trocar(s, 'const pending = createPendingCommands();\n', `const pending = createPendingCommands();

/* Encerramento ADMINISTRATIVO pelo console. Nunca é um clique só: o botão abre um painel que
   exige motivo escrito (mínimo CLOSE_REASON_MIN caracteres) e a declaração de que nada é
   confirmado como entregue. O responsável é quem entrou com o código: o servidor grava o ator
   da sessão no evento trip_closed_manual, com o motivo — o painel só mostra quem será. */
const CLOSE_REASON_MIN = 10;
const CLOSABLE_STATES = ["em_rota", "retornando", "sem_atualizacao"];
let closeDraft = null; // { tripId, reason, ack }
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => \`&#\${c.charCodeAt(0)};\`);
function closeReasonOk(reason) {
  return String(reason ?? "").trim().length >= CLOSE_REASON_MIN;
}
const ROLE_LABEL = {
  operador_expedicao: "Operador",
  lider_delivery: "Líder",
  gerente: "Gerente",
  motoboy_interno: "Motoboy",
};
`, 'CONSTANTES');
  s = trocar(s, 'function renderTrips() {\n', `/** Viagem encerrada: diz COMO. Administrativo nunca se parece com entrega confirmada. */
function closeLine(t) {
  if (t.state !== "encerrada" || !t.close) return "";
  if (t.close.mode !== "manual") return \`<div class="meta">Encerrada no fluxo normal</div>\`;
  const semConf = t.deliveries.filter((d) => d.active && d.state !== "entregue_confirmado").length;
  return \`<div class="meta close-admin" data-close="manual">
    <strong>Encerramento administrativo</strong> · não confirma entrega\${semConf ? \` · \${semConf} pedido(s) sem confirmação\` : ""}
    <br>Motivo: \${esc(t.close.reason)}\${t.close.actor_id ? \` · por \${esc(t.close.actor_id)}\` : ""}
  </div>\`;
}

function renderTrips() {
`, 'CLOSELINE');
  s = trocar(s, '          <div class="meta">Motoboy: ${riderName(t.courier_actor_id)}</div>\n          ${dels}\n',
    '          <div class="meta">Motoboy: ${riderName(t.courier_actor_id)}</div>\n          ${closeLine(t)}\n          ${dels}\n', 'LISTA');
  s = trocar(s, `  if (["em_rota", "retornando", "preparando_saida"].includes(active.state)) {
    if (!isDispatchOperator) {
      btns.push(
        \`<button type="button" data-act="close" data-trip="\${active.trip_id}">Encerrar viagem</button>\`,
      );
    }
    btns.push(
      \`<button type="button" class="ghost" data-act="remove" data-trip="\${active.trip_id}">Tirar um pedido</button>\`,
    );
  }
  actions.innerHTML = btns.join("");
  actions.querySelectorAll("button[data-act]").forEach((btn) => {
    btn.addEventListener("click", () => onTripAct(btn.dataset.act, btn.dataset.trip));
  });
}
`, `  // Só onde o domínio aceita encerramento manual (antes o botão aparecia na montagem e falhava).
  if (!isDispatchOperator && CLOSABLE_STATES.includes(active.state) && closeDraft?.tripId !== active.trip_id) {
    btns.push(
      \`<button type="button" data-act="close" data-trip="\${active.trip_id}">Encerrar viagem…</button>\`,
    );
  }
  if (["em_rota", "retornando", "preparando_saida"].includes(active.state)) {
    btns.push(
      \`<button type="button" class="ghost" data-act="remove" data-trip="\${active.trip_id}">Tirar um pedido</button>\`,
    );
  }
  if (closeDraft && (isDispatchOperator || closeDraft.tripId !== active.trip_id || !CLOSABLE_STATES.includes(active.state))) closeDraft = null;
  actions.innerHTML = btns.join("") + (closeDraft ? closePanelHtml(active) : "");
  actions.querySelectorAll("button[data-act]").forEach((btn) => {
    btn.addEventListener("click", () => onTripAct(btn.dataset.act, btn.dataset.trip));
  });
  if (closeDraft) wireClosePanel();
}

function closePanelHtml(trip) {
  const abertas = trip.deliveries.filter((d) => d.active && d.state !== "entregue_confirmado");
  const who = snap?.actor
    ? \`\${esc(ROLE_LABEL[snap.actor.role] || snap.actor.role)} · \${esc(snap.actor.actor_id)}\`
    : "quem entrou com o código";
  return \`<section class="close-panel" id="closePanel" role="dialog" aria-labelledby="closePanelTitle">
    <h3 id="closePanelTitle">Encerramento administrativo</h3>
    <p>Encerra a viagem no sistema. <strong>Não confirma entrega.</strong>
      \${abertas.length ? \`\${abertas.length} pedido(s) ficam como estão: \${abertas.map((d) => esc(d.order_ref)).join(", ")}.\` : "Nenhum pedido aberto."}</p>
    <p class="meta">Responsável registrado: <strong id="closeWho">\${who}</strong></p>
    <label for="closeReason">Motivo (obrigatório, mínimo \${CLOSE_REASON_MIN} caracteres)</label>
    <textarea id="closeReason" maxlength="280" rows="2" placeholder="Ex.: motoboy voltou e a viagem ficou aberta no aparelho">\${esc(closeDraft.reason)}</textarea>
    <label class="ack"><input type="checkbox" id="closeAck" \${closeDraft.ack ? "checked" : ""}>
      Entendo que isto não confirma nenhuma entrega</label>
    <div class="actions">
      <button type="button" class="ghost" id="closeCancel">Cancelar</button>
      <button type="button" class="danger" id="closeConfirm" data-trip="\${trip.trip_id}" disabled>Encerrar administrativamente</button>
    </div>
  </section>\`;
}

function wireClosePanel() {
  const reason = $("closeReason"), ack = $("closeAck"), ok = $("closeConfirm");
  const sync = () => {
    closeDraft.reason = reason.value;
    closeDraft.ack = ack.checked;
    ok.disabled = !(closeReasonOk(reason.value) && ack.checked);
  };
  reason.addEventListener("input", sync);
  ack.addEventListener("change", sync);
  $("closeCancel").addEventListener("click", () => { closeDraft = null; renderFocus(); });
  $("closePanel").addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeDraft = null; renderFocus(); }
  });
  ok.addEventListener("click", () => onTripAct("close-confirm", ok.dataset.trip));
  sync();
}
`, 'BOTOES');
  s = trocar(s, `    } else if (act === "close") {
      await pending.run(\`cls:\${tripId}\`, () => ({
        type: "CloseTripManually",
        command_id: cid("cls"),
        occurred_at: now(),
        unit_id: "demo-unit",
        trip_id: tripId,
        reason: "Encerramento pelo console",
        actor: { actor_id: "lid-demo", role: "lider_delivery" },
      }));
`, `    } else if (act === "close") {
      // Primeiro toque só abre o painel: nada é enviado.
      closeDraft = { tripId, reason: "", ack: false };
      renderFocus();
      $("closeReason")?.focus();
      return;
    } else if (act === "close-confirm") {
      const draft = closeDraft;
      if (!draft || draft.tripId !== tripId || !draft.ack || !closeReasonOk(draft.reason)) {
        throw new Error("Encerramento exige motivo e confirmação");
      }
      const reason = draft.reason.trim();
      await pending.run(\`cls:\${tripId}\`, () => ({
        type: "CloseTripManually",
        command_id: cid("cls"),
        occurred_at: now(),
        unit_id: "demo-unit",
        trip_id: tripId,
        reason,
        // Na demonstração vale este ator; no piloto o servidor troca pelo da sessão.
        actor: { actor_id: "lid-demo", role: "lider_delivery" },
      }));
      closeDraft = null;
`, 'ENVIO');
  return s;
}
// CSS: a 5195 serve o console.css de SHA D905F3AD…, idêntico ao do repo em 0c8bb518~1; o commit 0c8bb518 só ACRESCENTA
// o bloco de console-encerramento.css no fim (conferido: origem + bloco = 53DB1417…, o console.css de 0c8bb518).
const CSS_ORIGEM_SHA = 'D905F3AD775C08A2E2C01069D40DAD0132CB15935EB1CD0209C19E0C650BD639';
const CSS_SAIDA_SHA = '53DB141778EFCD0EE44AF77EDD3295885F6F8F21B3A66DDD1E0104FF2BCB0452';
const sha = b => crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
function portarCss(b) {
  if (sha(b) !== CSS_ORIGEM_SHA) throw Error('CSS_ORIGEM_SHA_DIFERENTE ' + sha(b));
  const out = Buffer.concat([b, fs.readFileSync(require('path').join(__dirname, 'console-encerramento.css'))]);
  if (sha(out) !== CSS_SAIDA_SHA) throw Error('CSS_SAIDA_SHA_DIFERENTE ' + sha(out));
  return out;
}
//   node portar-encerramento-5195.cjs <console.js> <saida.js> [<console.css> <saida.css>]
if (require.main === module) {
  const [orig, saida, css, saidaCss] = process.argv.slice(2);
  const b = fs.readFileSync(orig), h = sha(b);
  if (!h.startsWith(ORIGEM_SHA)) throw Error('ORIGEM_SHA_DIFERENTE ' + h);
  const crlf = b.includes('\r\n'), out = portar(b.toString('utf8').replace(/\r\n/g, '\n'));
  fs.writeFileSync(saida, crlf ? out.replace(/\n/g, '\r\n') : out);
  const r = { origem_sha256: h, saida_sha256: sha(fs.readFileSync(saida)) };
  if (css) { fs.writeFileSync(saidaCss, portarCss(fs.readFileSync(css))); r.css_saida_sha256 = sha(fs.readFileSync(saidaCss)); }
  console.log(JSON.stringify(r));
}
module.exports = { portar, portarCss };
