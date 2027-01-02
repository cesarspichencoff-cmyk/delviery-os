// ── a memória dos meses ── o que muda devagar demais para se ver no dia a dia. Fonte: conta paga na maquininha, desde 16/06/2025.
const GRUPO_NOME = {cf: 'Café e chá', so: 'Sobremesa', dr: 'Drinque', vi: 'Vinho', sa: 'Saquê', ce: 'Cerveja'}, GRUPO_MEDE = {cf: 'cafe', so: 'sobremesa', dr: 'bebida', vi: 'bebida', sa: 'bebida', ce: 'bebida'};
const nomeMes = m => noUtc(m + '-15', {month: 'long'}), mesAno = m => nomeMes(m) + ' de ' + m.slice(0, 4), anoAntes = m => (Number(m.slice(0, 4)) - 1) + m.slice(4);
const fimDoMes = m => pula(new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1, 12)).toISOString().slice(0, 10), -1);
/** Mês que já acabou e está inteiro na memória (o último dia pode faltar se a casa não abriu). */
const fechados = (o, hoje) => o.meses.filter(m => fimDoMes(m) < hoje && pula(fimDoMes(m), -2) <= o.ate && m + '-03' >= o.de);
/** Três meses fechados contra os mesmos três do ano antes: some o efeito da época. Só passa o que não cabe no acaso.
 *  Bebida, café e sobremesa entram pelo grupo: trocar uma marca por outra não é mudança do salão. Comida entra prato a prato. */
