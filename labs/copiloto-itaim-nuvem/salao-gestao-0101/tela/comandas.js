// ── o pedido que não saiu ── a impressora cai, o sistema tenta por 10 minutos, apaga a comanda e não avisa quem lançou.
// Vale para o que é lançado na maquininha: o terminal do salão e o computador do caixa imprimem por outro caminho.
const POSTO = {COZINHA: ['cozinha', 'a'], BAR: ['bar', 'o'], BALCAOSUSHI0: ['balcão de sushi', 'o'], BALCAOSUSHI1: ['balcão de sushi 1', 'o'], BALCAOSUSHI2: ['balcão de sushi 2', 'o']};
const posto = k => POSTO[k]?.[0] ?? k.toLowerCase(), doPosto = k => 'd' + (POSTO[k]?.[1] ?? 'e') + ' ' + posto(k), noPosto = k => 'n' + (POSTO[k]?.[1] ?? 'o') + ' ' + posto(k);
const pratosDe = (its, E) => juntar(its.map(([n, q]) => (q > 1 ? decimalCurto(q) + ' ' : '') + nomeProduto(n) + (E && /\bCURSOS\b|^\d LETRA/.test(n) ? ' (a parte ' + doPosto(E) + ')' : '')));
/** O que pede alguém agora: impressora que não responde e pedido apagado nos últimos 45 minutos, de mesa ainda aberta e sem novo lançamento. */
function pedidosSemSair(cx, mesas, agora) {
  const k = cx?.operacao?.comandas; if (!k || cx.dia !== diaDe(agora) || agora - cx.capturado > 360_000) return []; const min = minutoDe(agora, cx.dia), abertas = new Set(mesas), m = new Map(), de = E => m.get(E) ?? m.set(E, {E, desde: null, linhas: []}).get(E);
  for (const q of k.quedas) if (q[2] === null && q[4] > 0 && min - q[5] <= 7 && min - q[1] >= 2) de(q[0]).desde = q[1];
  for (const p of k.esperando) if (m.has(p[1]) && abertas.has(p[2])) de(p[1]).linhas.push({min: p[0], mesa: p[2], its: p[3], fila: true});
  for (const p of k.perdidas) if (!p[5] && min - p[0] <= 45 && (p[2] ? p[3].length && abertas.has(p[2]) : true)) de(p[1]).linhas.push({min: p[0], mesa: p[2], its: p[3], fila: false});
  return [...m.values()].filter(x => x.desde !== null || x.linhas.length).map(x => ({...x, desde: x.desde === null ? null : Math.min(x.desde, ...x.linhas.filter(l => l.fila || l.min >= x.desde - 1).map(l => l.min)), linhas: x.linhas.sort((a, b) => a.min - b.min)})).sort((a, b) => (b.desde !== null) - (a.desde !== null) || b.linhas.length - a.linhas.length);
}
function avisoDeImpressora(cx, mesas, agora, {grande = false} = {}) {
  return pedidosSemSair(cx, mesas, agora).map(x => {
    const fora = x.linhas.filter(l => !l.fila).length, t = x.desde !== null ? 'A impressora ' + doPosto(x.E) + ' não responde desde as ' + hm(x.desde) : (POSTO[x.E]?.[1] === 'a' ? 'A ' : 'O ') + posto(x.E) + ' não recebeu ' + plural(fora, 'pedido', 'pedidos');
    const l = x.linhas.map(y => '<li>' + (y.mesa ? '<a href="' + e(irPara('mesa', {mesa: y.mesa})) + '"><b>Mesa ' + y.mesa + '</b>' : '<div><b>Sem mesa</b>') + '<span>' + e(y.its.length ? pratosDe(y.its, x.E) : 'pedido ou mensagem que não deu para identificar') + '<small>' + hm(y.min) + ', ' + (y.fila ? 'esperando imprimir' : 'não vai mais sair') + '</small></span>' + (y.mesa ? '</a>' : '</div>') + '</li>').join('');
    return '<section class="sg-bloco sg-parou" data-sg-parou="' + e(x.E) + '"><h3>' + e(t) + '</h3><p class="sg-sub">' + (x.desde !== null ? 'Avise ' + (POSTO[x.E]?.[1] === 'a' ? 'a ' : 'o ') + e(posto(x.E)) + ' e veja a impressora. Enquanto ela não voltar, leve os pedidos na mão. ' : 'Leve ' + (fora === 1 ? 'este pedido' : 'estes pedidos') + ' ' + (POSTO[x.E]?.[1] === 'a' ? 'à ' : 'ao ') + e(posto(x.E)) + ' ou lance de novo. ') + (grande ? '' : 'Quem lançou não é avisado: em 10 minutos sem imprimir, o sistema apaga.') + '</p>' + (l ? '<ul class="sg-olhar">' + l + '</ul>' : '') + '</section>';
  }).join('');
}
/** Na página da mesa: o que dela não saiu. */
function mesaSemSair(cx, n, agora) {
  const ls = pedidosSemSair(cx, [n], agora).flatMap(x => x.linhas.filter(l => l.mesa === n).map(l => ({...l, E: x.E, parada: x.desde !== null}))); return ls.map(l => '<p class="sg-aviso" data-tipo="olhar">' + e(pratosDe(l.its, l.E)) + ', das ' + hm(l.min) + ', ' + (l.fila ? 'ainda não saiu ' : 'não saiu ') + e(noPosto(l.E)) + '.' + (l.parada ? ' A impressora não responde: avise ' + (POSTO[l.E]?.[1] === 'a' ? 'a ' : 'o ') + e(posto(l.E)) + '.' : ' Lance de novo.') + '</p>').join('');
}
/** No dia: o que se perdeu e as quedas. Dia sem nada não mostra nada. */
function comandasNoDia(op) {
  const k = op.comandas; if (!k) return ''; const ps = k.perdidas.filter(p => !p[2] || p[3].length), qs = k.quedas.filter(q => q[3] > 0 || (q[2] ?? q[5]) - q[1] >= 5); if (!ps.length && !qs.length) return '';
  const E = [...new Set([...ps.map(p => p[1]), ...qs.map(q => q[0])])], diz = x => {
    const a = ps.filter(p => p[1] === x), b = qs.filter(q => q[0] === x), faixas = juntar(b.map(q => 'das ' + hm(q[1]) + ' às ' + hm(q[2] ?? q[5])));
    return '<li><b>' + e(posto(x)[0].toUpperCase() + posto(x).slice(1)) + '</b>' + (faixas ? ', ' + faixas : '') + ': ' + (a.length ? plural(a.length, 'pedido não saiu', 'pedidos não saíram') + '. ' + e(a.slice(0, 8).map(p => p[2] ? 'Mesa ' + p[2] + ' às ' + hm(p[0]) + ', ' + pratosDe(p[3], x) + (p[5] ? ' (lançado de novo)' : '') : 'às ' + hm(p[0]) + ', sem mesa identificada').join('; ')) + '.' : 'nenhum pedido se perdeu.') + '</li>';
  };
  return bloco('Impressora que parou', '<ul class="sg-linhas-soltas">' + E.map(diz).join('') + '</ul>', {id: 'impressora', sub: 'O sistema tenta por 10 minutos, apaga o pedido e não avisa quem lançou.'});
}
/** Nos meses: quantos pedidos não saíram em impressora nenhuma, onde e quando foi pior. O registro de impressão começa em maio de 2026. */
function blocoImpressoras(o) {
  const c = (o.comandas ?? []).filter(x => x[5] > 0); if (!c.length) return ''; const soma = xs => xs.reduce((s, x) => s + x[5], 0), por = f => {const m = new Map(); for (const x of c) {const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x);} return [...m].map(([k, xs]) => [k, soma(xs), xs]).sort((a, b) => b[1] - a[1]);}, E = por(x => x[1]), D = por(x => x[0]), ult = D.map(x => x[0]).sort().at(-1);
  const dia = ([d, n, xs]) => {const a = Math.min(...xs.map(x => x[2])), b = Math.max(...xs.map(x => x[3])); return '<li><div class="sg-data-topo"><b>' + semana(d).slice(0, 3) + ' ' + ddmm(d) + '</b><span>' + plural(n, 'comanda', 'comandas') + ', entre ' + hm(a) + ' e ' + hm(b) + '</span></div><p class="sg-sub">' + e([...new Set(xs.map(x => posto(x[1])))].map((x, i) => i ? x : x[0].toUpperCase() + x.slice(1)).join(', ')) + '.</p></li>';};
  return bloco('Comandas que a impressora não imprimiu', '<p class="sg-frase"><b>' + inteiro(soma(c)) + ' comandas</b> não saíram em nenhuma impressora desde maio de 2026, em ' + plural(D.length, 'dia', 'dias') + '. A última vez foi em ' + ddmm(ult) + '.</p><ul class="sg-conta">' + E.map(([k, n]) => '<li><span>' + e(posto(k)[0].toUpperCase() + posto(k).slice(1)) + '</span><b>' + inteiro(n) + '</b></li>').join('') + '</ul><h4 class="sg-pior">Os piores dias</h4><ul class="sg-datas">' + D.slice(0, 4).map(dia).join('') + '</ul><p class="sg-sub">Pedidos e recados lançados na maquininha. O terminal do salão imprime por outro caminho e não entra aqui.</p>', {id: 'impressoras', sub: 'O sistema tenta por 10 minutos, apaga e não avisa quem lançou. A aba Agora mostra na hora, com a mesa e os pratos.'});
}
