// Salão · coletor de gestão (r1, 01/01/2027). Roda NO CAIXA, a cada 2 min, escondido. Só lê o Teknisa; só escreve os
// próprios arquivos de estado nesta pasta. Assina com a mesma chave DPAPI da ponte; nada de chave em texto, nada impresso.
//   node salao-gestao-r1.mjs             lê o dia em curso e envia; fecha os dias anteriores que faltam
//   node salao-gestao-r1.mjs --ensaio    lê e monta, não envia
// Fora das 10h30 à 01h30 só trabalha se houver dia por fechar. Um dia só é dado por completo depois das 5h do dia seguinte.
// Comanda que a impressora não imprimiu: cruza o registro de impressão com a hora do pedido (salao-comandas-r1.mjs, 02/01).
// Depois de fechar um dia, soma esse dia à memória dos meses (ano.json, 02/01) e a entrega. Sem ano.json, essa parte nem começa.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import {execFileSync} from 'node:child_process'; import {fileURLToPath, pathToFileURL} from 'node:url';
import {montarDia, resumir, caixaDoDia, ritmoDoDia} from './salao-gestao-regras-r1.mjs'; import {cadastro, contasDoDia, somar, resumoDosMeses} from './salao-ano-r1.mjs'; import {lerDia, comandasDoDia, guardarQuedas} from './salao-comandas-r1.mjs';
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
export function envelope(linhas, dia, {agora, completo, antes = null, comandas = null}) {
  const guardados = (linhas.dias_com_venda ?? []).map(x => String(x[0]).slice(0, 10)), {operacao, gestao} = montarDia(linhas, dia, {agora, hoje: !completo}), n = operacao.contas.length;
  // Zero conta num dia fechado: só é "casa sem movimento" se o banco ainda guarda este dia ou algum mais antigo.
  if (completo && n === 0 && !guardados.some(d => d <= dia)) return {estado: 'SEM_COMO_SABER'};
  // O dia nunca encolhe de verdade. Se encolheu, o banco está sendo limpo: fica o que já foi entregue.
  if (antes?.contas > 0 && n < antes.contas * .9) return {estado: 'ENCOLHEU_DE_' + antes.contas + '_PARA_' + n};
  if (comandas) operacao.comandas = comandas;
  const ate = completo ? Infinity : (linhas.capturado - Date.parse(dia + 'T00:00:00-03:00')) / 60000;
  return {estado: 'MONTADO', contas: n, e: {schema: 'tata.salao.gestao.v1', issued: agora, dia, capturado: linhas.capturado, completo: completo ? 1 : 0, origem: 'caixa', operacao: JSON.stringify(operacao), resumo: JSON.stringify(resumir(operacao, {ate})), ritmo: JSON.stringify(ritmoDoDia(operacao)), gestao: JSON.stringify(gestao), caixa: JSON.stringify(caixaDoDia(operacao, gestao))}};
}
function ler(de, ate) {
  const s = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(AQUI, 'consulta-salao-gestao-r1.ps1'), '-De', de.replaceAll('-', ''), '-Ate', ate.replaceAll('-', '')], {windowsHide: true, timeout: 40_000, maxBuffer: 64e6, encoding: 'utf8'});
  const v = JSON.parse(s.replace(/^\uFEFF/, '').trim()); if (v.schema !== 'tata.salao.linhas.v1') throw Error('CONTRATO_DA_CONSULTA'); return v;
}
const guardar = (f, v) => {const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, f);};
const menor = (a, b) => a < b ? a : b;
/** Soma à memória os dias já fechados que faltam, em ordem, e entrega se mudou. Dia que o caixa não sabe dizer fica vazio; dia sem ler espera. */
export async function memoria(l, {feito, hoje, pasta, agora, assinar, enviar, ensaio = false, comandas = () => null}) {
  const A = path.join(pasta, 'ano.json'); if (!fs.existsSync(A)) return 'SEM_HISTORICO';
  const s = JSON.parse(fs.readFileSync(A, 'utf8')), cad = cadastro(l.produtos), ini = l.de.slice(0, 4) + '-' + l.de.slice(4, 6) + '-' + l.de.slice(6, 8); let novos = 0;
  for (let d = pula(s.ate, 1); d < hoje; d = pula(d, 1)) {
    if (feito[d]?.completo === 1 && d >= ini && l.contas.filter(c => String(c[2]).slice(0, 10) === d).length >= feito[d].contas) {somar(s, d, contasDoDia(l, d, cad), cad.nomes); const c = comandas(d); if (c) (s.comandas ??= []).push(...guardarQuedas(c, d));}
    else if (feito[d]?.desistiu || d < pula(hoje, -VOLTA)) {somar(s, d, []); (s.buracos ??= []).push(d);} else break; novos++;
  }
  if (!novos && s.entregue === s.ate) return 'EM_DIA'; if (ensaio) return 'MONTADA_ATE_' + s.ate;
  if (!novos && agora() - (s.tentou ?? 0) < 30 * 60_000) return 'ESPERANDO_PARA_ENTREGAR'; s.tentou = agora(); guardar(A, s);
  const r = resumoDosMeses(s), z = await enviar(assinar({schema: 'tata.salao.ano.v1', issued: agora(), de: s.de, ate: s.ate, operacao: JSON.stringify(r.operacao), valores: JSON.stringify(r.valores)}));
  if (z.status === 200 && z.corpo?.accepted === true && z.corpo.ate === s.ate) s.entregue = s.ate; guardar(A, s);
  return s.entregue === s.ate ? 'ENTREGUE_ATE_' + s.ate : 'RECUSADA_' + z.status + (z.corpo?.error ? '_' + String(z.corpo.error).slice(0, 30) : '');
}
/** Uma rodada inteira. Tudo que toca o mundo (banco, chave, rede, relógio, pasta) entra por fora, para dar para provar no laboratório. */
export async function rodada({consultar, chave, enviar, agora = Date.now, pasta = AQUI, ensaio = false, registro = lerDia}) {
  const ESTADO = path.join(pasta, 'estado.json'), FEITO = path.join(pasta, 'entregues.json'), t0 = agora(), r = {em: new Date(t0).toISOString(), modo: ensaio ? 'ENSAIO' : 'ENVIO', dias: []};
  try {
    let feito = {}; try {feito = JSON.parse(fs.readFileSync(FEITO, 'utf8'));} catch {}
    const p = plano(t0, feito), alvos = [...p.fechar.map(d => [d, true]), ...(p.vivo || ensaio ? [[p.hoje, false]] : [])];
    // A memória dos meses pode estar atrasada um dia ou dois (rodada que falhou): se o banco ainda guarda, a leitura começa de lá.
    // Pronta e ainda não entregue, vai mesmo fora do horário.
    let atras = null; try {const m = JSON.parse(fs.readFileSync(path.join(pasta, 'ano.json'), 'utf8')), d = pula(m.ate, 1); if (d < p.hoje && feito[d]?.completo === 1 && d >= pula(p.hoje, -VOLTA)) atras = d; else if (m.entregue !== m.ate && t0 - (m.tentou ?? 0) >= 30 * 60_000) atras = p.hoje;} catch {}
    if (!alvos.length && !atras) {r.estado = 'NADA_A_FAZER'; return r;}
    const de = menor(alvos[0]?.[0] ?? atras, atras ?? alvos[0][0]), l = await consultar(de, pula(p.hoje, 1)); r.leitura_ms = l.ms;
    // Se o registro de impressão mudar ou sumir, o resto do dia segue igual e essa parte fica de fora.
    const vistas = new Map(), comandas = d => {if (!vistas.has(d)) {let c = null; try {const x = registro(d); if (x.size && l.impressoras?.length) c = comandasDoDia(x, l, d);} catch (x) {r.comandas = 'ERRO_' + String(x?.message ?? x).replace(/\s+/g, ' ').slice(0, 80);} vistas.set(d, c);} return vistas.get(d);};
    const k = ensaio ? null : await chave(), assinar = e => canon({envelope: e, signature: crypto.sign(null, Buffer.from(canon(e)), k).toString('hex')});
    for (const [dia, completo] of alvos) {
      const x = envelope(l, dia, {agora: agora(), completo, antes: feito[dia], comandas: comandas(dia)}), d = {dia, completo, contas: x.contas, estado: x.estado}; r.dias.push(d);
      if (!x.e) {if (x.estado === 'SEM_COMO_SABER') {feito[dia] = {...feito[dia], desistiu: 1}; if (!ensaio) guardar(FEITO, feito);} continue;}
      if (ensaio) {d.bytes = canon(x.e).length; continue;}
      let z = await enviar(assinar(x.e));
      // Nuvem de uma versão anterior não conhece a parte das comandas: o dia vai sem ela, em vez de ficar parado.
      if (z.status === 400 && comandas(dia)) {d.sem_comandas = 1; z = await enviar(assinar(envelope(l, dia, {agora: agora(), completo, antes: feito[dia]}).e));}
      if (z.status !== 200 || z.corpo?.accepted !== true || z.corpo.dia !== dia) {d.estado = 'RECUSADO_' + z.status + (z.corpo?.error ? '_' + String(z.corpo.error).slice(0, 30) : ''); continue;}
      d.estado = z.corpo.estado; feito[dia] = {completo: completo ? 1 : 0, contas: x.contas, em: t0}; for (const v of Object.keys(feito)) if (v < pula(p.hoje, -30)) delete feito[v]; guardar(FEITO, feito);
    }
    r.estado = r.dias.every(d => /^(GRAVADO|MANTIDO|MONTADO|SEM_COMO_SABER)$/.test(d.estado)) ? 'OK' : 'PARCIAL';
    // À parte: defeito aqui não mexe no dia que já foi entregue.
    try {r.memoria = await memoria(l, {feito, hoje: p.hoje, pasta, agora, assinar, enviar, ensaio, comandas});} catch (x) {r.memoria = 'ERRO_' + String(x?.message ?? x).replace(/\s+/g, ' ').slice(0, 80);}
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
