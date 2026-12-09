// Q-046 (César, 09/12/2026): o resumo do atendimento sobe do caixa para a nuvem junto do pacote assinado do leitor.
// Fonte: a rota local da 5397 (GET http://127.0.0.1:5397/api/sac/chat?unit_id=ITAIM, a mesma da tela /sac da loja).
// Sai SÓ o que o contrato da revisão 09/12-y aceita (contrato-atendimento-0912-y.mjs, chave a chave fechado):
//   lido_em, parcial, aguardando (conversas de hoje esperando: não lida ou última do cliente), nao_lidas,
//   mais_antiga_min (pela hora da última mensagem, quando veio), antigas (de dias anteriores esperando: só a contagem) e
//   comandas: código iFood das conversas de hoje que o PRÓPRIO Gestor liga a um pedido, com espera, não lida e se o pedido
//   ainda está em andamento (só quando o estado do pedido veio; estado desconhecido fica fora da lista e dentro da contagem).
// Nada de nome, telefone, endereço, trecho, assunto ou horário do pedido. Leitura inválida, de outra loja, sem
// proveniência ou velha (mais de 120 s antes da captura) = nenhum bloco: a nuvem diz "—", nunca "ninguém esperando".
// Antes de devolver, o bloco passa pela MESMA regra do Worker (cópia abaixo): o Worker recusa o pacote inteiro se o bloco
// vier errado, então a ponte só manda o que passaria.
const URL_CHAT = 'http://127.0.0.1:5397/api/sac/chat?unit_id=ITAIM';
const AUTORES = ['loja', 'cliente', 'ifood', 'desconhecido'], FIM = ['CONCLUDED', 'CANCELLED'];
const inteiro = x => Number.isSafeInteger(x) && x >= 0;

// ---- cópia fiel de validAtendimento (servidor/contrato-atendimento-0912-y.mjs); o teste confere que são iguais ----
const ATENDIMENTO_CHAVES='aguardando,antigas,comandas,lido_em,mais_antiga_min,nao_lidas,parcial';
const ITEM_CHAVES='codigo,em_andamento,espera_min,nao_lida';
const MAX_CONVERSAS=500,MAX_COMANDAS=50,MAX_MIN=1440,ATRASO_LEITURA=120000,VALIDADE=180000;
const contagem=x=>Number.isSafeInteger(x)&&x>=0&&x<=MAX_CONVERSAS;
const minutos=x=>x===null||Number.isSafeInteger(x)&&x>=0&&x<=MAX_MIN;
const plano=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
export function validAtendimento(a,capturedAt,now){
 if(!plano(a)||Object.keys(a).sort().join(',')!==ATENDIMENTO_CHAVES)return false;
 if(!Number.isSafeInteger(a.lido_em)||!Number.isSafeInteger(capturedAt)||a.lido_em>capturedAt||capturedAt-a.lido_em>ATRASO_LEITURA)return false;
 if(!Number.isSafeInteger(now)||a.lido_em>now||now-a.lido_em>VALIDADE)return false;
 if(typeof a.parcial!=='boolean'||!contagem(a.aguardando)||!contagem(a.nao_lidas)||!contagem(a.antigas)||a.nao_lidas>a.aguardando)return false;
 if(!minutos(a.mais_antiga_min)||a.aguardando===0&&a.mais_antiga_min!==null)return false;
 if(!Array.isArray(a.comandas)||a.comandas.length>MAX_COMANDAS||a.comandas.length>a.aguardando)return false;
 const vistos=new Set();let naoLidas=0;
 for(const c of a.comandas){
  if(!plano(c)||Object.keys(c).sort().join(',')!==ITEM_CHAVES)return false;
  if(typeof c.codigo!=='string'||!/^\d{4}$/.test(c.codigo)||vistos.has(c.codigo))return false;vistos.add(c.codigo);
  if(!minutos(c.espera_min)||c.espera_min!==null&&a.mais_antiga_min!==null&&c.espera_min>a.mais_antiga_min)return false;
  if(typeof c.nao_lida!=='boolean'||typeof c.em_andamento!=='boolean')return false;
  if(c.nao_lida)naoLidas++;
 }
 return naoLidas<=a.nao_lidas;
}
// ---- fim da cópia ----

