'use strict';
// Supervisor do caixa (César, 07/12: "recuperação automática definitiva", pelo Agendador de Tarefas que já existe).
// Uma passada curta no logon e a cada 5 min (tarefa DeliveryOS-Itaim-Supervisor: oculta, sem instância dupla). Não fica
// processo esperando: o que tem de acontecer numa janela acontece na passada que cai dentro dela, mesmo depois de reboot.
//  1. Componentes: só religa pelo caminho que já existe — a vigia do robô (que religa robô, 5397 e 5298) pelo mesmo .vbs
//     da pasta Inicializar; Entregas, gateway HTTPS, ponte e leitor do Salão pelas próprias tarefas (schtasks /Run).
//     Nunca mata processo, nunca reinicia o computador. Fora há 2 passadas seguidas, 15 min entre tentativas, 12 por dia.
//  2. Integridade de partida: confere o manifesto da 5298 em toda passada. Divergência vira ALERTA na hora.
//  3. Instalações pendentes, só nas janelas, pelos instaladores que já fazem backup, saúde e reversão:
//     gatilho 23h35–04h30 (núcleo parado; tenta de novo a cada passada enquanto a loja se mexe);
//     Salão 05h00–05h30 lança a janela (que instala só entre 05h20 e 05h35 com todos os portões e mede depois);
//     ficha 00h05–09h30 (só com a console ociosa; nunca encerra viagem).
//  4. Retomada (D118): instalação interrompida por desligamento é conferida pelo registro do próprio instalador e, sem
//     saúde provada, revertida pelo backup e conferida por SHA; depois tenta de novo na janela seguinte.
//  5. Falha crítica persistente vira aviso à Gerência uma vez por ocorrência (e lembrete a cada 24 h), com aviso de
//     normalizado quando some. Fila em supervisor\avisos-gerencia.json. Cada aviso diz o problema, desde quando, o
//     impacto, o que a recuperação tentou e a situação; só o que pesa na operação (leitor, comunicação, automações, app
//     dos motoboys, recuperação que não deu certo). Oscilação curta não vira aviso: o componente precisa estar fora há
//     30 min ou ter esgotado as 12 tentativas do dia.
//  7. Delivery no expediente (09/12-ae, César: "Reaproveite o supervisor existente para identificar falhas durante o
//     expediente em poucos minutos"): lê só a última linha do diário health-r90 que a ponte já grava (o mesmo arquivo do
//     frescor da ponte; nenhuma leitura a mais no leitor). Dentro da janela do Delivery, a ponte tem de estar lendo os
//     dois lados (scope BOTH, aceito). Duas passadas seguidas sem isso (~10 min) viram falha crítica e aviso à Gerência.
//     Fora da janela é pausa programada e nada conta. Nunca religa nada: o leitor e a ponte não são tocados.
//  6. Saúde na Gerência (revisão 07/12-q): a cada passada manda à nuvem um retrato assinado com a chave da ponte
//     (a mesma de V\itaim-reader-bridge-key.dpapi). Sem notícia por 15 min, a própria nuvem mostra perda de comunicação.
// Estado: supervisor\estado.json. Log só de mudanças e ações: supervisor\supervisor.log.
const fs = require('fs'), path = require('path'), os = require('os'), net = require('net'), cp = require('child_process'), crypto = require('crypto');
const A = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612', S = path.join(A, 'supervisor');
const D = 'C:\\Users\\Tata\\DeliveryOS-ReaderV3-Preflight\\Ensaio-Copiloto-d5282034';
const V = 'C:\\Users\\Tata\\DeliveryOS-V124-Integracao-Lab';
const SVC = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-dispatch-service-20261204';
const STARTUP_VIGIA = 'C:\\Users\\Tata\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\DeliveryOS-robo-vigia.vbs';
const LOG = path.join(S, 'supervisor.log'), EST = path.join(S, 'estado.json'), TRAVA = path.join(S, 'supervisor.lock');
const ATV = path.join(A, 'ATIVACAO_NOITE.jsonl'), RES_SALAO = path.join(A, 'RESULTADO_JANELA_SALAO.json');
const MARCA_GATILHO = path.join(A, 'gatilho-0712', 'EM_CURSO.json'), CURSO_SALAO = path.join(A, 'JANELA_SALAO_EM_CURSO.json');
const AVISOS = path.join(S, 'avisos-gerencia.json');
const NUVEM = 'https://tata-delivery-os.tata-selecao.workers.dev/api/caixa-saude/ingest';

