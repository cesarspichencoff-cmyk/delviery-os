// Junta tela + regras de conferência + estilo num arquivo só e gera o módulo da nuvem. node montar.mjs
import fs from 'node:fs'; import {createHash} from 'node:crypto'; import {execFileSync} from 'node:child_process';
const D = f => new URL('./' + f, import.meta.url), ler = f => fs.readFileSync(D(f), 'utf8');
const css = ler('tela/estilo.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '').trim();
let tela = ler('tela/tela.js'); for (const m of ['/*CASOS*/', '/*CALENDARIO*/', '/*PREVISAO*/', '/*EQUIPE*/', '/*DECIDIR*/', '/*COMANDAS*/', '/*MESES*/', '/*COMBINADO*/', '`/*ESTILO*/`']) if (tela.split(m).length !== 2) throw Error('marca ' + m);
tela = tela.replace('/*CASOS*/', () => ler('tela/casos.js').trim()).replace('/*CALENDARIO*/', () => ler('tela/calendario.js').trim()).replace('/*PREVISAO*/', () => ler('tela/previsao.js').trim()).replace('/*EQUIPE*/', () => ler('tela/equipe.js').trim()).replace('/*DECIDIR*/', () => ler('tela/decidir.js').trim()).replace('/*COMANDAS*/', () => ler('tela/comandas.js').trim()).replace('/*MESES*/', () => ler('tela/meses.js').trim()).replace('/*COMBINADO*/', () => ler('tela/combinado.js').trim()).replace('`/*ESTILO*/`', () => JSON.stringify(css));
fs.mkdirSync(D('pronto'), {recursive: true});
fs.writeFileSync(D('pronto/salao-reader-0101.js'), tela);
const nuvem = ler('nuvem/salao-gestao-0101.mjs');
fs.writeFileSync(D('pronto/salao-gestao-0101.js'), nuvem + '\nexport const TELA_0101 = ' + JSON.stringify(tela) + ';\n');
for (const f of ['pronto/salao-reader-0101.js', 'pronto/salao-gestao-0101.js']) {fs.copyFileSync(D(f), D(f.replace('.js', '.check.mjs'))); execFileSync(process.execPath, ['--check', D(f.replace('.js', '.check.mjs')).pathname]); fs.rmSync(D(f.replace('.js', '.check.mjs'))); console.log(f, fs.statSync(D(f)).size, createHash('sha256').update(fs.readFileSync(D(f))).digest('hex').slice(0, 16));}
// --min: a mesma coisa, enxuta, para publicar. O código legível continua sendo a fonte. Precisa do esbuild (ESBUILD=caminho, se não estiver no PATH).
if (process.argv.includes('--min')) {
  const eb = (e, s) => execFileSync(process.env.ESBUILD ?? 'esbuild', [e, '--minify', '--format=esm', '--target=es2020', '--charset=utf8', '--outfile=' + s], {stdio: ['ignore', 'ignore', 'pipe']});
  fs.mkdirSync(D('pronto/min'), {recursive: true}); eb(D('pronto/salao-reader-0101.js').pathname, D('pronto/min/tela.js').pathname);
  eb(D('nuvem/salao-gestao-0101.mjs').pathname, D('pronto/min/salao-gestao-0101.js').pathname);
  for (const f of ['tela.js', 'salao-gestao-0101.js']) {const b = fs.readFileSync(D('pronto/min/' + f)); console.log('enxuto', f, b.length, createHash('sha256').update(b).digest('hex'));}
  if (process.argv.includes('--usar')) fs.writeFileSync(D('pronto/salao-gestao-0101.js'), nuvem + '\nexport const TELA_0101 = ' + JSON.stringify(ler('pronto/min/tela.js')) + ';\n');
}
