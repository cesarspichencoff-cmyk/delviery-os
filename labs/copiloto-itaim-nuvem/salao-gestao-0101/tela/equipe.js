// ── praças do salão e garçons ──────────────────────────────────────────────────────────────────────────────────────
// Ninguém preenche nada: quem está em cada praça sai de quem lançou nela. Serve para dividir melhor o trabalho, não para vigiar:
// o que mostra R$ e comparação entre pessoas só dono e gerência veem.
const PRACA_JUNTA = {3: [['Praça 1', 'Praça 4'], ['Praça 2', 'Praça 3'], ['Varanda']], 4: [['Praça 1', 'Praça 4'], ['Praça 2'], ['Praça 3'], ['Varanda']], 5: [['Praça 1'], ['Praça 2'], ['Praça 3'], ['Praça 4'], ['Varanda']]};
const NOMES_PRACA = ['Praça 1', 'Praça 2', 'Praça 3', 'Praça 4', 'Varanda'], TURNO = {a: 'almoço', j: 'jantar'};
/** Logins da equipe que lançaram em cada praça num turno: [[código, lançamentos], ...], do que mais lançou para o que menos. */
function quemNasPracas(op, turno) {
  const mesa = new Map([...op.contas, ...op.abertas].map(c => [c[0], c[1]])), por = new Map(NOMES_PRACA.map(p => [p, new Map()]));
  for (const [ref, min, cod] of op.lanc) {const p = pracaDaMesa(mesa.get(ref)); if (p && daEquipe(cod) && turnoDoMin(min) === turno) {const m = por.get(p); m.set(cod, (m.get(cod) ?? 0) + 1);}}
  return new Map([...por].map(([p, m]) => [p, [...m].sort((a, b) => b[1] - a[1])]));
}
/** Nomes que importam numa praça: quem mais lançou e quem fez ao menos um de cada cinco lançamentos. */
const principais = xs => {const t = xs.reduce((s, x) => s + x[1], 0); return xs.filter((x, i) => !i || x[1] >= t * .2).slice(0, 3);};
function pracasAgora(c, agora) {
  const turno = turnoDoMin(minutoDe(agora, c.dia)), la = c.cx ? quemNasPracas(c.cx.operacao, turno) : new Map();
  return NOMES_PRACA.map(nome => {const ms = [...mesasDa(nome), ...Object.keys(EXTRAS).map(Number).filter(n => EXTRAS[n] === nome)], on = c.mesas.filter(x => ms.includes(x.n)); return {nome, mesas: ms.filter(n => MAPA.mesas.some(m => m.n === n) || on.some(x => x.n === n)), on, pessoas: on.reduce((s, x) => s + (x.pessoas ?? 0), 0), quem: principais(la.get(nome) ?? [])};});
}
/** Mesas e pessoas que cada um atende agora. Quem lançou na última hora e meia e está sem mesa entra com zero. */
function cargaDosGarcons(c, agora) {
  const m = new Map(), poe = cod => {if (!m.has(cod)) m.set(cod, {cod, mesas: [], pessoas: 0, ultimo: null}); return m.get(cod);}, min = minutoDe(agora, c.dia);
  for (const [, t, cod] of c.cx?.operacao.lanc ?? []) if (daEquipe(cod) && min - t <= 90) poe(cod).ultimo = Math.max(poe(cod).ultimo ?? 0, t);
  for (const x of c.mesas) if (x.quem) {const y = poe(x.quem); y.mesas.push(x.n); y.pessoas += x.pessoas ?? 0;}
  return [...m.values()].sort((a, b) => b.pessoas - a.pessoas || b.mesas.length - a.mesas.length);
}
/** Para quem vai a próxima mesa: o garçom mais leve que tem mesa livre numa praça dele. O maître não entra, ele apoia todos. */
function proximaMesa(c, agora) {
  const carga = cargaDosGarcons(c, agora).filter(y => !ehMaitre(y.cod)); if (carga.length < 2) return null;
  const cheio = carga[0], ps = pracasAgora(c, agora);
  for (const y of [...carga].reverse()) {
    const livre = ps.filter(p => p.quem[0]?.[0] === y.cod).map(p => ({p, n: p.mesas.filter(n => !p.on.some(x => x.n === n)).length})).filter(z => z.n).sort((a, b) => b.n - a.n)[0];
    if (livre) return {leve: y, cheio, praca: livre.p.nome, vale: cheio.pessoas - y.pessoas >= 6 && cheio.pessoas >= 1.6 * y.pessoas, carga};
  }
  return {leve: null, cheio, praca: null, vale: false, carga};
}
const mesasEPessoas = y => y.mesas.length ? plural(y.mesas.length, 'mesa', 'mesas') + ' e ' + plural(y.pessoas, 'pessoa', 'pessoas') : 'nenhuma mesa';
const ultimoDiaCom = hoje => (E.serie ?? []).filter(x => x.d <= hoje && x.r.a.m + x.r.j.m > 0).at(-1)?.d ?? null;

