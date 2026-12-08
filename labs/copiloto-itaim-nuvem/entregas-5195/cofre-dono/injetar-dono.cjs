'use strict';
// Preload (node --require). As ferramentas de manutenção do laboratório (local-control migrate, pg-backup-restore,
// pg-storage-switch e as de 03–04/12) leem a senha do dono do campo `admin` de private-local.json. Depois da D125 esse
// campo não existe mais em disco: aqui ele volta só na memória deste processo, aberto do cofre DPAPI, e só quando a
// ferramenta lê exatamente esse arquivo. Nada é gravado nem impresso.
const fs = require('fs'), path = require('path'), url = require('url');
const LAB = path.resolve(process.env.COFRE_DONO_LAB || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\private-local.json').toLowerCase();
const { lerDono } = require('./cofre-dono.cjs');
let dono = null;
const caminho = (f) => { try { return path.resolve(f instanceof URL ? url.fileURLToPath(f) : String(f)).toLowerCase(); } catch { return ''; } };
const original = fs.readFileSync;
fs.readFileSync = function readFileSyncComDono(f, opcoes) {
  const r = original.apply(this, arguments);
  if ((typeof f !== 'string' && !(f instanceof URL)) || caminho(f) !== LAB) return r;
  const texto = Buffer.isBuffer(r) ? r.toString('utf8') : r;
  const j = JSON.parse(texto);
  if (j.admin !== undefined) return r;
  dono = dono || lerDono();
  const saida = JSON.stringify({ ...j, admin: dono }, null, 2);
  return Buffer.isBuffer(r) ? Buffer.from(saida) : saida;
};
