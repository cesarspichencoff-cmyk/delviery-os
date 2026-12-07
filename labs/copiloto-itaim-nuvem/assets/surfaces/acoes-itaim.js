/**
 * Ações do Copiloto do Itaim que teriam efeito FORA da tela (missão de 21/11/2026): declarar o pedido pronto ao iFood
 * e avisar que o pedido vai em duas sacolas. Funções puras sobre a leitura + um adaptador. Neste laboratório só existe
 * o adaptador SIMULADO, sem credencial: nada aqui fala com o iFood, com cliente ou com entregador.
 *
 * Regras que valem para as duas:
 * - identidade estável: a chave do pedido + a ação + a REVISÃO do pedido (+ a contagem, nas sacolas). É a chave de
 *   idempotência: releitura, clique duplo, duas telas ou reconexão caem na mesma entrada e não repetem o envio;
 * - aceite HTTP não é confirmação: "Pronto no iFood" só depois que a leitura do pedido mostrar a mudança;
 * - resposta perdida (tempo esgotado, rede, 5xx) vira "incerto": consulta o estado ANTES de qualquer reenvio;
 * - leitura velha ou fora de ordem nunca faz o estado andar para trás;
 * - sem capacidade autorizada (integração oficial, permissão, loja, modalidade), o estado é "bloqueado" e a tela
 *   oferece a operação assistida (fazer no Gestor do iFood).
 * O livro é desta tela no laboratório. Em uso real ele tem de ser um só para a loja (a outbox da plataforma), senão
 * duas telas não enxergam o envio uma da outra.
 */

export const ACAO_PRONTO = "pronto_para_retirada";
const TERMINAIS = new Set(["confirmado", "recusado", "cancelado"]);
const horaLocal = ms => new Date(ms - 3 * 3600_000).toISOString().slice(11, 16);

export function novoLivro() { return { entradas: new Map() }; }
export const chaveDeIdempotencia = (...partes) => partes.map(x => String(x ?? "-")).join(":");

function mudar(entrada, estado, agora, detalhe = null) {
  entrada.historico.push({ de: entrada.estado, para: estado, em: agora, detalhe });
  entrada.estado = estado;
  entrada.desde = agora;
  if (detalhe) entrada.detalhe = detalhe;
}

/** O pedido na leitura, ativo ou não (cancelado e concluído contam para a ação, mesmo fora da produção). */
const pedidoDaLeitura = (o, chave) => {
  const xs = (o?.pedidos ?? []).filter(p => p.chave_gestor === chave);
  return xs.length === 1 ? xs[0] : null;
};

/* ------------------------------------------------------------------ *
 * Pronto no iFood
 * ------------------------------------------------------------------ */

/**
 * O que o visto faria agora, sem fazer: a ação exata, para qual pedido e revisão — ou por que não pode.
 * `capacidade` vem do adaptador: { autorizado, loja, acoes: { [modalidade]: acao }, motivo }.
 */
