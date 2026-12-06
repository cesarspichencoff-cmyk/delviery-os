'use strict';
// ATIVAÇÃO do Pronto automático e do aviso de sacolas na 5397 (decisão do César, 06/12, missão final): sem os 3 Prontos
// e 1 aviso supervisionados, sem espera de 24 h. Ficam as proteções ESSENCIAIS:
//   · loja: antes de qualquer clique, o robô lê a loja da sessão do Gestor (localStorage, mesma aba) e exige exatamente
//     uma loja batendo em TODOS os campos do pino ITAIM da Q-032 — senão `identidade_divergente`, nada é clicado;
//   · pedido: o detalhe aberto tem de ser o idInterno esperado (já existia, antes e depois do clique);
//   · duplicidade: chave por pedido+tipo no livro (já existia); janela de cancelamento de 6 s (já existia);
//   · liga/desliga: prontoAutomatico / avisoAutomatico em config.json (lido a cada ação);
//   · suspensão automática POR TIPO: um INCERTO aberto, ou um automático com identidade divergente, nas últimas 24 h,
//     suspende só aquela automação até a revisão humana ("Já está feito" / "Não foi feito") que já existe na tela.
// Também corrige dois defeitos que impediam o automático de existir: a tela mandava `completo` para o AVISO (o núcleo
// exige `montagem`) e o núcleo era criado sem validador de recibo (padrão: recusa tudo).
//   node ativar-automacoes.cjs conferir | aplicar [--dir <cópia>] | reverter
// `aplicar` NÃO reinicia: a 5397 lê os .cjs na partida (o reinício é do orquestrador, loja fechada, R84 IDLE).
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process');
const PROD = 'C:\\Users\\Tata\\DeliveryOS-ReaderV3-Preflight\\Ensaio-Copiloto-d5282034';
const arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; };
const D = arg('dir') || PROD, BK = arg('dir') ? path.join(D, '_ativ-rollback') : path.join(__dirname, 'ativacao-rollback'), LOG = path.join(__dirname, 'ativar-automacoes.log');
const sha = b => crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
const log = x => { const l = new Date().toISOString() + ' ' + x; fs.appendFileSync(LOG, l + '\n'); console.log(l); };
const ORIG = { 'robo-gestor.cjs': '3011623DEE6D5838', 'nucleo-acoes-itaim.cjs': 'D77A6CF60EF167C7' };
const CFG = path.join(D, '_arquivo', 'acoes-itaim', 'config.json');
const ARQS = ['robo-gestor.cjs', 'nucleo-acoes-itaim.cjs', 'nucleo-http-itaim.cjs', 'nucleo-tela-itaim.js'];
function trocar(s, de, para, rot) { const n = s.split(de).length - 1; if (n !== 1) throw Error('ANCORA_' + rot + '_' + n); return s.replace(de, () => para); }

const PINO = "{id:'039ed60c-0ea5-4660-900a-265a720d7869',short:'53069',rua:'rua joao cachoeira',numero:'278',cep:'04535000'}";
const LOJA = `// 06/12 (missão final): vínculo loja↔pedido PROVADO EM CADA AÇÃO. Os pedidos lidos do Gestor não trazem a loja
// (0/89 medidos); o pedido só abre dentro da sessão, então a sessão ter exatamente UMA loja, e ela ser o Itaim em todos
// os campos do pino da Q-032, prende o pedido à loja. Qualquer divergência: nada é clicado.
const PINO_LOJA=${PINO};
const EXPR_LOJA="(()=>{let ids=null;try{ids=JSON.parse(localStorage.getItem('restaurantIds')||'null')}catch{}const r=Array.isArray(ids)&&ids.length===1?(()=>{try{return JSON.parse(localStorage.getItem('restaurant/'+ids[0])||'null')}catch{return null}})():null;return {n:Array.isArray(ids)?ids.length:-1,ids0:Array.isArray(ids)?String(ids[0]||''):'',id:r&&r.id||null,short:r&&r.shortId!=null?String(r.shortId):null,rua:r&&r.address&&r.address.streetName||null,numero:r&&r.address&&r.address.streetNumber!=null?String(r.address.streetNumber):null,cep:r&&r.address&&r.address.postalCode||null}})()";
const lojaItaim=l=>{const n=s=>String(s??'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').trim().toLowerCase(),d=s=>String(s??'').replace(/\\D/g,'');return !!l&&l.n===1&&n(l.ids0)===PINO_LOJA.id&&n(l.id)===PINO_LOJA.id&&String(l.short)===PINO_LOJA.short&&n(l.rua)===PINO_LOJA.rua&&d(l.numero)===PINO_LOJA.numero&&d(l.cep)===PINO_LOJA.cep};
exports.lojaItaim=lojaItaim;
async function executarR82(tipo,cod,n,esperado){`;