function mudouEmUmAno(o, hoje) {
  const fs = fechados(o, hoje).slice(-3), pos = m => o.meses.indexOf(m), par = fs.map(m => [pos(m), pos(anoAntes(m))]); if (fs.length < 3 || par.some(x => x[1] < 0) || !fechados(o, hoje).includes(anoAntes(fs[0]))) return null;
  const soma = (xs, k) => par.reduce((s, x) => s + xs[x[k]], 0), n1 = soma(o.contas, 0), n0 = soma(o.contas, 1), serie = xs => o.meses.map((m, i) => fechados(o, hoje).includes(m) ? xs[i] / o.contas[i] * 100 : null).filter(v => v !== null);
  const mede = (nome, xs, grupo, chave) => {const a = soma(xs, 1) / n0, b = soma(xs, 0) / n1, p = (soma(xs, 1) + soma(xs, 0)) / (n0 + n1), z = (b - a) / Math.sqrt(1.3 * p * (1 - p) * (1 / n0 + 1 / n1)); return {nome, grupo, chave, antes: a * 100, agora: b * 100, z, serie: serie(xs)};};
  const passa = x => Math.abs(x.z) >= 3.5 && Math.abs(x.agora / x.antes - 1) >= .15 && Math.max(x.antes, x.agora) >= 2 && Math.min(x.antes, x.agora) >= .3;
  const gs = Object.keys(GRUPO_NOME).map(g => mede(GRUPO_NOME[g], o.grupos[g], g, g)).filter(passa), its = o.itens.filter(x => x[1] === 'co').map(([nome, f, xs]) => mede(nomeProduto(nome), xs, f, null)).filter(passa);
  return {meses: fs, todos: [...gs, ...its].sort((a, b) => Math.abs(b.z) - Math.abs(a.z))};
}
/** Dia da semana e turno que cresceram ou caíram de verdade em um ano, sem datas especiais. Mesas pagas por dia. */
function diasQueMudaram(o, hoje) {
  const fs = fechados(o, hoje).slice(-3); if (fs.length < 3 || anoAntes(fs[0]) + '-01' < o.de) return [];
  const junta = (meses, w, t) => {const xs = []; for (const m of meses) for (let d = m + '-01'; d.startsWith(m); d = pula(d, 1)) {const x = noDia(o, d); if (diaSem(d) === w && x && x[0] + x[1] >= 15 && !dataEspecial(d)) xs.push(x[t]);} return xs;}, out = [];
  for (let w = 0; w < 7; w++) for (const t of [0, 1]) {const a = junta(fs.map(anoAntes), w, t), b = junta(fs, w, t); if (a.length < 8 || b.length < 8) continue; const M = xs => xs.reduce((s, x) => s + x, 0) / xs.length, V = (xs, m) => xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1), ma = M(a), mb = M(b), z = (mb - ma) / Math.sqrt(V(a, ma) / a.length + V(b, mb) / b.length); if (Math.abs(z) >= 3 && Math.abs(mb / ma - 1) >= .12) out.push({w, t, antes: ma, agora: mb, z});}
  return out.sort((x, y) => Math.abs(y.z) - Math.abs(x.z));
}
/** A última rodada de reajuste: o que subiu e o que o salão sentiu. Unidades a cada 100 contas, oito semanas antes e oito depois. */
function rodadaDePreco(o, v) {
  const rs = v?.reajustes ?? []; if (!rs.length) return null; const ult = rs.filter(r => r[3] > r[2]).at(-1)?.[0]; if (!ult) return null;
  const xs = rs.filter(r => r[0] >= pula(ult, -12) && r[3] > r[2]), inicio = xs[0][0], peso = xs.reduce((s, r) => s + r[4] * r[2], 0), media = xs.reduce((s, r) => s + r[4] * r[3], 0) / peso - 1;
  const ls = xs.map(([d, nome, de, para, u1, c1, u2, c2, u3, c3]) => {const a = u1 / c1, b = u2 / c2, p = (u1 + u2) / (c1 + c2); return {d, nome: nomeProduto(nome), de, para, antes: a * 100, depois: b * 100, agora: c3 ? u3 / c3 * 100 : null, renda: [a * 100 * de, b * 100 * para], z: (b - a) / Math.sqrt(1.5 * p * (1 / c1 + 1 / c2))};});
  const conta = (de, ate) => {let vd = 0, n = 0; for (let d = de; d <= ate; d = pula(d, 1)) {const i = Math.round((Date.parse(d) - Date.parse(o.de)) / 864e5); if (o.dias[i]) {n += o.dias[i][0] + o.dias[i][1]; vd += v.venda[i][0] + v.venda[i][1];}} return n ? vd / n : null;};
  return {inicio, n: xs.length, media, sentiu: ls.filter(l => l.z <= -2.6 && l.depois / l.antes <= .85).sort((a, b) => (a.renda[1] - a.renda[0]) - (b.renda[1] - b.renda[0])), conta: [conta(pula(inicio, -56), pula(inicio, -1)), conta(pula(inicio, 7), pula(inicio, 62))]};
}
/** A mesma semana do ano passado contra o comum de então: quanto a época costuma tirar ou pôr. */
function mesmaSemana(o, de, n = 7) {
  let teve = 0, c = 0, k = 0; for (let i = 0; i < n; i++) {const d = pula(de, i - 364), x = noDia(o, d), y = comum(o, d); if (!x || !y) continue; teve += x[0] + x[1]; c += y[0] + y[1]; k++;} return k < n - 1 || !c ? null : {x: teve / c, de: pula(de, -364), ate: pula(de, n - 1 - 364)};
}

