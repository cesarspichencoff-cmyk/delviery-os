// Salão, 06/12: as duas capturas que a ponte roda passam a ler o Salão por lerSalaoEstavel (releitura limitada só em
// leitura rasgada, com prazo). Mesmo padrão da releitura r7: arquivos NOVOS ao lado, originais intactos, a ponte troca
// UMA linha (os dois nomes de captura) e passa a valer no próximo lançamento da ponte. --desfazer volta a linha.
//
//   capture-salao-only-r76.candidate.mjs   → capture-salao-only-r76e.candidate.mjs   (escopo SALON_ONLY)
//   capture-gestor-integrado-r77c.lab.mjs  → capture-gestor-integrado-r77d.lab.mjs   (escopo BOTH: a releitura que já
//                                            existia no salonFallback, imediata e única, vira a limitada)
//
// Uso: node instalar-salao-estavel.cjs <pasta-lab> <ler-salao-estavel.mjs> [--ensaio|--instalar|--desfazer]
//   --ensaio   só lê e mostra SHA dos originais e dos gerados.
//   --instalar grava os novos, confere byte a byte, backup da ponte, troca a linha, roda cada captura nova UMA vez como a
//              ponte roda (8 s) e, se alguma falhar, desfaz sozinho. Recusa fora da janela 05h20–05h35 de São Paulo.
//   --desfazer devolve a linha original da ponte (os arquivos novos ficam, sem uso).
'use strict';
const fs = require('fs'), path = require('path'), { createHash } = require('crypto'), { spawnSync } = require('child_process');
const [dir, modArq, modo = '--ensaio'] = process.argv.slice(2);
if (!dir || !modArq || !['--ensaio', '--instalar', '--desfazer'].includes(modo)) throw Error('uso: <pasta-lab> <ler-salao-estavel.mjs> [--ensaio|--instalar|--desfazer]');
const P = n => path.join(dir, n), ler = n => fs.readFileSync(P(n), 'utf8'), h = s => createHash('sha256').update(s).digest('hex');
const ORIG = { r76: 'capture-salao-only-r76.candidate.mjs', r77c: 'capture-gestor-integrado-r77c.lab.mjs', ponte: 'bridge-consolidado-window-v124.mjs' };
const NOVO = { r76e: 'capture-salao-only-r76e.candidate.mjs', r77d: 'capture-gestor-integrado-r77d.lab.mjs', mod: 'ler-salao-estavel.mjs' };
const RAIZ = "'C:/Users/Tata/TATA-ITAIM-SALAO-ANALISE'", PRAZO = '{ate:performance.timeOrigin+6000}';
const LINHA_ANT = "scope==='BOTH'?'capture-gestor-integrado-r77c.lab.mjs':'capture-salao-only-r76.candidate.mjs'";
const LINHA_NOVA = "scope==='BOTH'?'" + NOVO.r77d + "':'" + NOVO.r76e + "'";
const troca = (s, a, b, nome) => { const n = s.split(a).length - 1; if (n !== 1) throw Error('âncora ' + nome + ': ' + n + ' ocorrências'); return s.replace(a, () => b); };
const atomico = (n, s) => { const t = P(n) + '.' + process.pid + '.tmp'; fs.writeFileSync(t, s, { flag: 'wx' }); fs.renameSync(t, P(n)); };
const IMPORT = "import {lerSalaoEstavel} from './" + NOVO.mod + "';";

function gerar() {
  const mod = fs.readFileSync(modArq, 'utf8');
  if (!mod.includes('export function lerSalaoEstavel(') || !mod.includes('ate = Infinity')) throw Error('módulo informado não é o lerSalaoEstavel com prazo');
  let a = ler(ORIG.r76);
  a = troca(a, "import {lerSalao} from './reader-health-lab-20261124/reader-v120-overnight-r6.candidate.mjs';",
    "import {lerSalao} from './reader-health-lab-20261124/reader-v120-overnight-r6.candidate.mjs';" + IMPORT, 'r76 import');
  a = troca(a, 'const now=Date.now(),s=lerSalao(' + RAIZ + ',now)', 'const s=lerSalaoEstavel(lerSalao,' + RAIZ + ',Date.now,' + PRAZO + '),now=Date.now()', 'r76 leitura');
  let b = ler(ORIG.r77c);
  b = troca(b, "import {lerSalao as lerSalaoAligned} from './reader-health-lab-20261124/reader-v120-overnight-r6.candidate.mjs'",
    IMPORT + "\nimport {lerSalao as lerSalaoAligned} from './reader-health-lab-20261124/reader-v120-overnight-r6.candidate.mjs'", 'r77c import');
  b = troca(b, 'const sampled=Date.now(),v=lerSalaoAligned(' + RAIZ + ',sampled)', 'const v=lerSalaoEstavel(lerSalaoAligned,' + RAIZ + ',Date.now,' + PRAZO + '),sampled=Date.now()', 'r77c fallback');
  return { [NOVO.r76e]: a, [NOVO.r77d]: b, [NOVO.mod]: mod };
}
const hora = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(Date.now()).replace(':', ''));
const capturar = n => { const t = Date.now(), p = spawnSync(process.execPath, [P(n), '0'], { cwd: dir, windowsHide: true, encoding: 'utf8', timeout: 8000, maxBuffer: 1024 * 1024 });
  let json = false; try { JSON.parse(p.stdout); json = true; } catch {}
  const est = (p.stderr || '').split('\n').filter(Boolean).map(l => { try { const j = JSON.parse(l); return j.stage + ':' + (j.projectedSalon ?? j.model ?? '') + (j.projectedSalonReason || j.modelReason ? '/' + (j.projectedSalonReason ?? j.modelReason) : ''); } catch { return 'texto'; } });
  return { ok: p.status === 0 && !p.error && json, ms: Date.now() - t, code: p.status, erro: p.error?.code ?? null, estagios: est }; };

