// Salão · coletor de gestão (r1, 01/01/2027). Roda NO CAIXA, a cada 2 min, escondido. Só lê o Teknisa; só escreve os
// próprios arquivos de estado nesta pasta. Assina com a mesma chave DPAPI da ponte; nada de chave em texto, nada impresso.
//   node salao-gestao-r1.mjs             lê o dia em curso e envia; fecha os dias anteriores que faltam
//   node salao-gestao-r1.mjs --ensaio    lê e monta, não envia
// Fora das 10h30 à 01h30 só trabalha se houver dia por fechar. Um dia só é dado por completo depois das 5h do dia seguinte.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import {execFileSync} from 'node:child_process'; import {fileURLToPath, pathToFileURL} from 'node:url';
import {montarDia, resumir, caixaDoDia, ritmoDoDia} from './salao-gestao-regras-r1.mjs';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), BASE = 'https://tata-delivery-os.tata-selecao.workers.dev';
const ASSINANTE = 'file:///C:/Users/Tata/DeliveryOS-V124-Integracao-Lab/assinante-dois-leitores-v1.mjs', CHAVE = 'C:/Users/Tata/DeliveryOS-V124-Integracao-Lab/itaim-reader-bridge-key.dpapi';
const VOLTA = 6;   // quantos dias para trás tenta fechar: o banco do caixa guarda de 4 a 6
export const canon = v => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
const partes = t => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value]));
export const pula = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
/** Dia de trabalho: até as 5h da manhã ainda é a noite anterior. */
export function diaDeTrabalho(t) {const p = partes(t), d = p.year + '-' + p.month + '-' + p.day; return Number(p.hour) < 5 ? pula(d, -1) : d;}
export function emServico(t) {const p = partes(t), m = Number(p.hour) * 60 + Number(p.minute); return m >= 630 || m < 90;}