export function avaliarPronto(o, chave, { pedidoAtual, capacidade }) {
  const p = pedidoAtual(o, chave);
  if (!p) return { pode: false, motivo: "Este pedido não está na leitura atual." };
  const ident = { chave, codigo: p.codigo, sequencia: /^[0-9]{3}$/.test(p.teknisa?.sequencia ?? "") ? p.teknisa.sequencia : null };
  const assistido = "No Gestor do iFood, abra o pedido #" + p.codigo + " e marque Pronto.";
  if (!capacidade?.autorizado) return { pode: false, bloqueado: true, ...ident, assistido,
    motivo: capacidade?.motivo ?? "A integração de pronto não está autorizada nesta loja." };
  if (capacidade.loja !== "ITAIM") return { pode: false, bloqueado: true, ...ident, assistido, motivo: "A capacidade autorizada é de outra loja (" + capacidade.loja + ")." };
  const acao = capacidade.acoes?.[p.modalidade];
  if (!acao) return { pode: false, bloqueado: true, ...ident, assistido,
    motivo: capacidade.pronto_no_gestor ? "Nesta conta o canal envia só o aviso de sacolas: o Pronto é dado no Gestor."
      : "Modalidade “" + p.modalidade + "”: pronto não é a ação dela (a saída física é outro evento)." };
  if (p.etapa !== "em preparo") return { pode: false, ...ident, motivo: p.etapa.startsWith("pronto") ? "Já está pronto no iFood." : "Etapa “" + p.etapa + "”: pronto não se aplica." };
  if (!p.revisao_gestor) return { pode: false, ...ident, motivo: "Sem revisão do pedido nesta leitura: o visto não teria a que versão se prender." };
  const revisao = p.revisao_gestor;
  return { pode: true, ...ident, acao, revisao, modalidade: p.modalidade, chave_idem: chaveDeIdempotencia(acao, chave, revisao),
    frase: "Declarar ao iFood: pedido INTEIRO Teknisa " + (ident.sequencia ?? "a conferir") + " · iFood #" + p.codigo + " pronto para retirada (revisão " + revisao.slice(0, 8) + "). Não confirma item na boqueta." };
}

/**
 * O visto. Um só por chave de idempotência: o segundo clique, a outra tela ou a reconexão recebem a entrada que já
 * existe. O envio só sai de "preparado" ou de "nao_aplicado" (consulta provou que não pegou).
 */
export async function darVisto(livro, o, chave, { pedidoAtual, adaptador, agora = Date.now(), operador = null }) {
  const a = avaliarPronto(o, chave, { pedidoAtual, capacidade: adaptador?.capacidade?.() });
  if (!a.pode) return { estado: a.bloqueado ? "bloqueado" : "nao_aplicavel", motivo: a.motivo, assistido: a.assistido ?? null };
  let e = livro.entradas.get(a.chave_idem);
  if (e && e.estado !== "nao_aplicado") return { ...e, repetido: true };
  if (!e) {
    e = { chave_idem: a.chave_idem, chave, revisao: a.revisao, acao: a.acao, codigo: a.codigo, sequencia: a.sequencia, estado: "preparado",
      desde: agora, historico: [], tentativas: 0, operadores: [], leitura: null };
    livro.entradas.set(a.chave_idem, e);
  }
  e.tentativas++;
  if (operador && !e.operadores.includes(operador)) e.operadores.push(operador);
  mudar(e, "enviando", agora);
  let r;
  try { r = await adaptador.enviar({ acao: a.acao, chave, revisao: a.revisao, idempotencia: a.chave_idem, codigo: a.codigo }); }
  catch (err) {
    if (e.estado === "enviando") mudar(e, "incerto", agora, "Resposta perdida (" + (err?.message ?? "erro") + "): consulte antes de reenviar.");
    return e;
  }
  // A leitura já resolveu (ou o pedido mudou) antes de a resposta chegar: a resposta tardia não faz o estado voltar.
  if (TERMINAIS.has(e.estado) || e.estado === "revisao_mudou") { e.resposta_tardia = r.status; return e; }
  if (r.status >= 200 && r.status < 300) mudar(e, "aceito", agora, "O iFood aceitou o pedido de mudança (HTTP " + r.status + "); falta a leitura confirmar.");
  else if (r.status === 409) mudar(e, "incerto", agora, "O iFood respondeu conflito (409): consulte o estado.");
  else if (r.status >= 400 && r.status < 500) mudar(e, "recusado", agora, "O iFood recusou (HTTP " + r.status + (r.motivo ? ": " + r.motivo : "") + ").");
  else mudar(e, "incerto", agora, "Falha do lado do iFood (HTTP " + r.status + "): pode ter pegado. Consulte antes de reenviar.");
  return e;
}

