// Relatórios operacionais 19/12 — aba "Produção" e menu enxuto do /historico.
// Só quantidades observadas (fechamentos diários do leitor) e a previsão R86 já gravada.
// Nada de valores em R$, custo ou CMV, por decisão do César em 19/12.
const DIA = 864e5;
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const okDia = (d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && new Date(Date.parse(d + 'T00:00:00Z')).toISOString().slice(0, 10) === d;
const soma = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DIA).toISOString().slice(0, 10);
const dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
const segunda = (d) => soma(d, -((dow(d) + 6) % 7));
const diaSP = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n0 = (v) => v == null ? '—' : Math.round(v).toLocaleString('pt-BR');
const n1 = (v) => v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const dBR = (d) => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '—';
const qtd = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
export const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const skuDelivery = (code) => String(code).replace(/\./g, '');

// Grupos da previsão: o motor grava a família com grafias diferentes; aqui elas viram um nome só.
const GRUPOS = { enrolado: 'Enrolados', enrolados: 'Enrolados', enrolado_quente: 'Enrolados quentes', combinado: 'Combinados', combinados: 'Combinados', dupla: 'Duplas', duplas: 'Duplas', entrada: 'Entradas', montagem: 'Montagem (carpaccio, ceviche…)', cozinha: 'Cozinha quente', prato_quente: 'Cozinha quente', bar: 'Bebidas', bebida: 'Bebidas', sobremesa: 'Sobremesas', acompanhamento: 'Acompanhamentos', 'sequências': 'Sequências', sequencias: 'Sequências' };
const grupoDe = (f) => GRUPOS[String(f ?? '').toLowerCase()] ?? 'Sem grupo no cadastro';
const PRACAS = { cozinha_quentes: 'Cozinha quentes', enrolados: 'Enrolados', enrolados_quentes: 'Enrolados quentes', combinados: 'Combinados', duplas: 'Duplas' };
export const quantil = (xs, q) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
const minutos = (v) => v == null ? '—' : Math.round(v) + ' min';

const CANAIS = { delivery: 'Delivery', salao: 'Salão' };
const VISOES = { semana: 'Semana', dia: 'Dia a dia' };
const EMBALAGENS = { BAG_P: 'Sacola P', BAG_M: 'Sacola M', BAG_G: 'Sacola G', BOX_240: 'Caixa 240', BOX_450: 'Caixa 450', BOX_650: 'Caixa 650', BOX_750: 'Caixa 750', BOX_1500: 'Caixa 1500', BOX_1600: 'Caixa 1600' };

// linhas: [{kind, day, generation, body}] de reader_daily_history_r76. Fica a última geração de cada dia.
export function fechamentos(linhas) {
  const ultima = new Map(), falhas = { delivery: 0, salao: 0 };
  for (const l of Array.isArray(linhas) ? linhas : []) {
    if (!['salon', 'reader'].includes(l?.kind) || !okDia(l.day)) continue;
    const k = l.kind + '|' + l.day;
    if (ultima.has(k) && ultima.get(k).generation > l.generation) continue;
    ultima.set(k, l);
  }
  const canal = { delivery: new Map(), salao: new Map() };
  for (const l of ultima.values()) {
    let b;
    const lado = l.kind === 'reader' ? 'delivery' : 'salao';
    try { b = JSON.parse(l.body); } catch { falhas[lado]++; continue; }
    if (!b || typeof b !== 'object' || b.day !== l.day || !Array.isArray(b.products)) { falhas[lado]++; continue; }
    const campo = l.kind === 'reader' ? 'quantity' : 'units', p = new Map();
    for (const x of b.products) if (x && typeof x.code === 'string' && qtd(x[campo]) !== null) p.set(x.code, (p.get(x.code) ?? 0) + x[campo]);
    const emb = new Map();
    if (l.kind === 'reader' && Array.isArray(b.packaging)) for (const x of b.packaging) if (x && typeof x.code === 'string' && qtd(x.quantity) !== null) emb.set(x.code, (emb.get(x.code) ?? 0) + x.quantity);
    canal[l.kind === 'reader' ? 'delivery' : 'salao'].set(l.day, { produtos: p, embalagens: emb, pedidos: qtd(b.orders) });
  }
  return { ...canal, falhas };
}

