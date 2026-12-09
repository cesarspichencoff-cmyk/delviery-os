'use strict';
// Q-045 (D137): exceção estreita na trava de perfis do lançador da 5195. Roda NO CAIXA.
// O lançador oficial (abrir-entregas-itaim.cjs) recusa config com mais de 4 perfis (P3, D132). A exceção aceita exatamente
// UMA conta a mais, a da ponte, na 5ª posição: actor_id 'ponte-nuvem', papel 'operador_expedicao', chaves exatamente
// actor_id/label/role/token, código base64url de 43 diferente dos outros. Os 4 primeiros perfis seguem a regra da P3 sem
// mudar uma letra; com 2, 3 ou 4 perfis o resultado é idêntico ao de antes (teste-trava-q045.cjs prova caso a caso).
// Também trava o `desligar` do GPS (ativacao-gps.cjs) enquanto a conta existir: ele devolve o lançador de antes desta
// exceção e a 5195 não voltaria. Nada reinicia aqui: o lançador só é lido na próxima partida da 5195.
//   node trava-ponte-q045.cjs --ensaio | --instalar | --desfazer
// Nunca imprime conteúdo de arquivo nem código; da config só lê se a conta da ponte existe.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const SVC = process.env.SVC_5195 || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-dispatch-service-20261204';
const GPS = process.env.ATIVACAO_GPS || 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612\\central\\gps-ativacao\\ativacao-gps.cjs';
const L = path.join(SVC, 'abrir-entregas-itaim.cjs'), CFG = path.join(SVC, 'console-operacional.json');
const REG = path.join(__dirname, 'trava-q045.jsonl');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// Lançador e ferramenta do GPS medidos no caixa em 09/12/2026 00h58 (GPS ligado, 4 perfis).
const LANC_ANTES = '64ac5f010a658adbf9811b05dc87d0f6a27c0e5f0d9553682269e4d21152c450';
const GPS_ANTES = '916c63ce34ed65ae874bd3d8034a823fcdc7266be17ea96d0ac52f4304ac04e1';

// Trecho da P3 (r84-k/instalar-perfis-noite.cjs, 07/12), byte a byte.
const DE = "(cfg.users.length<2||cfg.users.length>4||cfg.users.slice(2).some(u=>!['gerente','lider_delivery'].includes(u.role)||!/^[a-z0-9][a-z0-9-]{2,40}$/.test(String(u.actor_id))||typeof u.token!=='string'||u.token.length!==43)||new Set(cfg.users.map(u=>u.actor_id)).size!==cfg.users.length)";
// A mesma regra, aplicada a U: os 4 primeiros quando o 5º é exatamente a ponte; senão, todos (5 sem ponte → recusa).
const PONTE = "cfg.users.length===5&&cfg.users[4].actor_id==='ponte-nuvem'&&cfg.users[4].role==='operador_expedicao'&&Object.keys(cfg.users[4]).sort().join()==='actor_id,label,role,token'&&typeof cfg.users[4].token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(cfg.users[4].token)&&cfg.users.slice(0,4).every(u=>u.token!==cfg.users[4].token)";
const PARA = "((U=>U.length<2||U.length>4||U.slice(2).some(u=>!['gerente','lider_delivery'].includes(u.role)||!/^[a-z0-9][a-z0-9-]{2,40}$/.test(String(u.actor_id))||typeof u.token!=='string'||u.token.length!==43)||new Set(cfg.users.map(u=>u.actor_id)).size!==cfg.users.length)(" + PONTE + "?cfg.users.slice(0,4):cfg.users)) /* Q-045 D137: só a conta da ponte na 5ª posição */";

const GPS_DE = 'const d = await desfazer([], true);';
const GPS_PARA = "// Q-045 (D137): o lançador original recusa a 5195 com a conta da ponte; revogue antes de desligar o GPS.\n" +
  "  ok(!(fs.existsSync(path.join(SVC, 'console-operacional.json')) && (JSON.parse(fs.readFileSync(path.join(SVC, 'console-operacional.json'), 'utf8').replace(/^\\uFEFF/, '')).users || []).some((u) => u.actor_id === 'ponte-nuvem')), 'a conta da ponte (Q-045) está na config da 5195: revogue antes (executar-q044.cjs --desfazer), senão o lançador de antes recusa a 5195');\n" +
  '  ' + GPS_DE;

const trocar = (texto, de, para, nome) => {
  const partes = texto.split(de);
  if (partes.length !== 2) throw Error(nome + ': trecho esperado aparece ' + (partes.length - 1) + ' vez(es), não 1');
  return partes[0] + para + partes[1];
};
const gerarLancador = t => trocar(t, DE, PARA, 'lançador');
const gerarGps = t => trocar(t, GPS_DE, GPS_PARA, 'ativacao-gps');
const sintaxe = (texto, nome) => {
  const tmp = path.join(require('os').tmpdir(), 'q045-' + crypto.randomBytes(4).toString('hex') + '-' + nome);
  fs.writeFileSync(tmp, texto);
  try { return cp.spawnSync(process.execPath, ['--check', tmp], { windowsHide: true, encoding: 'utf8' }).status === 0; } finally { fs.rmSync(tmp, { force: true }); }
};
const atomico = (p, texto) => { const t = p + '.q045-tmp'; fs.writeFileSync(t, texto); fs.renameSync(t, p); };
const ponteNaConfig = () => { try { return (JSON.parse(fs.readFileSync(CFG, 'utf8').replace(/^\uFEFF/, '')).users || []).some(u => u.actor_id === 'ponte-nuvem'); } catch { return null; } };
const reg = r => { const l = { em: new Date().toISOString(), ...r }; try { fs.appendFileSync(REG, JSON.stringify(l) + '\n'); } catch { } console.log(JSON.stringify(l)); return l; };