/** Resposta incerta: pergunta o estado ao adaptador antes de qualquer reenvio. */
export async function consultarIncerto(livro, chaveIdem, { adaptador, agora = Date.now() }) {
  const e = livro.entradas.get(chaveIdem);
  if (!e || !["incerto", "aceito"].includes(e.estado)) return e ?? null;
  let s;
  try { s = await adaptador.consultar({ chave: e.chave }); }
  catch { mudar(e, e.estado, agora, "A consulta também falhou: não reenvie; confira no Gestor do iFood."); return e; }
  if (s.etapa === "cancelado") mudar(e, "cancelado", agora, "O pedido foi cancelado no iFood.");
  else if (s.etapa?.startsWith("pronto") || s.etapa === "em entrega" || s.etapa === "concluido") mudar(e, "confirmado", agora, "Consulta: o iFood mostra o pedido pronto.");
  else if (e.estado === "incerto") mudar(e, "nao_aplicado", agora, "Consulta: o iFood ainda mostra “" + s.etapa + "”. Pode dar o visto de novo (mesma chave, sem duplicar).");
  return e;
}

/**
 * Cada leitura nova do iFood: confirma, cancela ou invalida pela revisão. Leitura parada, indisponível ou MAIS ANTIGA
 * que a última usada não muda nada (nunca anda para trás).
 */
export function observarLeitura(livro, o, { agora = Date.now() } = {}) {
  if (!o?.disponivel || o.leitura_velha) return;
  const lida = Date.parse(o.gravado_em ?? "");
  for (const e of livro.entradas.values()) {
    if (TERMINAIS.has(e.estado) || !Number.isFinite(lida)) continue;
    if (e.leitura != null && lida <= e.leitura) continue;
    e.leitura = lida;
    const p = pedidoDaLeitura(o, e.chave);
    if (!p) continue;
    if (p.etapa === "cancelado") { mudar(e, "cancelado", agora, "Cancelado no iFood" + (e.estado === "aceito" ? " depois do aceite do pronto." : ".")); continue; }
    if (p.etapa.startsWith("pronto") || p.etapa === "em entrega" || p.etapa === "concluido") {
      if (e.estado !== "preparado") mudar(e, "confirmado", agora, "A leitura do Gestor das " + horaLocal(lida) + " mostra o pedido pronto.");
      continue;
    }
    if (p.revisao_gestor && p.revisao_gestor !== e.revisao && ["preparado", "enviando", "incerto", "nao_aplicado"].includes(e.estado))
      mudar(e, "revisao_mudou", agora, "O pedido mudou depois do visto (itens ou quantidades): confira e dê o visto na revisão nova.");
  }
}

/** Como a tela fala de cada estado. "Pronto no iFood" só em `confirmado`. */
export function rotuloDoPronto(e) {
  return {
    preparado: "Visto preparado, não enviado.",
    enviando: "Enviando ao iFood…",
    aceito: "O iFood aceitou o pedido de mudança. Ainda NÃO está confirmado: aguardando a leitura.",
    confirmado: "Pronto no iFood ✓ — confirmado pela leitura.",
    incerto: "Resposta perdida: NÃO reenvie. Consultando o estado do pedido.",
    nao_aplicado: "A consulta mostra que não pegou. Pode dar o visto de novo (sem duplicar).",
    recusado: "O iFood recusou.",
    cancelado: "Pedido cancelado no iFood.",
    revisao_mudou: "O pedido mudou depois do visto: confira de novo.",
    bloqueado: "Bloqueado nesta loja.",
    nao_aplicavel: "Pronto não se aplica a este pedido agora.",
  }[e?.estado] ?? "Sem visto.";
}

/* ------------------------------------------------------------------ *
 * Duas sacolas validadas pelo caixa
 * ------------------------------------------------------------------ */

