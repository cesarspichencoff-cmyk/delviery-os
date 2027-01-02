// ── Cola do navegador: vai no mesmo bloco, depois do termômetro (T, P) e das regras. Entra por cima da voz de 19/12, sem
//    alterar nada do que está no ar. Três modos, escolhidos no menu de cada aparelho:
//      ensaio (padrão) → CALADA. A voz de hoje segue igual; a nova só anota o que diria, para os dois setores.
//      caixa, delivery → a nova fala só a lista daquele setor, e a de hoje cala.
//    Se esta camada falhar, a voz de hoje volta sozinha em 30 s.
const W = globalThis, D = W.document, CH = { modo: 'tata-voz-setor-v1', mem: 'tata-voz-setor-mem-v1', diario: 'tata-voz-diario-v1', voz: 'tata-voz-v1', termo: 'tata-termometro-v1' };
const MODOS = ['ensaio', 'caixa', 'delivery'], ROTULO = { ensaio: 'Voz nova: em ensaio, calada', caixa: 'Voz nova: Caixa', delivery: 'Voz nova: Delivery' };
const ler = k => { try { return JSON.parse(W.localStorage.getItem(k)); } catch { return null; } }, gravar = (k, x) => { try { W.localStorage.setItem(k, JSON.stringify(x)); } catch {} };
const modo = () => { const m = ler(CH.modo); return MODOS.includes(m) ? m : 'ensaio'; };
const FMT = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }), quando = t => FMT.format(t).split(' ');
let relogio = Date.now, modelo = null, escolher = null, v = null, visto = 0, loja = null, praca = null, vivo = 0, enxergou = 0, avisouCega = 0;
import('/surfaces/relogio-leitura.js').then(m => { relogio = m.real ?? relogio; }).catch(() => {});
import('/surfaces/expedicao-agora.js').then(m => { modelo = m.modeloExpedicao; }).catch(() => {});
import('/surfaces/assistente-turno.js').then(m => { escolher = m.escolherVoz; }).catch(() => {});

// O termômetro é o mesmo que já está na tela. A memória dele é lida uma vez, para recarregar a página sem esquecer a noite; nunca é escrita aqui.
const sL = T.novaSessao(), sP = P.novaSessao(), mt = ler(CH.termo);
if (mt?.versao === T.PARAMETROS.versao) try { Object.assign(sL, mt.loja, { pedidos: new Map(mt.loja.pedidos) }); Object.assign(sP, mt.pracas); } catch {}

// Leitura: a que a tela já recebe. Nenhum pedido novo ao servidor.
const buscar = W.fetch?.bind(W);
if (buscar) W.fetch = async (...a) => { const r = await buscar(...a); try {
  const u = new URL(typeof a[0] === 'string' ? a[0] : a[0]?.url ?? '', location.href);
  if (u.origin === location.origin && u.pathname.startsWith('/api/') && r.ok && /json/i.test(r.headers.get('content-type') ?? ''))
    r.clone().json().then(j => { if (j?.unit === 'ITAIM' && 'production_tv' in j && Number.isSafeInteger(j.observed_at)) v = j; }).catch(() => {});
} catch {} return r; };

// Diário do aparelho: o que cada voz disse (ou diria) nos últimos 14 dias. Número de comanda e minutos; nada sai daqui.
function anotar(t, quem, tipo, frase) {
  const [d, h] = quando(t), limite = quando(t - 14 * 86400000)[0];
  gravar(CH.diario, [...(ler(CH.diario) ?? []).filter(x => x.d >= limite), { d, h, quem, tipo, frase, ...(loja?.minutos != null && { fila: loja.fila, min: Math.round(loja.minutos) }) }].slice(-4000));
}