function planejar() {
  const lb = fs.readFileSync(L, 'utf8'), gb = fs.readFileSync(GPS, 'utf8');
  const s = { lancador_sha: sha(lb), gps_sha: sha(gb) };
  const lNovo = s.lancador_sha === LANC_ANTES ? gerarLancador(lb) : null, gNovo = s.gps_sha === GPS_ANTES ? gerarGps(gb) : null;
  return { lb, gb, s, lNovo, gNovo };
}

function main() {
  const modo = ['--ensaio', '--instalar', '--desfazer'].find(m => process.argv.includes(m));
  if (!modo) { console.log('uso: node trava-ponte-q045.cjs --ensaio | --instalar | --desfazer'); return 64; }
  const p = planejar();
  if (modo === '--desfazer') {
    if (ponteNaConfig() !== false) return reg({ passo: 'desfazer', estado: 'RECUSADO', motivo: 'a conta da ponte está na config (ou a config não foi lida): revogue antes' }), 2;
    const out = {};
    for (const [arq, antes] of [[L, LANC_ANTES], [GPS, GPS_ANTES]]) {
      const bk = arq + '.antes-q045';
      if (!fs.existsSync(bk)) { out[path.basename(arq)] = 'sem copia'; continue; }
      const b = fs.readFileSync(bk);
      if (sha(b) !== antes) return reg({ passo: 'desfazer', estado: 'RECUSADO', motivo: 'cópia de ' + path.basename(arq) + ' não é o original medido' }), 2;
      if (sha(fs.readFileSync(arq)) !== antes) atomico(arq, b);
      out[path.basename(arq)] = sha(fs.readFileSync(arq)) === antes ? 'original' : 'FALHOU';
    }
    return reg({ passo: 'desfazer', estado: Object.values(out).includes('FALHOU') ? 'INCOMPLETO' : 'DESFEITO', ...out }), 0;
  }
  const lPronto = p.lNovo && sintaxe(p.lNovo, 'abrir.cjs'), gPronto = p.gNovo && sintaxe(p.gNovo, 'gps.cjs');
  const lJa = p.lb.includes('Q-045 D137'), gJa = p.gb.includes('Q-045 (D137)');
  const estado = { lancador_sha_16: p.s.lancador_sha.slice(0, 16), gps_sha_16: p.s.gps_sha.slice(0, 16), lancador: lJa ? 'JA_INSTALADO' : lPronto ? 'PRONTO' : 'IMPEDIDO', gps: gJa ? 'JA_INSTALADO' : gPronto ? 'PRONTO' : 'IMPEDIDO', ponte_na_config: ponteNaConfig() };
  if (modo === '--ensaio') return reg({ passo: 'ensaio', ...estado }), (estado.lancador !== 'IMPEDIDO' && estado.gps !== 'IMPEDIDO') ? 0 : 1;
  if (estado.lancador === 'IMPEDIDO' || estado.gps === 'IMPEDIDO') return reg({ passo: 'instalar', estado: 'RECUSADO', ...estado }), 2;
  const feitos = [];
  try {
    for (const [arq, novo, original, ja] of [[L, p.lNovo, p.lb, lJa], [GPS, p.gNovo, p.gb, gJa]]) {
      if (ja) continue;
      const bk = arq + '.antes-q045';
      if (fs.existsSync(bk) && fs.readFileSync(bk, 'utf8') !== original) throw Error('já existe ' + path.basename(bk) + ' diferente do original');
      if (!fs.existsSync(bk)) fs.writeFileSync(bk, original, { flag: 'wx' });
      atomico(arq, novo); feitos.push([arq, original]);
    }
    const lFinal = fs.readFileSync(L, 'utf8'), gFinal = fs.readFileSync(GPS, 'utf8');
    if (!lFinal.includes('Q-045 D137') || !gFinal.includes('Q-045 (D137)') || !sintaxe(lFinal, 'abrir.cjs') || !sintaxe(gFinal, 'gps.cjs')) throw Error('conferência depois de gravar falhou');
    return reg({ passo: 'instalar', estado: 'INSTALADO', lancador_sha_depois: sha(lFinal), gps_sha_depois: sha(gFinal), copias: ['abrir-entregas-itaim.cjs.antes-q045', 'ativacao-gps.cjs.antes-q045'], reinicio: 'nenhum (vale na próxima partida da 5195)' }), 0;
  } catch (e) {
    for (const [arq, original] of feitos.reverse()) atomico(arq, original);
    return reg({ passo: 'instalar', estado: 'REVERTIDO', erro: String(e.message).slice(0, 200) }), 1;
  }
}

module.exports = { DE, PARA, PONTE, GPS_DE, GPS_PARA, gerarLancador, gerarGps, LANC_ANTES, GPS_ANTES };
if (require.main === module) process.exitCode = main();
