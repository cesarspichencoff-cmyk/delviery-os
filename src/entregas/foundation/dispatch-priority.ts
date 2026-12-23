/**
 * Regra da operação (César, 22/12): quem está muito atrasado sai primeiro; pagamento on-line é só
 * deixar, então pode ficar no caminho sem segurar o atrasado.
 *
 * O relógio é a ABERTURA da comanda. O prazo prometido ao cliente não chega nesta fonte, e por isso
 * nada aqui se chama "prazo". Os números são ponto de partida, para ajustar com viagem real.
 */
export const GRANDE_ATRASO_S = 60 * 60;
/** Abertos com menos que isto de diferença são "igualmente atrasados": o caminho decide. */
export const EMPATE_S = 10 * 60;
/** Quanto uma parada de só deixar pode atrasar quem está há mais tempo esperando. */
export const DESVIO_TOLERADO_S = 5 * 60;
/** Acima disto a comanda pode já ter saído por fora do app: aparece, mas não encabeça a lista. */
export const CONFERIR_S = 3 * 60 * 60;

export const PARADA_SO_DEIXAR_S = 90;
export const PARADA_COMUM_S = 180;
export const PARADA_COBRAR_S = 240;

export interface PaymentHint { payment?: string | null; pagamento_online?: boolean | null }

/** Só é "só deixar" quando a fonte diz que o pagamento foi on-line. Pix sem isso ainda se confere na porta. */
export function handlingFor(p: PaymentHint | undefined): number {
  if (p?.pagamento_online === true || p?.payment === "online") return PARADA_SO_DEIXAR_S;
  if (p?.payment === "levar_maquina" || p?.payment === "dinheiro") return PARADA_COBRAR_S;
  return PARADA_COMUM_S;
}

export interface PriorityStop { waited_seconds?: number; handling_seconds?: number }

/** `a` está muito atrasado e esperando bem mais que `b`? Então `a` passa na frente. */
export function goesBefore(a: PriorityStop, b: PriorityStop): boolean {
  const wa = a.waited_seconds ?? 0;
  return wa >= GRANDE_ATRASO_S && wa - (b.waited_seconds ?? 0) > EMPATE_S;
}

export const quickDrop = (s: PriorityStop) => (s.handling_seconds ?? PARADA_COMUM_S) <= PARADA_SO_DEIXAR_S;

/** Sem mapa não há caminho para comparar: vale só o tempo de espera; sem hora, fica na ordem escolhida. */
export function orderByWait<T extends PriorityStop>(stops: readonly T[]): T[] {
  return stops.map((s, i) => ({ s, i }))
    .sort((a, b) => (b.s.waited_seconds ?? -1) - (a.s.waited_seconds ?? -1) || a.i - b.i).map(x => x.s);
}
