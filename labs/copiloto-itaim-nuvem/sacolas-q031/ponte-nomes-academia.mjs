// Q-031 (06/12): o que o DeliveryOS faz ANTES e DEPOIS do motor de sacolas da Academia, sem virar um segundo motor.
// O motor (fixado por SHA-256) continua o único que conta sacolas. Aqui há duas coisas, ambas conservadoras:
//
// 1. PONTE DE NOMES (antes): o nome do iFood escrito de outro jeito deixava o pedido inteiro "Fora do catálogo".
//    - comida/acompanhamento: tira o sufixo de unidade " - UN" se o resto casar exato com o catálogo;
//    - bebida: SÓ pela lista explícita, e só para um nome que o motor conta direito. Motivo (replay no caixa, 06/12):
//      "SPRITE 350ML - UN" → "Sprite 350ml" fazia "6 Sprite + Kids" sair de "a conferir" para "1 sacola, exata" — o
//      motor só vê lata quando o nome diz «lata». Ponte que piora a previsão não entra.
//    - "COCA COLA ZERO 350ML - UN" → "Coca Cola Zero Lata 350ml": mesma marca, produto e volume; a Academia registra lata.
// 2. GUARDA (depois): onde o motor é cego por construção, o pedido vai para "a conferir" em vez de mostrar um número
//    que contradiz a regra do César de 05/10/2026 (sacola a mais com 6 ou mais latas, ou vinho/saquê de 720 ml junto
//    de outros itens):
//    - garrafa: produto do catálogo com subfamília sake ou vinho, de 700 ml ou mais (ou vinho sem volume no nome),
//      junto de outro item, sem o motivo de garrafa no veredito. Replay: "Kizakura 720 + Kids" dava "1 sacola, exata".
//    - latas: 6 ou mais unidades de bebida da família refrigerante/água/cerveja/chá (ou com lata/can no nome), sem o
//      motivo de latas no veredito.
// A guarda não diz quantas sacolas são: só tira a certeza. A correção do motor é da Academia (Q-031, alternativas no
// relatório). Recibo: sacolas-q031/RECIBO_Q031.json.
export const SUFIXO_UNIDADE = /\s*-\s*UN\s*$/i;
export const PONTE_EVIDENCIADA = Object.freeze({ 'COCA COLA ZERO 350ML - UN': 'Coca Cola Zero Lata 350ml' });
export const MOTIVO_LATAS = '6 ou mais latas em sacola separada', MOTIVO_GARRAFA = 'vinho ou saquê de 720 ml em sacola separada';
const lataNoNome = n => /\blata\b|aluminum can/i.test(n);

/** Nome a entregar ao motor. `produto(nome)` = registro do catálogo da Academia ({nome, family, subfamily}) ou null. */
export function nomeParaAcademia(nome, produto, ponte = PONTE_EVIDENCIADA, { motorClassificaBebidas = false } = {}) {
  // Com o motor novo da Academia (Q-031, lata/garrafa pela classificação), a bebida pode atravessar: o motor a julga
  // pela subfamília e pelo volume, e o que ele não prova vira "a conferir". Com o motor antigo, a restrição fica.
  const bebidaOk = q => q.family !== 'bebida' || motorClassificaBebidas || lataNoNome(q.nome);
  if (typeof nome !== 'string' || !nome.trim() || typeof produto !== 'function') return nome;
  if (produto(nome)) return nome;
  const explicito = ponte[nome.trim().replace(/\s+/g, ' ').toUpperCase()];
  if (explicito) { const p = produto(explicito); return p && bebidaOk(p) ? explicito : nome; }
  const sem = nome.replace(SUFIXO_UNIDADE, '');
  if (sem !== nome && sem.trim()) { const p = produto(sem); if (p && bebidaOk(p)) return p.nome; }
  return nome;
}

const ml = n => { const m = String(n).match(/(\d{3,4})\s*ml\b/i); return m ? Number(m[1]) : null; };
/** Guarda pós-motor. `linhas` = [{produto:{nome,family,subfamily}, quantidade}] do pedido inteiro; `motivos` do veredito.
 *  Devolve null (o veredito vale) ou o motivo pelo qual o pedido fica a conferir. */
export function guardaQ031(linhas, motivos) {
  if (!Array.isArray(linhas) || !Array.isArray(motivos)) return 'q031_entrada_invalida';
  const beb = linhas.filter(l => l?.produto?.family === 'bebida');
  const garrafa = beb.some(l => ['sake', 'vinho'].includes(l.produto.subfamily) && (ml(l.produto.nome) === null ? l.produto.subfamily === 'vinho' : ml(l.produto.nome) >= 700));
  const total = linhas.reduce((s, l) => s + (Number.isSafeInteger(l?.quantidade) ? l.quantidade : 0), 0);
  const garrafas = beb.filter(l => ['sake', 'vinho'].includes(l.produto.subfamily)).reduce((s, l) => s + l.quantidade, 0);
  if (garrafa && total > garrafas && !motivos.includes(MOTIVO_GARRAFA)) return 'q031_garrafa_nao_vista_pelo_motor';
  const latas = beb.filter(l => ['refrigerante', 'agua', 'cerveja', 'cha'].includes(l.produto.subfamily) || lataNoNome(l.produto.nome)).reduce((s, l) => s + l.quantidade, 0);
  if (latas >= 6 && !motivos.includes(MOTIVO_LATAS)) return 'q031_latas_nao_vistas_pelo_motor';
  return null;
}
