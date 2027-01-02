import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import {executar, TROCAS, sha} from '../caixa/previsao/corrigir-previsao-r1.mjs';
let ok = 0, n = 0; const t = (nome, c, x) => {n++; if (c) ok++; else console.log('FALHA ' + nome, x ?? '');}, d = fs.mkdtempSync(path.join(os.tmpdir(), 'prev-')), alvo = path.join(d, 'x.mjs'), base = 'a;' + TROCAS[0][0] + 'b}' + TROCAS[1][0] + 'c$&d';
fs.writeFileSync(alvo, base); let r = executar({alvo}); t('conferir nao escreve', fs.readFileSync(alvo, 'utf8') === base && r.de !== r.para && fs.readdirSync(d).length === 1, r);
try {executar({alvo, modo: 'aplicar', antesDe: '0'.repeat(64)}); t('arquivo diferente do provado e recusado', false);} catch (x) {t('arquivo diferente do provado e recusado', /mudou/.test(x.message) && fs.readFileSync(alvo, 'utf8') === base);}
const a = executar({alvo, modo: 'aplicar', antesDe: r.de}); t('aplicar escreve exatamente o que conferiu', a.para === r.para && fs.readFileSync(alvo, 'utf8').includes('semMovimento') && fs.readFileSync(alvo, 'utf8').endsWith('c$&d'), a);
t('copia de antes identica', sha(fs.readFileSync(a.copia)) === r.de);
try {executar({alvo, modo: 'aplicar'}); t('aplicar duas vezes e recusado', false);} catch (x) {t('aplicar duas vezes e recusado', /0 vezes|apareceu/.test(x.message), x.message);}
const u = executar({alvo, modo: 'desfazer'}); t('desfazer volta igual', u.para === r.de && fs.readFileSync(alvo, 'utf8') === base);
fs.rmSync(d, {recursive: true}); console.log(ok + '/' + n); process.exitCode = ok === n ? 0 : 1;
