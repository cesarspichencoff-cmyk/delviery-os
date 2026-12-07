// SAC da loja (5397): monta `deliveryos-sac-chat@1` (CONTRATO_SAC_CHAT_R11_4.md, tela R11.5 sac-list-r114.js) a partir
// da leitura do robô do Gestor (`robo-gestor.cjs` → mensagens()). Só leitura; nada sai do caixa.
//
// AUTORIDADE DA LOJA (Q-032): a tela exige `versao: 'sac-authority-r1'` e proveniência conferida pelo servidor, e proíbe
// deduzir a loja pelo código curto. Duas fontes valem, nesta ordem:
//   1. `robo.loja`: identidade lida do PRÓPRIO Gestor na mesma passada (identidade-loja-gestor.mjs), conferida contra o
//      pino do Itaim. Revalida a cada leitura: login novo ou troca de loja mudam o que o Gestor guarda, e a leitura cai.
//   2. ATESTADO humano do César (deliveryos-sac-atestado@1), quando a identidade não foi lida.
// Identidade LIDA e CONTRÁRIA (outra loja, multiloja) bloqueia mesmo com atestado: o fato ao vivo vence o papel.
// Sem nenhuma das duas: estado_leitura 'indisponivel', motivo 'loja_nao_comprovada' → "Identidade da loja não comprovada".
// Este módulo nunca cria o atestado; só o lê.
//
// Privacidade: o `trecho` (última linha da conversa) é usado SÓ aqui, para o assunto, quando o autor é o cliente; sai
// sempre `""`. Nome, telefone, endereço e texto nunca saem.
import { conferirIdentidade } from './identidade-loja-gestor.mjs';
const SCHEMA = 'deliveryos-sac-chat@1', VERSAO = 'sac-authority-r1';
// Mesmas regras de assuntoDaMensagem (assets/surfaces/acoes-itaim.js); paridade conferida em qa/sac-chat-r115.test.mjs.
const ASSUNTOS = [
  ['restricao', 'Restrição alimentar', /alerg|intoleran|celiac|gluten|lactose|vegan|vegetarian|nao pode comer|sem amendoim|camarao/],
  ['endereco', 'Endereço', /endereco|numero da casa|apto|apartamento|bloco|portaria|interfone|nao (acho|encontr)|rua errada|\bcep\b|complemento/],
  ['falta', 'Falta de item', /faltou|nao veio|veio sem|esquece|cade o\b|cade a\b/],
  ['alteracao', 'Pedido de alteração', /\b(trocar|troca|tirar|tira|sem |mudar|muda|adicionar|acrescentar|colocar|nao quero|cancelar o|cancela o)/],
  ['tempo', 'Pergunta sobre o tempo', /quanto tempo|demora|atrasad|ja saiu|vai chegar|previsao/],
];
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function assunto(texto) { const t = norm(texto); for (const [id, rotulo, re] of ASSUNTOS) if (re.test(t)) return { id, rotulo }; return { id: 'outro', rotulo: 'Mensagem do cliente' }; }

const MOTIVOS = { sem_login: 'gestor_sem_login', erro: 'erro_leitura', indisponivel: 'robo_parado' };
const motivoCurto = x => typeof x === 'string' && /^[a-z_]{3,40}$/.test(x) ? x : null;
const inteiro = x => Number.isSafeInteger(x) && x >= 0;
const sp = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const partes = t => Object.fromEntries(sp.formatToParts(t).map(p => [p.type, p.value]));
/** Epoch ms de HH:MM no dia de São Paulo de `ref`; null se inválido ou depois de `ref`. */
function instanteDaHora(hora, ref) {
  if (typeof hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return null;
  const p = partes(ref), [h, m] = hora.split(':').map(Number);
  const desvio = ref - Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) ; // UTC - local (ms)
  const t = Date.UTC(+p.year, +p.month - 1, +p.day, h, m) + desvio;
  return Number.isSafeInteger(t) && t <= ref ? t : null;
}
/** Atestado humano da Q-032. Válido só com todos os campos e dentro do prazo. */
export function atestadoValido(a, now) {
  return !!a && a.schema === 'deliveryos-sac-atestado@1' && a.unit_id === 'ITAIM' && a.pergunta === 'Q-032' && a.autorizado_por === 'Cesar'
    && typeof a.autorizacao_ref === 'string' && a.autorizacao_ref.length >= 8 && Number.isSafeInteger(a.valido_ate) && now <= a.valido_ate;
}
// 07/12: contexto do pedido vinculado pelo id do Gestor (sac-memoria-5397.cjs). Só formas fechadas passam.
const EVS = ['confirmado', 'pronto', 'entregador_na_loja', 'saiu', 'no_destino', 'concluido', 'cancelado'];
export function pedidoGestor(x, lido) {
  if (!x || typeof x !== 'object') return null;
  const ok = t => Number.isSafeInteger(t) && t > 0 && t <= lido + 60_000, h = {};
  for (const k of EVS) if (ok(x.horarios?.[k])) h[k] = x.horarios[k];
  return { ultimo_evento: typeof x.ultimo_evento === 'string' && /^[A-Z_]{3,40}$/.test(x.ultimo_evento) ? x.ultimo_evento : null, horarios: h,
    entrega_prevista: Number.isSafeInteger(x.entrega_prevista) && x.entrega_prevista > 0 ? x.entrega_prevista : null,
    itens: Number.isSafeInteger(x.itens) && x.itens >= 0 && x.itens < 500 ? x.itens : null, entrega_por: ['ifood', 'loja'].includes(x.entrega_por) ? x.entrega_por : null };
}
const indisponivel = (motivo, lido_em = null) => ({ schema: SCHEMA, unit_id: 'ITAIM', cobertura: 'previa', nivel: 'lista', estado_leitura: 'indisponivel', motivo, lido_em, integral: false, previas: [] });

