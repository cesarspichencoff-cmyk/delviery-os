'use strict';
// Kit único do banco do Itaim para o GPS de viagem (D120). Um ato humano: o César digita a senha do dono UMA vez.
//   node kit-0013.cjs conferir   → só leitura (pede a senha): o banco está exatamente onde o kit espera?
//   node kit-0013.cjs aplicar    → conferir → backup verificado → 0013 pelo executor oficial (migrate.js) →
//                                  concessões do crítico (bloco CRÍTICO de deploy/sql/papeis_minimos.sql, que inclui a
//                                  leitura da outbox pendente desde 07/12) + leitura/gravação do detalhe de 24 h →
//                                  papel próprio da limpeza → tarefa oculta da limpeza → prova
//   node kit-0013.cjs verificar  → sem senha: prova como o crítico e como a limpeza, pelas credenciais deles
//   node kit-0013.cjs reverter   → pede a senha: para a limpeza, retira o que o kit deu e desfaz a 0013 (só com
//                                  o GPS da 5195 desligado). A leitura da outbox fica (é o conserto do /ready).
// A senha do dono nunca é gravada nem impressa; vai só para a conexão, para o migrate.js e para o pg_dump, por env do
// processo filho. A senha do papel da limpeza é gerada aqui, vai ao banco como verificador SCRAM (o texto nunca sai
// do processo) e fica só no pgpass da limpeza, com acesso restrito ao usuário do Windows.
// Teste em cluster descartável: --porta N --banco X --pgpass-critico ARQ --sem-tarefa --sem-portao --senha-env VAR
const fs = require('fs'), path = require('path'), os = require('os'), c = require('crypto'), cp = require('child_process'), readline = require('readline');
const ROOT = 'C:\\Users\\Tata\\DeliveryOS-Ensaio';
const CAND = path.join(ROOT, 'dispatch-intake-candidate-20261203');
const BIN = path.join(ROOT, 'postgres16', 'bin');
const KIT = __dirname, A = path.join(KIT, '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const tem = n => process.argv.includes('--' + n);
const PORTA = Number(arg('porta', '55436')), BANCO = arg('banco', 'deliveryos_itaim_operacional_stage');
const DONO = 'deliveryos_owner', CRIT = 'deliveryos_itaim_critical', LIMPA = 'deliveryos_itaim_gps_retencao';
const PASS_CRIT = arg('pgpass-critico', path.join(ROOT, 'itaim-critical-service-20261204', 'pgpass.conf'));
const PASS_LIMPA_DIR = arg('pgpass-limpeza-dir', path.join(process.env.LOCALAPPDATA || os.homedir(), 'TATA', 'gps-retencao'));
const PASS_LIMPA = path.join(PASS_LIMPA_DIR, 'pgpass.conf');
const TAREFA = 'DeliveryOS-Itaim-GPS-Retencao';
const V13 = '0013_itaim_gps_retention', CK13 = '6e089691399c0b92';
const MIGR = path.join(CAND, 'src', 'platform', 'migrations');
const REG = tem('sem-portao') ? path.join(arg('estado-dir', KIT), 'kit-teste.jsonl') : path.join(A, 'ATIVACAO_NOITE.jsonl');
const agora = () => new Date().toISOString();
const reg = (o) => { const l = { em: agora(), ...o, passo: 'KIT0013_' + o.passo }; try { fs.appendFileSync(REG, JSON.stringify(l) + '\n'); } catch { } return l; };
const diz = (s) => console.log(s);
const sha = f => c.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const hm = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); return Number(f.find(x => x.type === 'hour').value + f.find(x => x.type === 'minute').value); };
const pg = require(path.join(CAND, 'node_modules', 'pg'));
const runner = require(path.join(CAND, 'dist', 'src', 'platform', 'migrations', 'runner.js'));

