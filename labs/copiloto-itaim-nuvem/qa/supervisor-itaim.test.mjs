// Supervisor do caixa (07/12): decisões puras + manifesto de partida em pasta temporária. Controle: a escrita direta
// (o que a Q-031 fez em 06/12) deixa a 5298 sem partir; a escrita pelo manifesto não.
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
const require = createRequire(import.meta.url);
const S = require('../caixa-supervisor/supervisor-itaim.cjs');
const M = require('../caixa-supervisor/manifesto-partida.cjs');
let ok = 0, falhas = [];
const t = (nome, cond) => { if (cond) ok++; else falhas.push(nome); };
const H = 3600e3, agora = Date.parse('2026-12-07T15:00:00Z');

// religar
t('R1 no ar: nada', S.decidirReligar({}, { fora: false, agora, uptimeS: 9999 }).acao === 'nada');
t('R2 primeira falta: confirmar', S.decidirReligar({}, { fora: true, agora, uptimeS: 9999 }).acao === 'confirmar');
t('R3 segunda falta: religar', S.decidirReligar({ fora: 1 }, { fora: true, agora, uptimeS: 9999 }).acao === 'religar');
t('R4 recém-ligado: aguarda o logon', S.decidirReligar({ fora: 5 }, { fora: true, agora, uptimeS: 60 }).acao === 'aguardar_inicializacao');
t('R5 intervalo de 15 min', S.decidirReligar({ fora: 3, ultima: agora - 5 * 60000, dia: '2026-12-07', tentativas: 1 }, { fora: true, agora, uptimeS: 9999 }).acao === 'intervalo');
t('R6 limite de 12 por dia', S.decidirReligar({ fora: 3, dia: '2026-12-07', tentativas: 12 }, { fora: true, agora, uptimeS: 9999 }).acao === 'limite_do_dia');
t('R7 dia novo zera o limite', S.decidirReligar({ fora: 3, dia: '2026-12-06', tentativas: 12, ultima: agora - 2 * H }, { fora: true, agora, uptimeS: 9999 }).acao === 'religar');
t('R8 sem caminho existente: só alerta', S.decidirReligar({ fora: 3 }, { fora: true, agora, uptimeS: 9999, podeReligar: false }).acao === 'so_alerta');
t('R9 nada a religar mata processo: nenhuma ação "matar"', !JSON.stringify(S.COMPONENTES).includes('kill'));

// gatilho
t('G1 de dia: esperar', S.decidirGatilho({}, { dia: '2026-12-07', hm: 1400, instalado: false }).acao === 'esperar');
t('G2 23h35: aplicar', S.decidirGatilho({}, { dia: '2026-12-07', hm: 2335, instalado: false }).acao === 'aplicar');
t('G3 03h00: aplicar, noite de ontem', (() => { const d = S.decidirGatilho({}, { dia: '2026-12-08', hm: 300, instalado: false }); return d.acao === 'aplicar' && d.noite === '2026-12-07'; })());
t('G4 04h30: esperar', S.decidirGatilho({}, { dia: '2026-12-08', hm: 430, instalado: false }).acao === 'esperar');
t('G5 instalado nunca reaplica', S.decidirGatilho({}, { dia: '2026-12-07', hm: 2340, instalado: true }).acao === 'nada');
t('G6 final não repete', S.decidirGatilho({ final: 'REVERTIDO_POR_SAUDE' }, { dia: '2026-12-07', hm: 2340, instalado: false }).acao === 'nada');
t('G7 3 falhas: próxima noite', S.decidirGatilho({ noite: '2026-12-07', falhas: 3 }, { dia: '2026-12-08', hm: 100, instalado: false }).acao === 'esperar_proxima_noite');
t('G8 outra noite: tenta de novo', S.decidirGatilho({ noite: '2026-12-07', falhas: 3 }, { dia: '2026-12-08', hm: 2340, instalado: false }).acao === 'aplicar');
t('G9 loja em movimento: repetir', S.classificarGatilho([{ passo: 'GATILHO_erro', erro: 'LOJA_EM_MOVIMENTO' }]).repetir === true);
t('G10 saúde ok: instalado', S.classificarGatilho([{ passo: 'GATILHO_backup' }, { passo: 'GATILHO_saude', ok: true }]).final === 'INSTALADO_E_SAUDAVEL');
t('G11 revertido vence saúde', S.classificarGatilho([{ passo: 'GATILHO_saude', ok: false }, { passo: 'GATILHO_revertido_por_saude' }]).final === 'REVERTIDO_POR_SAUDE');
t('G12 teste não corresponde: final', S.classificarGatilho([{ passo: 'GATILHO_erro', erro: 'TESTE_NAO_CORRESPONDE' }]).final === 'TESTE_NAO_CORRESPONDE');
t('G13 sem linha: falha contada', S.classificarGatilho([]).falha === 'SEM_RESULTADO');

