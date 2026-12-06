/**
 * Voz do caixa do Itaim: o texto que o reconhecimento devolveu vira uma AÇÃO PREPARADA, nunca executada aqui.
 * Função pura, testável sem microfone. Quem confirma é a pessoa (um toque no pedido certo).
 *
 * Números falados: dígito a dígito ("zero zero sete" → 007, "três oito um dois" → 3812), por extenso
 * ("cinco mil e setecentos" → 5700, "cento e vinte e seis" → 126) e em pares ("trinta e oito doze" → 3812).
 * Zeros falados ficam ("zero cento e vinte e seis" → 0126, que a busca NÃO encurta para 126).
 * Baixa confiança, número ambíguo ou fala sem comando: a ação não é preparada e o teclado continua.
 */

export const CONFIANCA_MINIMA = 0.6;
const semAcento = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const UNIDADE = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, meia: 6, sete: 7, oito: 8, nove: 9 };
const DEZ = { dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const DEZENA = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, cincoenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const CENTENA = { cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900 };
/** O que o reconhecimento costuma escrever no lugar de Teknisa e iFood. */
const TEKNISA = new Set(["teknisa", "tecnisa", "tecnica", "teknica", "tekniza", "sequencia", "comanda"]);
const IFOOD = new Set(["ifood", "aifood", "ifud", "aifud"]);

const valorDe = w => UNIDADE[w] ?? DEZ[w] ?? DEZENA[w] ?? CENTENA[w] ?? null;
const ehNumero = w => valorDe(w) !== null || w === "mil" || /^\d+$/.test(w);

/**
 * Lê uma sequência de palavras de número. Devolve o texto em dígitos e se foi ditado dígito a dígito.
 * "e" junta dentro do mesmo número; sem "e", uma nova dezena ou unidade depois de um número completo começa outro.
 */
export function numeroFalado(palavras) {
  const grupos = [];
  let atual = null, ultimo = null, ligado = false;
  const fechar = () => { if (atual) grupos.push(atual); atual = null; ultimo = null; ligado = false; };
  for (const w of palavras) {
    if (w === "e") { if (atual) ligado = true; continue; }
    if (/^\d+$/.test(w)) { fechar(); grupos.push({ texto: w, digito: w.length === 1, valor: null }); continue; }
    if (w === "mil") {
      atual = atual ?? { valor: 1, digito: false };
      atual.valor = (atual.valor || 1) * 1000; atual.digito = false; ultimo = "mil"; ligado = false;
      continue;
    }
    const v = valorDe(w);
    if (v === null) continue;
    const tipo = CENTENA[w] != null ? "centena" : DEZENA[w] != null ? "dezena" : DEZ[w] != null ? "dez" : "unidade";
    // Continua o mesmo número: depois de "mil" ou "e"; ou unidade/dezena logo depois de centena ("cento vinte").
    const continua = atual && atual.valor !== null && (ligado || ultimo === "mil" ||
      (ultimo === "centena" && tipo !== "centena") || (ultimo === "dezena" && tipo === "unidade" && ligado));
    if (continua) { atual.valor += v; atual.digito = false; }
    else { fechar(); atual = { valor: v, digito: tipo === "unidade" }; }
    ultimo = tipo; ligado = false;
  }
  fechar();
  if (!grupos.length) return null;
  const texto = grupos.map(g => g.texto ?? String(g.valor)).join("");
  return { texto, digito_a_digito: grupos.length > 1 && grupos.every(g => g.digito), grupos: grupos.length };
}

/**
 * A fala inteira → { intencao, consulta, destino, entendido, confiavel, motivo }.
 * intencao: "abrir" (busca de um pedido), "vence" (o que vence em N min), "sacolas" (conferir duas sacolas),
 * "buscar" (texto livre: produto, praça, observação) ou "nao_entendi".
 */
export function lerFala(transcricao, confianca = null) {
  const bruto = String(transcricao ?? "").trim().slice(0, 200);
  const base = { transcricao: bruto, confianca, intencao: "nao_entendi", consulta: null, destino: null, entendido: null, confiavel: false, motivo: null };
  if (!bruto) return { ...base, motivo: "Não ouvi nada. Digite o número ou tente de novo." };
  const palavras = semAcento(bruto).replace(/\bi\s*-?\s*food\b/g, "ifood").replace(/\bai\s+food\b/g, "ifood").match(/[a-z]+|\d+/g) ?? [];
  const baixa = Number.isFinite(confianca) && confianca < CONFIANCA_MINIMA;
  const pronto = r => ({ ...base, ...r, confiavel: !baixa && r.intencao !== "nao_entendi",
    motivo: baixa ? "Não tenho certeza do que ouvi (confiança " + Math.round(confianca * 100) + "%). Confira e confirme no teclado." : r.motivo ?? null });

  const frase = palavras.join(" ");
  // "o que vence em cinco minutos?"
  if (/\bvence/.test(frase)) {
    const i = palavras.findIndex(w => w.startsWith("vence"));
    const depois = palavras.slice(i + 1).filter(w => ehNumero(w) || w === "e");
    const n = numeroFalado(depois);
    const minutos = n ? Number(n.texto) : 5;
    if (!Number.isSafeInteger(minutos) || minutos > 60) return pronto({ intencao: "nao_entendi", motivo: "Prazo fora do que a tela mostra (até 60 min)." });
    return pronto({ intencao: "vence", destino: { menu: "busca", vence: String(minutos) }, entendido: "O que vence em " + minutos + " min" });
  }
  // "conferir duas sacolas"
  if (/\bsacolas?\b/.test(frase) && /\b(duas|dois|2)\b/.test(frase))
    return pronto({ intencao: "sacolas", destino: { menu: "volumes" }, entendido: "Conferir duas sacolas" });

  // "abrir Teknisa zero zero sete", "abrir iFood 5700", "abre o 4170"
  const partes = [];
  let prefixo = null, numero = [];
  const fecharNumero = () => {
    if (!numero.length) return;
    const n = numeroFalado(numero);
    if (n) partes.push({ prefixo, texto: n.texto, digito_a_digito: n.digito_a_digito });
    numero = []; prefixo = null;
  };
  const texto = [];
  for (const w of palavras) {
    if (TEKNISA.has(w)) { fecharNumero(); prefixo = "teknisa"; continue; }
    if (IFOOD.has(w)) { fecharNumero(); prefixo = "ifood"; continue; }
    if (ehNumero(w) || (w === "e" && numero.length)) { numero.push(w); continue; }
    fecharNumero();
    if (!["abrir", "abre", "abra", "mostrar", "mostra", "buscar", "busca", "procurar", "procura", "pedido", "o", "a", "do", "da", "de", "numero", "ver"].includes(w)) texto.push(w);
  }
  fecharNumero();
  if (partes.length) {
    const consulta = partes.map(p => (p.prefixo ? p.prefixo + " " : "") + p.texto).join(" ") + (texto.length ? " " + texto.join(" ") : "");
    // "o que falta no zero zero sete": a Boqueta filtrada no pedido mostra o que já chegou e o que falta.
    if (/\bfalta/.test(frase)) {
      const numero = partes.map(p => (p.prefixo ? p.prefixo + " " : "") + p.texto).join(" ");
      return pronto({ intencao: "falta", consulta: numero, destino: { tela: "boqueta", q: numero }, entendido: "O que falta no " + partes.map(p => (p.prefixo === "teknisa" ? "Teknisa " : p.prefixo === "ifood" ? "iFood " : "") + p.texto).join(" + ") });
    }
    const entendido = "Abrir " + partes.map(p => (p.prefixo === "teknisa" ? "Teknisa " : p.prefixo === "ifood" ? "iFood " : "") + p.texto).join(" + ");
    // Sem prefixo e com quatro dígitos ou mais, o número pode ser de qualquer fonte: a busca mostra as duas leituras.
    return pronto({ intencao: "abrir", consulta, destino: { menu: "busca", q: consulta }, entendido });
  }
  if (texto.length) return pronto({ intencao: "buscar", consulta: texto.join(" "), destino: { menu: "busca", q: texto.join(" ") }, entendido: "Buscar “" + texto.join(" ") + "”" });
  return pronto({ intencao: "nao_entendi", motivo: "Não entendi um comando. Diga “abrir Teknisa zero zero sete” ou digite o número." });
}
