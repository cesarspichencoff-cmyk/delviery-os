// Episódios, quadro e resposta, com noites inventadas (rotuladas assim: nada aqui é dado da loja).   node testes/regras.mjs
import { createRequire } from 'node:module'; import { novo, passo, resumo, contar, parou } from '../episodios.mjs'; import { quadro, resposta } from '../quadro.mjs';
const require = createRequire(import.meta.url), T = require('../../voz-setor-0201/termometro/motor.js'), P = require('../../voz-setor-0201/termometro/pracas.js'), F = require('../termometro/fala.js'), L = P.LIMITES, DIA = '2026-12-18';
let ok = 0, n = 0; const t = (nome, certo, x) => { n++; if (certo) ok++; else { console.log('FALHA', nome, x === undefined ? '' : JSON.stringify(x).slice(0, 900)); process.exitCode = 1; } };
const ms = m => Date.parse(DIA + 'T03:00:00Z') + Math.round(m * 60000);
/** pedidos: [{r: entrou, p: saiu, it: {praça: itens}}] em minutos do dia → roda a cada 20 s */
function noite(pedidos, { de = 1080, ate = 1390, falha = () => false } = {}) {
  const s = novo(), sL = T.novaSessao(), sP = P.novaSessao(), eps = [], Q = [];
  for (let k = 0; k < (ate - de) * 3; k++) {
    const m = de + k / 3, now = ms(m); if (falha(m)) continue;
    const prod = pedidos.map((o, i) => ({ o, i })).filter(({ o }) => o.r <= m && o.p > m).map(({ o, i }) => ({ key: String(i).padStart(16, '0').padEnd(64, '0'), code: String(1000 + i), sequence: null, minutes: Math.floor(m - o.r), items: Object.entries(o.it).map(([station, quantity]) => ({ station, quantity, sku: 'S' + station, note: false })) }));
    const v = { production_tv: { status: 'OBSERVED_PARTIAL', source_at: now, orders: prod } }, l = T.doDeliveryOS(v, now), c = P.doDeliveryOS(v), r = T.observar(sL, l), a = P.observar(sP, { dia: l.dia, t: l.t, ...c }, r), al = P.alvo(c);
    eps.push(...passo(s, { now, dia: l.dia, prod, r, a, al, L })); Q.push({ m, r, a, al, q: quadro({ now, r, a, al, L, s, prod, res: {} }), linha: F.linha(r, a, null, al) });
  }
  return { eps, Q, s };
}
/** jantar inventado: a cada `cada` min entra um pedido; Duplas enche entre 19h e 20h; `sem` = de quando a quando ninguém pede aquela praça */
const jantar = ({ duplas = 1, sem = null, loja = null, cada = .8, demora = 36, outras = .55 } = {}) => { const o = []; let k = 0;
  for (let r = 1085; r < 1380; r += r > 1130 && r < 1215 ? cada : 2.5) { k++; if (loja && r > loja[0] && r < loja[1]) continue; const it = {}; if (k % 4 !== 3 && !(sem && r > sem[0] && r < sem[1])) it.duplas = r > 1130 && r < 1215 ? Math.ceil(duplas) : 1; if (k % 2 || !it.duplas) it.enrolados = Math.ceil(outras); o.push({ r, p: r + (r > 1130 && r < 1215 ? demora : 18), it }); } return o; };

// ── a pausa aparece sozinha
const A = noite(jantar()), dA = A.eps.filter(x => x.alvo === 'duplas');
t('praça cheia sem ninguém pausar vira episódio, sem pausa', dA.length === 1 && dA[0].aviso && dA[0].pausa === null && dA[0].itens >= 28 && !dA[0].buraco, A.eps);
const ini = (dA[0].em - ms(0)) / 60000, B = noite(jantar({ sem: [ini + 2, ini + 30] })), dB = B.eps.filter(x => x.alvo === 'duplas');
t('pausou só a praça: reconhece, com começo e fim', dB.length === 1 && dB[0].pausa?.quem === 'praca' && dB[0].pausa.de <= 4 && dB[0].pausa.ate >= 27 && dB[0].pausa.ate <= 34, dB);
t('pausando, a praça esvazia antes', dB[0].calmou !== null && (dA[0].calmou ?? 60) > dB[0].calmou, [dA[0].calmou, dB[0].calmou]);
const C = noite(jantar({ loja: [ini + 2, ini + 24] })), dC = C.eps.filter(x => x.alvo === 'duplas');
t('pausou a loja toda: reconhece como loja, não como praça', dC.length === 1 && dC[0].pausa?.quem === 'loja' && dC[0].pausa.ate >= 21 && dC[0].pausa.ate <= 27, dC);
const D = noite(jantar(), { falha: m => m > ini + 5 && m < ini + 14 }), dD = D.eps.filter(x => x.alvo === 'duplas');
t('leitura perdida no meio: fica marcado e não entra na conta', dD[0].buraco === true && !resumo(D.eps).duplas, dD);
const E1 = noite(jantar({ duplas: 1, cada: 2, demora: 20 })); t('noite tranquila: nenhum episódio', E1.eps.length === 0, E1.eps);
const H = noite(jantar({ demora: 60 })); t('cheia por mais de uma hora conta uma vez só', H.eps.filter(x => x.alvo === 'duplas').length === 1, H.eps.filter(x => x.alvo === 'duplas'));
// praça rara: oito pedidos sem ela acontecem por acaso, e isso não é pausa
const rara = jantar({ duplas: 1, cada: 1.5, demora: 20 }).map((o, i) => ({ ...o, it: { enrolados: 1, ...(i % 11 === 0 && { enrolados_quentes: 3 }) } })), G = noite(rara);
t('praça pouco pedida nunca é chamada de pausada', G.Q.every(x => x.q.pracas.every(p => !['parada', 'voltar'].includes(p.estado))) && G.eps.length === 0, G.eps);
t('fim do jantar fecha o que ficou aberto, marcado como incompleto', noite(jantar().filter(o => o.r < 1400), { ate: ini + 10 }).eps.length === 0);
t('nada de pedido ou pessoa no que vai para o servidor', dB.every(x => Object.keys(x).sort().join() === 'alvo,aviso,buraco,calmou,depois,dia,em,fila,itens,min,pausa'), dB);

