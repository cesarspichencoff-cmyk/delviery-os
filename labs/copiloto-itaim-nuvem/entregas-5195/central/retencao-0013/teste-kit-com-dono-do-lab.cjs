'use strict';
// Teste do kit-com-dono-do-lab.cjs sem banco: um kit falso com o mesmo prompt oculto do kit-0013 diz o que recebeu.
// Prova: a senha certa chega ao kit, nunca aparece na saída; 0 ou 2 arquivos, formato errado → nada roda.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), c = require('crypto');
const W = path.join(__dirname, 'kit-com-dono-do-lab.cjs');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-dono-lab-'));
const kit = path.join(T, 'kit-falso.cjs');
fs.writeFileSync(kit, `const readline=require('readline');const fs=require('fs');
const p='Senha do dono do banco (deliveryos_owner), não aparece na tela: ';
const rl=readline.createInterface({input:process.stdin,output:process.stdout,terminal:true});
rl._writeToOutput=(s)=>{if(s.startsWith(p))rl.output.write(p);};
rl.question(p,(r)=>{rl.close();fs.writeFileSync(${JSON.stringify(path.join(T, 'recebido'))},process.argv[2]+':'+r);console.log('KIT_FALSO_OK');});`);
const senha = c.randomBytes(32).toString('hex');
const lab = (nome, conteudo) => { const d = path.join(T, 'raiz', nome); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'private-local.json'), conteudo); };
const rodar = (modo) => { try { fs.unlinkSync(path.join(T, 'recebido')); } catch { } const r = cp.spawnSync(process.execPath, [W, modo, '--raiz', path.join(T, 'raiz'), '--kit', kit], { encoding: 'utf8' }); return { st: r.status, out: r.stdout + r.stderr, rec: fs.existsSync(path.join(T, 'recebido')) ? fs.readFileSync(path.join(T, 'recebido'), 'utf8') : null }; };
let ok = 0, n = 0; const p = (nome, cond) => { n++; if (cond) ok++; console.log((cond ? 'ok   ' : 'FALHA') + ' ' + nome); };
try {
  let r = rodar('conferir');
  p('sem arquivo do laboratório: recusa, kit não roda', r.st === 2 && r.rec === null);
  lab('windows-local-lab', JSON.stringify({ admin: 'curta', critical: 'x' }));
  r = rodar('conferir');
  p('campo do dono fora do formato: recusa, kit não roda', r.st === 2 && r.rec === null);
  lab('windows-local-lab', JSON.stringify({ admin: senha, critical: 'x' }));
  r = rodar('conferir');
  p('conferir: a senha certa chega ao kit', r.st === 0 && r.rec === 'conferir:' + senha);
  p('conferir: a senha não aparece na saída', !r.out.includes(senha) && r.out.includes('valor não exibido'));
  r = rodar('aplicar');
  p('aplicar: a senha certa chega ao kit e não aparece', r.st === 0 && r.rec === 'aplicar:' + senha && !r.out.includes(senha));
  r = rodar('reverter');
  p('modo fora de conferir/aplicar: recusa', r.st === 2 && r.rec === null);
  lab('outra-copia', JSON.stringify({ admin: senha }));
  r = rodar('aplicar');
  p('dois arquivos do laboratório: recusa (ambíguo), kit não roda', r.st === 2 && r.rec === null);
} finally { fs.rmSync(T, { recursive: true, force: true }); }
console.log(ok === n ? `APROVADO ${ok}/${n}` : `REPROVADO ${ok}/${n}`);
process.exitCode = ok === n ? 0 : 1;