const ponte = ler(ORIG.ponte), estado = ponte.includes(LINHA_NOVA) ? 'INSTALADO' : ponte.includes(LINHA_ANT) ? 'ORIGINAL' : 'DESCONHECIDO';
const rel = { modo, em: new Date().toISOString(), estado_antes: estado, originais: Object.fromEntries(Object.values(ORIG).map(n => [n, h(ler(n))])) };
const desfazer = () => { const p = ler(ORIG.ponte); if (p.includes(LINHA_NOVA)) atomico(ORIG.ponte, troca(p, LINHA_NOVA, LINHA_ANT, 'ponte')); return ler(ORIG.ponte).includes(LINHA_ANT) ? 'ORIGINAL' : 'DESCONHECIDO'; };
if (modo === '--desfazer') { rel.estado_depois = desfazer(); rel.ponte_depois = h(ler(ORIG.ponte)); console.log(JSON.stringify(rel)); process.exit(rel.estado_depois === 'ORIGINAL' ? 0 : 1); }
if (estado === 'DESCONHECIDO') throw Error('ponte em estado desconhecido: nada feito');
const g = gerar(); rel.novos = Object.fromEntries(Object.entries(g).map(([n, s]) => [n, h(s)]));
if (modo === '--ensaio') { rel.ponte_troca = estado === 'ORIGINAL' ? 'r77c/r76 → r77d/r76e (1 linha)' : 'já instalada';
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'salao-estavel-')); rel.sintaxe = {};
  for (const [n, s] of Object.entries(g)) { fs.writeFileSync(path.join(tmp, n), s); rel.sintaxe[n] = spawnSync(process.execPath, ['--check', path.join(tmp, n)], { windowsHide: true }).status === 0; }
  fs.rmSync(tmp, { recursive: true, force: true }); console.log(JSON.stringify(rel)); process.exit(Object.values(rel.sintaxe).every(Boolean) ? 0 : 1); }
// --autorizado-agora: César, 07/12 ~21h ("execução imediata"); só o relógio sai, o resto (base, backup, captura, desfazer) fica.
const hh = hora(); if (!process.argv.includes('--autorizado-agora') && (hh < 520 || hh > 535)) throw Error('FORA_DA_JANELA ' + hh + ' (05h20–05h35 SP)');
for (const [n, s] of Object.entries(g)) { if (fs.existsSync(P(n)) && h(ler(n)) === h(s)) continue; if (fs.existsSync(P(n))) throw Error('arquivo novo já existe com outro conteúdo: ' + n); atomico(n, s); }
for (const [n, s] of Object.entries(g)) if (h(ler(n)) !== h(s)) throw Error('gravado difere: ' + n);
rel.antes = { r76: capturar(ORIG.r76), r77c: capturar(ORIG.r77c) };
const bk = P('backup-salao-estavel-20261207'); fs.mkdirSync(bk, { recursive: true });
for (const n of Object.values(ORIG)) if (!fs.existsSync(path.join(bk, n))) fs.copyFileSync(P(n), path.join(bk, n));
for (const n of Object.values(ORIG)) if (h(fs.readFileSync(path.join(bk, n), 'utf8')) !== rel.originais[n]) throw Error('backup difere: ' + n);
if (estado === 'ORIGINAL') atomico(ORIG.ponte, troca(ponte, LINHA_ANT, LINHA_NOVA, 'ponte'));
rel.depois = { r76e: capturar(NOVO.r76e), r77d: capturar(NOVO.r77d) };
if (!rel.depois.r76e.ok || !rel.depois.r77d.ok) { rel.desfeito = desfazer(); rel.estado_depois = 'DESFEITO_POR_FALHA'; }
else rel.estado_depois = ler(ORIG.ponte).includes(LINHA_NOVA) ? 'INSTALADO' : 'DESCONHECIDO';
rel.ponte_depois = h(ler(ORIG.ponte)); console.log(JSON.stringify(rel)); process.exit(rel.estado_depois === 'INSTALADO' ? 0 : 1);