/** O que o motor prevê para o pedido: 2 ou mais sacolas, a divisão e por quê. `null` quando o motor não prevê 2. */
export function previsaoDeVolumes(o, chave) {
  const s = (o?.medicao_itaim?.duas_sacolas ?? []).find(x => x.chave_gestor === chave);
  if (!s) return null;
  return { previstas: s.exatas ?? s.minimo, exatas: s.exatas != null, minimo: s.minimo, motivos: s.motivos ?? [], grupos: s.grupos ?? [] };
}

/**
 * O texto do aviso AO CLIENTE, como o César escreveu (21/11). Só a saudação acompanha a hora de São Paulo (o texto
 * dele é do jantar: "Boa noite!"). Canal e destinatário seguem com o César (Q-033): até lá, só prévia — nada é enviado.
 * A correção (2 → 1 depois de um envio) é proposta, sem texto aprovado.
 */
export const TELEFONE_DA_LOJA = "(11) 98835-2819";
const saudacao = agora => { const h = new Date(agora - 3 * 3600_000).getUTCHours(); return h >= 5 && h < 12 ? "Bom dia!" : h >= 12 && h < 18 ? "Boa tarde!" : "Boa noite!"; };
const quantas = n => n === 2 ? "as duas" : n === 3 ? "as três" : "todas as " + n;
export function textoDoAviso(p, n, { correcao = false, anterior = 2, agora = Date.now() } = {}) {
  if (correcao) return "Correção: seu pedido seguiu em " + n + " sacola" + (n === 1 ? "" : "s") + ", não em " + anterior + ". Desculpe o engano. Qualquer dúvida: 📞 " + TELEFONE_DA_LOJA + "💚";
  return saudacao(agora) + " Seu pedido foi separado em " + n + " sacolas para manter a qualidade. Na entrega, por favor, confira se recebeu " + quantas(n) +
    ". Obrigado pela preferência! Tenha uma ótima refeição.\nSe puder, deixe sua avaliação, ela é muito importante para nós!\nQualquer dúvida:\n📞 " + TELEFONE_DA_LOJA + "💚";
}

/**
 * O caixa conferiu fisicamente `n` sacolas. Previstas ≠ conferidas ≠ aviso pendente ≠ enviado ≠ falhou. Com 2 ou mais,
 * nasce o aviso (prévia sem configuração; envio com configuração). Voltar de 2 para 1 depois de um aviso enviado gera
 * CORREÇÃO explícita; antes do envio, só cancela o pendente. Mudança de revisão invalida a conferência.
 */
export function conferirVolumes(livro, o, chave, n, { pedidoAtual, agora = Date.now(), operador = null }) {
  const p = pedidoAtual(o, chave);
  if (!p) return { estado: "fora_da_leitura" };
  if (!Number.isSafeInteger(n) || n < 1 || n > 9) return { estado: "contagem_invalida" };
  const revisao = p.revisao_gestor ?? "sem-revisao";
  const id = chaveDeIdempotencia("volumes", chave);
  const e = livro.entradas.get(id) ?? { chave_idem: id, chave, codigo: p.codigo, sequencia: /^[0-9]{3}$/.test(p.teknisa?.sequencia ?? "") ? p.teknisa.sequencia : null,
    estado: "previstas", historico: [], avisos: [], conferidas: null, revisao: null, desde: agora, operadores: [] };
  livro.entradas.set(id, e);
  if (operador && !e.operadores.includes(operador)) e.operadores.push(operador);
  const mesmo = e.conferidas === n && e.revisao === revisao && e.estado !== "revisao_mudou";
  if (mesmo) return { ...e, repetido: true }; // clique duplo, releitura, outra tela: nada novo
  const enviado = [...e.avisos].reverse().find(a => a.estado === "enviado");
  e.conferidas = n; e.revisao = revisao; e.conferido_em = agora;
  // Pendentes antigos deixam de valer: a contagem nova manda.
  for (const a of e.avisos) if (a.estado === "pendente" || a.estado === "previa") a.estado = "substituido";
  // Depois de um aviso enviado, qualquer contagem diferente é CORREÇÃO explícita (2→1 e também 2→3).
  if (enviado ? enviado.n !== n : n >= 2) e.avisos.push({ id: chaveDeIdempotencia("volumes", chave, revisao, n, enviado ? "correcao" : "aviso"), n,
    correcao: Boolean(enviado), anterior: enviado?.n ?? null, estado: "pendente", criado_em: agora });
  const pendente = e.avisos.find(a => a.estado === "pendente");
  mudar(e, pendente ? (pendente.correcao ? "correcao_pendente" : "aviso_pendente") : n >= 2 ? "enviado" : "conferidas", agora,
    n + " sacola" + (n === 1 ? "" : "s") + " conferida" + (n === 1 ? "" : "s") + " às " + horaLocal(agora));
  return e;
}

