// Q-046: a fonte da ponte contra o MONTADOR REAL da 5397 (sac-chat-r115.mjs) e o CONTRATO REAL do Worker 09/12-y.
// Conversas SINTÉTICAS (nenhum dado de cliente). No repositório: node caixa-atendimento-0912/teste-atendimento-fonte.mjs
// No caixa (sem montador nem contrato ao lado): só a parte pura e a 5397 de verdade, se --vivo.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const aqui = path.dirname(fileURLToPath(import.meta.url)), F = await import(pathToFileURL(path.join(aqui, 'atendimento-source-itaim.mjs')).href);
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) { ok++; console.log('PASS ' + nome); } else console.log('FALHA ' + nome + (extra !== undefined ? ' · ' + JSON.stringify(extra).slice(0, 400) : '')); };
const repo = path.join(aqui, '..'), temRepo = fs.existsSync(path.join(repo, 'sac-5397', 'sac-chat-r115.mjs'));
if (temRepo) {
  const { montarSacChat } = await import(pathToFileURL(path.join(repo, 'sac-5397', 'sac-chat-r115.mjs')).href);
  const Y = await import(pathToFileURL(path.join(repo, 'servidor', 'contrato-atendimento-0912-y.mjs')).href);
  // A cópia da regra é a do Worker, linha a linha.
  const corpo = s => s.slice(s.indexOf('export function validAtendimento'), s.indexOf('\n}\n', s.indexOf('export function validAtendimento')) + 2);
  const consts = s => ['ATENDIMENTO_CHAVES', 'ITEM_CHAVES', 'MAX_CONVERSAS'].map(k => (s.match(new RegExp('(?:export )?const ' + k + '[^;]*;')) || [''])[0].replace('export ', ''));
  const fw = fs.readFileSync(path.join(repo, 'servidor', 'contrato-atendimento-0912-y.mjs'), 'utf8'), ff = fs.readFileSync(path.join(aqui, 'atendimento-source-itaim.mjs'), 'utf8');
  t('cópia: validAtendimento da ponte = a do Worker', corpo(fw) === corpo(ff) && corpo(fw).length > 500);
  t('cópia: constantes iguais', JSON.stringify(consts(fw)) === JSON.stringify(consts(ff)));
  const N = Date.UTC(2026, 11, 10, 23, 10, 0), AT = { schema: 'deliveryos-sac-atestado@1', unit_id: 'ITAIM', pergunta: 'Q-032', autorizado_por: 'Cesar', autorizacao_ref: 'mensagem de teste', valido_ate: N + 3600000 };
  const SEGREDO = 'Rua das Flores 123, apto 45, faltou o temaki';
  const ped = (ev, itens = 2) => ({ ultimo_evento: ev, horarios: { confirmado: N - 1800000 }, itens });
  const robo = (lista, extra = {}) => ({ cobertura: 'leitura', versao: 'autor-20261127', lido_em: new Date(N - 20000).toISOString(), lista, nao_lidas: { clientes: lista.reduce((s, c) => s + c.nao_lidas, 0), atendimento: 0 }, completa: true, ...extra });
  const L = [
    { codigo: '1234', hora: '20:01', antiga: false, trecho: SEGREDO, nao_lidas: 2, autor: 'cliente', pedido: ped('DISPATCHED') },   // não lida, pedido em andamento, 9 min
    { codigo: '2345', hora: '19:50', antiga: false, trecho: 'quanto tempo demora?', nao_lidas: 0, autor: 'cliente', pedido: ped('CONCLUDED') }, // lida, pedido encerrado, 20 min
    { codigo: '6789', hora: '19:55', antiga: false, trecho: 'oi', nao_lidas: 0, autor: 'cliente' },                                   // sem vínculo: conta, não lista
    { codigo: '7890', hora: '19:58', antiga: false, trecho: 'oi', nao_lidas: 0, autor: 'cliente', pedido: { horarios: {} } },          // vínculo sem estado: conta, não lista
    { codigo: '3456', hora: '19:40', antiga: false, trecho: 'Seu pedido saiu', nao_lidas: 0, autor: 'loja', pedido: ped('DISPATCHED') }, // respondida: fora
    { codigo: '4567', hora: '10:00', antiga: true, trecho: 'oi', nao_lidas: 1, autor: 'cliente' },                                     // antiga não lida: só antigas
    { codigo: '5678', hora: null, antiga: true, trecho: 'oi', nao_lidas: 0, autor: 'cliente' }];                                        // antiga: só antigas
  const x = montarSacChat(robo(L), { now: N, atestado: AT }), cap = N - 5000, b = F.resumoAtendimento(x, cap);
  t('cadeia: 5397 real → bloco aceito pelo contrato real do Worker', !!b && Y.validAtendimento(b, cap, cap), b);
  t('cadeia: hoje esperando = 4 (não lida + 3 lidas com última do cliente); respondida fora', b?.aguardando === 4 && b.nao_lidas === 1, b);
  t('cadeia: antigas só contadas (2), fora de "hoje"', b?.antigas === 2);
  t('cadeia: mais antiga de hoje = 20 min (19:50 → 20:09:40)', b?.mais_antiga_min === 19 || b?.mais_antiga_min === 20, b?.mais_antiga_min);
  t('cadeia: comandas = só as ligadas pelo Gestor com estado conhecido, a mais longa primeiro', JSON.stringify(b?.comandas.map(c => [c.codigo, c.nao_lida, c.em_andamento])) === JSON.stringify([['2345', false, false], ['1234', true, true]]), b?.comandas);
  t('cadeia: lista inteira e contagem de não lidas batendo = não parcial', b?.parcial === false);
  const s = JSON.stringify(b);
  t('privacidade: nada do trecho, hora, assunto, horários ou itens do pedido no bloco', !/Flores|temaki|demora|20:01|19:50|assunto|horarios|itens|trecho|ultima_em/.test(s), s);
  t('privacidade: só as 7 chaves e as 4 por comanda', Object.keys(b).sort().join() === 'aguardando,antigas,comandas,lido_em,mais_antiga_min,nao_lidas,parcial' && b.comandas.every(c => Object.keys(c).sort().join() === 'codigo,em_andamento,espera_min,nao_lida'));
  const inc = F.resumoAtendimento(montarSacChat(robo(L, { completa: false }), { now: N, atestado: AT }), cap);
  t('lista incompleta → parcial', inc?.parcial === true && inc.aguardando === 4);
  t('sem identidade nem atestado → nenhum bloco', F.resumoAtendimento(montarSacChat(robo(L), { now: N }), cap) === null);
  t('leitura do chat 121 s antes da captura → nenhum bloco', F.resumoAtendimento(x, x.lido_em + 121000) === null);
  t('leitura do chat depois da captura → nenhum bloco', F.resumoAtendimento(x, x.lido_em - 1) === null);
  t('outra loja → nenhum bloco', F.resumoAtendimento({ ...x, unit_id: 'OUTRA' }, cap) === null);
  t('trecho que vazou na resposta → nenhum bloco', F.resumoAtendimento({ ...x, previas: x.previas.map((p, i) => i ? p : { ...p, trecho: 'x' }) }, cap) === null);
  t('contagem que não bate → nenhum bloco', F.resumoAtendimento({ ...x, contagens: { ...x.contagens, nao_lida: 9 } }, cap) === null);
  t('código repetido → nenhum bloco', F.resumoAtendimento({ ...x, previas: [...x.previas, { ...x.previas[0] }], contagens: { ...x.contagens, total: x.previas.length + 1, nao_lida: x.contagens.nao_lida + 1 } }, cap) === null);
  const vazio = F.resumoAtendimento(montarSacChat(robo([]), { now: N, atestado: AT }), cap);
  t('chat vazio e inteiro → zero, sem espera, sem comandas (aceito pelo Worker)', vazio?.aguardando === 0 && vazio.mais_antiga_min === null && vazio.comandas.length === 0 && Y.validAtendimento(vazio, cap, cap));
  t('indisponível (robô parado) → nenhum bloco', F.resumoAtendimento(montarSacChat({ cobertura: 'indisponivel', lista: [] }, { now: N }), cap) === null);
  const muitos = Array.from({ length: 60 }, (_, i) => ({ codigo: String(1000 + i), hora: '20:0' + (i % 10), antiga: false, trecho: '', nao_lidas: 0, autor: 'cliente', pedido: ped('CONFIRMED') }));
  const m = F.resumoAtendimento(montarSacChat(robo(muitos), { now: N, atestado: AT }), cap);
  t('60 ligadas → lista corta em 50, contagem fica 60, Worker aceita', m?.comandas.length === 50 && m.aguardando === 60 && Y.validAtendimento(m, cap, cap));
} else console.log('PULADO cadeia: fora do repositório (sem montador da 5397 nem contrato do Worker ao lado)');
if (process.argv.includes('--vivo')) {
  const agora = Date.now(), r = await F.readAtendimento(agora);
  console.log('VIVO ' + JSON.stringify(r ? { aguardando: r.aguardando, nao_lidas: r.nao_lidas, antigas: r.antigas, comandas: r.comandas.length, parcial: r.parcial, idade_s: Math.round((agora - r.lido_em) / 1000) } : null));
  t('vivo: a 5397 de verdade dá um bloco válido ou nenhum (nunca erro)', r === null || F.validAtendimento(r, agora, agora));
}
console.log(ok + '/' + n); process.exit(ok === n ? 0 : 1);
