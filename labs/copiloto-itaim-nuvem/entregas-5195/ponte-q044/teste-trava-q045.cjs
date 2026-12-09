'use strict';
// Teste da exceção Q-045 contra os BYTES do lançador real (no caixa) ou de uma cópia (--lancador/--gps).
// Extrai a condição de CONFIG_INCOMPATIVEL do lançador de antes e do gerado, e roda as duas sobre configs sintéticas
// (códigos aleatórios, nenhum lido do caixa). Prova: a ÚNICA diferença de comportamento é "4 perfis + a ponte certa".
// Nunca imprime conteúdo de arquivo: só ok/FALHA.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const T = require('./trava-ponte-q045.cjs');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const LANC = arg('lancador', 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-dispatch-service-20261204\\abrir-entregas-itaim.cjs');
const GPS = arg('gps', 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612\\central\\gps-ativacao\\ativacao-gps.cjs');
let n = 0, ok = 0; const p = (nome, c) => { n++; if (c) ok++; console.log((c ? 'ok   ' : 'FALHA') + ' ' + nome); };

const antes = fs.readFileSync(LANC + (fs.existsSync(LANC + '.antes-q045') ? '.antes-q045' : ''), 'utf8');
p('lançador de antes é o medido (' + T.LANC_ANTES.slice(0, 12) + ') ou cópia local', crypto.createHash('sha256').update(antes).digest('hex') === T.LANC_ANTES || process.argv.includes('--lancador'));
const depois = T.gerarLancador(antes);
p('troca casa exatamente 1 vez e só ela muda', depois.split(T.PARA).length === 2 && depois.replace(T.PARA, T.DE) === antes);
p('mesmo número de linhas', depois.split('\n').length === antes.split('\n').length);
if (fs.readFileSync(LANC, 'utf8').includes('Q-045 D137')) p('lançador instalado = o gerado aqui, byte a byte', fs.readFileSync(LANC, 'utf8') === depois);

const condicao = texto => {
  const linha = texto.split('\n').find(l => l.includes("throw Error('CONFIG_INCOMPATIVEL')"));
  const c = linha.slice(linha.indexOf('if(') + 3, linha.lastIndexOf(")throw Error('CONFIG_INCOMPATIVEL')"));
  return (cfg, gps = true) => new Function('cfg', 'fs', 'flags', 'return (' + c + ');')(cfg, { readFileSync: () => JSON.stringify({ gps_capture_enabled: gps }) }, 'flags');
};
const recusaAntes = condicao(antes), recusaDepois = condicao(depois);

const cod = () => crypto.randomBytes(32).toString('base64url');
const u = (actor_id, role, label = 'x') => ({ actor_id, role, label, token: cod() });
const base = n => [u('atendimento', 'operador_expedicao'), u('itaim-motoboy-filho', 'motoboy_interno'), u('gerente-itaim', 'gerente'), u('lider-itaim', 'lider_delivery')].slice(0, n);
const ponte = (o = {}) => ({ actor_id: 'ponte-nuvem', role: 'operador_expedicao', label: 'Ponte da nuvem', token: cod(), ...o });
const cfg = users => ({ unit_id: 'ITAIM', source_mode: 'real', port: 5195, users });

const casos = [];
const caso = (nome, c, esperadoDepois, gps = true) => casos.push({ nome, c, esperadoDepois, gps });
caso('2 perfis', cfg(base(2)), false);
caso('3 perfis', cfg(base(3)), false);
caso('4 perfis', cfg(base(4)), false);
caso('4 + ponte certa (a D132)', cfg([...base(4), ponte()]), false);
caso('3 + ponte (na 4ª posição)', cfg([...base(3), ponte()]), true);
caso('2 + ponte (na 3ª posição)', cfg([...base(2), ponte()]), true);
caso('4 + ponte com papel gerente', cfg([...base(4), ponte({ role: 'gerente' })]), true);
caso('4 + ponte com papel dono', cfg([...base(4), ponte({ role: 'dono' })]), true);
caso('4 + ponte com chave a mais', cfg([...base(4), ponte({ extra: 1 })]), true);
caso('4 + ponte sem label', cfg([...base(4), (({ label, ...r }) => r)(ponte())]), true);
caso('4 + ponte com código de 42', cfg([...base(4), ponte({ token: cod().slice(0, 42) })]), true);
caso('4 + ponte com código de 44', cfg([...base(4), ponte({ token: cod() + 'A' })]), true);
caso('4 + ponte com caractere fora de base64url', cfg([...base(4), ponte({ token: '+' + cod().slice(1) })]), true);
caso('4 + ponte com código não-texto', cfg([...base(4), ponte({ token: 12345 })]), true);
{ const b = base(4); caso('4 + ponte com o código do atendimento', cfg([...b, ponte({ token: b[0].token })]), true); }
{ const b = base(4); caso('4 + ponte com o código do gerente', cfg([...b, ponte({ token: b[2].token })]), true); }
caso('4 + ponte com outro id', cfg([...base(4), ponte({ actor_id: 'ponte-nuvem2' })]), true);
caso('4 + gerente na 5ª posição', cfg([...base(4), u('gerente-dois', 'gerente')]), true);
caso('4 + ponte + mais um (6)', cfg([...base(4), ponte(), u('lider-dois', 'lider_delivery')]), true);
caso('4 + ponte duas vezes (6)', cfg([...base(4), ponte(), ponte()]), true);
{ const b = base(4); b[3] = { ...b[3], actor_id: 'ponte-nuvem' }; caso('id ponte-nuvem repetido entre os 4', cfg([...b, ponte()]), true); }
{ const b = base(4); b[0] = u('atendimento', 'gerente'); caso('4 + ponte, primeiro perfil não é operador', cfg([...b, ponte()]), true); }
{ const b = base(4); b[0] = u('ponte-nuvem', 'operador_expedicao'); caso('ponte no lugar do atendimento', cfg(b), true); }
{ const b = base(4); [b[0], b[1]] = [b[1], b[0]]; caso('4 + ponte, ordem dos originais trocada', cfg([...b, ponte()]), true); }
caso('4 + ponte, GPS desligado no arquivo de flags', cfg([...base(4), ponte()]), true, false);
caso('4 + ponte, unidade errada', { ...cfg([...base(4), ponte()]), unit_id: 'MOOCA' }, true);
caso('4 + ponte, modo simulado', { ...cfg([...base(4), ponte()]), source_mode: 'simulated' }, true);
caso('4 + ponte, porta errada', { ...cfg([...base(4), ponte()]), port: 5196 }, true);
caso('1 perfil', cfg(base(1)), true);

let diferencas = 0;
for (const k of casos) {
  let a, d; try { a = !!recusaAntes(k.c, k.gps); } catch { a = 'erro'; } try { d = !!recusaDepois(k.c, k.gps); } catch { d = 'erro'; }
  p(k.nome + ': depois ' + (d === true ? 'RECUSA' : d === false ? 'aceita' : 'ERRO') + ' (esperado ' + (k.esperadoDepois ? 'RECUSA' : 'aceita') + ')', d === k.esperadoDepois);
  if (a !== d) diferencas++;
  if (k.nome === '4 + ponte certa (a D132)') p('controle: o lançador de antes recusa a mesma config (reproduz a D132)', a === true);
  else p('  igual ao lançador de antes', a === d);
}
p('só 1 caso muda de comportamento', diferencas === 1);

// Trava do desligar do GPS.
const gAntes = fs.readFileSync(GPS + (fs.existsSync(GPS + '.antes-q045') ? '.antes-q045' : ''), 'utf8');
const gDepois = T.gerarGps(gAntes);
p('ativacao-gps de antes é o medido ou cópia local', crypto.createHash('sha256').update(gAntes).digest('hex') === T.GPS_ANTES || process.argv.includes('--gps'));
p('ativacao-gps: só a trava entra', gDepois.replace(T.GPS_PARA, T.GPS_DE) === gAntes);
if (fs.readFileSync(GPS, 'utf8').includes('Q-045 (D137)')) p('ativacao-gps instalado = o gerado aqui, byte a byte', fs.readFileSync(GPS, 'utf8') === gDepois);
const stmt = T.GPS_PARA.split('\n').find(l => l.trim().startsWith('ok(!('));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'q045-gps-'));
const roda = () => { try { new Function('ok', 'fs', 'path', 'SVC', stmt)((c, m) => { if (!c) throw Error(m); }, fs, path, tmp); return 'segue'; } catch (e) { return /revogue antes/.test(e.message) ? 'recusa' : 'erro'; } };
p('desligar sem config: segue como antes', roda() === 'segue');
fs.writeFileSync(path.join(tmp, 'console-operacional.json'), JSON.stringify(cfg(base(4))));
p('desligar com 4 perfis: segue como antes', roda() === 'segue');
fs.writeFileSync(path.join(tmp, 'console-operacional.json'), '\uFEFF' + JSON.stringify(cfg([...base(4), ponte()])));
p('desligar com a conta da ponte: recusa e manda revogar', roda() === 'recusa');
fs.rmSync(tmp, { recursive: true, force: true });

console.log(`\n${ok}/${n}`);
process.exitCode = ok === n ? 0 : 1;