function telaPracas(v, agora) {
  const hoje = diaDe(agora); pedirDia(hoje, hoje); pedirRitmo(); pedirSerie();
  const c = casaAgora(v, E.dias.get(hoje), agora), topo = (t, f) => '<div class="sg-topo"><h2>' + t + '</h2>' + f + '</div>'; let cabeca = '';
  if (c.mesas.length) {
    const ps = pracasAgora(c, agora), mx = Math.max(1, ...ps.map(p => p.pessoas)), pm = proximaMesa(c, agora), carga = cargaDosGarcons(c, agora), fora = c.mesas.filter(x => !x.quem).length, semPraca = c.mesas.filter(x => !pracaDaMesa(x.n)).map(x => x.n);
    const t = pm?.vale ? ['Próxima mesa: ' + e(quem(pm.leve.cod)), e(quem(pm.leve.cod)) + ' está com ' + mesasEPessoas(pm.leve) + (pm.praca === 'Varanda' ? ', na Varanda' : ', na ' + pm.praca) + '. ' + e(quem(pm.cheio.cod)) + ' está com ' + mesasEPessoas(pm.cheio) + '.']
      : carga.length > 1 ? ['Salão bem dividido', 'Ninguém com muito mais gente que os outros agora.'] : ['Praças agora', carga.length ? 'Só ' + e(quem(carga[0].cod)) + ' lançou nesta última hora e meia.' : 'O caixa ainda não disse quem está lançando.'];
    cabeca = topo(t[0], '<p class="sg-frase">' + t[1] + '</p><p class="sg-sub">Atualizado às ' + e(relogio(c.lidoEm)) + '.</p>')
      + (carga.length ? bloco('Quem está com mais gente', '<ul class="sg-barras sg-gente">' + carga.map(y => '<li' + (y === carga[0] && pm?.vale ? ' data-olhar' : '') + '><span>' + e(quem(y.cod)) + '</span><i style="--v:' + (y.pessoas / Math.max(1, carga[0].pessoas) * 100).toFixed(0) + '%"></i><b>' + inteiro(y.pessoas) + '</b><small>' + (y.mesas.length ? (y.mesas.length === 1 ? 'mesa ' : 'mesas ') + juntar(y.mesas.sort((a, b) => a - b)) : 'sem mesa agora') + '</small></li>').join('') + '</ul>', {id: 'carga', sub: 'Pessoas nas mesas de cada um. Vale quem mais lançou na mesa.' + (fora ? ' ' + plural(fora, 'mesa ainda está', 'mesas ainda estão') + ' sem nome.' : '')}) : '')
      + bloco('Cada praça agora', listaDePracas(ps.map(p => ({nome: p.nome, quem: p.quem, pessoas: p.pessoas, diz: p.on.length ? plural(p.on.length, 'mesa com gente', 'mesas com gente') + ', ' + plural(p.mesas.length - p.on.length, 'livre', 'livres') : 'todas livres'})), mx) + (semPraca.length ? '<p class="sg-sub">' + (semPraca.length === 1 ? 'Mesa ' : 'Mesas ') + juntar(semPraca) + ' com gente, sem praça definida.</p>' : ''), {id: 'pracas'});
  } else {
    const d = ultimoDiaCom(hoje), x = d ? (pedirDia(d, hoje), E.dias.get(d)) : null;
    cabeca = topo('Praças do salão', '<p class="sg-frase">' + (c.tem ? 'Nenhuma mesa com gente agora.' : 'Sem leitura do salão agora.') + (x?.operacao ? ' Aqui está quem cuidou de cada praça em ' + e(semana(d)) + ', ' + ddmm(d) + '.' : '') + '</p>') + (x?.operacao ? pracasDoDia(x.operacao, 'Último dia com movimento') : '');
  }
  return cabeca + cadaPraca(agora) + dividir(agora);
}
const listaDePracas = (ps, mx) => '<ul class="sg-lista-pracas">' + ps.map(p => '<li><div><b>' + e(p.nome) + '</b><span>' + (p.quem.length ? e(quem(p.quem[0][0])) + (p.quem.length > 1 ? '<small> com ' + e(juntar(p.quem.slice(1).map(y => quem(y[0])))) + '</small>' : '') : '<small>ninguém lançou ainda</small>') + '</span><strong>' + plural(p.pessoas, 'pessoa', 'pessoas') + '</strong></div><i style="--v:' + (p.pessoas / mx * 100).toFixed(0) + '%"></i><small>' + e(p.diz) + '</small></li>').join('') + '</ul>';
/** Num dia já lido: quem cuidou de cada praça, no almoço e no jantar. */
function pracasDoDia(op, titulo = 'Praças do salão') {
  if (!op.lanc.some(x => daEquipe(x[2]))) return porPracaDoDia(op);
  const corpo = ['a', 'j'].map(turno => {
    const la = quemNasPracas(op, turno), cs = op.contas.filter(k => k[1] < MESA_SEM_LUGAR && turnoDoMin(k[3]) === turno), ps = NOMES_PRACA.map(nome => {const xs = cs.filter(k => pracaDaMesa(k[1]) === nome); return {nome, quem: principais(la.get(nome) ?? []), pessoas: xs.reduce((s, k) => s + k[2], 0), diz: plural(xs.length, 'mesa', 'mesas')};}).filter(p => p.pessoas || p.quem.length);
    return ps.length ? '<h4>' + (turno === 'a' ? 'Almoço' : 'Jantar') + '</h4>' + listaDePracas(ps, Math.max(1, ...ps.map(p => p.pessoas))) : '';
  }).join('');
  return bloco(titulo, corpo, {id: 'pracas', sub: 'O primeiro nome é quem mais lançou ali.'});
}