function senhaOculta(pergunta) {
  const env = arg('senha-env');
  if (env) { if (!tem('sem-portao')) throw new Error('--senha-env só existe para o cluster de teste'); return Promise.resolve(process.env[env] || ''); }
  return new Promise((ok) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.startsWith(pergunta)) rl.output.write(pergunta); };
    rl.question(pergunta, (r) => { rl.close(); process.stdout.write('\n'); ok(r); });
  });
}
async function conectar(senha) {
  const cl = new pg.Client({ host: '127.0.0.1', port: PORTA, database: BANCO, user: DONO, password: senha, ssl: false, connectionTimeoutMillis: 5000, application_name: 'kit-0013' });
  await cl.connect();
  return cl;
}
async function portao() {
  if (tem('sem-portao')) return { ok: true, motivo: 'teste' };
  const h = hm();
  // Sem relógio desde 07/12 ~21h (César: "execução imediata", sem esperar janela). Ficam o núcleo parado e a janela do Salão.
  if (h >= 515 && h < 540) return { ok: false, motivo: 'janela do Salão (05h15–05h40): espere passar' };
  try {
    const x = await fetch('http://127.0.0.1:5397/nucleo/estado', { signal: AbortSignal.timeout(5000) }); const e = await x.json();
    if (x.status === 200 && !e.pedido && Array.isArray(e.aConferir) && e.aConferir.length === 0) return { ok: true, motivo: 'núcleo sem pedido' };
    return { ok: false, motivo: 'há pedido no núcleo: espere a loja parar' };
  } catch { return { ok: false, motivo: 'núcleo 5397 não respondeu' }; }
}
async function gps5195() {
  try { const r = await fetch('http://127.0.0.1:5195/api/health', { signal: AbortSignal.timeout(3000) }); const j = await r.json(); return j.gps_production; } catch { return 'sem_resposta'; }
}

async function conferir(cl) {
  const f = [];
  const id = (await cl.query('SELECT current_database() AS db, current_user AS u, current_setting(\'server_version_num\') AS v')).rows[0];
  if (id.db !== BANCO || id.u !== DONO) f.push('identidade ' + id.db + '/' + id.u);
  const arquivos = runner.loadMigrations(MIGR);
  const m13 = arquivos.find(m => m.version === V13);
  if (!m13 || m13.checksum !== CK13) f.push('arquivo da 0013 diferente do conferido (' + (m13 && m13.checksum) + ')');
  if (arquivos.length !== 13 || arquivos[12].version !== V13) f.push('a pasta oficial não tem exatamente 0001–0013');
  const led = (await cl.query("SELECT version, checksum FROM platform.schema_migration WHERE version NOT LIKE 'probe:%' ORDER BY version")).rows;
  const tem13 = led.some(l => l.version === V13);
  for (const m of arquivos.filter(m => m.version !== V13)) { const l = led.find(x => x.version === m.version); if (!l) f.push('falta no banco: ' + m.version); else if (/^[0-9a-f]{16}$/.test(l.checksum) && l.checksum !== m.checksum) f.push('checksum diverge: ' + m.version); }
  const desconhecidas = led.filter(l => !arquivos.some(m => m.version === l.version)).map(l => l.version);
  if (desconhecidas.length) f.push('banco tem migration desconhecida: ' + desconhecidas.join(','));
  const papeis = (await cl.query("SELECT rolname FROM pg_roles WHERE rolname = ANY($1)", [[CRIT, LIMPA]])).rows.map(r => r.rolname);
  if (!papeis.includes(CRIT)) f.push('papel do crítico ausente');
  const gpsComPosicao = Number((await cl.query("SELECT count(*)::int AS n FROM platform.event_log WHERE event_type='gps_batch_received' AND payload <> '{}'::jsonb")).rows[0].n);
  if (gpsComPosicao) f.push(gpsComPosicao + ' evento(s) de GPS com posição no event_log: a 0013 recusaria (e o append-only não deixa limpar)');
  const objetos = (await cl.query("SELECT to_regclass('platform.gps_detail_candidate') IS NOT NULL AS d, to_regclass('platform.gps_retention_health_candidate') IS NOT NULL AS h")).rows[0];
  if (!tem13 && (objetos.d || objetos.h)) f.push('objetos da 0013 existem sem registro no ledger');
  return { ok: f.length === 0, falhas: f, versao_pg: id.v, ledger: led.length, ja_aplicada: tem13, papel_limpeza_existe: papeis.includes(LIMPA) };
}

