// O que pede um olhar em descontos, cortesias e contas. Nunca diz que alguém errou: diz o que falta para fechar.
// Limites calibrados com dias reais da casa e com os critérios da conferência da gerência.
const MESA_SEM_LUGAR = 100;
const LIMITE = {cortesiaAlta: 150, servicoFalta: 5, canceladoMin: 10, canceladoPertoMin: 10};
const CATEGORIAS = {cortesia: 'Cortesia ao cliente', aniversario: 'Aniversariante', equipe: 'Equipe', casa: 'Consumo da casa', permuta: 'Permuta', parceria: 'Cartão e parceria', marketing: 'Marketing', delivery: 'Acerto de delivery', teste: 'Teste e degustação', outros: 'Outro motivo da lista', fora: 'Motivo fora da lista', sem: 'Sem motivo escrito'};
const COD_CAT = {'90': 'cortesia', '91': 'aniversario', '98': 'equipe', '60': 'equipe', '40': 'parceria', '50': 'parceria', '89': 'parceria', '78': 'permuta', '82': 'permuta', '83': 'permuta', '84': 'permuta', '85': 'permuta', '79': 'casa', '80': 'casa', '81': 'casa', '94': 'casa', '95': 'casa', '96': 'casa', '97': 'casa', '92': 'marketing', '93': 'marketing', '86': 'delivery', '87': 'delivery', '99': 'teste', '?': 'fora', '': 'sem'};
function categoriaDe(cod, rotulo) {
  if (Object.hasOwn(COD_CAT, cod ?? '')) return COD_CAT[cod ?? ''];
  const r = String(rotulo ?? '').toUpperCase();
  return /PERMUTA/.test(r) ? 'permuta' : /DELIVERY/.test(r) ? 'delivery' : /CORTESIA/.test(r) ? 'cortesia' : /ANIVERS/.test(r) ? 'aniversario' : /FUNCION/.test(r) ? 'equipe' : /CONSUMO/.test(r) ? 'casa' : 'outros';
}
const reais = x => Math.round(x * 100) / 100;
/** Junta as linhas de desconto por conta: uma mesa com cinco itens de cortesia é um assunto só, não cinco. */
function contasComDesconto(ge) {
  const m = new Map();
  for (const [ref, mesa, min, , nome, qtd, preco, desc, cod] of ge.descontos) {
    const k = ref + '|' + cod; if (!m.has(k)) m.set(k, {ref, mesa, min, cod, cat: categoriaDe(cod, ge.motivos['03' + cod]), rotulo: ge.motivos['03' + cod] ?? null, valor: 0, itens: []});
    const c = m.get(k); c.valor = reais(c.valor + desc); c.itens.push({nome, qtd, preco, desc});
  }
  return [...m.values()].sort((a, b) => (a.min ?? 0) - (b.min ?? 0));
}
/** Serviço que ficou abaixo do normal da casa em mesa de cliente. O cliente pode recusar: é acompanhamento, não pendência.
 *  A taxa normal sai do próprio dia (a mediana das mesas), então muda sozinha se a casa mudar. Conta da equipe fica fora. */
function servicoAbaixo(op, ge) {
  const conta = new Map(op.contas.map(c => [c[0], c])), xs = ge.valores.filter(v => conta.has(v[0]) && conta.get(v[0])[1] < MESA_SEM_LUGAR && v[2] !== null && v[1] - v[2] > 0);
  const taxas = xs.filter(v => v[2] > 0).map(v => v[2] / (v[1] - v[2])).sort((a, b) => a - b); if (taxas.length < 5) return [];
  const taxa = taxas[taxas.length >> 1], equipe = new Set(ge.descontos.filter(d => categoriaDe(d[8], ge.motivos['03' + d[8]]) === 'equipe').map(d => d[0]));
  return xs.filter(v => !equipe.has(v[0])).map(([ref, total, servico, , mexido]) => {const c = conta.get(ref); return {ref, mesa: c[1], min: c[5], total, servico, falta: reais((total - servico) * taxa - servico), registro: mexido === 1};})
    .filter(x => x.falta >= LIMITE.servicoFalta).sort((a, b) => a.min - b.min);
}
function casosDoDia(d) {
  const ge = d.gestao, op = d.operacao, out = []; if (!ge || !op) return out;
  const fechou = new Map(op.contas.map(c => [c[0], c[9] ?? ''])), poe = (chave, tipo, x) => out.push({dia: d.dia, chave, tipo, fechou: fechou.get(x.ref) ?? '', ...x});
  for (const c of contasComDesconto(ge)) {
    const base = {ref: c.ref, mesa: c.mesa, min: c.min, valor: c.valor, itens: c.itens, cat: c.cat, rotulo: c.rotulo}, k = 'd|' + c.ref + '|' + c.cod;
    if (c.cat === 'sem') poe(k, 'sem', base);
    else if (c.cat === 'fora') poe(k, 'fora', base);
    else if (c.cat === 'equipe' && c.mesa < MESA_SEM_LUGAR) poe(k, 'equipe', base);
    else if (c.valor >= LIMITE.cortesiaAlta && c.cat !== 'parceria') poe(k, 'alta', base);
  }
  for (const [ref, mesa, min, sku, nome, qtd, preco, , sup, antes] of ge.cancelados) {
    const v = reais(qtd * preco), perto = antes !== null && antes >= 0 && antes <= LIMITE.canceladoPertoMin;
    if (v >= LIMITE.canceladoMin && !sup) poe('c|' + ref + '|' + sku + '|' + min, 'cancelado', {ref, mesa, min, valor: v, antes: perto ? antes : null, itens: [{nome, qtd, preco, desc: v}]});
  }
  for (const [ref, mesa, min, nomes, valor, porque] of ge.retirados.olhar) poe('t|' + ref, 'retirado', {ref, mesa, min, valor, porque, itens: [{nome: nomes, qtd: null, preco: null, desc: valor}]});
  for (const [ref, mesa, pessoas, desde, itens, valor] of ge.semCobrar) poe('a|' + ref, 'aberta', {ref, mesa, min: null, desde, pessoas, n: itens, valor, itens: []});
  return out;
}
