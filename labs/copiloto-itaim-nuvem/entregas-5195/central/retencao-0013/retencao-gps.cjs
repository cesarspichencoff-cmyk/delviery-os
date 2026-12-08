'use strict';
// Limpeza automática do GPS de viagem do Itaim (D120). Só a retenção do runtime assíncrono, pelo MESMO código instalado
// (sweepGpsDetails e GPS_SWEEP_MS de dist/src/platform/runtime/gps-retention-candidate.js, os mesmos do GpsRetentionScheduler): apaga o ponto detalhado vencido
// (24 h) e marca a batida de saúde. O crítico só grava GPS com batida de até 30 s: se este processo parar, a gravação
// para sozinha (fail-closed) e o aparelho guarda os pontos até voltar.
// Por que não o async-runtime inteiro: ele também drena a outbox para consumidores, o que nunca foi aprovado no Itaim.
// Credencial: papel deliveryos_itaim_gps_retencao, pelo pgpass restrito que o kit escreveu. Nada é impresso.
// Instância única por pipe nomeado. Arquivo PARAR ao lado encerra (usado pela reversão).
const fs = require('fs'), path = require('path'), net = require('net'), os = require('os');
const CAND = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\dispatch-intake-candidate-20261203';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORTA = arg('porta', '55436'), BANCO = arg('banco', 'deliveryos_itaim_operacional_stage');
process.env.PGPASSFILE = arg('pgpass', path.join(process.env.LOCALAPPDATA || os.homedir(), 'TATA', 'gps-retencao', 'pgpass.conf'));
const PIPE = '\\\\.\\pipe\\deliveryos-itaim-gps-retencao-' + PORTA;
const DIR = arg('estado-dir', __dirname);
const PARAR = path.join(DIR, 'PARAR'), EST = path.join(DIR, 'retencao-estado.json'), LOG = path.join(DIR, 'retencao-gps.log');
const log = (s) => { try { if (fs.existsSync(LOG) && fs.statSync(LOG).size > 512 * 1024) fs.renameSync(LOG, LOG + '.1'); fs.appendFileSync(LOG, new Date().toISOString() + ' ' + s + '\n'); } catch { } };
const { sweepGpsDetails, GPS_SWEEP_MS } = require(path.join(CAND, 'dist', 'src', 'platform', 'runtime', 'gps-retention-candidate.js'));
const { createPgClient } = require(path.join(CAND, 'dist', 'src', 'platform', 'persistence', 'sql-client.js'));

const trava = net.createServer();
trava.on('error', () => process.exit(0)); // já há uma instância: a tarefa só confere
trava.listen(PIPE, async () => {
  if (fs.existsSync(PARAR)) { log('PARAR presente: não inicia'); process.exit(0); }
  let cliente;
  try {
    cliente = await createPgClient({ url: `postgres://deliveryos_itaim_gps_retencao@127.0.0.1:${PORTA}/${BANCO}`, ssl: false, max: 2 });
  } catch (e) { log('conexão recusada: ' + String(e.code || e.message).slice(0, 120)); process.exit(1); }
  const estado = { pid: process.pid, desde: new Date().toISOString(), ultima_ok: null, falhas_seguidas: 0, passadas: 0 };
  let ultimaGravacao = 0, ultimaFalhaLog = 0;
  log('iniciada pid ' + process.pid);
  for (;;) {
    if (fs.existsSync(PARAR)) { log('PARAR: encerrando'); break; }
    try {
      const n = await sweepGpsDetails(cliente);
      estado.ultima_ok = new Date().toISOString(); estado.passadas++; estado.apagados = (estado.apagados || 0) + n;
      if (estado.falhas_seguidas) log('voltou depois de ' + estado.falhas_seguidas + ' falha(s)');
      estado.falhas_seguidas = 0;
    } catch (e) {
      estado.falhas_seguidas++;
      if (Date.now() - ultimaFalhaLog > 60000) { log('passada falhou (' + estado.falhas_seguidas + ' seguidas, ' + String(e.code || 'erro') + '); o crítico recusa GPS até voltar'); ultimaFalhaLog = Date.now(); }
    }
    if (Date.now() - ultimaGravacao > 14000) { try { fs.writeFileSync(EST, JSON.stringify(estado)); } catch { } ultimaGravacao = Date.now(); }
    await new Promise(ok => setTimeout(ok, GPS_SWEEP_MS));
  }
  await cliente.close().catch(() => { });
  trava.close(); process.exit(0);
});