/** O que cada praça costuma receber e pedir, pelos dias fechados. */
function cadaPraca(agora) {
  const dias = E.ritmo ?? []; if (dias.length < 14) return '';
  const turno = E.escolha.turno ?? turnoDoMin(minutoDe(agora, diaDe(agora))), xs = dias.flatMap(x => x.t.filter(m => turnoDoMin(m[2]) === turno)), nd = dias.filter(x => x.t.some(m => turnoDoMin(m[2]) === turno)).length, tot = xs.reduce((s, m) => s + m[1], 0);
  const ls = NOMES_PRACA.map(nome => {const ms = xs.filter(m => pracaDaMesa(m[0]) === nome), f = k => ms.length ? ms.filter(k).length / ms.length * 100 : 0; return {nome, p: ms.reduce((s, m) => s + m[1], 0), s: f(m => m[7] !== null), b: f(m => m[6].length > 0)};}), pico = k => Math.round(Math.max(...ls.map(l => l[k])));
  return bloco('Cada praça num ' + TURNO[turno] + ' normal', seletor('turno', 'Turno', [['a', 'Almoço'], ['j', 'Jantar']], turno) + '<table class="sg-tabela"><thead><tr><th></th><th>Pessoas</th><th>Sobremesa</th><th>Bebida</th></tr></thead><tbody>' + ls.map(l => '<tr><th>' + e(l.nome) + '</th><td>' + inteiro(Math.round(l.p / Math.max(1, nd))) + '</td><td' + (Math.round(l.s) === pico('s') ? ' data-melhor' : '') + '>' + inteiro(Math.round(l.s)) + '%</td><td' + (Math.round(l.b) === pico('b') ? ' data-melhor' : '') + '>' + inteiro(Math.round(l.b)) + '%</td></tr>').join('') + '</tbody></table><p class="sg-sub">Pessoas por ' + TURNO[turno] + ' e de cada 100 mesas quantas pediram sobremesa e drinque, saquê, vinho, cerveja ou dose. Média de ' + plural(nd, 'dia', 'dias') + '.</p>', {id: 'cada-praca'});
}
const LETRAS = 'ABCDE';
function plantaDividida(grupos) {
  const K = .76, H = Math.round(MAPA.h * K), dono = new Map(grupos.flatMap((g, i) => g.map(n => [n, i])));
  return '<svg class="sg-planta" viewBox="0 0 ' + MAPA.w + ' ' + H + '" role="img" aria-label="Divisão do salão: ' + e(grupos.map((g, i) => LETRAS[i] + ' com as mesas ' + g.join(', ')).join('; ')) + '">' + piso()
    + MAPA.mesas.map(m => {const i = dono.get(m.n), h = Math.max(38, m.h * K), y = m.y * K, duas = h >= 52 && m.w >= 60; return '<g class="sg-parte" data-parte="' + LETRAS[i] + '"><rect x="' + (m.x - m.w / 2) + '" y="' + (y - h / 2).toFixed(1) + '" width="' + m.w + '" height="' + h.toFixed(1) + '" rx="' + (m.tipo === 'balcao' ? 19 : 11) + '"/><text class="sg-mesa-n" x="' + m.x + '" y="' + (y + (duas ? -4 : 10)).toFixed(1) + '">' + m.n + '</text>' + (duas ? '<text class="sg-mesa-t" x="' + m.x + '" y="' + (y + 22).toFixed(1) + '">' + LETRAS[i] + '</text>' : '') + '</g>';}).join('') + '</svg>';
}
function dividir(agora) {
  const dias0 = E.ritmo ?? [], turno = E.escolha.turno ?? turnoDoMin(minutoDe(agora, diaDe(agora))), k = Number(E.escolha.garcons ?? 3), dias = dias0.filter(x => x.t.some(m => turnoDoMin(m[2]) === turno)); if (dias.length < 14) return '';
  const r = umaVez('divide:' + turno + k + dias.at(-1).d + dias.length, () => {const hoje = PRACA_JUNTA[k].map(ps => ps.flatMap(mesasDa)), g = dividirSalao(pesoDasMesas(dias, turno), MALHA.nos, MALHA.liga, MALHA.lugar, k); return {hoje, g, a: provaDaDivisao(dias, hoje, turno), b: provaDaDivisao(dias, g, turno)};});
  const vale = r.b.cheio <= r.a.cheio * .92, alivio = Math.round(r.a.cheio) - Math.round(r.b.cheio), g = vale ? r.g : r.hoje, nomes = PRACA_JUNTA[k], visivel = n => MAPA.mesas.some(m => m.n === n);
  const faixas = xs => {const o = []; for (const n of xs) {const u = o.at(-1); if (u && n === u[1] + 1) u[1] = n; else o.push([n, n]);} return juntar(o.map(([a, b]) => a === b ? a : b === a + 1 ? a + ', ' + b : a + ' a ' + b));};
  const frase = vale ? 'No momento mais cheio, o garçom com mais gente fica com ' + inteiro(r.b.cheio) + ' pessoas em vez de ' + inteiro(r.a.cheio) + ', e o mais leve com ' + inteiro(r.b.vazio) + ' em vez de ' + inteiro(r.a.vazio) + '.'
    : 'Com ' + k + ' garçons, as praças de hoje já estão equilibradas. ' + (alivio > 0 ? 'A melhor troca aliviaria só ' + plural(alivio, 'pessoa', 'pessoas') + ': não vale mexer.' : 'Não há troca que alivie alguém.');
  return bloco('Como dividir o salão', '<div class="sg-duplo">' + seletor('garcons', 'Garçons no turno', [[3, '3 garçons'], [4, '4'], [5, '5']], k) + '</div><p class="sg-frase">' + frase + '</p><div class="sg-planta-caixa">' + plantaDividida(g) + '</div><ul class="sg-partes">' + g.map((ms, i) => '<li data-parte="' + LETRAS[i] + '"><b>' + LETRAS[i] + '</b><span>' + (vale ? '' : e(juntar(nomes[i])) + ': ') + 'mesas ' + faixas(ms.filter(visivel)) + '</span></li>').join('') + '</ul><p class="sg-sub">' + (vale ? 'Hoje, com ' + k + ', o costume é um ' + e(juntar(nomes.map(ps => ps.length > 1 ? 'nas Praças ' + ps.map(p => p.replace('Praça ', '')).join(' e ') : 'na ' + ps[0])).replaceAll(', ', ', outro ').replace(/ e (?=nas? [^ ]+(?: \d(?: e \d)?)?$)/, ' e outro ')) + '. ' : '') + 'Conta feita com ' + plural(dias.length, TURNO[turno], turno === 'a' ? 'almoços' : 'jantares') + ', de ' + ddmm(dias[0].d) + ' a ' + ddmm(dias.at(-1).d) + '. O maître decide: cliente da casa e experiência de cada um a conta não vê.</p>', {id: 'dividir', sub: ''});
}