function rodar(bin, args, env, timeout = 600000) {
  const r = cp.spawnSync(bin, args, { env: { ...process.env, ...env }, windowsHide: true, encoding: 'utf8', timeout });
  return { codigo: r.status, saida: (r.stdout || '').trim(), erro: (r.stderr || '').trim() };
}
function restringir(dir) {
  const u = process.env.USERNAME || os.userInfo().username;
  return rodar('icacls', [dir, '/inheritance:r', '/grant:r', `${u}:(OI)(CI)F`], {}).codigo === 0;
}
function backup(senha) {
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dir = arg('backup-dir', path.join(ROOT, 'backup-pre-0013-' + carimbo));
  fs.mkdirSync(dir, { recursive: true });
  const acl = restringir(dir);
  const arq = path.join(dir, 'itaim-pre-0013.dump');
  const d = rodar(path.join(BIN, 'pg_dump.exe'), ['-h', '127.0.0.1', '-p', String(PORTA), '-U', DONO, '-d', BANCO, '-Fc', '-f', arq], { PGPASSWORD: senha });
  if (d.codigo !== 0 || !fs.existsSync(arq)) return { ok: false, motivo: 'pg_dump falhou: ' + d.erro.slice(0, 200) };
  const l = rodar(path.join(BIN, 'pg_restore.exe'), ['--list', arq], {});
  const temEvento = /TABLE DATA platform event_log/.test(l.saida), temLedger = /TABLE DATA platform schema_migration/.test(l.saida);
  const r = { ok: l.codigo === 0 && temEvento && temLedger && acl, arquivo: arq, bytes: fs.statSync(arq).size, sha256: sha(arq), lista_ok: l.codigo === 0, event_log_no_backup: temEvento, ledger_no_backup: temLedger, acesso_restrito: acl };
  fs.writeFileSync(path.join(dir, 'RECIBO.json'), JSON.stringify({ em: agora(), banco: BANCO, porta: PORTA, ...r }, null, 1));
  return r;
}
function migrar(senha) {
  const url = `postgres://${DONO}:${encodeURIComponent(senha)}@127.0.0.1:${PORTA}/${BANCO}`;
  const r = rodar(process.execPath, [path.join(CAND, 'dist', 'src', 'platform', 'bin', 'migrate.js')], { DELIVERYOS_DATABASE_URL: url, DELIVERYOS_MIGRATIONS_DIR: MIGR, DELIVERYOS_ENV: 'local', DELIVERYOS_DATABASE_SSL: 'false', PGOPTIONS: '-c lock_timeout=15s' }, 120000);
  const limpo = (r.saida + '\n' + r.erro).split('\n').filter(l => l.startsWith('[migrate]')).map(l => l.replace(senha, '***'));
  return { ok: r.codigo === 0 && limpo.some(l => l.includes('aplicada: ' + V13)), codigo: r.codigo, linhas: limpo.slice(-6) };
}
function verificadorScram(senha) {
  const sal = c.randomBytes(16), it = 4096;
  const salgada = c.pbkdf2Sync(senha, sal, it, 32, 'sha256');
  const chaveCli = c.createHmac('sha256', salgada).update('Client Key').digest();
  const guardada = c.createHash('sha256').update(chaveCli).digest();
  const chaveSrv = c.createHmac('sha256', salgada).update('Server Key').digest();
  return `SCRAM-SHA-256$${it}:${sal.toString('base64')}$${guardada.toString('base64')}:${chaveSrv.toString('base64')}`;
}
// Bloco CRÍTICO de deploy/sql/papeis_minimos.sql (provado na composição oficial, 44/44), com o nome do papel do Itaim,
// mais o detalhe de 24 h da 0013. Nada de UPDATE/DELETE/TRUNCATE em fato; nada no detalhe além de gravar e ler.
const SQL_CRITICO = `
GRANT USAGE ON SCHEMA platform, identity TO ${CRIT};
GRANT SELECT, INSERT ON platform.event_log TO ${CRIT};
GRANT SELECT, INSERT ON platform.outbox TO ${CRIT};
GRANT SELECT, INSERT ON platform.inbox TO ${CRIT};
GRANT INSERT ON platform.audit TO ${CRIT};
GRANT USAGE ON ALL SEQUENCES IN SCHEMA platform TO ${CRIT};
GRANT SELECT ON identity.device TO ${CRIT};
REVOKE UPDATE (secret_hash, secret_bound_at) ON identity.device FROM ${CRIT};
GRANT UPDATE (last_session_at, last_seen_at, app_version) ON identity.device TO ${CRIT};
GRANT UPDATE (queue_pending_points, queue_pending_events, queue_depth_reported_at) ON identity.device TO ${CRIT};
GRANT SELECT, INSERT, UPDATE ON platform.schema_migration TO ${CRIT};
GRANT INSERT ON platform.gps_detail_candidate TO ${CRIT};
GRANT SELECT ON platform.gps_detail_current_candidate TO ${CRIT};
GRANT SELECT ON platform.gps_retention_health_candidate TO ${CRIT};`;
const sqlLimpeza = (verif) => `
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${LIMPA}') THEN
  CREATE ROLE ${LIMPA} LOGIN NOINHERIT NOCREATEDB NOCREATEROLE CONNECTION LIMIT 3; END IF; END $$;
ALTER ROLE ${LIMPA} PASSWORD '${verif}';
GRANT CONNECT ON DATABASE ${BANCO} TO ${LIMPA};
GRANT USAGE ON SCHEMA platform TO ${LIMPA};
GRANT SELECT, DELETE ON platform.gps_detail_candidate TO ${LIMPA};
GRANT SELECT, INSERT, UPDATE ON platform.gps_retention_health_candidate TO ${LIMPA};`;
// Prova dentro da mesma transação: se qualquer coisa sair do mínimo, nada fica.
const SQL_PROVA = `
DO $$ DECLARE f text := '';
BEGIN
  IF has_table_privilege('${CRIT}','platform.event_log','UPDATE') OR has_table_privilege('${CRIT}','platform.event_log','DELETE') OR has_table_privilege('${CRIT}','platform.event_log','TRUNCATE') THEN f := f||' critico_altera_fato'; END IF;
  IF has_table_privilege('${CRIT}','platform.outbox','UPDATE') OR has_table_privilege('${CRIT}','platform.outbox','DELETE') THEN f := f||' critico_altera_outbox'; END IF;
  IF has_table_privilege('${CRIT}','platform.gps_detail_candidate','DELETE') OR has_table_privilege('${CRIT}','platform.gps_detail_candidate','UPDATE') OR has_table_privilege('${CRIT}','platform.gps_detail_candidate','SELECT') THEN f := f||' critico_detalhe_alem_de_gravar'; END IF;
  IF has_column_privilege('${CRIT}','identity.device','secret_hash','UPDATE') THEN f := f||' critico_segredo_aparelho'; END IF;
  IF NOT has_table_privilege('${CRIT}','platform.gps_detail_current_candidate','SELECT') OR NOT has_table_privilege('${CRIT}','platform.gps_retention_health_candidate','SELECT') OR NOT has_table_privilege('${CRIT}','platform.gps_detail_candidate','INSERT') THEN f := f||' critico_sem_detalhe'; END IF;
  IF NOT has_column_privilege('${CRIT}','platform.outbox','state','SELECT') THEN f := f||' critico_sem_outbox'; END IF;
  IF has_table_privilege('${LIMPA}','platform.event_log','SELECT') OR has_table_privilege('${LIMPA}','platform.outbox','SELECT') OR has_table_privilege('${LIMPA}','platform.gps_detail_candidate','INSERT') OR has_table_privilege('${LIMPA}','platform.gps_detail_candidate','UPDATE') THEN f := f||' limpeza_alem_do_minimo'; END IF;
  IF NOT has_table_privilege('${LIMPA}','platform.gps_detail_candidate','DELETE') OR NOT has_table_privilege('${LIMPA}','platform.gps_retention_health_candidate','UPDATE') THEN f := f||' limpeza_sem_poder_limpar'; END IF;
  IF has_table_privilege('public','platform.gps_detail_candidate','SELECT') OR has_table_privilege('public','platform.gps_detail_current_candidate','SELECT') THEN f := f||' detalhe_publico'; END IF;
  IF (SELECT rolsuper OR rolcreaterole OR rolcreatedb FROM pg_roles WHERE rolname='${LIMPA}') THEN f := f||' limpeza_com_poder_de_admin'; END IF;
  IF f <> '' THEN RAISE EXCEPTION 'concessao fora do minimo:%', f; END IF;
END $$;`;

