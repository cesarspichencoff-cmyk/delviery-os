'use strict';
// Teste da ativação do GPS (D125) no caixa, sem processo nenhum: cópias dos dois originais reais num diretório
// temporário, as regras de termo instaladas (term.js do candidato) e o DPAPI real. Nada do caminho vivo é tocado.
// Nunca imprime conteúdo de arquivo nem segredo: só ok/FALHA.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const REAL = 'C:\\Users\\Tata\\DeliveryOS-Ensaio';
const SVC_REAL = path.join(REAL, 'itaim-dispatch-service-20261204');
const CAND = path.join(REAL, 'dispatch-intake-candidate-20261203');
const W = path.join(__dirname, 'ativacao-gps.cjs');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'gps-ativacao-'));
const SVC = path.join(T, 'itaim-dispatch-service-20261204');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const term = require(path.join(CAND, 'dist', 'src', 'entregas', 'consent', 'term.js'));
const saidas = [];
let ok = 0, n = 0; const p = (nome, c) => { n++; if (c) ok++; console.log((c ? 'ok   ' : 'FALHA') + ' ' + nome); };
const respostas = (o) => { const f = path.join(T, 'r-' + crypto.randomBytes(4).toString('hex') + '.json'); fs.writeFileSync(f, JSON.stringify({ controlador: { legal_name: 'TATA SUSHI COMERCIO DE ALIMENTOS LTDA', cnpj: '23.894.533/0001-60', contact_channel: 'telefone (11) 3078-2006', contact_owner: 'Gerência do TATÁ Itaim' }, historico_dias: 1825, confirmacoes: ['canal atendido e orientado'], final: 'LIGAR GPS', ...o }), 'utf8'); return f; };
const rodar = (modo, ...mais) => { const r = cp.spawnSync(process.execPath, [W, modo, '--raiz', T, '--ensaio', '--registro-dir', T, ...mais], { encoding: 'utf8', windowsHide: true }); const o = r.stdout + r.stderr; saidas.push(o); return { st: r.status, o }; };
const NOITE = '2026-12-09T05:30:00Z', DIA = '2026-12-08T18:00:00Z', SALAO = '2026-12-09T08:20:00Z';
const ARQS = ['abrir-entregas-itaim.cjs', 'recuperar-entregas-itaim.cjs'];
const originais = () => ARQS.every((a) => sha(path.join(SVC, a)) === sha(path.join(SVC_REAL, a)));
const intocado = () => originais() && !fs.existsSync(path.join(SVC, 'gps-itaim-ligado.json')) && !fs.existsSync(path.join(SVC, 'termo-gps-itaim-publicado.json')) && !fs.existsSync(path.join(SVC, 'gps-leitura.cofre.json')) && !fs.existsSync(path.join(SVC, 'gps-desligado-originais'));
try {
  fs.mkdirSync(SVC, { recursive: true });
  for (const a of ARQS) fs.copyFileSync(path.join(SVC_REAL, a), path.join(SVC, a));
  const realAntes = ARQS.map((a) => sha(path.join(SVC_REAL, a)));

  let r = rodar('conferir', '--cand', CAND);
  p('conferir: originais intactos, versão ligada gera e passa na sintaxe', r.st === 0 && (r.o.match(/sintaxe ok/g) || []).length === 2 && /"estado": "DESLIGADO"/.test(r.o));
  p('conferir: falta só confirmação jurídica e aceite do motoboy', /prazo em dias do histórico/.test(r.o) && /aceite do termo no app/.test(r.o) && /"cnpj_informado_valido": true/.test(r.o));

  r = rodar('ligar', '--cand', CAND, '--agora', DIA, '--respostas', respostas({}));
  p('ligar com a loja aberta (15h): recusa, nada muda', r.st === 2 && /fora da janela/.test(r.o) && intocado());
  r = rodar('ligar', '--cand', CAND, '--agora', SALAO, '--respostas', respostas({}));
  p('ligar na janela do Salão (05h20): recusa, nada muda', r.st === 2 && /fora da janela/.test(r.o) && intocado());
  r = rodar('ligar', '--cand', CAND, '--agora', NOITE, '--respostas', respostas({ historico_dias: 0 }));
  p('histórico sem prazo: recusa (term.ts), nada muda', r.st === 2 && /histórico da operação/.test(r.o) && intocado());
  r = rodar('ligar', '--cand', CAND, '--agora', NOITE, '--respostas', respostas({ historico_dias: '5 anos' }));
  p('prazo em palavras ("5 anos"): recusa explicando que é só o número de dias, nada muda', r.st === 2 && /só o número de dias/.test(r.o) && intocado());
  r = rodar('ligar', '--cand', CAND, '--agora', NOITE, '--respostas', respostas({ controlador: { legal_name: 'TATA SUSHI COMERCIO DE ALIMENTOS LTDA', cnpj: '23.894.533/0001-61', contact_channel: 'telefone (11) 3078-2006', contact_owner: 'Gerência do TATÁ Itaim' } }));
  p('CNPJ com dígito errado: recusa, nada muda', r.st === 2 && /CNPJ inválido/.test(r.o) && intocado());
  r = rodar('ligar', '--cand', CAND, '--agora', NOITE, '--respostas', respostas({ final: 'sim' }));
  p('sem "LIGAR GPS" digitado: recusa, nada muda', r.st === 2 && /confirmação final/.test(r.o) && intocado());

  fs.appendFileSync(path.join(SVC, ARQS[0]), '\n// alguém mexeu\n');
  r = rodar('ligar', '--cand', CAND, '--agora', NOITE, '--respostas', respostas({}));
  p('lançador diferente do original medido: recusa, nada é gerado', r.st === 2 && /ARQUIVO_ALTERADO/.test(r.o) && !fs.existsSync(path.join(SVC, 'gps-itaim-ligado.json')));
  fs.copyFileSync(path.join(SVC_REAL, ARQS[0]), path.join(SVC, ARQS[0]));

  r = rodar('ligar', '--cand', CAND, '--agora', NOITE, '--respostas', respostas({ historico_dias: '1825 dias' }));
  const termo = fs.existsSync(path.join(SVC, 'termo-gps-itaim-publicado.json')) ? JSON.parse(fs.readFileSync(path.join(SVC, 'termo-gps-itaim-publicado.json'), 'utf8')) : null;
  p('ligar na madrugada com as confirmações: LIGADO', r.st === 0 && /"estado":"LIGADO"/.test(r.o));
  p('termo publicado: publicável pelas regras instaladas, vigência = dia em SP, 24 h do ponto mantidas', !!termo && term.isPublishable(termo) && termo.effective_date === '2026-12-09' && termo.retention.detailed_point_days === 1 && termo.retention.operational_event_days === 1825 && termo.approved === true && /guardados por até 1825 dias/.test(termo.body) && !/não são apagados automaticamente/.test(termo.body));
  p('flags próprias da 5195 ligadas; o gps-disabled.json compartilhado não existe aqui e nunca é escrito', JSON.parse(fs.readFileSync(path.join(SVC, 'gps-itaim-ligado.json'), 'utf8')).gps_capture_enabled === true && !fs.existsSync(path.join(T, 'gps-disabled.json')));
  const abrir = fs.readFileSync(path.join(SVC, ARQS[0]), 'utf8'), recup = fs.readFileSync(path.join(SVC, ARQS[1]), 'utf8');
  p('lançador ligado: exige gps_production, termo publicável e leitura da central; flags próprias; termo e leitura no ambiente', abrir.includes('health.gps_production!==true||health.term_publishable!==true||health.dispatch_location_read_configured!==true') && abrir.includes("path.join(service,'gps-itaim-ligado.json')") && abrir.includes('termo-gps-itaim-publicado.json') && !abrir.includes('gps_production!==false'));
  p('recuperação ligada: o crítico recebe a leitura; a trava do gps-disabled.json compartilhado continua', recup.includes('JSON.stringify({ITAIM:require(path.join(service,"gps-leitura.cjs"))()})') && recup.includes('"Existing GPS policy changed"'));
  p('as duas versões ligadas passam em node --check', ARQS.every((a) => cp.spawnSync(process.execPath, ['--check', path.join(SVC, a)]).status === 0));
  const cofre = fs.readFileSync(path.join(SVC, 'gps-leitura.cofre.json'), 'utf8');
  const s = require(path.join(SVC, 'gps-leitura.cjs'))();
  p('segredo de leitura: 64 hex, abre pelo DPAPI, não está em claro no cofre nem em saída nenhuma', /^[0-9a-f]{64}$/.test(s) && !cofre.includes(s) && saidas.every((o) => !o.includes(s)));
  r = rodar('ligar', '--cand', CAND, '--agora', NOITE, '--respostas', respostas({}));
  p('ligar de novo: recusa (já ligado)', r.st === 2 && /já está ligado/.test(r.o));
  r = rodar('conferir', '--cand', CAND);
  p('conferir com o GPS ligado: LIGADO', r.st === 0 && /"estado": "LIGADO"/.test(r.o));

  r = rodar('desligar', '--cand', CAND);
  p('desligar: lançador e recuperação voltam byte a byte; flags, cofre e leitor saem', r.st === 0 && originais() && !fs.existsSync(path.join(SVC, 'gps-itaim-ligado.json')) && !fs.existsSync(path.join(SVC, 'gps-leitura.cofre.json')) && !fs.existsSync(path.join(SVC, 'gps-leitura.cjs')) && !fs.existsSync(path.join(SVC, 'gps-desligado-originais')));
  p('desligar: o termo publicado fica como registro, renomeado (o aceite aponta o hash dele)', !fs.existsSync(path.join(SVC, 'termo-gps-itaim-publicado.json')) && fs.readdirSync(SVC).some((f) => /^termo-gps-itaim-publicado\.retirado-\d+\.json$/.test(f)));
  r = rodar('desligar', '--cand', CAND);
  p('desligar de novo: recusa, nada muda', r.st === 2 && originais());

  fs.readdirSync(SVC).filter((f) => f.startsWith('termo-gps-itaim-publicado.retirado-')).forEach((f) => fs.rmSync(path.join(SVC, f)));
  fs.writeFileSync(path.join(SVC, 'gps-leitura.cjs'), 'resto');
  r = rodar('ligar', '--cand', CAND, '--agora', NOITE, '--respostas', respostas({}));
  p('resto de ativação anterior: recusa, nada muda', r.st === 2 && /resto de ativação/.test(r.o) && originais());
  fs.rmSync(path.join(SVC, 'gps-leitura.cjs'));

  p('o caminho vivo do caixa não foi tocado', ARQS.every((a, i) => sha(path.join(SVC_REAL, a)) === realAntes[i]) && !fs.existsSync(path.join(SVC_REAL, 'gps-itaim-ligado.json')) && !fs.existsSync(path.join(SVC_REAL, 'termo-gps-itaim-publicado.json')));
} finally { fs.rmSync(T, { recursive: true, force: true }); }
console.log(ok === n ? `APROVADO ${ok}/${n}` : `REPROVADO ${ok}/${n}`);
process.exitCode = ok === n ? 0 : 1;