// ── desenho ──
const risco = (xs, pct = 22) => {const W = 84, H = pct, a = Math.min(...xs), b = Math.max(...xs), y = v => 3 + (H - 6) * (1 - (b > a ? (v - a) / (b - a) : .5)), p = xs.map((v, i) => (i / (xs.length - 1) * (W - 6) + 3).toFixed(1) + ',' + y(v).toFixed(1)); return '<svg class="sg-risco" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><polyline points="' + p.join(' ') + '"/><circle cx="' + p.at(-1).split(',')[0] + '" cy="' + p.at(-1).split(',')[1] + '" r="2.6"/></svg>';};
/** Uma coluna por mês ou por dia, uma medida só. Tocar conta a coluna; sem toque, conta a última com valor. clara(i) = leitura incompleta. */
function colunas({id, v, eixo, corte = () => false, clara = () => false, diz, rotulo, nome, sel: escolha, depois = '', altura = 128}) {
  const W = 360, B = 20, T = 22, n = v.length, passo = W / n, mx = Math.max(...v, 1), y = x => T + (altura - T - B) * (1 - x / mx), ult = v.findLastIndex(x => x > 0), sel = E.dica[id] ?? escolha ?? (ult < 0 ? n - 1 : ult), L = Math.min(22, passo * .8);
  const col = v.map((x, i) => x > 0 ? '<rect class="sg-barra"' + (clara(i) ? ' data-clara' : '') + (i === sel ? ' data-sel' : '') + ' x="' + (i * passo + (passo - L) / 2).toFixed(1) + '" y="' + y(x).toFixed(1) + '" width="' + L.toFixed(1) + '" height="' + Math.max(1, altura - B - y(x)).toFixed(1) + '" rx="2"/>' : '').join('') + '<text class="sg-pico" x="' + Math.min(W - 24, Math.max(24, (sel + .5) * passo)).toFixed(1) + '" y="14" text-anchor="middle">' + e(rotulo(v[sel])) + '</text>';
  const base = v.map((_, i) => '<text class="sg-eixo" x="' + ((i + .5) * passo).toFixed(1) + '" y="' + (altura - 6) + '" text-anchor="middle"' + (i === sel ? ' data-sel' : '') + '>' + e(eixo(i)) + '</text>' + (corte(i) && i ? '<line class="sg-grade" x1="' + (i * passo).toFixed(1) + '" x2="' + (i * passo).toFixed(1) + '" y1="' + T + '" y2="' + (altura - 2) + '"/>' : '')).join('');
  const alvo = v.map((_, i) => '<rect class="sg-alvo" data-sg-curva="' + id + '" data-k="' + i + '" x="' + (i * passo).toFixed(1) + '" y="0" width="' + passo.toFixed(2) + '" height="' + altura + '"/>').join('');
  return '<figure class="sg-curva sg-meses"><svg viewBox="0 0 ' + W + ' ' + altura + '" role="img" aria-label="' + e(nome) + '">' + base + col + alvo + '</svg><figcaption><output data-sg-dica="' + id + '">' + e(diz(sel)) + '</output>' + (typeof depois === 'function' ? depois(sel) : depois) + '</figcaption></figure>';
}
const porMes = (id, ms, resto) => colunas({id, eixo: i => nomeMes(ms[i])[0].toUpperCase(), corte: i => ms[i].endsWith('-01'), nome: 'Por mês, de ' + mesAno(ms[0]) + ' a ' + mesAno(ms.at(-1)), ...resto});
const vezes = x => x === null ? '—' : Math.abs(x - 1) < .08 ? 'igual' : x >= 1.9 ? Math.round(x * 10) / 10 === 2 ? 'o dobro' : decimal(x) + ' vezes' : (x > 1 ? '+' : '−') + inteiro(Math.round(Math.abs(x - 1) * 100)) + '%';
const noFundo = o => 'Contas pagas na maquininha, de ' + ddmm(o.de) + '/' + o.de.slice(0, 4) + ' a ' + ddmm(o.ate) + '/' + o.ate.slice(0, 4) + '. Ficam de fora as fechadas no computador do caixa, perto de 1 em cada 10.';

