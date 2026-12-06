/**
 * "Parte que falta" (hipótese testada em 21/11): qual praça cobrar para o pedido mais atrasado, e qual parte,
 * confirmada na bancada, libera pedidos que JÁ TÊM ENTREGADOR NA LOJA. Função pura.
 *
 * Por que existe: a leitura do iFood dá a etapa do PEDIDO INTEIRO; a regra atual do Agora cobra, entre as praças do
 * mais atrasado, a que tem mais unidades atrasadas — e às vezes essa praça já terminou a parte dela. Na simulação de
 * 300 jantares (experimento-parte-que-falta.mjs), isso acontece em 11,4% dos minutos com atraso; cobrando a parte
 * NÃO confirmada na bancada, 0% com a bancada confirmando tudo, 2,5% com 80% e 8,1% com 50%. SIMULAÇÃO, não campo.
 *
 * Regra de verdade: sem confirmação da bancada, nenhuma praça é nomeada como o ponto de espera — a tela diz as praças
 * envolvidas e pede a conferência. `confirmadas` usa o id de parte do painel da Bancada: "<chave_gestor>/<praça>".
 */
const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);

/**
 * A leitura vista pelas telas do turno depois dos vistos da Boqueta desta aba: cada item de uma parte conferida sai de
 * "em preparo" para "na boqueta". Todas as contas que só olham "em preparo" (trabalho da praça, Agora, impressão da
 * fila, "também espera") passam a ignorar o que já chegou — e a praça que segura o pedido sobe sozinha na ordem.
 * Sem visto, devolve a mesma leitura (nenhuma praça é nomeada sem evento). `medicao_itaim` é do pedido inteiro e fica.
 */
/**
 * Conferência com a Teknisa DESLIGADA (leitor parado ou linha inválida: `conferencia_ativa === false`): as praças e a
 * sequência vêm de uma leitura não conferida. A Boqueta e o Preparo já as escondiam; o Agora, a busca e as ações ainda
 * cobravam praça e mostravam "Teknisa 007". Todas as telas passam a receber a MESMA leitura, sem as duas (21/11,
 * coerência entre telas). O iFood continua: atraso, entregador, código do pedido.
 */
export function leituraConferida(o) {
  if (!o?.disponivel || o.conferencia_ativa !== false) return o;
  return { ...o, previa_por_praca: null, pedidos: o.pedidos.map(p => p.teknisa?.sequencia == null ? p : { ...p, teknisa: { ...p.teknisa, sequencia: null } }) };
}

export function leituraComBancada(o, recebidas) {
  if (!recebidas?.size || !o?.previa_por_praca) return o;
  let n = 0;
  const grupos = o.previa_por_praca.grupos.map(g => ({ ...g, itens: g.itens.map(i => {
    if (i.etapa !== "em preparo" || !recebidas.has(i.chave_gestor + "/" + g.praca)) return i;
    n++;
    return { ...i, etapa: "na boqueta", na_boqueta: true };
  }) }));
  return n ? { ...o, previa_por_praca: { ...o.previa_por_praca, grupos }, partes_na_boqueta: recebidas.size } : o;
}
const identidade = p => "Teknisa " + (/^[0-9]{3}$/.test(p.teknisa?.sequencia ?? "") ? p.teknisa.sequencia : "a conferir") + " · iFood #" + p.codigo;

/** As partes de cada pedido em preparo: praça, itens e se a bancada confirmou. Item sem praça impede a conclusão. */
export function partesDosPedidos(o, pedidoAtual, confirmadas = new Set()) {
  const pedidos = new Map();
  if (!o?.disponivel || o.leitura_velha || !o.previa_por_praca) return pedidos;
  for (const g of o.previa_por_praca.grupos) {
    if (g.ambiente !== "sushi" && g.ambiente !== "cozinha") continue;
    for (const i of g.itens) {
      const p = pedidoAtual(o, i.chave_gestor);
      if (p?.etapa !== "em preparo" || i.etapa !== "em preparo") continue;
      const x = pedidos.get(p.chave_gestor) ?? { p, partes: new Map(), sem_praca: false };
      const parte = x.partes.get(g.praca) ?? { praca: g.praca, rotulo: g.rotulo, itens: [], confirmada: confirmadas.has(p.chave_gestor + "/" + g.praca) };
      parte.itens.push({ produto: i.produto, quantidade: i.quantidade });
      x.partes.set(g.praca, parte);
      pedidos.set(p.chave_gestor, x);
    }
  }
  for (const i of o.previa_por_praca.pendentes ?? []) { const x = pedidos.get(i.chave_gestor); if (x) x.sem_praca = true; }
  return pedidos;
}

