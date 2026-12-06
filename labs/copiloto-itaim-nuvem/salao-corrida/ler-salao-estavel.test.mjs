// node salao-corrida/ler-salao-estavel.test.mjs — releitura limitada do Salão, sem relógio real (espera injetada).
import assert from 'node:assert/strict';
import { lerSalaoEstavel, TRANSITORIOS, ESPERAS_MS } from './ler-salao-estavel.mjs';
let ok = 0; const t = (n, f) => { f(); ok++; console.log('ok', n); };
const roteiro = respostas => { const chamadas = []; let k = 0;
  return { chamadas, ler: (raiz, agora) => { chamadas.push({ raiz, agora }); return respostas[Math.min(k++, respostas.length - 1)]; } }; };
const U = reason => ({ status: 'UNKNOWN', reason }), OK = { status: 'OBSERVED_SHADOW', alignment: 'LATEST_MATCHED', unit: 'ITAIM' };
const semEspera = () => { const e = []; return { e, espera: ms => e.push(ms) }; };

t('leitura boa: uma chamada, nenhuma espera, o MESMO objeto da lerSalao', () => {
  const r = roteiro([OK]), s = semEspera();
  assert.equal(lerSalaoEstavel(r.ler, 'R', () => 1, { espera: s.espera }), OK);
  assert.equal(r.chamadas.length, 1); assert.deepEqual(s.e, []);
});
for (const m of TRANSITORIOS) t('rasgada (' + m + ') e depois boa: recupera na primeira releitura', () => {
  const r = roteiro([U(m), OK]), s = semEspera(), motivos = [];
  assert.equal(lerSalaoEstavel(r.ler, 'R', () => 1, { espera: s.espera, aoReler: (x, i) => motivos.push(x + '#' + i) }), OK);
  assert.equal(r.chamadas.length, 2); assert.deepEqual(s.e, [ESPERAS_MS[0]]); assert.deepEqual(motivos, [m + '#1']);
});
t('rasgada que não passa: para no limite e devolve o UNKNOWN da última leitura, sem campo novo', () => {
  const ultimo = U('CURSOR'), r = roteiro([U('SOURCE_CHANGED'), U('CURSOR'), U('FILE'), ultimo]), s = semEspera();
  const v = lerSalaoEstavel(r.ler, 'R', () => 1, { espera: s.espera });
  assert.equal(v, ultimo); assert.deepEqual(Object.keys(v), ['status', 'reason']);
  assert.equal(r.chamadas.length, 1 + ESPERAS_MS.length); assert.deepEqual(s.e, [...ESPERAS_MS]);
});
for (const m of ['DEFERRED_PROTECT_OPERATION', 'STALE_OR_UNAVAILABLE', 'FEED_CATCHING_UP', 'NO_CAPTURE_YET', 'SOURCE_ERROR', 'FEED_ERROR', 'SOURCE_UNAVAILABLE'])
  t('motivo que não é rasgo (' + m + '): volta na hora, igual a hoje', () => {
    const r = roteiro([U(m), OK]), s = semEspera();
    assert.deepEqual(lerSalaoEstavel(r.ler, 'R', () => 1, { espera: s.espera }), U(m));
    assert.equal(r.chamadas.length, 1); assert.deepEqual(s.e, []);
  });
t('cada tentativa pede a hora de novo (a lerSalao confere a geração contra o agora da tentativa)', () => {
  let h = 100; const r = roteiro([U('CURSOR'), U('CURSOR'), OK]);
  lerSalaoEstavel(r.ler, 'RAIZ', () => h++, { espera: () => {} });
  assert.deepEqual(r.chamadas, [{ raiz: 'RAIZ', agora: 100 }, { raiz: 'RAIZ', agora: 101 }, { raiz: 'RAIZ', agora: 102 }]);
});
t('orçamento cobre o intervalo medido entre latest.json e feed no caixa (máx. 1662 ms) e fica bem abaixo do timeout de 8 s da ponte', () => {
  const soma = ESPERAS_MS.reduce((a, b) => a + b, 0);
  assert.ok(soma > 1662, 'soma ' + soma); assert.ok(soma <= 2500, 'soma ' + soma);
  assert.ok(ESPERAS_MS.every((x, i) => i === 0 || x > ESPERAS_MS[i - 1]), 'crescente');
});
t('prazo: espera que terminaria depois de `ate` não acontece; volta o UNKNOWN de hoje', () => {
  let h = 1000; const r = roteiro([U('CURSOR'), U('CURSOR'), U('CURSOR'), OK]), s = [];
  const v = lerSalaoEstavel(r.ler, 'R', () => 1, { espera: ms => { s.push(ms); h += ms; }, relogio: () => h, ate: 1000 + 250 + 600 + 999 });
  assert.deepEqual(s, [250, 600]); assert.equal(r.chamadas.length, 3); assert.deepEqual(v, U('CURSOR'));
});
t('prazo já vencido: nenhuma releitura (igual a hoje)', () => {
  const r = roteiro([U('SOURCE_CHANGED'), OK]);
  assert.deepEqual(lerSalaoEstavel(r.ler, 'R', () => 1, { espera: () => {}, relogio: () => 5000, ate: 5000 }), U('SOURCE_CHANGED'));
  assert.equal(r.chamadas.length, 1);
});
t('espera padrão dorme de verdade (sem relógio fixo de 1,5 s: só depois de rasgo)', () => {
  const r = roteiro([U('CURSOR'), OK]), t0 = Date.now();
  lerSalaoEstavel(r.ler, 'R', Date.now, { esperas: [30] }); assert.ok(Date.now() - t0 >= 25);
});
console.log(JSON.stringify({ ok }));
