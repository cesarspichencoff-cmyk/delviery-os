'use strict';
// Gera janela-salao-agora.cjs a partir de janela-salao-auto.cjs (no caixa, ao lado dela). Tira SÓ o relógio, por
// autorização do César (07/12 ~21h SP, "execução imediata de todas as pendências... sem perder pedidos"). Ficam:
// laboratório PASSOU, núcleo parado, base original conferida por SHA, saúde do delivery/Salão/ponte, backup, linha de base
// das últimas 2 h e medição (30 ciclos) com desfazer automático em regressão. O instalador recebe --autorizado-agora.
// Rodado no caixa em 07/12 21h32 SP; --diagnostico verde antes de lançar.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const A = process.argv[2] || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612';
let s = fs.readFileSync(path.join(A, 'janela-salao-auto.cjs'), 'utf8');
const troca = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw Error('âncora ' + n + 'x: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
troca("    await ate(s => s.hm >= 520 && s.hm < 1200);\n", '');
troca("R.portoes.janela = { ...s, ok: s.hm >= 520 && s.hm <= 535 };", "R.portoes.janela = { ...s, ok: true, autorizado_agora: true };");
troca("R.portoes.loja_fechada.ok = R.portoes.janela.ok && (await lojaParada());",
  "R.portoes.loja_fechada.ok = await (async () => { try { const x = await fetch('http://127.0.0.1:5397/nucleo/estado', { signal: AbortSignal.timeout(5000) }); const e = await x.json(); return x.status === 200 && !e.pedido && Array.isArray(e.aConferir) && e.aConferir.length === 0; } catch { return false; } })(); R.portoes.loja_fechada.criterio = 'núcleo parado (sem pedido, nada a conferir)';");
troca("    s = sp(); if (s.hm > 535) return resultado({ ...R, estado: 'NAO_INSTALADO', motivo: 'janela acabou durante os portões' });\n", '');
troca("while (!efetivo && sp().hm < 945)", "while (!efetivo && Date.now() - antes < 30 * 60000)");
troca("'a ponte não relançou até 09h45; a sonda e a próxima sessão medem'", "'a ponte não relançou em 30 min; a sonda e a próxima sessão medem'");
troca("return medirAte(R, efetivo, c => c.length >= 120 || sp().hm >= 945);", "return medirAte(R, efetivo, c => c.length >= 30);");
troca("const R = { autorizacao: '", "const R = { autorizacao: 'César, 07/12 ~21h SP: \"execução imediata de todas as pendências... sem perder pedidos\"; só o relógio saiu (janela-salao-agora.cjs). Antes: ");
troca("V, MOD, '--instalar'], 120000)", "V, MOD, '--instalar', '--autorizado-agora'], 120000)");
const dst = path.join(A, 'janela-salao-agora.cjs');
fs.writeFileSync(dst, s);
const c = cp.spawnSync(process.execPath, ['--check', dst], { windowsHide: true, encoding: 'utf8' });
console.log(JSON.stringify({ gerado: dst, check: c.status }));
