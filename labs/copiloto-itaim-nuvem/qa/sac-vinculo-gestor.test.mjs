// SAC da loja, 07/12: conversa ↔ pedido pelo ID DO PEDIDO NO GESTOR (url do canal → id_interno do leitor local) e o
// contexto do próprio Gestor na tela. Dados SINTÉTICOS. node qa/sac-vinculo-gestor.test.mjs [pasta-assets]
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url), raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { deMemoria } = require(path.join(raiz, 'sac-5397', 'sac-memoria-5397.cjs'));
const { montarSacChat } = await import(pathToFileURL(path.join(raiz, 'sac-5397', 'sac-chat-r115.mjs')).href);
const src = path.resolve(process.argv[2] ?? path.join(raiz, 'assets')), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sac-vinc-'));
fs.cpSync(path.join(src, 'surfaces'), path.join(tmp, 'surfaces'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
const { sacListModel, sacListView } = await import(pathToFileURL(path.join(tmp, 'surfaces', 'sac-list-r114.js')).href);
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
let ok = 0, n = 0; const t = (nome, c) => { n++; if (c) { ok++; console.log('PASS ' + nome); } else console.log('FAIL ' + nome); };
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const now = Date.parse('2026-12-06T23:00:00Z'); // 20h00 SP
const loja = { schema: 'deliveryos-gestor-loja@1', restaurant_ids: ['039ed60c-0ea5-4660-900a-265a720d7869'], registros: [{ id: '039ed60c-0ea5-4660-900a-265a720d7869', short_id: '53069', rua: 'Rua João Cachoeira', numero: '278', cep: '04535000' }], marca_sessao: null };
const iso = m => new Date(now - m * 60e3).toISOString();
const NOME = 'Temaki Salmao Especial', CLIENTE = 'Maria da Silva';
const locais = [
  { id_interno: A, codigo_curto: '1234', ultimo_evento: 'DISPATCHED', entrega_por: 'IFOOD', entrega_prevista: new Date(now + 15 * 60e3).toISOString(), cliente: CLIENTE,
    eventos: { PLACED: iso(50), CONFIRMED: iso(49), READY_TO_PICKUP: iso(20), DISPATCHED: iso(10) }, itens: [{ nome: NOME, quantidade: 1 }, { nome: 'Coca', quantidade: 2 }] },
  { id_interno: B, codigo_curto: '5678', ultimo_evento: 'CONCLUDED', entrega_por: 'IFOOD', eventos: { CONFIRMED: iso(90), DISPATCHED: iso(60), CONCLUDED: iso(30) }, itens: [{ nome: 'X' }] },
  { id_interno: C, codigo_curto: '9999', ultimo_evento: 'CONFIRMED', eventos: {}, itens: [] }, { id_interno: C, codigo_curto: '9998', ultimo_evento: 'CONFIRMED', eventos: {}, itens: [] }];
const pagina = { gaveta_aberta: false, lista_sem_proxima: true, loja, canais: [
  { ids: [A], nao_lidas: 1, criado_em: now - 4 * 60e3, tipo: 'user', loja: false, trecho: 'ja saiu?' },
  { ids: [B], nao_lidas: 0, criado_em: now - 20 * 60e3, tipo: 'user', loja: true, trecho: '' },
  { ids: [C], nao_lidas: 0, criado_em: now - 8 * 60e3, tipo: 'user', loja: false, trecho: 'oi' },
  { ids: [], nao_lidas: 0, criado_em: now - 2 * 60e3, tipo: 'admin', loja: false, trecho: '' }] };
const mem = deMemoria(pagina, locais, now);
t('vínculo pelo id do pedido: código e contexto do Gestor', mem.lista[0].codigo === '1234' && mem.lista[0].pedido?.ultimo_evento === 'DISPATCHED' && mem.lista[0].pedido.itens === 2);
t('horários dos eventos do Gestor (confirmado, pronto, saiu)', ['confirmado', 'pronto', 'saiu'].every(k => Number.isSafeInteger(mem.lista[0].pedido.horarios[k])));
t('id com dois códigos: sem código e sem pedido', mem.lista[2].codigo === '' && mem.lista[2].pedido === null);
t('canal sem id: sem pedido', mem.lista[3].pedido === null);
t('contexto sem nome de item nem cliente', !JSON.stringify(mem.lista.map(l => l.pedido)).includes(NOME) && !JSON.stringify(mem).includes(CLIENTE));
const sac = montarSacChat(mem, { now });
t('montador: 2 vinculadas, 2 sem vínculo (' + JSON.stringify(sac.contagens) + ')', sac.contagens.vinculadas === 2 && sac.contagens.sem_vinculo === 2);
t('montador: vínculo declarado só onde há pedido', sac.previas.filter(p => p.vinculo === 'gestor').length === 2 && sac.previas.every(p => (p.vinculo === 'gestor') === !!p.pedido_gestor));
t('montador: saída sem nome de item, cliente ou trecho', !JSON.stringify(sac).includes(NOME) && !JSON.stringify(sac).includes(CLIENTE) && sac.previas.every(p => p.trecho === ''));
const m = sacListModel(sac, now);
t("tela: conversa sem código NÃO invalida a lista (" + m.state + "; parcial porque a memória não prova as não lidas)", m.state === "partial" && m.rows.length === 4);
const html = sacListView(sac, now);
t('tela: pedido 1234 com a situação do Gestor', /No Gestor: Saiu para entrega · confirmado \d\d:\d\d · pronto \d\d:\d\d · saiu \d\d:\d\d · previsão \d\d:\d\d · 2 itens/.test(html));
t('tela: concluído sem previsão', /No Gestor: Concluído · confirmado \d\d:\d\d · saiu \d\d:\d\d · concluído \d\d:\d\d · 1 item\./.test(html));
t('tela: conversa sem pedido identificado dita como tal', (html.match(/Conversa sem pedido identificado no Gestor\./g) || []).length === 2 && html.includes('Pedido não identificado'));
t('tela: não chama de conciliado (isso é da nuvem)', !html.includes('data-sac-linked') && m.rows.every(r => r.linked === false));
// Controles: sem a marca de vínculo, o contexto não aparece; código repetido ainda invalida; conversa antiga sem contexto.
{ const x = structuredClone(sac); x.previas[0].vinculo = 'nenhum'; t('controle: pedido_gestor sem vinculo=gestor não aparece', !sacListView(x, now).includes('Saiu para entrega')); }
{ const x = structuredClone(sac); x.previas[1].codigo = '1234'; t('controle: código repetido segue invalidando', sacListModel(x, now).state === 'invalid'); }
{ const x = montarSacChat(deMemoria({ ...pagina, canais: [{ ...pagina.canais[0], criado_em: now - 30 * 3600e3 }] }, locais, now), { now }); t('conversa de outro dia: sem contexto do pedido', x.previas[0].pedido_gestor === null && x.contagens.vinculadas === 0); }
{ const x = montarSacChat(deMemoria(pagina, locais, now), { now }); x.previas[0].pedido_gestor.horarios.saiu = now + 3600e3; const h = sacListView(x, now); const linha = h.match(/No Gestor: Saiu[^<]*/)?.[0] ?? ''; t('horário no futuro não é mostrado', /pronto \d\d:\d\d · previsão/.test(linha) && !linha.includes(' · saiu ')); }
console.log(ok + '/' + n); process.exit(ok === n ? 0 : 1);