/**
 * Envia (ou só mostra a prévia de) cada aviso pendente. Sem `config` aprovada, nada sai: o aviso fica em "previa".
 * A chave de idempotência vai junto ao adaptador; uma resposta perdida deixa o aviso "incerto" e a próxima chamada
 * consulta antes de reenviar.
 */
export async function enviarAvisos(livro, chave, { adaptador = null, config = null, agora = Date.now(), reenviarFalhos = false }) {
  const e = livro.entradas.get(chaveDeIdempotencia("volumes", chave));
  if (!e) return null;
  for (const a of e.avisos) {
    // "falhou" (recusa do canal) não é reenviado sozinho a cada leitura: só com pedido explícito.
    if (!["pendente", "previa", "incerto"].includes(a.estado) && !(a.estado === "falhou" && reenviarFalhos)) continue;
    a.texto = textoDoAviso(e, a.n, { correcao: a.correcao, anterior: a.anterior ?? 2, agora });
    if (!config?.aprovado_por || !adaptador) { a.estado = "previa"; a.destinatario = config?.destinatario ?? "destinatário a definir (Q-033)"; continue; }
    // "enviando" ANTES de esperar: outra rodada (clique duplo, outra leitura) que chegue no meio não chama o canal de novo.
    const era = a.estado;
    a.estado = "enviando";
    if (era === "incerto") {
      try {
        const s = await adaptador.consultarMensagem({ idempotencia: a.id });
        if (s?.entregue) { a.estado = "enviado"; a.enviado_em = s.em ?? agora; continue; }
      } catch { a.estado = "incerto"; continue; } // sem resposta da consulta: não reenvia
    }
    try {
      const r = await adaptador.enviarMensagem({ idempotencia: a.id, destinatario: config.destinatario, canal: config.canal, texto: a.texto, codigo: e.codigo, n: a.n, correcao: a.correcao });
      if (r.status >= 200 && r.status < 300) { a.estado = "enviado"; a.enviado_em = agora; }
      else if (r.status >= 500) a.estado = "incerto";
      else { a.estado = "falhou"; a.erro = "HTTP " + r.status + (r.motivo ? ": " + r.motivo : ""); }
    } catch { a.estado = "incerto"; }
  }
  const ultimo = e.avisos.at(-1);
  const estado = !ultimo ? e.estado : ultimo.estado === "enviado" ? (ultimo.correcao ? "correcao_enviada" : "enviado")
    : ultimo.estado === "previa" ? "previa" : ultimo.estado === "falhou" ? "falhou" : ultimo.estado === "incerto" ? "incerto" : e.estado;
  if (estado !== e.estado) mudar(e, estado, agora);
  return e;
}

/**
 * O canal da INSTALAÇÃO (fora do produto; no caixa do Itaim, o robô do Gestor, 22/11) informa que o aviso de `n`
 * sacolas deste pedido saiu e foi conferido no chat. Marca só o aviso em prévia/pendente de MESMA contagem — nunca a
 * correção, que não tem texto aprovado. Sem esse aviso no livro, nada muda (null): o canal não inventa conferência.
 */