const itensDaParte = parte => parte.itens.map(i => i.quantidade + " × " + i.produto).join(", ");

/**
 * Quem cobrar pelo pedido mais atrasado. Com confirmação: a(s) parte(s) que faltam, nomeadas. Sem nenhuma
 * confirmação: as praças envolvidas, sem apontar a que segura (não há evento que diga).
 */
export function cobrancaDoMaisAtrasado(o, pedidoAtual, confirmadas = new Set()) {
  const pedidos = partesDosPedidos(o, pedidoAtual, confirmadas);
  const atrasados = [...pedidos.values()].filter(x => x.p.preparo?.passou_min != null).sort((a, b) => b.p.preparo.passou_min - a.p.preparo.passou_min);
  if (!atrasados.length) return null;
  const x = atrasados[0];
  const partes = [...x.partes.values()];
  const faltam = partes.filter(parte => !parte.confirmada);
  const entregador = x.p.entregador?.situacao === "na loja" ? " · entregador na loja" + (x.p.entregador.ha_min != null ? " há " + x.p.entregador.ha_min + " min" : "") : "";
  const base = { chave: x.p.chave_gestor, identidade: identidade(x.p), minutos: x.p.preparo.passou_min };
  if (x.sem_praca) return { ...base, tipo: "conferir", texto: base.identidade + ": item sem praça certa na comanda — confira no caixa antes de cobrar." };
  if (!partes.some(parte => parte.confirmada)) return { ...base, tipo: "sem_confirmacao", pracas: partes.map(parte => parte.rotulo),
    texto: base.identidade + " (" + x.p.preparo.passou_min + " min de atraso" + entregador + "): " + partes.map(parte => parte.rotulo + " (" + itensDaParte(parte) + ")").join(" e ") +
      (partes.length > 1 ? ". Não dá para saber qual segura o pedido: confirme na boqueta o que já chegou." : ".") };
  if (!faltam.length) return { ...base, tipo: "tudo_confirmado", texto: base.identidade + ": todas as partes chegaram na boqueta — montar e marcar pronto." };
  return { ...base, tipo: "parte_que_falta", pracas: faltam.map(parte => parte.rotulo),
    texto: "Cobrar " + faltam.map(parte => parte.rotulo + ": " + itensDaParte(parte)).join(" e ") + " — libera " + base.identidade + entregador + " (" + x.p.preparo.passou_min + " min de atraso)." };
}

/**
 * "Qual item confirmado na bancada permitiria concluir mais pedidos que já têm entregador na loja?" Para cada parte
 * que é a ÚLTIMA que falta (todas as outras confirmadas) de um pedido com entregador na loja: quantos pedidos ela libera.
 * Empate: o entregador que espera há mais tempo; depois, o pedido mais atrasado.
 */
export function partesQueLiberamEntregador(o, pedidoAtual, confirmadas = new Set()) {
  const porParte = new Map();
  for (const x of partesDosPedidos(o, pedidoAtual, confirmadas).values()) {
    if (x.p.entregador?.situacao !== "na loja" || x.sem_praca) continue;
    const faltam = [...x.partes.values()].filter(parte => !parte.confirmada);
    if (faltam.length !== 1) continue;
    const parte = faltam[0];
    const r = porParte.get(parte.praca) ?? { praca: parte.praca, rotulo: parte.rotulo, pedidos: [], espera_max: -1 };
    r.pedidos.push({ chave: x.p.chave_gestor, identidade: identidade(x.p), itens: itensDaParte(parte), espera: x.p.entregador.ha_min ?? null, atraso: x.p.preparo?.passou_min ?? null });
    r.espera_max = Math.max(r.espera_max, x.p.entregador.ha_min ?? -1);
    porParte.set(parte.praca, r);
  }
  return [...porParte.values()].map(r => ({ ...r, texto: r.rotulo + ": " + r.pedidos.map(p => p.itens + " (" + p.identidade + ")").join("; ") + " — libera " +
    plural(r.pedidos.length, "pedido com entregador na loja", "pedidos com entregador na loja") }))
    .sort((a, b) => b.pedidos.length - a.pedidos.length || b.espera_max - a.espera_max);
}
