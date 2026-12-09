// SAC pela memória da página (sac-memoria-5397.cjs) e a precedência memória → gaveta em sac-loja-5397.cjs.
// node qa/sac-memoria-5397.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url), raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { deMemoria } = require(path.join(raiz, 'sac-5397', 'sac-memoria-5397.cjs'));
const { criar } = require(path.join(raiz, 'sac-5397', 'sac-loja-5397.cjs'));
const { montarSacChat } = await import(pathToFileURL(path.join(raiz, 'sac-5397', 'sac-chat-r115.mjs')).href);
let ok = 0, n = 0; const t = (nome, c) => { n++; if (c) { ok++; console.log('PASS ' + nome); } else console.log('FAIL ' + nome); };
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const now = Date.parse('2026-12-06T22:00:00Z'); // 19h00 SP
const loja = { schema: 'deliveryos-gestor-loja@1', restaurant_ids: ['039ed60c-0ea5-4660-900a-265a720d7869'], registros: [{ id: '039ed60c-0ea5-4660-900a-265a720d7869', short_id: '53069', rua: 'Rua João Cachoeira', numero: '278', cep: '04535000' }], marca_sessao: null };
const locais = [{ id_interno: A, codigo_curto: '1234' }, { id_interno: B, codigo_curto: '5678' }, { id_interno: C, codigo_curto: '9999' }, { id_interno: C, codigo_curto: '9998' }];
const pagina = { gaveta_aberta: false, lista_sem_proxima: false, loja, canais: [
  { ids: [A], nao_lidas: 2, criado_em: now - 5 * 60e3, tipo: 'user', loja: false, trecho: 'faltou o shoyu' },
  { ids: [B.toUpperCase()], nao_lidas: 0, criado_em: now - 10 * 60e3, tipo: 'user', loja: true, trecho: '' },
  { ids: [], nao_lidas: 1, criado_em: now - 60e3, tipo: 'admin', loja: false, trecho: '' },
  { ids: [C], nao_lidas: 0, criado_em: now - 30 * 3600e3, tipo: 'user', loja: false, trecho: 'oi' }] };
const r = deMemoria(pagina, locais, now);
t('memória vira leitura no formato do robô', r.cobertura === 'leitura' && r.origem === 'memoria' && r.lista.length === 4);
t('código curto pelo id do pedido na url (leitor local)', r.lista[0].codigo === '1234' && r.lista[1].codigo === '5678');
t('id com dois códigos no leitor local: sem código (nunca por aproximação)', r.lista[3].codigo === '');
t('canal sem id: sem código', r.lista[2].codigo === '');
t('autor: cliente / loja / ifood (mensagem de sistema)', r.lista[0].autor === 'cliente' && r.lista[1].autor === 'loja' && r.lista[2].autor === 'ifood');
t('hora em São Paulo e antiga quando é de outro dia', r.lista[0].hora === '18:55' && r.lista[3].antiga === true && r.lista[3].hora === null);
t('trecho só do cliente', r.lista[1].trecho === '' && r.lista[2].trecho === '');
t('lista não é declarada completa sem a prova de fim', r.completa === false && deMemoria({ ...pagina, lista_sem_proxima: true }, locais, now).completa === true);
t('sem contexto de chat: indisponível', deMemoria({ canais: null }, locais, now).cobertura === 'indisponivel' && deMemoria(null, locais, now).cobertura === 'indisponivel');
const v = montarSacChat(r, { now });
t('montador aceita a leitura da memória, loja comprovada pelo pino', v.estado_leitura === 'parcial' && v.proveniencia?.fonte === 'sessao_gestor' && v.contagens.total === 4);
t('privacidade: trecho sempre vazio na saída, assunto pelo texto do cliente', v.previas.every(p => p.trecho === '') && v.previas[0].assunto?.id === 'falta');
t('loja divergente na memória bloqueia', montarSacChat(deMemoria({ ...pagina, loja: { ...loja, restaurant_ids: ['x'] } }, locais, now), { now }).estado_leitura === 'indisponivel');
// precedência memória → gaveta, com limite
let agora = now, gav = 0, mem = 0, memOk = true;
const robo = async () => { gav++; return { cobertura: 'leitura', lista: [], lido_em: new Date(agora).toISOString(), loja, completa: true }; };
const memoria = async () => { mem++; return memOk ? r : { cobertura: 'indisponivel', motivo: 'sem_gestor' }; };
const sac = criar({ mensagens: robo, memoria, dir: path.join(raiz, 'sac-5397'), agora: () => agora, cacheMs: 15000, gavetaMinMs: 300000 });
await sac.ler(); t('memória ok: a gaveta não é aberta', mem === 1 && gav === 0);
memOk = false; agora += 16000; await sac.ler(); t('memória falhou: a gaveta entra uma vez', gav === 1);
agora += 16000; const x = await sac.ler(); t('memória segue falhando: gaveta não repete antes de 5 min', gav === 1 && x.estado_leitura === 'indisponivel');
agora += 300000; await sac.ler(); t('depois de 5 min, uma nova tentativa pela gaveta', gav === 2);
memOk = true; agora += 16000; await sac.ler(); t('memória voltou: volta a ser a fonte', gav === 2 && mem === 5);
const semMem = criar({ mensagens: robo, dir: path.join(raiz, 'sac-5397'), agora: () => agora }); gav = 0; await semMem.ler(); t('sem memória configurada: comportamento antigo (só gaveta)', gav === 1);
// 09/12: a expressão da página, numa árvore React simulada com a forma medida no Gestor (contexto sem hasNext; fim na consulta).
const { EXPR_CANAIS } = require(path.join(raiz, 'sac-5397', 'sac-memoria-5397.cjs'));
const naPagina = ctx => { const root = { __reactContainer$x: { memoizedProps: { value: ctx } } }; const doc = { getElementById: () => root, querySelectorAll: () => [] };
  return new Function('document', 'localStorage', 'return ' + EXPR_CANAIS)(doc, { getItem: () => '[]' }); };
const q = (x = {}) => ({ allChannels: [], initialized: true, loading: false, channelListQuery: { _hasNext: false, _isLoading: false, limit: 100, ...x.q }, ...x.c });
t('fim pela consulta do Sendbird (forma medida): lista completa', naPagina(q()).lista_sem_proxima === true);
t('consulta com próxima página: não completa', naPagina(q({ q: { _hasNext: true } })).lista_sem_proxima === false);
t('consulta carregando: não completa', naPagina(q({ q: { _isLoading: true } })).lista_sem_proxima === false);
t('contexto não inicializado: não completa', naPagina(q({ c: { initialized: false } })).lista_sem_proxima === false);
t('contexto carregando: não completa', naPagina(q({ c: { loading: true } })).lista_sem_proxima === false);
t('sem consulta e sem sinal: não completa', naPagina({ allChannels: [], initialized: true }).lista_sem_proxima === false);
t('sinal do próprio contexto continua valendo', naPagina({ allChannels: [], hasNext: false }).lista_sem_proxima === true && naPagina(q({ c: { hasNext: true } })).lista_sem_proxima === false);
t('getter público hasNext também vale', naPagina(q({ q: { hasNext: false, _hasNext: undefined } })).lista_sem_proxima === true);
console.log(ok + '/' + n); process.exit(ok === n ? 0 : 1);
