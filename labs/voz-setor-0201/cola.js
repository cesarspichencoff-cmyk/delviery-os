// ── Cola do navegador: vai no mesmo bloco, depois do termômetro (T, P) e das regras. É a voz oficial desde 02/01/2027: entra
//    por cima da voz de 19/12, sem alterar nada do que está no ar, e a cala enquanto estiver viva. Ninguém configura nada:
//    cada aparelho ouve o setor que já tinha no botão "Voz fala para" (Touch → delivery, Caixa → caixa, Tudo → os dois), e
//    ligar, desligar e silenciar continuam no botão de sempre. Se esta camada falhar, a voz de 19/12 volta sozinha em 30 s.
const W = globalThis, D = W.document, CH = { perfil: 'tata-voz-perfil-v1', touch: 'tata.itaim.estacao-touch', mem: 'tata-voz-setor-mem-v1', diario: 'tata-voz-diario-v1', voz: 'tata-voz-v1', termo: 'tata-termometro-v1' };
const texto = k => { try { return W.localStorage.getItem(k); } catch { return null; } }, ler = k => { try { return JSON.parse(texto(k)); } catch { return null; } }, gravar = (k, x) => { try { W.localStorage.setItem(k, JSON.stringify(x)); } catch {} };
const OUVE = { touch: ['delivery'], caixa: ['caixa'], tudo: SETORES }, NOME = { caixa: 'Caixa', delivery: 'Delivery', desfecho: 'depois do aviso', antiga: 'voz antiga' };
const AJUDA = { touch: 'Pedido travado com motoboy na loja e pedido cancelado', caixa: 'Pausar e reabrir, só a praça ou a loja toda, praça cheia, pedido pronto com motoboy na loja e tela sem leitura', tudo: 'As duas listas: a do caixa e a do delivery' };
const perfil = () => { const p = texto(CH.perfil); return Object.hasOwn(OUVE, p ?? '') ? p : texto(CH.touch) === 'touch-delivery' ? 'touch' : 'caixa'; };   // a mesma conta da voz de 19/12
const FMT = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }), quando = t => FMT.format(t).split(' ');
let relogio = Date.now, modelo = null, escolher = null, v = null, visto = 0, loja = null, praca = null, alvo = null, vivo = Date.now(), enxergou = 0, avisouCega = 0;   // já nasce viva: ao abrir a página, a voz antiga não fala primeiro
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

// Diário do aparelho: o que a voz disse nos últimos 14 dias. Número de comanda e minutos; nada sai daqui.
function anotar(t, quem, tipo, frase) {
  const [d, h] = quando(t), limite = quando(t - 14 * 86400000)[0];
  gravar(CH.diario, [...(ler(CH.diario) ?? []).filter(x => x.d >= limite), { d, h, quem, tipo, frase, ...(loja?.minutos != null && { fila: loja.fila, min: Math.round(loja.minutos) }) }].slice(-4000));
}