/** Da resposta da 5397 ao bloco do contrato, ou null. Pura: mesma régua da tela local (sacListModel). */
export function resumoAtendimento(x, capturedAt) {
  if (x?.schema !== 'deliveryos-sac-chat@1' || x.unit_id !== 'ITAIM' || x.versao !== 'sac-authority-r1') return null;
  if (x.cobertura !== 'previa' || x.nivel !== 'lista' || !['ok', 'parcial'].includes(x.estado_leitura) || !Array.isArray(x.previas) || x.previas.length > MAX_CONVERSAS) return null;
  const prov = x.proveniencia;
  if (prov?.unit_id !== 'ITAIM' || prov.verificada_servidor !== true || prov.vinculo !== 'chave+revisao') return null;
  if (!Number.isSafeInteger(x.lido_em) || !Number.isSafeInteger(capturedAt) || x.lido_em > capturedAt || capturedAt - x.lido_em > ATRASO_LEITURA) return null;
  const vistos = new Set(), hoje = [];let antigas = 0, msgs = 0;
  const conta = {nao_lida: 0, aguardando_resposta: 0, respondida: 0, recebida: 0};
  for (const p of x.previas) {
    if (!p || typeof p.codigo !== 'string' || !(p.codigo === '' || /^\d{4}$/.test(p.codigo)) || (p.codigo && vistos.has(p.codigo)) || p.trecho !== '' || typeof p.antiga !== 'boolean' || !inteiro(p.nao_lidas) || !AUTORES.includes(p.autor)) return null;
    if (p.codigo) vistos.add(p.codigo);
    const estado = p.nao_lidas > 0 ? 'nao_lida' : p.autor === 'cliente' ? 'aguardando_resposta' : p.autor === 'loja' ? 'respondida' : 'recebida';
    if (p.estado !== estado) return null;
    conta[estado]++; msgs += p.nao_lidas;
    if (estado !== 'nao_lida' && estado !== 'aguardando_resposta') continue;
    if (p.antiga) { antigas++; continue; }
    const espera = Number.isSafeInteger(p.ultima_em) && p.ultima_em <= x.lido_em && x.lido_em - p.ultima_em < 86400000 ? Math.min(MAX_MIN, Math.floor((x.lido_em - p.ultima_em) / 60000)) : null;
    const g = p.vinculo === 'gestor' && p.codigo && p.pedido_gestor && typeof p.pedido_gestor === 'object' && typeof p.pedido_gestor.ultimo_evento === 'string' && /^[A-Z_]{3,40}$/.test(p.pedido_gestor.ultimo_evento) ? p.pedido_gestor : null;
    hoje.push({codigo: p.codigo, espera, naoLida: estado === 'nao_lida', pedido: g});
  }
  if (Object.entries(conta).some(([k, v]) => x.contagens?.[k] !== v) || x.contagens?.total !== x.previas.length) return null;
  const parcial = x.integral !== true || x.estado_leitura !== 'ok' || !inteiro(x.nao_lidas_lista) || x.nao_lidas_lista !== msgs;
  const esperas = hoje.map(c => c.espera).filter(m => m !== null);
  const comandas = hoje.filter(c => c.pedido).sort((a, b) => (b.espera ?? -1) - (a.espera ?? -1) || a.codigo.localeCompare(b.codigo)).slice(0, MAX_COMANDAS)
    .map(c => ({codigo: c.codigo, espera_min: c.espera, nao_lida: c.naoLida, em_andamento: !FIM.includes(c.pedido.ultimo_evento)}));
  const bloco = {lido_em: x.lido_em, parcial, aguardando: hoje.length, nao_lidas: hoje.filter(c => c.naoLida).length,
    mais_antiga_min: esperas.length ? Math.max(...esperas) : null, antigas, comandas};
  return validAtendimento(bloco, capturedAt, capturedAt) ? bloco : null;
}

/** Lê a 5397 uma vez (1,5 s no máximo). Qualquer falha = null: a ponte segue com o pacote de sempre. */
export async function readAtendimento(capturedAt) {
  try {
    const r = await fetch(URL_CHAT, {redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(1500)});
    if (r.status !== 200) { await r.body?.cancel(); return null; }
    if (!(r.headers.get('content-type') || '').includes('application/json')) { await r.body?.cancel(); return null; }
    return resumoAtendimento(await r.json(), capturedAt);
  } catch { return null; }
}
