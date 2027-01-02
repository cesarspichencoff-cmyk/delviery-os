// ── decidir: onde sentar, o que fazer agora, o que oferecer ────────────────────────────────────────────────────────
const PREMIAM = new Set(['dr', 'sa', 'vi', 'ce', 'de']), PESSOAS = [[2, '1 ou 2'], [3, '3'], [4, '4'], [5, '5'], [6, '6'], [8, '7 +']];
const lugares = () => E.ritmo?.length >= 14 ? umaVez('lugares:' + E.ritmo.at(-1).d + E.ritmo.length, () => lugaresDasMesas(E.ritmo)) : null;
/** Chegou gente: toca no número de pessoas e ele diz a mesa. Junta tamanho da mesa, praça e quem está mais leve. Quem decide é quem está na porta. */
function chegouGente(c, agora) {
  const lugar = lugares(); if (!lugar) return '';
  const pes = Number(E.escolha.chegou || 0), botoes = '<div class="sg-seg sg-chegou" role="group" aria-label="Quantas pessoas chegaram">' + PESSOAS.map(([v, r]) => '<button type="button" data-sg-escolha="chegou:' + (v === pes ? '' : v) + '" aria-pressed="' + (v === pes) + '">' + r + '</button>').join('') + '</div>';
  let r = ''; if (pes) {
    const com = new Set(c.mesas.map(x => x.n)), livres = MAPA.mesas.filter(m => !com.has(m.n)).map(m => ({...m, praca: pracaDaMesa(m.n)})), mesas = livres.filter(m => m.tipo === 'mesa'), dono = new Map(pracasAgora(c, agora).filter(p => p.quem.length).map(p => [p.nome, p.quem[0][0]])), carga = new Map(cargaDosGarcons(c, agora).map(y => [y.cod, y.pessoas]));
    const s = ondeSentar(pes, mesas, lugar, dono, carga), na = m => (m.praca === 'Varanda' ? 'na Varanda' : 'na ' + m.praca) + (m.quem ? ', com ' + e(quem(m.quem)) : ''), ir = m => '<a href="' + e(irPara('mesa', {mesa: m.n})) + '">mesa ' + m.n + '</a>';
    if (s) {
      const q = s.mesa.quem, tem = q ? carga.get(q) ?? 0 : null, mais = Math.max(0, ...carga.values()), razao = tem === null ? '' : tem === 0 ? e(quem(q)) + ' está sem mesa agora. ' : mais > tem ? e(quem(q)) + ' está com ' + plural(tem, 'pessoa', 'pessoas') + '; o mais cheio, com ' + inteiro(mais) + '. ' : '';
      r = '<div class="sg-resposta"><p><b>Mesa ' + s.mesa.n + '</b> ' + na(s.mesa) + '</p><p class="sg-sub">' + razao + (s.outra ? 'Outra opção: ' + ir(s.outra) + ', ' + na(s.outra) + '. ' : '') + (pes === 2 && livres.length > mesas.length ? 'No balcão, ' + plural(livres.length - mesas.length, 'lugar livre', 'lugares livres') + '.' : '') + '</p></div>';
    } else {
      const j = juntarMesas(pes, mesas, lugar), t0 = minutoDe(agora, c.dia), sai = c.mesas.filter(x => x.marcos && (lugar.get(x.n) ?? 2) >= pes).map(x => ({n: x.n, ...(chanceDeSair(estadoDaMesa(x, c, agora, t0), E.memoria ??= memoriaDaCasa(E.ritmo)) ?? {})})).filter(x => x.em30 > 0).sort((a, b) => b.em30 - a.em30 || b.em15 - a.em15)[0];
      r = '<div class="sg-resposta"><p><b>Nenhuma mesa livre para ' + (pes === 8 ? 'esse grupo' : pes) + '</b></p><p class="sg-sub">' + (j ? 'Dá para juntar a ' + j[0] + ' e a ' + j[1] + ', que estão livres e encostadas. ' : '') + (sai ? 'Das que servem, a ' + ir(sai) + ' deve ser a primeira a sair: ' + inteiro(sai.em30 * 100) + ' de cada 100 mesas assim pagam em até 30 minutos.' : '') + '</p></div>';
    }
  }
  return '<section class="sg-bloco sg-porta" data-sg-chegou><h3>Chegou gente?</h3>' + botoes + r + '</section>';
}
/** O que a conta das que vão sair precisa saber de uma mesa aberta. */
function estadoDaMesa(x, c, agora, t0) {
  const desde = f => {const y = x.lanc.find(l => f.test(l[3])); return y ? Math.max(0, t0 - y[1]) : null;};
  return {n: x.n, pes: x.pessoas ?? 2, ha: (agora - x.abriu) / 60000, turno: turnoDoMin(minutoDe(x.abriu, c.dia)), parado: x.marcos.ultimo ?? 0, conta: x.marcos.conta, sob: desde(/s/), cafe: desde(/c/)};
}