// ── Decisões puras (testadas em qa/supervisor-itaim.test.mjs) ──
const COMPONENTES = [
  { id: 'vigia_robo', porta: 5395, religar: { vbs: STARTUP_VIGIA } },
  { id: 'copiloto_5397', porta: 5397, observa: 'a vigia religa' },
  { id: 'leitor_5298', porta: 5298, observa: 'a vigia religa das 10h30 às 23h00' },
  { id: 'entregas_5195', porta: 5195, religar: { tarefa: 'DeliveryOS-Itaim-Entregas-Recuperacao' } },
  { id: 'gateway_5196', porta: 5196, religar: { tarefa: 'DeliveryOS-Itaim-Entregas-HTTPS-Recuperacao' } },
];
const FRESCOR = [
  { id: 'ponte', maxMin: 15, religar: { tarefa: 'DeliveryOS-Itaim-Bridge' } },
  { id: 'leitor_salao', maxMin: 10, religar: { tarefa: 'TATA-ITAIM-SalaoLiveShadow-V113' } },
  { id: 'leitor_delivery', maxMin: 5, observa: 'serviço do leitor; só alerta' },
];
// Janelas do Delivery: as mesmas de assets/surfaces/janela-delivery.js (o teste confere minuto a minuto).
const JANELAS_DELIVERY = { semana: [[660, 900], [1080, 1400]], fimDeSemana: [[660, 990], [1080, 1400]] };
const CARENCIA_DELIVERY_MIN = 10, LINHA_PONTE_MAX_MS = 180000;
function janelaDeliveryCaixa(m, fimDeSemana) { const a = (fimDeSemana ? JANELAS_DELIVERY.fimDeSemana : JANELAS_DELIVERY.semana).find(([x, y]) => m >= x && m < y); return a ? { aberta: true, abriu: a[0] } : { aberta: false, abriu: null }; }
/** ant = estado anterior; linha = última linha do diário da ponte (já filtrada por idade) ou null. */
function decidirDeliveryExpediente(ant = {}, { m, fimDeSemana, linha, agora }) {
  const j = janelaDeliveryCaixa(m, fimDeSemana), em = new Date(agora).toISOString();
  if (!j.aberta) return { ok: true, estado: 'PAUSA_PROGRAMADA', fora: 0, desde: null, em };
  if (m - j.abriu < CARENCIA_DELIVERY_MIN) return { ok: true, estado: 'RETOMANDO', fora: 0, desde: null, em };
  if (!linha) return { ok: true, estado: 'SEM_REGISTRO_DA_PONTE', fora: 0, desde: null, em }; // o frescor da ponte cobre
  if (linha.scope === 'BOTH' && linha.accepted === true) return { ok: true, estado: 'LENDO', fora: 0, desde: null, em };
  const fora = (ant.estado === 'FALHA_DE_LEITURA' ? ant.fora || 0 : 0) + 1;
  return { ok: fora < 2, estado: 'FALHA_DE_LEITURA', fora, desde: ant.estado === 'FALHA_DE_LEITURA' && ant.desde ? ant.desde : em, em, scope: linha.scope ?? null, erro: linha.error ?? null };
}
function relogioSPCaixa(agora) { const a = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(agora), g = x => a.find(y => y.type === x)?.value; return { m: Number(g('hour')) * 60 + Number(g('minute')), fimDeSemana: ['Sat', 'Sun'].includes(g('weekday')) }; }
/** c = estado anterior do componente; podeReligar = existe caminho de religar já instalado. */
function decidirReligar(c = {}, { fora, agora, uptimeS, podeReligar = true }) {
  if (!fora) return { acao: 'nada', fora: 0, tentativas: c.tentativas || 0, dia: c.dia, ultima: c.ultima };
  const dia = new Date(agora).toISOString().slice(0, 10), tent = c.dia === dia ? (c.tentativas || 0) : 0, n = (c.fora || 0) + 1;
  const base = { fora: n, tentativas: tent, dia, ultima: c.ultima };
  if (!podeReligar) return { ...base, acao: 'so_alerta' };
  if (uptimeS < 240) return { ...base, acao: 'aguardar_inicializacao' };
  if (n < 2) return { ...base, acao: 'confirmar' };
  if (tent >= 12) return { ...base, acao: 'limite_do_dia' };
  if (c.ultima && agora - c.ultima < 15 * 60000) return { ...base, acao: 'intervalo' };
  return { ...base, acao: 'religar', tentativas: tent + 1, ultima: agora };
}
const noiteDe = ({ dia, hm }) => hm >= 1200 ? dia : new Date(Date.parse(dia + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
function decidirGatilho(g = {}, { dia, hm, instalado }) {
  if (instalado) return { acao: 'nada', final: g.final || 'INSTALADO' };
  if (g.final) return { acao: 'nada' };
  if (!(hm >= 2335 || hm < 430)) return { acao: 'esperar' };
  const noite = noiteDe({ dia, hm });
  if (g.noite === noite && (g.falhas || 0) >= 3) return { acao: 'esperar_proxima_noite' };
  return { acao: 'aplicar', noite };
}
function classificarGatilho(linhas) {
  const erro = linhas.find(x => x.passo === 'GATILHO_erro'), saude = linhas.find(x => x.passo === 'GATILHO_saude'), rev = linhas.find(x => x.passo === 'GATILHO_revertido_por_saude');
  if (rev) return { final: 'REVERTIDO_POR_SAUDE' };
  if (saude?.ok === true) return { final: 'INSTALADO_E_SAUDAVEL' };
  if (erro && /LOJA_EM_MOVIMENTO|FORA_DA_JANELA/.test(erro.erro)) return { repetir: true, motivo: erro.erro };
  if (erro && /TESTE_NAO_CORRESPONDE/.test(erro.erro)) return { final: 'TESTE_NAO_CORRESPONDE' };
  return { falha: erro?.erro || 'SEM_RESULTADO' };
}
function decidirSalao({ hm, resultado, rodando, emCurso = false, uptimeS = 9999 }) {
  const e = resultado?.estado || null;
  if (rodando) return { acao: 'nada' };
  // Fase gravada pela janela e janela morta: desligamento no meio. Retoma a qualquer hora (a janela confere e decide).
  if (emCurso) return uptimeS < 240 ? { acao: 'aguardar_inicializacao' } : { acao: 'retomar' };
  if (e && /^INSTALADO/.test(e)) return { acao: 'nada', final: e };
  if (e && (/DESFEITO/.test(e) || e === 'ERRO')) return { acao: 'nada', final: e };
  if (rodando) return { acao: 'nada' };
  if (hm >= 500 && hm <= 530) return { acao: 'lancar', arquivar: Boolean(e) };
  return { acao: 'esperar' };
}
/** Linhas do instalador do gatilho desde a marca EM_CURSO de uma passada que morreu. */
function retomadaGatilho(linhas) {
  if (linhas.some(x => x.passo === 'GATILHO_revertido_por_saude')) return { final: 'REVERTIDO_POR_SAUDE' };
  if (linhas.some(x => x.passo === 'GATILHO_saude' && x.ok === true)) return { final: 'INSTALADO_E_SAUDAVEL' };
  if (linhas.some(x => /^GATILHO_(backup|copiado|reinicio|saude)$/.test(x.passo))) return { acao: 'reverter' };
  return { acao: 'limpar' };
}
/** Falhas críticas desta passada → o que avisar. abertos: {chave: {desde, avisado}}. Um aviso por ocorrência, lembrete a
 *  cada 24 h enquanto durar, e um "normalizado" quando some. Nada se repete a cada 5 minutos. */
function decidirAvisos(abertos = {}, criticos = {}, agora) {
  const novos = {}, enviar = [];
  for (const [k, texto] of Object.entries(criticos)) {
    const a = abertos[k];
    if (!a) { novos[k] = { desde: agora, avisado: agora, texto }; enviar.push({ tipo: 'FALHA', chave: k, texto }); }
    else if (agora - a.avisado >= 24 * 3600e3) { novos[k] = { ...a, avisado: agora, texto }; enviar.push({ tipo: 'AINDA_EM_FALHA', chave: k, texto, desde: a.desde }); }
    else novos[k] = { ...a, texto };
  }
  for (const [k, a] of Object.entries(abertos)) if (!(k in criticos)) enviar.push({ tipo: 'NORMALIZADO', chave: k, texto: a.texto, desde: a.desde });
  return { abertos: novos, enviar };
}
const NOMES = { vigia_robo: 'robô do Gestor (vigia)', copiloto_5397: 'Copiloto do caixa (5397)', leitor_5298: 'leitura do Gestor (5298)', entregas_5195: 'Entregas (5195)', gateway_5196: 'Entregas HTTPS (app dos motoboys)', ponte: 'ponte para a nuvem', leitor_salao: 'leitor do Salão', leitor_delivery: 'leitor do Delivery', delivery_expediente: 'leitura do Delivery no expediente' };
const IMPACTO = {
  vigia_robo: ['automacoes', 'o robô do Gestor para: o Pronto pedido no Copiloto e o aviso de sacolas pelo gesto não saem'],
  copiloto_5397: ['automacoes', 'o Copiloto do caixa, o SAC e as automações de Pronto e aviso de sacolas param'],
  leitor_5298: ['leitor', 'o Copiloto e as telas ficam sem os pedidos novos do Gestor'],
  entregas_5195: ['motoboys', 'o Entregas e o app dos motoboys param: sem despacho, saída, entrega e GPS'],
  gateway_5196: ['motoboys', 'o app dos motoboys não alcança o caixa: saída, entrega e GPS não chegam'],
  ponte: ['comunicacao', 'a nuvem fica sem dados novos do caixa: telas da equipe, TVs e Gestão param no último dado'],
  leitor_salao: ['leitor', 'o Salão fica sem os pedidos novos do Teknisa'],
  leitor_delivery: ['leitor', 'o Delivery fica sem as comandas novas do Teknisa'],
  delivery_expediente: ['leitor', 'em pleno expediente, a Kai, as telas e as TVs ficam sem os pedidos do Gestor'],
};
const OBSERVA = { ...Object.fromEntries([...COMPONENTES, ...FRESCOR].map(c => [c.id, c.observa || null])), delivery_expediente: 'a ponte e o leitor não são religados por isto' };
const iso = ms => new Date(ms).toISOString();
/** Falhas que pesam na operação nesta passada → {chave: {categoria, problema, desde, impacto, tentativa, situacao}}. */
function criticosDe(est, hm, agora) {
  const out = {};
  for (const [id, c] of Object.entries(est.componentes || {})) {
    if (!(id === 'delivery_expediente' ? c.ok === false : critico(c)) || (id === 'leitor_5298' && (hm < 1030 || hm >= 2300))) continue;
    const [categoria, impacto] = IMPACTO[id] || ['recuperacao', 'componente do caixa fora'], nome = NOMES[id] || id, n = c.tentativas || 0;
    const tentativa = OBSERVA[id] ? OBSERVA[id] + '; o supervisor só observa este componente e ele não voltou' : n ? n + (n === 1 ? ' religada' : ' religadas') + ' hoje pelo caminho oficial' + (n >= 12 ? ', limite do dia atingido' : '') + ', sem sucesso' : 'aguardando o intervalo entre tentativas';
    out['componente:' + id] = { categoria, problema: nome.charAt(0).toUpperCase() + nome.slice(1) + ' fora', desde: c.desde || iso(agora - (c.fora || 0) * 5 * 60000), impacto, tentativa, situacao: 'continua fora há ' + (c.fora || 0) * 5 + ' min' };
  }
  for (const m of est.integridade?.resultado || []) if (!m.ok) out['partida:' + m.id] = { categoria: 'recuperacao', problema: 'Partida da ' + m.id + ' não confere', impacto: 'num reinício do caixa a ' + m.id + ' não subiria', tentativa: 'a recuperação automática não corrige arquivos instalados', situacao: 'divergente agora' };
  if (/REVERSAO_NAO_CONFERIDA/.test(est.gatilho?.final || '')) out['gatilho:reversao'] = { categoria: 'recuperacao', problema: 'Volta do gatilho das automações não conferiu', impacto: 'as automações podem ter ficado num estado misto; o gesto humano continua valendo', tentativa: 'o supervisor desfez pelo backup, mas os arquivos não bateram com os originais', situacao: 'parado, sem nova tentativa' };
  if (/^ERRO$|NAO_CONFERIDA/.test(est.salao?.final || '')) out['salao:instalacao'] = { categoria: 'recuperacao', problema: 'Instalação do Salão terminou em ' + est.salao.final, impacto: 'o leitor do Salão pode ter ficado fora da base conferida', tentativa: 'a janela tentou desfazer e conferir a base', situacao: 'parada, sem nova tentativa' };
  if ((est.erros_seguidos || 0) >= 3) out['supervisor:erro'] = { categoria: 'recuperacao', problema: 'Supervisor do caixa falhando', impacto: 'a recuperação automática dos componentes pode não estar agindo', tentativa: est.erros_seguidos + ' passadas seguidas com erro', situacao: 'continua tentando a cada 5 min' };
  return out;
}
/** Retrato para a Gerência na nuvem. abertos = fila.abertos depois da decisão (traz o "desde" de cada falha). */
function retratoSaude(est, abertos, agora) {
  const componentes = {};
  for (const [id, c] of Object.entries(est.componentes || {})) if (NOMES[id]) componentes[id] = { nome: NOMES[id], ok: c.ok !== false, desde: c.ok === false ? (c.desde || null) : null };
  const problemas = Object.values(abertos || {}).slice(0, 12).map(a => { const x = a.texto || {}; return { categoria: x.categoria, problema: x.problema, desde: x.desde || iso(a.desde), impacto: x.impacto, tentativa: x.tentativa, situacao: x.situacao }; }).filter(x => x.categoria && x.problema);
  const curto = v => (v == null ? null : String(v).slice(0, 40));
  return { em: iso(agora), componentes, problemas, instalacoes: { gatilho: curto(est.gatilho?.final || (est.gatilho?.aguardando ? 'aguardando' : null)), salao: curto(est.salao?.final || null) } };
}
const canonico = x => JSON.stringify((function c(v) { return Array.isArray(v) ? v.map(c) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, c(v[k])])) : v; })(x));
function envelopeSaude(saude, agora) { return { schema: 'deliveryos-itaim-caixa-saude@1', source: 'itaim-caixa-supervisor', unit: 'ITAIM', issued_at: agora, sequence: agora, saude }; }
/** Componente vira crítico só quando o próprio supervisor já não resolve: limite do dia, ou 6 passadas (30 min) fora. */
const critico = c => Boolean(c && c.ok === false && ((c.tentativas || 0) >= 12 || (c.fora || 0) >= 6));
function decidirFicha(f = {}, { hm }) {
  if (f.final) return 'nada';
  return hm >= 5 && hm < 930 ? 'checar' : 'esperar';
}
module.exports = { decidirDeliveryExpediente, janelaDeliveryCaixa, relogioSPCaixa, JANELAS_DELIVERY, decidirReligar, decidirGatilho, classificarGatilho, decidirSalao, decidirFicha, retomadaGatilho, decidirAvisos, critico, noiteDe, criticosDe, retratoSaude, canonico, envelopeSaude, COMPONENTES, FRESCOR };
if (require.main !== module) return;