export function avisoEnviadoPeloCanal(livro, chave, n, { agora = Date.now() } = {}) {
  const e = livro?.entradas.get(chaveDeIdempotencia("volumes", chave));
  const a = e?.avisos?.findLast(x => !x.correcao && x.n === n && ["previa", "pendente"].includes(x.estado));
  if (!a) return null;
  a.estado = "enviado"; a.enviado_em = agora; a.pelo_canal_da_instalacao = true;
  mudar(e, "enviado", agora, "Aviso de " + n + " sacolas enviado pelo canal da instalação às " + horaLocal(agora));
  return e;
}

/** Leitura nova: a revisão mudou depois da conferência → conferir de novo (o aviso pendente não sai). */
export function observarVolumes(livro, o, { pedidoAtual, agora = Date.now() }) {
  if (!o?.disponivel || o.leitura_velha) return;
  for (const e of livro.entradas.values()) {
    if (!e.chave_idem.startsWith("volumes:") || e.conferidas == null) continue;
    if (pedidoDaLeitura(o, e.chave)?.etapa === "cancelado" && e.estado !== "cancelado") {
      for (const a of e.avisos) if (a.estado === "pendente" || a.estado === "previa") a.estado = "suspenso";
      mudar(e, "cancelado", agora, "Pedido cancelado no iFood: o aviso pendente não sai.");
      continue;
    }
    const p = pedidoAtual(o, e.chave);
    if (!p?.revisao_gestor || p.revisao_gestor === e.revisao || e.estado === "revisao_mudou") continue;
    for (const a of e.avisos) if (a.estado === "pendente" || a.estado === "previa") a.estado = "suspenso";
    mudar(e, "revisao_mudou", agora, "O pedido mudou depois da conferência das " + horaLocal(e.conferido_em) + ": conte as sacolas de novo.");
  }
}

/* ------------------------------------------------------------------ *
 * Mensagens do cliente
 * ------------------------------------------------------------------ */

// Ordem importa: "veio sem molho" é falta de item, não pedido de alteração. Só sugere o assunto; quem lê é a equipe.
const ASSUNTOS = [
  ["restricao", "Restrição alimentar", /alerg|intoleran|celiac|gluten|lactose|vegan|vegetarian|nao pode comer|sem amendoim|camarao/],
  ["endereco", "Endereço", /endereco|numero da casa|apto|apartamento|bloco|portaria|interfone|nao (acho|encontr)|rua errada|\bcep\b|complemento/],
  ["falta", "Falta de item", /faltou|nao veio|veio sem|esquece|cade o\b|cade a\b/],
  ["alteracao", "Pedido de alteração", /\b(trocar|troca|tirar|tira|sem |mudar|muda|adicionar|acrescentar|colocar|nao quero|cancelar o|cancela o)/],
  ["tempo", "Pergunta sobre o tempo", /quanto tempo|demora|atrasad|ja saiu|vai chegar|previsao/],
];
const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Assunto curto de uma mensagem. Só classifica: quem responde é a equipe. */
export function assuntoDaMensagem(texto) {
  const t = norm(texto);
  for (const [id, rotulo, re] of ASSUNTOS) if (re.test(t)) return { id, rotulo };
  return { id: "outro", rotulo: "Mensagem do cliente" };
}

/**
 * Pendências de mensagens. `fonte.cobertura`: "leitura" (integração autorizada lê as conversas), "atalho" (só o chat
 * oficial, sem leitura) ou "sem_integracao". Sem leitura NUNCA vira "zero pendências". Pendente = a última mensagem do
 * cliente é posterior à última RESPOSTA da loja; abrir ou ler a conversa não conta como resposta.
 * A produção recebe só a instrução operacional (pedido + assunto), sem o texto do cliente.
 */