function patchRobo(s) {
  s = trocar(s, 'async function executarR82(tipo,cod,n,esperado){', LOJA, 'ROBO_FUNC');
  return trocar(s, "  page=tabs[0];\n", "  page=tabs[0];\n  {let loja=null;try{loja=await page.evaluate(EXPR_LOJA)}catch{}if(!lojaItaim(loja))return {resultado:'identidade_divergente',texto:'Loja da sessão do Gestor não comprovada como Itaim: nada feito.'};}\n", 'ROBO_LOJA');
}
function patchNucleo(s) {
  s = trocar(s, "    const incertos = xs.filter(r => r.estado === 'INCERTO' && Date.parse(r.em) > desde).length;\n",
    "    const incertos = xs.filter(r => r.estado === 'INCERTO' && Date.parse(r.em) > desde).length;\n" +
    "    // 06/12 (César, missão final): sem os 3 Prontos/1 aviso supervisionados. Proteção essencial POR TIPO: INCERTO aberto\n" +
    "    // ou automático com identidade divergente nas últimas 24 h suspende só aquela automação até a revisão humana.\n" +
    "    const travaTipo = t => xs.some(r => r.tipo === t && Date.parse(r.em) > desde && (r.estado === 'INCERTO' || (r.origem === 'AUTO' && /identidade|loja/.test(String(r.motivo || '') + ' ' + String(r.robo || '')))));\n" +
    "    const dispensa = cfg().dispensaEvidenciaSupervisionada === true;\n", 'NUC_INCERTOS');
  return trocar(s, "      suficiente: { pronto: prontos >= 3 && incertos === 0, aviso: prontos >= 3 && avisos >= 1 && incertos === 0 } };",
    "      suspensas: { pronto: travaTipo('PRONTO'), aviso: travaTipo('AVISO') }, dispensaSupervisionada: dispensa,\n" +
    "      suficiente: { pronto: (dispensa || (prontos >= 3 && incertos === 0)) && !travaTipo('PRONTO'), aviso: (dispensa || (prontos >= 3 && avisos >= 1 && incertos === 0)) && !travaTipo('AVISO') } };", 'NUC_SUFICIENTE');
}
function patchHttp(s) {
  return trocar(s, 'const nucleo = N.criarNucleo({ fonte, livro, robo, config: lerConfig });',
    "// 06/12: o recibo da conferência é o estado da bancada que a própria tela (mesma origem) envia; aviso só com 2+ sacolas.\nconst nucleo = N.criarNucleo({ fonte, livro, robo, config: lerConfig, validarRecibo: ({ tipo, n }) => tipo === 'PRONTO' || (Number.isInteger(n) && n >= 2) });", 'HTTP_RECIBO');
}
function patchTela(s) {
  return trocar(s, "const r = await post('/nucleo/auto', { tipo, codigo, conferencia: { completo: true, volumes } });",
    "const r = await post('/nucleo/auto', { tipo, codigo, conferencia: { completo: tipo === 'PRONTO', montagem: tipo === 'AVISO', volumes } });", 'TELA_AVISO');
}
const PATCH = { 'robo-gestor.cjs': patchRobo, 'nucleo-acoes-itaim.cjs': patchNucleo, 'nucleo-http-itaim.cjs': patchHttp, 'nucleo-tela-itaim.js': patchTela };