function blocoDatas(o, hoje, v) {
  const viv = umaVez('vividas:' + o.ate, () => datasVividas(o)), prox = umaVez('proximas:' + o.ate + hoje, () => proximasDatas(o, hoje, viv)), jeito = umaVez('jeito:' + o.ate + !!v, () => jeitoDasDatas(viv, o, v)), dia = d => semana(d).slice(0, 3) + ' ' + ddmm(d);
  const faixa = (cs, t) => {const xs = cs.map(c => c.teve[t]), a = Math.min(...xs), b = Math.max(...xs); return a === b ? inteiro(a) : inteiro(a) + ' a ' + inteiro(b);}, com = (c, t) => c ? inteiro(Math.round(c[t])) : '—';
  // A conclusão em uma linha: cada turno contra o comum, pelo meio dos casos.
  const resumo = p => {if (!p.comum || p.casos.length < 2) return ''; const f = [0, 1].map(t => {const c = p.direto ? p.comum[t] : 1, x = mediana(p.casos.map(y => p.direto ? y.teve[t] : y.teve[t] / y.comum[t])) / c; return x >= 1.2 ? 1 : x <= .8 ? -1 : 0;}), T = ['almoço', 'jantar'], d = {1: 'mais cheio', '-1': 'mais vazio', 0: 'igual'}; return f[0] === f[1] ? f[0] ? 'Almoço e jantar mais ' + (f[0] > 0 ? 'cheios' : 'vazios') + ' que o comum.' : 'Parecido com um dia comum.' : f.map((x, t) => (t ? T[t] : 'Almoço') + ' ' + (x ? d[x] : 'parecido')).join(', ') + '.';};
  const umaData = p => {const so1 = p.casos.length === 1, rs = resumo(p); return '<li><div class="sg-data-topo"><b>' + dia(p.d) + '</b><span>' + e(p.nome) + '</span></div>' + (rs ? '<p class="sg-frase">' + rs + '</p>' : '') + (!p.casos.length ? '<p class="sg-sub">Ainda sem data igual na memória.</p>' : p.direto ? '<table class="sg-tabela"><thead><tr><th></th><th>Almoço</th><th>Jantar</th></tr></thead><tbody><tr><th>' + (so1 ? 'No ano passado' : 'Já teve') + '</th><td>' + faixa(p.casos, 0) + '</td><td>' + faixa(p.casos, 1) + '</td></tr><tr><th>' + DIAS[diaSem(p.d)][0].toUpperCase() + DIAS[diaSem(p.d)].slice(1) + ' comum</th><td>' + com(p.comum, 0) + '</td><td>' + com(p.comum, 1) + '</td></tr></tbody></table>' + (so1 ? '' : '<p class="sg-sub">' + p.casos.map(c => ddmm(c.d) + ': ' + c.teve[0] + ' e ' + c.teve[1]).join('; ') + '.' + vendaDela(p) + '</p>') : '<p class="sg-sub">' + e(TIPO_DATA[p.tipo]) + ' costuma ter, contra um dia comum: almoço ' + vezes(mediana(p.casos.map(c => c.teve[0] / c.comum[0]))) + ', jantar ' + vezes(mediana(p.casos.map(c => c.teve[1] / c.comum[1]))) + '.</p>') + '</li>';};
  const vendaDela = p => {const r = v ? p.casos.map(c => vendaNaData(o, v, c.d)).filter(x => x !== null) : []; if (r.length < 2) return ''; const m = mediana(r); return ' A venda do dia ficou ' + (Math.abs(m - 1) < .08 ? 'igual a' : inteiro(Math.round(Math.abs(m - 1) * 100)) + '% ' + (m > 1 ? 'acima de' : 'abaixo de')) + ' ' + (diaSem(p.d) % 6 ? 'uma ' : 'um ') + DIAS[diaSem(p.d)] + ' comum.';};
  const perto = prox.slice(0, 2), resto = prox.slice(2);
  return bloco('Próximas datas', (prox.length ? '<ul class="sg-datas">' + perto.map(umaData).join('') + '</ul>' + (resto.length ? gaveta('mais-datas', 'Ver até ' + ddmm(resto.at(-1).d) + ': ' + e(resto[0].nome), '<ul class="sg-datas">' + resto.map(umaData).join('') + '</ul>') : '') : '<p class="sg-sub">Nenhum feriado nos próximos 45 dias.</p>'), {id: 'datas', sub: 'Mesas pagas em data igual, contra um dia comum. Zero pode ser casa fechada.'})
    + (jeito.length ? bloco('O que cada data costuma fazer', '<table class="sg-tabela sg-jeito"><thead><tr><th></th><th>Almoço</th><th>Jantar</th>' + (v ? '<th>Venda</th>' : '') + '</tr></thead><tbody>' + jeito.map(y => '<tr><th>' + TIPO_DATA[y.tipo] + '<small>' + y.n + ' casos</small></th>' + [...y.x, ...(v ? [y.venda] : [])].map(z => '<td' + (z !== null && z >= 1.2 ? ' data-mais' : z !== null && z <= .8 ? ' data-menos' : '') + '>' + (z !== null && z >= 1.9 ? '+' + inteiro(Math.round((z - 1) * 100)) + '%' : vezes(z)) + '</td>').join('') + '</tr>').join('') + '</tbody></table>', {id: 'jeito', sub: 'Mesas' + (v ? ' por turno e venda do dia,' : '') + ' contra um dia comum da mesma época. Serve para montar a escala e a compra.'}) : '');
}
function blocoMudou(o, hoje) {
  const m = umaVez('mudou:' + o.ate + hoje.slice(0, 7), () => mudouEmUmAno(o, hoje)); if (!m) return ''; const ds = umaVez('dias:' + o.ate + hoje.slice(0, 7), () => diasQueMudaram(o, hoje)), cai = m.todos.filter(x => x.z < 0).slice(0, 4), sobe = m.todos.filter(x => x.z > 0).slice(0, 4), nota = x => x >= 10 ? inteiro(Math.round(x)) : decimal(x);
  const l = x => '<li data-sinal="' + (x.z > 0 ? 'mais' : 'menos') + '"><div><b>' + e(x.nome) + '</b>' + risco(x.serie) + '</div><p>De cada 100 contas, ' + nota(x.antes) + ' pediam; agora, <strong>' + nota(x.agora) + '</strong>.' + (x.chave && E.combinados?.pode && x.z < 0 ? ' <a href="' + e(irPara('equipe', {combinar: GRUPO_MEDE[x.chave]})) + '">Fazer um combinado</a>' : '') + '</p></li>', grupo = (t, xs) => xs.length ? '<h4>' + t + '</h4><ul class="sg-mudou">' + xs.map(l).join('') + '</ul>' : '';
  const dia = ds.length ? '<h4>Dia da semana</h4><ul class="sg-linhas-soltas">' + ds.slice(0, 3).map(d => '<li><b>' + (d.t ? 'Jantar' : 'Almoço') + ' de ' + DIAS[d.w] + ':</b> de ' + inteiro(Math.round(d.antes)) + ' para ' + inteiro(Math.round(d.agora)) + ' mesas.</li>').join('') + '</ul>' : '';
  return bloco('O que mudou em um ano', grupo('Caiu', cai) + grupo('Subiu', sobe) + dia + (cai.length + sobe.length + ds.length ? '' : '<p class="sg-sub">Nada mudou além do que é oscilação normal.</p>'), {id: 'mudou', sub: e(nomeMes(m.meses[0])[0].toUpperCase() + nomeMes(m.meses[0]).slice(1) + ' a ' + mesAno(m.meses[2])) + ' contra os mesmos meses do ano antes. Só aparece o que não cabe no acaso.'});
}
function blocoVendaDoMes(o, v, hoje) {
  const fs = fechados(o, hoje); if (fs.length < 4) return ''; const val = !!v, pos = fs.map(m => o.meses.indexOf(m)), abertos = m => {let n = 0, c = 0, r = 0; for (let d = m + '-01'; d.startsWith(m); d = pula(d, 1)) {const i = Math.round((Date.parse(d) - Date.parse(o.de)) / 864e5), x = o.dias[i]; if (x && x[0] + x[1] >= 5) {n++; c += x[0] + x[1]; if (val) r += v.venda[i][0] + v.venda[i][1];}} return n ? (val ? r : c) / n : 0;}, xs = fs.map(abertos), k = fs.length - 1, a = fs.indexOf(anoAntes(fs[k])), q = x => val ? dinheiro(Math.round(x / 100) * 100, 0) : inteiro(Math.round(x)) + ' mesas';
  const p = a >= 0 ? Math.round((xs[k] / xs[a] - 1) * 100) : null, nm = nomeMes(fs[k]);
  return bloco((val ? 'Venda' : 'Mesas') + ' por dia, mês a mês', '<p class="sg-frase"><b>' + nm[0].toUpperCase() + nm.slice(1) + '</b> fez ' + q(xs[k]) + ' por dia aberto' + (p === null ? '' : p === 0 ? ', igual a ' + e(mesAno(fs[a])) : ', ' + Math.abs(p) + '% ' + (p > 0 ? 'acima' : 'abaixo') + ' de ' + e(mesAno(fs[a]))) + '.</p>' + porMes('meses', fs, {v: xs, rotulo: x => val ? decimal(x / 1000) + ' mil' : inteiro(Math.round(x)), diz: i => mesAno(fs[i])[0].toUpperCase() + mesAno(fs[i]).slice(1) + ': ' + q(xs[i]) + ' por dia.'}), {id: 'venda-mes', sub: val ? 'Sem o serviço. Toque no mês.' : 'Toque no mês.'});
}
function blocoPreco(o, v) {
  const r = umaVez('preco:' + o.ate, () => rodadaDePreco(o, v)); if (!r) return ''; const q = x => x >= 10 ? inteiro(Math.round(x)) : decimal(x), p = (a, b) => inteiro(Math.round(Math.abs(b / a - 1) * 100));
  const sub = r.conta[0] && r.conta[1] ? r.conta[1] / r.conta[0] - 1 : null;
  return bloco('Depois do reajuste de ' + ddmm(r.inicio), '<p class="sg-frase">' + plural(r.n, 'produto subiu', 'produtos subiram') + ', ' + decimal(r.media * 100) + '% em média.' + (sub === null ? '' : ' A conta média ' + (Math.abs(sub) < .005 ? 'ficou igual' : (sub > 0 ? 'subiu ' : 'caiu ') + decimal(Math.abs(sub) * 100) + '%') + ': ' + dinheiro(r.conta[0], 0) + ' para ' + dinheiro(r.conta[1], 0) + '.') + '</p>'
    + (r.sentiu.length ? '<h4>Saiu menos depois de subir</h4><ul class="sg-preco">' + r.sentiu.slice(0, 5).map(l => '<li><div><b>' + e(l.nome) + '</b><strong>−' + p(l.antes, l.depois) + '%</strong></div><p>' + dinheiro(l.de, 0) + ' para ' + dinheiro(l.para, 0) + '. De ' + q(l.antes) + ' para ' + q(l.depois) + ' unidades a cada 100 contas' + (l.agora === null ? '' : '; hoje, ' + q(l.agora)) + '. A venda dele foi de ' + dinheiro(l.renda[0], 0) + ' para ' + dinheiro(l.renda[1], 0) + ' a cada 100 contas.</p></li>').join('') + '</ul>' : '<p class="sg-sub">Nenhum deles passou a sair menos de forma clara.</p>')
    + (r.n > r.sentiu.length && r.sentiu.length ? '<p class="sg-sub">' + (r.n - r.sentiu.length === 1 ? 'O outro não sentiu' : 'Os outros ' + inteiro(r.n - r.sentiu.length) + ' não sentiram') + ' de forma clara.</p>' : ''), {id: 'preco', sub: 'Oito semanas antes contra oito depois. Mostra o que aconteceu junto com o preço; outras coisas também mudam a saída.'});
}
function telaMeses(hoje) {
  pedirAno(); pedirCombinados(); const a = E.ano, topo = (t, s) => '<div class="sg-topo"><h2>' + t + '</h2><p class="sg-sub">' + s + '</p></div>';
  if (!a) return topo(E.falha.has('ano') ? 'Não consegui ler os meses' : 'Lendo os meses…', E.falha.has('ano') ? 'Tento de novo em instantes.' : ''); if (!a.tem) return topo('Os meses ainda não chegaram', 'O caixa entrega essa parte uma vez por dia, de manhã.');
  const o = a.operacao, v = a.ve_valores ? a.valores : null; return topo('O que os meses mostram', e(plural(o.contas.reduce((s, x) => s + x, 0), 'conta', 'contas')) + ' desde ' + e(mesAno(o.meses[0])) + '. No dia a dia isto não aparece.') + blocoDatas(o, hoje, v) + blocoImpressoras(o) + blocoMudou(o, hoje) + blocoVendaDoMes(o, v, hoje) + (v ? blocoPreco(o, v) : '') + '<p class="sg-nota">' + e(noFundo(o)) + '</p>';
}

