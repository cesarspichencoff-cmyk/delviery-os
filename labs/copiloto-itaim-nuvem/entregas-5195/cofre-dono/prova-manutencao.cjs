'use strict';
// Prova de manutenção pós-D125: lê o arquivo do laboratório como as ferramentas leem e entra como dono (só leitura).
// Sem a injeção, o campo não existe; com `node com-dono.cjs prova-manutencao.cjs`, entra. Só booleanos.
const fs = require('fs'), path = require('path');
const ROOT = 'C:\Users\Tata\DeliveryOS-Ensaio';
const s = JSON.parse(fs.readFileSync(path.join(ROOT, 'private-local.json')));
const pg = require(path.join(ROOT, 'dispatch-intake-candidate-20261203', 'node_modules', 'pg'));
(async () => {
  if (typeof s.admin !== 'string') { console.log(JSON.stringify({ campo_dono_visivel: false, demais: Object.keys(s).length })); return; }
  const cl = new pg.Client({ host: '127.0.0.1', port: 55436, database: 'deliveryos_itaim_operacional_stage', user: 'deliveryos_owner', password: s.admin, ssl: false, connectionTimeoutMillis: 5000, application_name: 'prova-manutencao' });
  await cl.connect();
  const r = (await cl.query("SELECT current_user u, (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) su, pg_is_in_recovery() rec, (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()) con")).rows[0];
  await cl.end();
  console.log(JSON.stringify({ campo_dono_visivel: true, dono_entra: r.u === 'deliveryos_owner' && r.su === true, em_recuperacao: r.rec, conexoes: Number(r.con) }));
})().catch((e) => { console.log('FALHOU ' + String(e.message).slice(0, 80)); process.exitCode = 1; });
