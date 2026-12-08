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
rl.question(p,(r)=>{rl.close();fs.writeFileSync(${JSON.stringify(path.join(T, 'recebido'))},process.argv.slice(2).join(' ')+':'+r);console.log('KIT_FALSO_OK');});`);
const senha = c.randomBytes(32).toString('hex');
const lab = (nome, conteudo) => { const d = path.join(T, 'raiz', nome); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'private-local.json'), conteudo); };
const rodar = (modo, ...mais) => { try { fs.unlinkSync(path.join(T, 'recebido')); } catch { } const r = cp.spawnSync(process.execPath, [W, modo, ...mais, '--raiz', path.join(T, 'raiz'), '--kit', kit, '--cofre-mod', path.join(T, 'cofre', 'cofre-dono.cjs')], { encoding: 'utf8' }); return { st: r.status, out: r.stdout + r.stderr, rec: fs.existsSync(path.join(T, 'recebido')) ? fs.readFileSync(path.join(T, 'recebido'), 'utf8') : null }; };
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
  r = rodar('destruir');
  p('modo fora de conferir/aplicar/reverter: recusa', r.st === 2 && r.rec === null);
  r = rodar('reverter', '--apagar-pontos');
  p('reverter: repassa só --apagar-pontos', r.st === 0 && r.rec === 'reverter --apagar-pontos:' + senha);
  r = rodar('aplicar', '--apagar-pontos');
  p('aplicar nunca repassa --apagar-pontos', r.st === 0 && r.rec === 'aplicar:' + senha);
  lab('outra-copia', JSON.stringify({ admin: senha }));
  r = rodar('aplicar');
  p('dois arquivos do laboratório: recusa (ambíguo), kit não roda', r.st === 2 && r.rec === null);
  const doCofre = c.randomBytes(32).toString('hex');
  fs.mkdirSync(path.join(T, 'cofre'), { recursive: true });
  fs.writeFileSync(path.join(T, 'cofre', 'cofre-dono.cjs'), `module.exports={lerDono:()=>${JSON.stringify(doCofre)}};`);
  r = rodar('conferir');
  p('cofre DPAPI existe: vem dele, mesmo com o laboratório ambíguo, e não aparece', r.st === 0 && r.rec === 'conferir:' + doCofre && !r.out.includes(doCofre) && r.out.includes('cofre DPAPI'));
  fs.writeFileSync(path.join(T, 'cofre', 'cofre-dono.cjs'), `module.exports={lerDono:()=>{throw Error('DPAPI indisponível')}};`);
  r = rodar('aplicar');
  p('cofre que não abre: recusa, kit não roda (não cai para outro lugar)', r.st === 2 && r.rec === null);
} finally { fs.rmSync(T, { recursive: true, force: true }); }
console.log(ok === n ? `APROVADO ${ok}/${n}` : `REPROVADO ${ok}/${n}`);
process.exitCode = ok === n ? 0 : 1;
