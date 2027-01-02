// Prova cada regra da voz por setor, uma condição de cada vez.   node testes/regras.mjs
import { createRequire } from 'node:module'; import { situacoes, decidir, REGRAS, SETORES, ifoodFalado, parecePausada, volta } from '../regras.mjs';
let ok = 0, n = 0; const t = (nome, certo, x) => { n++; if (certo) ok++; else { console.log('FALHA', nome, x === undefined ? '' : JSON.stringify(x).slice(0, 500)); process.exitCode = 1; } };
const T0 = Date.parse('2026-12-30T19:00:00-03:00'), MIN = 60000, k = i => String(i).padStart(4, '0').repeat(16);
const ped = (i, minutes, o = {}) => ({ key: k(i), code: String(1000 + i), sequence: String(i).padStart(3, '0'), minutes, passed: 12, remaining: null, courier: true, items: [{ station: 'enrolados', quantity: 2, note: false, sku: null }], ...o });
const moto = (i, minutos) => ({ tipo: 'esperando', code: String(1000 + i), minutos }), pronto = (i, minutos) => ({ tipo: 'entregar', code: String(1000 + i), minutos });
const loja = (estado, o = {}) => ({ estado, turno: 'jantar', minutos: 42.4, fila: 45, foco: true, desde: 1140, sem_entrada: 1, tendencia: 'estavel', ...o });
/** passos: [[minuto, {prod, x, loja, praca, cancelados}]] → frases faladas, com o minuto */
function toca(setor, passos, mem = {}) { const f = []; for (const [m, e] of passos) { const now = T0 + Math.round(m * MIN), s = situacoes({ setor, now, prod: [], x: { agir: [], naLoja: [] }, loja: null, praca: null, cancelados: [], ...e }, mem), d = decidir(s.sits, s.mem, now); mem = JSON.parse(JSON.stringify(d.mem)); if (d.fala) f.push([m, d.fala.frase, d.fala.tipo]); } return f; }
const so = f => f.map(x => x[1]), de = (a, b, p, g) => Array.from({ length: Math.round((b - a) / p) + 1 }, (_, i) => { const m = +(a + i * p).toFixed(6); return [m, g(m)]; });