// ── garçons ──
function garconsDoDia(op, ge) {
  const m = new Map(), poe = c => {if (!m.has(c)) m.set(c, {cod: c, mesas: 0, pessoas: 0, lanc: 0, valor: null}); return m.get(c);}, por = new Map();
  for (const x of op.lanc) {if (!por.has(x[0])) por.set(x[0], []); por.get(x[0]).push(x); if (daEquipe(x[2])) poe(x[2]).lanc++;}
  for (const k of [...op.contas, ...op.abertas]) if (k[1] < MESA_SEM_LUGAR) {const c = quemAtende(por.get(k[0]) ?? []); if (c) {const y = poe(c); y.mesas++; y.pessoas += k[2];}}
  for (const [c, , v] of ge?.vendido ?? []) if (daEquipe(c) && (m.has(c) || v > 0)) poe(c).valor = v;
  return [...m.values()].sort((a, b) => b.pessoas - a.pessoas || b.lanc - a.lanc);
}
const tabelaGarcons = (ls, valores) => '<table class="sg-tabela sg-garcons"><thead><tr><th></th><th>Mesas</th><th>Pessoas</th><th>' + (valores ? 'Lançou' : 'Pedidos') + '</th></tr></thead><tbody>' + ls.map(y => '<tr><th>' + e(quem(y.cod)) + '</th><td>' + inteiro(y.mesas) + '</td><td>' + inteiro(y.pessoas) + '</td><td>' + (valores ? dinheiro(y.valor ?? 0, 0) : inteiro(y.lanc)) + '</td></tr>').join('') + '</tbody></table>';
function telaGarcons(v, agora) {
  const hoje = diaDe(agora); pedirDia(hoje, hoje); pedirSerie(); pedirRitmo();
  const c = casaAgora(v, E.dias.get(hoje), agora), pedido = params().get('dia'), d = diaValido(pedido) && pedido <= hoje ? pedido : E.dias.get(hoje)?.operacao?.lanc?.length ? hoje : ultimoDiaCom(hoje) ?? hoje, x = (pedirDia(d, hoje), E.dias.get(d));
  const carga = c.mesas.length && d === hoje ? cargaDosGarcons(c, agora) : [], min = minutoDe(agora, hoje), ult = carga.filter(y => y.ultimo !== null).sort((a, b) => b.ultimo - a.ultimo)[0];
  const ls = x?.operacao ? garconsDoDia(x.operacao, x.gestao) : [], val = !!x?.ve_valores && !!x?.gestao;
  const topo = carga.length ? '<div class="sg-topo"><h2>' + plural(carga.length, 'garçom lançando', 'garçons lançando') + '</h2><p class="sg-frase">' + (ult ? 'O último pedido foi de ' + e(quem(ult.cod)) + ', ' + faz(min - ult.ultimo) + '.' : '') + '</p><p class="sg-sub">Atualizado às ' + e(relogio(c.lidoEm)) + '.</p></div>'
      + '<section class="sg-bloco" data-sg-lancando><ul class="sg-lista-garcons">' + carga.map(y => '<li><b>' + e(quem(y.cod)) + '</b><strong>' + plural(y.pessoas, 'pessoa', 'pessoas') + '</strong><span>' + (y.mesas.length ? (y.mesas.length === 1 ? 'Mesa ' : 'Mesas ') + juntar(y.mesas.sort((a, b) => a - b)) : 'Sem mesa agora') + (y.ultimo !== null ? '. Último pedido ' + faz(min - y.ultimo) : '') + '.</span></li>').join('') + '</ul></section>'
    : '<div class="sg-topo"><h2>Garçons</h2><p class="sg-frase">' + (ls.length ? 'Quem lançou em ' + e(semana(d)) + ', ' + ddmm(d) + '.' : x ? 'Ninguém lançou pedido neste dia.' : 'Lendo…') + '</p></div>';
  const dia = ls.length ? bloco(d === hoje ? 'Hoje até agora' : 'No dia', tabelaGarcons(ls, val) + '<p class="sg-sub">Mesa conta para quem mais lançou nela' + (val ? '; o valor é tudo que saiu no login de cada um' : '') + '.' + ls.filter(y => daCasa().extra[y.cod]).map(y => ' ' + e(quem(y.cod)) + ' lança no login Extra.').join('') + '</p>', {id: 'garcons'}) : x?.origem === 'historia' ? '<p class="sg-sub">Antes de 27/12 a leitura não guardava quem lançou.</p>' : '';
  return topo + combinadosDaCasa(hoje) + dia + (val ? escalaELogins(d, x.operacao, hoje, agora) : '') + (E.veValores ? dinheiroNaMesa(hoje) + premiacao(hoje) + forteDeCada() : '');
}

