/**
 * Demo + autoteste da janela de custódia.
 * PEDIDOS SINTÉTICOS (rotulados). Desvios de relógio: MEDIDOS em 20/12/2026 13:11 contra a.ntp.br
 * (DVR-A +9,2 s; DVR-B +207,1 s), via ONVIF GetSystemDateAndTime sem credencial.
 * Mapa de câmeras: AUSENTE de propósito (ainda não levantado no local) — a função deve dizer isso.
 */
import assert from "node:assert/strict";
import type { Transicao } from "../src/core/dominio";
import { eventId } from "../src/core/dominio";
import { janelasDeCustodia, type RelogioDvr } from "../src/visual/custodia";

const SINTETICO = "SINTÉTICO — não é pedido real";

function t(pedido_id: string, estado: Transicao["estado_novo"], ts: string, proc: Transicao["procedencia"] = "observado"): Transicao {
  return {
    event_id: eventId("ifood", pedido_id, `sint.${estado}`, ts),
    pedido_id, tipo_evento: `sint.${estado}`, fonte: "ifood", timestamp: ts, dimensao: "fluxo",
    payload_original: { rotulo: SINTETICO }, estado_anterior: null, estado_novo: estado,
    confianca: "alta", procedencia: proc,
  };
}

const relogios: RelogioDvr[] = [
  { dvr_id: "dvr-a", host: "192.168.0.52", desvio_s: 9.2, medido_em: "2026-12-20T16:11:40Z", fuso_local_min: -180 },
  { dvr_id: "dvr-b", host: "192.168.0.60", desvio_s: 207.1, medido_em: "2026-12-20T16:11:40Z", fuso_local_min: -180 },
];

const tx: Transicao[] = [
  // P1: pronto 12:30:00, saiu 12:37:30 (hora real, -03:00)
  t("SINT-P1", "pronto_expedicao", "2026-12-20T15:30:00.000Z"),
  t("SINT-P1", "saiu_entrega", "2026-12-20T15:37:30.000Z"),
  // P2: pronto inferido, sem saída
  t("SINT-P2", "pronto_expedicao", "2026-12-20T15:40:00.000Z", "inferido"),
  // P3: só recebido — nada a devolver
  t("SINT-P3", "recebido", "2026-12-20T15:20:00.000Z"),
];

const agora = "2026-12-20T16:20:00Z";
const p1 = janelasDeCustodia("SINT-P1", tx, relogios, [], { agora });
const p2 = janelasDeCustodia("SINT-P2", tx, relogios, [], { agora });
const p3 = janelasDeCustodia("SINT-P3", tx, relogios, [], { agora });
const velho = janelasDeCustodia("SINT-P1", tx, relogios, [], { agora: "2026-12-23T16:20:00Z" });
const semMedida = janelasDeCustodia("SINT-P1", tx, [{ ...relogios[1], desvio_s: null, medido_em: null }], [], { agora });

console.log(`[${SINTETICO}]`);
for (const j of [...p1, ...p2]) console.log(JSON.stringify(j));

// P1 no DVR-B: real 12:29:00 → relógio do DVR +207,1 s → 12:32:27 (truncado ao segundo)
const b1 = p1.find((j) => j.dvr_id === "dvr-b")!;
assert.equal(b1.inicio_dvr_local, "2026_12_20_12_32_27");
assert.equal(b1.fim_dvr_local, "2026_12_20_12_41_57");
const a1 = p1.find((j) => j.dvr_id === "dvr-a")!;
assert.equal(a1.inicio_dvr_local, "2026_12_20_12_29_09");
assert.equal(b1.aberta, false);
assert.ok(b1.avisos.includes("mapa_cameras_ausente"));
assert.deepEqual(b1.canais, []);
// P2: inferido → margem 3x, aberta até o teto de 20 min
const b2 = p2.find((j) => j.dvr_id === "dvr-b")!;
assert.equal(b2.margem_s, 180);
assert.equal(b2.aberta, true);
assert.ok(b2.avisos.includes("carimbo_inferido") && b2.avisos.includes("sem_carimbo_saida"));
// P3: sem "pronto" → nenhuma janela (nunca inventar)
assert.equal(p3.length, 0);
// medição de relógio velha → alarga e avisa
assert.ok(velho[1].avisos.includes("relogio_medicao_velha") && velho[1].margem_s === 120);
// relógio nunca medido → alarga muito e avisa
assert.ok(semMedida[0].avisos.includes("relogio_nunca_medido") && semMedida[0].margem_s === 360);

console.log("custodia_demo: 12 verificações OK");