// Uma voz por aparelho: com um setor escolhido e esta camada viva, as frases antigas não saem. No ensaio elas passam, e só as
// que começaram mesmo a tocar entram no diário.
const synth = W.speechSynthesis, Fala = W.SpeechSynthesisUtterance, cru = synth && (synth.__falar ?? synth.speak.bind(synth)), antes = synth?.speak.bind(synth);
const assumiu = () => modo() !== 'ensaio' && Date.now() - vivo < 30000;
if (synth) {
  const passa = f => u => { const x = String(u?.text ?? ''); if (assumiu() && !/^Voz da Tat/.test(x)) return; if (x.trim()) u.addEventListener?.('start', () => anotar(relogio(), 'hoje', 'antiga', x), { once: true }); return f(u); };
  synth.speak = passa(antes); synth.__falar = passa(cru);
}
// Cada setor tem o seu toque: caixa, duas notas que sobem; delivery, três batidas curtas. Dá para saber de quem é antes da frase.
let som = null;
function toque(setor) { try {
  const A = W.AudioContext ?? W.webkitAudioContext; if (!A) return 0; som ??= new A(); if (som.state === 'suspended') som.resume?.()?.catch?.(() => {});
  const notas = setor === 'caixa' ? [[523, 0, .22], [784, .22, .36]] : [[988, 0, .08], [988, .15, .08], [988, .3, .1]];
  for (const [hz, de, dura] of notas) { const o = som.createOscillator(), g = som.createGain(), t = som.currentTime + de; o.type = 'triangle'; o.frequency.value = hz; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.35, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + dura); o.connect(g).connect(som.destination); o.start(t); o.stop(t + dura + .02); }
  return 650;
} catch { return 0; } }
function falar(setor, frase) { if (!synth || !Fala) return false; const u = new Fala(frase); u.lang = 'pt-BR'; u.rate = 1; const z = escolher?.(synth.getVoices?.() ?? []); if (z) u.voice = z; setTimeout(() => cru(u), toque(setor)); return true; }

const expediente = t => { const d = new Date(t - 10800000), m = d.getUTCHours() * 60 + d.getUTCMinutes(), fds = [0, 6].includes(d.getUTCDay()); return m >= 660 && m < (fds ? 990 : 900) || m >= 1080 && m < 1380; };
function passo() {
  if (D.hidden && !D.body?.classList.contains('estacao-touch')) return;
  const m = modo(), now = relogio(), dia = quando(now)[0], voz = ler(CH.voz), pode = voz?.ligada && !(voz.silencioAte > now), p = v?.production_tv, guardada = ler(CH.mem), M = guardada?.dia === dia ? guardada : { dia };
  const dizer = (setor, tipo, frase) => { if (m !== 'ensaio' && !(pode && falar(setor, frase))) return false; anotar(now, m === 'ensaio' ? 'ensaio ' + setor : setor, tipo, frase); return true; };
  const fresca = v && now - v.observed_at <= 46000; if (fresca && !modelo) return;
  // sem a lista da cozinha não há o que julgar: três minutos assim, no expediente, e o caixa precisa saber (uma vez por queda)
  const x = fresca ? modelo(v, now) : null;
  if (!x || p?.status !== 'OBSERVED_PARTIAL' || x.fontes.producao === null) {
    if (m !== 'delivery' && enxergou && now - enxergou > 180000 && avisouCega < enxergou && expediente(now) && dizer('caixa', 'cega', 'Parei de ver os pedidos. Olhar o iFood.')) avisouCega = now;
    vivo = Date.now(); return;
  }
  enxergou = now;
  if (p.source_at > visto) {
    visto = p.source_at; const l = T.doDeliveryOS(v, visto); for (const o of l.em_preparo ?? []) o.id = o.id.slice(0, 16);
    loja = T.observar(sL, l); praca = P.observar(sP, { dia: l.dia, t: l.t, ...P.doDeliveryOS(v) }, loja);
  }
  const cancelados = (v.delivery?.orders ?? []).filter(o => o.gestor?.estado === 'TERMINAL_RECORDED' && o.gestor.evento === 'CANCELLED' && o.gestor.classe === 'correspondencia_comprovada' && now - o.gestor.em <= REGRAS.CANCELADO_MS).map(o => o.codigo_curto);
  for (const setor of m === 'ensaio' ? SETORES : [m]) {
    const s = situacoes({ setor, now, prod: p.orders, x, loja, praca, cancelados }, M[setor]), d = decidir(s.sits, s.mem, now), disse = d.fala && dizer(setor, d.fala.tipo, d.fala.frase);
    M[setor] = d.fala && !disse ? s.mem : d.mem;
    if (disse && d.fala.tipo === 'travado') (M.avisados ??= []).push({ id: d.fala.id, t: now });
  }
  // desfecho, para o ensaio se julgar sozinho: quanto tempo o pedido avisado ainda ficou na cozinha
  M.avisados = (M.avisados ?? []).filter(a => { const o = M.delivery?.vistos?.[a.id]; if (o && !o.saiu) return true; if (o) anotar(now, 'desfecho', 'saiu', 'Comanda ' + Number(o.seq) + ' saiu da cozinha ' + Math.round((o.saiu - a.t) / 60000) + ' min depois do aviso.'); return false; });
  gravar(CH.mem, M); vivo = Date.now();
}
setInterval(() => { try { passo(); } catch (e) { console.warn('voz-setor', e); } }, 5000);