/** Confere a escala com os logins: quem estava escalado e não lançou, e quem lançou sem estar na escala. É conferência de dado
 *  (falta, troca de folga, login emprestado), porque isso muda a premiação. Só gerência vê. */
function escalaELogins(d, op, hoje, agora) {
  const t = E.turnos.get(d); pedirTurno(d); if (!t?.escala || !op) return '';
  const chave = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(' ')[0], lancou = new Map(); for (const x of op.lanc) if (daEquipe(x[2])) lancou.set(chave(quem(x[2])), (lancou.get(chave(quem(x[2]))) ?? 0) + 1);
  if (lancou.size < 2 || d === hoje && minutoDe(agora, hoje) < 1230) return '';
  const falta = t.escala.filter(p => /gar[cç]|respons|ma[iî]tre/i.test(p[1]) && (lancou.get(chave(p[0])) ?? 0) < 3).map(p => p[0]), sobra = [...lancou].filter(([n, q]) => q >= 3 && !t.escala.some(p => chave(p[0]) === n)).map(([n]) => [...op.lanc].map(x => quem(x[2])).find(y => chave(y) === n));
  if (!falta.length && !sobra.length) return '';
  return bloco('Escala e logins', '<ul class="sg-linhas-soltas">' + (falta.length ? '<li>Na escala, mas quase sem lançar: <b>' + e(juntar(falta)) + '</b>.</li>' : '') + (sobra.length ? '<li>Lançou sem estar na escala: <b>' + e(juntar(sobra)) + '</b>.</li>' : '') + '</ul><p class="sg-sub">Pode ser falta, troca de folga ou login emprestado. Vale acertar, porque a premiação segue o login.</p>', {id: 'escala'});
}