// ── caixa: a loja
let f = toca('caixa', de(0, 14, 1, () => ({ loja: loja('pausar') })));
t('pausar fala uma vez, não enquanto dura', f.length === 1 && f[0][1] === 'Hora de pausar a loja. Pedido novo leva uns 42 minutos.', f);
const A = { praca: 'enrolados', itens: 45, limite: 42, desde: 1138, foco: true };
f = toca('caixa', de(0, 14, 1, () => ({ loja: loja('pausar'), praca: A })));
t('sem saber quais praças estão cheias, a frase é a da loja', f.length === 1 && f[0][1] === 'Hora de pausar a loja. Pedido novo leva uns 42 minutos.', f);
// ── pausar só a praça, não a loja toda
const P = createRequire(import.meta.url)('../termometro/pracas.js'), ITENS = { combinados: 10, duplas: 12, enrolados: 45, cozinha_quentes: 9, enrolados_quentes: 4 }, alvo = (mais, ultima) => P.alvo({ itens: { ...ITENS, ...mais }, ultima });
f = toca('caixa', de(0, 14, 1, () => ({ loja: loja('pausar'), praca: A, alvo: alvo() })));
t('uma praça cheia: manda pausar só ela, uma vez', f.length === 1 && f[0][1] === 'Hora de pausar só Enrolados, 45 itens. As outras praças estão abaixo do limite.', f);
f = toca('caixa', de(0, 14, 1, () => ({ loja: loja('pausar'), praca: A, alvo: alvo({ duplas: 40 }) })));
t('duas praças cheias: as duas, a mais apertada primeiro', f.length === 1 && f[0][1] === 'Hora de pausar só Duplas, 40 itens e Enrolados, 45 itens. As outras praças estão abaixo do limite.', f);
f = toca('caixa', de(0, 14, 1, () => ({ loja: loja('pausar'), praca: A, alvo: alvo({ duplas: 40, combinados: 30 }) })));
t('três cheias: aí é a loja', f.length === 1 && f[0][1] === 'Hora de pausar a loja. Pedido novo leva uns 42 minutos. Praças cheias: Duplas, Combinados e Enrolados.', f);
f = toca('caixa', de(0, 14, 1, () => ({ loja: loja('pausar'), alvo: alvo({ enrolados: 37 }) })));
t('nenhuma cheia: a loja', f.length === 1 && f[0][1] === 'Hora de pausar a loja. Pedido novo leva uns 42 minutos.', f);
t('praça que já parou de receber pedido não é mandada pausar de novo', alvo({}, { enrolados: 12 }).pracas.length === 0 && alvo({}, { enrolados: 11 }).pracas[0] === 'enrolados');
t('praça a 90% do limite já conta como cheia; menos que isso, não', alvo({ enrolados: 38 }).cheias.length === 1 && alvo({ enrolados: 37 }).cheias.length === 0);
f = toca('caixa', [...de(0, 14, 1, () => ({ loja: loja('pausar'), alvo: alvo() })), ...de(15, 40, 1, () => ({ loja: loja('acima', { foco: false, fila: 51 }), alvo: alvo() }))]);
t('pausou a praça e a cozinha não baixou: 15 min depois pede a loja', f.length === 2 && f[1][0] === 15 && f[1][1] === 'A cozinha continua cheia, com 51 pedidos. Hora de pausar a loja.', f);
f = toca('caixa', [...de(0, 14, 1, () => ({ loja: loja('pausar'), praca: A })), ...de(15, 20, 1, () => ({ loja: loja('acima', { foco: false, tendencia: 'descendo' }), praca: A }))]);
t('a praça já dita na frase da loja não volta sozinha', f.length === 1, f);
f = toca('caixa', [...de(0, 14, 1, () => ({ loja: loja('pausar') })), ...de(15, 40, 1, () => ({ loja: loja('acima', { foco: false, fila: 51 }) }))]);
t('um lembrete só, se continua entrando', f.length === 2 && f[1][0] === 15 && f[1][1] === 'A cozinha continua cheia, com 51 pedidos. Hora de pausar a loja.', f);
f = toca('caixa', [...de(0, 14, 1, () => ({ loja: loja('pausar') })), ...de(15, 40, 1, () => ({ loja: loja('acima', { foco: false, tendencia: 'descendo' }) }))]);
t('sem lembrete se a cozinha já está descendo', f.length === 1, f);
f = toca('caixa', de(0, 30, 1, () => ({ loja: loja('segurar', { foco: false, sem_entrada: 9 }) })));
t('loja já pausada: nada a dizer', f.length === 0, f);
f = toca('caixa', [...de(0, 10, 1, () => ({ loja: loja('segurar', { foco: false, sem_entrada: 9, fila: 62 }) })), ...de(11, 25, 1, () => ({ loja: loja('acima', { foco: false, fila: 62 }) }))]);
t('reabriu com a cozinha cheia: "Ainda não", uma vez', f.length === 1 && f[0][1] === 'Ainda não é hora de reabrir. São 62 pedidos na cozinha.', f);
f = toca('caixa', [...de(0, 10, 1, () => ({ loja: loja('segurar', { foco: false, sem_entrada: 9, fila: 30 }) })), ...de(11, 25, 1, () => ({ loja: loja('acima', { foco: false, fila: 30 }) }))]);
t('reabriu com 30 na cozinha: silêncio', f.length === 0, f);
f = toca('caixa', de(0, 9, 1, () => ({ loja: loja('voltar', { minutos: 30, fila: 25, sem_entrada: 20 }) })));
t('pode reabrir, uma vez', f.length === 1 && f[0][1] === 'Pode reabrir a loja.', f);
f = toca('caixa', de(0, 9, 1, () => ({ loja: loja('voltar', { minutos: 30, fila: 25, foco: false, sem_entrada: 1 }) })));
t('se a loja já está recebendo, não manda reabrir', f.length === 0, f);
f = toca('caixa', de(0, 9, 1, () => ({ loja: loja('pausar', { turno: 'almoco' }) })));
t('almoço não tem prova: silêncio', f.length === 0, f);