// Menu: trocar o modo e ler o diário. Fica ao lado do botão da voz que já existe.
function diario() {
  const hoje = (ler(CH.diario) ?? []).filter(x => x.d === quando(relogio())[0]), cria = (tag, texto, estilo) => { const e = D.createElement(tag); e.textContent = texto ?? ''; if (estilo) e.style.cssText = estilo; return e; };
  const d = cria('dialog', '', 'box-sizing:border-box;width:min(680px,94vw);max-height:84vh;overflow:auto;padding:22px;border:0;border-radius:14px;background:#fff;color:#14201a;font:400 17px/1.5 system-ui,sans-serif'), n = f => hoje.filter(f).length;
  d.append(cria('h2', 'O que a voz disse hoje', 'margin:0 0 6px;font-size:22px'), cria('p', 'Voz atual neste aparelho: ' + n(x => x.quem === 'hoje') + ' frases. Voz nova: caixa ' + n(x => /caixa$/.test(x.quem)) + ', delivery ' + n(x => /delivery$/.test(x.quem)) + '.', 'margin:0 0 14px'));
  const o = cria('ol', '', 'margin:0 0 18px;padding:0;list-style:none'); for (const x of hoje) if (x.quem !== 'hoje') { const li = cria('li', '', 'padding:8px 0;border-top:1px solid #d9e0da'); li.append(cria('b', x.h + '  '), x.frase, cria('small', '  ' + x.quem, 'color:#5b6a61')); o.append(li); }
  if (!o.childElementCount) o.append(cria('li', 'Nada até agora.'));
  const f = cria('button', 'Fechar', 'min-height:48px;padding:0 24px;border:0;border-radius:999px;background:#14201a;color:#fff;font:600 17px system-ui,sans-serif'); f.type = 'button'; f.onclick = () => d.close(); d.onclose = () => d.remove(); d.append(o, f); D.body.append(d); d.showModal();
}
function menu() {
  const ref = D.getElementById('tata-voz-perfil') ?? D.getElementById('tata-voz-alternar'); if (!ref || D.getElementById('tata-voz-setor')) return;
  const b = D.createElement('button'), l = D.createElement('button'), pintar = () => { b.textContent = ROTULO[modo()]; }; b.type = l.type = 'button'; b.className = l.className = ref.className; b.id = 'tata-voz-setor'; l.id = 'tata-voz-diario'; l.textContent = 'O que a voz disse hoje';
  b.onclick = e => { e.preventDefault(); gravar(CH.modo, MODOS[(MODOS.indexOf(modo()) + 1) % MODOS.length]); pintar(); }; l.onclick = e => { e.preventDefault(); diario(); };
  pintar(); ref.after(b, l);
}
if (D) { new MutationObserver(menu).observe(D.documentElement, { childList: true, subtree: true }); menu(); }