// Uma lista só do que fazer: primeiro o que está esperando, depois o que dá para oferecer.
// Medido na casa: quase todo drinque do jantar sai no primeiro pedido, e depois de uns minutos pouca mesa ainda pede.
const ULTIMA_CHAMADA = [3, 10], FAZ = {conta: m => 'receber a conta: pedida ' + faz(m), primeiro: m => 'anotar o primeiro pedido: aberta ' + faz(m), silencio: m => 'passar na mesa: sem pedir ' + faz(m)};
function ultimaBebida(c, x) {
  if (!c.cx || !x.rc) return null; const fam = new Map(c.cx.operacao.produtos.map(p => [p[0], p])), b = c.cx.operacao.pedidos.filter(p => p[0] === x.rc && PREMIAM.has(fam.get(p[2])?.[5])).sort((a, b) => a[1] - b[1]).at(-1);
  return b ? nomeProduto(fam.get(b[2])[1]) : null;
}
function tarefas(c, agora) {
  const olhar = paraOlhar(c, agora).map(({x, s}) => ({x, tipo: s.tipo, diz: FAZ[s.tipo](s.min)})), min = minutoDe(agora, c.dia), bebe = turnoDoMin(min) === 'j' || diaSem(c.dia) % 6 === 0, oferta = [], espera = new Set(pedidosSemSair(c.cx, c.mesas.map(x => x.n), agora).flatMap(x => x.linhas.map(l => l.mesa)));
  // Mesa com pedido que não saiu na impressora ainda está esperando prato: não é hora de oferecer nada.
  for (const x of c.mesas) if (x.marcos && !espera.has(x.n)) {
    const k = x.marcos, prim = min - x.lanc[0][1], h = horaDePassar(k);
    if (bebe && k.conta === null && k.bebida === null && prim >= ULTIMA_CHAMADA[0] && prim <= ULTIMA_CHAMADA[1]) oferta.push({x, tipo: 'drinque', diz: 'oferecer drinque: primeiro pedido ' + faz(prim), ordem: -1e3 - prim});
    else if (h?.tipo === 'bebida') {const b = ultimaBebida(c, x); oferta.push({x, tipo: 'bebida', diz: (b ? 'repetir ' + b + ': última bebida ' : 'oferecer outra bebida: a última ') + faz(h.min), ordem: -(x.pessoas ?? 0) - h.min / 1e3});}
    else if (h) oferta.push({x, tipo: 'sobremesa', diz: 'oferecer sobremesa: último prato ' + faz(h.min), ordem: -(x.pessoas ?? 0) - h.min / 1e3});
  }
  return [...olhar, ...oferta.sort((a, b) => a.ordem - b.ordem)];
}
function fazerAgora(c, agora) {
  const ts = tarefas(c, agora), linha = t => '<li data-tipo="' + t.tipo + '"><a href="' + e(irPara('mesa', {mesa: t.x.n})) + '"><b>Mesa ' + t.x.n + '</b><span>' + e(t.diz) + (t.x.quem ? '<small>' + e(quem(t.x.quem)) + '</small>' : '') + '</span></a></li>', turno = turnoDoMin(minutoDe(agora, c.dia)), tem = k => ts.some(t => t.tipo === k), m = E.ofertas?.[turno];
  const dica = [tem('drinque') && m?.dr?.length ? 'Drinque mais pedido no ' + TURNO[turno] + ': ' + e(nomeProduto(m.dr[0][0])) : '', tem('sobremesa') && m?.so?.length ? 'Sobremesa mais pedida no ' + TURNO[turno] + ': ' + e(nomeProduto(m.so[0][0])) : ''].filter(Boolean);
  return '<section class="sg-bloco sg-olhar sg-fazer" data-sg-fazer><h3>Fazer agora</h3>' + (ts.length ? '<ul>' + ts.slice(0, 4).map(linha).join('') + '</ul>' + (ts.length > 4 ? gaveta('mais-fazer', 'Mais ' + plural(ts.length - 4, 'mesa', 'mesas'), '<ul>' + ts.slice(4).map(linha).join('') + '</ul>') : '') + (dica.length ? '<p class="sg-sub">' + dica.join('. ') + '.</p>' : '') : '<p class="sg-sub">Nenhuma mesa esperando nada agora.</p>') + '</section>';
}

