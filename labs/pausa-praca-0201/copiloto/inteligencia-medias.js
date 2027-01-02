// Por cima de /surfaces/inteligencia-medias.js: "gargalo" só perto do limite medido da praça (antes bastavam 6 itens).
export * from './inteligencia-medias.js?original';
import { inteligenciaMedias as medias, sugestoes as avisos } from './inteligencia-medias.js?original';
const LIMITE = __LIMITES__;
export function inteligenciaMedias(...a) { const m = medias(...a), g = m?.gargalo; return g && !(g.unidades >= 0.75 * (LIMITE[g.id] ?? Infinity)) ? { ...m, gargalo: null } : m; }
export function sugestoes(r) { return avisos(r).map(c => { const g = r?.gargalo; if (c.kind !== 'gargalo-praca' || !g) return c; const pausar = globalThis.__tataPausa?.sugestao?.includes(g.id);
  return { ...c, text: g.rotulo + ' tem ' + g.unidades + ' itens em ' + g.comandas + ' comandas, ' + (g.unidades >= LIMITE[g.id] ? 'no limite da praça' : 'perto do limite da praça') + ' (' + LIMITE[g.id] + '). ' + (pausar ? 'Confira se precisa pausar só ela.' : 'Reforce essa praça antes das outras.') }; }); }
