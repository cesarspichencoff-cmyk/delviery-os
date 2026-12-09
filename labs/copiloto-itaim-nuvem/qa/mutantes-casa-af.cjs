// Mutantes da camada "Hoje na casa"/Avisos (09/12-af): cada um quebra uma garantia; qa/casa-af.test.mjs tem de reprovar.
// node qa/mutantes-casa-af.cjs — copia servidor/, assets/surfaces/, assets/operacao-real.css e o teste para um temporário.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const raiz = path.join(__dirname, '..');
const S = 'servidor/casa-af.mjs', MU = 'assets/surfaces/mural-avisos.js', G = 'escalas/gerar-sql-escala.mjs';
const MUTANTES = [
  ['gerente escreve avisos sem o módulo', S, ["(q.perfil==='gerencia'&&q.mods?.has('avisos'))", "(q.perfil==='gerencia')"]],
  ['estação escreve avisos', S, ["q.perfil==='dono'||(q.perfil==='gerencia'", "q.perfil!=='gerencia'||(q.perfil==='gerencia'"]],
  ['aviso vai para todas as telas', S, ['.some(x=>lugares.includes(x))', '.length>=0']],
  ['POST sem conferir a origem', S, ["req.headers.get('Origin')!==u.origin||", '']],
  ['aviso pode ser desfeito/editado depois de retirado', S, ['OLD.retirado_em IS NOT NULL OR ', '']],
  ['aviso pode ser apagado', S, ["CREATE TRIGGER IF NOT EXISTS avisos_af_sem_apagar BEFORE DELETE ON avisos_af BEGIN SELECT RAISE(ABORT,'avisos: retire, nunca apague'); END;", '']],
  ['cardápio leva tudo o que o House tem', S, ['return dias.map(d=>Object.fromEntries(CAMPOS.map(c=>[c,texto(d?.[c])])));', 'return dias.map(d=>({...d,...Object.fromEntries(CAMPOS.map(c=>[c,texto(d?.[c])]))}));']],
  ['leitura do House pede todas as colunas', S, ["'?select=chave,dias:valor->dias,etapa:valor->>etapa,atualizado_em&espaco", "'?select=*&espaco"]],
  ['House fora do ar devolve o cache velho', S, ["if(lido.erro)valor={estado:'indisponivel',motivo:lido.erro,lido_em:t};", "if(lido.erro)valor=cache?.valor??{estado:'indisponivel',motivo:lido.erro,lido_em:t};"]],
  ['Hoje na casa sem o módulo', S, ["if(!q.mods.has('equipe'))return negado(api);", '']],
  ['conta pessoal recebe mural de estação', S, ["const lugar=['delivery','salao','sushi','bar'].includes(q.perfil)?q.perfil:null;", 'const lugar=q.perfil;']],
  ['Avaliação devolve as avaliações', S, ["valor={estado:'ok',inicio:w.period.start", "valor={estado:'ok',amostra:rv.slice(0,1),inicio:w.period.start"]],
  ['Avaliação para quem não tem o módulo', S, ["if(q.mods.has('avaliacoes'))out.avaliacao", 'out.avaliacao']],
  ['retirada não guarda quem retirou', S, ["SET retirado_em=?,retirado_por=? WHERE id=? AND retirado_em IS NULL').bind(t,ator,", "SET retirado_em=?,retirado_por=? WHERE id=? AND retirado_em IS NULL').bind(t,'sistema',"]],
  ['agendado entra antes da hora', S, ['WHERE retirado_em IS NULL AND inicio<=? AND', 'WHERE retirado_em IS NULL AND inicio>=0-? AND']],
  ['validação aceita fim no passado', S, ['if(fim!==null&&fim<=Math.max(ini,agora))', 'if(fim!==null&&fim<0)']],
  ['administração sem escape', S, ["const esc=x=>String(x??'').replace(/[&<>\"']/g", "const esc=x=>String(x??'').replace(/[&\"']/g"]],
  ['mural sem escape', MU, ["const esc=x=>String(x??'').replace(/[&<>\"']/g", "const esc=x=>String(x??'').replace(/[&\"']/g"]],
  ['mural mostra aviso vencido', MU, ['&&(a.fim==null||a.fim>agora)', '']],
  ['semana em UTC (domingo à noite vira segunda)', S, ["const ymdSP=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(ms);", "const ymdSP=ms=>new Date(ms).toISOString().slice(0,10);"]],
  // 09/12-ag: escala planejada
  ['escala pode ser apagada', S, ["CREATE TRIGGER IF NOT EXISTS escala_ag_sem_apagar BEFORE DELETE ON escala_ag BEGIN SELECT RAISE(ABORT,'escala: só importar'); END;", '']],
  ['escala aceita qualquer estado', S, ["CHECK(estado IN ('trabalha','bh_parcial','folga','extra_previsto','telefone'))", '']],
  ['escala sem escape do nome', S, ["'<li><b>'+esc(p.nome)+'</b>", "'<li><b>'+p.nome+'</b>"]],
  ['escala sem o aviso de planejada ≠ presença', S, ['Escala PLANEJADA, dos PDFs da gerência. Não é presença: aqui ninguém “chegou”.', 'Equipe de hoje.']],
  ['escala usa a importação mais antiga', S, ['i.importado_em=(SELECT MAX(j.importado_em)', 'i.importado_em=(SELECT MIN(j.importado_em)']],
  ['escala de qualquer dia', S, ["SELECT e.* FROM escala_ag e WHERE e.dia=? AND e.importacao IN", "SELECT e.* FROM escala_ag e WHERE e.dia>=? AND e.importacao IN"]],
  ['folga aparece como escalado', S, ["ls.filter(l=>l.estado==='trabalha'||l.estado==='bh_parcial')", "ls.filter(l=>l.estado!=='telefone')"]],
  ['importação sem aprovação', G, ["if (!aprovadoPor || aprovadoPor.length < 3) throw new Error('sem aprovação: aprovado_por obrigatório');", '']],
  ['importação com problemas do leitor', G, ["if (rel.problemas?.length) throw new Error('relatório com problemas: ' + rel.problemas.length);", '']],
  ['desligado é importado', G, ["else if (c.estado === 'folga')", "else"]],
];
function copiar(tmp) {
  for (const d of ['servidor', 'assets/surfaces', 'qa', 'escalas']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
  for (const f of fs.readdirSync(path.join(raiz, 'servidor'))) if (f.endsWith('.mjs')) fs.copyFileSync(path.join(raiz, 'servidor', f), path.join(tmp, 'servidor', f));
  fs.copyFileSync(path.join(raiz, MU), path.join(tmp, MU));
  fs.copyFileSync(path.join(raiz, G), path.join(tmp, G));
  fs.copyFileSync(path.join(raiz, 'assets/operacao-real.css'), path.join(tmp, 'assets/operacao-real.css'));
  fs.copyFileSync(path.join(raiz, 'qa/casa-af.test.mjs'), path.join(tmp, 'qa/casa-af.test.mjs'));
}
const roda = tmp => spawnSync(process.execPath, ['--no-warnings', path.join(tmp, 'qa/casa-af.test.mjs')], { encoding: 'utf8', timeout: 120000 });
let pegos = 0, problemas = 0;
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-casa-')); copiar(base);
const r0 = roda(base);
if (r0.status !== 0) { console.log('CONTROLE FALHOU: o teste não passa no código sem mutação\n' + (r0.stdout + r0.stderr).slice(-800)); process.exit(1); }
console.log('controle: ' + r0.stdout.trim().split('\n').pop());
for (const [nome, arq, [de, para]] of MUTANTES) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-casa-')); copiar(tmp);
  const f = path.join(tmp, arq), s = fs.readFileSync(f, 'utf8');
  if (s.split(de).length !== 2) { problemas++; console.log('MUTANTE INVÁLIDO ' + nome); continue; }
  fs.writeFileSync(f, s.replace(de, () => para));
  const r = roda(tmp), saida = (r.stdout + r.stderr);
  if (r.status !== 0) { pegos++; console.log('pego: ' + nome + ' → ' + (saida.match(/FALHA [^\n]*/)?.[0] ?? saida.trim().split('\n').pop()).slice(0, 140)); }
  else { problemas++; console.log('CEGO: ' + nome); }
  fs.rmSync(tmp, { recursive: true, force: true });
}
fs.rmSync(base, { recursive: true, force: true });
console.log((problemas ? 'REPROVADO ' : 'APROVADO ') + pegos + '/' + MUTANTES.length + ' mutantes pegos');
process.exitCode = problemas ? 1 : 0;
