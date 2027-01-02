// Salão (01/01/2027). Entra no lugar de salao-reader-v120.js, com a mesma função e o mesmo endereço; a tela antiga segue
// viva em ?antigo=1 e assume sozinha se esta falhar. Junta duas leituras:
//   ao vivo    a ponte de sempre, a cada ~20 s (mesas abertas e pedidos). Ela solta a mesa quando a conta é pedida.
//   do caixa   o dia inteiro a cada 2 min: quem lançou, conta pedida, pagamento, pessoas, praça de cada produto e, para a gerência, R$.
// Regras da casa: conta 100 para cima não tem mesa física e fica fora de mesas e pessoas; nada aqui diz quem errou.
import {agora as __agoraLeitura} from './relogio-leitura.js';
import {esc} from '../components/ui.js';
import {MAPA_SALAO} from './salao-mapa-v117.js';
import {salaoSourceMessage} from './saude-salao-v124.js';
/*CASOS*/
/*CALENDARIO*/
/*PREVISAO*/
let antiga = null; import('./salao-reader-v120.js?antigo=1').then(m => {antiga = m.telaReaderV120;}).catch(() => {});

// ── números, horas e palavras ──────────────────────────────────────────────────────────────────────────────────────
const e = esc, INICIO = 600, MEIA = 30, FAIXAS = 32, SP = 'America/Sao_Paulo';
const inteiro = x => Number.isFinite(x) ? new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 0}).format(x) : '—';
const decimal = x => Number.isFinite(x) ? new Intl.NumberFormat('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 1}).format(x) : '—';
const dinheiro = (x, c = 2) => Number.isFinite(x) ? 'R$\u00a0' + new Intl.NumberFormat('pt-BR', {minimumFractionDigits: c, maximumFractionDigits: c}).format(x) : '—';
const hm = min => min === null || min === undefined ? '—' : Math.floor((min % 1440) / 60) + 'h' + String(Math.floor(min % 60)).padStart(2, '0');
const faz = min => Math.floor(min) < 1 ? 'agora' : 'há ' + dura(min);
const dura = min => !Number.isFinite(min) ? '—' : min < 60 ? Math.max(0, Math.floor(min)) + '\u00a0min' : Math.floor(min / 60) + 'h' + String(Math.floor(min % 60)).padStart(2, '0');
const diaDe = t => new Intl.DateTimeFormat('en-CA', {timeZone: SP, year: 'numeric', month: '2-digit', day: '2-digit'}).format(t);
const relogio = t => Number.isFinite(t) ? new Intl.DateTimeFormat('pt-BR', {timeZone: SP, hour: '2-digit', minute: '2-digit'}).format(t).replace(':', 'h') : '—';
const minutoDe = (t, d) => (t - Date.parse(d + 'T00:00:00-03:00')) / 60000;
const noUtc = (d, o) => new Intl.DateTimeFormat('pt-BR', {timeZone: 'UTC', ...o}).format(new Date(d + 'T12:00:00Z'));
const semana = d => noUtc(d, {weekday: 'long'}).replace('-feira', ''), ddmm = d => d.slice(8) + '/' + d.slice(5, 7);
const porExtenso = d => noUtc(d, {day: 'numeric', month: 'long'}), pula = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'], diaSem = d => new Date(d + 'T12:00:00Z').getUTCDay();
const plural = (n, um, varios) => inteiro(n) + ' ' + (n === 1 ? um : varios);
const mediana = xs => {const s = xs.filter(Number.isFinite).sort((a, b) => a - b), k = s.length >> 1; return s.length ? (s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2) : null;};
// O cadastro do caixa vem em maiúsculas e sem acento; aqui vira leitura de gente. Só aparência: nada é juntado nem trocado.
const ACENTO = {agua: 'água', cafe: 'café', salmao: 'salmão', camarao: 'camarão', sequencia: 'sequência', sugestao: 'sugestão', numero: 'número', numeros: 'números', maracuja: 'maracujá', sake: 'saquê', funcionario: 'funcionário', guarana: 'guaraná', tonica: 'tônica', limao: 'limão', classica: 'clássica', alcool: 'álcool', pessego: 'pêssego', cha: 'chá', tata: 'Tatá', melao: 'melão', reuniao: 'reunião', 'c/gas': 'com gás', 's/gas': 'sem gás', comb: 'combinado', wakame: 'wakamê', premiacao: 'premiação', comunicacoes: 'comunicações', familia: 'família', seguranca: 'segurança', bradesco: 'Bradesco', itau: 'Itaú'};
const nomeProduto = s => {
  const t = String(s ?? '').replace(/ · ref\..*$/, '').replace(/\s*-\s*UN$/i, '').replace(/\s+/g, ' ').trim(); if (t !== t.toUpperCase() && !/^Funcionario/.test(t)) return t;
  const x = t.toLowerCase().replace(/(?:[cs]\/)?[a-zà-ú]+/g, w => ACENTO[w] ?? w).replace(/\b(\d)\s?p$/, (m, n) => n + (n === '1' ? ' pessoa' : ' pessoas')); return x.charAt(0).toUpperCase() + x.slice(1);
};
const PRACAS = {B: 'Bar', '1': 'Balcão 1', '2': 'Balcão 2', C: 'Cozinha', '?': 'Sem praça'}, PRACA_DIZ = {B: 'bebidas e drinques', '1': 'sushis, sashimis e combinados', '2': 'enrolados, temakis e tartares', C: 'quentes e sobremesas', '?': 'produto sem impressora no cadastro'};
const DEMORA_CONTA = 8, SEM_PEDIR = 45, SEM_PRIMEIRO = 10;   // medidos nas mesas da casa

// A planta que já existia, com o que faltava nela: a 14 ao lado da 15 e a mesa comprida da parede, que são três (24, 23 e 22).
const MAPA = (() => {
  const fora = new Set([24]), ms = MAPA_SALAO.mesas.filter(m => !fora.has(m.n)).map(m => ({n: m.n, x: m.x, y: m.y, w: m.w, h: m.h, tipo: m.tipo, praca: m.praca, vizinhas: m.vizinhas}));
  ms.push({n: 24, x: 92, y: 331, w: 80, h: 62, tipo: 'mesa', praca: 'praca-3'}, {n: 23, x: 92, y: 398, w: 80, h: 62, tipo: 'mesa', praca: 'praca-3'}, {n: 22, x: 92, y: 465, w: 80, h: 62, tipo: 'mesa', praca: 'praca-3'}, {n: 14, x: 298, y: 834, w: 64, h: 72, tipo: 'mesa', praca: 'praca-3'});
  const pracas = MAPA_SALAO.pracas.map(p => ({id: p.id, nome: p.nome.replace('Praça Varanda', 'Varanda'), mesas: ms.filter(m => m.praca === p.id).map(m => m.n).sort((a, b) => a - b)}));
  return {mesas: ms, pracas, w: MAPA_SALAO.planta.w, div: MAPA_SALAO.planta.divisoria_y, h: MAPA_SALAO.planta.h};
})();
// O cadastro do caixa diz que as mesas 60 a 66 são da varanda; a 61 e a 63 não estão na planta desenhada.
// A 5 e a 16 só aparecem em noite cheia; ficam na praça das duas vizinhas de número. A 7 e a 18 estão entre duas praças: seguem sem praça.
const EXTRAS = {5: 'Praça 1', 16: 'Praça 3'}, pracaDaMesa = n => MAPA.pracas.find(p => p.mesas.includes(n))?.nome ?? EXTRAS[n] ?? (n >= 60 && n < 70 ? 'Varanda' : null);
const VARANDA = [60, 61, 62, 63, 64, 65, 66], MALHA = malhaDoSalao([...MAPA.mesas, {n: 61, x: 400, y: 1470}, {n: 63, x: 400, y: 1625}], [VARANDA, [41, 42, 43, 44, 45], [51, 52, 53, 54, 55]], [[1, 60], [55, 66]]);
const mesasDa = nome => nome === 'Varanda' ? VARANDA : MAPA.pracas.find(p => p.nome === nome)?.mesas ?? [];

// ── quem lança ─────────────────────────────────────────────────────────────────────────────────────────────────────
// O nome é o do login do caixa, só o primeiro. Caixa e operador não são garçom. Quem é o maître, quem usa login emprestado e a grafia
// certa dos nomes vêm da nuvem (casa), não ficam neste arquivo.
const NOMES = new Map(), VAZIA = {maitre: '', extra: {}, nomes: {}}, daCasa = () => E.casa ?? VAZIA, ehMaitre = c => !!c && c === daCasa().maitre;
const daEquipe = c => ehMaitre(c) || /^10[5-9]\d$/.test(c);
const aprenderNomes = xs => {for (const [c, n] of xs ?? []) if (n) NOMES.set(c, /^(CAIXA|OPERADOR|DELIVERY|SALAO|TESTE|TEKNISA)/i.test(n) ? 'Caixa' : daCasa().nomes[n.split(' ')[0].toLowerCase()] ?? n.split(' ')[0].charAt(0).toUpperCase() + n.split(' ')[0].slice(1).toLowerCase());};
const quem = c => c ? daCasa().extra[c] ?? NOMES.get(c) ?? 'Login ' + c : '';
const juntar = xs => xs.join(', ').replace(/, ([^,]*)$/, ' e $1');
/** Quem mais lançou na mesa; no empate, quem lançou por último. */
function quemAtende(ls) {const n = new Map(); for (const x of ls) if (daEquipe(x[2])) n.set(x[2], (n.get(x[2]) ?? 0) + 1); if (!n.size) return null; const mx = Math.max(...n.values()); for (let i = ls.length - 1; i >= 0; i--) if (n.get(ls[i][2]) === mx) return ls[i][2]; return null;}

// ── endereço ───────────────────────────────────────────────────────────────────────────────────────────────────────
const params = () => new URLSearchParams((globalThis.location?.hash ?? '').split('?')[1] ?? '');
const irPara = (v, x = {}) => '#/copiloto?' + new URLSearchParams({unidade: 'ITAIM', menu: 'salao', salao_view: v, ...x}).toString();
const diaValido = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d + 'T12:00:00Z'));

// ── o que vem do caixa ─────────────────────────────────────────────────────────────────────────────────────────────
const E = {casa: null, dias: new Map(), serie: null, ritmo: null, memoria: null, turnos: new Map(), premio: new Map(), escalas: new Map(), ofertas: null, filme: null, conta: new Map(), escolha: {}, copiado: 0, ano: null, combinados: null, combinando: false, erroComb: null, controle: new Map(), pedindo: new Set(), proxima: new Map(), falha: new Map(), veValores: null, ultimo: null, dica: {}, aberto: null, enviando: null, erroEnvio: null};
const noNavegador = typeof document !== 'undefined' && typeof fetch === 'function';
function buscar(chave, url, cada, guarda) {
  if (!noNavegador || E.pedindo.has(chave) || (E.proxima.get(chave) ?? 0) > performance.now()) return;
  E.pedindo.add(chave); E.proxima.set(chave, performance.now() + cada);
  fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(12000)})
    .then(async r => {const v = await r.json().catch(() => null); if (!r.ok || !v) throw Object.assign(Error('HTTP'), {codigo: r.status}); if (v.casa) E.casa = v.casa; guarda(v); E.falha.delete(chave); if (typeof v.ve_valores === 'boolean') E.veValores = v.ve_valores;})
    .catch(x => {E.falha.set(chave, x?.codigo ?? 0); E.proxima.set(chave, performance.now() + Math.min(cada, 30000));})
    .finally(() => {E.pedindo.delete(chave); redesenhar();});
}
const pedirDia = (d, hoje) => {const t = E.dias.get(d); if (t?.completo === 1 && d !== hoje) return; buscar('dia:' + d, '/api/salao-gestao/dia?dia=' + d, d === hoje ? 60_000 : 300_000, v => {if (v.schema === 'salao-gestao-dia@1') {aprenderNomes(v.operacao?.garcons); E.dias.set(d, v);}});};
const pedirSerie = () => buscar('serie', '/api/salao-gestao/dias?n=49', 20 * 60_000, v => {if (v.schema === 'salao-gestao-dias@1') E.serie = v.dias;});
const pedirControle = (de, ate) => buscar('controle:' + de + ':' + ate, '/api/salao-gestao/descontos?de=' + de + '&ate=' + ate, pula(de, 7) >= ate ? 60_000 : 5 * 60_000, v => {if (v.schema === 'salao-gestao-descontos@1') {for (const d of v.dias) aprenderNomes(d.operacao.garcons); E.controle.set(de + ':' + ate, v);}});
const pedirRitmo = () => buscar('ritmo', '/api/salao-gestao/ritmo?n=42', 3 * 3600_000, v => {if (v.schema === 'salao-gestao-ritmo@1') {E.ritmo = v.dias; E.memoria = null; E.conta.clear();}});
const pedirTurno = d => buscar('turno:' + d, '/api/salao-gestao/turno?dia=' + d, 15 * 60_000, v => {if (v.schema === 'salao-gestao-turno@1') E.turnos.set(d, v);});
const pedirPremio = (de, ate) => buscar('premio:' + de + ':' + ate, '/api/salao-gestao/premiacao?de=' + de + '&ate=' + ate, 120_000, v => {if (v.schema === 'salao-gestao-premiacao@1') {for (const d of v.dias) aprenderNomes(d.garcons); E.premio.set(de + ':' + ate, v);}});
const pedirEscala = (de, ate) => buscar('escala:' + de + ':' + ate, '/api/salao-gestao/escala?de=' + de + '&ate=' + ate, 3600_000, v => {if (v.schema === 'salao-gestao-escala@1') E.escalas.set(de + ':' + ate, v);});
const pedirOfertas = () => buscar('ofertas', '/api/salao-gestao/ofertas', 3 * 3600_000, v => {if (v.schema === 'salao-gestao-ofertas@1') E.ofertas = v;});
const pedirAno = () => buscar('ano', '/api/salao-gestao/ano', 6 * 3600_000, v => {if (v.schema === 'salao-gestao-ano@1') {E.ano = v; E.conta.clear();}});
/** Guarda uma conta pesada enquanto a pergunta for a mesma (a tela se redesenha a cada 20 s). */
const umaVez = (chave, faz) => {if (!E.conta.has(chave)) {if (E.conta.size > 60) E.conta.clear(); E.conta.set(chave, faz());} return E.conta.get(chave);};