// ── caixa: a praça
f = toca('caixa', de(0, 14, 1, () => ({ loja: loja('enchendo', { minutos: 37, foco: false }), praca: A })));
t('praça cheia fala uma vez e pede para conferir', f.length === 1 && f[0][1] === 'Praça Enrolados encheu: 45 itens. Conferir se precisa pausar só ela.', f);
const gargalos = ['combinados', 'duplas', 'enrolados', 'cozinha_quentes', 'enrolados_quentes'].map(praca => ({ tipo: 'gargalo', praca, pedidos: 9 }));
f = [...toca('caixa', de(0, 30, 1, () => ({ loja: loja('enchendo', { foco: false }), x: { agir: [], naLoja: [], gargalos } }))), ...toca('delivery', de(0, 30, 1, () => ({ x: { agir: [], naLoja: [], gargalos } })))];
t('a regra antiga acusando as cinco praças não vira frase em setor nenhum', f.length === 0, f);
// depois do aviso: a praça esvazia e 9 pedidos entram sem nada dela
const sem = (i, m, entrou) => ped(i, m - entrou, { passed: null, remaining: 10, items: [{ station: 'duplas', quantity: 1, note: false, sku: null }] });
const roteiro = (quantos, lojaDepois = 'enchendo') => [...de(0, 2, 1, m => ({ loja: loja('enchendo', { foco: false }), praca: A, prod: [ped(1, 5 + m)] })),
  ...de(3, 40, 1, m => ({ loja: loja(lojaDepois, { foco: false, sem_entrada: 1 }), praca: m < 8 ? A : null, prod: Array.from({ length: quantos }, (_, i) => i).filter(i => m >= 3 + i).map(i => sem(10 + i, m, 3 + i)) }))];
f = toca('caixa', roteiro(9)).filter(x => x[2] === 'volta');
t('praça que parece pausada e esvaziou: lembra de voltar, uma vez', f.length === 1 && f[0][1] === 'Praça Enrolados esvaziou. Se está pausada, pode voltar.', f);
const meia = roteiro(9).map(([m, e]) => [m, { ...e, alvo: alvo({ enrolados: m < 12 ? 36 : 20 }) }]); f = toca('caixa', meia).filter(x => x[2] === 'volta');
t('com a contagem da praça, só manda voltar depois que ela esvaziou de verdade', f.length === 1 && f[0][0] >= 12 && toca('caixa', meia.map(([m, e]) => [m, { ...e, alvo: alvo({ enrolados: 36 }) }])).every(x => x[2] !== 'volta'), f);
t('com só 6 pedidos sem ela ainda pode ser acaso: silêncio', toca('caixa', roteiro(6)).every(x => x[2] !== 'volta'));
t('com a loja cheia não manda voltar praça', toca('caixa', roteiro(9, 'acima')).every(x => x[2] !== 'volta'));
f = toca('caixa', [...roteiro(9).slice(0, 10), ...de(10, 50, 1, m => ({ loja: loja('enchendo', { foco: false }), prod: [ped(50, m - 9.5), ...Array.from({ length: 9 }, (_, i) => i).filter(i => m >= 11 + i).map(i => sem(70 + i, m, 11 + i))] }))]);
t('se a praça voltou a receber pedido, não diz nada', f.every(x => x[2] !== 'volta'), f);
t('praça nunca vista não parece pausada', parecePausada({ entrou: {}, vistos: {} }, 'duplas', T0) === false);

// ── caixa: pedido pronto com motoboy na loja
f = toca('caixa', de(0, 20, 0.25, m => ({ x: { agir: [pronto(312, 20 + m)], naLoja: [] } })));
t('conta os 8 min com os dois na loja, e lembra aos 15', f.length === 2 && f[0][0] === 8 && f[1][0] === 15 && f[0][1] === 'iFood 13, 12: motoboy na loja, pedido pronto. Entregar.', f);
f = toca('caixa', de(0, 7.75, 0.25, m => ({ x: { agir: [pronto(312, 40 + m)], naLoja: [] } })));
t('motoboy há 40 min, pedido pronto agora: ainda não fala', f.length === 0, f);
f = toca('caixa', de(0, 9, 0.25, m => ({ x: { agir: [pronto(1, m), pronto(2, m), pronto(3, m), pronto(4, m)], naLoja: [] } })));
t('no máximo três números por frase, sem repetir', f.length === 2 && f[0][1] === 'iFood 10, zero 1, iFood 10, zero 2 e iFood 10, zero 3: motoboy na loja, pedido pronto. Entregar.' && /^iFood 10, zero 4:/.test(f[1][1]), f);
f = toca('caixa', de(0, 30, 1, m => ({ prod: [ped(1, 40 + m), ...Array.from({ length: 5 }, (_, i) => ped(20 + i, 5))], x: { agir: [moto(1, 20 + m)], naLoja: [], prontos: [{ tipo: 'pronto', code: '1077', minutos: 30 }], atrasados: [{ tipo: 'preparo', code: '1001', minutos: 60 }] } })));
t('caixa não ouve pedido em preparo, pronto parado nem lista de atrasados', f.length === 0, f);