// previsões: [{target, issued, payload}] de forecast_daily_r85. Fica a última emitida por dia-alvo.
export function previsoes(linhas) {
  const ultima = new Map();
  for (const l of Array.isArray(linhas) ? linhas : []) {
    if (!okDia(l?.target) || typeof l.issued !== 'number') continue;
    if (ultima.has(l.target) && ultima.get(l.target).issued > l.issued) continue;
    ultima.set(l.target, l);
  }
  const out = new Map();
  for (const [dia, l] of ultima) {
    let p;
    try { p = JSON.parse(l.payload); } catch { continue; }
    if (!p || !Array.isArray(p.rows)) continue;
    const delivery = new Map(), salao = new Map(), nomes = new Map(), grupos = { delivery: new Map(), salao: new Map() }, total = { delivery: 0, salao: 0 };
    for (const r of p.rows) {
      if (!r || qtd(r.qty) === null) continue;
      const lado = r.channel === 'delivery' ? 'delivery' : r.channel === 'salon' ? 'salao' : null;
      if (lado) { total[lado] += r.qty; const g = grupoDe(r.family); grupos[lado].set(g, (grupos[lado].get(g) ?? 0) + r.qty); }
      if (r.channel === 'delivery' && typeof r.sku === 'string') { delivery.set(r.sku, (delivery.get(r.sku) ?? 0) + r.qty); if (r.name) nomes.set(r.sku, r.name); }
      else if (r.channel === 'salon' && r.name) { const k = normalizar(r.name); salao.set(k, (salao.get(k) ?? 0) + r.qty); }
    }
    out.set(dia, { delivery, salao, nomes, grupos, total, modelo: typeof p.model === 'string' ? p.model : null, emitida: l.issued });
  }
  return out;
}