// ── a casa agora ───────────────────────────────────────────────────────────────────────────────────────────────────
function leituraViva(v, agora) {
  return v?.schema === 'deliveryos-salao-observacao@1' && v.unit === 'ITAIM' && v.status === 'OBSERVED_SHADOW' && v.complete === false && v.autoriza_producao === false && Number.isFinite(v.observed_at) && v.observed_at <= agora && agora - v.observed_at <= 180_000
    && Array.isArray(v.mesas) && Array.isArray(v.linhas) && new Set(v.mesas.map(m => m.mesa)).size === v.mesas.length && v.mesas.every(m => Number.isSafeInteger(m.mesa) && m.mesa > 0) ? v : null;
}
/** Une as duas leituras. A do caixa só vale até 6 min; passou disso, a tela volta a mostrar apenas a ao vivo e diz isso. */
export function casaAgora(v, caixa, agora) {
  const viva = leituraViva(v, agora), dia = diaDe(agora), cx = caixa?.dia === dia && caixa.operacao && Number.isFinite(caixa.capturado) && agora - caixa.capturado <= 360_000 && caixa.capturado <= agora + 60_000 ? caixa : null;
  const m = new Map();
  if (viva) for (const s of viva.mesas) {
    const ls = viva.linhas.filter(i => i.mesa === s.mesa), horas = ls.map(i => i.lancado).filter(t => Number.isFinite(t) && t > 0 && t <= agora);
    m.set(s.mesa, {n: s.mesa, pessoas: Number.isSafeInteger(s.pessoas) ? s.pessoas : null, abriu: s.abertura, ultimo: horas.length ? Math.max(...horas) : null, conta: null, itens: ls.reduce((a, i) => a + (Number(i.quantidade) || 0), 0), ref: s.ref});
  }
  if (cx) {
    const t0 = Date.parse(dia + 'T00:00:00-03:00'), t = min => min === null ? null : t0 + min * 60000;
    for (const [, n, pessoas, abre, pede, itens, , ultimo] of cx.operacao.abertas) {
      const tem = m.get(n);
      if (tem) {tem.conta ??= t(pede); tem.pessoas ??= pessoas || null; continue;}
      // Só o caixa vê esta mesa: a ao vivo a solta quando a conta é pedida. Fica à vista enquanto a leitura do caixa for fresca;
      // passou de 3 min, só fica a que pediu a conta. Assim ela não pisca entre uma leitura e outra.
      if (pede !== null || !viva || agora - cx.capturado <= 200_000) m.set(n, {n, pessoas: pessoas || null, abriu: t(abre), ultimo: t(ultimo), conta: t(pede), itens, ref: null});
    }
  }
  if (cx) {
    const t0 = Date.parse(dia + 'T00:00:00-03:00'), refDe = new Map(cx.operacao.abertas.map(a => [a[1], a[0]])), por = new Map(); for (const x of cx.operacao.lanc) {if (!por.has(x[0])) por.set(x[0], []); por.get(x[0]).push(x);}
    for (const x of m.values()) {
      const ls = por.get(refDe.get(x.n)) ?? [], ha = f => {const y = ls.filter(l => f.test(l[3])).at(-1); return y ? Math.max(0, (agora - t0) / 60000 - y[1]) : null;};
      x.lanc = ls; x.rc = refDe.get(x.n) ?? null; x.quem = quemAtende(ls); x.marcos = ls.length ? {ultimo: x.ultimo === null ? ha(/./) : (agora - x.ultimo) / 60000, prato: ha(/p/), bebida: ha(/b/), sobremesa: ha(/s/), cafe: ha(/c/), conta: x.conta === null ? null : (agora - x.conta) / 60000} : null;
    }
  }
  const todas = [...m.values()], mesas = todas.filter(x => x.n < MESA_SEM_LUGAR).sort((a, b) => a.n - b.n), sem = todas.filter(x => x.n >= MESA_SEM_LUGAR);
  return {viva, cx, dia, tem: !!(viva || cx), mesas, sem, pessoas: mesas.reduce((s, x) => s + (x.pessoas ?? 0), 0), semPessoas: mesas.filter(x => x.pessoas === null).length, lidoEm: Math.max(viva?.observed_at ?? 0, viva ? 0 : cx?.capturado ?? 0) || null};
}
export function sinaisDe(x, agora) {
  const ha = t => (agora - t) / 60000;
  if (x.conta !== null && ha(x.conta) >= DEMORA_CONTA) return {tipo: 'conta', min: ha(x.conta), diz: 'pediu a conta há ' + dura(ha(x.conta))};
  if (x.conta !== null) return null;
  if (x.ultimo === null && x.itens === 0 && ha(x.abriu) >= SEM_PRIMEIRO) return {tipo: 'primeiro', min: ha(x.abriu), diz: 'aberta há ' + dura(ha(x.abriu)) + ' e sem pedido'};
  if (x.ultimo !== null && ha(x.ultimo) >= SEM_PEDIR) return {tipo: 'silencio', min: ha(x.ultimo), diz: 'sem pedido novo há ' + dura(ha(x.ultimo))};
  return null;
}
const ORDEM = {conta: 0, primeiro: 1, silencio: 2};
const paraOlhar = (c, agora) => c.mesas.map(x => ({x, s: sinaisDe(x, agora)})).filter(y => y.s).sort((a, b) => ORDEM[a.s.tipo] - ORDEM[b.s.tipo] || b.s.min - a.s.min);

// ── peças ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const ABAS = [['agora', 'Agora', 'agora', {}], ['pracas', 'Praças', 'resultados', {ver: 'pracas'}], ['equipe', 'Garçons', 'equipe', {}], ['dia', 'Dia', 'resultados', {}], ['movimento', 'Movimento', 'resultados', {ver: 'movimento'}], ['comandas', 'Pedidos', 'comandas', {}], ['tv', 'TV', 'tv', {}]];
const nav = qual => '<nav class="sg-abas" aria-label="Partes do Salão">' + ABAS.map(([id, nome, v, x]) => '<a href="' + e(irPara(v, x)) + '"' + (id === qual ? ' aria-current="page"' : '') + '>' + nome + '</a>').join('') + '</nav>';
// Descontos e cortesias moram na Gestão (decisão do César, 02/01): nada deles aparece no Salão, nem para dono e gerência.
const GESTAO = '#/copiloto?unidade=ITAIM&menu=gestao', naGestao = () => '<nav class="sg-volta" aria-label="Você está na Gestão"><a href="' + e(GESTAO) + '">Gestão</a></nav><h2 class="sg-pagina">Descontos e cortesias</h2>';
const aviso = (t, tipo = '') => '<p class="sg-aviso"' + (tipo ? ' data-tipo="' + tipo + '"' : '') + '>' + t + '</p>';
const bloco = (titulo, corpo, {id = '', sub = ''} = {}) => '<section class="sg-bloco"' + (id ? ' data-sg-' + id : '') + '><h3>' + e(titulo) + '</h3>' + (sub ? '<p class="sg-sub">' + sub + '</p>' : '') + corpo + '</section>';
const seletor = (id, nome, opcoes, atual) => '<div class="sg-seg" role="group" aria-label="' + e(nome) + '">' + opcoes.map(([v, r]) => '<button type="button" data-sg-escolha="' + e(id + ':' + v) + '" aria-pressed="' + (String(v) === String(atual)) + '">' + e(r) + '</button>').join('') + '</div>';
const gaveta = (id, titulo, corpo) => '<details class="sg-gaveta" id="sg-' + id + '"><summary>' + titulo + '</summary>' + corpo + '</details>';

/** O chão das duas plantas: salão, varanda e os lugares que ajudam a se achar. */
function piso() {
  const K = .76, Y = y => y * K, H = Math.round(Y(MAPA.h)), div = Y(MAPA.div);
  return '<path class="sg-piso" d="M6 18a12 12 0 0 1 12-12H612a12 12 0 0 1 12 12V' + (div - 16).toFixed(0) + 'a12 12 0 0 1-12 12H18a12 12 0 0 1-12-12Z"/><path class="sg-piso sg-piso-fora" d="M6 ' + (div + 18).toFixed(0) + 'a12 12 0 0 1 12-12H612a12 12 0 0 1 12 12V' + (H - 18) + 'a12 12 0 0 1-12 12H18a12 12 0 0 1-12-12Z"/>'
    + '<rect class="sg-balcao" x="160" y="' + Y(64).toFixed(0) + '" width="312" height="' + Y(58).toFixed(0) + '" rx="8"/><text class="sg-lugar" x="316" y="' + Y(103).toFixed(0) + '">Bar</text><rect class="sg-balcao" x="40" y="' + Y(868).toFixed(0) + '" width="100" height="' + Y(364).toFixed(0) + '" rx="10"/><text class="sg-lugar" transform="translate(98 ' + Y(1050).toFixed(0) + ') rotate(-90)">Sushi</text><text class="sg-lugar" x="92" y="' + Y(1345).toFixed(0) + '">Varanda</text>';
}
function desenhoDaPlanta(c, agora, {porQuem = false, toque = true} = {}) {
  const K = .76, Y = y => y * K, por = new Map(c.mesas.map(x => [x.n, x])), H = Math.round(Y(MAPA.h));
  const mesa = m => {
    const x = por.get(m.n), s = x && toque ? sinaisDe(x, agora) : null, est = !x ? 'livre' : x.conta !== null ? 'conta' : 'gente', h = Math.max(38, m.h * K), y0 = Y(m.y) - h / 2, x0 = m.x - m.w / 2, tempo = !x ? '' : porQuem ? (x.quem ? quem(x.quem) : x.itens ? '…' : 'nova') : dura((agora - x.abriu) / 60000).replace('\u00a0min', '′'), duas = x && h >= 52 && m.w >= 60;
    const diz = 'Mesa ' + m.n + (x ? ', ' + (x.pessoas === null ? 'pessoas não informadas' : plural(x.pessoas, 'pessoa', 'pessoas')) + ', há ' + dura((agora - x.abriu) / 60000) + (x.conta !== null ? ', conta pedida às ' + relogio(x.conta) : '') + (s && s.tipo !== 'conta' ? ', ' + s.diz : '') + (x.quem ? ', atendida por ' + quem(x.quem) : '') : ', livre');
    return (toque ? '<a href="' + e(irPara('mesa', {mesa: m.n})) + '" aria-label="' + e(diz) + '">' : '') + '<g class="sg-mesa" data-mesa="' + m.n + '" data-estado="' + est + '"' + (s ? ' data-olhar="' + s.tipo + '"' : '') + '><rect x="' + x0 + '" y="' + y0.toFixed(1) + '" width="' + m.w + '" height="' + h.toFixed(1) + '" rx="' + (m.tipo === 'balcao' ? 19 : 11) + '"/>'
      + '<text class="sg-mesa-n" x="' + m.x + '" y="' + (Y(m.y) + (duas ? -4 : 10)).toFixed(1) + '">' + m.n + '</text>' + (duas ? '<text class="sg-mesa-t"' + (porQuem && tempo.length > 5 ? ' data-longo="' + (m.w < 74 ? 2 : 1) + '"' : '') + ' x="' + m.x + '" y="' + (Y(m.y) + 22).toFixed(1) + '">' + e(tempo) + '</text>' : '') + (s ? '<circle cx="' + (x0 + m.w - 8) + '" cy="' + (y0 + 8).toFixed(1) + '" r="6.5"/>' : '') + '</g>' + (toque ? '</a>' : '');
  };
  return '<svg class="sg-planta" viewBox="0 0 ' + MAPA.w + ' ' + H + '" role="' + (toque ? 'group' : 'img') + '" aria-label="Planta do salão e da varanda">' + piso() + MAPA.mesas.map(mesa).join('') + '</svg>';
}
function planta(c, agora) {
  const porQuem = E.escolha.planta === 'quem', desenho = desenhoDaPlanta(c, agora, {porQuem});
  const sobra = c.mesas.filter(x => !MAPA.mesas.some(m => m.n === x.n));
  const trocar = c.mesas.some(x => x.quem) ? seletor('planta', 'O que mostrar em cada mesa', [['tempo', 'Tempo de mesa'], ['quem', 'Garçom']], porQuem ? 'quem' : 'tempo') : '';
  return '<div class="sg-planta-caixa">' + trocar + desenho + '<p class="sg-legenda"><span data-estado="gente">com gente</span><span data-estado="conta">pediu a conta</span><span data-estado="livre">livre</span><span data-estado="olhar">vale olhar</span></p>' + (sobra.length ? '<p class="sg-sub">Com gente e fora da planta: ' + sobra.map(x => '<a href="' + e(irPara('mesa', {mesa: x.n})) + '">mesa ' + x.n + '</a>' + (pracaDaMesa(x.n) ? ', na ' + pracaDaMesa(x.n).toLowerCase() : '')).join('; ') + '.</p>' : '') + '</div>';
}
const porPraca = (c, agora, {grande = false} = {}) => {
  const gente = pracasAgora(c, agora);
  const por = new Map(c.mesas.map(x => [x.n, x])), fora = c.mesas.filter(x => !MAPA.mesas.some(m => m.n === x.n)).map(x => x.n), grupos = fora.length ? [...MAPA.pracas, {nome: 'Fora da planta', mesas: fora}] : MAPA.pracas;
  return '<div class="sg-pracas' + (grande ? ' sg-pracas-tv' : '') + '">' + grupos.map(p => {const on = p.mesas.filter(n => por.has(n)); const la = gente.find(y => y.nome === p.nome)?.quem ?? []; return '<section><h4>' + e(p.nome) + ' <small>' + (on.length ? inteiro(on.length) + ' de ' + inteiro(p.mesas.length) + (la.length ? ', ' + e(juntar(la.slice(0, 2).map(y => quem(y[0])))) : '') : 'livre') + '</small></h4><div>' + p.mesas.map(n => {const x = por.get(n), s = x ? sinaisDe(x, agora) : null; return '<a class="sg-ficha" data-pick="' + n + '" data-estado="' + (!x ? 'livre' : x.conta !== null ? 'conta' : 'gente') + '"' + (s ? ' data-olhar="' + s.tipo + '"' : '') + ' href="' + e(irPara('mesa', {mesa: n})) + '" aria-label="Mesa ' + n + (x ? ', há ' + dura((agora - x.abriu) / 60000) : ', livre') + '"><b>' + n + '</b>' + (x ? '<small>' + e(dura((agora - x.abriu) / 60000).replace('\u00a0min', '′')) + '</small>' : '') + '</a>';}).join('') + '</div></section>';}).join('') + '</div>';
};

