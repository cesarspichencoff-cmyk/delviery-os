/**
 * Busca de pedidos e observações do Copiloto do Itaim (missão de 21/11/2026). Funções PURAS sobre a mesma leitura
 * que a tela já recebe (`operacao_ifood`): nada é buscado fora dela, nada é escrito.
 *
 * Regras de identidade, todas de igualdade exata:
 * - a sequência da Teknisa tem 3 dígitos com zeros (`007`). Um ou dois dígitos (`7`, `07`) são completados com zeros
 *   e a tela diz isso; quatro ou mais dígitos NUNCA são encurtados (`0126` não vira `126`);
 * - o código do iFood é comparado como foi digitado, sem completar nem cortar;
 * - dois identificadores na mesma consulta (`007 3812`, `T007 I3812`) têm de bater no MESMO pedido;
 * - a chave estável do pedido (64 hex) abre só ele.
 * Enter só abre direto quando exatamente um pedido bate por identificador e ele está na leitura atual. Coincidência
 * entre fontes ou turnos aparece com contexto (turno, hora, etapa) para a pessoa escolher.
 *
 * Observações: o texto original, a fonte (escrita no iFood ou lida na Teknisa) e o alcance (pedido inteiro ou um
 * produto). "Sem observação" é diferente de "a fonte não leu". A marca de conferida é DESTA TELA, presa à versão do
 * texto; se o texto muda ou some, a observação volta a ser sinalizada.
 */
import { esc } from "../components/ui.js";
import { rotaItaim, sequenciaTeknisa } from "./turno-itaim.js";
import { ordemDePreparo, prazoDoPedido } from "./fila-producao-itaim.js";

export const LIMITE_DA_BUSCA = 20;
const plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);

/* ------------------------------------------------------------------ *
 * Texto: normalização, versão e realce
 * ------------------------------------------------------------------ */

