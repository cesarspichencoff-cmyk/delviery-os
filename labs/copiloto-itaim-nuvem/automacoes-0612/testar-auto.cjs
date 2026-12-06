'use strict';
// Caminho automático ponta a ponta no núcleo CORRIGIDO de uma cópia da 5397 (fixture: fonte, robô e relógio falsos;
// livro real em temp). Nada de produção é lido ou escrito.   node testar-auto.cjs <pasta-da-copia-com-ativar-aplicado>
const fs = require('fs'), path = require('path'), os = require('os');
const T = process.argv[2], N = require(path.join(T, 'nucleo-acoes-itaim.cjs'));
const casos = []; const ok = (n, c) => { casos.push({ n, ok: !!c }); };
const ped = c => ({ idInterno: ('aaaaaaaa-aaaa-4aaa-8aaa-' + c.padStart(12, '0')).toLowerCase(), codigo: c, revisao: 'r' + c, itens: 2, alterado: false, tipo: null });
function cenario(roboRes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-')), livro = N.criarLivro(path.join(dir, 'livro.jsonl'));
  const fila = []; const agendar = f => { fila.push(f); return fila.length; };
  const chamadas = []; const robo = { pronto: async (c, o) => { chamadas.push(['PRONTO', c, o.podeAgir()]); return { resultado: roboRes.PRONTO || 'pronto_no_gestor' }; },
    aviso: async (c, n, o) => { chamadas.push(['AVISO', c, n, o.podeAgir()]); return { resultado: roboRes.AVISO || 'enviado', prova: 'x' }; } };
  const fonte = { resolver: c => /^\d{4}$/.test(c) ? { pedido: ped(c) } : { motivo: 'codigo_invalido' }, eventoDepois: () => ({ observado: true, em: new Date().toISOString() }), ler: () => ({ pedidos: [] }) };
  const cfg = { vinculoVerificado: true, prontoAutomatico: true, avisoAutomatico: true, dispensaEvidenciaSupervisionada: true };
  const nuc = N.criarNucleo({ fonte, livro, robo, config: () => cfg, agendar, desagendar: () => {}, validarRecibo: ({ tipo, n }) => tipo === 'PRONTO' || (Number.isInteger(n) && n >= 2) });
  const drenar = async () => { while (fila.length) await fila.shift()(); };
  return { nuc, livro, chamadas, drenar, cfg };
}
const auto = (s, tipo, codigo, conf) => s.nuc.automatico({ tipo, codigo, conferencia: conf });
(async () => {
  let s = cenario({});
  let r = auto(s, 'PRONTO', '1234', { completo: true, volumes: 1 });
  ok('pronto automático agenda', r.estado === 'agendado');
  ok('segunda tela recebe o MESMO agendamento', auto(s, 'PRONTO', '1234', { completo: true, volumes: 1 }).token === r.token);
  await s.drenar();
  ok('robô chamado uma vez para o pronto, com podeAgir verdadeiro', s.chamadas.length === 1 && s.chamadas[0][0] === 'PRONTO' && s.chamadas[0][2] === true);
  ok('pronto comprovado pelo evento vira CONFIRMADO', s.livro.recentes(10).find(x => x.codigo === '1234')?.estado === 'CONFIRMADO');
  ok('depois de feito: duplicado no livro', auto(s, 'PRONTO', '1234', { completo: true, volumes: 1 }).motivo === 'duplicado_no_livro');
  ok('aviso com 1 sacola: recusado', auto(s, 'AVISO', '2222', { montagem: true, volumes: 1 }).estado === 'bloqueado');
  ok('aviso sem montagem (só completo): recusado', auto(s, 'AVISO', '2222', { completo: true, volumes: 3 }).estado === 'bloqueado');
  ok('aviso com montagem e 3 sacolas agenda', auto(s, 'AVISO', '2222', { montagem: true, volumes: 3 }).estado === 'agendado');
  await s.drenar();
  ok('robô chamado para o aviso com n=3', s.chamadas.some(c => c[0] === 'AVISO' && c[2] === 3 && c[3] === true));
  r = auto(s, 'PRONTO', '3333', { completo: true, volumes: 1 });
  ok('cancelar dentro da janela', s.nuc.cancelar({ token: r.token }).estado === 'cancelado');
  const antes = s.chamadas.length; await s.drenar(); ok('cancelado não age', s.chamadas.length === antes);
  s.cfg.prontoAutomatico = false;
  ok('desligado não agenda', auto(s, 'PRONTO', '4444', { completo: true, volumes: 1 }).motivo === 'automatico_desligado');
  // loja divergente: o robô recusa antes do clique; só a automação daquele tipo fica suspensa
  s = cenario({ PRONTO: 'identidade_divergente' });
  auto(s, 'PRONTO', '5555', { completo: true, volumes: 1 }); await s.drenar();
  const reg = s.livro.recentes(10).find(x => x.codigo === '5555');
  ok('divergência de loja registra FALHOU (nada clicado)', reg && reg.estado === 'FALHOU' && reg.robo === 'identidade_divergente');
  ok('pronto automático suspenso depois da divergência', auto(s, 'PRONTO', '6666', { completo: true, volumes: 1 }).motivo === 'automatico_sem_evidencia');
  ok('aviso automático segue ativo', auto(s, 'AVISO', '7777', { montagem: true, volumes: 2 }).estado === 'agendado');
  ok('botão humano segue disponível com o automático suspenso', s.nuc.intencao({ tipo: 'PRONTO', origem: 'BOTAO', codigo: '6666' }).estado === 'confirmar');
  // resultado incerto: suspende o tipo até a revisão humana
  s = cenario({ AVISO: 'tempo_esgotado' });
  auto(s, 'AVISO', '8888', { montagem: true, volumes: 2 }); await s.drenar();
  ok('aviso sem resposta do robô fica INCERTO', s.livro.recentes(10).find(x => x.codigo === '8888')?.estado === 'INCERTO');
  ok('incerto suspende o aviso automático', auto(s, 'AVISO', '9999', { montagem: true, volumes: 2 }).motivo === 'automatico_sem_evidencia');
  ok('revisão humana "não foi feito" libera de novo', s.nuc.revisar({ tipo: 'AVISO', codigo: '8888', decisao: 'nao_feito' }).estado === 'revisado' && auto(s, 'AVISO', '9999', { montagem: true, volumes: 2 }).estado === 'agendado');
  const out = { passou: casos.filter(c => c.ok).length, total: casos.length, falhas: casos.filter(c => !c.ok).map(c => c.n) };
  fs.writeFileSync(path.join(__dirname, 'TESTE_AUTO.json'), JSON.stringify({ em: new Date().toISOString(), copia: T, ...out, casos }, null, 1));
  console.log(JSON.stringify(out)); process.exit(out.falhas.length ? 1 : 0);
})().catch(e => { console.log('ERRO ' + e.stack); process.exit(2); });