// Premiação de bebidas, na regra da casa: conta drinque, saquê, vinho, cerveja e dose, com desconto já tirado; não conta água,
// refrigerante, suco, energético, café e chá; caixa, delivery e outros logins ficam fora. A meta e os prêmios vêm da nuvem, só para a gerência.
const TIPO = {dr: 'drinques', sa: 'saquê', vi: 'vinho', ce: 'cerveja', de: 'doses'};
const quinzena = d => {const ym = d.slice(0, 8), ult = new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate(); return Number(d.slice(8)) <= 15 ? [ym + '01', ym + '15'] : [ym + '16', ym + ult];};
function premiacao(hoje) {
  const q = params().get('quinzena'), [de, ate] = quinzena(diaValido(q) && q <= hoje ? q : hoje), fim = ate < hoje ? ate : hoje; pedirPremio(de, fim);
  const v = E.premio.get(de + ':' + fim), antes = quinzena(pula(de, -1))[0], depois = pula(ate, 1), nome = Number(de.slice(8)) + ' a ' + Number(ate.slice(8)) + ' de ' + noUtc(de, {month: 'long'});
  const passos = '<nav class="sg-passos" aria-label="Trocar de quinzena"><a href="' + e(irPara('equipe', {quinzena: antes})) + '" rel="prev">' + ddmm(antes) + '</a>' + (depois <= hoje ? '<a href="' + e(irPara('equipe', {quinzena: depois})) + '" rel="next">' + ddmm(depois) + '</a>' : '<span></span>') + '</nav>';
  const caixa = (c, s = '') => bloco('Premiação de bebidas', passos + c, {id: 'premiacao', sub: 'Quinzena de ' + e(nome) + '.' + s});
  if (!v) return caixa('<p class="sg-sub">' + (E.falha.has('premio:' + de + ':' + fim) ? 'Não consegui ler agora. Tento de novo em instantes.' : 'Lendo…') + '</p>');
  const m = new Map(); let tot = 0; for (const d of v.dias) for (const [c, f, qt, val] of d.bebidas) if (daEquipe(c)) {const y = m.get(c) ?? {cod: c, v: 0, q: 0, f: {}}; y.v += val; y.q += qt; y.f[f] = (y.f[f] ?? 0) + val; m.set(c, y); tot += val;}
  const R = v.regra, META = R?.meta ?? 0, ls = [...m.values()].sort((a, b) => b.v - a.v), com = v.dias.filter(d => d.vendido.length).length, falta = META - tot, restam = ate >= hoje ? Math.round((Date.parse(ate) - Date.parse(hoje)) / 864e5) + (v.dias.some(d => d.dia === hoje && d.completo) ? 0 : 1) : 0, faltaDia = v.desde && de < v.desde;
  if (!ls.length) return caixa('<p class="sg-frase">' + (ate >= hoje ? 'Nenhuma bebida da premiação lançada ainda.' : 'Não há leitura desta quinzena.') + '</p>');
  const meta = !META ? '<p class="sg-frase"><b>' + dinheiro(tot, 0) + '</b> em bebidas.</p>' : '<p class="sg-frase"><b>' + dinheiro(tot, 0) + '</b> de ' + dinheiro(META, 0) + (falta <= 0 ? ': meta batida.' : ', ' + inteiro(tot / META * 100) + '% da meta.') + '</p><div class="sg-meta" role="img" aria-label="' + inteiro(tot / META * 100) + '% da meta"><i style="--v:' + Math.min(100, tot / META * 100).toFixed(1) + '%"></i></div>' + (falta > 0 && restam > 0 && !faltaDia ? '<p class="sg-sub">Faltam ' + dinheiro(falta, 0) + ' em ' + plural(restam, 'dia', 'dias') + ': ' + dinheiro(falta / restam, 0) + ' por dia. A média até aqui é ' + dinheiro(tot / Math.max(1, com), 0) + '.</p>' : '');
  return caixa(meta + '<ol class="sg-rank">' + ls.map((y, i) => '<li><em>' + (i + 1) + 'º</em><b>' + e(quem(y.cod)) + '</b><strong>' + dinheiro(y.v, 0) + '</strong><small>' + e(Object.entries(y.f).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f, val]) => TIPO[f] + ' ' + dinheiro(val, 0)).join(', ')) + '</small>' + (faltaDia || !R ? '' : '<span>prêmio ' + dinheiro(R.premios[i] ?? R.demais, 0) + '</span>') + '</li>').join('') + '</ol><p class="sg-sub">Conta drinque, saquê, vinho, cerveja e dose, pelo valor cobrado. Não conta água, refrigerante, suco, energético, café e chá. Caixa e delivery ficam fora.</p>', faltaDia ? ' O caixa só tem de ' + ddmm(v.desde) + ' em diante: esta quinzena está incompleta e não serve para premiar.' : '');
}
/** O forte de cada um: compara a mesa dele com mesas do mesmo turno e do mesmo tamanho, e só fala quando não dá para ser sorte. */
function fortes(dias) {
  const xs = dias.flatMap(x => x.t.filter(m => m[9])), chave = m => turnoDoMin(m[2]) + Math.min(4, m[1]), SINAL = {sobremesa: m => m[7] !== null, bebida: m => m[6].length > 0, rodada: m => m[6].length > 1}, base = new Map();
  for (const m of xs) {const b = base.get(chave(m)) ?? {n: 0, sobremesa: 0, bebida: 0, rodada: 0}; b.n++; for (const s in SINAL) if (SINAL[s](m)) b[s]++; base.set(chave(m), b);}
  const por = new Map(); for (const m of xs) if (daEquipe(m[9])) {if (!por.has(m[9])) por.set(m[9], []); por.get(m[9]).push(m);}
  return [...por].map(([cod, ms]) => ({cod, n: ms.length, fortes: ms.length < 30 ? [] : Object.keys(SINAL).map(s => {let o = 0, esp = 0, v = 0; for (const m of ms) {const b = base.get(chave(m)), p = b[s] / b.n; o += SINAL[s](m) ? 1 : 0; esp += p; v += p * (1 - p);} return {s, teve: o / ms.length, normal: esp / ms.length, z: v > 0 ? (o - esp) / Math.sqrt(v) : 0};}).filter(r => r.z >= 2.3).sort((a, b) => b.z - a.z)}));
}
const FORTE_DIZ = {sobremesa: 'pedem sobremesa', bebida: 'pedem drinque, saquê, vinho, cerveja ou dose', rodada: 'pedem uma segunda rodada'};
function forteDeCada() {
  const dias = (E.ritmo ?? []).filter(x => x.t.some(m => m[9])); if (!dias.length) return '';
  const fs = umaVez('forte:' + dias.at(-1).d + dias.length, () => fortes(dias)), com = fs.filter(f => f.fortes.length);
  return bloco('O forte de cada um', com.length ? '<ul class="sg-linhas-soltas">' + com.map(f => '<li><b>' + e(quem(f.cod)) + '</b> ' + e(juntar(f.fortes.slice(0, 2).map(r => inteiro(r.teve * 100) + ' de cada 100 mesas ' + FORTE_DIZ[r.s] + ' (mesas iguais: ' + inteiro(r.normal * 100) + ')'))) + '.</li>').join('') + '</ul><p class="sg-sub">Comparado com mesas do mesmo turno e do mesmo tamanho, em ' + plural(dias.length, 'dia', 'dias') + '. Bom para um ensinar o outro.</p>'
    : '<p class="sg-sub">Com ' + plural(dias.length, 'dia lido', 'dias lidos') + ', ninguém se destacou além do que pode ser sorte. Aparece aqui quando houver mesas bastantes para dizer com segurança, sempre comparando mesas do mesmo turno e do mesmo tamanho.</p>', {id: 'forte'});
}

