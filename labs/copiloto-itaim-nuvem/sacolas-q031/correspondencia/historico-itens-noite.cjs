'use strict';
// EXTRAÇÃO NOTURNA, SÓ LEITURA, do histórico do leitor de comandas (eventos estáveis em reader-events-v1) para validar a
// cobertura das sacolas em outros dias. Uma execução, oculta, em 07/12 entre 01h30 e 03h00 SP, só com a loja fechada.
// Lê devagar (lotes de 200 arquivos com pausa), nunca escreve em ProgramData. Saída: SÓ dia, hash curto do pedido,
// [código da árvore, código do produto, quantidade]. Nada de observação, comanda, cliente ou endereço.
// Para cada pedido fica a ÚLTIMA versão estável (maior observed_at).
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto');
const A = __dirname, EV = 'C:\\ProgramData\\TataComandaReader\\state\\reader-events-v1';
const OUT = path.join(A, 'HISTORICO_ITENS.json'), LOG = path.join(A, 'historico-itens.log');
const log = x => fs.appendFileSync(LOG, new Date().toISOString() + ' ' + x + '\n');
const sp = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); const g = t => f.find(x => x.type === t).value; return { dia: g('year') + '-' + g('month') + '-' + g('day'), hm: Number(g('hour') + g('minute')) }; };
const escuta = p => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: p }); s.setTimeout(1500); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.on('timeout', () => { s.destroy(); r(false); }); });
const dorme = ms => new Promise(r => setTimeout(r, ms));
const DIA = process.env.HIST_DIA || '2026-12-07', INI = Number(process.env.HIST_INI || 130), FIM = Number(process.env.HIST_FIM || 300);

(async () => {
  log('inicio pid ' + process.pid + ' ' + JSON.stringify(sp()));
  while (!(sp().dia === DIA && sp().hm >= INI) && sp().dia <= DIA) await dorme(30000);
  const s = sp(); if (s.dia !== DIA || s.hm > FIM) return log('fora da janela: nada feito ' + JSON.stringify(s));
  if (await escuta(5298)) return log('5298 escutando: loja não fechada, nada feito');
  const nomes = fs.readdirSync(EV).filter(n => n.endsWith('.json'));
  const pedidos = new Map(); let lidos = 0, ilegiveis = 0, sem_itens = 0;
  for (let i = 0; i < nomes.length; i++) {
    if (sp().hm > FIM) { log('passou do fim da janela: parado em ' + i); break; }
    try {
      const e = JSON.parse(fs.readFileSync(path.join(EV, nomes[i]), 'utf8').replace(/^\uFEFF/, ''));
      const o = e.order; lidos++;
      if (!o || !Array.isArray(o.items)) { sem_itens++; continue; }
      const k = crypto.createHash('sha256').update(String(e.order_key)).digest('hex').slice(0, 16);
      const quando = Date.parse(e.observed_at) || 0, ant = pedidos.get(k);
      if (!ant || quando > ant.quando)
        pedidos.set(k, { quando, dia: String(o.DTHRABERMESA).slice(0, 10), canal: String(o.IDORGCMDVENDA || '').slice(0, 7),
          itens: o.items.map(it => [it.CDARVPROD ?? null, it.CDPRODUTO ?? null, it.QTPRODCOMVEN ?? null]) });
    } catch { ilegiveis++; }
    if (i % 200 === 199) await dorme(150);
  }
  const dias = {};
  for (const [k, p] of pedidos) { (dias[p.dia] ??= []).push({ k, canal: p.canal, itens: p.itens }); }
  fs.writeFileSync(OUT, JSON.stringify({ schema: 'deliveryos-historico-itens@1', gerado_em: new Date().toISOString(), arquivos: nomes.length,
    lidos, ilegiveis, sem_itens, pedidos: pedidos.size, dias }));
  log('fim pedidos=' + pedidos.size + ' dias=' + Object.keys(dias).length + ' ilegiveis=' + ilegiveis);
})().catch(e => log('ERRO ' + e.message));
