// ── o calendário da casa ── datas que mudam o salão, em São Paulo. O efeito de cada uma não é palpite: sai das contas que a casa já fechou.
const pascoa = a => {const g = a % 19, c = Math.floor(a / 100), d = Math.floor(c / 4), e1 = c % 4, f = Math.floor((c + 8) / 25), h = (19 * g + c - d - Math.floor((c - f + 1) / 3) + 15) % 30, b = a % 100, l = (32 + 2 * e1 + 2 * Math.floor(b / 4) - h - b % 4) % 7, m = Math.floor((g + 11 * h + 22 * l) / 451), x = h + l - 7 * m + 114; return a + '-' + String(Math.floor(x / 31)).padStart(2, '0') + '-' + String(x % 31 + 1).padStart(2, '0');};
const domingo = (a, mes, n) => {const p = a + '-' + mes + '-01'; return pula(p, (7 - diaSem(p)) % 7 + 7 * (n - 1));};
const TIPO_DATA = {seg: 'Feriado na segunda', meio: 'Feriado de terça a quinta', sex: 'Feriado na sexta', fds: 'Feriado no fim de semana', vespera: 'Véspera de feriado', emenda: 'Sexta de emenda', emendaSeg: 'Segunda de emenda', familia: 'Páscoa, Mães e Pais', namorados: 'Dia dos Namorados', carnaval: 'Carnaval', fim: 'Virada do ano'};
const ANOS = new Map();
/** As datas de um ano: dia → {nome, tipo}. Uma data tem um tipo só; feriado vence véspera, e a virada do ano vence tudo. */
function datasDoAno(a) {
  if (ANOS.has(a)) return ANOS.get(a);
  const p = pascoa(a), m = new Map(), feriados = [[a + '-01-25', 'Aniversário de São Paulo'], [pula(p, -2), 'Sexta-feira Santa'], [a + '-04-21', 'Tiradentes'], [a + '-05-01', 'Dia do Trabalho'], [pula(p, 60), 'Corpus Christi'], [a + '-07-09', '9 de Julho'], [a + '-09-07', 'Independência'], [a + '-10-12', 'Nossa Senhora Aparecida'], [a + '-11-02', 'Finados'], [a + '-11-15', 'Proclamação da República'], [a + '-11-20', 'Consciência Negra']], so = new Set(feriados.map(f => f[0]));
  for (let d = a + '-01-01'; d <= a + '-01-04'; d = pula(d, 1)) m.set(d, {nome: 'Começo do ano', tipo: 'fim'}); for (let d = a + '-12-22'; d <= a + '-12-31'; d = pula(d, 1)) m.set(d, {nome: 'Fim de ano', tipo: 'fim'});
  for (let k = -50; k <= -46; k++) m.set(pula(p, k), {nome: k === -46 ? 'Quarta de Cinzas' : 'Carnaval', tipo: 'carnaval'});
  m.set(p, {nome: 'Páscoa', tipo: 'familia'}); m.set(domingo(a, '05', 2), {nome: 'Dia das Mães', tipo: 'familia'}); m.set(domingo(a, '08', 2), {nome: 'Dia dos Pais', tipo: 'familia'}); m.set(a + '-06-12', {nome: 'Dia dos Namorados', tipo: 'namorados'});
  for (const [d, nome] of feriados) {const w = diaSem(d); m.set(d, {nome, tipo: w === 1 ? 'seg' : w === 5 ? 'sex' : w % 6 === 0 ? 'fds' : 'meio'});}
  for (const [d, nome] of feriados) {
    const w = diaSem(d), v = pula(d, -1), s = pula(d, 1); if (w === 4 && !so.has(s) && !m.has(s)) m.set(s, {nome: 'Emenda: ' + nome, tipo: 'emenda'});
    if (w % 6 !== 0 && !m.has(v)) m.set(v, {nome: 'Véspera: ' + nome, tipo: w === 2 ? 'emendaSeg' : 'vespera'});
  }
  ANOS.set(a, m); return m;
}
const dataEspecial = d => datasDoAno(Number(d.slice(0, 4))).get(d) ?? null;
/** Mesas por turno de cada dia da memória, pela posição: 0 = primeiro dia. */
const noDia = (o, d) => o.dias[Math.round((Date.parse(d) - Date.parse(o.de)) / 864e5)] ?? null;
/** O comum daquele dia da semana, sem datas especiais nem dia fechado. perto = semanas para cada lado; sem isso, as últimas seis antes do dia. */
function comum(o, d, perto = 0) {
  const ks = perto ? Array.from({length: perto * 2 + 1}, (_, i) => i - perto).filter(Boolean) : Array.from({length: 16}, (_, i) => -1 - i), xs = [];
  for (const k of ks) {const e1 = pula(d, 7 * k), x = noDia(o, e1); if (x && x[0] + x[1] >= 15 && !dataEspecial(e1)) xs.push(x); if (!perto && xs.length === 6) break;}
  return xs.length < 4 ? null : [mediana(xs.map(x => x[0])), mediana(xs.map(x => x[1]))];
}
/** Venda do dia inteiro, sem serviço, contra o comum daquele dia da semana. Só existe para quem vê valores. */
function vendaNaData(o, v, d) {
  const t = x => {const y = v.venda[Math.round((Date.parse(x) - Date.parse(o.de)) / 864e5)]; return y ? y[0] + y[1] : null;}, xs = []; for (let k = -8; k <= 8; k++) {const y = pula(d, 7 * k), m = k ? noDia(o, y) : null; if (m && m[0] + m[1] >= 15 && !dataEspecial(y)) xs.push(t(y));}
  return xs.length < 4 || !t(d) ? null : t(d) / mediana(xs);
}
/** Como foi cada data especial que a casa já viveu: [{d, nome, tipo, teve, comum}]. Dia em que a casa não abriu num turno fica sem esse turno. */
function datasVividas(o) {
  const out = []; for (let d = o.de; d <= o.ate; d = pula(d, 1)) {const x = dataEspecial(d); if (!x) continue; const teve = noDia(o, d), c = comum(o, d, 8); if (teve && c && teve[0] + teve[1] > 0) out.push({d, ...x, teve, comum: c});} return out;
}
/** O jeito de cada tipo de data: quanto o turno fica acima (1,3) ou abaixo (0,6) do comum. Só fala com três casos ou mais. */
function jeitoDasDatas(vividas, o, v = null) {
  return ['seg', 'meio', 'sex', 'vespera', 'emenda', 'familia'].map(tipo => {const xs = vividas.filter(x => x.tipo === tipo), de = t => {const r = xs.filter(x => x.teve[t] > 0 && x.comum[t] >= 8).map(x => x.teve[t] / x.comum[t]); return r.length < 3 ? null : mediana(r);}, vd = v ? xs.map(x => vendaNaData(o, v, x.d)).filter(x => x !== null) : []; return {tipo, n: xs.length, x: [de(0), de(1)], venda: vd.length < 3 ? null : mediana(vd)};}).filter(y => y.n >= 3 && y.x.some(v => v !== null));
}
/** As próximas datas, com o que já aconteceu em data igual: mesmo tipo e, se houver duas ou mais, no mesmo dia da semana. */
function proximasDatas(o, hoje, vividas, horizonte = 45) {
  const out = []; for (let k = 0; k <= horizonte; k++) {
    const d = pula(hoje, k), x = dataEspecial(d); if (!x || x.tipo === 'fds' || x.tipo === 'fim') continue; const iguais = vividas.filter(y => y.tipo === x.tipo && y.d < d), mesmo = iguais.filter(y => diaSem(y.d) === diaSem(d)), casos = (x.tipo === 'carnaval' ? mesmo : mesmo.length >= 2 ? mesmo : iguais).slice(-4);
    out.push({d, ...x, comum: comum(o, d), casos, direto: x.tipo === 'carnaval' || mesmo.length >= 2});
  }
  return out;
}
/** Marca curta na linha da escala. */
const marcaDaData = d => {const x = dataEspecial(d); return !x || x.tipo === 'fim' ? '' : '<small>' + (x.tipo === 'vespera' ? 'véspera' : /^emenda/.test(x.tipo) ? 'emenda' : x.tipo === 'carnaval' ? 'Carnaval' : ['familia', 'namorados'].includes(x.tipo) ? e(x.nome) : 'feriado') + '</small>';};
/** O que dizer no alinhamento quando o dia é especial: o que já aconteceu em data igual, neste turno. */
function dizDaData(d, turno) {
  const x = dataEspecial(d); if (!x || x.tipo === 'fim' || x.tipo === 'fds') return null; pedirAno(); const o = E.ano?.tem ? E.ano.operacao : null, t = turno === 'a' ? 0 : 1, nome = x.nome + '. '; if (!o) return nome.trim();
  const p = proximasDatas(o, d, umaVez('vividas:' + o.ate, () => datasVividas(o)), 0)[0]; if (!p?.casos.length) return nome.trim(); const tv = p.casos.map(c => c.teve[t]), a = Math.min(...tv), b = Math.max(...tv), no = 'o ' + TURNO[turno];
  return nome + (p.direto && p.casos.length > 1 ? 'Nas últimas ' + inteiro(p.casos.length) + ' datas iguais, ' + no + ' teve de ' + inteiro(a) + ' a ' + inteiro(b) + ' mesas' + (p.comum ? '; num dia comum, ' + inteiro(Math.round(p.comum[t])) : '') + '.' : p.direto ? 'No ano passado, ' + no + ' teve ' + plural(a, 'mesa', 'mesas') + (p.comum ? '; num dia comum, ' + inteiro(Math.round(p.comum[t])) : '') + '.' : 'Data assim costuma ter, n' + no + ', ' + vezes(mediana(p.casos.map(c => c.teve[t] / c.comum[t]))) + ' contra um dia comum.');
}