// Salão
t('S1 05h05 sem resultado: lançar', S.decidirSalao({ hm: 505, resultado: null, rodando: false }).acao === 'lancar');
t('S2 já rodando: nada', S.decidirSalao({ hm: 505, resultado: null, rodando: true }).acao === 'nada');
t('S3 instalado: final', S.decidirSalao({ hm: 505, resultado: { estado: 'INSTALADO_E_MEDIDO' }, rodando: false }).final === 'INSTALADO_E_MEDIDO');
t('S4 desfeito: final, sem relançar', (() => { const d = S.decidirSalao({ hm: 505, resultado: { estado: 'DESFEITO_POR_REGRESSAO' }, rodando: false }); return d.acao === 'nada' && d.final; })());
t('S5 portões falharam ontem: tenta hoje, arquivando', (() => { const d = S.decidirSalao({ hm: 510, resultado: { estado: 'NAO_INSTALADO' }, rodando: false }); return d.acao === 'lancar' && d.arquivar; })());
t('S6 05h31: tarde demais', S.decidirSalao({ hm: 531, resultado: null, rodando: false }).acao === 'esperar');
t('S7 de dia: esperar', S.decidirSalao({ hm: 1300, resultado: null, rodando: false }).acao === 'esperar');
// Retomada (D118): desligamento no meio da janela do Salão
t('S8 fase gravada e janela morta: retomar a qualquer hora', S.decidirSalao({ hm: 1100, resultado: null, rodando: false, emCurso: true }).acao === 'retomar');
t('S9 recém-ligado: espera o logon antes de retomar', S.decidirSalao({ hm: 1100, resultado: null, rodando: false, emCurso: true, uptimeS: 60 }).acao === 'aguardar_inicializacao');
t('S10 janela ainda viva: não retoma por cima', S.decidirSalao({ hm: 1100, resultado: null, rodando: true, emCurso: true }).acao === 'nada');
t('S11 resultado antigo não impede a retomada', S.decidirSalao({ hm: 1100, resultado: { estado: 'NAO_INSTALADO' }, rodando: false, emCurso: true }).acao === 'retomar');
// Retomada do gatilho: decide pelo registro do instalador desde a marca
t('G14 morreu antes do backup: só limpa a marca', S.retomadaGatilho([{ passo: 'GATILHO_erro', erro: 'LOJA_EM_MOVIMENTO' }]).acao === 'limpar');
t('G15 morreu depois do backup: reverte', S.retomadaGatilho([{ passo: 'GATILHO_backup' }]).acao === 'reverter');
t('G16 morreu depois de copiar e reiniciar, sem saúde: reverte', S.retomadaGatilho([{ passo: 'GATILHO_backup' }, { passo: 'GATILHO_copiado' }, { passo: 'GATILHO_reinicio' }]).acao === 'reverter');
t('G17 saúde ruim e reversão não registrada: reverte de novo', S.retomadaGatilho([{ passo: 'GATILHO_backup' }, { passo: 'GATILHO_saude', ok: false }]).acao === 'reverter');
t('G18 saúde ok antes de morrer: instalado, não reverte', S.retomadaGatilho([{ passo: 'GATILHO_backup' }, { passo: 'GATILHO_saude', ok: true }]).final === 'INSTALADO_E_SAUDAVEL');
t('G19 reversão por saúde registrada: final', S.retomadaGatilho([{ passo: 'GATILHO_saude', ok: false }, { passo: 'GATILHO_revertido_por_saude' }]).final === 'REVERTIDO_POR_SAUDE');
// Avisos à Gerência: um por ocorrência, lembrete em 24 h, normalizado uma vez
const A0 = S.decidirAvisos({}, { 'componente:ponte': 'ponte fora' }, agora);
t('A1 falha nova: um aviso', A0.enviar.length === 1 && A0.enviar[0].tipo === 'FALHA');
const A1 = S.decidirAvisos(A0.abertos, { 'componente:ponte': 'ponte fora' }, agora + 5 * 60000);
t('A2 mesma falha 5 min depois: nada', A1.enviar.length === 0);
const A2 = S.decidirAvisos(A1.abertos, { 'componente:ponte': 'ponte fora' }, agora + 25 * H);
t('A3 ainda em falha 24 h depois: um lembrete', A2.enviar.length === 1 && A2.enviar[0].tipo === 'AINDA_EM_FALHA');
const A3 = S.decidirAvisos(A2.abertos, {}, agora + 26 * H);
t('A4 resolveu: um normalizado e fecha', A3.enviar.length === 1 && A3.enviar[0].tipo === 'NORMALIZADO' && Object.keys(A3.abertos).length === 0);
t('A5 nada aberto e nada crítico: nada', S.decidirAvisos(A3.abertos, {}, agora + 27 * H).enviar.length === 0);
t('A6 crítico só depois da recuperação própria', !S.critico({ ok: false, fora: 2, tentativas: 1 }) && S.critico({ ok: false, fora: 6 }) && S.critico({ ok: false, fora: 3, tentativas: 12 }) && !S.critico({ ok: true, fora: 0 }));

