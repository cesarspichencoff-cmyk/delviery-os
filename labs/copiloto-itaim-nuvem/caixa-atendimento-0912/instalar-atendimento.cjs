// Ponte do Itaim, 09/12 (Q-046, autorizada pelo César): o resumo do atendimento do chat do Gestor vai para a nuvem no
// mesmo pacote assinado do leitor. Nenhum nome, telefone, endereço, trecho ou assunto sai do caixa (ver a fonte).
//
// Acrescenta um arquivo ao lab da ponte (atendimento-source-itaim.mjs) e troca UM: bridge-consolidado-window-v124.mjs
// ganha o import e uma instrução logo depois da do resumo das viagens (mesmo limite de tamanho do pacote). Cópia do
// original ao lado (.antes-atendimento-0912). Nada mais muda: chave, agendamento, 5195, 5397, Teknisa, impressoras.
// ORDEM: o Worker da revisão 09/12-y precisa estar no ar ANTES (a 08/12-x recusa o pacote inteiro com o bloco novo).
// Para voltar o Worker para a x, desfazer esta ponte primeiro.
// Uso: node instalar-atendimento.cjs <pasta-lab> <sha256-da-ponte-de-agora> [--ensaio|--instalar|--desfazer|--conferir]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), {createHash} = require('crypto'), {spawnSync} = require('child_process');
const [dir, shaAntes, modo = '--ensaio'] = process.argv.slice(2);
if (!dir || !/^[a-f0-9]{64}$/.test(shaAntes || '') || !['--ensaio', '--instalar', '--desfazer', '--conferir'].includes(modo)) throw Error('uso: <pasta-lab> <sha256-da-ponte> [--ensaio|--instalar|--desfazer|--conferir]');
const h = b => createHash('sha256').update(b).digest('hex');
const PONTE = 'bridge-consolidado-window-v124.mjs', FONTE = 'atendimento-source-itaim.mjs', SUF = '.antes-atendimento-0912', RECIBO = 'RECIBO_ATENDIMENTO_0912.json';
const FONTE_SHA = process.env.ATENDIMENTO_FONTE_SHA || null; // fixado no pacote (pacote.json); conferido abaixo
const IMPORT_DISPATCH = /import\s*\{\s*readDispatchOverview\s*\}\s*from\s*(["'])\.\/dispatch-overview-source-itaim\.mjs\1;?/;
const ANCORA = 'o.dispatch_overview=overview';
const NOVO_IMPORT = 'import {readAtendimento} from "./atendimento-source-itaim.mjs"; // Q-046 (09/12)';
const NOVA = ';const atendimento=await readAtendimento(o.captured_at);if(atendimento&&Buffer.byteLength(canonical({...o,atendimento}))<1024*1024-2048)o.atendimento=atendimento';
const L = n => path.join(dir, n), aqui = n => path.join(__dirname, n);
const recibo = {modo, maquina: os.hostname(), em: new Date().toISOString(), checks: []}, ok = c => recibo.checks.push(c);
const salvar = () => { if (modo === '--instalar' || modo === '--desfazer') fs.writeFileSync(L(RECIBO), JSON.stringify(recibo, null, 1)); };
const atomico = (p, b) => { const tmp = p + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, b); fs.renameSync(tmp, p); };
const checar = p => { const r = spawnSync(process.execPath, ['--check', p], {encoding: 'utf8', windowsHide: true}); if (r.status !== 0) throw Error('sintaxe: ' + path.basename(p) + ': ' + (r.stderr || '').split('\n')[0]); };
function gerar(src) {
  const m = src.match(IMPORT_DISPATCH);
  if (!m || src.split(m[0]).length !== 2) throw Error('import do resumo das viagens não encontrado uma única vez');
  if (src.split(ANCORA).length !== 2) throw Error('instrução do resumo das viagens não encontrada uma única vez');
  if (/atendimento/.test(src)) throw Error('a ponte já fala de atendimento: não é a versão esperada');
  return src.replace(m[0], m[0] + '\n' + NOVO_IMPORT).replace(ANCORA, ANCORA + NOVA);
}
try {
  const fonte = fs.readFileSync(aqui(FONTE)); recibo.fonte_sha256 = h(fonte);
  if (FONTE_SHA && recibo.fonte_sha256 !== FONTE_SHA) throw Error('fonte do pacote difere da fixada');
  if (modo === '--conferir') {
    const atual = h(fs.readFileSync(L(PONTE))), inst = fs.existsSync(L(RECIBO)) ? JSON.parse(fs.readFileSync(L(RECIBO), 'utf8')) : null;
    console.log(JSON.stringify({ponte: atual, instalado: inst?.modo === '--instalar' && inst.ponte_depois === atual, antes: atual === shaAntes, fonte: fs.existsSync(L(FONTE)) ? h(fs.readFileSync(L(FONTE))) : null, copia: fs.existsSync(L(PONTE + SUF))}));
    process.exit(0);
  }
  if (modo === '--desfazer') {
    const inst = JSON.parse(fs.readFileSync(L(RECIBO), 'utf8')), atual = h(fs.readFileSync(L(PONTE))), copia = fs.readFileSync(L(PONTE + SUF));
    if (atual !== inst.ponte_depois) throw Error('a ponte mudou depois da instalação: não desfaço por cima');
    if (h(copia) !== shaAntes || inst.ponte_antes !== shaAntes) throw Error('cópia do original não confere');
    atomico(L(PONTE), copia); checar(L(PONTE)); fs.rmSync(L(FONTE), {force: true});
    recibo.ponte_depois = h(fs.readFileSync(L(PONTE))); if (recibo.ponte_depois !== shaAntes) throw Error('restauração não confere');
    ok('ponte de antes restaurada e fonte retirada'); salvar(); console.log(JSON.stringify({estado: 'DESFEITO', ponte: recibo.ponte_depois})); process.exit(0);
  }
  const src = fs.readFileSync(L(PONTE)); recibo.ponte_antes = h(src);
  if (recibo.ponte_antes !== shaAntes) throw Error('a ponte de agora não é a esperada (' + recibo.ponte_antes.slice(0, 12) + ')');
  ok('ponte de agora = a fixada');
  const nova = Buffer.from(gerar(src.toString('utf8')), 'utf8');
  // Ensaio: numa cópia do lab inteiro, sintaxe e import da fonte de verdade (sem rede: a 5397 pode estar fora).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atend-ponte-'));
  try {
    for (const n of fs.readdirSync(dir)) { const p = L(n); if (fs.statSync(p).isFile() && /\.(mjs|cjs|js|json)$/.test(n)) fs.copyFileSync(p, path.join(tmp, n)); }
    fs.writeFileSync(path.join(tmp, PONTE), nova); fs.writeFileSync(path.join(tmp, FONTE), fonte);
    checar(path.join(tmp, PONTE)); checar(path.join(tmp, FONTE));
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', 'const m=await import(process.argv[1]);const b=await m.readAtendimento(Date.now());console.log(JSON.stringify({tipo:typeof m.resumoAtendimento,bloco:b?"sim":"nenhum"}))', require('url').pathToFileURL(path.join(tmp, FONTE)).href], {encoding: 'utf8', windowsHide: true, timeout: 10000});
    if (r.status !== 0) throw Error('fonte não carrega: ' + (r.stderr || '').split('\n')[0]);
    recibo.ensaio = JSON.parse(r.stdout.trim()); ok('cópia: ponte nova com sintaxe válida; fonte carrega e lê a 5397 (' + recibo.ensaio.bloco + ')');
  } finally { fs.rmSync(tmp, {recursive: true, force: true}); }
  recibo.ponte_depois = h(nova);
  if (modo === '--ensaio') { console.log(JSON.stringify({estado: 'ENSAIO_OK', ponte_antes: recibo.ponte_antes, ponte_depois: recibo.ponte_depois, fonte: recibo.fonte_sha256, checks: recibo.checks})); process.exit(0); }
  // Instalar: cópia do original, fonte, ponte (atômico), sintaxe; falha = volta.
  if (!fs.existsSync(L(PONTE + SUF))) fs.copyFileSync(L(PONTE), L(PONTE + SUF));
  if (h(fs.readFileSync(L(PONTE + SUF))) !== shaAntes) throw Error('cópia do original não confere');
  try { atomico(L(FONTE), fonte); atomico(L(PONTE), nova); checar(L(PONTE)); checar(L(FONTE)); }
  catch (e) { atomico(L(PONTE), fs.readFileSync(L(PONTE + SUF))); fs.rmSync(L(FONTE), {force: true}); throw Error('instalação desfeita: ' + e.message); }
  if (h(fs.readFileSync(L(PONTE))) !== recibo.ponte_depois || h(fs.readFileSync(L(FONTE))) !== recibo.fonte_sha256) throw Error('gravado difere do ensaiado');
  ok('instalado: fonte + ponte, cópia do original ao lado'); salvar();
  console.log(JSON.stringify({estado: 'INSTALADO', ponte_antes: recibo.ponte_antes, ponte_depois: recibo.ponte_depois, fonte: recibo.fonte_sha256}));
} catch (e) { recibo.erro = String(e.message).slice(0, 400); console.error(JSON.stringify({estado: 'RECUSADO', erro: recibo.erro})); process.exitCode = 1; }