const semAcento = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Minúsculas, sem acento, pontuação vira espaço. Só para comparar; a tela mostra sempre o texto original. */
export function normalizar(s) {
  return semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Versão de um texto de observação (cyrb53, 53 bits). Qualquer mudança visível — letra, acento, número — muda a
 * versão; só espaços repetidos nas pontas e no meio são ignorados. Serve para prender a marca de "conferida".
 */
export function versaoDoTexto(texto) {
  const s = String(texto ?? "").replace(/\s+/g, " ").trim();
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return "v" + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Texto original escapado, com <mark> nos trechos que casaram (sem acento e sem caixa). */
export function realcar(texto, palavras) {
  const original = String(texto ?? "");
  if (!palavras?.length) return esc(original);
  let norm = "";
  const mapa = [];
  for (let i = 0; i < original.length; i++) {
    for (const c of semAcento(original[i]).toLowerCase()) { norm += c; mapa.push(i); }
  }
  const marcado = new Array(original.length).fill(false);
  for (const p of palavras) {
    if (!p) continue;
    for (let k = norm.indexOf(p); k >= 0; k = norm.indexOf(p, k + 1)) for (let j = k; j < k + p.length; j++) marcado[mapa[j]] = true;
  }
  let html = "", dentro = false;
  for (let i = 0; i < original.length; i++) {
    if (marcado[i] !== dentro) { html += dentro ? "</mark>" : "<mark>"; dentro = marcado[i]; }
    html += esc(original[i]);
  }
  return html + (dentro ? "</mark>" : "");
}

/* ------------------------------------------------------------------ *
 * Consulta: o que a pessoa digitou, leu no código ou falou
 * ------------------------------------------------------------------ */

const PREFIXO_TEKNISA = new Set(["teknisa", "tecnisa", "tek", "seq", "sequencia", "comanda", "t"]);
const PREFIXO_IFOOD = new Set(["ifood", "if", "i"]);
const VAZIAS = new Set(["abrir", "abre", "abra", "buscar", "busca", "busque", "procurar", "procura", "mostrar", "mostra", "ver", "veja",
  "pedido", "pedidos", "numero", "n", "nr", "no", "na", "o", "a", "os", "as", "do", "da", "de", "dos", "das", "e", "com", "codigo", "cod", "por", "favor"]);

/**
 * Lê a consulta. Devolve os identificadores (cada um com o jeito de casar) e as palavras de texto.
 * `notas` explica à pessoa como o número foi lido (completado com zeros, não encurtado...).
 */
export function lerConsulta(bruto) {
  const texto = String(bruto ?? "").slice(0, 160).trim();
  const consulta = { bruto: texto, chave: null, ids: [], alfa: [], palavras: [], notas: [] };
  if (/^[a-f0-9]{64}$/i.test(texto)) { consulta.chave = texto.toLowerCase(); return consulta; }
  let prefixo = null;
  for (const pedaco of texto.split(/\s+/).filter(Boolean)) {
    const tokens = semAcento(pedaco).toLowerCase().match(/#|[a-z]+|\d+/g) ?? [];
    const letras = tokens.filter(t => /^[a-z]+$/.test(t));
    const estruturado = letras.every(t => PREFIXO_TEKNISA.has(t) || PREFIXO_IFOOD.has(t) || t === "food");
    // "A1B2" ou "350ml": pode ser código alfanumérico do iFood (só por igualdade, pedaço inteiro) e também texto.
    if (!estruturado && tokens.some(t => /^\d+$/.test(t)) && /^#?[0-9a-z]{2,12}$/i.test(semAcento(pedaco))) {
      consulta.alfa.push(pedaco.replace(/^#/, ""));
      consulta.palavras.push(normalizar(pedaco));
      prefixo = null;
      continue;
    }
    for (let k = 0; k < tokens.length; k++) {
      let w = tokens[k];
      if (w === "i" && tokens[k + 1] === "food") { w = "ifood"; k++; }
      if (w === "#") { prefixo = "ifood"; continue; }
      if (PREFIXO_TEKNISA.has(w)) { prefixo = "teknisa"; continue; }
      if (PREFIXO_IFOOD.has(w)) { prefixo = "ifood"; continue; }
      if (/^\d+$/.test(w)) { consulta.ids.push(...lerNumero(w, prefixo, consulta.notas)); prefixo = null; continue; }
      prefixo = null;
      if (!VAZIAS.has(w) && w.length >= 2) consulta.palavras.push(w);
    }
  }
  return consulta;
}

/** Um número solto ou com prefixo. Cada leitura possível vira uma alternativa; nenhuma encurta o que foi digitado. */
function lerNumero(n, prefixo, notas) {
  const alternativas = [];
  if (prefixo !== "ifood") {
    if (n.length === 3) alternativas.push({ tipo: "teknisa", valor: n, explicito: prefixo === "teknisa" });
    else if (n.length < 3) {
      const completo = n.padStart(3, "0");
      alternativas.push({ tipo: "teknisa", valor: completo, completado_de: n, explicito: prefixo === "teknisa" });
      notas.push(n + " foi lido como Teknisa " + completo + " (completado com zeros).");
    } else {
      alternativas.push({ tipo: "teknisa_fora_do_formato", valor: n, explicito: prefixo === "teknisa" });
      notas.push("A sequência da Teknisa tem 3 dígitos nesta leitura: " + n + " não é encurtado para " + n.slice(-3) + ".");
    }
  }
  if (prefixo !== "teknisa") alternativas.push({ tipo: "ifood", valor: n, explicito: prefixo === "ifood" });
  return [{ tipo: "numero", valor: n, alternativas }];
}

/** Como a consulta foi entendida, em palavra de balcão. */
export function interpretacao(c) {
  if (c.chave) return "o pedido desta chave";
  const partes = c.ids.map(id => {
    const lidas = id.alternativas.map(a => a.tipo === "ifood" ? "iFood " + a.valor : a.tipo === "teknisa" ? "Teknisa " + a.valor : "Teknisa " + a.valor + " (fora dos 3 dígitos)");
    return lidas.length > 1 ? lidas.join(" ou ") : lidas[0];
  });
  for (const a of c.alfa) partes.push("iFood " + a);
  if (c.palavras.length) partes.push("“" + c.palavras.join(" ") + "” em produto, praça ou observação");
  return partes.join(" + ");
}

/* ------------------------------------------------------------------ *
 * Fichas: o pedido como a busca e a observação precisam dele
 * ------------------------------------------------------------------ */

/** Almoço ou jantar pela hora do pedido (o corte da loja fica entre 15h e 18h30). Só contexto para escolher. */
export function turnoDaHora(hora) {
  const m = /^(\d{2}):(\d{2})$/.exec(hora ?? "");
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]) < 17 * 60 ? "almoço" : "jantar";
}

const etiquetaDaPraca = g => g ? g.rotulo : "Praça a conferir no caixa";
const QUANTIDADE_DA_DESCRICAO = /^(\d+)\s*×\s*(.+)$/u;

/**
 * Todas as fichas da leitura, por chave. Linhas da prévia por praça quando existem (produto, quantidade, praça,
 * opções, observações das duas fontes); senão os itens do iFood, sem praça. Uma chave repetida na leitura não abre.
 */
/**
 * Observação do PEDIDO INTEIRO, numa regra só para a tela de Preparo e para o papel (21/11): texto lido na Teknisa vem
 * inteiro; observação que existe mas não veio, ou revisão retida, vira "ler na comanda". Nunca some.
 */
export function notasDoPedidoInteiro(fichas, chave) {
  const n = fichas.get(chave)?.notas_do_pedido;
  if (!n) return [];
  if (n.estado === "lidas") return n.textos.map(t => "Pedido inteiro: " + t);
  if (n.estado === "existe_sem_texto" || n.estado === "retida") return ["Pedido inteiro: observação geral sem texto nesta leitura — conferir na comanda antes de produzir."];
  return [];
}

export function fichasDaLeitura(o, pedidoAtual) {
  const fichas = new Map();
  if (!o?.disponivel || o.leitura_velha || !Array.isArray(o.pedidos)) return fichas;
  const linhas = new Map();
  const juntar = (i, g) => { if (!i?.chave_gestor) return; const xs = linhas.get(i.chave_gestor) ?? []; xs.push({ i, g }); linhas.set(i.chave_gestor, xs); };
  for (const g of o.previa_por_praca?.grupos ?? []) for (const i of g.itens ?? []) juntar(i, g);
  for (const i of o.previa_por_praca?.pendentes ?? []) juntar(i, null);
  // A prévia marca o pedido com observação geral na Teknisa; pela chave quando vem, senão por código e hora únicos.
  const notasGerais = o.previa_por_praca?.notas_gerais ?? [];
  const mesmoCodigoEHora = p => o.pedidos.filter(x => x.codigo === p.codigo && x.hora === p.hora).length === 1;
  const temNotaGeral = p => notasGerais.some(n => n.chave_gestor ? n.chave_gestor === p.chave_gestor : n.codigo === p.codigo && n.hora === p.hora && mesmoCodigoEHora(p));
  const vezes = new Map();
  for (const p of o.pedidos) if (p.chave_gestor) vezes.set(p.chave_gestor, (vezes.get(p.chave_gestor) ?? 0) + 1);
  for (const p of o.pedidos) {
    if (!p.chave_gestor || fichas.has(p.chave_gestor)) continue;
    const daPrevia = linhas.get(p.chave_gestor) ?? [];
    const itens = daPrevia.length ? daPrevia.map(({ i, g }) => ({
      produto: i.produto ?? null, quantidade: Number.isSafeInteger(i.quantidade) && i.quantidade > 0 ? i.quantidade : null,
      descricao: i.descricao ?? null, codigo_produto: i.codigo_produto ?? null, praca: g?.praca ?? null, rotulo_praca: etiquetaDaPraca(g), ambiente: g?.ambiente ?? null,
      opcoes: i.opcoes ?? [], observacoes: i.observacoes ?? [], conferir_observacao: i.conferir_observacao === true, praca_lida: true,
    })) : (p.itens ?? []).map(i => {
      const m = QUANTIDADE_DA_DESCRICAO.exec(i.descricao ?? "");
      return { produto: m ? m[2].trim() : i.descricao ?? null, quantidade: m ? Number(m[1]) : null, descricao: i.descricao ?? null, codigo_produto: null,
        praca: null, rotulo_praca: null, ambiente: null, opcoes: i.opcoes ?? [], observacoes: i.observacao ? [{ fonte: "iFood", texto: i.observacao }] : [],
        conferir_observacao: false, praca_lida: false };
    });
    // Revisão retida da Teknisa não confirma nada: o texto dela não vale como observação lida.
    const leitor = p.leitor?.pedido;
    const doPedido = leitor && leitor.retido === false ? leitor.observacoes_do_pedido : undefined;
    const notas_do_pedido = Array.isArray(doPedido) ? { estado: doPedido.length ? "lidas" : "nenhuma", textos: doPedido }
      : temNotaGeral(p) ? { estado: "existe_sem_texto", textos: [] }
      : leitor?.retido ? { estado: "retida", textos: [] }
      : { estado: "nao_lida", textos: [] };
    // Sem conferência com a Teknisa, a sequência não é mostrada nem buscada (a mesma regra da Boqueta e do Agora).
    const conferida = o.conferencia_ativa !== false;
    const bruta = conferida ? p.teknisa?.sequencia ?? null : null;
    const seq = conferida ? sequenciaTeknisa(p) : null;
    fichas.set(p.chave_gestor, {
      chave: p.chave_gestor, codigo: p.codigo ?? null, sequencia: seq, sequencia_bruta: bruta && !seq ? String(bruta) : null,
      etapa: p.etapa ?? "", ativo: p.ativo === true, hora: p.hora ?? null, turno: turnoDaHora(p.hora), classe: p.teknisa?.classe ?? null,
      abrivel: vezes.get(p.chave_gestor) === 1 && Boolean(pedidoAtual(o, p.chave_gestor)), duplicada: vezes.get(p.chave_gestor) > 1,
      pedido: p, itens, praca_lida: daPrevia.length > 0, notas_do_pedido,
      revisao: typeof p.revisao_gestor === "string" ? p.revisao_gestor.slice(0, 8) : null,
    });
  }
  return fichas;
}

/* ------------------------------------------------------------------ *
 * Busca
 * ------------------------------------------------------------------ */

const textoDaLinha = l => normalizar([l.produto, l.descricao, l.rotulo_praca, l.praca?.replace(/_/g, " "), l.ambiente, ...l.opcoes,
  ...l.observacoes.map(n => n.texto)].filter(Boolean).join(" "));
/** A palavra casa no texto inteira ou sem o plural ("guiozas" acha "Guioza"). */
const casa = (alvo, p) => alvo.includes(p) || (p.length > 3 && p.endsWith("s") && alvo.includes(p.slice(0, -1)))
  || (p.length > 4 && p.endsWith("es") && alvo.includes(p.slice(0, -2)));

/** Pedidos de cada leitura de um número; `forma` diz se foi exato, completado ou formato não confirmado. */
function candidatosDoNumero(id, fichas) {
  const achados = new Map();
  const juntar = (f, forma, como) => { if (!achados.has(f.chave)) achados.set(f.chave, { forma, como }); };
  for (const f of fichas.values()) {
    for (const a of id.alternativas) {
      if (a.tipo === "ifood" && f.codigo != null && String(f.codigo).toLowerCase() === a.valor.toLowerCase()) juntar(f, "exato", "iFood " + f.codigo);
      if (a.tipo === "teknisa" && f.sequencia === a.valor) juntar(f, a.completado_de ? "completado" : "exato", "Teknisa " + f.sequencia + (a.completado_de ? " (digitado " + a.completado_de + ")" : ""));
      if ((a.tipo === "teknisa_fora_do_formato" || a.tipo === "teknisa") && f.sequencia_bruta === a.valor) juntar(f, "formato", "sequência " + a.valor + " em formato não confirmado pela fonte");
    }
  }
  return achados;
}

const NIVEL = { chave: 0, exato: 1, completado: 2, formato: 3, parcial: 3, texto: 4 };

/**
 * Formato do que foi digitado, sem o conteúdo: é o que a tela guarda das buscas que falharam (aprender quais formatos
 * o balcão usa, sem registrar número de pedido nem texto de cliente).
 */
export function formatoDaConsulta(bruto) {
  const s = String(bruto ?? "").trim();
  if (/^[a-f0-9]{64}$/i.test(s)) return "chave";
  const numeros = s.match(/\d+/g) ?? [];
  const letras = s.replace(/\d+/g, " ").replace(/[^A-Za-zÀ-ÿ]+/g, " ").trim();
  if (numeros.length > 1) return "dois números";
  if (numeros.length === 1 && /^[ti#]?$|^(teknisa|ifood|tek|seq)$/i.test(letras.replace(/\s+/g, ""))) {
    const n = numeros[0];
    return n.length <= 2 ? "1 ou 2 dígitos" : n.length === 3 ? "3 dígitos" : n.length === 4 ? (n.startsWith("0") ? "4 dígitos começando em 0" : "4 dígitos") : "5 dígitos ou mais";
  }
  return numeros.length ? "número com texto" : "só texto";
}

/** Um dígito de diferença (troca de um, ou dois vizinhos invertidos), mesmo tamanho. Tirar ou pôr dígito não conta. */
function umDigitoDeDiferenca(a, b) {
  if (a.length !== b.length || a === b) return false;
  const dif = [...a].map((c, i) => c !== b[i] ? i : -1).filter(i => i >= 0);
  if (dif.length === 1) return true;
  return dif.length === 2 && dif[1] === dif[0] + 1 && a[dif[0]] === b[dif[1]] && a[dif[1]] === b[dif[0]];
}

/**
 * "Parecidos": quando nenhum identificador bate, pedidos cujo número difere do digitado em UM dígito (troca ou inversão),
 * do mesmo tamanho. Nunca encurta (0126 não sugere 126) e nunca abre sozinho: é sugestão rotulada, um toque para abrir.
 */
function sugestoesParecidas(consulta, fichas) {
  const numeros = consulta.ids.map(id => id.valor);
  if (!numeros.length) return [];
  const achados = [];
  for (const f of fichas.values()) {
    for (const n of numeros) {
      if (n.length < 3) continue; // 1 ou 2 dígitos já são completados com zeros; sugerir em cima disso vira ruído
      if (f.sequencia && umDigitoDeDiferenca(n.padStart(n.length < 3 ? 3 : n.length, "0"), f.sequencia)) achados.push({ ficha: f, como: "Teknisa " + f.sequencia, digitado: n });
      else if (f.codigo && umDigitoDeDiferenca(n, String(f.codigo))) achados.push({ ficha: f, como: "iFood " + f.codigo, digitado: n });
    }
  }
  return achados.sort((a, b) => Number(b.ficha.abrivel) - Number(a.ficha.abrivel) || ordemDePreparo(a.ficha.pedido, b.ficha.pedido)).slice(0, 3);
}

/**
 * A busca inteira sobre uma leitura. Cada pedido aparece UMA vez, com todos os motivos. `unico` é a chave que o
 * Enter pode abrir direto: exatamente um pedido por identificador, na leitura atual, sem outro candidato parecido.
 */
export function buscarPedidos(o, bruto, { pedidoAtual, teknisa = null } = {}) {
  const consulta = lerConsulta(bruto);
  const vazio = { consulta, resultados: [], unico: null, avisos: [], da_teknisa: [], total: 0, sugestoes: [] };
  if (!consulta.bruto) return vazio;
  const fichas = fichasDaLeitura(o, pedidoAtual ?? (() => null));
  const porChave = new Map();
  const juntar = (f, nivel, motivo) => {
    const r = porChave.get(f.chave) ?? { ficha: f, nivel, motivos: [], linhas: null };
    r.nivel = Math.min(r.nivel, nivel);
    if (motivo && !r.motivos.includes(motivo)) r.motivos.push(motivo);
    porChave.set(f.chave, r);
    return r;
  };
  if (consulta.chave) {
    const f = fichas.get(consulta.chave);
    if (f) juntar(f, NIVEL.chave, "chave do pedido");
  }
  // Identificadores: cada um é um conjunto; dois identificadores têm de cair no MESMO pedido.
  const conjuntos = consulta.ids.map(id => ({ id, achados: candidatosDoNumero(id, fichas) }));
  if (conjuntos.length) {
    const comuns = [...fichas.keys()].filter(k => conjuntos.every(c => c.achados.has(k)));
    for (const k of comuns) {
      const formas = conjuntos.map(c => c.achados.get(k).forma);
      const nivel = Math.max(...formas.map(x => NIVEL[x]));
      juntar(fichas.get(k), nivel, conjuntos.map(c => c.achados.get(k).como).join(" e "));
    }
    if (conjuntos.length > 1 && !comuns.length) {
      const algum = conjuntos.filter(c => c.achados.size);
      if (algum.length) consulta.notas.push("Os números digitados não são do mesmo pedido: confira qual comanda está na mão.");
      for (const c of algum) for (const [k, a] of c.achados) juntar(fichas.get(k), NIVEL.parcial, "só " + a.como + " bate");
    }
  }
  // Código alfanumérico: só igualdade com o código do iFood; não restringe o texto, que segue procurando.
  for (const a of consulta.alfa) for (const f of fichas.values())
    if (f.codigo != null && String(f.codigo).toLowerCase() === a.toLowerCase()) juntar(f, NIVEL.exato, "iFood " + f.codigo);
  // Texto: todas as palavras numa mesma linha (produto, praça, opção, observação) ou nas observações do pedido inteiro.
  if (consulta.palavras.length) {
    const universo = conjuntos.length || consulta.chave ? [...porChave.values()].map(r => r.ficha) : [...fichas.values()];
    const filtrados = new Set();
    for (const f of universo) {
      const geral = normalizar(f.notas_do_pedido.textos.join(" "));
      const linhas = f.itens.filter(l => consulta.palavras.every(p => casa(textoDaLinha(l) + " " + geral, p)));
      const soNoPedido = !linhas.length && geral && consulta.palavras.every(p => casa(geral, p));
      if (!linhas.length && !soNoPedido) continue;
      filtrados.add(f.chave);
      const r = juntar(f, NIVEL.texto, null);
      r.linhas = linhas;
      r.no_pedido = soNoPedido || consulta.palavras.some(p => casa(geral, p));
    }
    // Com identificador e texto, o texto restringe: "007 guioza" só mostra o 007 se ele tiver Guioza.
    if (conjuntos.length || consulta.chave) for (const k of [...porChave.keys()]) if (!filtrados.has(k)) porChave.delete(k);
  }
  const resultados = [...porChave.values()].sort((a, b) => a.nivel - b.nivel || Number(b.ficha.abrivel) - Number(a.ficha.abrivel)
    || ordemDePreparo(a.ficha.pedido, b.ficha.pedido) || (b.ficha.hora ?? "").localeCompare(a.ficha.hora ?? ""));
  const porIdentificador = resultados.filter(r => r.nivel <= NIVEL.completado);
  const parecidos = resultados.filter(r => r.nivel === NIVEL.formato);
  const unico = porIdentificador.length === 1 && !parecidos.length && porIdentificador[0].ficha.abrivel ? porIdentificador[0].ficha.chave : null;
  const avisos = [...consulta.notas];
  const mesmos = resultados.filter(r => r.nivel <= NIVEL.completado);
  if (mesmos.length > 1) avisos.unshift(plural(mesmos.length, "pedido bate", "pedidos batem") + " com o número: escolha pelo outro identificador, pela hora ou pelos itens.");
  for (const r of resultados) if (r.ficha.duplicada) avisos.push("A chave do iFood #" + r.ficha.codigo + " aparece repetida na leitura: conferir no caixa antes de abrir.");
  const semIdentificador = consulta.ids.length > 0 && !resultados.some(r => r.nivel <= NIVEL.formato);
  return { consulta, resultados: resultados.slice(0, LIMITE_DA_BUSCA), total: resultados.length, unico, avisos,
    da_teknisa: soNaTeknisa(consulta, teknisa, fichas), sugestoes: semIdentificador ? sugestoesParecidas(consulta, fichas) : [] };
}

/**
 * Comandas da lista da Teknisa com o mesmo código do iFood que NÃO são o pedido já mostrado (mesmo código e hora a até
 * 10 min, a regra de identidade da conciliação). Só informação: não abre ficha, porque a Teknisa não dá a chave do iFood.
 */
function soNaTeknisa(consulta, teknisa, fichas) {
  if (!teknisa?.disponivel || !Array.isArray(teknisa.pedidos)) return [];
  const numeros = [...consulta.ids.flatMap(id => id.alternativas.filter(a => a.tipo === "ifood").map(a => a.valor)), ...consulta.alfa];
  if (!numeros.length) return [];
  const minutos = h => { const m = /^(\d{2}):(\d{2})/.exec(h ?? ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  return teknisa.pedidos.filter(t => t.codigo && numeros.includes(String(t.codigo)) && ![...fichas.values()].some(f =>
    String(f.codigo) === String(t.codigo) && f.sequencia && minutos(f.hora) != null && minutos(t.hora) != null && Math.abs(minutos(f.hora) - minutos(t.hora)) <= 10))
    .map(t => ({ codigo: t.codigo, hora: t.hora, turno: t.turno, estado: t.estado_teknisa, retido: t.retido === true, dia: teknisa.dia, dia_e_hoje: teknisa.dia_e_hoje === true }));
}

/* ------------------------------------------------------------------ *
 * Telas
 * ------------------------------------------------------------------ */

/** O campo de busca. `data-manter` faz a atualização de 15 s preservar o que está sendo digitado. */
export function formularioDaBusca(valor = "") {
  return '<form class="busca" data-busca role="search" autocomplete="off"><label class="busca__rotulo" for="busca-q">Buscar pedido</label>' +
    '<div class="busca__linha"><input id="busca-q" name="q" type="search" enterkeyhint="search" maxlength="120" spellcheck="false" autocomplete="off" data-manter="busca-q"' +
    ' placeholder="Teknisa 007, iFood 3812, produto ou observação" value="' + esc(valor) + '">' +
    '<button type="submit" class="busca__botao">Buscar</button>' +
    '<button type="button" class="busca__voz" data-voz data-manter="busca-voz" hidden aria-describedby="busca-voz-estado">Segure para falar</button></div>' +
    '<p class="busca__ajuda">Sequência da Teknisa com os zeros, código do iFood, produto, praça ou trecho da observação. Enter abre direto quando só um pedido bate.</p>' +
    '<p class="busca__voz-estado" id="busca-voz-estado" data-voz-estado role="status" hidden></p></form>';
}

const horaSP = iso => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? new Date(t - 3 * 3600_000).toISOString().slice(11, 16) : null; };

function etapaCurta(f) {
  const p = f.pedido;
  if (p.etapa === "em preparo") return "em preparo · " + prazoDoPedido(p);
  if (p.etapa === "pronto · entregador na loja") return "pronto · entregador na loja" + (p.pronto_ha_min != null ? " · pronto há " + p.pronto_ha_min + " min" : "");
  return p.etapa || "etapa a conferir";
}

function linhaDoItem(l, palavras, { semPraca = false } = {}) {
  const q = l.quantidade != null ? l.quantidade + " × " : "Qtd. a conferir · ";
  const nome = l.produto ?? l.descricao ?? "Item a conferir";
  const praca = l.praca_lida && !semPraca ? " · " + esc(l.rotulo_praca) : "";
  const opcoes = l.opcoes.length ? '<span class="turno-nota">' + realcar(l.opcoes.join(" · "), palavras) + "</span>" : "";
  const obs = l.observacoes.map(n => '<span class="turno-obs">“' + realcar(n.texto, palavras) + "” <small>(" + esc(n.fonte) + ")</small></span>").join("");
  const ler = l.conferir_observacao ? '<span class="turno-nota">Ler a observação na comanda antes de produzir. Texto não disponibilizado nesta leitura.</span>' : "";
  return "<li>" + esc(q) + realcar(nome, palavras) + praca + opcoes + obs + ler + "</li>";
}

function resultado(r, rota, q, palavras) {
  const f = r.ficha;
  const ident = '<b>Teknisa ' + esc(f.sequencia ?? "a conferir") + "</b><span>iFood #" + esc(f.codigo ?? "?") +
    (f.turno ? " · " + esc(f.turno) : "") + (f.hora ? " · " + esc(f.hora) : "") + "</span><small>" + esc(etapaCurta(f)) + "</small>";
  const cabeca = f.abrivel
    ? '<a class="turno-pedido" href="' + esc(rotaItaim(rota, { menu: "busca", q, ficha: f.chave })) + '">' + ident + "</a>"
    : '<div class="turno-pedido busca__fechado">' + ident + "</div>";
  // O motivo só aparece quando diz algo que o cabeçalho não diz: número completado, um identificador só, formato novo.
  const porque = r.nivel >= NIVEL.completado && r.nivel < NIVEL.texto && r.motivos.length ? '<p class="busca__porque">' + esc(r.motivos.join(" · ")) + "</p>" : "";
  const fora = !f.abrivel ? '<p class="busca__porque">' + esc(f.duplicada ? "Chave repetida na leitura: conferir no caixa." : f.ativo ? "Fora da leitura atual." : "Fora da produção: " + (f.etapa || "encerrado") + ".") + "</p>" : "";
  const mostrar = r.linhas && r.nivel === NIVEL.texto ? r.linhas : f.itens;
  const resto = f.itens.length - mostrar.length;
  const itens = mostrar.length ? '<ul class="busca__itens">' + mostrar.map(l => linhaDoItem(l, palavras)).join("") +
    (resto > 0 ? '<li class="turno-nota">e mais ' + esc(plural(resto, "item", "itens")) + " no pedido</li>" : "") + "</ul>" : "";
  const geral = r.no_pedido && f.notas_do_pedido.textos.length ? '<p class="turno-obs">Pedido inteiro: “' + realcar(f.notas_do_pedido.textos.join(" · "), palavras) + "”</p>" : "";
  const parcial = !f.praca_lida && f.itens.length ? '<p class="turno-nota">Itens do iFood, sem praça nesta leitura.</p>' : "";
  return '<li class="busca__resultado" data-nivel="' + r.nivel + '" data-chave="' + esc(f.chave) + '">' + cabeca + porque + fora + itens + geral + parcial + "</li>";
}

/** De onde vem o que a tela mostra e o que ela não cobre. */
function cobertura(o) {
  const lida = horaSP(o.gravado_em);
  const partes = ["Leitura do Gestor" + (lida ? " das " + lida : "") + " · " + plural(o.pedidos.length, "pedido", "pedidos") + " recentes, não o dia todo"];
  if (o.conferencia_ativa === false) partes.push("conferência com a Teknisa indisponível: sem sequência da Teknisa agora");
  if (!o.previa_por_praca) partes.push("sem praças nesta leitura: itens do iFood sem praça");
  const soTeknisa = o.conciliacao?.somente_na_teknisa_na_janela;
  if (soTeknisa > 0) partes.push(plural(soTeknisa, "comanda está", "comandas estão") + " só na Teknisa nesta janela e não entram na busca");
  return '<p class="turno-legenda busca__cobertura">' + esc(partes.join(" · ")) + ".</p>";
}

/** A página Buscar pedido. Sem leitura atual, não mostra pedido nenhum: dado parado não vira ficha. */
export function telaBusca(o, parametros, rota, { pedidoAtual, teknisa = null } = {}) {
  const q = (parametros.get("q") ?? "").slice(0, 120);
  const vence = parametros.get("vence");
  const form = formularioDaBusca(q);
  if (!o?.disponivel || o.leitura_velha) {
    const desde = horaSP(o?.gravado_em);
    return form + '<p role="status">Sem leitura atual dos pedidos' + (o?.leitura_velha && desde ? " (a última foi às " + esc(desde) + ")" : "") +
      ". A busca volta quando o Gestor voltar a gravar; até lá, confira na comanda.</p>";
  }
  if (vence != null) return form + venceEm(o, Number(vence), rota, pedidoAtual);
  if (!q) return form + cobertura(o) + aprendizado();
  const b = buscarPedidos(o, q, { pedidoAtual, teknisa });
  const palavras = b.consulta.palavras;
  const entendido = '<p class="busca__entendido" role="status">Procurando ' + esc(interpretacao(b.consulta) || "“" + q + "”") + ".</p>";
  const avisos = b.avisos.length ? '<ul class="busca__avisos">' + b.avisos.map(a => "<li>" + esc(a) + "</li>").join("") + "</ul>" : "";
  const lista = b.resultados.length ? '<ol class="busca__resultados"' + (b.unico ? ' data-busca-unico="' + esc(b.unico) + '"' : "") + ">" +
    b.resultados.map(r => resultado(r, rota, q, palavras)).join("") + "</ol>" +
    (b.total > b.resultados.length ? '<p class="turno-nota">E mais ' + esc(b.total - b.resultados.length) + ": refine a busca.</p>" : "")
    : '<p role="status" data-busca-sem-resultado data-formato="' + esc(formatoDaConsulta(q)) + '">Nenhum pedido bate com ' + esc("“" + q + "”") + " nesta leitura.</p>";
  // Parecidos: um dígito trocado ou dois invertidos. Rotulados, um toque para abrir, nunca abertos sozinhos.
  const parecidos = b.sugestoes.length ? '<section class="busca__parecidos" data-busca-parecidos data-formato="' + esc(formatoDaConsulta(q)) + '"><h3>Parecidos — não é o número digitado</h3><ul class="turno-lista">' +
    b.sugestoes.map(s => "<li>" + (s.ficha.abrivel ? '<a class="turno-link" data-sugestao href="' + esc(rotaItaim(rota, { menu: "busca", q, ficha: s.ficha.chave })) + '">' : "<span>") +
      esc(s.como + " · Teknisa " + (s.ficha.sequencia ?? "a conferir") + " · iFood #" + s.ficha.codigo + " · " + (s.ficha.turno ?? "") + " " + (s.ficha.hora ?? "")) +
      (s.ficha.abrivel ? "</a>" : "</span>") + '<span class="turno-nota">' + esc("Você digitou " + s.digitado + ". Confira na comanda antes de usar.") + "</span></li>").join("") + "</ul></section>" : "";
  const tek = b.da_teknisa.length ? '<section class="busca__teknisa"><h3>Na lista da Teknisa, sem pedido do iFood igual nesta leitura</h3><ul class="turno-lista">' +
    b.da_teknisa.map(t => "<li>Comanda iFood " + esc(t.codigo) + " · " + esc(t.turno) + " · " + esc(t.hora) + (t.dia_e_hoje ? "" : " · dia " + esc(t.dia)) +
      " · estado " + esc(t.estado) + (t.retido ? " · revisão retida" : "") + '<span class="turno-nota">Abra na Teknisa: o Copiloto não tem a chave do iFood desta comanda.</span></li>').join("") +
    "</ul></section>" : "";
  return form + entendido + avisos + lista + parecidos + tek + cobertura(o);
}

/** O que esta tela aprendeu das buscas que falharam (quem grava é o navegador; só o formato, nunca o texto). */
export function resumoDasBuscas() {
  try { return globalThis.__copilotoBuscas?.resumo?.() ?? null; } catch { return null; }
}
function aprendizado() {
  const r = resumoDasBuscas();
  if (!r?.falhas) return "";
  return '<p class="turno-legenda busca__aprendizado" data-busca-aprendizado>' + esc("Nesta tela, hoje: " + plural(r.falhas, "busca sem resultado", "buscas sem resultado") +
    " (" + r.porFormato.map(([f, n]) => n + " · " + f).join("; ") + ")" + (r.parecidosAceitos ? " · " + plural(r.parecidosAceitos, "parecido aberto", "parecidos abertos") : "") +
    ". Só o formato fica guardado, nunca o número.") + "</p>";
}

/** Chave para abrir direto: `abrir=1` com um único pedido por identificador. A atualização reabre a mesma ficha. */
export function fichaDaBusca(o, parametros, { pedidoAtual, teknisa = null } = {}) {
  if (parametros.get("menu") !== "busca" || parametros.get("abrir") !== "1" || !parametros.get("q")) return null;
  return buscarPedidos(o, parametros.get("q"), { pedidoAtual, teknisa }).unico;
}

/**
 * "O que vence em N minutos?": cada pedido em preparo atrasado ou com prazo até N min, o mais urgente primeiro, com
 * o que cada praça tem de fazer — qual item, quantos, para qual sequência, com qual exceção e até quando.
 */
export function venceEm(o, minutos, rota, pedidoAtual) {
  const n = Number.isSafeInteger(minutos) && minutos >= 0 && minutos <= 60 ? minutos : 5;
  const fichas = [...fichasDaLeitura(o, pedidoAtual).values()].filter(f => f.abrivel && f.pedido.etapa === "em preparo" &&
    (f.pedido.preparo?.passou_min != null || (f.pedido.preparo?.faltam_min != null && f.pedido.preparo.faltam_min <= n)))
    .sort((a, b) => ordemDePreparo(a.pedido, b.pedido));
  const semPrazo = [...fichasDaLeitura(o, pedidoAtual).values()].filter(f => f.abrivel && f.pedido.etapa === "em preparo" && !f.pedido.preparo).length;
  const cabeca = "<h3>Vence em até " + esc(plural(n, "minuto", "minutos")) + " · " + esc(plural(fichas.length, "pedido", "pedidos")) + "</h3>" +
    '<p class="turno-legenda">Atrasados primeiro, depois o prazo mais perto. O prazo é o do pedido inteiro, informado ao iFood.</p>';
  if (!fichas.length) return cabeca + "<p>Nada atrasado e nada vencendo nos próximos " + esc(n) + " min.</p>" +
    (semPrazo ? '<p class="turno-nota">' + esc(plural(semPrazo, "pedido em preparo está", "pedidos em preparo estão")) + " sem prazo no iFood.</p>" : "");
  return cabeca + '<ol class="busca__resultados">' + fichas.map(f => {
    const porPraca = new Map();
    for (const l of f.itens) { const xs = porPraca.get(l.rotulo_praca ?? "Sem praça nesta leitura") ?? []; xs.push(l); porPraca.set(l.rotulo_praca ?? "Sem praça nesta leitura", xs); }
    return '<li class="busca__resultado"><a class="turno-pedido" href="' + esc(rotaItaim(rota, { menu: "busca", vence: String(n), ficha: f.chave })) + '"><b>Teknisa ' +
      esc(f.sequencia ?? "a conferir") + "</b><span>iFood #" + esc(f.codigo) + "</span><small>" + esc(prazoDoPedido(f.pedido)) + "</small></a>" +
      [...porPraca].map(([praca, xs]) => '<p class="busca__praca"><strong>' + esc(praca) + "</strong></p><ul class=\"busca__itens\">" + xs.map(l => linhaDoItem(l, [], { semPraca: true })).join("") + "</ul>").join("") +
      "</li>";
  }).join("") + "</ol>" + (semPrazo ? '<p class="turno-nota">' + esc(plural(semPrazo, "pedido em preparo está", "pedidos em preparo estão")) + " sem prazo no iFood: não entram aqui.</p>" : "");
}

/* ------------------------------------------------------------------ *
 * Observações na ficha
 * ------------------------------------------------------------------ */

/** As marcas desta tela (quem grava é o lado do navegador). Fora do navegador, nenhuma. */
export function marcasDaTela() {
  try { return globalThis.__copilotoMarcas?.ler?.() ?? []; } catch { return []; }
}

/**
 * Cada observação do pedido com o seu lugar estável: fonte, alcance, produto e a ordem entre iguais. O lugar não
 * depende do texto; a versão sim. É assim que a marca sabe que o texto mudou.
 */
export function observacoesDaFicha(f) {
  const lista = [];
  const vistos = new Map();
  const lugar = base => { const n = (vistos.get(base) ?? 0) + 1; vistos.set(base, n); return base + "#" + n; };
  for (const texto of f.notas_do_pedido.textos) lista.push({ lugar: lugar("pedido|Teknisa"), alcance: "pedido", fonte: "Teknisa", texto, versao: versaoDoTexto(texto) });
  const mesmoProduto = new Map();
  for (const l of f.itens) mesmoProduto.set(l.codigo_produto ?? l.produto, (mesmoProduto.get(l.codigo_produto ?? l.produto) ?? 0) + (l.quantidade ?? 0));
  for (const l of f.itens) for (const n of l.observacoes) {
    lista.push({ lugar: lugar("item|" + n.fonte + "|" + (l.codigo_produto ?? l.produto ?? "?")), alcance: "item", fonte: n.fonte, texto: n.texto, versao: versaoDoTexto(n.texto),
      linha: l, total_do_produto: mesmoProduto.get(l.codigo_produto ?? l.produto) });
  }
  return lista;
}

const horaLocal = ms => new Date(ms - 3 * 3600_000).toISOString().slice(11, 16);

/**
 * O bloco de observações da ficha, logo abaixo da sequência e do iFood. `marcas` são as desta tela:
 * [{ chave, lugar, versao, em }]. Uma marca com outra versão vira "mudou depois da conferência"; uma marca cujo lugar
 * sumiu da leitura vira "sumiu". Nada disso aparece em outra tela sem sincronização comprovada.
 */
export function observacoesDoPedido(o, chave, { pedidoAtual, marcas = [] } = {}) {
  const f = fichasDaLeitura(o, pedidoAtual ?? (() => null)).get(chave);
  if (!f) return "";
  const minhas = marcas.filter(m => m?.chave === chave);
  const obs = observacoesDaFicha(f);
  const linhas = obs.map(n => {
    const marca = minhas.find(m => m.lugar === n.lugar);
    const estado = !marca ? "nova" : marca.versao === n.versao ? "conferida" : "mudou";
    const alcance = n.alcance === "pedido" ? "Pedido inteiro"
      : "Só no produto: " + (n.linha.quantidade != null ? (n.total_do_produto > n.linha.quantidade ? n.linha.quantidade + " de " + n.total_do_produto + " × " : n.linha.quantidade + " × ") : "") +
        (n.linha.produto ?? n.linha.descricao ?? "item") + (n.linha.praca_lida ? " · " + n.linha.rotulo_praca : "");
    const fonte = n.fonte === "iFood" ? "escrita pelo cliente no iFood" : "lida na comanda da Teknisa";
    const situacao = estado === "conferida" ? '<span class="ficha-obs__situacao">Conferida nesta tela às ' + esc(horaLocal(marca.em)) + "</span>"
      : estado === "mudou" ? '<span class="ficha-obs__situacao">MUDOU depois da conferência das ' + esc(horaLocal(marca.em)) + ": leia de novo</span>" : "";
    const botao = '<button type="button" class="ficha-obs__botao" data-conferir-obs data-chave="' + esc(chave) + '" data-lugar="' + esc(n.lugar) + '" data-versao="' + esc(n.versao) +
      '" data-acao="' + (estado === "conferida" ? "desfazer" : "conferir") + '" data-manter="obs-' + esc(n.lugar) + '">' + (estado === "conferida" ? "Desfazer conferência" : estado === "mudou" ? "Conferi o texto novo" : "Conferi esta observação") + "</button>";
    return '<li class="ficha-obs__item" data-obs-estado="' + estado + '" data-alcance="' + n.alcance + '"><strong class="ficha-obs__texto">“' + esc(n.texto) + "”</strong>" +
      '<span class="turno-nota">' + esc(alcance + " · " + fonte) + "</span>" + situacao + botao + "</li>";
  });
  const sumidas = minhas.filter(m => !obs.some(n => n.lugar === m.lugar)).map(m => '<li class="ficha-obs__item" data-obs-estado="sumiu"><strong>Uma observação conferida às ' +
    esc(horaLocal(m.em)) + " não aparece mais nesta leitura.</strong><span class=\"turno-nota\">Confira no iFood se o cliente mudou o pedido.</span>" +
    '<button type="button" class="ficha-obs__botao" data-conferir-obs data-chave="' + esc(chave) + '" data-lugar="' + esc(m.lugar) + '" data-acao="esquecer" data-manter="obs-' + esc(m.lugar) + '">Ciente</button></li>');
  // O que não tem observação, e o que a fonte não leu: as duas coisas ditas, nunca confundidas.
  const semNota = f.itens.filter(l => !l.observacoes.length && !l.conferir_observacao);
  const lerNaComanda = f.itens.filter(l => l.conferir_observacao);
  const extras = [];
  if (lerNaComanda.length) extras.push("Ler na comanda: observação identificada, texto não disponibilizado. Itens sinalizados: " + lerNaComanda.map(l => (l.quantidade ?? "?") + " × " + (l.produto ?? "item")).join(", ") +
    ". A ligação da observação com cada item não foi provada: conferir a comanda antes de produzir.");
  const pedidoInteiro = { lidas: "", nenhuma: "Pedido inteiro: nenhuma observação na Teknisa.", existe_sem_texto: "Pedido inteiro: a Teknisa tem observação geral; o texto não veio nesta leitura.",
    nao_lida: "Pedido inteiro: a fonte não leu observações gerais deste pedido (não quer dizer que não há).",
    retida: "Pedido inteiro: revisão da Teknisa retida; texto das observações gerais não confirmado nesta leitura." }[f.notas_do_pedido.estado];
  if (pedidoInteiro) extras.push(pedidoInteiro);
  const classe = f.classe;
  if (classe === "observacao_nao_lida_pela_teknisa") extras.push("A Teknisa não leu as observações deste pedido: vale o que está no iFood.");
  if (classe === "observacao_divergente") extras.push("Observação do iFood divergente da Teknisa. O texto do iFood permanece visível; conferir a comanda antes de produzir. Não assumir que foi aplicado.");
  if (semNota.length) extras.push("Sem observação: " + semNota.map(l => (l.quantidade ?? "?") + " × " + (l.produto ?? l.descricao ?? "item")).join(", ") + ".");
  if (!f.praca_lida && f.itens.length) extras.push("Itens lidos do iFood, sem praça nesta leitura.");
  const titulo = "Observações · Teknisa " + (f.sequencia ?? "a conferir") + " · iFood #" + (f.codigo ?? "?") + (f.revisao ? " · revisão " + f.revisao : "");
  const vazio = !linhas.length && !sumidas.length && !lerNaComanda.length && f.notas_do_pedido.estado === "nenhuma" ? '<p class="ficha-obs__nenhuma">Nenhuma observação escrita neste pedido.</p>' : "";
  return '<section class="ficha-obs" data-ficha-obs data-chave="' + esc(chave) + '" aria-label="Observações do pedido"><h4>' + esc(titulo) + "</h4>" + vazio +
    (linhas.length || sumidas.length ? '<ul class="ficha-obs__lista">' + sumidas.join("") + linhas.join("") + "</ul>" : "") +
    (extras.length ? '<ul class="turno-lista ficha-obs__extras">' + extras.map(e => "<li>" + esc(e) + "</li>").join("") + "</ul>" : "") +
    '<p class="turno-legenda">A marca de conferida fica só nesta tela e vale para este texto: se ele mudar, a observação volta a pedir leitura.</p></section>';
}

/** Divergência iFood × Teknisa, item a item, quando a leitura pôde comparar os códigos. */
export function divergenciaDoPedido(o, chave, pedidoAtual) {
  const f = fichasDaLeitura(o, pedidoAtual ?? (() => null)).get(chave);
  if (!f || f.classe !== "item_ou_quantidade_divergente") return "";
  const d = f.pedido.teknisa?.divergencias;
  if (!Array.isArray(d)) return '<section class="ficha-obs" data-divergencia><h4>iFood × Teknisa</h4><p>Itens ou quantidades diferentes, mas um item não tem código comparável: confira linha a linha na comanda.</p></section>';
  return '<section class="ficha-obs" data-divergencia><h4>iFood × Teknisa · ' + esc(plural(d.length, "item diferente", "itens diferentes")) + '</h4><ul class="turno-lista">' +
    d.map(x => "<li><strong>" + esc(x.produto) + "</strong><span class=\"turno-nota\">iFood: " + esc(x.ifood) + " · Teknisa: " + esc(x.teknisa) + "</span></li>").join("") +
    '</ul><p class="turno-legenda">Comparação pelo código do produto nas duas fontes. Conte este pedido uma vez, mesmo com mais de um item diferente.</p></section>';
}