// ficha
t('F1 madrugada: checar', S.decidirFicha({}, { hm: 100 }) === 'checar');
t('F2 expediente: esperar', S.decidirFicha({}, { hm: 1200 }) === 'esperar');
t('F3 final: nada', S.decidirFicha({ final: 'INSTALLED' }, { hm: 100 }) === 'nada');

// manifesto de partida (pasta temporária, formato do instalacao.json da 5298)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manif-')), raiz = path.join(dir, 'copiloto'), recibo = path.join(dir, 'instalacao.json');
fs.mkdirSync(path.join(raiz, 'dist'), { recursive: true });
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
for (const n of ['a.js', 'b.json']) fs.writeFileSync(path.join(raiz, 'dist', n), 'v1 ' + n);
fs.writeFileSync(recibo, JSON.stringify({ revision: 'x', files: ['a.js', 'b.json'].map(n => ({ name: 'dist/' + n, sha: sha('v1 ' + n) })) }));
const man = [{ id: 'teste', recibo, raiz }], bk = path.join(dir, 'bk');
t('M1 recibo íntegro', M.conferir(man)[0].ok === true);
// controle: escrita direta, como a Q-031
fs.writeFileSync(path.join(raiz, 'dist', 'a.js'), 'v2 a.js');
t('M2 CONTROLE escrita direta quebra a partida', M.conferir(man)[0].ok === false && M.conferir(man)[0].divergentes[0].nome === 'dist/a.js');
fs.writeFileSync(path.join(raiz, 'dist', 'a.js'), 'v1 a.js');
const r = M.escrever(path.join(raiz, 'dist', 'a.js'), 'v2 a.js', 'teste', { manifestos: man, bk });
t('M3 escrita pelo manifesto: partida íntegra', M.conferir(man)[0].ok === true && r.para === sha('v2 a.js'));
t('M4 troca registrada com origem', JSON.parse(fs.readFileSync(recibo, 'utf8')).trocas.at(-1).origem === 'teste');
t('M5 cópia do manifesto antes', fs.readdirSync(bk).length === 1);
M.escrever(path.join(raiz, 'dist', 'a.js'), 'v1 a.js', 'reverter', { manifestos: man, bk });
t('M6 reverter também mantém a partida', M.conferir(man)[0].ok === true);
const fora = path.join(dir, 'fora.txt'); M.escrever(fora, 'x', 't', { manifestos: man, bk });
t('M7 fora de manifesto: só grava', fs.readFileSync(fora, 'utf8') === 'x' && M.conferir(man)[0].ok);
fs.rmSync(path.join(raiz, 'dist', 'b.json'));
t('M8 arquivo ausente acusa', M.conferir(man)[0].divergentes.some(d => d.nome === 'dist/b.json' && d.atual === 'AUSENTE'));
fs.rmSync(dir, { recursive: true, force: true });