function escreverPgpass(senha) {
  fs.mkdirSync(PASS_LIMPA_DIR, { recursive: true });
  const acl = restringir(PASS_LIMPA_DIR);
  fs.writeFileSync(PASS_LIMPA, `127.0.0.1:${PORTA}:${BANCO}:${LIMPA}:${senha}\n`, { mode: 0o600 });
  return acl;
}
function registrarTarefa() {
  const user = cp.execFileSync('whoami', { windowsHide: true, encoding: 'utf8' }).trim();
  const vbs = path.join(KIT, 'retencao-gps.vbs');
  fs.writeFileSync(vbs, [
    "' Limpeza do GPS de viagem (D120): um processo oculto; a tarefa religa a cada 5 min se ele cair.",
    'Set sh = CreateObject("WScript.Shell")',
    `sh.CurrentDirectory = "${KIT}"`,
    `sh.Run """${process.execPath}"" ""${path.join(KIT, 'retencao-gps.cjs')}""", 0, True`, ''].join('\r\n'));
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const xml = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>DeliveryOS Itaim: limpeza automática dos pontos detalhados do GPS de viagem (24 h). Sem ela o crítico recusa gravar GPS.</Description><URI>\\${TAREFA}</URI></RegistrationInfo>
  <Triggers>
    <LogonTrigger><Enabled>true</Enabled><UserId>${esc(user)}</UserId><Delay>PT1M</Delay></LogonTrigger>
    <TimeTrigger><Enabled>true</Enabled><StartBoundary>2026-12-07T00:00:00</StartBoundary><Repetition><Interval>PT5M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition></TimeTrigger>
  </Triggers>
  <Principals><Principal id="Author"><UserId>${esc(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate><StartWhenAvailable>true</StartWhenAvailable><RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand><Enabled>true</Enabled><Hidden>true</Hidden><RunOnlyIfIdle>false</RunOnlyIfIdle><WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit><Priority>7</Priority>
  </Settings>
  <Actions Context="Author"><Exec><Command>wscript.exe</Command><Arguments>//B //Nologo "${esc(vbs)}"</Arguments><WorkingDirectory>${esc(KIT)}</WorkingDirectory></Exec></Actions>
</Task>
`;
  const arq = path.join(KIT, TAREFA + '.xml');
  fs.writeFileSync(arq, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml.replace(/\n/g, '\r\n'), 'utf16le')]));
  const r = rodar('schtasks.exe', ['/Create', '/TN', TAREFA, '/XML', arq, '/F'], {});
  const run = rodar('schtasks.exe', ['/Run', '/TN', TAREFA], {});
  return { criada: r.codigo === 0, iniciada: run.codigo === 0 };
}

// Prova sem senha do dono: como o crítico e como a limpeza, pelos pgpass deles (lidos pelo psql, nunca impressos).
function q(papel, passfile, sql) {
  const r = rodar(path.join(BIN, 'psql.exe'), ['-h', '127.0.0.1', '-p', String(PORTA), '-U', papel, '-d', BANCO, '-w', '-A', '-t', '-c', sql], { PGPASSFILE: passfile }, 15000);
  return { ok: r.codigo === 0, v: r.saida, e: r.erro.split('\n')[0].slice(0, 160) };
}
async function verificar(esperarSaude = true) {
  const p = {};
  let saude = null;
  for (let i = 0; i < (esperarSaude ? 20 : 1); i++) {
    saude = q(LIMPA, PASS_LIMPA, "SELECT extract(epoch FROM clock_timestamp()-last_success)::int FROM platform.gps_retention_health_candidate WHERE singleton");
    if (saude.ok && saude.v !== '' && Number(saude.v) <= 30) break;
    await new Promise(r => setTimeout(r, 2000));
  }
  p.limpeza_viva = saude.ok && saude.v !== '' && Number(saude.v) <= 30;
  p.limpeza_idade_s = saude.ok && saude.v !== '' ? Number(saude.v) : null;
  p.limpeza_nao_le_fatos = !q(LIMPA, PASS_LIMPA, 'SELECT 1 FROM platform.event_log LIMIT 1').ok;
  p.ledger_0013 = q(CRIT, PASS_CRIT, `SELECT checksum FROM platform.schema_migration WHERE version='${V13}'`).v === CK13;
  p.critico_conta_outbox = /^\d+$/.test(q(CRIT, PASS_CRIT, "SELECT count(*) FROM platform.outbox WHERE state='pending'").v);
  p.critico_ve_saude = q(CRIT, PASS_CRIT, 'SELECT count(*) FROM platform.gps_retention_health_candidate').ok;
  p.critico_le_visao = q(CRIT, PASS_CRIT, 'SELECT count(*) FROM platform.gps_detail_current_candidate').ok;
  p.critico_nao_le_detalhe_cru = !q(CRIT, PASS_CRIT, 'SELECT count(*) FROM platform.gps_detail_candidate').ok;
  p.critico_nao_altera_fato = !q(CRIT, PASS_CRIT, 'UPDATE platform.event_log SET payload=payload WHERE false').ok;
  p.critico_nao_apaga_detalhe = !q(CRIT, PASS_CRIT, 'DELETE FROM platform.gps_detail_candidate WHERE false').ok;
  p.gps_5195 = await gps5195();
  p.ok = Object.entries(p).filter(([k]) => !['limpeza_idade_s', 'gps_5195'].includes(k)).every(([, v]) => v === true);
  return p;
}

async function reverter(cl) {
  const gps = await gps5195();
  if (gps === true) return { ok: false, motivo: 'o GPS da 5195 está LIGADO: desligue antes de desfazer a retenção' };
  fs.writeFileSync(path.join(arg('estado-dir', KIT), 'PARAR'), agora());
  if (!tem('sem-tarefa')) { rodar('schtasks.exe', ['/End', '/TN', TAREFA], {}); rodar('schtasks.exe', ['/Delete', '/TN', TAREFA, '/F'], {}); }
  await new Promise(r => setTimeout(r, 3000));
  await cl.query('BEGIN');
  try {
    const n = Number((await cl.query("SELECT CASE WHEN to_regclass('platform.gps_detail_candidate') IS NULL THEN 0 ELSE (SELECT count(*) FROM platform.gps_detail_candidate) END::int AS n")).rows[0].n);
    if (n > 0 && !tem('apagar-pontos')) throw new Error(n + ' ponto(s) de até 24 h ainda guardados; rode de novo com --apagar-pontos para apagá-los junto');
    await cl.query(`REVOKE INSERT ON platform.event_log, platform.inbox, platform.audit FROM ${CRIT}`);
    await cl.query(`REVOKE SELECT ON platform.event_log, platform.inbox FROM ${CRIT}`);
    await cl.query(`REVOKE INSERT ON platform.outbox FROM ${CRIT}`);
    await cl.query(`REVOKE SELECT ON platform.outbox FROM ${CRIT}`);
    await cl.query(`GRANT SELECT (state) ON platform.outbox TO ${CRIT}`);
    await cl.query(`REVOKE UPDATE (last_session_at, last_seen_at, app_version, queue_pending_points, queue_pending_events, queue_depth_reported_at) ON identity.device FROM ${CRIT}`);
    await cl.query(`REVOKE INSERT, UPDATE ON platform.schema_migration FROM ${CRIT}`);
    await cl.query(`REVOKE USAGE ON ALL SEQUENCES IN SCHEMA platform FROM ${CRIT}`);
    await cl.query('DROP VIEW IF EXISTS platform.gps_detail_current_candidate');
    await cl.query('DROP TABLE IF EXISTS platform.gps_detail_candidate');
    await cl.query('DROP TABLE IF EXISTS platform.gps_retention_health_candidate');
    await cl.query('ALTER TABLE platform.event_log DROP CONSTRAINT IF EXISTS gps_payload_separated_candidate');
    await cl.query('DELETE FROM platform.schema_migration WHERE version=$1', [V13]);
    await cl.query(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${LIMPA}') THEN EXECUTE 'REVOKE ALL ON SCHEMA platform FROM ${LIMPA}'; EXECUTE 'REVOKE CONNECT ON DATABASE ${BANCO} FROM ${LIMPA}'; EXECUTE 'DROP ROLE ${LIMPA}'; END IF; END $$`);
    await cl.query('COMMIT');
  } catch (e) { await cl.query('ROLLBACK'); return { ok: false, motivo: e.message.slice(0, 200) }; }
  fs.rmSync(PASS_LIMPA, { force: true });
  return { ok: true, pontos_apagados: tem('apagar-pontos') };
}

