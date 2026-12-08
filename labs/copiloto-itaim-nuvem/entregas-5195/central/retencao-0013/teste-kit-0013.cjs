'use strict';
// Ensaio do kit da 0013 num cluster DESCARTÁVEL (porta 55499), restaurado do backup de 04/12 (mesmas 12 migrations do
// banco instalado). Só na janela da madrugada (04h30–05h15): não toca o banco instalado, a 5195 nem as tarefas.
// Prova: aplicar (backup + migrate oficial + concessões + prova na transação) → limpeza viva → verificar → limpeza
// parada deixa a batida vencer (o portão de gravação do crítico fica fechado) → reverter → conferir volta a 12.
// Os testes de 03/12 (gravador/leitor reais, agendador, restart) não são repetidos.
const fs = require('fs'), path = require('path'), c = require('crypto'), cp = require('child_process');
const ROOT = 'C:\\Users\\Tata\\DeliveryOS-Ensaio', BIN = path.join(ROOT, 'postgres16', 'bin'), KIT = __dirname;
const DUMP = path.join(ROOT, 'backup-pre-ativacao-itaim-20261204', 'itaim-pre-ativacao.dump');
const PORTA = '55499', BANCO = 'deliveryos_itaim_operacional_stage';
const T = path.join(ROOT, 'teste-kit-0013-' + Date.now()), DADOS = path.join(T, 'dados');
const OUT = path.join(KIT, 'RESULTADO_TESTE_KIT_0013.json');
const res = { inicio: new Date().toISOString(), cluster: T, porta: PORTA, passos: [] };
const passo = (nome, ok, extra = {}) => { res.passos.push({ nome, ok, ...extra }); fs.writeFileSync(OUT, JSON.stringify(res, null, 1)); return ok; };
const run = (bin, args, env = {}, timeout = 300000) => { const r = cp.spawnSync(bin, args, { env: { ...process.env, ...env }, windowsHide: true, encoding: 'utf8', timeout }); return { c: r.status, o: (r.stdout || '').trim(), e: (r.stderr || '').trim() }; };
const hm = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); return Number(f.find(x => x.type === 'hour').value + f.find(x => x.type === 'minute').value); };
const dorme = ms => new Promise(r => setTimeout(r, ms));
const pw = () => c.randomBytes(18).toString('hex');
(async () => {
  if (!process.argv.includes('--fora-da-janela') && !(hm() >= 430 && hm() < 515)) { console.log(JSON.stringify({ estado: 'NAO_INICIADO', motivo: 'fora da janela 04h30–05h15' })); process.exitCode = 2; return; }
  const SUPER = pw(), DONO = pw(), CRIT = pw();
  fs.mkdirSync(T, { recursive: true });
  const pwf = path.join(T, 'super.pw'); fs.writeFileSync(pwf, SUPER);
  let ligado = false, runner = null;
  try {
    let r = run(path.join(BIN, 'initdb.exe'), ['-D', DADOS, '-U', 'kit_super', '--auth=scram-sha-256', '--pwfile=' + pwf, '-E', 'UTF8', '--no-locale']);
    fs.rmSync(pwf);
    if (!passo('initdb', r.c === 0, { e: r.e.slice(-200) })) return;
    r = run(path.join(BIN, 'pg_ctl.exe'), ['-D', DADOS, '-o', `-p ${PORTA} -c listen_addresses=127.0.0.1`, '-l', path.join(T, 'pg.log'), '-w', 'start'], {}, 60000);
    ligado = r.c === 0; if (!passo('start', ligado)) return;
    const su = (sql, db = 'postgres') => run(path.join(BIN, 'psql.exe'), ['-h', '127.0.0.1', '-p', PORTA, '-U', 'kit_super', '-d', db, '-v', 'ON_ERROR_STOP=1', '-A', '-t', '-c', sql], { PGPASSWORD: SUPER }, 60000);
    const papeis = ['deliveryos_async', 'deliveryos_critical', 'deliveryos_entregas_pilot', 'deliveryos_itaim_dispatch', 'deliveryos_itaim_intake', 'deliveryos_source_ingest'];
    r = su(`CREATE ROLE deliveryos_owner SUPERUSER CREATEROLE LOGIN PASSWORD '${DONO}'; CREATE ROLE deliveryos_itaim_critical LOGIN PASSWORD '${CRIT}'; ` + papeis.map(p => `CREATE ROLE ${p} NOLOGIN;`).join(' '));
    if (!passo('papeis', r.c === 0, { e: r.e.slice(-200) })) return;
    r = su(`CREATE DATABASE ${BANCO} OWNER deliveryos_owner`);
    if (!passo('banco', r.c === 0, { e: r.e.slice(-200) })) return;
    r = run(path.join(BIN, 'pg_restore.exe'), ['-h', '127.0.0.1', '-p', PORTA, '-U', 'kit_super', '-d', BANCO, DUMP], { PGPASSWORD: SUPER }, 600000);
    const led = su("SELECT count(*) FROM platform.schema_migration WHERE version NOT LIKE 'probe:%'", BANCO);
    if (!passo('restaura_04_12', led.o === '12', { codigo: r.c, avisos: r.e.split('\n').filter(l => /error|erro/i.test(l)).slice(0, 4).map(l => l.slice(0, 160)) })) return;
    const passCrit = path.join(T, 'critico.pgpass'); fs.writeFileSync(passCrit, `127.0.0.1:${PORTA}:${BANCO}:deliveryos_itaim_critical:${CRIT}\n`);
    const LIMPA_DIR = path.join(T, 'limpeza'), EST = path.join(T, 'estado'); fs.mkdirSync(EST);
    const comuns = ['--porta', PORTA, '--pgpass-critico', passCrit, '--pgpass-limpeza-dir', LIMPA_DIR, '--sem-tarefa', '--sem-portao', '--senha-env', 'KIT_TESTE_SENHA', '--backup-dir', path.join(T, 'bk'), '--estado-dir', EST];
    const kit = (modo, extra = []) => run(process.execPath, [path.join(KIT, 'kit-0013.cjs'), modo, ...comuns, ...extra], { KIT_TESTE_SENHA: DONO }, 300000);
    r = kit('conferir'); passo('conferir_antes', r.c === 0 && /"ja_aplicada":false/.test(r.o), { o: r.o.slice(-400) });
    r = kit('aplicar');
    const vazou = r.o.includes(DONO) || r.e.includes(DONO);
    if (!passo('aplicar', r.c === 0 && /Concessões aplicadas/.test(r.o) && !vazou, { o: r.o.replace(/[0-9a-f]{36}/g, '<x>').slice(-700), senha_no_texto: vazou })) return;
    r = kit('aplicar'); passo('aplicar_de_novo_idempotente', r.c === 0 && /Concessões aplicadas/.test(r.o) && !/Backup verificado/.test(r.o), { o: r.o.slice(-300) });
    runner = cp.spawn(process.execPath, [path.join(KIT, 'retencao-gps.cjs'), '--porta', PORTA, '--pgpass', path.join(LIMPA_DIR, 'pgpass.conf'), '--estado-dir', EST], { windowsHide: true, stdio: 'ignore' });
    await dorme(12000);
    r = kit('verificar'); let v = {}; try { v = JSON.parse(r.o.split('\n').pop()); } catch { }
    passo('verificar_com_limpeza_viva', v.ok === true, { prova: v });
    const crit = (sql) => run(path.join(BIN, 'psql.exe'), ['-h', '127.0.0.1', '-p', PORTA, '-U', 'deliveryos_itaim_critical', '-d', BANCO, '-w', '-A', '-t', '-c', sql], { PGPASSFILE: passCrit }, 15000);
    const PORTAO = "SELECT count(*) FROM platform.gps_retention_health_candidate WHERE singleton AND last_success > clock_timestamp()-interval '30 seconds' AND last_success <= clock_timestamp()";
    r = crit(PORTAO); passo('portao_aberto_com_limpeza', r.o === '1', { o: r.o });
    fs.writeFileSync(path.join(EST, 'PARAR'), 'teste');
    await dorme(40000);
    r = crit(PORTAO); passo('portao_fechado_sem_limpeza_40s', r.o === '0', { o: r.o });
    r = kit('reverter'); passo('reverter', r.c === 0 && /DESFEITO/.test(r.o), { o: r.o.slice(-300) });
    r = kit('conferir'); passo('conferir_depois_de_reverter', r.c === 0 && /"ja_aplicada":false/.test(r.o) && /"ledger":12/.test(r.o), { o: r.o.slice(-300) });
    r = crit("SELECT has_column_privilege('deliveryos_itaim_critical','platform.outbox','state','SELECT')"); passo('outbox_minima_fica', r.o === 't', { o: r.o });
  } catch (e) { passo('erro', false, { e: String(e.message).slice(0, 200) }); }
  finally {
    try { if (runner) runner.kill(); } catch { }
    if (ligado) run(path.join(BIN, 'pg_ctl.exe'), ['-D', DADOS, '-m', 'fast', '-w', 'stop'], {}, 60000);
    try { fs.rmSync(T, { recursive: true, force: true }); } catch { }
    res.fim = new Date().toISOString(); res.cluster_apagado = !fs.existsSync(T);
    res.ok = res.passos.length >= 14 && res.passos.every(p => p.ok);
    fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
    console.log(JSON.stringify({ ok: res.ok, passos: res.passos.map(p => p.nome + ':' + (p.ok ? 'ok' : 'FALHA')), cluster_apagado: res.cluster_apagado }));
  }
})();