// ── onde está o dinheiro ───────────────────────────────────────────────────────────────────────────────────────────
const ALAVANCA = {bebida: ['Bebida', 'pedem'], sobremesa: ['Sobremesa', 'pedem'], rodada: ['Segunda rodada', 'repetem a bebida']};
/** R$ por mesa que pede, por turno, pelos dias em que o caixa guardou o valor de cada família. */
function valorPorMesa(hoje) {
  const de = pula(hoje, -28), ate = pula(hoje, -1); pedirPremio(de, ate); const v = E.premio.get(de + ':' + ate); if (!v || !E.ritmo) return null;
  const dias = new Map(E.ritmo.map(x => [x.d, x.t])), r = {}; for (const t of ['a', 'j']) {
    let b = 0, s = 0, nb = 0, ns = 0, nr = 0; for (const d of v.dias) {const ms = dias.get(d.dia)?.filter(m => turnoDoMin(m[2]) === t); if (!ms || !d.familias) continue; for (const [f, tt, , val] of d.familias) if (tt === t) {if (PREMIAM.has(f)) b += val; if (f === 'so') s += val;} nb += ms.filter(m => m[6].length).length; ns += ms.filter(m => m[7] !== null).length; nr += ms.reduce((z, m) => z + m[6].length, 0);}
    r[t] = {bebida: nb >= 20 ? b / nb : null, sobremesa: ns >= 10 ? s / ns : null, rodada: nr >= 20 ? b / nr : null};
  }
  return r;
}
function dinheiroNaMesa(hoje) {
  const dias = E.ritmo ?? []; if (dias.length < 14) return ''; const valor = valorPorMesa(hoje); if (!valor) return '';
  const ls = ondeEstaODinheiro(dias, valor).filter(l => l.mes >= 300), mx = Math.max(1, ...ls.map(l => l.mes)), h = horaDoDrinque(dias, 'j'); if (!ls.length) return '';
  const semana7 = l => {const m = mudou(dias, l.k, l.t); return m?.certo ? '; nos últimos 7 dias, ' + inteiro(m.agora * 100) : '';};
  return bloco('Onde está o dinheiro', '<ul class="sg-barras sg-barras-valor sg-alavancas">' + ls.map(l => '<li><span>' + ALAVANCA[l.k][0] + ' no ' + TURNO[l.t] + '</span><i style="--v:' + (l.mes / mx * 100).toFixed(0) + '%"></i><b>' + dinheiro(Math.round(l.mes / 100) * 100, 0) + '</b><small>' + inteiro(l.taxa * 100) + ' de cada 100 mesas ' + ALAVANCA[l.k][1] + semana7(l) + '</small></li>').join('') + '</ul>'
    + (h ? '<p class="sg-frase sg-achado">Drinque se vende na chegada: ' + inteiro(h.primeiro * 100) + ' de cada 100 saem no primeiro pedido. Mesa do jantar que passa de 5 minutos sem drinque, só ' + inteiro(h.depois * 100) + ' de cada 100 ainda pedem.</p>' : '') + (E.combinados?.pode ? '<p class="sg-sub">Para mexer em um deles, <a href="' + e(irPara('equipe', {combinar: ls[0].k})) + '">faça um combinado com a equipe</a>.</p>' : ''), {id: 'dinheiro', sub: 'Por mês, se 1 em cada 10 mesas que hoje não pedem passasse a pedir. Bebida é drinque, saquê, vinho, cerveja ou dose.'});
}

