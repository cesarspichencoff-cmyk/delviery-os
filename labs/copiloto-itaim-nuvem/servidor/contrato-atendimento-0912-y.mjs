// Revisão 09/12-y — Q-046 (César, 09/12/2026): o resumo do atendimento sobe do caixa para a nuvem, assinado no mesmo
// pacote do leitor (bloco opcional `atendimento`). Só contagem, espera e o código iFood das conversas que o próprio Gestor
// liga a um pedido. Nenhum nome, telefone, endereço, trecho ou assunto: o chave a chave é FECHADO e o código é de 4 dígitos.
//   lido_em ............ instante da leitura do chat (servidor 5397, no caixa); no máximo 120 s antes da captura
//   parcial ............ a lista do chat não veio inteira: as contagens são "pelo menos"
//   aguardando ......... conversas DE HOJE esperando resposta (não lida, ou a última mensagem é do cliente)
//   nao_lidas .......... dessas, as não lidas
//   mais_antiga_min .... a espera da mais antiga delas, medida em lido_em; null quando a hora não veio
//   antigas ............ conversas de dias anteriores ainda sem resposta na lista (só a contagem; não são espera de hoje)
//   comandas ........... as de hoje com vínculo comprovado pelo Gestor: código iFood, espera, não lida, pedido em andamento
// Bloco ausente, inválido ou velho (lido_em a mais de 180 s do relógio da leitura) não chega à tela: ela diz "—".
import * as old from './contrato-gestor-dispatch-overview-r77.candidate.mjs';
export * from './contrato-gestor-dispatch-overview-r77.candidate.mjs';

export const ATENDIMENTO_CHAVES='aguardando,antigas,comandas,lido_em,mais_antiga_min,nao_lidas,parcial';
const ITEM_CHAVES='codigo,em_andamento,espera_min,nao_lida';
const MAX_CONVERSAS=500,MAX_COMANDAS=50,MAX_MIN=1440,ATRASO_LEITURA=120000,VALIDADE=180000;
const contagem=x=>Number.isSafeInteger(x)&&x>=0&&x<=MAX_CONVERSAS;
const minutos=x=>x===null||Number.isSafeInteger(x)&&x>=0&&x<=MAX_MIN;
const plano=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;

/** O bloco em si, contra o instante da captura (`capturedAt`) e o relógio de quem lê (`now`). */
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

// Na entrada, o bloco é medido contra a própria captura (nunca derruba o pacote inteiro por atraso de rede); a validade
// contra o relógio fica para a leitura.
export function validateDetail(v,now){
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const {atendimento,...base}=v;
 return old.validateDetail(base,now)&&(!Object.hasOwn(v,'atendimento')||validAtendimento(atendimento,v.captured_at,v.captured_at));
}
// Leitura: o resto do pacote segue a regra de antes, byte a byte; o atendimento entra só se ainda for válido agora.
export function readDetail(v,now){
 if(!v||!validateDetail(v,v.captured_at))return null;
 const {atendimento,...base}=v,o=old.readDetail(base,now);
 if(!o)return null;
 if(Object.hasOwn(v,'atendimento')&&validAtendimento(atendimento,o.captured_at,now))o.atendimento=atendimento;
 return o;
}
export async function verifyDetail(e,sig,key,now){
 if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).sort().join(',')!=='issued_at,observation,schema,sequence,source'||e.schema!=='deliveryos-signed-detail@1'||e.source!=='itaim-reader-detail'||!Number.isSafeInteger(e.sequence)||e.sequence!==e.observation?.captured_at||!Number.isSafeInteger(e.issued_at)||e.issued_at>now||now-e.issued_at>60000||e.issued_at<e.sequence||!validateDetail(e.observation,now)||Object.hasOwn(e.observation,'revision_observations')&&!old.validRevisionObservations(e.observation.revision_observations,e.observation.captured_at,now,e.observation.delivery)||!(sig instanceof Uint8Array)||sig.length!==64)return false;
 try{return await crypto.subtle.verify('Ed25519',key,sig,old.bytes(e))}catch{return false}
}