// ── descontos, mês a mês (só na Gestão) ──
const DADO = ['De graça', 'Pela metade', 'Outros'];
/** Desconto por mês fechado, o que mudou contra o ano antes e o maior mês. d = [de graça R$, contas, metade R$, contas, outros R$, contas]. */
function descontoDosMeses(o, v, hoje) {
  const fs = fechados(o, hoje).filter(m => m >= '2025-07'); if (fs.length < 3) return null; const ls = fs.map(m => {const i = o.meses.indexOf(m), d = v.descontos[i]; return {m, d, total: reais(d[0] + d[2] + d[4]), contas: o.contas[i], bruto: v.bruto[i], mais: v.maisDado[i]};}), u = ls.at(-1), a = ls.find(l => l.m === anoAntes(u.m)) ?? null, maior = ls.every(l => l === u || l.total < u.total);
  const cresceu = !a ? [] : [1, 3].map(k => {const p = (u.d[k] + a.d[k]) / (u.contas + a.contas), z = (u.d[k] / u.contas - a.d[k] / a.contas) / Math.sqrt(1.3 * p * (1 - p) * (1 / u.contas + 1 / a.contas)); return {tipo: DADO[(k - 1) / 2], antes: a.d[k], agora: u.d[k], z};}).filter(x => Math.abs(x.z) >= 2.6);
  return {ls, u, a, maior, cresceu};
}
const indice = (o, d) => Math.round((Date.parse(d) - Date.parse(o.de)) / 864e5);
/** Dias que o controle não tem e a memória das maquininhas tem: valor e número de contas, sem o motivo. */
function soMaquininhas(v, de, ate) {
  const o = E.ano?.tem ? E.ano.operacao : null, x = E.ano?.valores, out = []; if (!o || !x?.dado) return out; const tem = new Set(v.dias.map(d => d.dia));
  for (let d = de > o.de ? de : o.de; d <= ate && d <= o.ate; d = pula(d, 1)) if (!tem.has(d)) {const i = indice(o, d), [valor, n] = x.dado[i], venda = x.venda[i][0] + x.venda[i][1]; out.push({dia: d, valor, n, pedido: venda + valor});}
  return out;
}
/** Nos dias com as duas leituras, quanto do desconto da casa estava nas maquininhas. O resto é conta fechada no computador do caixa. */
function parteDasMaquininhas(v) {
  const o = E.ano?.tem ? E.ano.operacao : null, x = E.ano?.valores; if (!o || !x?.dado) return null; let a = 0, b = 0; const ds = v.dias.filter(d => d.completo === 1 && d.dia >= o.de && d.dia <= o.ate && d.operacao.contas.length);
  for (const d of ds) {a += x.dado[indice(o, d.dia)][0]; b += contasComDesconto(d.gestao).reduce((s, c) => s + c.valor, 0);} return ds.length >= 3 && b > 0 ? {parte: Math.min(1, a / b), de: ds[0].dia, ate: ds.at(-1).dia} : null;
}
function blocoDescontoMeses(hoje, v, qualMes) {
  pedirAno(); const t = E.ano; if (!t?.tem || !t.valores) return ''; const r = umaVez('desc:' + t.operacao.ate + hoje.slice(0, 7), () => descontoDosMeses(t.operacao, t.valores, hoje)); if (!r) return ''; const {ls, u, a, maior, cresceu} = r, qual = ls.findIndex(l => l.m === qualMes), pt = parteDasMaquininhas(v), nm = nomeMes(u.m), pct = l => decimal(l.total / l.bruto * 100) + '%';
  // Dentro de um mês, o gráfico serve para pular para outro; a frase do último mês repetiria o assunto com outro total.
  return bloco(qualMes ? 'Outros meses' : 'Mês a mês', (qualMes ? '' : '<p class="sg-frase"><b>' + nm[0].toUpperCase() + nm.slice(1) + '</b> teve ' + dinheiro(u.total, 0) + ' em descontos, ' + pct(u) + ' do que foi pedido' + (maior ? '. É o maior mês desde ' + e(mesAno(ls[0].m)) : a ? '; em ' + e(mesAno(a.m)) + ', ' + dinheiro(a.total, 0) : '') + '.</p>'
    + cresceu.map(c => '<p class="sg-frase"><b>' + c.tipo + ':</b> ' + plural(c.agora, 'conta', 'contas') + ' em ' + nm + ', ' + inteiro(c.antes) + ' um ano antes.</p>').join(''))
    + porMes('desc', ls.map(l => l.m), {v: ls.map(l => l.total), ...(qual >= 0 ? {sel: qual} : {}), depois: i => i === qual ? '' : '<a class="sg-abre" href="' + e(irPara('resultados', {ver: 'descontos', de: ls[i].m + '-01', ate: fimDoMes(ls[i].m)})) + '">Ver ' + e(nomeMes(ls[i].m)) + ' dia a dia</a>', rotulo: x => decimal(x / 1000) + ' mil', diz: i => {const l = ls[i], x = mesAno(l.m); return x[0].toUpperCase() + x.slice(1) + ': ' + dinheiro(l.total, 0) + ' (' + pct(l) + '). De graça ' + dinheiro(l.d[0], 0) + ', pela metade ' + dinheiro(l.d[2], 0) + ', outros ' + dinheiro(l.d[4], 0) + '.' + (l.mais.length ? ' O que mais saiu: ' + juntar(l.mais.slice(0, 3).map(x => nomeProduto(x[0]).toLowerCase())) + '.' : '');}}), {id: 'desc-meses', sub: 'Só as contas pagas nas maquininhas.' + (pt ? ' De ' + ddmm(pt.de) + ' a ' + ddmm(pt.ate) + ', elas tinham ' + inteiro(Math.round(pt.parte * 100)) + '% do desconto da casa: o total de cada mês é maior.' : '') + ' Toque no mês.'});
}
const menorDia = (a, b) => a < b ? a : b;
/** Uma coluna por dia do período. Dia que só as maquininhas sabem aparece mais claro: não dá para comparar com o dia inteiro. */
function diasDeDesconto(v, de, ate, contas, antes) {
  const cheios = new Map(v.dias.map(d => [d.dia, [0, 0]])), so = new Map(antes.map(x => [x.dia, x])), ds = []; for (const c of contas) {const x = cheios.get(c.dia); x[0] = reais(x[0] + c.valor); x[1]++;} for (let d = de; d <= ate; d = pula(d, 1)) ds.push(d); if (ds.length < 4) return '';
  const n = d => cheios.get(d) ?? (so.has(d) ? [so.get(d).valor, so.get(d).n] : null), mistura = antes.length && v.dias.length;
  return colunas({id: 'dias', v: ds.map(d => n(d)?.[0] ?? 0), clara: i => !cheios.has(ds[i]), eixo: i => ds.length <= 12 || diaSem(ds[i]) === 1 ? String(Number(ds[i].slice(8))) : '', corte: i => ds.length > 12 && diaSem(ds[i]) === 1, nome: 'Desconto por dia, de ' + ddmm(ds[0]) + ' a ' + ddmm(ds.at(-1)), rotulo: x => inteiro(Math.round(x)),
    diz: i => {const d = ds[i], x = n(d); return semana(d)[0].toUpperCase() + semana(d).slice(1) + ', ' + ddmm(d) + ': ' + (x ? x[1] ? dinheiro(x[0]) + ' em ' + plural(x[1], 'conta', 'contas') + (cheios.has(d) ? '' : ', só nas maquininhas') : 'nenhum desconto' : 'sem leitura') + '.';}, depois: mistura ? '<span class="sg-chave">casa toda</span><span class="sg-chave" data-clara>só maquininhas</span>' : ''});
}
