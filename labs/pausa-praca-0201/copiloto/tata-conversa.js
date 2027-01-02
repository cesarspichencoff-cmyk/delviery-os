// Por cima de /surfaces/tata-conversa.js: a Tatá passa a responder se precisa pausar, e qual praça.
export * from './tata-conversa.js?original';
import { PERGUNTAS as antes, intencao as entender, responder as dizer, sugestoes as chips, sintese as resumo } from './tata-conversa.js?original';
const P = { id: 'pausar', texto: 'Preciso pausar alguma praça?', curto: 'Pausar alguma praça?' };
export const PERGUNTAS = Object.freeze([...antes.slice(0, 1), P, ...antes.slice(1)]);
const limpo = x => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function intencao(q) { const x = limpo(q); return /\bpaus|\breabr|\b(fech|abr)\w* (a |o )?(loja|ifood|praca)/.test(x) ? 'pausar' : entender(q); }
export function responder(pergunta, pan) {
  if (pergunta !== 'pausar' && (antes.some(p => p.id === pergunta) || intencao(pergunta) !== 'pausar')) return dizer(pergunta, pan);
  const q = globalThis.__tataPausa;
  return { intencao: 'pausar', titulo: P.texto, itens: q?.resposta && !pan?.semLeitura ? q.resposta() : [{ tipo: 'limite', texto: 'Sem leitura da cozinha agora: não dá para dizer se precisa pausar. Confira no Gestor.' }] };
}
// "Operação fluindo, nenhuma intervenção necessária" não pode aparecer ao lado de "hora de pausar"
export function sintese(pan) {
  const s = resumo(pan), q = globalThis.__tataPausa, v = q?.pracas?.filter(p => q.sugestao.includes(p.id)) ?? [];
  if (s?.estado !== 'calmo' || !(q?.loja || v.length)) return s;
  const nomes = v.map(p => p.nome).join(' e ');
  return { ...s, estado: 'atencao', titulo: q.loja ? 'Cozinha no limite' : nomes + (v.length > 1 ? ' cheias' : ' cheia'), detalhe: q.loja ? 'Um pedido novo leva uns ' + Math.round(q.minutos) + ' min. Hora de pausar a loja.' : v.map(p => p.nome + ' tem ' + p.itens + ' itens').join(' e ') + '. Confira se precisa pausar só ' + (v.length > 1 ? 'elas.' : 'ela.'), acao: null };
}
export function sugestoes(pan, atual = null, n = 4) { const v = chips(pan, atual, n), q = globalThis.__tataPausa; return atual !== 'pausar' && !pan?.semLeitura && (q?.loja || q?.sugestao?.length) ? ['pausar', ...v.filter(x => x !== 'pausar')].slice(0, n) : v; }