// desempenho_dia: tempo da comanda (iFood: início → pronto), amostra por turno e por praça.
export function tempos(linhas) {
  const dias = new Map();
  for (const l of Array.isArray(linhas) ? linhas : []) {
    if (!okDia(l?.dia)) continue;
    let b;
    try { b = JSON.parse(l.body); } catch { continue; }
    const t = b?.turnos?.JANTAR;
    if (!t || !Array.isArray(t.comanda)) continue;
    const ok = (a) => Array.isArray(a) ? a.filter((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0) : [];
    const praca = {};
    for (const [k, a] of Object.entries(t.praca ?? {})) if (Object.hasOwn(PRACAS, k)) praca[k] = ok(a);
    dias.set(l.dia, { comanda: ok(t.comanda), praca });
  }
  return dias;
}

function nomeDe(code, canal, nomeProduto, prev) {
  let n = null;
  try { n = nomeProduto?.(code) ?? null; } catch { n = null; }
  if (!n && canal === 'delivery') for (const p of prev.values()) { n = p.nomes.get(skuDelivery(code)) ?? null; if (n) break; }
  return n;
}

function previstoDe(p, canal, code, nome) {
  if (!p) return null;
  if (canal === 'delivery') return p.delivery.get(skuDelivery(code)) ?? null;
  return nome ? p.salao.get(normalizar(nome)) ?? null : null;
}

function somaPeriodo(dias, de, ate) {
  const m = new Map(); let n = 0;
  for (let d = de; d <= ate; d = soma(d, 1)) {
    const f = dias.get(d);
    if (!f) continue;
    n++;
    for (const [c, q] of f.produtos) m.set(c, (m.get(c) ?? 0) + q);
  }
  return { n, m };
}

// Esta semana × semana passada só nos dias que têm fechamento nas duas (mesmo dia da semana, sem mistura).
function pares(dias, ontem) {
  const iniA = segunda(ontem), ds = [];
  for (let d = iniA; d <= ontem; d = soma(d, 1)) if (dias.has(d) && dias.has(soma(d, -7))) ds.push(d);
  const juntar = (lista) => { const m = new Map(); for (const d of lista) for (const [c, q] of dias.get(d).produtos) m.set(c, (m.get(c) ?? 0) + q); return { n: lista.length, m }; };
  return { iniA, ds, A: juntar(ds), B: juntar(ds.map((d) => soma(d, -7))) };
}
const listaDias = (ds) => ds.map((d) => SEMANA[dow(d)] + ' ' + dBR(d)).join(', ');

// Compara o previsto com o real de um dia fechado.
export function previstoReal(f, p, canal, nomeDeCodigo) {
  if (!f || !p) return null;
  const itens = new Map();
  for (const [c, q] of f.produtos) {
    const nome = nomeDeCodigo(c), prev = previstoDe(p, canal, c, nome);
    const k = canal === 'delivery' ? skuDelivery(c) : (nome ? normalizar(nome) : 'código:' + c);
    const it = itens.get(k) ?? { codigo: c, nome, real: 0, previsto: prev };
    it.real += q;
    itens.set(k, it);
  }
  // Previsto e não vendido só vira 0 no delivery, onde a ligação é pelo código. No salão a ligação é pelo nome:
  // um nome sem par não prova que não vendeu, então fica fora da conta.
  if (canal === 'delivery') for (const [k, q] of p.delivery) if (!itens.has(k)) itens.set(k, { codigo: null, nome: p.nomes.get(k) ?? null, real: 0, previsto: q });
  const comparados = [...itens.values()].filter((x) => x.previsto != null);
  const totP = comparados.reduce((a, x) => a + x.previsto, 0), totR = comparados.reduce((a, x) => a + x.real, 0);
  const erro = comparados.reduce((a, x) => a + Math.abs(x.previsto - x.real), 0);
  return { itens: [...itens.values()], comparados: comparados.length, semPrevisao: itens.size - comparados.length, previsto: totP, real: totR, wape: totR > 0 ? erro / totR * 100 : null };
}

const tabela = (cab, linhas, vazio = 'Sem dados observados.') => '<div class="scroll"><table><thead><tr>' + cab.map((x) => '<th>' + esc(x) + '</th>').join('') + '</tr></thead><tbody>' + (linhas.length ? linhas.map((r) => '<tr>' + r.map((x) => '<td>' + x + '</td>').join('') + '</tr>').join('') : '<tr><td colspan="' + cab.length + '">' + esc(vazio) + '</td></tr>') + '</tbody></table></div>';
const link = (q, t, atual) => '<a href="/historico?' + esc(new URLSearchParams(q).toString()) + '"' + (atual ? ' aria-current="page"' : '') + '>' + esc(t) + '</a>';
const variacao = (a, b) => a == null || b == null || b === 0 ? '—' : ((a / b - 1) * 100 >= 0 ? '+' : '') + n1((a / b - 1) * 100) + '%';

// Hoje: total previsto contra o mesmo dia da semana nas últimas 4 semanas observadas, grupos e embalagens.
function hojeHtml({ dias, P, hoje, canal }) {
  const p = P.get(hoje);
  const iguais = [7, 14, 21, 28].map((k) => soma(hoje, -k)).filter((d) => dias.has(d));
  const totDia = (d) => [...dias.get(d).produtos.values()].reduce((a, b) => a + b, 0);
  const media = iguais.length ? iguais.reduce((a, d) => a + totDia(d), 0) / iguais.length : null;
  const nomeDia = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados'][dow(hoje)];
  let h = '<h2>Hoje, ' + SEMANA[dow(hoje)] + ' ' + dBR(hoje) + ': o que esperar</h2>';
  if (!p) return h + '<p>A previsão de hoje ainda não foi gravada. ' + (media != null ? 'Nos últimos ' + iguais.length + ' ' + nomeDia + ' com fechamento saíram, em média, ' + n0(media) + ' itens.' : '') + '</p>';
  const tot = p.total[canal];
  h += '<p><strong>' + n0(tot) + ' itens previstos</strong>' + (media != null ? ' · nos últimos ' + iguais.length + ' ' + nomeDia + ' com fechamento a média foi ' + n0(media) + ' (' + variacao(tot, media) + ').' : '.') + '</p>';
  const gr = [...p.grupos[canal]].sort((a, b) => b[1] - a[1]).filter(([, q]) => q >= 0.5);
  h += tabela(['Grupo', 'Previsto hoje', 'Parte do dia'], gr.map(([g, q]) => [esc(g), n0(q), tot ? n0(q / tot * 100) + '%' : '—']));
  if (canal === 'delivery') {
    const ult = [...dias.keys()].filter((d) => d < hoje).sort().slice(-7);
    const itens = ult.reduce((a, d) => a + totDia(d), 0), ped = ult.reduce((a, d) => a + (dias.get(d).pedidos ?? 0), 0);
    const emb = Object.keys(EMBALAGENS).map((k) => [k, ult.reduce((a, d) => a + (dias.get(d).embalagens.get(k) ?? 0), 0)]).filter(([, q]) => q > 0);
    if (itens > 0) {
      h += '<p><small>Pedidos esperados ≈ <strong>' + n0(ped ? tot / (itens / ped) : null) + '</strong> (' + n1(ped ? itens / ped : null) + ' itens por pedido nos últimos ' + ult.length + ' dias com fechamento).</small></p>';
      if (emb.length) h += '<h3>Embalagens para hoje</h3><p><small>Estimativa: o consumo por item dos últimos ' + ult.length + ' dias com fechamento × itens previstos. Para conferir estoque antes do serviço.</small></p>' + tabela(['Embalagem', 'Previsto hoje', 'Média por dia'], emb.map(([k, q]) => [esc(EMBALAGENS[k]), n0(q / itens * tot), n0(q / ult.length)]));
    }
  }
  return h;
}

// O que mudou: média por dia desta semana contra a dos mesmos dias da semana passada (só produtos com volume).
function mudancasHtml({ dias, ontem, nomeCel }) {
  const { ds, A, B } = pares(dias, ontem);
  if (!ds.length) return '';
  const xs = [...new Set([...A.m.keys(), ...B.m.keys()])].map((c) => ({ c, a: (A.m.get(c) ?? 0) / A.n, b: (B.m.get(c) ?? 0) / B.n })).filter((x) => Math.max(x.a, x.b) >= 3 && x.b > 0);
  const linha = (x) => [nomeCel(x.c), n1(x.b), n1(x.a), variacao(x.a, x.b)];
  const sobe = xs.filter((x) => x.a > x.b * 1.2).sort((p, q) => q.a / q.b - p.a / p.b).slice(0, 5);
  const cai = xs.filter((x) => x.a < x.b * 0.8).sort((p, q) => p.a / p.b - q.a / q.b).slice(0, 5);
  if (!sobe.length && !cai.length) return '<h2>O que mudou na semana</h2><p>Nenhum produto com volume mudou mais de 20% contra a semana passada.</p>';
  return '<h2>O que mudou na semana</h2><p><small>Média por dia em ' + listaDias(ds) + ' contra os mesmos dias da semana passada. Só dias com fechamento nas duas semanas, produtos com 3 ou mais por dia e mudança acima de 20%.</small></p>' +
    (sobe.length ? '<h3>Subiu</h3>' + tabela(['Produto', 'Semana passada/dia', 'Esta semana/dia', 'Variação'], sobe.map(linha)) : '') +
    (cai.length ? '<h3>Caiu</h3>' + tabela(['Produto', 'Semana passada/dia', 'Esta semana/dia', 'Variação'], cai.map(linha)) : '');
}

// Tempo de preparo no delivery iFood (jantar): por dia e por praça, últimos 7 dias contra os 7 anteriores.
function temposHtml(T, ontem) {
  const dias = [...T.keys()].filter((d) => d <= ontem).sort().reverse();
  if (!dias.length) return '<h2>Tempo de preparo</h2><p>Sem medição de tempo gravada ainda.</p>';
  const recentes = dias.filter((d) => d > soma(ontem, -7)), antes = dias.filter((d) => d <= soma(ontem, -7) && d > soma(ontem, -14));
  const linhas = recentes.map((d) => { const c = T.get(d).comanda; return [SEMANA[dow(d)] + ' ' + dBR(d), c.length + '', minutos(quantil(c, 0.5)), minutos(quantil(c, 0.9))]; });
  const junta = (ds, k) => ds.flatMap((d) => T.get(d).praca[k] ?? []);
  const pracas = Object.keys(PRACAS).map((k) => { const a = junta(recentes, k), b = junta(antes, k); return { k, a, b }; }).filter((x) => x.a.length >= 5);
  const pl = pracas.map(({ k, a, b }) => [esc(PRACAS[k]), a.length + '', minutos(quantil(a, 0.5)), minutos(quantil(a, 0.9)), b.length >= 5 ? minutos(quantil(b, 0.5)) : '<small>pouca amostra</small>']);
  return '<h2>Tempo de preparo · delivery iFood, jantar</h2><p><small>Do início da comanda até ficar pronta, como o iFood registra; cancelados fora. "1 em 10 passou de" é o tempo que só os 10% mais lentos ultrapassaram. Por praça, só comandas inteiras daquela praça.</small></p>' +
    tabela(['Dia', 'Comandas medidas', 'Tempo típico', '1 em 10 passou de'], linhas) +
    '<h3>Por praça · últimos 7 dias</h3>' + tabela(['Praça', 'Comandas', 'Tempo típico', '1 em 10 passou de', 'Tempo típico 7 dias antes'], pl, 'Amostra pequena demais por praça.');
}

export function htmlProdutos({ F, P, T = new Map(), hoje, params, nomeProduto }) {
  const canal = Object.hasOwn(CANAIS, params.get('canal') ?? '') ? params.get('canal') : 'delivery';
  const visao = Object.hasOwn(VISOES, params.get('visao') ?? '') ? params.get('visao') : 'semana';
  const busca = normalizar((params.get('busca') ?? '').slice(0, 60));
  const todos = params.get('todos') === '1';
  const dias = F[canal], ontem = soma(hoje, -1);
  const nomes = new Map();
  const nomeDeCodigo = (c) => { if (!nomes.has(c)) nomes.set(c, nomeDe(c, canal, nomeProduto, P)); return nomes.get(c); };
  const base = { refino: 'produtos', canal, visao };
  const navCanal = '<nav aria-label="Canal">' + Object.entries(CANAIS).map(([k, t]) => link({ ...base, canal: k }, t, k === canal)).join('') + '</nav>';
  const navVisao = '<nav aria-label="Visão">' + Object.entries(VISOES).map(([k, t]) => link({ ...base, visao: k }, t, k === visao)).join('') + '</nav>';
  const form = '<form method="get" action="/historico"><input type="hidden" name="refino" value="produtos"><input type="hidden" name="canal" value="' + canal + '"><input type="hidden" name="visao" value="' + visao + '"><label>Buscar produto<input name="busca" maxlength="60" value="' + esc(params.get('busca') ?? '') + '" placeholder="ex.: temaki"></label><button>Buscar</button></form>';
  let corpo = '<h1>Produção · ' + (canal === 'delivery' ? 'delivery' : 'salão') + '</h1><p>Para se programar e acompanhar: o que esperar hoje, o que mudou na semana, quanto sai de cada produto' + (canal === 'delivery' ? ', tempo de preparo' : '') + ' e quanto a previsão acerta. Só dias com fechamento do leitor; dia sem fechamento aparece como <strong>não observado</strong>, nunca como zero. Só quantidades.</p>' + navCanal;
  if (!dias.size) return corpo + '<p><strong>Ainda não há fechamento diário deste canal na nuvem.</strong></p>';
  corpo += hojeHtml({ dias, P, hoje, canal });

  const de28 = soma(ontem, -27), ult28 = somaPeriodo(dias, de28, ontem);
  const pHoje = P.get(hoje) ?? null;
  const filtro = (c) => !busca || normalizar(nomeDeCodigo(c) ?? c).includes(busca) || c.includes(busca);
  const ordem = [...new Set([...ult28.m.keys(), ...[...dias.values()].flatMap((f) => [...f.produtos.keys()])])].filter(filtro).sort((a, b) => (ult28.m.get(b) ?? 0) - (ult28.m.get(a) ?? 0) || a.localeCompare(b));
  const limite = todos || busca ? ordem.length : 40, codigos = ordem.slice(0, limite);
  const nomeCel = (c) => esc(nomeDeCodigo(c) ?? 'Código ' + c);
  const rodapeLista = ordem.length > limite ? '<p>' + link({ ...base, todos: '1' }, 'Mostrar todos os ' + ordem.length + ' produtos', false) + '</p>' : '';

  corpo += mudancasHtml({ dias, ontem, nomeCel });
  corpo += '<h2>Produtos</h2>' + navVisao + form;
  if (visao === 'semana') {
    const { iniA, ds, A, B } = pares(dias, ontem), tem = ds.length > 0;
    const linhas = codigos.map((c) => {
      const a = tem ? A.m.get(c) ?? 0 : null, b = tem ? B.m.get(c) ?? 0 : null;
      return [nomeCel(c), tem ? n0(a) : '<small>sem par</small>', tem ? n0(b) : '<small>sem par</small>', tem ? variacao(a, b) : '—', ult28.n ? n1((ult28.m.get(c) ?? 0) / ult28.n) : '—', n0(previstoDe(pHoje, canal, c, nomeDeCodigo(c)))];
    });
    const quais = tem ? 'Comparação só nos dias com fechamento nas duas semanas: ' + listaDias(ds) + ' contra os mesmos dias da semana passada.' : '<strong>Nenhum dia desta semana (desde ' + dBR(iniA) + ') tem par com fechamento na semana passada: sem comparação.</strong>';
    corpo += '<h3>Esta semana × mesmos dias da semana passada</h3><p><small>' + quais + ' Média por dia: últimos 28 dias, ' + ult28.n + ' com fechamento.</small></p>' + tabela(['Produto', 'Esta semana', 'Semana passada', 'Variação', 'Média por dia (28 d)', 'Previsão hoje'], linhas, busca ? 'Nenhum produto com esse nome.' : undefined) + rodapeLista;
  } else {
    const ult7 = Array.from({ length: 7 }, (_, i) => soma(ontem, -i));
    const linhas = codigos.map((c) => [nomeCel(c), ...ult7.map((d) => dias.has(d) ? n0(dias.get(d).produtos.get(c) ?? 0) : '<small>—</small>'), ult28.n ? n1((ult28.m.get(c) ?? 0) / ult28.n) : '—', n0(previstoDe(pHoje, canal, c, nomeDeCodigo(c)))]);
    const faltam = ult7.filter((d) => !dias.has(d));
    corpo += '<h3>Últimos 7 dias</h3><p><small>' + (faltam.length ? 'Sem fechamento: ' + faltam.map((d) => dBR(d)).join(', ') + ' (marcado com —).' : 'Todos os 7 dias com fechamento.') + '</small></p>' + tabela(['Produto', ...ult7.map((d) => SEMANA[dow(d)] + ' ' + dBR(d)), 'Média por dia (28 d)', 'Previsão hoje'], linhas, busca ? 'Nenhum produto com esse nome.' : undefined) + rodapeLista;
  }

  if (canal === 'delivery') corpo += temposHtml(T, ontem);

  // Previsão × real: último dia fechado que tem previsão gravada.
  const fechados = [...dias.keys()].filter((d) => d <= ontem && P.has(d)).sort();
  const dPR = fechados.at(-1) ?? null;
  if (dPR) {
    const pr = previstoReal(dias.get(dPR), P.get(dPR), canal, nomeDeCodigo);
    const top = pr.itens.filter((x) => x.previsto != null && (!busca || normalizar(x.nome ?? x.codigo ?? '').includes(busca))).sort((a, b) => Math.abs(b.previsto - b.real) - Math.abs(a.previsto - a.real)).slice(0, 15);
    const hist = fechados.slice(-14).reverse().map((d) => { const x = previstoReal(dias.get(d), P.get(d), canal, nomeDeCodigo); return [SEMANA[dow(d)] + ' ' + dBR(d), n0(x.previsto), n0(x.real), variacao(x.real, x.previsto), x.wape == null ? '—' : n1(x.wape) + '%', x.comparados + ''] });
    corpo += '<h2>Previsão × real</h2><p><small>Previsão gravada pelo motor ' + esc(P.get(dPR).modelo ?? '') + ' antes do dia. Erro por produto = soma das diferenças de cada produto ÷ total real; quanto menor, melhor.' + (canal === 'salao' ? ' No salão a ligação é pelo nome do produto e só entram os que têm par dos dois lados; ' + pr.semPrevisao + ' produto(s) vendidos em ' + dBR(dPR) + ' ficaram sem par e fora da conta.' : ' Produto previsto e não vendido conta como 0.') + '</small></p>' +
      tabela(['Dia', 'Previsto', 'Real', 'Real × previsto', 'Erro por produto', 'Produtos comparados'], hist) +
      '<h3>Maiores diferenças em ' + SEMANA[dow(dPR)] + ' ' + dBR(dPR) + '</h3>' + tabela(['Produto', 'Previsto', 'Real', 'Diferença'], top.map((x) => [esc(x.nome ?? 'Código ' + x.codigo), n0(x.previsto), n0(x.real), (x.real - x.previsto >= 0 ? '+' : '') + n0(x.real - x.previsto)]));
  } else corpo += '<h2>Previsão × real</h2><p>Nenhum dia fechado deste canal tem previsão gravada ainda.</p>';

  if (canal === 'delivery') {
    const ult7 = Array.from({ length: 7 }, (_, i) => soma(ontem, -i));
    const cods = Object.keys(EMBALAGENS).filter((k) => [...dias.values()].some((f) => f.embalagens.has(k)));
    const linhas = cods.map((k) => { const v = ult7.filter((d) => dias.has(d)).map((d) => dias.get(d).embalagens.get(k) ?? 0); return [esc(EMBALAGENS[k]), ...ult7.map((d) => dias.has(d) ? n0(dias.get(d).embalagens.get(k) ?? 0) : '<small>—</small>'), v.length ? n1(v.reduce((a, b) => a + b, 0) / v.length) : '—']; });
    const ped = ['<strong>Pedidos</strong>', ...ult7.map((d) => dias.has(d) ? '<strong>' + n0(dias.get(d).pedidos) + '</strong>' : '<small>—</small>'), ''];
    corpo += '<h2>Embalagens por dia</h2><p><small>Calculadas pela regra de sacolas e caixas por produto, não contadas. Servem para ver o consumo e o estoque mínimo de embalagem.</small></p>' + tabela(['Embalagem', ...ult7.map((d) => SEMANA[dow(d)] + ' ' + dBR(d)), 'Média por dia'], cods.length ? [ped, ...linhas] : []);
  }
  if (F.falhas[canal]) corpo += '<p><strong>' + F.falhas[canal] + ' fechamento(s) ilegível(is) ficaram de fora.</strong></p>';
  return corpo;
}

// Menu do /historico: quatro entradas e o resto dentro de "Mais".
export const MENU = '<nav aria-label="Relatórios"><a href="/operacao-real#/copiloto?unidade=ITAIM&amp;menu=relatorios">Voltar à gestão</a><a href="/historico?refino=panorama">Panorama</a><a href="/historico?refino=produtos">Produção</a><a href="/historico?refino=nomes">Previsão</a></nav><details class="mais"><summary>Mais relatórios</summary><nav aria-label="Mais relatórios"><a href="/historico?refino=periodo">Histórico por período</a><a href="/historico?refino=fechamentos">Fechamentos observados</a><a href="/historico?refino=qualidade">Qualidade das previsões</a><a href="/historico?refino=serie">Série histórica</a><a href="/historico?refino=cruzamentos">Relatórios analíticos</a><a href="/historico">Consultas anteriores</a></nav></details><style>nav[aria-label="Relatórios"] a[aria-current]{font-weight:700;text-decoration:none}details.mais{margin:8px 0 0}details.mais summary{cursor:pointer;color:#b9d9bc}nav a[aria-current="page"]{font-weight:700;text-decoration:none;color:#f1f4ee}</style>';

// Troca o primeiro <nav>…</nav> (o menu do topo) pelo menu enxuto e marca a aba atual.
export function trocarMenu(html, refino) {
  const i = html.indexOf('<nav>'), j = i < 0 ? -1 : html.indexOf('</nav>', i);
  if (i < 0 || j < 0 || !html.slice(i, j).includes('Voltar à gestão')) return html;
  const atual = { panorama: 'panorama', produtos: 'produtos', nomes: 'nomes' }[refino];
  const menu = atual ? MENU.replace('href="/historico?refino=' + atual + '">', 'href="/historico?refino=' + atual + '" aria-current="page">') : MENU;
  return html.slice(0, i) + menu + html.slice(j + 6);
}

const SQL_FECHAMENTOS = "SELECT kind, day, generation, body FROM reader_daily_history_r76 WHERE unit='ITAIM' AND kind IN ('salon','reader') AND day >= ? ORDER BY day, kind, generation";
const SQL_TEMPOS = "SELECT dia, body FROM desempenho_dia WHERE unit='ITAIM' AND canal='delivery_ifood' AND dia >= ? ORDER BY dia";
const SQL_PREVISOES = 'SELECT target, issued, payload FROM forecast_daily_r85 WHERE target >= ? ORDER BY target, issued';

export function comRelatorios(inner, { nomeProduto = null, agora = () => Date.now() } = {}) {
  const html = async (r, refino) => {
    if (r.status !== 200 || !(r.headers.get('content-type') ?? '').startsWith('text/html')) return r;
    const h = new Headers(r.headers);
    h.delete('content-length'); h.delete('etag');
    return new Response(trocarMenu(await r.text(), refino), { status: 200, headers: h });
  };
  return {
    ...inner,
    async fetch(req, env, ctx) {
      let u;
      try { u = new URL(req.url); } catch { return inner.fetch(req, env, ctx); }
      if (u.pathname !== '/historico') return inner.fetch(req, env, ctx);
      const refino = u.searchParams.get('refino') ?? '';
      if (refino !== 'produtos' || req.method !== 'GET') return html(await inner.fetch(req, env, ctx), refino);
      const porta = new URL(u);
      porta.search = '?refino=periodo';
      const r = await inner.fetch(new Request(porta, req), env, ctx);
      if (r.status !== 200 || !(r.headers.get('content-type') ?? '').startsWith('text/html')) return r;
      const t = await r.text(), i = t.indexOf('</nav>'), j = t.lastIndexOf('</main>');
      if (i < 0 || j < i) return new Response('Relatório indisponível', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' } });
      const hoje = diaSP(agora()), desde = soma(hoje, -70);
      let linhas = null, prev = [];
      try { linhas = (await env.ACCESS_DB.prepare(SQL_FECHAMENTOS).bind(desde).all()).results; } catch { linhas = null; }
      try { prev = (await env.ACCESS_DB.prepare(SQL_PREVISOES).bind(soma(hoje, -16)).all()).results; } catch { prev = []; }
      let temp = [];
      try { temp = (await env.ACCESS_DB.prepare(SQL_TEMPOS).bind(soma(hoje, -20)).all()).results; } catch { temp = []; }
      const corpo = linhas === null
        ? '<h1>Produção</h1><p><strong>Fechamentos diários indisponíveis agora. Tente de novo em alguns minutos.</strong></p>'
        : htmlProdutos({ F: fechamentos(linhas), P: previsoes(prev), T: tempos(temp), hoje, params: u.searchParams, nomeProduto });
      const h = new Headers(r.headers);
      h.delete('content-length'); h.delete('etag');
      h.set('Cache-Control', 'private, no-store');
      return new Response(trocarMenu(t.slice(0, i + 6), 'produtos') + corpo + t.slice(j), { status: 200, headers: h });
    }
  };
}