/** Monta a resposta de GET /api/sac/chat. `robo` = saída de mensagens(); `atestado` = objeto lido do disco ou null. */
export function montarSacChat(robo, { now = Date.now(), atestado = null } = {}) {
  if (!robo || typeof robo !== 'object' || robo.cobertura !== 'leitura' || !Array.isArray(robo.lista))
    return indisponivel(MOTIVOS[robo?.cobertura] ?? motivoCurto(robo?.motivo) ?? 'robo_parado');
  const lido = Date.parse(robo.lido_em);
  if (!Number.isSafeInteger(lido) || lido > now + 60_000) return indisponivel('erro_leitura');
  const idt = robo.loja == null ? null : conferirIdentidade(robo.loja);
  // A tela só conhece 'loja_nao_comprovada' para identidade (estado 'unverified'); o porquê vai em detalhe_identidade.
  if (idt && !idt.ok) return { ...indisponivel('loja_nao_comprovada', lido), detalhe_identidade: idt.motivo };
  const fonte = idt?.ok ? 'sessao_gestor' : atestadoValido(atestado, now) ? 'atestado_humano' : null;
  if (!fonte) return indisponivel('loja_nao_comprovada', lido);
  const previas = robo.lista.map(c => {
    const autor = ['loja', 'cliente', 'ifood'].includes(c?.autor) ? c.autor : 'desconhecido', nl = inteiro(c?.nao_lidas) ? c.nao_lidas : 0, antiga = c?.antiga === true;
    const estado = nl > 0 ? 'nao_lida' : autor === 'cliente' ? 'aguardando_resposta' : autor === 'loja' ? 'respondida' : 'recebida';
    const codigo = typeof c?.codigo === 'string' && /^\d{4}$/.test(c.codigo) ? c.codigo : '', pg = codigo && !antiga ? pedidoGestor(c?.pedido, lido) : null;
    return { codigo, hora: typeof c?.hora === 'string' && /^\d\d:\d\d$/.test(c.hora) ? c.hora : null, antiga, autor, nao_lidas: nl, trecho: '',
      estado, assunto: autor === 'cliente' ? assunto(c?.trecho) : null, ultima_em: antiga ? null : instanteDaHora(c?.hora, lido),
      vinculo: pg ? 'gestor' : 'nenhum', pedido_gestor: pg, chave_gestor: null, revisao_gestor: null, ref: null, revisao: null };
  });
  const conta = e => previas.filter(p => p.estado === e).length, completa = robo.completa === true;
  return { schema: SCHEMA, unit_id: 'ITAIM', versao: VERSAO, cobertura: 'previa', nivel: 'lista', estado_leitura: completa ? 'ok' : 'parcial', motivo: completa ? null : 'lista_incompleta',
    lido_em: lido, integral: completa, proveniencia: { unit_id: 'ITAIM', verificada_servidor: true, vinculo: 'chave+revisao', fonte, merchant_short_id: fonte === 'sessao_gestor' ? idt.merchant_short_id : null },
    nao_lidas_lista: inteiro(robo.nao_lidas?.clientes) ? robo.nao_lidas.clientes : null,
    contagens: { total: previas.length, nao_lida: conta('nao_lida'), aguardando_resposta: conta('aguardando_resposta'), respondida: conta('respondida'), recebida: conta('recebida'),
      vinculadas: previas.filter(p => p.pedido_gestor).length, sem_vinculo: previas.filter(p => !p.pedido_gestor).length, antigas: previas.filter(p => p.antiga).length },
    previas };
}
