/**
 * DeliveryOS — Visual · Janela de custódia (G1, protótipo, função pura).
 *
 * Pergunta que responde: "dado este pedido, em que trecho de gravação de qual DVR eu olho?"
 * Nasce da dor registrada no WhatsApp ("Agora terei que olhar as câmeras para ver quem pegou").
 *
 * O que NÃO faz: não acessa DVR, não guarda credencial, não vê imagem, não acusa ninguém.
 * Devolve janelas de tempo JÁ CORRIGIDAS pelo desvio de relógio medido de cada DVR, com as
 * incertezas explícitas. Quem decide olhar é o humano (Lei 6).
 *
 * Regras de verdade:
 *  - Sem carimbo => sem janela (nunca inventar horário).
 *  - Carimbo inferido => janela marcada como inferida e alargada.
 *  - Desvio de relógio desconhecido ou velho => alargar e avisar, nunca fingir precisão.
 *  - Mapa câmera→local ausente => devolve só o DVR, não inventa canal.
 */
import type { Transicao } from "../core/dominio";

/** Medição do relógio de um DVR contra hora de referência (NTP). desvio = hora_DVR − hora_real. */
export interface RelogioDvr {
  dvr_id: string;             // ex.: "dvr-b"
  host: string;               // endereço na LAN (sem credencial, nunca)
  desvio_s: number | null;    // null = nunca medido
  medido_em: string | null;   // ISO 8601 da medição
  fuso_local_min: number;     // fuso do relógio do DVR em minutos (ex.: -180 para GMT-03:00)
}

/** Para que serve uma câmera no fluxo do pedido. "desconhecido" é estado legítimo. */
export type Papel = "expedicao" | "retirada_motoboy" | "balcao" | "caixa" | "producao" | "desconhecido";

export interface CameraMapeada {
  dvr_id: string;
  canal: number;              // 1..16, numeração do DVR
  papel: Papel;
  fonte_do_mapa: "observado_no_local" | "nome_no_dvr" | "hipotese";
}

export type MotivoAviso =
  | "sem_carimbo_pronto"
  | "sem_carimbo_saida"
  | "carimbo_inferido"
  | "relogio_nunca_medido"
  | "relogio_medicao_velha"
  | "mapa_cameras_ausente"
  | "playback_fuso_nao_validado";

export interface JanelaCustodia {
  pedido_id: string;
  dvr_id: string;
  canais: number[];                 // vazio quando o mapa não diz quais
  inicio_real: string;              // ISO, hora real (referência)
  fim_real: string;
  inicio_dvr_local: string;         // "YYYY_MM_DD_HH_MM_SS" no relógio do DVR (formato de busca Dahua/Intelbras)
  fim_dvr_local: string;
  margem_s: number;                 // margem aplicada de cada lado
  aberta: boolean;                  // true = sem carimbo de saída; janela vai até o teto
  procedencia: "observado" | "inferido";
  avisos: MotivoAviso[];
}

export interface OpcoesCustodia {
  agora: string;                    // ISO; injetado para manter a função pura
  margem_base_s?: number;           // padrão 60
  teto_aberta_min?: number;         // janela máxima quando não há saída; padrão 20
  validade_relogio_h?: number;      // medição mais velha que isso é "velha"; padrão 24
}

const ESTADOS_INICIO = new Set(["pronto_expedicao"]);
const ESTADOS_FIM = new Set(["saiu_entrega", "cancelado"]);
const PAPEIS_CUSTODIA: Papel[] = ["expedicao", "retirada_motoboy", "balcao"];

function fmtDvr(msReal: number, r: RelogioDvr): string {
  const ms = msReal + (r.desvio_s ?? 0) * 1000 + r.fuso_local_min * 60_000;
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}_${p(d.getUTCMonth() + 1)}_${p(d.getUTCDate())}_${p(d.getUTCHours())}_${p(d.getUTCMinutes())}_${p(d.getUTCSeconds())}`;
}

/**
 * Janelas de custódia de um pedido: do "pronto" à "saída", por DVR, corrigidas pelo relógio de cada DVR.
 * Só usa transições de FLUXO com carimbo. Não lê nada além do que recebe.
 */
export function janelasDeCustodia(
  pedido_id: string,
  transicoes: Transicao[],
  relogios: RelogioDvr[],
  mapa: CameraMapeada[],
  op: OpcoesCustodia,
): JanelaCustodia[] {
  const margemBase = op.margem_base_s ?? 60;
  const teto = (op.teto_aberta_min ?? 20) * 60_000;
  const validade = (op.validade_relogio_h ?? 24) * 3_600_000;
  const agora = Date.parse(op.agora);

  const doPedido = transicoes
    .filter((t) => t.pedido_id === pedido_id && t.dimensao === "fluxo" && t.timestamp)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const ini = doPedido.find((t) => t.estado_novo && ESTADOS_INICIO.has(t.estado_novo));
  if (!ini) return []; // sem "pronto" não há início de custódia: não inventar
  const fim = doPedido.find(
    (t) => t.estado_novo && ESTADOS_FIM.has(t.estado_novo) && t.timestamp >= ini.timestamp,
  );

  const avisosBase: MotivoAviso[] = ["playback_fuso_nao_validado"];
  const inferido = ini.procedencia === "inferido" || fim?.procedencia === "inferido";
  if (inferido) avisosBase.push("carimbo_inferido");
  if (!fim) avisosBase.push("sem_carimbo_saida");

  const t0 = Date.parse(ini.timestamp);
  const t1 = fim ? Date.parse(fim.timestamp) : Math.min(t0 + teto, agora);

  return relogios.map((r) => {
    const avisos = [...avisosBase];
    let margem = margemBase * (inferido ? 3 : 1);
    if (r.desvio_s === null || !r.medido_em) {
      avisos.push("relogio_nunca_medido");
      margem += 300; // sem medição, o erro observado nesta casa chegou a 3,5 min
    } else if (agora - Date.parse(r.medido_em) > validade) {
      avisos.push("relogio_medicao_velha");
      margem += 60;
    }
    const canais = mapa
      .filter((c) => c.dvr_id === r.dvr_id && PAPEIS_CUSTODIA.includes(c.papel))
      .map((c) => c.canal)
      .sort((a, b) => a - b);
    if (canais.length === 0) avisos.push("mapa_cameras_ausente");
    const a = t0 - margem * 1000;
    const b = t1 + margem * 1000;
    return {
      pedido_id,
      dvr_id: r.dvr_id,
      canais,
      inicio_real: new Date(a).toISOString(),
      fim_real: new Date(b).toISOString(),
      inicio_dvr_local: fmtDvr(a, r),
      fim_dvr_local: fmtDvr(b, r),
      margem_s: margem,
      aberta: !fim,
      procedencia: inferido ? "inferido" : "observado",
      avisos,
    };
  });
}