// ── delivery: o pedido que trava
const fila = (o = {}) => { const c = { moto: 15, idade: 40, passaram: 3, passed: 12, folga: 6, cozinha: 5, ...o }; // primeiro todos na cozinha; depois os mais novos somem da lista
  const eu = m => ped(1, c.idade + m - 2, { passed: c.passed, ...c.eu }), novos = m => Array.from({ length: c.passaram }, (_, i) => ped(10 + i, c.idade + m - 2 - c.folga)), resto = m => Array.from({ length: c.cozinha }, (_, i) => ped(40 + i, 1 + m, { passed: null }));
  return [[0, { prod: [eu(0), ...novos(0), ...resto(0)] }], [1, { prod: [eu(1), ...resto(1)] }], [2, { prod: [eu(2), ...resto(2)], x: { agir: [moto(1, c.moto)], naLoja: [] } }]]; };
f = toca('delivery', fila());
t('ficou para trás com motoboy há 15 min: fala', f.length === 1 && f[0][1] === 'Comanda 1 ficou para trás: motoboy na loja há 15 minutos. Conferir Enrolados.', f);
t('motoboy há 14: silêncio', toca('delivery', fila({ moto: 14 })).length === 0);
t('29 min de cozinha: silêncio', toca('delivery', fila({ idade: 29 })).length === 0);
t('dentro do prazo: silêncio', toca('delivery', fila({ passed: null })).length === 0 && toca('delivery', fila({ passed: 0 })).length === 0);
t('só 2 pedidos passaram: silêncio', toca('delivery', fila({ passaram: 2 })).length === 0);
t('quem passou entrou quase junto (4 min): não conta', toca('delivery', fila({ folga: 4 })).length === 0);
t('fila de 50: exige 6 na frente, não 3', toca('delivery', fila({ cozinha: 50 })).length === 0 && toca('delivery', fila({ cozinha: 50, passaram: 6 })).length === 1);
f = toca('delivery', fila({ eu: { items: ['enrolados', 'duplas', 'combinados'].map(station => ({ station, quantity: 1, note: false, sku: null })) } }));
t('pedido com três praças não aponta praça', f[0]?.[1] === 'Comanda 1 ficou para trás: motoboy na loja há 15 minutos.', f);
f = toca('delivery', fila({ eu: { sequence: null } }));
t('sem número de comanda usa o do iFood', /^iFood 10, zero 1 ficou para trás/.test(f[0]?.[1]), f);
{ const novos = m => Array.from({ length: 4 }, (_, i) => ped(10 + i, 25 + m)), p = [[0, { prod: [ped(1, 40), ped(2, 41), ped(3, 42), ...novos(0)] }], ...de(1, 60, 1, m => ({ prod: [ped(1, 40 + m), ped(2, 41 + m), ped(3, 42 + m)], x: { agir: [moto(1, 15 + m), moto(2, 30 + m), moto(3, 20 + m)], naLoja: [] } }))];
  f = toca('delivery', p); t('três travados: o que espera há mais tempo primeiro, um a cada 20 min, nenhum repetido', f.length === 3 && f.map(x => +/\d+/.exec(x[1])[0]).join() === '2,3,1' && f[1][0] - f[0][0] >= 20 && f[2][0] - f[1][0] >= 20, f); }

