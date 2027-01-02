// O que cada tela mostra sobre pausar por praça. Uma conta só: o cartão, a tela Praças, o balão e a conversa da Tatá leem daqui.
import { PRACAS } from '../voz-setor-0201/regras.mjs'; import { parou, contar } from './episodios.mjs';
const n = x => Math.round(x), itens = x => x === 1 ? '1 item' : x + ' itens', lista = v => v.length < 2 ? v.join('') : v.slice(0, -1).join(', ') + ' e ' + v.at(-1);

/** e = { now, r, a, al, L, s: memória dos episódios, prod, res: resumo do que já aconteceu } */
export function quadro({ now, r, a, al, L, s, prod, res }) {
  const jantar = r?.turno === 'jantar' && r.minutos != null, apertada = jantar && r.estado === 'pausar' ? al.pracas : [], loja = jantar && ['pausar', 'acima'].includes(r.estado) && !apertada.length;
  const pracas = Object.keys(L).map(id => {
    const q = al.itens[id] ?? 0, limite = L[id], m = s.mem.entrou?.[id], ha = m ? n((now - m) / 60000) : null, parada = jantar && parou(s, id, now);
    const pausar = apertada.includes(id) || jantar && !loja && a?.praca === id;
    const estado = parada ? (q <= limite * .75 && !loja ? 'voltar' : 'parada') : pausar ? 'pausar' : q >= limite ? 'cheia' : q >= limite * .75 ? 'enchendo' : 'calma';
    const texto = { voltar: 'Parece pausada há ' + ha + ' min e já esvaziou. Pode voltar.', parada: 'Parece pausada: sem pedido novo há ' + ha + ' min.', pausar: 'Confira se precisa pausar só ela.',
      cheia: loja ? 'Cheia, mas a cozinha toda está no limite: pause a loja.' : jantar ? 'Cheia, mas a cozinha está dando conta.' : 'Cheia.', enchendo: 'Enchendo.', calma: '' }[estado];
    const por = {}; for (const o of prod) for (const i of o.items ?? []) if (i.station === id && i.sku) por[i.sku] = (por[i.sku] ?? 0) + i.quantity;
    return { id, nome: PRACAS[id], itens: q, limite, estado, texto, pesam: Object.entries(por).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([sku, q]) => ({ sku, q })), vezes: contar(id, res) };
  });
  const ordem = ['pausar', 'voltar', 'parada', 'cheia', 'enchendo', 'calma'];   // o que pede olho vem primeiro
  pracas.sort((x, y) => ordem.indexOf(x.estado) - ordem.indexOf(y.estado));
  return { now, jantar, turno: r?.turno ?? null, minutos: r?.minutos ?? null, fila: r?.fila ?? null, loja, sugestao: pracas.filter(p => p.estado === 'pausar').map(p => p.id), pracas, vezesLoja: contar('loja', res) };
}
/** "Preciso pausar alguma praça?", na conversa com a Tatá. */
export function resposta(q) {
  const f = texto => ({ tipo: 'fato', texto }), acao = texto => ({ tipo: 'acao', texto }), limite = texto => ({ tipo: 'limite', texto }), de = e => q.pracas.filter(p => p.estado === e), nomes = v => lista(v.map(p => p.nome));
  const carga = f(q.pracas.map(p => p.nome + ' ' + p.itens + ' de ' + p.limite).join(' · ') + ' (itens em preparo e limite de cada praça).');
  if (!q.jantar) return [carga, limite(q.turno === 'almoco' ? 'No almoço eu só observo: os limites foram medidos no jantar.' : 'Fora do horário do jantar eu só mostro a contagem.')];
  const out = [], p = de('pausar');
  if (q.loja) out.push(acao('Pause a loja toda: a cozinha está no limite e não é uma praça só. Pedido novo leva uns ' + n(q.minutos) + ' min.'));
  else if (p.length) out.push(acao('Confira ' + nomes(p) + ': ' + lista(p.map(x => itens(x.itens))) + '. Dá para pausar só ' + (p.length > 1 ? 'elas' : 'ela') + ', sem fechar a loja.'));
  else out.push(f('Não. Nenhuma praça pede pausa agora: pedido novo leva uns ' + n(q.minutos) + ' min.'));
  if (de('voltar').length) out.push(acao('Pode voltar com ' + nomes(de('voltar')) + ': parece pausada e já esvaziou.'));
  if (de('parada').length) out.push(f(nomes(de('parada')) + ': parece pausada, ainda com itens na fila.'));
  out.push(carga);
  for (const v of [...p.map(x => x.vezes), q.loja ? q.vezesLoja : null]) if (v) out.push((v.pronto ? f : limite)(v.texto));
  out.push(limite('Quem pausa é você, no Gestor do iFood. Eu não pauso nada.'));
  return out;
}