/** Colunas de meia em meia hora, com a linha do normal por cima. Uma escala só. Tocar numa coluna conta o que ela tem. */
function curva({id, valores, normal = null, de = 2, ate = 28, nome, normalNome, extra = null, altura = 150}) {
  const W = 360, M = {e: 26, d: 6, c: 18, b: 22}, n = ate - de, passo = (W - M.e - M.d) / n, maxV = Math.max(4, ...valores.slice(de, ate), ...(normal ?? []).slice(de, ate).filter(Number.isFinite)), topo = [4, 6, 8, 10, 12, 16, 20, 24, 30, 40, 50, 60, 80, 100, 120].find(x => x >= maxV) ?? Math.ceil(maxV / 50) * 50;
  const y = v => M.c + (altura - M.c - M.b) * (1 - v / topo), x = k => M.e + (k - de) * passo, base = y(0), pico = valores.slice(de, ate).reduce((m, v, i) => v > m[0] ? [v, i + de] : m, [0, -1]), sel = E.dica[id];
  const barra = k => {const v = valores[k] ?? 0; if (!(v > 0)) return ''; const h = base - y(v), larg = Math.min(24, passo - 2), r = Math.min(4, larg / 2, h); return '<path class="sg-barra" data-k="' + k + '"' + (sel === k ? ' data-sel' : '') + ' d="M' + (x(k) + 1).toFixed(1) + ' ' + base.toFixed(1) + 'v' + (-(h - r)).toFixed(1) + 'q0 ' + (-r).toFixed(1) + ' ' + r.toFixed(1) + ' ' + (-r).toFixed(1) + 'h' + (larg - 2 * r).toFixed(1) + 'q' + r.toFixed(1) + ' 0 ' + r.toFixed(1) + ' ' + r.toFixed(1) + 'v' + (h - r).toFixed(1) + 'z"/>';};
  const eixoY = [0, topo / 2, topo].map(v => '<line class="sg-grade" x1="' + M.e + '" x2="' + (W - M.d) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/><text class="sg-eixo" x="' + (M.e - 6) + '" y="' + (y(v) + 3.5).toFixed(1) + '" text-anchor="end">' + inteiro(v) + '</text>').join('');
  const eixoX = []; for (let k = de; k <= ate; k++) {const min = INICIO + k * MEIA; if (min % 120 === 0) eixoX.push('<text class="sg-eixo" x="' + x(k).toFixed(1) + '" y="' + (altura - 6) + '" text-anchor="middle">' + (min / 60) % 24 + 'h</text>');}
  const pontos = normal ? normal.map((v, k) => [k, v]).filter(([k, v]) => k >= de && k < ate && Number.isFinite(v)) : [];
  const linha = pontos.length > 1 ? '<polyline class="sg-normal" points="' + pontos.map(([k, v]) => (x(k) + passo / 2).toFixed(1) + ',' + y(v).toFixed(1)).join(' ') + '"/>' : '';
  const alvo = Array.from({length: n}, (_, i) => i + de).map(k => '<rect class="sg-alvo" data-sg-curva="' + id + '" data-k="' + k + '" x="' + x(k).toFixed(1) + '" y="0" width="' + passo.toFixed(2) + '" height="' + altura + '"/>').join('');
  const rot = pico[1] >= 0 ? '<text class="sg-pico" x="' + Math.min(W - 14, Math.max(M.e + 8, x(pico[1]) + passo / 2)).toFixed(1) + '" y="' + Math.max(10, y(Math.max(pico[0], ...[-1, 0, 1].map(i => normal?.[pico[1] + i]).filter(Number.isFinite))) - 6).toFixed(1) + '" text-anchor="middle">' + inteiro(pico[0]) + '</text>' : '';
  const conta = k => hm(INICIO + k * MEIA) + ' às ' + hm(INICIO + (k + 1) * MEIA) + ': ' + plural(valores[k] ?? 0, nome[0], nome[1]) + (extra ? ', ' + extra(k) : '') + '.' + (normal && Number.isFinite(normal[k]) ? ' ' + normalNome[0].toUpperCase() + normalNome.slice(1) + ': ' + inteiro(Math.round(normal[k])) + '.' : '');
  const k0 = sel ?? (pico[1] >= 0 ? pico[1] : null);
  const tab = '<table class="sg-tabela"><thead><tr><th>Meia hora</th><th>' + e(nome[1][0].toUpperCase() + nome[1].slice(1)) + '</th>' + (normal ? '<th>' + e(normalNome) + '</th>' : '') + '</tr></thead><tbody>' + Array.from({length: n}, (_, i) => i + de).filter(k => (valores[k] ?? 0) > 0 || (normal?.[k] ?? 0) > 0).map(k => '<tr><th>' + hm(INICIO + k * MEIA) + '</th><td>' + inteiro(valores[k] ?? 0) + '</td>' + (normal ? '<td>' + (Number.isFinite(normal[k]) ? inteiro(Math.round(normal[k])) : '—') + '</td>' : '') + '</tr>').join('') + '</tbody></table>';
  return '<figure class="sg-curva"><svg viewBox="0 0 ' + W + ' ' + altura + '" role="img" aria-label="' + e(nome[1] + ' de meia em meia hora') + '">' + eixoY + valores.map((_, k) => k >= de && k < ate ? barra(k) : '').join('') + linha + rot + eixoX.join('') + alvo + '</svg>'
    + '<figcaption>' + (normal ? '<span class="sg-chave" data-c="dia">este dia</span><span class="sg-chave" data-c="normal">' + e(normalNome) + '</span>' : '') + '<output data-sg-dica="' + id + '">' + (k0 === null ? '' : e((sel === undefined ? 'Pico: ' : '') + conta(k0))) + '</output></figcaption>' + gaveta('num-' + id, 'Ver em números', tab) + '</figure>';
}

// ── o normal da casa ───────────────────────────────────────────────────────────────────────────────────────────────
/** Mediana dos últimos cinco dias iguais na semana, antes do dia pedido, com movimento e sem feriado. Menos de três não vira referência. */
export function normalDe(d, serie) {
  const todos = (serie ?? []).filter(x => x.c === 1 && x.d < d && diaSem(x.d) === diaSem(d) && x.r.a.m + x.r.j.m > 0), comuns = todos.filter(x => !dataEspecial(x.d)), iguais = (comuns.length >= 3 ? comuns : todos).slice(-5); if (iguais.length < 3) return null;
  const faixa = k => Array.from({length: FAIXAS}, (_, i) => mediana(iguais.map(x => x.r[k][i]))), b = (t, k) => mediana(iguais.map(x => x.r[t][k]));
  const chegada = iguais.map(x => {let s = 0; return x.r.n.map(v => s += v);});
  return {n: iguais.length, nome: (diaSem(d) % 6 === 0 ? 'um ' : 'uma ') + DIAS[diaSem(d)] + ' normal', o: faixa('o'), g: faixa('g'), chegou: Array.from({length: FAIXAS}, (_, i) => mediana(chegada.map(c => c[i]))), pessoas: mediana(iguais.map(x => x.r.a.p + x.r.j.p)), mesas: mediana(iguais.map(x => x.r.a.m + x.r.j.m)), itens: mediana(iguais.map(x => x.r.a.i + x.r.j.i)), a: {p: b('a', 'p'), m: b('a', 'm'), t: b('a', 't')}, j: {p: b('j', 'p'), m: b('j', 'm'), t: b('j', 't')}, total: mediana(iguais.map(x => x.x?.total).filter(Number.isFinite))};
}
const diferenca = (v, ref) => {if (!Number.isFinite(v) || !ref) return ''; const p = Math.round((v / ref - 1) * 100); return p === 0 ? 'igual ao normal' : Math.abs(p) + '% ' + (p > 0 ? 'acima' : 'abaixo') + ' do normal';};

// ── telas ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function telaAgora(v, agora) {
  const hoje = diaDe(agora); pedirDia(hoje, hoje); pedirSerie(); pedirRitmo(); pedirTurno(hoje); pedirOfertas();
  const cx = E.dias.get(hoje), c = casaAgora(v, cx, agora);
  const ult = (E.serie ?? []).filter(x => x.d < hoje && x.r.a.m + x.r.j.m > 0).at(-1);
  const ultimoDia = ult ? '<p class="sg-sub">Último dia com movimento: <a href="' + e(irPara('resultados', {dia: ult.d})) + '">' + e(semana(ult.d) + ', ' + ddmm(ult.d)) + '</a>, com ' + plural(ult.r.a.p + ult.r.j.p, 'pessoa', 'pessoas') + ' em ' + plural(ult.r.a.m + ult.r.j.m, 'mesa', 'mesas') + '.</p>' : '';
  if (!c.tem) {
    const caixaLeu = cx?.tem && Number.isFinite(cx.capturado);
    return '<div class="sg-topo"><h2>Sem leitura do salão agora</h2><p class="sg-sub">' + e(caixaLeu ? 'Última leitura do caixa às ' + relogio(cx.capturado) + '.' : salaoSourceMessage(v?.reason) + '') + ' Nenhum número foi estimado.</p>' + ultimoDia + '</div>' + resumoHoje(cx, agora) + alinhamento(agora);
  }
  if (!c.mesas.length) {
    const houve = cx?.operacao?.contas?.some(x => x[1] < MESA_SEM_LUGAR);
    return '<div class="sg-topo"><h2>' + (houve ? 'Nenhuma mesa com gente agora' : 'Nenhuma mesa aberta hoje') + '</h2><p class="sg-sub">Atualizado às ' + e(relogio(c.lidoEm)) + '.</p>' + (houve ? '' : ultimoDia) + '</div>' + (houve ? resumoHoje(cx, agora) : '') + alinhamento(agora);
  }
  const conta = c.mesas.filter(x => x.conta !== null), n = normalDe(hoje, E.serie), k = Math.floor((minutoDe(agora, hoje) - INICIO) / MEIA), usual = n && k >= 0 && k < FAIXAS ? Math.round(n.o[k]) : null;
  const frase = plural(c.pessoas, 'pessoa', 'pessoas') + (c.semPessoas ? ' (falta informar em ' + plural(c.semPessoas, 'mesa', 'mesas') + ')' : '') + (conta.length ? ', ' + plural(conta.length, 'mesa esperando a conta', 'mesas esperando a conta') : '') + '.' + (usual ? ' O normal de ' + DIAS[diaSem(hoje)] + ' a esta hora é ' + plural(usual, 'mesa', 'mesas') + '.' : '');
  const fluxo = c.cx ? ritmoAgora(c.cx, agora) : '', fecha = fechaPerto(c, cx, agora), sai = perto(c, agora), venda = fecha?.turno === 'j' ? vendaPerto(c, cx, agora) : null;
  return avisoDeImpressora(cx, c.mesas.map(x => x.n), agora) + '<div class="sg-topo"><h2>' + plural(c.mesas.length, 'mesa com gente', 'mesas com gente') + '</h2><p class="sg-frase">' + e(frase) + '</p>' + (fecha ? '<p class="sg-frase">O ' + TURNO[fecha.turno] + ' deve fechar perto de <b>' + inteiro(fecha.total) + ' pessoas</b>' + (venda ? ' e o dia perto de <b>' + dinheiro(Math.round(venda.total / 100) * 100, 0) + '</b>' : '') + '. A esta hora a conta erra ' + plural(fecha.erro, 'pessoa', 'pessoas') + (venda ? ' e ' + dinheiro(Math.round(venda.erro / 100) * 100, 0) : '') + ', em média.</p>' : '') + '<p class="sg-sub">Atualizado às ' + e(relogio(c.lidoEm)) + (c.cx ? '' : '. Sem a leitura do caixa agora: não dá para saber quem pediu a conta') + '.</p></div>'
    + chegouGente(c, agora) + fazerAgora(c, agora)
    + planta(c, agora) + gaveta('numero', 'Escolher a mesa pelo número', porPraca(c, agora))
    + mesasLivres(c, sai, agora)
    + fluxo + (c.sem.length ? '<p class="sg-sub">' + e(plural(c.sem.length, 'conta sem mesa aberta', 'contas sem mesa abertas')) + ' (' + c.sem.map(x => x.n).join(', ') + '): equipe, casa ou encomenda. Não entram em mesas nem em pessoas.</p>' : '')
    + resumoHoje(cx, agora);
}
const livresAgora = c => {const com = new Set(c.mesas.map(x => x.n)), l = MAPA.mesas.filter(m => !com.has(m.n)), mesas = l.filter(m => m.tipo === 'mesa').length; return {mesas, balcao: l.length - mesas};};
/** Reservas que a lista do Get In ainda tinha na última leitura deste turno. Lista velha não vale. */
function reservasQueFaltam(dia, agora) {
  const r = E.turnos.get(dia)?.reservas, f = r?.falta?.[turnoDoMin(minutoDe(agora, dia)) === 'a' ? 'almoco' : 'jantar']; return f?.[0] > 0 && agora - r.lido <= 75 * 60000 ? {n: f[0], pessoas: f[1], lido: r.lido} : null;
}
function mesasLivres(c, sai, agora) {
  const f = reservasQueFaltam(c.dia, agora); if (!sai && !f) return ''; const l = livresAgora(c);
  return bloco('Mesas livres', (f && l.mesas < f.n ? aviso('<b>Pode faltar mesa.</b> ' + plural(l.mesas, 'livre', 'livres') + ' para ' + plural(f.n, 'reserva que ainda não chegou', 'reservas que ainda não chegaram') + '.', 'olhar') : '')
    + '<p class="sg-frase"><b>' + plural(l.mesas, 'mesa', 'mesas') + '</b>' + (l.balcao ? ' e ' + plural(l.balcao, 'lugar', 'lugares') + ' de balcão' : '') + ' agora.' + (sai && Math.round(sai.em30) ? ' Devem liberar mais <b>' + inteiro(Math.round(sai.em30)) + '</b> em 30 minutos' + (Math.round(sai.em15) ? ', ' + inteiro(Math.round(sai.em15)) + ' em 15' : '') + '.' : '') + (sai?.perto.length ? ' Mais perto de sair: ' + juntar(sai.perto.map(p => '<a href="' + e(irPara('mesa', {mesa: p.n})) + '">mesa ' + p.n + '</a>')) + '.' : '') + '</p>'
    + (f ? '<p class="sg-frase">Ainda ' + (f.n === 1 ? 'falta chegar 1 reserva' : 'faltam chegar ' + inteiro(f.n) + ' reservas') + ', ' + plural(f.pessoas, 'pessoa', 'pessoas') + ', pela lista das ' + e(relogio(f.lido)) + '.</p>' : '')
    + '<p class="sg-sub">' + (sai ? 'Quem vai sair: pelo que aconteceu com as mesas mais parecidas nos últimos ' + inteiro(E.ritmo.length) + ' dias. ' : '') + 'Se juntarem mesas numa conta só, a outra aparece como livre.</p>', {id: 'liberar'});
}
/** Quantas pessoas o turno deve somar: as contas já pagas, mais quem está na mesa, mais o que costuma chegar depois desta hora. */
function fechaPerto(c, cx, agora) {
  if (!E.ritmo || !cx?.operacao) return null; const min = Math.floor(minutoDe(agora, c.dia)), turno = turnoDoMin(min);
  const ja = cx.operacao.contas.reduce((s, k) => s + (k[1] < MESA_SEM_LUGAR && turnoDoMin(k[3]) === turno ? k[2] : 0), 0) + c.mesas.reduce((s, x) => s + (turnoDoMin(minutoDe(x.abriu, c.dia)) === turno ? x.pessoas ?? 0 : 0), 0);
  return umaVez('fecha:' + c.dia + ':' + Math.floor(min / 5) + ':' + ja + ':' + E.ritmo.length, () => fechaCom(E.ritmo, c.dia, min, ja));
}
/** Quanto o dia deve vender, só para quem vê valor: as pessoas que já vieram, as previstas e o gasto normal de dias iguais. */
function vendaPerto(c, cx, agora) {
  if (!E.veValores || !E.ritmo || !E.serie || !cx?.operacao) return null; const min = Math.floor(minutoDe(agora, c.dia)), p = (f, g) => cx.operacao.contas.reduce((s, k) => s + (k[1] < MESA_SEM_LUGAR && f(k[3]) ? k[2] : 0), 0) + c.mesas.reduce((s, x) => s + (f(minutoDe(x.abriu, c.dia)) ? x.pessoas ?? 0 : 0), 0), almoco = p(m => turnoDoMin(m) === 'a'), ja = p(m => turnoDoMin(m) === 'j');
  return umaVez('venda:' + c.dia + ':' + Math.floor(min / 5) + ':' + ja + ':' + E.ritmo.length, () => vendaDoDia(E.serie.filter(x => x.c === 1 && Number.isFinite(x.x?.total)).map(x => ({d: x.d, p: x.r.a.p + x.r.j.p, v: x.x.total})), E.ritmo, c.dia, min, ja, almoco));
}
function perto(c, agora) {
  if (c.mesas.length < 6 || !(E.ritmo?.length >= 14)) return null; const t0 = minutoDe(agora, c.dia), xs = c.mesas.filter(x => x.marcos).map(x => estadoDaMesa(x, c, agora, t0)); if (xs.length < c.mesas.length * .8) return null;
  return umaVez('sai:' + c.dia + Math.floor(t0) + ':' + xs.map(x => x.n + (x.conta === null ? '' : 'c')).join(), () => {E.memoria ??= memoriaDaCasa(E.ritmo); return vaoLiberar(xs, E.memoria);});
}
function ritmoAgora(cx, agora) {
  const k = Math.floor((minutoDe(agora, cx.dia) - INICIO) / MEIA); if (k < 1 || k >= FAIXAS) return '';
  const f = cx.operacao.fluxo, q = p => Math.round((f[p]?.[k] ?? 0) + (f[p]?.[k - 1] ?? 0)), ps = ['B', '1', '2', 'C'].map(p => [p, q(p)]), max = Math.max(1, ...ps.map(x => x[1]));
  return bloco('Pedidos na cozinha e no bar', '<ul class="sg-barras">' + ps.map(([p, v]) => '<li><span>' + PRACAS[p] + '</span><i style="--v:' + (v / max * 100).toFixed(0) + '%"></i><b>' + inteiro(v) + '</b></li>').join('') + '</ul>', {id: 'ritmo', sub: 'Itens pedidos pelas mesas desde ' + hm(INICIO + (k - 1) * MEIA) + '. Pedido lançado não quer dizer prato servido.'});
}
function resumoHoje(cx, agora) {
  if (!cx?.operacao || !cx.operacao.contas.length && !cx.operacao.abertas.length) return '';
  const r = cx.resumo, p = r.a.p + r.j.p, n = normalDe(cx.dia, E.serie), k = Math.floor((minutoDe(Math.min(agora, cx.capturado), cx.dia) - INICIO) / MEIA), abertas = cx.operacao.abertas.filter(a => a[1] < MESA_SEM_LUGAR), gente = p + abertas.reduce((s, a) => s + a[2], 0), m = r.a.m + r.j.m + abertas.length, ref = n && k > 0 ? n.chegou[Math.min(FAIXAS - 1, k - 1)] : null, chegou = k > 0 ? r.n.slice(0, k).reduce((s, v) => s + v, 0) : null;
  return bloco('Hoje até agora', '<p class="sg-frase">' + plural(gente, 'pessoa', 'pessoas') + ' em ' + plural(m, 'mesa', 'mesas') + (ref && ref >= 10 && chegou !== null ? '. Até ' + hm(INICIO + k * MEIA) + ', ' + diferenca(chegou, ref) + ' de ' + DIAS[diaSem(cx.dia)] : '') + '.</p><p><a class="sg-botao" href="' + e(irPara('resultados')) + '">Ver o dia</a></p>', {id: 'hoje'});
}

