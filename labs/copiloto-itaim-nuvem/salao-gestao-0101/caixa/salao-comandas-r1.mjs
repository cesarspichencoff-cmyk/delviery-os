// Salão · as comandas que não saíram na impressora (r1, 02/01/2027). Só lê arquivo de registro; não fala com impressora nenhuma.
// O serviço que imprime responde "salva com sucesso" a quem lançou e tenta por 10 minutos. Se a impressora não responde, ele
// apaga a comanda da fila e ninguém é avisado. O registro dele guarda a hora exata; o banco do caixa diz de que mesa era.
// Do registro só se usa impressora, hora, mesa e se saiu. Nome de quem lançou e texto de mensagem nunca saem daqui.
import fs from 'node:fs'; import path from 'node:path';
export const PASTA = 'C:/TEKNISA/odhen-perifericos/Log';
const LINHA = /^(\d{4})_(\d\d)_(\d\d)_(\d\d)_(\d\d)_(\d\d)-\d{3}: ?(.*)$/, seg = (a, m, d, h, i, s) => Date.UTC(Number(a), Number(m) - 1, Number(d), Number(h), Number(i), Number(s)) / 1000;
const pula = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10), zeroDe = d => Date.parse(d + 'T00:00:00Z') / 1000;
const limpo = (x, t) => String(x ?? '').replace(/\s+/g, ' ').replace(/[<>"&]/g, '').trim().slice(0, t);

/** O registro de uma impressora, um dia → comandas que saíram [hora do pedido, mesa, quando saiu], apagadas [quando entrou, quando apagou] e quedas. */
export function lerImpressora(texto) {
  const r = {feitas: [], apagadas: [], quedas: [], fim: 0}; let t = 0, tentou = 0, doc = null, q = null, m;
  const caiu = de => q ??= {de, ate: null, apagadas: 0, fila: 1, ult: t};
  for (const l of texto.split('\n')) {
    const a = LINHA.exec(l.endsWith('\r') ? l.slice(0, -1) : l), c = a ? a[7] : l; if (a) {t = seg(...a.slice(1, 7)); if (t > r.fim) r.fim = t;}
    if (c.startsWith('Inicia porta impressora')) {tentou = t; if (q && (m = /, (\d+) impress/.exec(c))) {q.fila = Number(m[1]); q.ult = t;}}
    else if (c.startsWith('Error:') && c.includes('abrir a porta')) {caiu(tentou || t).ult = t;}
    else if (c.includes('deletado da fila - ') && (m = /fila - (\d{4})_(\d\d)_(\d\d)_(\d\d)_(\d\d)_(\d\d)-.*Timeout/.exec(c))) {const e = seg(...m.slice(1, 7)); r.apagadas.push([e, t]); caiu(e); q.de = Math.min(q.de, e); q.apagadas++; q.fila = Math.max(0, q.fila - 1); q.ult = t;}
    else if (c.includes('documento da fila - ')) doc = {pedido: 0, mesa: 0};
    else if (c.includes('processado e deletado')) {if (doc?.pedido) r.feitas.push([doc.pedido, doc.mesa, t]); doc = null; if (q) {q.ate = t; q.fila = 0; r.quedas.push(q); q = null;}}
    else if (doc && !doc.pedido && (m = /^\s*DATA: (\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d):(\d\d)/.exec(c))) doc.pedido = seg(m[3], m[2], m[1], m[4], m[5], m[6]);
    else if (doc && !doc.mesa && (m = /MESA (\d+) - /.exec(c))) doc.mesa = Number(m[1]);
  }
  if (q) r.quedas.push(q); return r;
}
/** O relógio do registro ainda faz horário de verão: de novembro a fevereiro anda uma hora na frente. Mede pela própria comanda; sem nenhuma, pela hora do arquivo. */
export function adiantado(leituras) {
  const xs = leituras.flatMap(r => r.feitas.map(x => x[2] - x[0])).sort((a, b) => a - b), meia = x => Math.round(x / 1800) * 1800; if (xs.length) return meia(xs[xs.length >> 1]);
  const f = leituras.filter(r => r.fim && r.escrito).map(r => r.fim - r.escrito).sort((a, b) => a - b); return f.length ? meia(f[f.length >> 1]) : 0;
}
/** Os arquivos de um dia do registro, um por impressora: [[endereço, leitura]]. */
function arquivosDe(d, pasta, disco) {
  const p = path.join(pasta, d.slice(5, 7) + d.slice(0, 4)), jeito = d.replaceAll('-', '_'), lidas = []; let nomes = []; try {nomes = disco.readdirSync(p).filter(x => x.startsWith(jeito));} catch {}
  for (const x of nomes) {const m = /^\d{4}_\d\d_\d\d_IMP_\d+_([\d.]+)\.txt$/.exec(x); if (!m) continue; const z = path.join(p, x), r = lerImpressora(disco.readFileSync(z, 'latin1')); r.escrito = Math.floor(disco.statSync(z).mtimeMs / 1000) - 3 * 3600; lidas.push([m[1], r]);}
  return lidas;
}
/** Junta os arquivos do dia (e os do dia seguinte, por causa da madrugada) → Map endereço → leitura na hora certa, só do dia de trabalho. */
export function lerDia(dia, {pasta = PASTA, disco = fs, guarda = new Map()} = {}) {
  const por = new Map(), ini = zeroDe(dia) + 5 * 3600, fim = ini + 86400, cabe = t => t >= ini && t < fim;
  for (const d of [dia, pula(dia, 1)]) {
    if (!guarda.has(d)) guarda.set(d, arquivosDe(d, pasta, disco)); const lidas = guarda.get(d), k = adiantado(lidas.map(x => x[1]));
    for (const [ip, r] of lidas) {
      const y = por.get(ip) ?? {feitas: [], apagadas: [], quedas: []}; por.set(ip, y);
      for (const [a, b, c] of r.feitas) if (cabe(a)) y.feitas.push([a, b, c - k]); for (const [a, b] of r.apagadas) if (cabe(a - k)) y.apagadas.push([a - k, b - k]);
      for (const q of r.quedas) if (cabe(q.de - k)) y.quedas.push({...q, de: q.de - k, ate: q.ate === null ? null : q.ate - k, ult: q.ult - k});
    }
  }
  return por;
}
/** Prato servido em partes: cada estação recebe a sua, então a outra impressora não é cópia. */
const EM_PARTES = /\bCURSOS\b|^\d LETRA/;
/** Liga cada comanda apagada à mesa e aos pratos, pela hora do pedido no banco (confere ao segundo). Só olha as impressoras principais;
 *  a que só recebe cópia fica desligada no almoço. Prato que saiu na outra impressora dele não se perdeu. Pedido feito no computador ou
 *  no terminal do salão imprime por outro caminho e fica de fora (l.terminal). Mesa 0 = nenhum pedido naquela hora (pode ter sido
 *  mensagem). Conferido com comandas que saíram, escondendo a mesa: acha a certa em 99 de cada 100. */
export function comandasDoDia(leitura, l, dia) {
  const ip = new Map((l.impressoras ?? []).map(([n, e]) => [n, e])), prod = new Map(l.produtos.map(p => [p[0], {nome: limpo(p[1], 48), a: p[2], b: p[3], partes: EM_PARTES.test(p[1])}])), zero = zeroDe(dia), min = t => Math.floor((t - zero) / 60);
  const principais = [...new Set(l.produtos.map(p => p[2]).filter(x => x && leitura.has(ip.get(x))))].sort(), mesa = new Map([...l.contas.map(c => [c[1], c[3]]), ...(l.abertas ?? []).map(a => [a[0], a[1]])]);
  const fixo = new Map(); for (const [r, h] of l.terminal ?? []) {if (!fixo.has(r)) fixo.set(r, []); fixo.get(r).push(Date.parse(h + 'Z') / 1000);}
  const todos = [...(l.pedidos ?? []).map(x => [x[0], x[1], x[2], x[3]]), ...(l.itens_abertos ?? []).map(i => [i[0], i[1], i[2], i[5]])].filter(x => x[3] && prod.get(x[1])?.a).map(([r, cod, q, h]) => ({r, cod, q: Number(q) || 0, t: Date.parse(h + 'Z') / 1000, ...prod.get(cod)})), pedidos = todos.filter(p => !fixo.get(p.r)?.some(t => Math.abs(t - p.t) <= 4));
  const saiu = (nome, t) => {const s = leitura.get(ip.get(nome)); return !!s && s.feitas.some(f => Math.abs(f[0] - t) <= 3);}, junta = xs => {const m = new Map(); for (const x of xs) m.set(x.nome, Math.round(((m.get(x.nome) ?? 0) + x.q) * 100) / 100); return [...m].slice(0, 8);};
  const porMesa = xs => {const m = new Map(); for (const x of xs) {const k = mesa.get(x.r) ?? 0; if (!m.has(k)) m.set(k, []); m.get(k).push(x);} return [...m];};
  const out = {perdidas: [], quedas: [], esperando: []};
  for (const E of principais) {
    const r = leitura.get(ip.get(E)), vai = p => p.a === E || p.b === E || p.partes && E !== 'BAR', meus = pedidos.filter(vai), outra = p => p.a === E ? p.b : p.a, temCopia = p => !p.partes && !!outra(p) && outra(p) !== E && saiu(outra(p), p.t);
    for (const [t] of r.apagadas) {
      // Entre pedidos do mesmo instante, fica o mais perto; empatados, os dois aparecem. Só se nenhum da maquininha servir, vale o do terminal.
      const na = p => p.t >= t - 4 && p.t <= t + 1, dela = meus.filter(na), perto = dela.length ? dela : todos.filter(p => vai(p) && na(p)), d = p => Math.abs(t - .5 - p.t), m0 = Math.min(...perto.map(d)), certas = new Set(perto.filter(p => d(p) <= m0 + .01).map(p => p.r)), xs = perto.filter(p => certas.has(p.r)); if (!xs.length) {out.perdidas.push([min(t), E, 0, [], 0, 0]); continue;}
      for (const [m, its] of porMesa(xs)) {
        const falta = its.filter(p => !temCopia(p)), refeito = falta.length && falta.every(p => meus.some(o => o.r === p.r && o.cod === p.cod && o.t > t + 20 && o.t <= t + 45 * 60)) ? 1 : 0;
        out.perdidas.push([min(Math.min(...its.map(x => x.t))), E, m, junta(falta), its.length - falta.length, refeito]);
      }
    }
    for (const q of r.quedas) if (q.apagadas || q.ate === null || q.ate - q.de >= 120) out.quedas.push([E, min(q.de), q.ate === null ? null : min(q.ate), q.apagadas, q.fila, min(q.ult)]);
    const q = r.quedas.at(-1); if (q && q.ate === null && q.fila > 0) for (const [m, its] of porMesa(meus.filter(p => p.t >= q.de - 5 && !temCopia(p) && !r.apagadas.some(([t]) => p.t >= t - 4 && p.t <= t + 1) && !r.feitas.some(f => Math.abs(f[0] - p.t) <= 3 && f[1] === (mesa.get(p.r) ?? 0))))) out.esperando.push([min(Math.min(...its.map(x => x.t))), E, m, junta(its)]);
  }
  for (const k of ['perdidas', 'esperando']) {out[k].sort((a, b) => a[0] - b[0] || a[2] - b[2]); out[k] = out[k].slice(-60);} out.quedas.sort((a, b) => a[1] - b[1]); out.quedas = out.quedas.slice(-40); return out;
}
/** O que fica na memória dos meses: [dia, impressora, começo, fim, comandas apagadas, sem cópia em outra impressora], só as quedas que apagaram alguma. */
export function guardarQuedas(c, dia) {
  return c.quedas.filter(q => q[3] > 0).map(([E, de, ate, n, , ult]) => [dia, E, de, ate ?? ult, n, Math.min(n, c.perdidas.filter(p => p[1] === E && p[0] >= de && p[0] <= (ate ?? ult) && (p[2] === 0 || p[3].length)).length)]);
}
/** Dias que o banco já esqueceu: dá para contar as comandas apagadas e ver se a cópia saiu, mas não de que mesa eram.
 *  Cópia = impressora que só aparece como segunda no cadastro. enderecos: [[nome, endereço]], com os que a casa já usou antes. */
export function quedasAntigas(leitura, {enderecos, produtos}, dia) {
  const a = new Set(produtos.map(p => p[2]).filter(Boolean)), zero = zeroDe(dia), min = t => Math.floor((t - zero) / 60), de = nome => enderecos.filter(x => x[0] === nome).map(x => leitura.get(x[1])).filter(Boolean), out = [];
  for (const E of a) {
    const copias = [...new Set(produtos.filter(p => p[2] === E && p[3] && !a.has(p[3])).map(p => p[3]))].flatMap(de);
    for (const r of de(E)) for (const q of r.quedas.filter(q => q.apagadas > 0)) {const ate = q.ate ?? q.ult, ts = r.apagadas.map(x => x[0]).filter(t => t >= q.de && t <= ate); out.push([dia, E, min(q.de), min(ate), ts.length, ts.filter(t => !copias.some(c => c.feitas.some(f => t - f[0] >= -2 && t - f[0] <= 5))).length]);}
  }
  return out.sort((x, y) => x[2] - y[2]);
}