export function pendenciasDeMensagens(fonte, o, { agora = Date.now() } = {}) {
  // "previa" (22/11, canal da instalação): só a última linha de cada conversa, sem autor. Não há como saber o que está
  // sem resposta, então continua SEM pendências (nunca "zero"); a ficha mostra a linha do pedido e diz o limite.
  if (fonte?.cobertura === "previa") return { cobertura: "previa", pendencias: null, lido_em: fonte.lido_em ?? null,
    texto: "Prévia do chat do iFood: a última linha de cada conversa. Não diz se a loja já respondeu: responda pelo chat do Gestor." };
  if (fonte?.cobertura !== "leitura") return { cobertura: fonte?.cobertura ?? "sem_integracao", pendencias: null,
    texto: fonte?.cobertura === "atalho" ? "Mensagens: só pelo chat do Gestor do iFood (sem leitura aqui). Abra o chat para ver se há pergunta."
      : "Mensagens do cliente: sem leitura nesta loja. Isto não quer dizer que não há mensagem." };
  // Contract for a future authenticated collector; client metadata alone is not server authorization.
  const desconhecida = (texto) => ({ cobertura: "incompleta", pendencias: null, texto });
  const prov = fonte.proveniencia;
  if (!o?.disponivel || o.leitura_velha || prov?.unit_id !== "ITAIM" ||
      prov?.verificada_servidor !== true || prov?.vinculo !== "chave+revisao" ||
      fonte.integral !== true || !Number.isFinite(fonte.lido_em) ||
      fonte.lido_em > agora || agora-fonte.lido_em > 120000 ||
      !Array.isArray(fonte.conversas) || !Array.isArray(o.pedidos))
    return desconhecida("Chat sem cobertura, identidade ou leitura recente comprovada. Confira no Gestor.");
  const pendencias = [], vistas = new Set();
  const ordem = { restricao: 0, alteracao: 1, endereco: 2, falta: 3, tempo: 4, outro: 5 };
  for (const c of fonte.conversas) {
    const candidatos = o.pedidos.filter(p=>p.ativo && p.chave_gestor===c?.chave_gestor);
    const p = candidatos.length===1 ? candidatos[0] : null;
    if (!p || !/^[a-f0-9]{64}$/.test(c.chave_gestor) || !p.revisao_gestor ||
        c.revisao_gestor!==p.revisao_gestor || c.codigo!==p.codigo ||
        vistas.has(c.chave_gestor) || !Array.isArray(c.mensagens) || c.integral!==true)
      return desconhecida("Uma conversa não pôde ser vinculada com segurança. Confira no Gestor.");
    vistas.add(c.chave_gestor);
    const msgs = [...c.mensagens];
    if (msgs.some(m=>!["cliente","loja"].includes(m?.autor) || !Number.isFinite(m.em) ||
        m.em<=0 || m.em>fonte.lido_em || typeof m.texto!=="string") ||
        new Set(msgs.map(m=>m.em)).size!==msgs.length)
      return desconhecida("Autoria ou ordem das mensagens não comprovada. Confira no Gestor.");
    msgs.sort((a,b)=>a.em-b.em);
    const ultimaResposta = [...msgs].reverse().find(m=>m.autor==="loja");
    const abertas = msgs.filter(m=>m.autor==="cliente" && (!ultimaResposta || m.em>ultimaResposta.em));
    if (!abertas.length) continue;
    const assunto=abertas.map(m=>assuntoDaMensagem(m.texto)).sort((a,b)=>ordem[a.id]-ordem[b.id])[0];
    const antesDaSaida=p.etapa==="em preparo" || p.etapa.startsWith("pronto");
    const urgente=(assunto.id==="alteracao" && p.etapa==="em preparo") || assunto.id==="restricao" || assunto.id==="endereco" || (assunto.id==="falta" && antesDaSaida);
    const seq=/^[0-9]{3}$/.test(p.teknisa?.sequencia??"")?p.teknisa.sequencia:null;
    pendencias.push({chave:c.chave_gestor,codigo:p.codigo,sequencia:seq,etapa:p.etapa,assunto,urgente,reaberta:Boolean(ultimaResposta),
      desde_min:Math.floor((agora-abertas[0].em)/60000),
      instrucao_producao:urgente && p.etapa==="em preparo" ? "Teknisa "+(seq??"a conferir")+" · iFood #"+p.codigo+": "+assunto.rotulo.toLowerCase()+" — confira com o caixa antes de seguir" : null,
      trecho:""});
  }
  pendencias.sort((a,b)=>Number(b.urgente)-Number(a.urgente)||ordem[a.assunto.id]-ordem[b.assunto.id]||b.desde_min-a.desde_min);
  return {cobertura:"leitura",pendencias,texto:pendencias.length?pendencias.length+" sem resposta na leitura confirmada":"Nenhuma mensagem sem resposta na leitura das "+horaLocal(fonte.lido_em)};
}