// Uma voz por aparelho: com esta camada viva, as frases antigas não saem. Só passa a resposta do botão ("Voz da Tatá ligada").
// Com a página escondida o navegador atrasa o relógio para uma vez por minuto, por isso a folga maior.
const synth = W.speechSynthesis, Fala = W.SpeechSynthesisUtterance, cru = synth && (synth.__falar ?? synth.speak.bind(synth)), antes = synth?.speak.bind(synth);
const assumiu = () => Date.now() - vivo < (D.hidden ? 90000 : 30000);
if (synth) {
  const passa = f => u => { const x = String(u?.text ?? '').trim(), botao = /^Voz da Tat/.test(x); if (assumiu() && !botao) return; if (x && !botao) u.addEventListener?.('start', () => anotar(relogio(), 'antiga', 'antiga', x), { once: true }); return f(u); };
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
  if (D.hidden && !D.body?.classList.contains('estacao-touch')) { vivo = Date.now(); return; }
  const ouve = OUVE[perfil()], now = relogio(), dia = quando(now)[0], voz = ler(CH.voz), pode = voz?.ligada && !(voz.silencioAte > now), p = v?.production_tv, guardada = ler(CH.mem), M = guardada?.dia === dia ? guardada : { dia };
  const dizer = (setor, tipo, frase) => { if (!pode || !falar(setor, frase)) return false; anotar(now, setor, tipo, frase); return true; };
  const fresca = v && now - v.observed_at <= 46000; if (fresca && !modelo) return;
  // sem a lista da cozinha não há o que julgar: três minutos assim, no expediente, e o caixa precisa saber (uma vez por queda)
  const x = fresca ? modelo(v, now) : null;
  if (!x || p?.status !== 'OBSERVED_PARTIAL' || x.fontes.producao === null) {
    if (ouve.includes('caixa') && enxergou && now - enxergou > 180000 && avisouCega < enxergou && expediente(now) && dizer('caixa', 'cega', 'Parei de ver os pedidos. Olhar o iFood.')) avisouCega = now;
    vivo = Date.now(); return;
  }
  enxergou = now;
  if (p.source_at > visto) {
    visto = p.source_at; const l = T.doDeliveryOS(v, visto); for (const o of l.em_preparo ?? []) o.id = o.id.slice(0, 16);
    const q = P.doDeliveryOS(v); loja = T.observar(sL, l); praca = P.observar(sP, { dia: l.dia, t: l.t, ...q }, loja); alvo = P.alvo(q);
  }
  const cancelados = (v.delivery?.orders ?? []).filter(o => o.gestor?.estado === 'TERMINAL_RECORDED' && o.gestor.evento === 'CANCELLED' && o.gestor.classe === 'correspondencia_comprovada' && now - o.gestor.em <= REGRAS.CANCELADO_MS).map(o => o.codigo_curto);
  volta(ouve, { now, prod: p.orders, x, loja, praca, alvo, cancelados }, M, (setor, f) => { const disse = dizer(setor, f.tipo, f.frase); if (disse && f.tipo === 'travado') (M.avisados ??= []).push({ id: f.id, t: now }); return disse; });
  // desfecho, para a voz poder ser julgada: quanto tempo o pedido avisado ainda ficou na cozinha
  M.avisados = (M.avisados ?? []).filter(a => { const o = M.delivery?.vistos?.[a.id]; if (o && !o.saiu) return true; if (o) anotar(now, 'desfecho', 'saiu', 'Comanda ' + Number(o.seq) + ' saiu da cozinha ' + Math.round((o.saiu - a.t) / 60000) + ' min depois do aviso.'); return false; });
  gravar(CH.mem, M); vivo = Date.now();
}
setInterval(() => { try { passo(); } catch (e) { console.warn('voz-setor', e); } }, 5000);

// Menu: o diário fica ao lado do botão que já existe, e a ajuda daquele botão passa a dizer o que a voz nova fala.
function diario() {
  const hoje = (ler(CH.diario) ?? []).filter(x => x.d === quando(relogio())[0]), ditas = hoje.filter(x => x.quem !== 'desfecho').length, cria = (tag, txt, estilo) => { const e = D.createElement(tag); e.textContent = txt ?? ''; if (estilo) e.style.cssText = estilo; return e; };
  const d = cria('dialog', '', 'box-sizing:border-box;width:min(680px,94vw);max-height:84vh;overflow:auto;padding:22px;border:0;border-radius:14px;background:#fff;color:#14201a;font:400 17px/1.5 system-ui,sans-serif');
  d.append(cria('h2', 'O que a voz disse hoje', 'margin:0 0 6px;font-size:22px'), cria('p', 'Este aparelho ouve: ' + OUVE[perfil()].map(x => NOME[x]).join(' e ') + '. ' + (ditas === 1 ? '1 frase' : ditas + ' frases') + ' até agora.', 'margin:0 0 14px'));
  const o = cria('ol', '', 'margin:0 0 18px;padding:0;list-style:none'); for (const x of hoje) { const li = cria('li', '', 'padding:8px 0;border-top:1px solid #d9e0da'); li.append(cria('b', x.h + '  '), x.frase, cria('small', '  ' + (NOME[x.quem] ?? ''), 'color:#5b6a61')); o.append(li); }
  const f = cria('button', 'Fechar', 'min-height:48px;padding:0 24px;border:0;border-radius:999px;background:#14201a;color:#fff;font:600 17px system-ui,sans-serif'); f.type = 'button'; f.onclick = () => d.close(); d.onclose = () => d.remove(); d.append(o, f); D.body.append(d); d.showModal();
}
function menu() {
  const b = D.getElementById('tata-voz-perfil'), ref = b ?? D.getElementById('tata-voz-alternar'); if (!ref) return;
  if (b && !b.dataset.setor) { const dica = () => { b.title = AJUDA[perfil()]; }; b.dataset.setor = '1'; b.addEventListener('click', dica); dica(); }
  if (D.getElementById('tata-voz-diario')) return;
  const l = D.createElement('button'); l.type = 'button'; l.id = 'tata-voz-diario'; l.className = ref.className; l.textContent = 'O que a voz disse hoje'; l.onclick = e => { e.preventDefault(); diario(); }; ref.after(l);
}
new MutationObserver(menu).observe(D.documentElement, { childList: true, subtree: true }); menu();