// ── delivery: cancelado e alergia
f = toca('delivery', [[0, { prod: [ped(62, 10)] }], [1, { prod: [ped(62, 11)], cancelados: ['1062'] }], ...de(2, 10, 1, () => ({ cancelados: ['1062'] }))]);
t('cancelado na cozinha: fala uma vez', f.length === 1 && f[0][1] === 'Comanda 62 cancelada. Pode parar.', f);
f = toca('delivery', [[0, { prod: [ped(62, 10)] }], [1, { prod: [] }], [2, { prod: [], cancelados: ['1062'] }]]);
t('sumiu da lista e o cancelamento chegou em seguida: fala', f.length === 1, f);
f = toca('delivery', [[0, { prod: [ped(62, 10)] }], ...de(1, 20, 1, m => ({ prod: [], cancelados: m >= 10 ? ['1062'] : [] }))]);
t('cancelado bem depois de sair da cozinha: silêncio', f.length === 0, f);
t('cancelado que nunca passou pela cozinha: silêncio', toca('delivery', [[0, { prod: [ped(1, 5)] }], [1, { prod: [ped(1, 6)], cancelados: ['9999'] }]]).length === 0);
f = toca('delivery', [[0, { prod: [ped(62, 10), ped(63, 3, { code: '1062' })] }], [1, { prod: [ped(62, 11), ped(63, 4, { code: '1062' })], cancelados: ['1062'] }]]);
t('dois pedidos com o mesmo código: não arrisca o número', f.length === 0, f);
f = toca('delivery', [[0, { prod: [ped(62, 10, { sequence: null })] }], [1, { prod: [], cancelados: ['1062'] }]]);
t('cancelado sem comanda usa o iFood', f[0]?.[1] === 'Pedido iFood 10, 62 cancelado. Pode parar.', f);
t('"tem observação" não vira alergia', toca('delivery', de(0, 5, 1, () => ({ prod: [ped(47, 5, { items: [{ station: 'duplas', quantity: 1, note: true, sku: null }] })] }))).length === 0);
f = toca('delivery', de(0, 5, 1, () => ({ prod: [ped(47, 5, { allergy: true })] })));
t('alergia marcada pela leitura: fala uma vez', f.length === 1 && f[0][1] === 'Comanda 47 tem alergia. Ler a observação.', f);
f = toca('delivery', de(0, 30, 1, () => ({ loja: loja('pausar'), praca: A, x: { agir: [pronto(1, 20)], naLoja: [] } })));
t('delivery não ouve pausa, praça nem entrega', f.length === 0, f);

// ── as duas
f = toca('caixa', de(0, 2, 1 / 12, () => ({ loja: loja('pausar'), x: { agir: [pronto(1, 9)], naLoja: [] } })), { juntos: { 1001: T0 - 9 * MIN } });
t('duas coisas juntas: a pausa primeiro, a outra 20 s depois', f.length === 2 && f[0][2] === 'pausar' && f[1][2] === 'entregar' && Math.abs(f[1][0] - f[0][0] - 1 / 3) < 0.01, f);
t('sem leitura, sem frase', SETORES.every(s => toca(s, de(0, 5, 1, () => ({ x: null }))).length === 0));
t('número falado em pares', ifoodFalado('0407') === 'iFood zero 4, zero 7' && ifoodFalado('8312') === 'iFood 83, 12');
t('setor desconhecido não fala', toca('gerencia', de(0, 5, 1, () => ({ loja: loja('pausar') }))).length === 0);

// ── a volta do aparelho: quem ouve os dois setores ouve uma frase de cada vez
{ const roda = (ouve, min, dizer = () => true) => { const M = {}, F = []; for (let s = 0; s < min * 12; s++) { const now = T0 + s * 5000, m = s / 12; volta(ouve, { now, prod: [ped(62, 10 + m), ped(5, 3 + m)].slice(m < 1 ? 0 : 1), x: { agir: [pronto(1, 9)], naLoja: [] }, loja: loja('pausar'), praca: null, cancelados: m < 1 ? [] : ['1062'] }, M, (setor, f) => { const d = dizer(setor, f); if (d) F.push([s * 5, setor, f.tipo]); return d; }); } return { M, F }; };
  const { F } = roda(SETORES, 12); t('Tudo: as frases dos dois setores, nunca duas em menos de 20 s', F.some(x => x[1] === 'caixa') && F.some(x => x[1] === 'delivery') && F.every((x, i) => !i || x[0] - F[i - 1][0] >= 20), F);
  const so = s => roda([s], 12).F.map(x => x[2]).join(); t('Tudo: nenhuma frase se perde nem se repete', F.filter(x => x[1] === 'caixa').map(x => x[2]).join() === so('caixa') && F.filter(x => x[1] === 'delivery').map(x => x[2]).join() === so('delivery'), F);
  let liga = false; const r = roda(['caixa'], 3, () => liga); t('voz desligada: o aviso não é gasto', r.F.length === 0 && Object.keys(r.M.caixa.dito).length === 0 && !r.M.ultimo, r.M.caixa.dito); }
console.log(ok + '/' + n + ' regras');