/* ------------------------------------------------------------------ *
 * Adaptador SIMULADO (laboratório): um iFood de mentira, idempotente, com falhas que o teste injeta.
 * ------------------------------------------------------------------ */

export function adaptadorSimulado({ pedidos = [], capacidade = null, falhas = {} } = {}) {
  const estado = new Map(pedidos.map(p => [p.chave_gestor, { etapa: p.etapa, revisao: p.revisao_gestor, modalidade: p.modalidade }]));
  const aplicados = new Map(), mensagens = new Map();
  const envios = [];
  const cap = capacidade ?? { autorizado: true, loja: "ITAIM", acoes: { "entrega iFood": ACAO_PRONTO, retirada: ACAO_PRONTO }, motivo: null, simulado: true };
  const falha = nome => { const f = falhas[nome]; if (Array.isArray(f)) return f.shift(); return f; };
  return {
    simulado: true,
    envios, mensagens,
    capacidade: () => cap,
    estadoDe: chave => estado.get(chave),
    mudarPedido(chave, mudancas) { estado.set(chave, { ...estado.get(chave), ...mudancas }); },
    async enviar({ chave, revisao, idempotencia }) {
      envios.push({ tipo: "pronto", chave, idempotencia });
      const f = falha("enviar");
      const s = estado.get(chave);
      const aplicar = () => {
        if (aplicados.has(idempotencia)) return { status: 200, repetido: true };
        if (!s) return { status: 404, motivo: "pedido desconhecido" };
        if (s.etapa === "cancelado") return { status: 422, motivo: "pedido cancelado" };
        if (s.revisao !== revisao) return { status: 409, motivo: "revisão diferente" };
        if (s.etapa.startsWith("pronto")) return { status: 409, motivo: "já pronto" };
        s.etapa = "pronto"; aplicados.set(idempotencia, true);
        return { status: 202 };
      };
      if (f === "timeout_sem_aplicar") throw new Error("tempo esgotado");
      if (f === "timeout_depois_de_aplicar") { aplicar(); throw new Error("tempo esgotado"); }
      if (f === "500_depois_de_aplicar") { aplicar(); return { status: 500 }; }
      return aplicar();
    },
    async consultar({ chave }) {
      if (falha("consultar") === "erro") throw new Error("consulta indisponível");
      return { etapa: estado.get(chave)?.etapa ?? null };
    },
    async enviarMensagem({ idempotencia, destinatario, canal, texto }) {
      envios.push({ tipo: "mensagem", idempotencia });
      const f = falha("mensagem");
      if (mensagens.has(idempotencia)) return { status: 200, repetido: true };
      const gravar = () => mensagens.set(idempotencia, { destinatario, canal, texto, em: Date.now() });
      if (f === "timeout_depois_de_aplicar") { gravar(); throw new Error("tempo esgotado"); }
      if (f === "timeout_sem_aplicar") throw new Error("tempo esgotado");
      if (f === "400") return { status: 400 };
      gravar();
      return { status: 202 };
    },
    async consultarMensagem({ idempotencia }) { const m = mensagens.get(idempotencia); return { entregue: Boolean(m), em: m?.em ?? null }; },
  };
}
