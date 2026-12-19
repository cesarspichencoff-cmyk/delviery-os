import { situacoes, decidir, GOV, ifoodFalado } from './regras.mjs';
let ok = 0, n = 0; const t = (nome, c, x) => { n++; if (c) ok++; else console.log('FALHA', nome, x !== undefined ? JSON.stringify(x).slice(0, 400) : ''); };
const M = (o = {}) => ({ resumo: { preparo: 20 }, agir: [], naLoja: [], prontos: [], conferir: [], atrasados: [], gargalos: [], ...o });
const esp = (seq, code, m) => ({ tipo: 'esperando', code, id: (seq ? 'Comanda ' + seq + ' · ' : '') + 'iFood ' + code, minutos: m });
const T0 = Date.parse('2026-12-19T12:00:00-03:00');
// roda uma sequência de leituras e devolve as frases
function rodar(perfil, leituras, passo = 23000) { let mem = {}, now = T0; const fr = []; for (const [x, prod] of leituras) { const r = decidir(situacoes(x, prod, perfil), mem, now); mem = r.mem; if (r.frase) fr.push(r.frase); now += passo; } return fr; }

// A1: três pedidos cruzam 15 min juntos → uma frase, em ordem de sequência Teknisa
let f = rodar('touch', [[M({ naLoja: [esp('071', '1111', 16), esp('058', '2222', 15), esp('062', '3333', 18)] }), []]]);
t('A1 agrupa 3 comandas em ordem', f[0] === 'Comandas 58, 62 e 71: motoboy na loja há mais de 15 minutos.', f);
// A2: mesmo pedido por 14 leituras sem piorar → fala uma vez
f = rodar('touch', Array.from({ length: 14 }, (_, i) => [M({ agir: [esp('058', '2222', 15 + Math.floor(i / 5))] }), []]));
t('A2 fala uma vez sem piorar de degrau', f.length === 1 && f[0] === 'Comanda 58: motoboy na loja há 15 minutos, pedido em preparo.', f);
// degrau 25 volta a falar
f = rodar('touch', [[M({ agir: [esp('058', '2222', 15)] }), []], [M({ agir: [esp('058', '2222', 20)] }), []], [M({ agir: [esp('058', '2222', 25)] }), []]]);
t('degrau 25 fala de novo', f.length === 2 && /25 minutos/.test(f[1]), f);
// motoboy 14 min não fala
t('14 min não fala', rodar('touch', [[M({ agir: [esp('058', '2222', 14)] }), []]]).length === 0);
// A3: no touch, pronto parado há 30 min → silêncio
t('A3 touch não fala pronto', rodar('touch', [[M({ prontos: [{ tipo: 'pronto', code: '4444', id: 'iFood 4444', minutos: 30 }] }), []]]).length === 0);
// sem comanda Teknisa: usa iFood em pares
f = rodar('touch', [[M({ agir: [esp(null, '3812', 16)] }), []]]);
t('sem sequência fala iFood em pares', f[0] === 'iFood 38, 12: motoboy na loja há 16 minutos, pedido em preparo.', f);
// A4: caixa, crítico e pronto juntos → crítico primeiro, pronto 20 s depois
const prodCrit = [{ code: '5555', sequence: '062', passed: 18, items: [] }];
f = rodar('caixa', [[M({ prontos: [{ tipo: 'pronto', code: '1339', id: 'Comanda 058 · iFood 1339', minutos: 11 }] }), prodCrit], [M({ prontos: [{ tipo: 'pronto', code: '1339', id: 'Comanda 058 · iFood 1339', minutos: 11 }] }), prodCrit]], 21000);
t('A4 crítico antes do pronto', f[0] === 'Atraso crítico: comanda 62, 18 minutos.' && f[1] === 'iFood 13, 39: pronto há 11 minutos, sem motoboy.', f);
// caixa: pronto fala pelo iFood mesmo com comanda
t('caixa pronto usa iFood', /^iFood 13, 39/.test(f[1] ?? ''));
// caixa: entregar ≥ 8 min
f = rodar('caixa', [[M({ agir: [{ tipo: 'entregar', code: '8312', id: 'Comanda 062 · iFood 8312', minutos: 9 }] }), []]]);
t('caixa entregar ≥ 8', f[0] === 'iFood 83, 12: motoboy na loja, pedido pronto. Entregar.', f);
t('caixa entregar 7 não fala', rodar('caixa', [[M({ agir: [{ tipo: 'entregar', code: '8312', id: 'iFood 8312', minutos: 7 }] }), []]]).length === 0);
// caixa não fala motoboy esperando com pedido em preparo (é do touch)
t('caixa não fala motoboy-em-preparo', rodar('caixa', [[M({ agir: [esp('058', '2222', 30)] }), []]]).length === 0);
// A6: volume oscila 69→71→69→71 → "70..." uma vez
const V = p => [M({ resumo: { preparo: p }, gargalos: [{ praca: 'enrolados', nome: 'Enrolados', pedidos: 4 }] }), [{ code: '1', passed: 3, items: [] }, { code: '2', passed: 0, items: [] }]];
f = rodar('touch', [V(69), V(71), V(69), V(71)]).filter(x => /preparo\./.test(x) || /fecha o iFood/.test(x));
t('A6 histerese 70', f.filter(x => /fecha o iFood/.test(x)).length === 1, f);
t('70 traz atrasos e praça', f.some(x => x === '71 pedidos em preparo. Ver se fecha o iFood. 1 atrasado. Mais carregada: Enrolados.'), f);
// 60 uma vez, rearma abaixo de 55
f = rodar('caixa', [V(60), V(62), V(61), V(54), V(60)]).filter(x => /^6\d pedidos em preparo\.$/.test(x));
t('60 fala, rearma abaixo de 55', f.length === 2, f);
// +5 acima de 70 fala de novo
f = rodar('touch', [V(70), V(72), V(75)]).filter(x => /fecha o iFood/.test(x));
t('75 fala de novo (+5)', f.length === 2, f);
// T2 praça: 1 vez; de novo só se piorar 2 ou depois de 15 min
const P = n => [M({ gargalos: [{ praca: 'enrolados', nome: 'Enrolados', pedidos: n }] }), []];
f = rodar('touch', [P(3), P(4), P(4), P(5)]).filter(x => /^Praça/.test(x));
t('praça: 3 fala, 4 não, 5 fala', f.length === 2 && /5 pedidos/.test(f[1]), f);
// ritmo: nunca 2 falas em menos de 20 s
let mem = {}, now = T0; const r1 = decidir(situacoes(M({ agir: [esp('058', '1', 16)] }), [], 'touch'), mem, now); const r2 = decidir(situacoes(M({ agir: [esp('071', '2', 16)] }), [], 'touch'), r1.mem, now + 10000);
t('intervalo 20 s', r1.frase && !r2.frase);
// janela: no máximo 3 em 2 min (não crítico)
mem = {}; const falas = []; for (let i = 0; i < 6; i++) { const r = decidir(situacoes(M({ agir: [esp(String(100 + i), String(i), 16)] }), [], 'touch'), mem, T0 + i * 21000); mem = r.mem; if (r.frase) falas.push(r.frase); }
t('máximo 3 em 2 min', falas.length === 3, falas);
// perfil tudo: governador não fala nada (a voz original segue)
t('perfil tudo não gera falas', rodar('tudo', [[M({ agir: [esp('058', '1', 30)] }), prodCrit]]).length === 0);
// leitura ausente (modelo null) não fala
t('sem leitura não fala', rodar('touch', [[null, []]]).length === 0);
t('iFood 0705 vira zero 7, zero 5', ifoodFalado('0705') === 'iFood zero 7, zero 5');
console.log(ok + '/' + n); process.exit(ok === n ? 0 : 1);
