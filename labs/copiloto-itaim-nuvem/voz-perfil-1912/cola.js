// ── cola do navegador (vai depois das regras, dentro do mesmo bloco) ──
const PERFIL_KEY = 'tata-voz-perfil-v1', MEM_KEY = 'tata-voz-gov-v1', VOZ_KEY = 'tata-voz-v1', TOUCH_KEY = 'tata.itaim.estacao-touch';
const W = globalThis, ls = (() => { try { return W.localStorage; } catch { return null; } })();
const lerJ = k => { try { return JSON.parse(ls?.getItem(k) ?? 'null'); } catch { return null; } };
const gravarJ = (k, v) => { try { ls?.setItem(k, JSON.stringify(v)); } catch {} };
const dia = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(t);
const PERFIS = ['touch', 'caixa', 'tudo'], ROT = { touch: 'Touch do delivery', caixa: 'Caixa', tudo: 'Tudo (gerência)' };
function perfil() { const p = ls?.getItem(PERFIL_KEY); if (PERFIS.includes(p)) return p; let t = null; try { t = ls?.getItem(TOUCH_KEY); } catch {} return t === 'touch-delivery' ? 'touch' : 'caixa'; }
function vozLigada(now) { const m = lerJ(VOZ_KEY); return !!m?.ligada && !((m?.silencioAte ?? 0) > now); }
let ultimaLeitura = null, ultimaFresca = 0, falouParada = 0;
const fresca = now => ultimaLeitura && Number.isSafeInteger(ultimaLeitura.observed_at) && now - ultimaLeitura.observed_at <= 46000;
// 1) Leitura: a mesma que a tela recebe. Só observa respostas JSON do próprio site; nunca faz pedido novo.
if (typeof W.fetch === 'function' && !W.fetch.__tataGov) {
  const orig = W.fetch.bind(W);
  const novo = async (...a) => { const r = await orig(...a); try {
    const u = new URL(typeof a[0] === 'string' ? a[0] : a[0]?.url ?? '', location.href);
    if (u.origin === location.origin && u.pathname.startsWith('/api/') && r.ok && /json/i.test(r.headers.get('content-type') ?? ''))
      r.clone().json().then(j => { if (j && j.unit === 'ITAIM' && ('motoboys_tv' in j || 'production_tv' in j) && Number.isSafeInteger(j.observed_at)) { ultimaLeitura = j; ultimaFresca = Date.now(); } }).catch(() => {});
  } catch {} return r; };
  novo.__tataGov = true; W.fetch = novo;
}
// 2) Fala: a voz original passa só no perfil "Tudo", ou quando esta camada está sem leitura (falha aberta: nunca muda).
const synth = W.speechSynthesis, Utter = W.SpeechSynthesisUtterance;
if (synth && !synth.__tataGov) {
  const speak = synth.speak.bind(synth);
  synth.speak = u => { const txt = String(u?.text ?? '');
    if (u?.__tataGov || !txt.trim() || /^Voz da Tat/.test(txt) || perfil() === 'tudo' || !fresca(Date.now())) return speak(u); };
  synth.__tataGov = true; synth.__falar = speak;
}
let escolher = null; import('/surfaces/assistente-turno.js').then(m => { escolher = m.escolherVoz; }).catch(() => {});
let modelo = null; import('/surfaces/expedicao-agora.js').then(m => { modelo = m.modeloExpedicao; }).catch(() => {});
function falar(t) { try { if (!synth || !Utter) return false; const u = new Utter(t); u.lang = 'pt-BR'; u.rate = 1; u.pitch = 1; const v = escolher?.(synth.getVoices?.()); if (v) u.voice = v; u.__tataGov = true; synth.__falar(u); return true; } catch { return false; } }
const emServico = now => { const d = new Date(now - 3 * 3600000), m = d.getUTCHours() * 60 + d.getUTCMinutes(), fds = [0, 6].includes(d.getUTCDay()); return (m >= 660 && m < (fds ? 990 : 900)) || (m >= 1080 && m < 1380); };
// 3) A cada 5 s: decide no máximo uma frase.
function tick() { const now = Date.now(), p = perfil(); if (p === 'tudo' || !vozLigada(now) || W.document?.hidden && !W.document?.body?.classList?.contains('estacao-touch')) return;
  let mem = lerJ(MEM_KEY); if (!mem || mem.dia !== dia(now)) mem = { dia: dia(now) };
  if (!fresca(now) || !modelo) {
    if (p === 'caixa' && ultimaFresca && now - ultimaFresca > GOV.LEITURA_PARADA_MS && falouParada < ultimaFresca && emServico(now) && now - (mem.ultimo ?? 0) >= GOV.INTERVALO_MS) { if (falar('Leitura parada.')) { falouParada = now; mem.ultimo = now; gravarJ(MEM_KEY, mem); } }
    return; }
  let x = null; try { x = modelo(ultimaLeitura, now); } catch {}
  if (!x) return;
  const prod = Array.isArray(ultimaLeitura.production_tv?.orders) ? ultimaLeitura.production_tv.orders : [];
  const r = decidir(situacoes(x, prod, p), mem, now);
  if (r.frase && !falar(r.frase)) return;
  gravarJ(MEM_KEY, { ...r.mem, dia: dia(now) });
}
setInterval(tick, 5000);
// 4) Menu Conta: escolher o perfil da voz neste aparelho.
function menu() { const ref = W.document?.getElementById('tata-voz-alternar'); if (!ref || W.document.getElementById('tata-voz-perfil')) return;
  const b = W.document.createElement('button'); b.type = 'button'; b.id = 'tata-voz-perfil'; b.className = ref.className;
  const pintar = () => { b.textContent = 'Voz fala para: ' + ROT[perfil()]; b.title = perfil() === 'tudo' ? 'Fala todos os avisos da Tatá' : perfil() === 'touch' ? 'Motoboy na loja há 15 min (comanda), praças sobrecarregadas, 60/70 em preparo' : 'Pronto parado e motoboy sem retirar (iFood), atraso crítico (comanda), 60/70 em preparo, leitura parada'; };
  b.onclick = e => { e.preventDefault(); const i = (PERFIS.indexOf(perfil()) + 1) % PERFIS.length; try { ls?.setItem(PERFIL_KEY, PERFIS[i]); } catch {} pintar(); };
  pintar(); ref.after(b); }
if (W.document) { new MutationObserver(menu).observe(W.document.documentElement, { childList: true, subtree: true }); menu(); }