function telaMesa(v, n, agora) {
  const hoje = diaDe(agora); pedirDia(hoje, hoje);
  if (!(n > 0)) return '<div class="sg-topo"><h2>Escolha uma mesa</h2><p class="sg-sub">Toque numa mesa na <a href="' + e(irPara('agora')) + '">planta</a>.</p></div>';
  const cx = E.dias.get(hoje), c = casaAgora(v, cx, agora), x = [...c.mesas, ...c.sem].find(y => y.n === n), praca = pracaDaMesa(n), s = x ? sinaisDe(x, agora) : null;
  const antes = (cx?.operacao?.contas ?? []).filter(k => k[1] === n).sort((a, b) => b[3] - a[3]);
  const voltar = '<p class="sg-volta"><a href="' + e(irPara('agora')) + '">Voltar para a planta</a></p>';
  const hist = antes.length ? bloco('Mais cedo nesta mesa', '<ul class="sg-linhas">' + antes.map(k => '<li><span>' + hm(k[3]) + ' às ' + hm(k[5]) + '</span><span>' + plural(k[2], 'pessoa', 'pessoas') + ', ' + plural(k[6], 'item', 'itens') + '</span></li>').join('') + '</ul>') : '';
  if (!x) return voltar + '<div class="sg-topo"><h2>Mesa ' + n + (c.tem ? ' livre' : '') + '</h2><p class="sg-sub">' + (praca ? e(praca) + '. ' : '') + (c.tem ? 'Nenhuma conta aberta nela agora.' : 'Sem leitura do salão agora.') + '</p></div>' + hist;
  const aoVivo = c.viva ? c.viva.linhas.filter(i => i.mesa === n) : [], linhas = aoVivo.length ? aoVivo : pedidosDoCaixa(c.cx).filter(i => i.mesa === n);
  const dado = (r, val) => '<div><dt>' + r + '</dt><dd>' + e(val) + '</dd></div>', mins = (agora - x.abriu) / 60000;
  return voltar + '<div class="sg-topo"><h2>Mesa ' + n + '</h2><p class="sg-frase">' + e((x.pessoas === null ? 'Pessoas não informadas' : plural(x.pessoas, 'pessoa', 'pessoas')) + ', há ' + dura(mins) + '.' + (x.conta !== null ? ' Pediu a conta às ' + relogio(x.conta) + '.' : '')) + '</p></div>'
    + mesaSemSair(cx, n, agora) + (s ? aviso('<b>' + e(s.diz[0].toUpperCase() + s.diz.slice(1)) + '.</b> ' + ({conta: 'Veja se a maquininha já chegou.', silencio: 'Vale passar e oferecer uma bebida, a sobremesa ou a conta.', primeiro: 'Veja se o primeiro pedido já foi anotado.'})[s.tipo], 'olhar') : '')
    + '<dl class="sg-dados">' + dado('Aberta às', relogio(x.abriu)) + dado('Último pedido', x.ultimo ? relogio(x.ultimo) : '—') + dado('Itens', inteiro(x.itens)) + dado(praca ? 'Praça' : 'Conta', praca ? praca.replace('Praça ', '') : 'sem mesa') + (x.quem ? dado('Quem atende', quem(x.quem)) : '') + (x.marcos && x.marcos.bebida !== null ? dado('Última bebida', faz(x.marcos.bebida)) : '') + '</dl>' + bloco('Pedidos desta mesa', linhas.length ? pedidosEmOrdem(linhas, cx, agora, false) : '<p class="sg-sub">Nenhum pedido lido ainda.</p>') + hist;
}
function pedidosDoCaixa(cx) {
  if (!cx?.operacao?.pedidos) return []; const t0 = Date.parse(cx.dia + 'T00:00:00-03:00'), mesa = new Map(cx.operacao.abertas.map(a => [a[0], a[1]]));
  return cx.operacao.pedidos.filter(p => mesa.has(p[0])).map(([r, min, sku, q]) => ({mesa: mesa.get(r), sku, produto: sku, quantidade: q, lancado: t0 + min * 60000}));
}
function pracasDoProduto(cx) {const m = new Map((cx?.operacao?.produtos ?? []).map(p => [p[0], p])); return sku => m.get(sku) ?? null;}
function pedidosEmOrdem(linhas, cx, agora, comMesa) {
  const acha = pracasDoProduto(cx), g = new Map(), t0 = cx?.dia ? Date.parse(cx.dia + 'T00:00:00-03:00') : 0, mesaDe = new Map((cx?.operacao?.abertas ?? []).map(a => [a[0], a[1]])), autor = new Map();
  for (const [r, min, , , cod] of cx?.operacao?.pedidos ?? []) if (cod && mesaDe.has(r)) {const k = mesaDe.get(r) + '|' + min; if (!autor.has(k)) autor.set(k, new Set()); autor.get(k).add(quem(cod));}
  const de = x => x.t ? [...autor.get(x.mesa + '|' + Math.floor((x.t - t0) / 60000)) ?? []].join(' e ') : '';
  for (const i of linhas) {const t = Number.isFinite(i.lancado) && i.lancado > 0 && i.lancado <= agora ? Math.floor(i.lancado / 60000) * 60000 : 0, k = t + '|' + (comMesa ? i.mesa : ''); if (!g.has(k)) g.set(k, {t, mesa: i.mesa, itens: new Map()}); const nome = nomeProduto(acha(i.sku)?.[1] ?? i.produto), y = g.get(k).itens; y.set(nome, {q: (y.get(nome)?.q ?? 0) + (Number(i.quantidade) || 0), p: acha(i.sku)?.[2] ?? ''});}
  return '<ol class="sg-pedidos">' + [...g.values()].sort((a, b) => b.t - a.t || a.mesa - b.mesa).map(x => '<li><div><b>' + (x.t ? e(relogio(x.t)) : 'sem hora') + '</b>' + (comMesa ? '<a href="' + e(irPara('mesa', {mesa: x.mesa})) + '">' + (x.mesa >= MESA_SEM_LUGAR ? 'Conta ' : 'Mesa ') + x.mesa + '</a>' : '') + (de(x) ? '<span>' + e(de(x)) + '</span>' : '') + '<small>' + (x.t ? e(faz((agora - x.t) / 60000)) : '') + '</small></div><p>' + [...x.itens].map(([nome, i]) => '<span>' + (i.q === 1 ? '' : e(decimalCurto(i.q)) + ' ') + e(nome) + (i.p ? ' <small>' + PRACAS[i.p] + '</small>' : '') + '</span>').join('') + '</p></li>').join('') + '</ol>';
}
const decimalCurto = q => Number.isInteger(q) ? inteiro(q) : decimal(q);
function telaPedidos(v, agora) {
  const hoje = diaDe(agora); pedirDia(hoje, hoje); const c = casaAgora(v, E.dias.get(hoje), agora), r = c.viva;
  if (!c.tem) return '<div class="sg-topo"><h2>Sem leitura dos pedidos agora</h2><p class="sg-sub">' + e(salaoSourceMessage(v?.reason) + '') + '</p></div>';
  const vistas = new Set(r?.mesas.map(m => m.mesa) ?? []), todos = [...(r?.linhas ?? []), ...pedidosDoCaixa(c.cx).filter(i => !vistas.has(i.mesa) && [...c.mesas, ...c.sem].some(m => m.n === i.mesa))];
  const ls = todos.sort((a, b) => (b.lancado ?? 0) - (a.lancado ?? 0)), corte = ls.slice(0, 120);
  return '<div class="sg-topo"><h2>Pedidos das mesas abertas</h2><p class="sg-sub">Atualizado às ' + e(relogio(c.lidoEm)) + '. Do mais novo para o mais antigo.</p></div>' + (corte.length ? pedidosEmOrdem(corte, E.dias.get(hoje), agora, true) : '<p class="sg-sub">Nenhum pedido aberto agora.</p>');
}