// ── Q: avisos com impacto e retrato da saúde para a Gerência (revisão 07/12-q) ──
{
  const ag = Date.parse('2026-12-07T19:00:00Z'), comp = (x = {}) => ({ ok: false, fora: 6, tentativas: 3, desde: '2026-12-07T18:30:00.000Z', ...x });
  let c = S.criticosDe({ componentes: { leitor_salao: comp() } }, 1600, ag);
  t('Q1 leitor do Salão fora 30 min: categoria leitor, impacto e tentativa', c['componente:leitor_salao']?.categoria === 'leitor' && /Leitor do Salão fora/.test(c['componente:leitor_salao'].problema) && /3 religadas hoje/.test(c['componente:leitor_salao'].tentativa) && c['componente:leitor_salao'].desde === '2026-12-07T18:30:00.000Z');
  t('Q2 oscilação curta (1 passada) não é crítica', Object.keys(S.criticosDe({ componentes: { entregas_5195: comp({ fora: 1, tentativas: 0 }) } }, 1600, ag)).length === 0);
  t('Q3 5298 fora do horário da loja não conta', Object.keys(S.criticosDe({ componentes: { leitor_5298: comp() } }, 300, ag)).length === 0);
  c = S.criticosDe({ componentes: { copiloto_5397: comp(), gateway_5196: comp({ tentativas: 12 }), ponte: comp() } }, 1600, ag);
  t('Q4 categorias: automações, motoboys, comunicação', c['componente:copiloto_5397'].categoria === 'automacoes' && /a vigia religa/.test(c['componente:copiloto_5397'].tentativa) && c['componente:gateway_5196'].categoria === 'motoboys' && /limite do dia/.test(c['componente:gateway_5196'].tentativa) && c['componente:ponte'].categoria === 'comunicacao');
  c = S.criticosDe({ componentes: {}, gatilho: { final: 'REVERSAO_NAO_CONFERIDA' }, erros_seguidos: 3 }, 1600, ag);
  t('Q5 recuperação malsucedida: reversão e supervisor', c['gatilho:reversao']?.categoria === 'recuperacao' && c['supervisor:erro']?.categoria === 'recuperacao');
  const est = { componentes: { leitor_salao: comp(), entregas_5195: { ok: true, fora: 0 } }, gatilho: { aguardando: 'NUCLEO_OCUPADO' }, salao: {} };
  const d1 = S.decidirAvisos({}, S.criticosDe(est, 1600, ag), ag), d2 = S.decidirAvisos(d1.abertos, S.criticosDe(est, 1600, ag + 5 * 60000), ag + 5 * 60000), d3 = S.decidirAvisos(d2.abertos, {}, ag + 10 * 60000);
  t('Q6 um aviso, nada na passada seguinte, um normalizado', d1.enviar.length === 1 && d1.enviar[0].tipo === 'FALHA' && d2.enviar.length === 0 && d3.enviar.length === 1 && d3.enviar[0].tipo === 'NORMALIZADO' && d3.enviar[0].texto.problema === 'Leitor do Salão fora');
  const ret = S.retratoSaude(est, d1.abertos, ag);
  const Q = await import(new URL('../servidor/saude-caixa-q.mjs', import.meta.url).href);
  t('Q7 retrato do supervisor é aceito pelo contrato da nuvem', Q.retratoValido(ret) && ret.problemas.length === 1 && ret.componentes.leitor_salao.ok === false && ret.instalacoes.gatilho === 'aguardando');
  t('Q8 retrato sem problema também é aceito', Q.retratoValido(S.retratoSaude({ componentes: { entregas_5195: { ok: true } } }, {}, ag)));
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519'), agora = Date.now();
  const e = S.envelopeSaude(S.retratoSaude(est, d1.abertos, agora), agora), signature = crypto.sign(null, Buffer.from(S.canonico(e)), privateKey).toString('hex');
  const chave = await crypto.webcrypto.subtle.importKey('raw', publicKey.export({ type: 'spki', format: 'der' }).subarray(-32), { name: 'Ed25519' }, false, ['verify']);
  const guardado = []; const w = Q.saudeCaixa({ fetch: async () => new Response(null, { status: 404 }) }, { chave: async () => chave, loja: () => ({ gravar: async (...x) => { guardado.push(x); return true; }, ultimo: async () => null }), dono: async () => false, gerenteIndividual: async () => false });
  const r = await w.fetch(new Request('https://x.test/api/caixa-saude/ingest', { method: 'POST', body: JSON.stringify({ envelope: e, signature }) }), {}, {});
  t('Q9 assinatura do supervisor confere na nuvem (canônico igual)', r.status === 200 && guardado.length === 1);
}

console.log(JSON.stringify({ ok, falhas }));
process.exit(falhas.length ? 1 : 0);
