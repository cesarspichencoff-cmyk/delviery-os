// Q-032 (06/12): identidade da LOJA lida do próprio Gestor de Pedidos, a cada leitura. Só leitura.
//
// Onde o Gestor guarda a loja aberta (sondado no Edge do caixa, 06/12, sem clique, sem tecla, sem navegação):
//   localStorage.restaurantIds      → array com os merchantIds da sessão (hoje: exatamente 1)
//   localStorage['restaurant/<id>'] → registro da loja: id, shortId, name, address.{streetName,streetNumber,postalCode}
//   localStorage.merchantDataTimestamps → muda quando o Gestor recarrega os dados da loja (login, troca de loja)
// Recibo: q032-0612/RECIBO_Q032_IDENTIDADE.json.
//
// O PINO liga essa sessão ao ITAIM. Ele não vem do código curto de pedido (proibido) nem do nome "Tatá Sushi" (é o
// nome da marca, igual em toda loja): vem de três fontes independentes já no repositório —
//   docs/Inventario_Dados_Primarios.md:21 (exportações do painel iFood: FRN 53069 + este merchant_id),
//   PROJECT_STATE.json (seletor de loja autenticado, 1 loja, Rua João Cachoeira; correlacionado ao Teknisa 0001/01 Itaim),
//   docs/entregas/pilot/PILOT_DEVICE_RUNBOOK_ANDROID.md:71 (Rua João Cachoeira, 278 — Itaim Bibi).
// A sessão vale só se TODOS os campos do pino batem. Mais de uma loja na sessão, ou registro ausente: não vale.
export const PINO_ITAIM = Object.freeze({ unit_id: 'ITAIM', merchant_id: '039ed60c-0ea5-4660-900a-265a720d7869', short_id: '53069',
  rua: 'Rua João Cachoeira', numero: '278', cep: '04535000' });
export const SCHEMA_IDENTIDADE = 'deliveryos-gestor-loja@1';

/** Expressão avaliada na aba do Gestor (Runtime.evaluate, returnByValue). Devolve só campos da LOJA; nada de usuário,
 *  token, pedido ou cliente. */
export const EXPR_IDENTIDADE = `(()=>{let ids=null;try{ids=JSON.parse(localStorage.getItem('restaurantIds')||'null')}catch{}
const reg=id=>{try{const r=JSON.parse(localStorage.getItem('restaurant/'+id)||'null');return r&&{id:r.id,short_id:r.shortId==null?null:String(r.shortId),
rua:r.address?.streetName??null,numero:r.address?.streetNumber==null?null:String(r.address.streetNumber),cep:r.address?.postalCode??null}}catch{return null}};
return {schema:'${SCHEMA_IDENTIDADE}',restaurant_ids:Array.isArray(ids)?ids.filter(x=>typeof x==='string').slice(0,5):null,
registros:Array.isArray(ids)?ids.slice(0,5).map(reg):[],marca_sessao:localStorage.getItem('merchantDataTimestamps')}})()`;

const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
/** Confere a leitura contra o pino. { ok, motivo, merchant_short_id } — motivo é null só quando ok. */
export function conferirIdentidade(l, pino = PINO_ITAIM) {
  if (!l || l.schema !== SCHEMA_IDENTIDADE || !Array.isArray(l.restaurant_ids) || !Array.isArray(l.registros)) return { ok: false, motivo: 'loja_nao_comprovada' };
  if (l.restaurant_ids.length === 0) return { ok: false, motivo: 'loja_nao_comprovada' };
  if (l.restaurant_ids.length > 1) return { ok: false, motivo: 'multiloja' };
  const [id] = l.restaurant_ids, r = l.registros[0];
  if (id !== pino.merchant_id) return { ok: false, motivo: 'loja_diferente' };
  if (!r || r.id !== pino.merchant_id) return { ok: false, motivo: 'loja_nao_comprovada' };
  if (r.short_id !== pino.short_id || norm(r.rua) !== norm(pino.rua) || r.numero !== pino.numero || String(r.cep ?? '').replace(/\D/g, '') !== pino.cep)
    return { ok: false, motivo: 'loja_diferente' };
  return { ok: true, motivo: null, merchant_short_id: pino.short_id };
}