/** Antes de abrir (e de madrugada, depois de fechar) o dia novo ainda não tem nada: quem entra quer ver o que acabou. */
const semMovimentoAinda = (agora, hoje) => {const op = E.dias.get(hoje)?.operacao; return minutoDe(agora, hoje) < 690 && !(op?.contas.length || op?.abertas.length);};
function telaDia(agora) {
  const hoje = diaDe(agora), pedido = params().get('dia'), antesDeAbrir = semMovimentoAinda(agora, hoje), d = diaValido(pedido) && pedido <= hoje ? pedido : antesDeAbrir ? ultimoDiaCom(hoje) ?? hoje : hoje; pedirDia(hoje, hoje); pedirDia(d, hoje); pedirSerie(); pedirRitmo();
  const x = E.dias.get(d), antes = pula(d, -1), depois = pula(d, 1), lim = x?.de ?? E.serie?.[0]?.d ?? null, rotulo = k => e(semana(k).slice(0, 3) + ' ' + ddmm(k));
  const passos = '<nav class="sg-passos" aria-label="Trocar de dia">' + (!lim || antes >= lim ? '<a href="' + e(irPara('resultados', {dia: antes})) + '" rel="prev">' + rotulo(antes) + '</a>' : '<span></span>') + (d < hoje ? '<a href="' + e(irPara('resultados', depois === hoje && !antesDeAbrir ? {} : {dia: depois})) + '" rel="next">' + (depois === hoje ? 'hoje' : rotulo(depois)) + '</a>' : '<span></span>') + '</nav>';
  const titulo = t => passos + '<div class="sg-topo"><p class="sg-quando">' + e((d === hoje ? 'Hoje, ' : !diaValido(pedido) ? 'Último dia com movimento: ' : '') + semana(d) + ', ' + porExtenso(d)) + '</p><h2>' + t + '</h2>';
  if (!x) return titulo(E.falha.has('dia:' + d) ? 'Não consegui ler este dia' : 'Lendo o dia…') + '<p class="sg-sub">' + (E.falha.has('dia:' + d) ? 'Tento de novo em instantes.' : '') + '</p></div>';
  if (!x.tem && d === hoje && antesDeAbrir) return titulo('A casa ainda não abriu') + '<p class="sg-sub">O caixa começa a ser lido às 10h30.</p></div>';
  if (!x.tem) return titulo('Sem leitura guardada') + '<p class="sg-sub">O caixa não entregou este dia. Falta de leitura não é zero.</p></div>';
  const r = x.resumo, op = x.operacao, ab = op.abertas.filter(a => a[1] < MESA_SEM_LUGAR), m = r.a.m + r.j.m + ab.length, p = r.a.p + r.j.p + ab.reduce((s, a) => s + a[2], 0);
  if (!m) return titulo(d === hoje ? 'Nenhuma mesa até agora' : 'Casa sem movimento de mesa') + '<p class="sg-sub">Leitura do caixa às ' + e(relogio(x.capturado)) + '. ' + (r.s.m ? plural(r.s.m, 'conta sem mesa', 'contas sem mesa') + ' (equipe, casa ou encomenda).' : 'Nenhuma conta.') + '</p></div>';
  const fechado = x.completo === 1, n = normalDe(d, E.serie), k = Math.floor((minutoDe(x.capturado, d) - INICIO) / MEIA), ref = n ? fechado ? n.pessoas : k > 0 ? n.chegou[Math.min(FAIXAS - 1, k - 1)] : null : null, comp = ref && ref >= 10 ? diferenca(fechado ? p : r.n.slice(0, k).reduce((s, v) => s + v, 0), ref) : '';
  const cel = (a, j, f) => '<td>' + f(a) + '</td><td>' + f(j) + '</td>', porP = b => b.p ? decimal(b.i / b.p) : '—';
  const turnos = '<table class="sg-tabela sg-turnos"><thead><tr><th></th><th>Almoço</th><th>Jantar</th></tr></thead><tbody>' + [['Pessoas', b => inteiro(b.p)], ['Mesas', b => inteiro(b.m)], ['Itens por pessoa', porP], ['Tempo na mesa', b => dura(b.t)], ['Da conta ao pagamento', b => dura(b.e)]].map(([rot, f]) => '<tr><th>' + rot + '</th>' + cel(r.a, r.j, f) + '</tr>').join('') + '</tbody></table>' + (n ? '<p class="sg-sub">' + e(n.nome[0].toUpperCase() + n.nome.slice(1)) + ' tem ' + inteiro(Math.round(n.a.p)) + ' pessoas no almoço e ' + inteiro(Math.round(n.j.p)) + ' no jantar.</p>' : '');
  return titulo(plural(p, 'pessoa', 'pessoas') + ' em ' + plural(m, 'mesa', 'mesas')) + '<p class="sg-frase">' + (comp ? e(comp[0].toUpperCase() + comp.slice(1)) + ' de ' + e(DIAS[diaSem(d)]) + (fechado ? '' : ' até esta hora') + '. ' : '') + (r.pico?.[0] ? 'Mais cheia às ' + hm(r.pico[1]) + ', com ' + plural(r.pico[0], 'mesa', 'mesas') + '.' : '') + '</p>' + (fechado ? '' : '<p class="sg-sub">Parcial, lido às ' + e(relogio(x.capturado)) + '.</p>') + '</div>'
    + bloco('Mesas com gente ao longo do dia', curva({id: 'dia', valores: r.o, normal: n?.o ?? null, normalNome: n?.nome ?? '', nome: ['mesa', 'mesas'], extra: i => plural(r.g[i] ?? 0, 'pessoa', 'pessoas')}), {id: 'ocupacao'}) + filme(x)
    + bloco('Almoço e jantar', turnos, {id: 'turnos'}) + comandasNoDia(op) + valoresDoDia(x, n, p) + porQueFoi(x, n, p) + pracasDoDia(op) + garconsNoDia(x, d) + ofertaDoDia(x, d) + ritmoDoDia(op) + maisPedidos(op)
    + '<p class="sg-nota">' + (r.s.m ? plural(r.s.m, 'conta sem mesa ficou', 'contas sem mesa ficaram') + ' fora (equipe, casa e encomenda). ' : '') + (x.origem === 'historia' ? 'Dia remontado da leitura minuto a minuto: pode diferir do caixa em cerca de 1 em cada 70 contas. ' : '') + 'Não é fechamento financeiro.</p>';
}
/** Reparte a diferença para o normal em duas partes que somam a diferença: gente a mais ou a menos, e gasto de cada pessoa. */
function porQueFoi(x, n, p) {
  if (!x.ve_valores || x.completo !== 1 || !x.caixa || !n?.total || !n.pessoas || !p) return ''; const dif = x.caixa.total - n.total; if (Math.abs(dif) < n.total * .03) return '';
  const cada0 = n.total / n.pessoas, gente = (p - n.pessoas) * cada0, gasto = dif - gente, sinal = v => (v >= 0 ? 'mais ' : 'menos ') + dinheiro(Math.abs(v), 0), l = (v, t) => '<li data-sinal="' + (v >= 0 ? 'mais' : 'menos') + '"><b>' + sinal(v) + '</b><span>' + t + '</span></li>';
  const ls = [[gente, 'porque ' + (gente >= 0 ? 'veio mais gente' : 'veio menos gente') + ': ' + inteiro(p) + ' pessoas, e o normal são ' + inteiro(Math.round(n.pessoas))], [gasto, 'porque cada pessoa gastou ' + inteiro(Math.max(1, Math.abs(Math.round((x.caixa.total / p / cada0 - 1) * 100)))) + '% ' + (gasto >= 0 ? 'a mais' : 'a menos') + ' que o normal']].sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
  return bloco('Por que ficou ' + (dif > 0 ? 'acima' : 'abaixo') + ' do normal', '<p class="sg-frase">' + dinheiro(Math.abs(dif), 0) + (dif > 0 ? ' a mais' : ' a menos') + ' que ' + e(n.nome) + '.</p><ul class="sg-porque">' + ls.map(y => l(...y)).join('') + '</ul>', {id: 'porque'});
}
function garconsNoDia(x, d) {
  const ls = garconsDoDia(x.operacao, x.gestao); if (!ls.length) return '';
  return bloco('Garçons', tabelaGarcons(ls, !!x.ve_valores && !!x.gestao) + '<p class="sg-sub">Mesa conta para quem mais lançou nela.</p>', {id: 'garcons'});
}
/** Sobremesa e bebida do dia ao lado do normal da casa, por turno. */
function ofertaDoDia(x, d) {
  const todos = E.ritmo ?? [], esta = todos.find(y => y.d === d); if (!esta || todos.length < 14) return '';
  const S = [['Pediram sobremesa', m => m[7] !== null], ['Pediram bebida da premiação', m => m[6].length > 0], ['Repetiram essa bebida', m => m[6].length > 1]], taxa = (ms, f) => ms.length ? Math.round(ms.filter(f).length / ms.length * 100) : null, doTurno = (ds, t) => ds.flatMap(y => y.t.filter(m => turnoDoMin(m[2]) === t)), a = doTurno([esta], 'a'), b = doTurno([esta], 'j'), outros = todos.filter(y => y.d !== d), na = doTurno(outros, 'a'), nb = doTurno(outros, 'j'), c = (ms, n, f) => '<td>' + (ms.length < 5 ? '—' : taxa(ms, f) + '%<small>normal ' + taxa(n, f) + '%</small>') + '</td>';
  return bloco('O que as mesas pediram a mais', '<table class="sg-tabela sg-oferta"><thead><tr><th></th><th>Almoço</th><th>Jantar</th></tr></thead><tbody>' + S.map(([r, f]) => '<tr><th>' + r + '</th>' + c(a, na, f) + c(b, nb, f) + '</tr>').join('') + '</tbody></table>', {id: 'oferta', sub: 'De cada 100 mesas, quantas.'});
}
function valoresDoDia(x, n, pessoas) {
  if (!x.ve_valores) return '';
  const cx = x.caixa, ge = x.gestao; if (!cx) return '';
  if (!cx.mesas) return bloco('Vendas', '<p class="sg-frase">' + dinheiro(cx.total) + '</p><p class="sg-sub">Total das contas de mesa, com serviço. Deste dia o caixa já não guarda o detalhe.</p>', {id: 'vendas'});
  const serv = servicoAbaixo(x.operacao, ge), falta = serv.reduce((s, y) => s + y.falta, 0), linha = (r, v, y = '') => '<li><span>' + r + '</span><b>' + v + '</b>' + (y ? '<small>' + y + '</small>' : '') + '</li>';
  return bloco('Vendas', '<ul class="sg-conta">' + linha('Mesas', dinheiro(cx.mesas.total), x.completo === 1 && n?.total ? e(diferenca(cx.total, n.total)) + ' de ' + e(DIAS[diaSem(x.dia)]) : '') + linha('Por pessoa', dinheiro(pessoas ? cx.mesas.total / pessoas : NaN)) + linha('Serviço, já dentro', dinheiro(cx.mesas.servico), serv.length ? plural(serv.length, 'mesa pagou', 'mesas pagaram') + ' menos serviço: ' + dinheiro(falta) : '') + '</ul>', {id: 'vendas'});
}
function ritmoDoDia(op) {
  const ps = ['B', '1', '2', 'C'].filter(p => op.fluxo[p]?.some(v => v > 0)); if (!ps.length) return '';
  const max = Math.max(...ps.flatMap(p => op.fluxo[p])), W = 300, H = 46, de = 3, ate = 28, passo = W / (ate - de);
  return bloco('Quando cada praça aperta', '<ul class="sg-ritmo">' + ps.map(p => {
    const f = op.fluxo[p], tot = f.reduce((s, v) => s + v, 0), pk = f.reduce((m, v, i) => v > m[0] ? [v, i] : m, [0, 0]);
    return '<li><div><b>' + PRACAS[p] + '</b><small>' + PRACA_DIZ[p] + '</small></div><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + e(PRACAS[p] + ': pico de ' + inteiro(pk[0]) + ' itens às ' + hm(INICIO + pk[1] * MEIA)) + '">' + f.map((v, i) => i < de || i >= ate || !v ? '' : '<rect' + (i === pk[1] ? ' data-pico' : '') + ' x="' + ((i - de) * passo + 1).toFixed(1) + '" y="' + (H - v / max * (H - 4)).toFixed(1) + '" width="' + (passo - 2).toFixed(1) + '" height="' + (v / max * (H - 4)).toFixed(1) + '" rx="2"/>').join('') + '<line x1="0" x2="' + W + '" y1="' + (H - .5) + '" y2="' + (H - .5) + '"/></svg><p>' + plural(Math.round(tot), 'item', 'itens') + ', mais forte das ' + hm(INICIO + pk[1] * MEIA) + ' às ' + hm(INICIO + (pk[1] + 1) * MEIA) + ' (' + inteiro(Math.round(pk[0])) + ')</p></li>';
  }).join('') + '</ul>', {id: 'ritmo', sub: 'Itens que as mesas pediram, de meia em meia hora, das 11h30 à meia-noite. Mesma escala nas quatro.'});
}
function maisPedidos(op) {
  const soma = new Map(); for (const [, nome, praca, a, j] of op.produtos) {const k = nomeProduto(nome), x = soma.get(k) ?? [k, praca, 0, 0]; x[2] += a; x[3] += j; soma.set(k, x);}
  const todos = [...soma.values()], lista = k => '<ol>' + todos.filter(p => p[1] !== 'B' && p[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 6).map(p => '<li><span>' + e(p[0]) + '</span><b>' + e(decimalCurto(p[k])) + '</b></li>').join('') + '</ol>';
  const beb = todos.filter(p => p[1] === 'B').sort((a, b) => b[2] + b[3] - a[2] - a[3]).slice(0, 8).map(p => e(p[0]) + ' <b>' + e(decimalCurto(p[2] + p[3])) + '</b>');
  return todos.length ? bloco('O que mais saiu', '<div class="sg-dois"><div><h4>Almoço</h4>' + lista(2) + '</div><div><h4>Jantar</h4>' + lista(3) + '</div></div>' + (beb.length ? '<p class="sg-bebidas">Bebidas: ' + beb.join(', ') + '.</p>' : ''), {id: 'produtos'}) : '';
}
function porPracaDoDia(op) {
  const c = op.contas.filter(x => x[1] < MESA_SEM_LUGAR), ps = MAPA.pracas.map(p => {const xs = c.filter(x => pracaDaMesa(x[1]) === p.nome); return [p.nome, xs.length, xs.reduce((s, x) => s + x[2], 0)];}).filter(x => x[1]); if (ps.length < 2) return '';
  const max = Math.max(...ps.map(x => x[2]));
  return bloco('Pessoas por praça do salão', '<ul class="sg-barras">' + ps.map(([nome, m, p]) => '<li><span>' + e(nome) + '</span><i style="--v:' + (p / max * 100).toFixed(0) + '%"></i><b>' + inteiro(p) + '</b><small>' + plural(m, 'mesa', 'mesas') + '</small></li>').join('') + '</ul>', {id: 'pracas'});
}

function telaMovimento(agora) {
  const meses = (E.escolha.mov ?? (params().has('meses') ? 'meses' : 'semana')) === 'meses'; return seletor('mov', 'O que mostrar', [['semana', 'Semana comum'], ['meses', 'Desde 2025']], meses ? 'meses' : 'semana') + (meses ? telaMeses(diaDe(agora)) : telaSemana(agora));
}
function telaSemana(agora) {
  pedirSerie(); pedirRitmo(); const s = (E.serie ?? []).filter(x => x.c === 1 && x.r.a.m + x.r.j.m > 0), topo = (t, sub) => '<div class="sg-topo"><h2>' + t + '</h2><p class="sg-sub">' + sub + '</p></div>';
  if (!E.serie) return topo(E.falha.has('serie') ? 'Não consegui ler os dias' : 'Lendo os dias…', '');
  if (s.length < 7) return topo('Quando a casa enche', 'Ainda faltam dias lidos para mostrar um padrão.');
  const sem = [1, 2, 3, 4, 5, 6, 0], por = new Map(sem.map(w => [w, s.filter(x => diaSem(x.d) === w)])), de = 4, ate = 28, med = (xs, f) => mediana(xs.map(f));
  const grade = sem.map(w => Array.from({length: ate - de}, (_, i) => med(por.get(w), x => x.r.o[i + de]))), max = Math.max(...grade.flat().filter(Number.isFinite)), nivel = v => v === null ? 0 : v < .5 ? 0 : Math.min(6, 1 + Math.floor((v - .01) / max * 6));
  const sel = E.dica.calor, cab = Array.from({length: (ate - de) / 2}, (_, i) => '<span>' + ((INICIO + (de + i * 2) * MEIA) / 60) % 24 + '</span>').join('');
  const diz = (w, i) => DIAS[w][0].toUpperCase() + DIAS[w].slice(1) + ', ' + hm(INICIO + (i + de) * MEIA) + ' às ' + hm(INICIO + (i + de + 1) * MEIA) + ': ' + plural(Math.round(grade[sem.indexOf(w)][i] ?? 0), 'mesa', 'mesas') + ' num dia normal.';
  const melhor = grade.flatMap((l, a) => l.map((v, i) => [v, sem[a], i])).sort((a, b) => b[0] - a[0])[0], escolhido = sel ?? [melhor[1], melhor[2]];
  const calor = '<div class="sg-calor" role="group" aria-label="Mesas com gente por dia da semana e horário"><div class="sg-calor-h"><i></i>' + cab + '</div>' + sem.map((w, a) => '<div><b>' + DIAS[w].slice(0, 3) + '</b>' + grade[a].map((v, i) => '<button type="button" data-sg-calor="' + w + ',' + i + '" data-v="' + nivel(v) + '"' + (escolhido[0] === w && escolhido[1] === i ? ' aria-pressed="true"' : '') + ' aria-label="' + e(diz(w, i)) + '"></button>').join('') + '</div>').join('') + '</div><p class="sg-calor-leg"><span>vazia</span>' + [1, 2, 3, 4, 5, 6].map(n => '<i data-v="' + n + '"></i>').join('') + '<span>' + inteiro(max) + ' mesas</span></p><output class="sg-dica" data-sg-dica="calor">' + e(diz(...escolhido)) + '</output>';
  const linhas = sem.map(w => {const xs = por.get(w); return {w, n: xs.length, a: med(xs, x => x.r.a.p), j: med(xs, x => x.r.j.p), r: E.veValores ? med(xs, x => x.x?.total) : null};}), mx = Math.max(1, ...linhas.flatMap(l => [l.a ?? 0, l.j ?? 0])), par = v => '<span><i style="--v:' + ((v ?? 0) / mx * 100).toFixed(1) + '%"></i><strong>' + inteiro(Math.round(v ?? 0)) + '</strong></span>';
  const barras = '<ul class="sg-semana"><li aria-hidden="true"><b></b><small>Almoço</small><small>Jantar</small></li>' + linhas.map(l => '<li><b>' + DIAS[l.w].slice(0, 3) + '</b>' + par(l.a) + par(l.j) + '</li>').join('') + '</ul>'
    + gaveta('num-semana', 'Ver em números', '<table class="sg-tabela"><thead><tr><th></th><th>Almoço</th><th>Jantar</th>' + (E.veValores ? '<th>Vendas</th>' : '') + '</tr></thead><tbody>' + linhas.map(l => '<tr><th>' + DIAS[l.w].slice(0, 3) + '</th><td>' + inteiro(Math.round(l.a)) + '</td><td>' + inteiro(Math.round(l.j)) + '</td>' + (E.veValores ? '<td>' + dinheiro(l.r, 0) + '</td>' : '') + '</tr>').join('') + '</tbody></table>');
  const ult = [...s].reverse().slice(0, 14), mp = Math.max(...ult.map(x => x.r.a.p + x.r.j.p));
  const dias = '<ul class="sg-barras sg-barras-link">' + ult.map(x => '<li><a href="' + e(irPara('resultados', {dia: x.d})) + '">' + e(semana(x.d).slice(0, 3) + ' ' + ddmm(x.d)) + '</a><i style="--v:' + ((x.r.a.p + x.r.j.p) / mp * 100).toFixed(0) + '%"></i><b>' + inteiro(x.r.a.p + x.r.j.p) + '</b></li>').join('') + '</ul>';
  return topo('Quando a casa enche', 'Mesas com gente num dia normal, pelos ' + plural(s.length, 'dia lido', 'dias lidos') + ' de ' + ddmm(s[0].d) + ' a ' + ddmm(s.at(-1).d) + '. Toque num quadrado.') + '<section class="sg-bloco" data-sg-calorb>' + calor + '</section>' + escalaXMovimento(agora) + bloco('Pessoas por dia da semana', barras, {id: 'semana'}) + bloco('Últimos dias', dias, {id: 'ultimos', sub: 'Pessoas em mesa. Toque no dia para abrir.'});
}

// ── descontos, cortesias e contas ──────────────────────────────────────────────────────────────────────────────────
/** Caso conferido some da lista; se o valor mudou depois, volta. "Perguntar" continua à vista, separado. */
function abertos(casos, conf) {
  const m = new Map((conf ?? []).map(c => [c.dia + '#' + c.chave, c]));
  return casos.map(c => ({...c, conf: m.get(c.dia + '#' + c.chave) ?? null})).filter(c => !(c.conf?.situacao === 'conferido' && Math.abs(c.conf.valor - c.valor) < .01));
}
const PORQUE = {
  sem: () => 'O caixa deixou o motivo em branco.', fora: () => 'O motivo foi escrito à mão e não está na lista do caixa.',
  equipe: () => 'Desconto da equipe numa mesa de cliente.', alta: c => 'Valor alto para uma conta só.',
  cancelado: c => 'Cancelado depois de lançado, sem supervisor' + (c.antes !== null ? ', ' + (c.antes < 1 ? 'no minuto' : 'a ' + plural(c.antes, 'minuto', 'minutos')) + ' do pagamento' : '') + '.',
  retirado: c => 'Saiu da conta antes de fechar. O caixa não guarda quem tirou nem por quê' + (/triplo/.test(c.porque) ? ', e vale mais de três vezes o que foi pago' : '') + '.',
  aberta: c => 'Conta com pedido, aberta desde ' + ddmm(c.desde.slice(0, 10)) + ' às ' + c.desde.slice(11).replace(':', 'h') + ', sem pagamento.'
};
const NOME_CASO = {sem: 'Desconto sem motivo', fora: 'Motivo fora da lista', equipe: 'Equipe em mesa de cliente', alta: 'Cortesia alta', cancelado: 'Item cancelado', retirado: 'Item tirado da conta', aberta: 'Conta sem cobrar'};
const onde = c => (c.mesa >= MESA_SEM_LUGAR ? 'Conta ' : 'Mesa ') + c.mesa;
const oQue = c => c.itens.map(i => nomeProduto(i.nome)).filter((x, i, a) => a.indexOf(x) === i), resumoItens = c => {const x = oQue(c); return x.length > 3 ? x.slice(0, 2).join(', ') + ' e mais ' + (x.length - 2) : x.join(', ').replace(/, ([^,]*)$/, ' e $1');};
function cartao(c) {
  const id = c.dia + '#' + c.chave, form = E.aberto === id, indo = E.enviando === id, rot = c.rotulo ? nomeProduto(c.rotulo) : '';
  const acoes = form ? '<form data-sg-form="' + e(id) + '"><label>Quem autorizou<input name="autorizou" maxlength="40" autocomplete="off"></label><label>Anotação<input name="nota" maxlength="140" autocomplete="off"></label><div class="sg-acoes"><button type="submit" value="conferido">Salvar como conferido</button><button type="submit" class="sg-leve" value="perguntar">Deixar para perguntar</button><button type="button" class="sg-leve" data-sg-fechar>Cancelar</button></div></form>'
    : '<div class="sg-acoes"><button type="button" data-sg-conferir="conferido" data-id="' + e(id) + '"' + (indo ? ' disabled' : '') + '>' + (indo ? 'Salvando…' : 'Conferido') + '</button><button type="button" class="sg-leve" data-sg-abrir="' + e(id) + '">Anotar quem autorizou</button></div>';
  return '<li class="sg-caso" data-tipo="' + c.tipo + '"><div class="sg-caso-topo"><b>' + e(onde(c)) + '</b><span>' + e(c.tipo === 'aberta' ? plural(c.n, 'item', 'itens') : semana(c.dia).slice(0, 3) + ' ' + ddmm(c.dia) + ', ' + hm(c.min)) + '</span><strong>' + dinheiro(c.valor) + '</strong></div><p>' + e(PORQUE[c.tipo](c)) + (rot && c.tipo !== 'fora' && c.tipo !== 'sem' ? ' Motivo no caixa: ' + e(rot) + '.' : '') + (c.fechou ? ' Conta fechada no login de ' + e(quem(c.fechou)) + '.' : '') + '</p>' + (c.itens.length ? '<p class="sg-sub">' + e(resumoItens(c)) + '</p>' : '') + (c.conf ? '<p class="sg-anotado">' + (c.conf.situacao === 'perguntar' ? 'Para perguntar' : c.conf.situacao === 'reabrir' ? 'Reaberto' : 'O valor mudou depois de conferido') + (c.conf.nota ? ': ' + e(c.conf.nota) : '') + '</p>' : '') + (E.erroEnvio === id ? '<p class="sg-aviso" data-tipo="olhar">Não salvou. Confira a conexão e toque de novo.</p>' : '') + acoes + '</li>';
}
/** O que o período tem de desconto e o que falta conferir. A página e o quadro da Gestão usam a mesma conta. */
function controleDe(v) {
  // "Sem cobrar" é uma foto: só vale a do último dia lido, senão a mesma conta apareceria uma vez por dia.
  const ult = v.dias.at(-1), casos = v.dias.flatMap(d => casosDoDia(d === ult ? d : {...d, gestao: {...d.gestao, semCobrar: []}})), falta = abertos(casos, v.conferencias);
  const novos = falta.filter(c => c.conf?.situacao !== 'perguntar').sort((a, b) => (a.tipo === 'aberta' ? 0 : 1) - (b.tipo === 'aberta' ? 0 : 1) || b.dia.localeCompare(a.dia) || b.valor - a.valor);
  const contas = v.dias.flatMap(d => contasComDesconto(d.gestao).map(c => ({...c, dia: d.dia})));
  return {ult, casos, falta, novos, perguntar: falta.filter(c => c.conf?.situacao === 'perguntar'), contas, total: reais(contas.reduce((s, c) => s + c.valor, 0))};
}
/** Quadro da Gestão: o último dia, os 30 dias, o mês que fechou e o que falta conferir. Quem não é dono nem gerência não recebe nada da nuvem e não vê o quadro. */
function quadroDaGestao() {
  const hoje = diaDe(__agoraLeitura()), de = pula(hoje, -29), k = de + ':' + hoje; pedirControle(de, hoje); pedirAno();
  const v = E.controle.get(k), falha = E.falha.get('controle:' + k); if (falha === 401 || falha === 403) return '';
  let diz = falha !== undefined && !v ? 'Não consegui ler agora. Tento de novo em instantes.' : 'Lendo…', falta = 0;
  if (v?.dias.length) {
    // De madrugada o dia novo está vazio: vale o último que teve conta.
    const c = controleDe(v), u = v.dias.filter(d => d.operacao.contas.length).at(-1)?.dia ?? hoje, xs = c.contas.filter(x => x.dia === u), em = n => ' em ' + plural(n, 'conta', 'contas'), antes = soMaquininhas(v, de, hoje), total = reais(c.total + antes.reduce((s, x) => s + x.valor, 0)), quantas = c.contas.length + antes.reduce((s, x) => s + x.n, 0), nome = u === hoje ? 'Hoje' : semana(u)[0].toUpperCase() + semana(u).slice(1) + ', ' + ddmm(u), m = E.ano?.tem && E.ano.valores ? descontoDosMeses(E.ano.operacao, E.ano.valores, hoje) : null; falta = c.novos.length;
    diz = nome + ': ' + (xs.length ? dinheiro(reais(xs.reduce((s, x) => s + x.valor, 0))) + em(xs.length) : 'nenhum desconto') + '. ' + (v.desde && v.desde > de && !antes.length ? 'Desde ' + ddmm(v.desde) : 'Nos últimos 30 dias') + ', ' + (quantas ? dinheiro(total, antes.length ? 0 : 2) + em(quantas) : 'nenhum') + '.' + (m ? ' ' + nomeMes(m.u.m)[0].toUpperCase() + nomeMes(m.u.m).slice(1) + ' inteiro teve ' + dinheiro(m.u.total, 0) + ' nas maquininhas' + (m.maior ? ', o maior mês desde ' + mesAno(m.ls[0].m) : m.a ? '; um ano antes, ' + dinheiro(m.a.total, 0) : '') + '.' : '');
  } else if (v) diz = 'O caixa ainda não entregou nenhum dia.';
  return '<section class="management-group" data-sg-na-gestao=""><h3>Descontos e cortesias</h3><p>' + e(diz).replaceAll('\u00a0', '&nbsp;') + '</p><div class="management-links"><a href="' + e(irPara('resultados', {ver: 'descontos', de, ate: hoje})) + '"><strong>' + (falta ? 'Conferir ' + plural(falta, 'caso', 'casos') : 'Ver descontos e cortesias') + '</strong></a></div></section>';
}
globalThis.tataDescontosNaGestao = quadroDaGestao;
const PERIODOS = [['Hoje', h => [h, h]], ['7 dias', h => [pula(h, -6), h]], ['30 dias', h => [pula(h, -29), h]], ['Mês', h => [h.slice(0, 8) + '01', h]]];
function telaDescontos(agora) {
  const hoje = diaDe(agora), q = params(), de = diaValido(q.get('de')) ? q.get('de') : pula(hoje, -29), ate = diaValido(q.get('ate')) && q.get('ate') >= de ? q.get('ate') : hoje, mes = de.endsWith('-01') && ate === fimDoMes(de.slice(0, 7)) ? de.slice(0, 7) : null; pedirControle(de, ate); pedirAno();
  const v = E.controle.get(de + ':' + ate), falha = E.falha.get('controle:' + de + ':' + ate), um = de === ate;
  const sao = PERIODOS.map(([nome, f]) => [nome, ...f(hoje)]), qualDeles = sao.findIndex(x => x[1] === de && x[2] === ate);
  const pilulas = '<nav class="sg-periodo" aria-label="Período">' + sao.map(([nome, a, b], i) => '<a href="' + e(irPara('resultados', {ver: 'descontos', de: a, ate: b})) + '"' + (i === qualDeles ? ' aria-current="true"' : '') + '>' + nome + '</a>').join('') + '</nav>';
  const topo = (h, s = '') => naGestao() + pilulas + '<div class="sg-topo"><p class="sg-quando">' + e(um ? (de === hoje ? 'Hoje, ' : '') + semana(de) + ', ' + porExtenso(de) : mes ? mesAno(mes)[0].toUpperCase() + mesAno(mes).slice(1) : 'De ' + ddmm(de) + ' a ' + ddmm(ate)) + '</p><p class="sg-grande">' + h + '</p>' + s + '</div>';
  if (falha === 403) return topo('Só dono e gerência veem esta parte', '<p class="sg-sub">Ela mostra valores. Quem libera é o César, em Usuários e acessos.</p>');
  if (!v) return topo(falha !== undefined ? 'Não consegui ler agora' : 'Lendo…', falha !== undefined ? '<p class="sg-sub">Tento de novo em instantes.</p>' : '');
  // Antes do controle, a memória das maquininhas ainda sabe quanto saiu. O total só aparece quando as duas leituras chegaram, para não pular.
  if ((!v.desde || de < v.desde) && !E.ano && !E.falha.has('ano')) return topo('Lendo…'); const antes = soMaquininhas(v, de, ate), somaA = k => antes.reduce((s, x) => s + x[k], 0);
  if (!v.dias.length && !antes.length) return topo('Sem leitura neste período', '<p class="sg-sub">' + (v.desde ? 'O controle começa em ' + ddmm(v.desde) + '.' : 'O caixa ainda não entregou nenhum dia.') + '</p>');
  const {ult, casos, falta, novos, perguntar, contas, total: comMotivo} = controleDe(v), total = reais(comMotivo + somaA('valor')), quantas = contas.length + somaA('n'), bruto = v.dias.reduce((s, d) => s + (d.caixa ? d.caixa.total - d.caixa.servico + d.caixa.desconto : 0), 0) + somaA('pedido');
  const cat = new Map(); for (const c of contas) {const x = cat.get(c.cat) ?? {v: 0, n: 0}; x.v = reais(x.v + c.valor); x.n++; cat.set(c.cat, x);}
  const cats = [...cat].sort((a, b) => b[1].v - a[1].v), mx = Math.max(1, ...cats.map(c => c[1].v)), feitos = casos.length - falta.length;
  const servicos = v.dias.flatMap(d => servicoAbaixo(d.operacao, d.gestao).map(x => ({...x, dia: d.dia}))), canc = v.dias.flatMap(d => d.gestao.cancelados), vc = reais(canc.reduce((s, c) => s + c[5] * c[6], 0)), tir = v.dias.reduce((s, d) => ({n: s.n + d.gestao.retirados.n, v: s.v + d.gestao.retirados.valor}), {n: 0, v: 0});
  const frase = quantas ? '<p class="sg-frase">' + (bruto > 0 ? decimal(total / bruto * 100) + '% do que foi pedido, em ' : 'Em ') + plural(quantas, 'conta', 'contas') + '.</p>' : '<p class="sg-frase">Nenhum desconto lançado.</p>';
  const lido = '<p class="sg-sub">' + (antes.length ? (ult ? 'Até ' + ddmm(antes.at(-1).dia) + ', só' : 'Só') + ' as contas das maquininhas, sem o motivo. ' : '') + (v.desde && v.desde > de ? 'O controle completo começa em ' + ddmm(v.desde) + '. ' : '') + (!ult || ult.completo === 1 ? '' : 'Hoje parcial, lido às ' + e(relogio(ult.capturado)) + '.') + '</p>';
  const pend = novos.length ? '<ul class="sg-casos">' + novos.slice(0, 5).map(cartao).join('') + '</ul>' + (novos.length > 5 ? gaveta('mais-casos', novos.length === 6 ? 'Ver o outro caso' : 'Ver os outros ' + (novos.length - 5) + ' casos', '<ul class="sg-casos">' + novos.slice(5).map(cartao).join('') + '</ul>') : '') : '<p class="sg-sub">' + (casos.length ? 'Tudo conferido neste período.' : 'Nada pedindo conferência neste período.') + '</p>';
  const porMotivo = cats.length ? bloco('Por motivo', '<ul class="sg-barras sg-barras-valor">' + cats.map(([c, x]) => '<li' + (c === 'sem' || c === 'fora' ? ' data-olhar' : '') + '><span>' + e(CATEGORIAS[c] ?? c) + '</span><i style="--v:' + (x.v / mx * 100).toFixed(0) + '%"></i><b>' + dinheiro(x.v) + '</b><small>' + plural(x.n, 'conta', 'contas') + '</small></li>').join('') + '</ul>', {id: 'motivos', ...(antes.length ? {sub: 'De ' + ddmm(v.dias[0].dia) + ' em diante, quando o motivo passou a ser lido.'} : {})}) : '';
  const folhas = [...v.dias].reverse().map(d => {const xs = contas.filter(c => c.dia === d.dia), s = xs.reduce((a, c) => a + c.valor, 0), corpo = '<ul class="sg-livro">' + [...xs].sort((a, b) => (b.min ?? 0) - (a.min ?? 0)).map(c => '<li><span><b>' + e(onde(c)) + '</b> ' + hm(c.min) + '</span><strong>' + dinheiro(c.valor) + '</strong><small>' + e(CATEGORIAS[c.cat] ?? c.cat) + (c.rotulo && !['cortesia', 'aniversario', 'sem', 'fora'].includes(c.cat) ? ' (' + e(nomeProduto(c.rotulo)) + ')' : '') + ': ' + e(resumoItens(c)) + '</small></li>').join('') + '</ul>'; return !xs.length ? '' : um ? corpo : gaveta('livro-' + d.dia, e(semana(d.dia) + ', ' + ddmm(d.dia)) + ' <b>' + dinheiro(s) + '</b>', corpo);}).filter(Boolean), livro = quantas && (!um || contas.length) ? bloco(um ? 'Tudo que foi lançado' : 'Dia a dia', (um ? '' : diasDeDesconto(v, de, menorDia(ate, hoje), contas, antes)) + folhas.slice(0, 7).join('') + (folhas.length > 7 ? gaveta('mais-folhas', 'Ver ' + plural(folhas.length - 7, 'outro dia', 'outros dias'), folhas.slice(7).join('')) : ''), {id: 'livro'}) : '';
  const acomp = '<ul class="sg-conta"><li><span>Serviço abaixo do normal</span><b>' + dinheiro(reais(servicos.reduce((s, x) => s + x.falta, 0))) + '</b><small>' + (servicos.length ? plural(servicos.length, 'mesa', 'mesas') + ': ' + servicos.slice(0, 6).map(x => x.mesa + (um ? '' : ' em ' + ddmm(x.dia)) + ' (' + dinheiro(x.falta) + ')').join(', ') + (servicos.length > 6 ? ' e mais ' + (servicos.length - 6) : '') + '. O cliente pode recusar o serviço.' : 'Nenhuma mesa.') + '</small></li><li><span>Itens cancelados</span><b>' + dinheiro(vc) + '</b><small>' + (canc.length ? plural(canc.length, 'item', 'itens') + ', ' + inteiro(canc.filter(c => c[8] === 0).length) + ' sem supervisor.' : 'Nenhum.') + '</small></li><li><span>Itens tirados antes de fechar</span><b>' + dinheiro(reais(tir.v)) + '</b><small>' + (tir.n ? plural(tir.n, 'item', 'itens') + '. Quase sempre é troca de prato ou de combinado; o caixa não guarda o motivo.' : 'Nenhum.') + '</small></li></ul>';
  return topo(dinheiro(total), frase + lido) + (mes ? livro : blocoDescontoMeses(hoje, v, mes)) + porMotivo + (v.dias.length ? bloco(novos.length ? plural(novos.length, 'caso para conferir', 'casos para conferir') : 'Para conferir', pend + (feitos ? '<p class="sg-sub">' + plural(feitos, 'caso já conferido', 'casos já conferidos') + ' neste período.</p>' : ''), {id: 'casos'}) : '') + (perguntar.length ? bloco('Para perguntar', '<ul class="sg-casos">' + perguntar.map(cartao).join('') + '</ul>', {id: 'perguntar'}) : '') + (mes ? '' : livro) + (v.dias.length ? bloco('Também vale acompanhar', acomp, {id: 'acompanhar'}) : '') + (mes ? blocoDescontoMeses(hoje, v, mes) : '') + '<p class="sg-nota">Lido do caixa, só leitura. O caixa não registra quem autorizou um desconto: por isso o campo para anotar. Caso para conferir é pergunta, não acusação.</p>';
}

function telaTV(v, agora) {
  const hoje = diaDe(agora); pedirDia(hoje, hoje); const c = casaAgora(v, E.dias.get(hoje), agora), ts = tarefas(c, agora);
  return '<div class="sg-tv"><div class="sg-topo">' + avisoDeImpressora(E.dias.get(hoje), c.mesas.map(x => x.n), agora, {grande: true}) + '<h2>' + (c.tem ? plural(c.mesas.length, 'mesa com gente', 'mesas com gente') : 'Sem leitura agora') + '</h2><p class="sg-frase">' + (c.tem ? plural(c.pessoas, 'pessoa', 'pessoas') + '. ' + plural(livresAgora(c).mesas, 'mesa livre', 'mesas livres') + '. Atualizado às ' + e(relogio(c.lidoEm)) + '.' : 'Nenhum número foi estimado.') + '</p>' + (ts.length ? '<h3 class="sg-tv-passar">Fazer agora</h3><ul class="sg-tv-olhar">' + ts.slice(0, 6).map(t => '<li' + (['conta', 'primeiro', 'silencio'].includes(t.tipo) ? '' : ' data-calmo') + '><b>Mesa ' + t.x.n + '</b> ' + e(t.diz) + (t.x.quem ? ' <small>' + e(quem(t.x.quem)) + '</small>' : '') + '</li>').join('') + '</ul>' : '') + '</div>' + porPraca(c, agora, {grande: true}) + '</div>';
}
/*EQUIPE*/
/*DECIDIR*/
/*COMANDAS*/
/*MESES*/
/*COMBINADO*/

// ── montar, redesenhar e responder ao toque ────────────────────────────────────────────────────────────────────────
function montar(v, {view = 'agora', mesa = null, agora}) {
  const ver = params().get('ver'), qual = view === 'resultados' ? (['movimento', 'descontos', 'pracas'].includes(ver) ? ver : 'dia') : view;
  const corpo = qual === 'dia' ? telaDia(agora) : qual === 'movimento' ? telaMovimento(agora) : qual === 'descontos' ? telaDescontos(agora) : qual === 'pracas' ? telaPracas(v, agora) : qual === 'mesa' ? telaMesa(v, Number(mesa), agora) : qual === 'comandas' ? telaPedidos(v, agora) : qual === 'equipe' ? telaGarcons(v, agora) : qual === 'tv' ? telaTV(v, agora) : telaAgora(v, agora);
  const viva = ['agora', 'mesa', 'comandas'].includes(qual) && leituraViva(v, agora);
  return '<section class="sv-root sg" data-reader-v120="' + (viva ? 'shadow' : 'unknown') + '" data-salao-view="' + e(qual) + '">' + (qual === 'descontos' ? '' : nav(qual)) + corpo + '</section>';
}
export function telaReaderV120(v, {view = 'agora', mesa = null, agora = __agoraLeitura(), delivery = null, demonstracao = false} = {}) {
  estilo(); centrarAba(); E.ultimo = {v, o: {view, mesa, agora}, em: noNavegador ? performance.now() : 0};
  try {return montar(v, {view, mesa, agora});}
  catch (x) {console.warn('salao', x); return antiga ? antiga(v, {view, mesa, agora, delivery, demonstracao}) : '<section class="sv-root" data-reader-v120="unknown"><p>Não consegui montar esta tela. Recarregue a página.</p></section>';}
}
function centrarAba() {
  if (!noNavegador) return; const h = globalThis.location.hash; if (E.abaDe === h) return; E.abaDe = h;
  setTimeout(() => {const n = document.querySelector('.sg-abas'), a = n?.querySelector('[aria-current]'); if (a) n.scrollLeft = Math.max(0, a.offsetLeft - n.offsetLeft - (n.clientWidth - a.offsetWidth) / 2);}, 0);
}
function reconciliar(pai, fonte) {
  const chave = n => n.nodeType === 1 ? n.id || [...n.attributes].find(a => a.name.startsWith('data-'))?.name || '' : '', igual = (a, b) => a && a.nodeType === b.nodeType && a.nodeName === b.nodeName && chave(a) === chave(b);
  let at = pai.firstChild;
  for (const q of fonte.childNodes) {
    if (!igual(at, q)) {let m = at?.nextSibling; while (m && !igual(m, q)) m = m.nextSibling; if (!m) {pai.insertBefore(q.cloneNode(true), at); continue;} pai.insertBefore(m, at); at = m;}
    if (at.nodeType === 1) {for (const a of [...at.attributes]) if (!(a.name === 'open' && at.localName === 'details') && !q.hasAttribute(a.name)) at.removeAttribute(a.name); for (const a of q.attributes) if (at.getAttribute(a.name) !== a.value) at.setAttribute(a.name, a.value); reconciliar(at, q);}
    else if (at.nodeValue !== q.nodeValue) at.nodeValue = q.nodeValue;
    at = at.nextSibling;
  }
  while (at) {const p = at.nextSibling; at.remove(); at = p;}
}
function redesenhar() {
  if (!noNavegador) return; const menu = params().get('menu');
  if (menu === 'gestao') {const x = document.querySelector('[data-sg-na-gestao]'), t = document.createElement('template'); if (!x) return; t.innerHTML = quadroDaGestao(); if (t.content.firstElementChild) reconciliar(x, t.content.firstElementChild); else x.remove(); return;}
  const raiz = document.querySelector('section.sg'), u = E.ultimo; if (!raiz || !u || menu !== 'salao') return;
  try {const t = document.createElement('template'); t.innerHTML = montar(u.v, {...u.o, agora: u.o.agora + (performance.now() - u.em)}); const novo = t.content.firstElementChild; for (const a of novo.attributes) raiz.setAttribute(a.name, a.value); reconciliar(raiz, novo);} catch (x) {console.warn('salao', x);}
}
function acharCaso(id) {for (const v of E.controle.values()) for (const d of v.dias) for (const c of casosDoDia(d)) if (c.dia + '#' + c.chave === id) return c; return null;}
async function enviar(id, situacao, extra = {}) {
  const c = acharCaso(id); if (!c || E.enviando) return; E.enviando = id; E.erroEnvio = null; redesenhar();
  try {
    const r = await fetch('/api/salao-gestao/conferir', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({dia: c.dia, chave: c.chave, situacao, valor: c.valor, ...extra}), signal: AbortSignal.timeout(12000)}), z = await r.json().catch(() => null);
    if (!r.ok || !z?.ok || !z.conferencia) throw Error('HTTP');
    for (const v of [...E.controle.values(), ...E.dias.values()]) if (Array.isArray(v.conferencias)) v.conferencias = [...v.conferencias.filter(x => !(x.dia === c.dia && x.chave === c.chave)), z.conferencia];
    E.aberto = null; E.feito = {id, situacao};
  } catch {E.erroEnvio = id;} finally {E.enviando = null; redesenhar();}
}
async function copiar(t) {
  try {await navigator.clipboard.writeText(t);}
  catch {const a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(a); a.select(); document.execCommand('copy'); a.remove();}
  E.copiado = performance.now(); redesenhar(); setTimeout(redesenhar, 4200);
}
if (noNavegador && !globalThis.__tataSalao0101) {
  globalThis.__tataSalao0101 = true;
  const mira = ev => ev.target instanceof Element ? ev.target.closest('[data-sg-tocar],[data-sg-curva],[data-sg-calor],[data-sg-escolha],[data-sg-copiar],[data-sg-conferir],[data-sg-abrir],[data-sg-fechar],[data-sg-encerrar]') : null;
  document.addEventListener('click', ev => {
    const b = mira(ev); if (!b) return;
    if ('sgTocar' in b.dataset) return void tocarFilme();
    if (b.dataset.sgCurva) E.dica[b.dataset.sgCurva] = Number(b.dataset.k);
    else if (b.dataset.sgCalor) E.dica.calor = b.dataset.sgCalor.split(',').map(Number);
    else if (b.dataset.sgEscolha) {const [id, val] = b.dataset.sgEscolha.split(':'); E.escolha[id] = val;}
    else if ('sgCopiar' in b.dataset) return void copiar(E.texto ?? '');
    else if (b.dataset.sgEncerrar) return void gravarCombinado({encerrar: Number(b.dataset.sgEncerrar)});
    else if (b.dataset.sgConferir) return void enviar(b.dataset.id, b.dataset.sgConferir);
    else if (b.dataset.sgAbrir) {E.aberto = b.dataset.sgAbrir; redesenhar(); document.querySelector('[data-sg-form] input')?.focus(); return;}
    else E.aberto = null;
    redesenhar();
  });
  document.addEventListener('pointerover', ev => {const b = mira(ev); if (ev.pointerType === 'mouse' && b?.dataset.sgCurva) {E.dica[b.dataset.sgCurva] = Number(b.dataset.k); redesenhar();}});
  document.addEventListener('submit', ev => {const f = ev.target; if (!(f instanceof HTMLFormElement)) return; if (f.dataset.sgCombinar) {ev.preventDefault(); const d = new FormData(f); return void gravarCombinado({o_que: String(d.get('o_que')), resp: String(d.get('resp') ?? ''), turno: String(d.get('turno') ?? ''), semanas: Number(d.get('semanas'))});} if (!f.dataset.sgForm) return; ev.preventDefault(); const d = new FormData(f); void enviar(f.dataset.sgForm, ev.submitter?.value === 'perguntar' ? 'perguntar' : 'conferido', {autorizou: String(d.get('autorizou') ?? ''), nota: String(d.get('nota') ?? '')});});
  document.addEventListener('input', ev => {if (ev.target instanceof HTMLInputElement && 'sgMinuto' in ev.target.dataset && E.filme) {E.filme.toca = false; E.filme.m = Number(ev.target.value); mostrarQuadro();}});
  addEventListener('hashchange', () => {E.dica = {}; E.aberto = null; E.erroEnvio = null; E.erroComb = null;});
  setInterval(() => {if (document.visibilityState === 'visible' && document.querySelector('section.sg')) redesenhar();}, 20_000);
}
function estilo() {
  if (!noNavegador || document.getElementById('sg-estilo')) return;
  const s = document.createElement('style'); s.id = 'sg-estilo'; s.textContent = CSS; document.head.append(s);
}
const CSS = `/*ESTILO*/`;