// ── a escala contra o movimento ────────────────────────────────────────────────────────────────────────────────────
function escalaXMovimento(agora) {
  if (!E.veValores || !(E.ritmo?.length >= 21)) return ''; pedirAno(); const hoje = diaDe(agora), de = pula(hoje, 1), ate = pula(hoje, 7); pedirEscala(de, ate); const v = E.escalas.get(de + ':' + ate); if (!v) return '';
  const ds = v.dias.filter(x => x.gente.length).map(x => ({d: x.dia, gente: x.gente, r: umaVez('escala:' + x.dia + E.ritmo.length + JSON.stringify(x.gente).length, () => escalaNoDia(E.ritmo, x.gente, x.dia))})).filter(x => x.r); if (ds.length < 3) return '';
  const QUANDO = {almoco: 'no almoço', jantar: 'no jantar', fim: 'no fim da noite'}, todos = ds.flatMap(x => ['almoco', 'jantar', 'fim'].filter(k => x.r[k]).map(k => ({d: x.d, k, ...x.r[k]}))), tip = meio(todos.filter(x => x.k !== 'fim').map(x => x.r)), aperta = [...todos].sort((a, b) => b.r - a.r)[0], folga = todos.filter(x => x.k !== 'fim').sort((a, b) => a.r - b.r)[0];
  const gente = x => (x.g ? plural(x.g, 'garçom', 'garçons') : 'nenhum garçom') + (x.c ? ' e ' + plural(x.c, 'cumim', 'cumins') : ''), cel = x => !x ? '<td>—</td>' : '<td' + (x.r >= tip * 1.3 ? ' data-aperta' : x.r <= tip * .7 ? ' data-folga' : '') + '>' + (Number.isFinite(x.r) ? decimal(x.r) : 'ninguém') + '<small>' + inteiro(x.p) + ' p, ' + inteiro(x.g) + ' g</small></td>';
  const ep = E.ano?.tem ? mesmaSemana(E.ano.operacao, de) : null, epoca = ep && Math.abs(ep.x - 1) >= .08 ? '<p class="sg-frase"><b>A época:</b> em ' + e(ep.de.slice(0, 4)) + ', esta mesma semana teve ' + inteiro(Math.round(Math.abs(ep.x - 1) * 100)) + '% ' + (ep.x > 1 ? 'mais' : 'menos') + ' mesas que as semanas de antes.</p>' : '';
  return bloco('Escala contra o movimento', '<p class="sg-frase"><b>Mais apertado:</b> ' + e(semana(aperta.d)) + ', ' + ddmm(aperta.d) + ', às ' + hm(aperta.m) + '. Costuma ter ' + inteiro(aperta.p) + ' pessoas e a escala tem ' + gente(aperta) + '.</p>' + (folga.r <= tip * .7 ? '<p class="sg-frase"><b>Mais folgado:</b> ' + e(semana(folga.d)) + ', ' + ddmm(folga.d) + ', ' + QUANDO[folga.k] + ': ' + inteiro(folga.p) + ' pessoas para ' + gente(folga) + '.</p>' : '') + epoca
    + '<table class="sg-tabela sg-escala"><thead><tr><th></th><th>Almoço</th><th>Jantar</th><th>Após 23h</th></tr></thead><tbody>' + ds.map(x => '<tr><th>' + e(semana(x.d).slice(0, 3)) + ' ' + ddmm(x.d) + marcaDaData(x.d) + '</th>' + cel(x.r.almoco) + cel(x.r.jantar) + cel(x.r.fim) + '</tr>').join('') + '</tbody></table><p class="sg-sub">Pessoas por garçom na hora mais apertada (p = pessoas, g = garçons, contando responsável). O movimento é o meio dos últimos cinco dias iguais na semana' + (ds[0].d.slice(5, 7) === '01' && !E.ritmo.some(x => x.d.slice(5, 7) === '01') ? ', ainda sem nenhum dia de janeiro' : '') + '.</p>', {id: 'escala-mov'});
}

