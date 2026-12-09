// 09/12-ae: o supervisor do caixa acusa Delivery sem leitura no expediente em ~10 min. node qa/supervisor-delivery-ae.test.mjs [supervisor.cjs]
// Prova: janelas idênticas às da tela/Kai (minuto a minuto); pausa e retomada nunca contam; falha só depois de 2 passadas;
// vira aviso crítico para a Gerência e o retrato continua aceito pelo contrato da nuvem; nada é religado.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url), raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = require(path.resolve(process.argv[2] ?? path.join(raiz, 'caixa-supervisor', 'supervisor-itaim.cjs')));
let ok = 0, n = 0; const t = (nome, c, x) => { n++; if (c) ok++; else console.log('FALHA ' + nome + (x !== undefined ? ' · ' + JSON.stringify(x).slice(0, 300) : '')); };
if (typeof S.decidirDeliveryExpediente !== 'function') { console.log('FALHOU 0/1 (supervisor sem a verificação do Delivery no expediente)'); process.exit(1); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sup-ae-')); fs.cpSync(path.join(raiz, 'assets'), path.join(tmp, 'assets'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'assets', 'package.json'), '{"type":"module"}');
const J = await import(pathToFileURL(path.join(tmp, 'assets', 'surfaces', 'janela-delivery.js')).href);
const at = (dia, h) => Date.parse(dia + 'T' + h + ':00-03:00');
let dif = 0; for (let x = at('2026-12-06', '00:00'); x < at('2026-12-13', '00:00'); x += 60000) { const r = S.relogioSPCaixa(x); if (S.janelaDeliveryCaixa(r.m, r.fimDeSemana).aberta !== J.janelaDelivery(x).aberta) dif++; }
t('janelas do supervisor = janelas da tela e da Kai (10.080 minutos)', dif === 0, dif);
const passo = (ant, dia, h, linha) => { const agora = at(dia, h); return S.decidirDeliveryExpediente(ant, { ...S.relogioSPCaixa(agora), linha, agora }); };
const SO = { scope: 'SALON_ONLY', accepted: true, error: null }, BOTH = { scope: 'BOTH', accepted: true, error: null };
t('16h qua com SALON_ONLY: pausa programada, ok', (r => r.ok && r.estado === 'PAUSA_PROGRAMADA')(passo({}, '2026-12-09', '16:00', SO)));
t('18h05 com SALON_ONLY: retomando (carência), ok', (r => r.ok && r.estado === 'RETOMANDO')(passo({}, '2026-12-09', '18:05', SO)));
t('18h15 com BOTH: lendo', passo({}, '2026-12-09', '18:15', BOTH).estado === 'LENDO');
const p1 = passo({}, '2026-12-09', '18:15', SO);
t('18h15 com SALON_ONLY: 1ª passada conta mas ainda não acusa', p1.estado === 'FALHA_DE_LEITURA' && p1.ok === true && p1.fora === 1, p1);
const p2 = passo(p1, '2026-12-09', '18:20', SO);
t('2ª passada seguida: acusa (ok=false), desde a primeira', p2.ok === false && p2.fora === 2 && p2.desde === p1.desde, p2);
t('volta ao normal zera', passo(p2, '2026-12-09', '18:25', BOTH).fora === 0);
t('recusa da nuvem no expediente também conta', passo({}, '2026-12-09', '12:00', { scope: 'BOTH', accepted: false, error: 'LOCAL_FAILURE' }).estado === 'FALHA_DE_LEITURA');
t('sem linha recente da ponte: não duplica o alerta da ponte', passo({}, '2026-12-09', '12:00', null).estado === 'SEM_REGISTRO_DA_PONTE');
t('sábado 15h com SALON_ONLY: falha (janela vai até 16h30)', passo({}, '2026-12-12', '15:00', SO).estado === 'FALHA_DE_LEITURA');
t('pausa no meio de uma falha zera a contagem', passo(p2, '2026-12-09', '23:30', SO).fora === 0);
// Aviso e retrato.
const agora = at('2026-12-09', '18:20'), est = { componentes: { delivery_expediente: p2 } };
const cr = S.criticosDe(est, 1820, agora), c = cr['componente:delivery_expediente'];
t('vira problema crítico na categoria leitor', c?.categoria === 'leitor' && /Leitura do Delivery no expediente fora/.test(c.problema), cr);
t('tentativa diz que nada é religado', /não são religados/.test(c?.tentativa ?? ''), c);
t('1ª passada não vira aviso', !S.criticosDe({ componentes: { delivery_expediente: p1 } }, 1815, agora)['componente:delivery_expediente']);
const fila = S.decidirAvisos({}, cr, agora), retrato = S.retratoSaude(est, fila.abertos, agora);
const Q = await import(pathToFileURL(path.join(raiz, 'servidor', 'saude-caixa-q.mjs')).href);
t('aviso FALHA na fila da Gerência', fila.enviar.some(x => x.tipo === 'FALHA' && x.chave === 'componente:delivery_expediente'), fila.enviar);
t('retrato com o componente continua válido no contrato da nuvem', Q.retratoValido(retrato) && retrato.componentes.delivery_expediente?.ok === false, retrato);
t('nenhum caminho de religar para isto', !JSON.stringify([...S.COMPONENTES, ...S.FRESCOR]).includes('delivery_expediente'));
const src = fs.readFileSync(path.resolve(process.argv[2] ?? path.join(raiz, 'caixa-supervisor', 'supervisor-itaim.cjs')), 'utf8');
t('lê só o diário que a ponte já grava (health-r90), sem chamar o leitor', /function ultimaLinhaPonte[^\n]*health-r90-/.test(src) && !/ultimaLinhaPonte[^\n]*(http|5298|net\.connect)/.test(src));
console.log((ok === n ? 'OK ' : 'FALHOU ') + ok + '/' + n); process.exit(ok === n ? 0 : 1);