/** O que fazer agora: o dia em curso, se for hora, e os dias anteriores sem fechamento aceito. */
export function plano(agora, feito = {}) {
  const hoje = diaDeTrabalho(agora), fechar = [];
  for (let k = VOLTA; k >= 1; k--) {const d = pula(hoje, -k); if (feito[d]?.completo !== 1 && !(feito[d]?.desistiu)) fechar.push(d);}
  return {hoje, vivo: emServico(agora), fechar};
}
/** Monta o envelope de um dia. Devolve {estado} sem envelope quando o certo é não enviar. */
export function envelope(linhas, dia, {agora, completo, antes = null}) {
  const guardados = (linhas.dias_com_venda ?? []).map(x => String(x[0]).slice(0, 10)), {operacao, gestao} = montarDia(linhas, dia, {agora, hoje: !completo}), n = operacao.contas.length;
  // Zero conta num dia fechado: só é "casa sem movimento" se o banco ainda guarda este dia ou algum mais antigo.
  if (completo && n === 0 && !guardados.some(d => d <= dia)) return {estado: 'SEM_COMO_SABER'};
  // O dia nunca encolhe de verdade. Se encolheu, o banco está sendo limpo: fica o que já foi entregue.
  if (antes?.contas > 0 && n < antes.contas * .9) return {estado: 'ENCOLHEU_DE_' + antes.contas + '_PARA_' + n};
  const ate = completo ? Infinity : (linhas.capturado - Date.parse(dia + 'T00:00:00-03:00')) / 60000;
  return {estado: 'MONTADO', contas: n, e: {schema: 'tata.salao.gestao.v1', issued: agora, dia, capturado: linhas.capturado, completo: completo ? 1 : 0, origem: 'caixa', operacao: JSON.stringify(operacao), resumo: JSON.stringify(resumir(operacao, {ate})), ritmo: JSON.stringify(ritmoDoDia(operacao)), gestao: JSON.stringify(gestao), caixa: JSON.stringify(caixaDoDia(operacao, gestao))}};
}
function ler(de, ate) {
  const s = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(AQUI, 'consulta-salao-gestao-r1.ps1'), '-De', de.replaceAll('-', ''), '-Ate', ate.replaceAll('-', '')], {windowsHide: true, timeout: 40_000, maxBuffer: 64e6, encoding: 'utf8'});
  const v = JSON.parse(s.replace(/^\uFEFF/, '').trim()); if (v.schema !== 'tata.salao.linhas.v1') throw Error('CONTRATO_DA_CONSULTA'); return v;
}
const guardar = (f, v) => {const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, f);};
/** Uma rodada inteira. Tudo que toca o mundo (banco, chave, rede, relógio, pasta) entra por fora, para dar para provar no laboratório. */
export async function rodada({consultar, chave, enviar, agora = Date.now, pasta = AQUI, ensaio = false}) {
  const ESTADO = path.join(pasta, 'estado.json'), FEITO = path.join(pasta, 'entregues.json'), t0 = agora(), r = {em: new Date(t0).toISOString(), modo: ensaio ? 'ENSAIO' : 'ENVIO', dias: []};
  try {
    let feito = {}; try {feito = JSON.parse(fs.readFileSync(FEITO, 'utf8'));} catch {}
    const p = plano(t0, feito), alvos = [...p.fechar.map(d => [d, true]), ...(p.vivo || ensaio ? [[p.hoje, false]] : [])];
    if (!alvos.length) {r.estado = 'NADA_A_FAZER'; return r;}
    const l = await consultar(alvos[0][0], pula(p.hoje, 1)); r.leitura_ms = l.ms;
    const k = ensaio ? null : await chave();
    for (const [dia, completo] of alvos) {
      const x = envelope(l, dia, {agora: agora(), completo, antes: feito[dia]}), d = {dia, completo, contas: x.contas, estado: x.estado}; r.dias.push(d);
      if (!x.e) {if (x.estado === 'SEM_COMO_SABER') {feito[dia] = {...feito[dia], desistiu: 1}; if (!ensaio) guardar(FEITO, feito);} continue;}
      if (ensaio) {d.bytes = canon(x.e).length; continue;}
      const z = await enviar(canon({envelope: x.e, signature: crypto.sign(null, Buffer.from(canon(x.e)), k).toString('hex')}));
      if (z.status !== 200 || z.corpo?.accepted !== true || z.corpo.dia !== dia) {d.estado = 'RECUSADO_' + z.status + (z.corpo?.error ? '_' + String(z.corpo.error).slice(0, 30) : ''); continue;}
      d.estado = z.corpo.estado; feito[dia] = {completo: completo ? 1 : 0, contas: x.contas, em: t0}; for (const v of Object.keys(feito)) if (v < pula(p.hoje, -30)) delete feito[v]; guardar(FEITO, feito);
    }
    r.estado = r.dias.every(d => /^(GRAVADO|MANTIDO|MONTADO|SEM_COMO_SABER)$/.test(d.estado)) ? 'OK' : 'PARCIAL';
  } catch (x) {r.estado = 'ERRO'; r.erro = String(x?.message ?? x).replace(/\s+/g, ' ').slice(0, 200);}
  finally {r.ms = agora() - t0; try {guardar(ESTADO, r);} catch {}}
  return r;
}
async function principal() {
  try {os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);} catch {}
  const ensaio = process.argv.includes('--ensaio'), r = await rodada({ensaio, consultar: ler, chave: async () => (await import(ASSINANTE)).loadKey(CHAVE), enviar: async corpo => {const q = await fetch(BASE + '/api/salao-gestao/ingest', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: corpo, redirect: 'error', signal: AbortSignal.timeout(20_000)}); return {status: q.status, corpo: await q.json().catch(() => null)};}});
  if (ensaio) console.log(JSON.stringify(r)); process.exitCode = /^(OK|NADA_A_FAZER)$/.test(r.estado) ? 0 : 1;
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await principal();