// ── o filme do dia ─────────────────────────────────────────────────────────────────────────────────────────────────
/** Refaz o salão em qualquer minuto do dia, com quem atendia cada mesa. Serve para conversar sobre a noite vendo, não lembrando. */
function filme(x) {
  const op = x.operacao, fis = op.contas.filter(c => c[1] < MESA_SEM_LUGAR && c[3] !== null); if (fis.length < 5) return '';
  const ini = Math.floor(Math.min(...fis.map(c => c[3])) / 5) * 5, fim = Math.ceil(Math.max(...fis.map(c => c[5] ?? 0), ...op.abertas.map(() => minutoDe(x.capturado, x.dia))) / 5) * 5, F = E.filme?.dia === x.dia ? E.filme : E.filme = {dia: x.dia, m: x.resumo.pico?.[1] ?? ini, toca: false};
  F.ini = ini; F.fim = fim; F.m = Math.min(fim, Math.max(ini, F.m));
  return '<section class="sg-bloco sg-filme" data-sg-filme><h3>O filme do dia</h3><div class="sg-filme-barra"><button type="button" data-sg-tocar aria-label="' + (F.toca ? 'Pausar' : 'Tocar o dia') + '" data-toca="' + (F.toca ? 1 : 0) + '"></button><input type="range" data-sg-minuto min="' + ini + '" max="' + fim + '" step="5" value="' + F.m + '" aria-label="Hora do dia" aria-valuetext="' + hm(F.m) + '"></div><div data-sg-quadro>' + quadro(x) + '</div></section>';
}
function quadro(x) {
  const t0 = Date.parse(x.dia + 'T00:00:00-03:00'), t = m => m === null ? null : t0 + m * 60000, agora = t(E.filme.m), mesas = mesasNoMinuto(x.operacao, E.filme.m, quemAtende).map(([n, pessoas, ab, pede, ult, itens, q]) => ({n, pessoas, abriu: t(ab), conta: t(pede), ultimo: t(ult), itens, quem: q || null, lanc: []})), por = new Map(); for (const y of mesas) if (y.quem) por.set(y.quem, (por.get(y.quem) ?? 0) + y.pessoas);
  const nomes = [...por].sort((a, b) => b[1] - a[1]).map(([c, p]) => e(quem(c)) + ' ' + inteiro(p));
  return '<p class="sg-filme-hora"><b>' + hm(E.filme.m) + '</b> ' + plural(mesas.length, 'mesa', 'mesas') + ', ' + plural(mesas.reduce((s, y) => s + y.pessoas, 0), 'pessoa', 'pessoas') + '</p><p class="sg-sub sg-filme-quem">' + (nomes.length ? 'Pessoas com cada um: ' + nomes.join(', ') + '.' : mesas.length ? 'Neste dia a leitura não guardava quem lançou.' : 'Ninguém na casa.') + '</p>' + desenhoDaPlanta({mesas}, agora, {porQuem: nomes.length > 0, toque: false});
}
/** Troca só o quadro, sem refazer a tela inteira: assim roda liso no celular. */
function mostrarQuadro() {
  const s = document.querySelector('[data-sg-filme]'), x = E.filme && E.dias.get(E.filme.dia); if (!s || !x?.operacao) {if (E.filme) E.filme.toca = false; return;}
  const t = document.createElement('template'); t.innerHTML = '<div data-sg-quadro>' + quadro(x) + '</div>'; reconciliar(s.querySelector('[data-sg-quadro]'), t.content.firstElementChild);
  const i = s.querySelector('[data-sg-minuto]'), b = s.querySelector('[data-sg-tocar]'); i.value = E.filme.m; i.setAttribute('aria-valuetext', hm(E.filme.m)); b.dataset.toca = E.filme.toca ? 1 : 0; b.setAttribute('aria-label', E.filme.toca ? 'Pausar' : 'Tocar o dia');
}
function tocarFilme() {
  const F = E.filme; if (!F) return; F.toca = !F.toca; if (F.toca && F.m >= F.fim) F.m = F.ini; mostrarQuadro();
  const anda = () => {if (!E.filme?.toca || E.filme !== F || !document.querySelector('[data-sg-filme]')) {F.toca = false; return;} F.m = Math.min(F.fim, F.m + 5); if (F.m >= F.fim) F.toca = false; mostrarQuadro(); if (F.toca) setTimeout(anda, 170);}; if (F.toca) setTimeout(anda, 170);
}