function aplicar() {
  for (const [f, p] of Object.entries(ORIG)) { const h = sha(fs.readFileSync(path.join(D, f))); if (!h.startsWith(p)) throw Error('BASE_DIFERENTE ' + f + ' ' + h.slice(0, 16)); }
  const bk = path.join(BK, new Date().toISOString().replace(/[:.]/g, '-')); fs.mkdirSync(bk, { recursive: true });
  const manif = {};
  for (const f of [...ARQS, CFG]) { const o = path.isAbsolute(f) ? f : path.join(D, f), b = fs.readFileSync(o); fs.writeFileSync(path.join(bk, path.basename(o)), b); manif[o] = sha(b); }
  fs.writeFileSync(path.join(bk, 'MANIFESTO.json'), JSON.stringify(manif, null, 1));
  const novos = {};
  for (const f of ARQS) { const o = path.join(D, f), b = fs.readFileSync(o), crlf = b.includes('\r\n'); let s = b.toString('utf8').replace(/\r\n/g, '\n'); s = PATCH[f](s); novos[f] = crlf ? s.replace(/\n/g, '\r\n') : s; }
  const tmpDe = f => path.join(D, f.replace(/(\.c?js)$/, '.ativ-tmp$1'));
  for (const [f, s] of Object.entries(novos)) { const tmp = tmpDe(f); fs.writeFileSync(tmp, s); if (f.endsWith('.cjs')) { const r = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8', windowsHide: true }); if (r.status !== 0) { fs.rmSync(tmp); throw Error('SINTAXE ' + f + ' ' + (r.stderr || '').slice(0, 200)); } } }
  for (const f of Object.keys(novos)) fs.renameSync(tmpDe(f), path.join(D, f));
  const c = JSON.parse(fs.readFileSync(CFG, 'utf8'));
  Object.assign(c, { unidade: 'ITAIM', vinculoVerificado: true, prontoAutomatico: true, avisoAutomatico: true, dispensaEvidenciaSupervisionada: true, habilitadoEm: new Date().toISOString(),
    habilitadoPor: 'cesar (missão final 06/12) via claude', vinculoModo: 'provado_por_acao_pino_q032' });
  const tmp = CFG + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(c, null, 2)); fs.renameSync(tmp, CFG);
  log('APLICADO em ' + D + ' backup ' + bk + ' ' + JSON.stringify(Object.fromEntries(ARQS.map(f => [f, sha(fs.readFileSync(path.join(D, f))).slice(0, 16)]))));
  return bk;
}
function reverter() {
  const ult = fs.readdirSync(BK).sort().pop(); if (!ult) throw Error('SEM_BACKUP');
  const m = JSON.parse(fs.readFileSync(path.join(BK, ult, 'MANIFESTO.json'), 'utf8'));
  for (const [o, h] of Object.entries(m)) { const b = fs.readFileSync(path.join(BK, ult, path.basename(o))); if (sha(b) !== h) throw Error('BACKUP_DIVERGE ' + o); fs.writeFileSync(o, b); }
  log('REVERTIDO de ' + ult);
}
const modo = process.argv[2];
if (modo === 'conferir') {
  const out = {}; for (const f of ARQS) out[f] = sha(fs.readFileSync(path.join(D, f))).slice(0, 16);
  const c = JSON.parse(fs.readFileSync(CFG, 'utf8')); out.config = { vinculoVerificado: c.vinculoVerificado, prontoAutomatico: c.prontoAutomatico, avisoAutomatico: c.avisoAutomatico, dispensa: c.dispensaEvidenciaSupervisionada === true };
  console.log(JSON.stringify(out));
} else if (modo === 'aplicar') aplicar();
else if (modo === 'reverter') reverter();
else { console.error('uso: conferir | aplicar [--dir] | reverter'); process.exit(1); }
module.exports = { patchRobo, patchNucleo, patchHttp, patchTela };