// ── antes de abrir: o alinhamento do próximo turno ─────────────────────────────────────────────────────────────────
const noTurno = (ts, turno) => ts.some(([de, ate]) => turno === 'a' ? de < '16:00' && ate > '11:30' : ate > '19:30' || ate < '06:00');
function proximoTurno(agora) {
  const hoje = diaDe(agora), min = minutoDe(agora, hoje);
  for (let k = 0; k < 4; k++) {
    const d = pula(hoje, k); pedirTurno(d); const t = E.turnos.get(d); if (!t) return E.falha.has('turno:' + d) ? null : undefined;
    for (const turno of ['a', 'j']) if ((k || (turno === 'a' ? min < 870 : min < 1290)) && t.escala?.some(p => noTurno(p[2], turno))) return {d, turno, k, t};
  }
  return null;
}
function alinhamento(agora) {
  pedirSerie(); pedirRitmo(); const px = proximoTurno(agora); if (!px || !E.serie) return '';
  const {d, turno, k, t} = px, n = normalDe(d, E.serie), la = t.escala.filter(p => noTurno(p[2], turno)), f = re => la.filter(p => re.test(p[1])).map(p => p[0]), garcons = f(/gar[cç]/i), resp = f(/respons|ma[iî]tre/i), cumins = f(/cumi/i), r = t.reservas?.[turno === 'a' ? 'almoco' : 'jantar'];
  const quando = (k === 0 ? 'de hoje' : k === 1 ? 'de amanhã' : 'de ' + semana(d)) + ', ' + ddmm(d), de = turno === 'a' ? 3 : 17, ate = turno === 'a' ? 14 : 28, pico = n ? n.o.slice(de, ate).reduce((m, v, i) => v > m[0] ? [v, i + de] : m, [0, 0]) : null, pes = n ? Math.round(n[turno].p) : null;
  const ls = []; if (n) ls.push(['Movimento', 'Num' + (diaSem(d) % 6 === 0 ? ' ' : 'a ') + DIAS[diaSem(d)] + ' normal vêm ' + inteiro(pes) + ' pessoas no ' + TURNO[turno] + '. Mais cheio das ' + hm(INICIO + pico[1] * MEIA) + ' às ' + hm(INICIO + (pico[1] + 1) * MEIA) + ', com ' + plural(Math.round(pico[0]), 'mesa', 'mesas') + '.']);
  const dt = dizDaData(d, turno); if (dt) ls.push(['Data', dt]);
  if (r) ls.push(['Reservas', r[0] ? plural(r[0], 'reserva', 'reservas') + ', ' + plural(r[1], 'pessoa', 'pessoas') + '.' : 'Nenhuma até agora.']);
  const gente = [garcons.length ? 'garçons ' + juntar(garcons) : '', resp.length ? 'responsáveis ' + juntar(resp) : '', cumins.length ? 'cumins ' + juntar(cumins) : ''].filter(Boolean).join('; '); if (gente) ls.push(['Na escala', gente[0].toUpperCase() + gente.slice(1) + '.']);
  const cb = combinadoDoTurno(turno, diaDe(agora)); if (cb) ls.push(['Combinado', cb]);
  const f0 = foco(turno, d); if (f0) ls.push(['Foco', f0]); const o = oferta(turno); if (o) ls.push(['Onde insistir', o]);
  const texto = 'Alinhamento do ' + TURNO[turno] + ' ' + quando + '\n\n' + ls.map(([a, b]) => '*' + a + ':* ' + b).join('\n');
  E.texto = texto;
  return '<section class="sg-bloco sg-alinha" data-sg-alinhamento><h3>Alinhamento do ' + TURNO[turno] + ' ' + e(quando) + '</h3><dl>' + ls.map(([a, b]) => '<dt>' + e(a) + '</dt><dd>' + e(b) + '</dd>').join('') + '</dl><p><button type="button" class="sg-botao" data-sg-copiar>' + (performance.now() - E.copiado < 4000 && E.copiado ? 'Copiado' : 'Copiar para o grupo') + '</button></p></section>';
}
/** Um foco só por turno, com o resultado do último: drinque na chegada quando a casa bebe (jantar e fim de semana), sobremesa no almoço de semana. */
function foco(turno, d) {
  const dias = E.ritmo ?? []; if (dias.length < 14) return null; const bebe = turno === 'j' || diaSem(d) % 6 === 0, k = bebe ? 'bebida' : 'sobremesa', iguais = dias.filter(x => (diaSem(x.d) % 6 === 0) === (diaSem(d) % 6 === 0) || turno === 'j'), ms = x => x.t.filter(m => turnoDoMin(m[2]) === turno), ult = [...iguais].reverse().find(x => x.d < d && ms(x).length >= 10), taxa = xs => xs.length ? Math.round(xs.filter(SINAL_MESA[k]).length / xs.length * 100) : 0, h = bebe ? horaDoDrinque(iguais, turno) : null;
  const diz = bebe ? 'Drinque antes do primeiro pedido' + (h ? ': ' + inteiro(h.primeiro * 100) + ' de cada 100 saem ali. Depois de 5 minutos, só ' + inteiro(h.depois * 100) + ' de cada 100 mesas ainda pedem.' : '.') : 'Sobremesa, uns 25 minutos depois do último prato.';
  const antes = ult ? iguais.filter(x => x !== ult).flatMap(ms) : []; return diz + (ult && antes.length >= 60 ? ' Em ' + ddmm(ult.d) + ', ' + taxa(ms(ult)) + ' de cada 100 pediram; o normal é ' + taxa(antes) + '.' : '');
}
/** A praça que menos pede sobremesa ou bebida, comparada com a que mais pede. Só fala com mesa bastante e diferença grande. */
function oferta(turno) {
  const xs = (E.ritmo ?? []).flatMap(x => x.t.filter(m => turnoDoMin(m[2]) === turno)); if (xs.length < 400) return null;
  const ls = NOMES_PRACA.map(nome => {const ms = xs.filter(m => pracaDaMesa(m[0]) === nome); return {nome, n: ms.length, s: ms.filter(m => m[7] !== null).length / ms.length, b: ms.filter(m => m[6].length).length / ms.length};}).filter(l => l.n >= 60); if (ls.length < 3) return null;
  const par = k => {const o = [...ls].sort((a, b) => b[k] - a[k]), [x, y] = [o[0], o.at(-1)], p = (x[k] * x.n + y[k] * y.n) / (x.n + y.n); return {x, y, z: (x[k] - y[k]) / Math.sqrt(p * (1 - p) * (1 / x.n + 1 / y.n))};}, s = par('s'), b = par('b'), melhor = s.z >= b.z ? ['s', s, 'sobremesa'] : ['b', b, 'drinque, saquê, vinho ou cerveja']; if (melhor[1].z < 2.6) return null;
  const pc = v => inteiro(v * 100), na = nome => nome === 'Varanda' ? 'Na Varanda' : 'Na ' + nome, {x, y} = melhor[1];
  return na(y.nome) + ', só ' + pc(y[melhor[0]]) + ' de cada 100 mesas pedem ' + melhor[2] + '; ' + na(x.nome).toLowerCase().replace('praça', 'Praça').replace('varanda', 'Varanda') + ', ' + pc(x[melhor[0]]) + '. Vale oferecer mais ali' + (melhor[0] === 's' ? ', uns 25 minutos depois do último prato.' : ', logo no primeiro pedido.');
}