// ── o que as telas dizem
const em = (N, m) => N.Q.findLast(x => x.m <= m), q1 = em(A, ini + 1).q, du = q => q.pracas.find(p => p.id === 'duplas');
t('no aviso, o quadro aponta a praça e o que pesa nela', du(q1).estado === 'pausar' && q1.sugestao.join() === 'duplas' && !q1.loja && du(q1).pesam[0].sku === 'Sduplas', q1);
const pausando = A.Q.filter(x => x.r.estado === 'pausar');
t('loja no limite por causa de uma praça: o cartão manda pausar só ela', pausando.length > 0 && pausando.every(x => x.al.pracas.length !== 1 || x.linha.titulo === 'Hora de pausar só Duplas' && /As outras praças estão abaixo do limite/.test(x.linha.texto[0]) && /Se não baixar em 15 min, pause a loja/.test(x.linha.texto[1]) && x.linha.area === 'duplas'), pausando[0]?.linha);
const cheia = { itens: { duplas: 40, enrolados: 50, combinados: 30 } }, r0 = { ...pausando[0].r, estado: 'pausar', foco: true }, lc = F.linha(r0, null, null, P.alvo(cheia));
t('três praças cheias: o cartão pede a loja e diz quais', lc.titulo === 'Hora de pausar a loja' && lc.praca === 'São 3 praças cheias ao mesmo tempo: Duplas, Combinados e Enrolados.', lc);
t('sem a conta das praças, o cartão é o de antes', F.linha(r0, null, null).titulo === 'Hora de pausar a loja');
t('tela e resposta nunca se contradizem', A.Q.concat(B.Q, C.Q).every(x => { const f = resposta(x.q).filter(y => y.tipo === 'acao').map(y => y.texto).join(' '); return x.q.loja === /Pause a loja toda/.test(f) && (x.q.sugestao.length > 0) === /^Confira/.test(f); }));
t('a voz, o cartão e o quadro apontam a mesma praça', A.Q.every(x => x.linha?.estado !== 'pausar' || (x.al.pracas.length ? x.linha.area === x.al.pracas[0] && x.q.sugestao.includes(x.al.pracas[0]) : x.q.loja)));
const parada = B.Q.filter(x => ['parada', 'voltar'].includes(du(x.q).estado)), N1 = noite(jantar({ sem: [ini + 2, ini + 30] }), { ate: ini + 24 }), u1 = N1.Q.at(-1), leve = quadro({ now: ms(u1.m), r: { ...u1.r, estado: 'enchendo' }, a: null, al: u1.al, L, s: N1.s, prod: [], res: {} });
t('pausada: a tela diz que parece pausada; vazia e com a cozinha folgada, que pode voltar', parada.length > 0 && parada.every(x => x.m > ini + 12 && x.m < ini + 36) && u1.q.loja && du(u1.q).estado === 'parada' && du(leve).estado === 'voltar' && /Pode voltar com Duplas/.test(resposta(leve).map(x => x.texto).join()), [du(u1.q), du(leve)]);
t('no almoço só conta, não manda pausar', (() => { const N = noite(jantar().map(o => ({ ...o, r: o.r - 380, p: o.p - 380 })), { de: 700, ate: 890 }); return N.eps.length === 0 && N.Q.every(x => !x.q.sugestao.length && !x.q.loja) && /No almoço eu só observo/.test(resposta(N.Q[300].q)[1].texto); })());
t('sem nada a fazer, a resposta é não, com a contagem', /^Não\. Nenhuma praça pede pausa agora/.test(resposta(em(A, 1110).q)[0].texto), resposta(em(A, 1110).q));

// ── o que já se aprendeu
const ep = (quem, calmou, x) => ({ alvo: 'duplas', pausa: quem && { quem, de: 1, ate: 20 }, calmou, buraco: false, ...x });
t('poucos casos: diz que é pouco, sem comparar', contar('duplas', resumo([ep('praca', 12), ep(null, 30), ep(null, 30), ep(null, 30)])).texto === 'Duplas encheu 4 vezes (pausando só Duplas 1, sem pausar 3). Ainda é pouco para comparar.');
t('três de cada lado: compara, com a contagem junto', contar('duplas', resumo([12, 14, 20].map(x => ep('praca', x)).concat([25, 31, null].map(x => ep(null, x))))).texto === 'Duplas esvaziou em uns 14 min pausando só Duplas (3 vezes), e em 31 min sem pausar (3 vezes).', contar('duplas', resumo([12, 14, 20].map(x => ep('praca', x)).concat([25, 31, null].map(x => ep(null, x))))));
t('nada visto: nada dito', contar('duplas', {}) === null);
console.log(ok + '/' + n + ' regras');