// ── Execução ──
fs.mkdirSync(S, { recursive: true });
const bootMs = Date.now() - os.uptime() * 1000;
const vivo = (arq, maxMs) => { try { const p = Number(fs.readFileSync(arq, 'utf8')); const st = fs.statSync(arq); if (!p || st.mtimeMs < bootMs || (maxMs && Date.now() - st.mtimeMs > maxMs)) return false; process.kill(p, 0); return true; } catch { return false; } };
if (vivo(TRAVA, 70 * 60000)) process.exit(0);
fs.writeFileSync(TRAVA, String(process.pid));
const log = x => { try { if (fs.existsSync(LOG) && fs.statSync(LOG).size > 5e6) fs.renameSync(LOG, LOG + '.1'); } catch {} fs.appendFileSync(LOG, new Date().toISOString() + ' ' + x + '\n'); };
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour') + g('minute')) }; };
const ler = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const escuta = porta => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: porta }); s.setTimeout(2000); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.on('timeout', () => { s.destroy(); r(false); }); });
const oculto = (cmd, args, cwd) => { const p = cp.spawn(cmd, args, { cwd, detached: true, stdio: 'ignore', windowsHide: true }); p.on('error', () => {}); p.unref(); return p.pid; };
const rodarTarefa = nome => { const r = cp.spawnSync('schtasks.exe', ['/Run', '/TN', nome], { windowsHide: true, encoding: 'latin1', timeout: 30000 }); return r.status; };
const idadeMin = ms => Number.isFinite(ms) ? Math.round((Date.now() - ms) / 60000) : null;
function frescor(id) {
  try {
    if (id === 'ponte') { const f = path.join(V, 'health-r90-' + new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) + '.jsonl'); const t = fs.readFileSync(f, 'utf8').trimEnd().split('\n').pop(); return JSON.parse(t).at; }
    if (id === 'leitor_salao') return Date.parse(ler('C:\\Users\\Tata\\TATA-ITAIM-SALAO-ANALISE\\salao-live-v113-shadow\\latest.json', {}).observed_at);
    if (id === 'leitor_delivery') return Date.parse(ler('C:\\ProgramData\\TataComandaReader\\state\\reader-heartbeat-v1.json', {}).written_at);
  } catch {}
  return NaN;
}
function ultimaLinhaPonte(agora) { try { const f = path.join(V, 'health-r90-' + new Date(agora).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) + '.jsonl'); const l = JSON.parse(fs.readFileSync(f, 'utf8').trimEnd().split(String.fromCharCode(10)).pop()); return Number.isFinite(l.at) && agora - l.at <= LINHA_PONTE_MAX_MS && l.at <= agora + 5000 ? l : null; } catch { return null; } }
const novasLinhas = desde => { try { return fs.readFileSync(ATV).subarray(desde).toString('utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };

(async () => {
  const est = ler(EST, {}), agora = Date.now(), t = sp(), uptimeS = os.uptime();
  est.componentes = est.componentes || {}; est.alertas = [];
  try {
    // 1. Componentes por porta
    for (const c of COMPONENTES) {
      const ok = await escuta(c.porta), ant = est.componentes[c.id] || {};
      const d = decidirReligar(ant, { fora: !ok, agora, uptimeS, podeReligar: Boolean(c.religar) });
      const novo = { ok, porta: c.porta, fora: d.fora, tentativas: d.tentativas, dia: d.dia, ultima: d.ultima, em: new Date(agora).toISOString(), desde: ok ? null : (ant.ok === false && ant.desde ? ant.desde : new Date(agora).toISOString()) };
      if (d.acao === 'religar') {
        if (c.religar.vbs) novo.religado_pid = oculto('wscript.exe', ['//B', '//Nologo', c.religar.vbs], path.dirname(c.religar.vbs));
        else novo.religado_codigo = rodarTarefa(c.religar.tarefa);
        log('RELIGAR ' + c.id + ' ' + JSON.stringify({ tentativa: d.tentativas, pid: novo.religado_pid, codigo: novo.religado_codigo }));
      }
      if (!ok && c.observa && !(c.id === 'leitor_5298' && (t.hm < 1030 || t.hm >= 2300))) est.alertas.push(c.id + ' fora (' + c.observa + ')');
      if (ant.ok !== ok) log('COMPONENTE ' + c.id + ' ' + (ok ? 'no ar' : 'FORA'));
      est.componentes[c.id] = novo;
    }
    // 1b. Frescor de quem roda por tarefa
    for (const f of FRESCOR) {
      const ms = frescor(f.id), idade = idadeMin(ms), velho = !(idade !== null && idade <= f.maxMin), ant = est.componentes[f.id] || {};
      const r = decidirReligar(ant, { fora: velho, agora, uptimeS, podeReligar: Boolean(f.religar) });
      const novo = { ok: !velho, idade_min: idade, em: new Date(agora).toISOString(), fora: r.fora, tentativas: r.tentativas, dia: r.dia, ultima: r.ultima, desde: !velho ? null : (ant.ok === false && ant.desde ? ant.desde : (Number.isFinite(ms) ? new Date(ms).toISOString() : new Date(agora).toISOString())) };
      if (r.acao === 'religar') { novo.religado_codigo = rodarTarefa(f.religar.tarefa); log('RELIGAR ' + f.id + ' idade ' + idade + ' min, tarefa ' + f.religar.tarefa + ' codigo ' + novo.religado_codigo); }
      if (velho && f.observa) est.alertas.push(f.id + ' sem batimento há ' + idade + ' min');
      if (ant.ok !== novo.ok) log('FRESCOR ' + f.id + ' ' + (novo.ok ? 'em dia' : 'VELHO ' + idade + ' min'));
      est.componentes[f.id] = novo;
    }
    // 1c. Delivery no expediente (só lê a última linha do diário da ponte; nada é religado)
    { const ant = est.componentes.delivery_expediente || {}, d = decidirDeliveryExpediente(ant, { ...relogioSPCaixa(agora), linha: ultimaLinhaPonte(agora), agora });
      if (d.estado === 'FALHA_DE_LEITURA') est.alertas.push('delivery_expediente sem leitura no expediente (' + d.fora + ' passada' + (d.fora === 1 ? '' : 's') + ', scope ' + d.scope + ')');
      if (ant.estado !== d.estado) log('DELIVERY_EXPEDIENTE ' + (ant.estado || '-') + ' -> ' + d.estado);
      est.componentes.delivery_expediente = d; }
    // 2. Integridade de partida
    const integ = require(path.join(S, 'manifesto-partida.cjs')).conferir();
    for (const m of integ) if (!m.ok) est.alertas.push('PARTIDA_QUEBRARIA ' + m.id + ': ' + JSON.stringify(m.divergentes || m.erro));
    if (JSON.stringify(integ) !== JSON.stringify(est.integridade?.resultado)) log('INTEGRIDADE ' + JSON.stringify(integ));
    est.integridade = { resultado: integ, em: new Date(agora).toISOString() };
    // 3a. Gatilho. Primeiro a retomada: marca de uma passada que morreu no meio do aplicar.
    const marca = ler(MARCA_GATILHO, null);
    if (marca) {
      const linhas = novasLinhas(marca.desde || 0).filter(x => String(x.passo).startsWith('GATILHO_')), rg = retomadaGatilho(linhas), g0 = est.gatilho || {};
      if (rg.final) { est.gatilho = { ...g0, final: rg.final, retomado: new Date().toISOString() }; fs.writeFileSync(path.join(A, 'RESULTADO_GATILHO_NOITE.json'), JSON.stringify({ estado: rg.final, em: new Date().toISOString(), por: 'supervisor (retomada)' }, null, 1)); }
      if (rg.acao === 'reverter') {
        const r = cp.spawnSync(process.execPath, [path.join(A, 'gatilho-0712', 'instalar-gatilho.cjs'), 'reverter'], { cwd: path.join(A, 'gatilho-0712'), encoding: 'utf8', windowsHide: true, timeout: 15 * 60000 });
        const bk = linhas.find(x => x.passo === 'GATILHO_backup') || {}, sha = f => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); } catch { return null; } };
        const conferida = r.status === 0 && !fs.existsSync(path.join(D, 'gatilho-gestor-itaim.cjs')) && ['nucleo-acoes-itaim.cjs', 'nucleo-http-itaim.cjs'].every(f => !bk[f] || sha(path.join(D, f)) === bk[f]);
        est.gatilho = { ...g0, noite: marca.noite, falhas: (g0.noite === marca.noite ? (g0.falhas || 0) : 0) + 1, erro: 'INTERROMPIDO_POR_DESLIGAMENTO', reversao: { codigo: r.status, conferida }, ultima: new Date().toISOString() };
        if (!conferida) est.gatilho.final = 'REVERSAO_NAO_CONFERIDA';
      }
      log('GATILHO retomada ' + JSON.stringify({ marca, decisao: rg, gatilho: est.gatilho }));
      fs.rmSync(MARCA_GATILHO, { force: true });
    }
    const instalado = fs.existsSync(path.join(D, 'gatilho-gestor-itaim.cjs'));
    const g = est.gatilho || {}, dg = decidirGatilho(g, { ...t, instalado });
    if (dg.final && !g.final) { est.gatilho = { ...g, final: dg.final, em: new Date().toISOString() }; log('GATILHO ' + dg.final); }
    if (dg.acao === 'aplicar') {
      const antes = fs.existsSync(ATV) ? fs.statSync(ATV).size : 0;
      fs.writeFileSync(MARCA_GATILHO + '.tmp', JSON.stringify({ desde: antes, noite: dg.noite, inicio: new Date().toISOString(), pid: process.pid })); fs.renameSync(MARCA_GATILHO + '.tmp', MARCA_GATILHO);
      const r = cp.spawnSync(process.execPath, [path.join(A, 'gatilho-0712', 'instalar-gatilho.cjs'), 'aplicar'], { cwd: path.join(A, 'gatilho-0712'), encoding: 'utf8', windowsHide: true, timeout: 15 * 60000 });
      fs.rmSync(MARCA_GATILHO, { force: true });
      const c = classificarGatilho(novasLinhas(antes).filter(x => String(x.passo).startsWith('GATILHO_')));
      const base = { ...g, noite: dg.noite, falhas: g.noite === dg.noite ? (g.falhas || 0) : 0, ultima: new Date().toISOString(), codigo: r.status };
      est.gatilho = c.final ? { ...base, final: c.final } : c.repetir ? { ...base, aguardando: c.motivo } : { ...base, falhas: base.falhas + 1, erro: c.falha };
      if (!c.repetir || g.aguardando !== c.motivo) log('GATILHO aplicar ' + JSON.stringify(est.gatilho));
      if (c.final) fs.writeFileSync(path.join(A, 'RESULTADO_GATILHO_NOITE.json'), JSON.stringify({ estado: c.final, em: new Date().toISOString(), por: 'supervisor' }, null, 1));
    }
    // 3b. Salão
    const res = ler(RES_SALAO, null), rodando = vivo(path.join(A, 'janela-salao-auto.lock'));
    const ds = decidirSalao({ hm: t.hm, resultado: res, rodando, emCurso: fs.existsSync(CURSO_SALAO), uptimeS });
    if (ds.acao === 'retomar') { const pid = oculto(process.execPath, [path.join(A, 'janela-salao-auto.cjs'), '--retomar'], A); est.salao = { ...est.salao, retomada: new Date().toISOString(), pid }; log('SALAO retomada lançada pid ' + pid); }
    if (ds.final) est.salao = { final: ds.final, em: est.salao?.em || new Date().toISOString() };
    if (ds.acao === 'lancar') {
      if (ds.arquivar) fs.renameSync(RES_SALAO, RES_SALAO.replace(/\.json$/, '.' + Date.now() + '.json'));
      const pid = oculto(process.execPath, [path.join(A, 'janela-salao-auto.cjs')], A);
      est.salao = { lancado: new Date().toISOString(), pid }; log('SALAO janela lançada pid ' + pid);
    }
    // 3c. Ficha
    const fi = est.ficha || {};
    if (decidirFicha(fi, t) === 'checar') {
      const inst = a => { const r = cp.spawnSync(process.execPath, [path.join(SVC, 'install-order-brief-20261205.cjs'), ...a], { cwd: SVC, encoding: 'utf8', windowsHide: true, timeout: 180000 }); const o = (r.stdout || '').trim().split('\n').pop() || ''; let j = null; try { j = JSON.parse(o); } catch {} return { code: r.status, j, o: o.slice(0, 300) }; };
      const c = inst([]);
      if (c.j?.state === 'IDLE_READY_FOR_INSTALL') { const i = inst(['--install']); est.ficha = { final: i.j?.state || 'SEM_ESTADO', saida: i.o, em: new Date().toISOString() }; log('FICHA instalar ' + JSON.stringify(est.ficha)); }
      else if (c.j?.state === 'STAGE_READY_INSTALL_DEFERRED') { if (fi.ativas !== c.j.active) log('FICHA aguardando: ' + c.o); est.ficha = { ...fi, ativas: c.j.active, pendentes: c.j.pending, em: new Date().toISOString() }; }
      else { est.ficha = { final: 'ESTADO_INESPERADO', saida: c.o, em: new Date().toISOString() }; log('FICHA parou: ' + c.o); }
    }
  } catch (e) { est.alertas.push('ERRO_SUPERVISOR ' + e.message); log('ERRO ' + e.stack); }
  try {
    est.erros_seguidos = est.alertas.some(a => a.startsWith('ERRO_SUPERVISOR')) ? (est.erros_seguidos || 0) + 1 : 0;
    const criticos = criticosDe(est, t.hm, agora);
    const fila = ler(AVISOS, { abertos: {}, pendentes: [] }), d = decidirAvisos(fila.abertos, criticos, agora);
    fila.abertos = d.abertos;
    for (const x of d.enviar) { const a = x.texto || {}; fila.pendentes.push({ tipo: x.tipo, chave: x.chave, problema: a.problema, desde: a.desde || (x.desde ? new Date(x.desde).toISOString() : new Date(agora).toISOString()), impacto: a.impacto, tentativa: a.tentativa, situacao: x.tipo === 'NORMALIZADO' ? 'restabelecido às ' + new Date(agora).toISOString() : a.situacao, em: new Date(agora).toISOString() }); log('AVISO_GERENCIA ' + x.tipo + ' ' + x.chave); }
    fila.pendentes = fila.pendentes.slice(-200);
    const tmpA = AVISOS + '.' + process.pid + '.tmp'; fs.writeFileSync(tmpA, JSON.stringify(fila, null, 1)); fs.renameSync(tmpA, AVISOS);
    est.retrato = retratoSaude(est, fila.abertos, agora);
  } catch (e) { log('ERRO avisos ' + e.message); }
  // 6. Saúde na Gerência: retrato assinado com a chave da ponte. Falha aqui nunca derruba a passada.
  try {
    if (est.retrato) {
      const { loadKey } = await import(require('url').pathToFileURL(path.join(V, 'assinante-dois-leitores-v1.mjs')).href);
      const k = loadKey(path.join(V, 'itaim-reader-bridge-key.dpapi')), e = envelopeSaude(est.retrato, Date.now());
      const signature = crypto.sign(null, Buffer.from(canonico(e)), k).toString('hex');
      const r = await fetch(NUVEM, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ envelope: e, signature }), signal: AbortSignal.timeout(15000) });
      await r.body?.cancel();
      if (est.nuvem?.status !== r.status) log('NUVEM saude ' + r.status);
      est.nuvem = { status: r.status, em: new Date().toISOString() };
    }
  } catch (e) { if (est.nuvem?.status !== 'ERRO') log('NUVEM saude erro ' + e.message); est.nuvem = { status: 'ERRO', erro: String(e.message).slice(0, 120), em: new Date().toISOString() }; }
  est.passada = { em: new Date(agora).toISOString(), sp: t, uptime_min: Math.round(uptimeS / 60), duracao_ms: Date.now() - agora };
  const tmp = EST + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(est, null, 1)); fs.renameSync(tmp, EST);
  try { fs.rmSync(TRAVA); } catch {}
})();