(async () => {
  const modo = process.argv[2];
  if (modo === 'verificar') { const p = await verificar(false); diz(JSON.stringify(reg({ passo: 'verificar', ...p }))); process.exitCode = p.ok ? 0 : 1; return; }
  if (!['conferir', 'aplicar', 'reverter'].includes(modo)) { diz('uso: conferir | aplicar | verificar | reverter'); process.exitCode = 64; return; }
  if (modo !== 'conferir') { const g = await portao(); if (!g.ok) { diz('NADA FOI ALTERADO: ' + g.motivo); reg({ passo: modo + '_portao', ok: false, motivo: g.motivo }); process.exitCode = 2; return; } }
  const senha = await senhaOculta('Senha do dono do banco (deliveryos_owner), não aparece na tela: ');
  if (!senha) { diz('NADA FOI ALTERADO: senha vazia.'); process.exitCode = 2; return; }
  let cl;
  try { cl = await conectar(senha); } catch (e) { diz('NADA FOI ALTERADO: o banco recusou a conexão (' + String(e.code || e.message).slice(0, 80) + ').'); process.exitCode = 2; return; }
  try {
    if (modo === 'reverter') { const r = await reverter(cl); diz((r.ok ? 'DESFEITO. ' : 'NADA FOI DESFEITO: ') + JSON.stringify(r)); reg({ passo: 'reverter', ...r }); process.exitCode = r.ok ? 0 : 1; return; }
    const cf = await conferir(cl);
    diz('Conferência: ' + (cf.ok ? 'OK' : 'RECUSADA') + ' ' + JSON.stringify(cf));
    reg({ passo: 'conferir', ok: cf.ok, falhas: cf.falhas, ja_aplicada: cf.ja_aplicada });
    if (modo === 'conferir' || !cf.ok) { process.exitCode = cf.ok ? 0 : 1; return; }
    let bk = null, mg = { ok: true, ja_aplicada: true };
    if (!cf.ja_aplicada) {
      diz('Backup...'); bk = backup(senha); reg({ passo: 'backup', ...bk });
      if (!bk.ok) { diz('NADA FOI ALTERADO: backup não verificado ' + JSON.stringify(bk)); process.exitCode = 1; return; }
      diz('Backup verificado: ' + bk.arquivo + ' (' + bk.bytes + ' bytes, sha ' + bk.sha256.slice(0, 16) + ')');
      await cl.end(); cl = null;
      diz('Migration 0013 pelo executor oficial...'); mg = migrar(senha); reg({ passo: 'migrate', ...mg });
      if (!mg.ok) { diz('A 0013 NÃO foi aplicada (cada migration roda em transação própria): ' + JSON.stringify(mg)); process.exitCode = 1; return; }
      cl = await conectar(senha);
    }
    const senhaLimpeza = c.randomBytes(24).toString('hex');
    await cl.query('BEGIN');
    try {
      await cl.query(SQL_CRITICO);
      await cl.query(sqlLimpeza(verificadorScram(senhaLimpeza)));
      await cl.query(SQL_PROVA);
      await cl.query('COMMIT');
    } catch (e) { await cl.query('ROLLBACK'); diz('Concessões NÃO aplicadas (transação desfeita): ' + e.message.slice(0, 200)); reg({ passo: 'concessoes', ok: false, erro: e.message.slice(0, 200) }); process.exitCode = 1; return; }
    const acl = escreverPgpass(senhaLimpeza);
    reg({ passo: 'concessoes', ok: true, pgpass_restrito: acl });
    fs.rmSync(path.join(arg('estado-dir', KIT), 'PARAR'), { force: true });
    if (tem('sem-tarefa')) { diz('Concessões aplicadas. Tarefa não registrada (--sem-tarefa).'); return; }
    const t = registrarTarefa(); reg({ passo: 'tarefa', ...t });
    diz('Limpeza automática: tarefa ' + (t.criada ? 'criada' : 'NÃO criada') + ', ' + (t.iniciada ? 'iniciada' : 'NÃO iniciada') + '. Provando...');
    const p = await verificar(true); reg({ passo: 'prova', ...p });
    diz(p.ok ? 'PRONTO. Retenção de 24 h ativa e provada; o crítico já pode gravar GPS quando o GPS da 5195 for ligado.' : 'ATENÇÃO, prova incompleta: ' + JSON.stringify(p));
    process.exitCode = p.ok ? 0 : 1;
  } finally { if (cl) await cl.end().catch(() => { }); }
})().catch(e => { diz('ERRO: ' + String(e.message || e).slice(0, 200)); process.exitCode = 1; });
