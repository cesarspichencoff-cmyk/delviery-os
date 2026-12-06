'use strict';
// AMOSTRADOR PASSIVO, SÓ LEITURA, da alternativa E2 do SAC (memória da página, gaveta FECHADA). Um Runtime.evaluate por
// minuto na aba de expedição do Edge do robô (9333) até 23h00 SP: sem clique, sem tecla, sem emulação, sem rede.
// Por amostra grava só números: canais, soma de não lidas, canais com não lidas, maior hora de última mensagem,
// pedidos com hasPendingMessage, o selo do botão de Conversas, gaveta aberta?, e uma ASSINATURA (hash FNV de
// url do canal + id da última mensagem + não lidas) que muda quando QUALQUER conversa muda — inclusive resposta da loja
// com o total de não lidas igual. Na 1ª amostra grava também a ESTRUTURA (nomes de chave) de lastMessage e sender.
// Nada de texto, nome, código de pedido ou url sai daqui.
const http = require('http'), fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'sac-memoria-amostra.jsonl'), FIM = Number(process.env.AMOSTRA_FIM || 2300);
const json = c => new Promise((ok, erro) => { http.get({ host: '127.0.0.1', port: 9333, path: c, timeout: 5000 }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => { try { ok(JSON.parse(b)); } catch (e) { erro(e); } }); }).on('error', erro); });
const hm = () => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(Date.now()); return Number(f.find(x => x.type === 'hour').value + f.find(x => x.type === 'minute').value); };
const EXPR = estrutura => String.raw`(()=>{const t0=performance.now();
const nominal=k=>typeof k==='string'&&/^[A-Za-z_$][A-Za-z_$0-9]{0,40}$/.test(k)&&!/[0-9]{3,}/.test(k);
const vis=e=>!!(e.offsetWidth||e.offsetHeight);
const gaveta=[...document.querySelectorAll('button,[role=tab]')].some(e=>vis(e)&&/^Entregador$/.test((e.innerText||'').trim()));
const rot=[...document.querySelectorAll('button[aria-label]')].map(b=>b.getAttribute('aria-label')||'').find(t=>/^(Conversas com clientes|Voc. tem [0-9]+ mensage)/i.test(t)&&!/Atendimento/i.test(t));
const selo=rot==null?null:(m=>m?Number(m[1]):0)(rot.match(/([0-9]+) mensage/));
const rootEl=document.getElementById('root');const ck=rootEl&&Object.keys(rootEl).find(k=>k.startsWith('__reactContainer$'));
let raiz=ck?rootEl[ck]:null;if(raiz&&raiz.stateNode&&raiz.stateNode.current)raiz=raiz.stateNode.current;
let canais=null,pedidos=null,fibras=0;const pilha=raiz?[raiz]:[],vistos=new Set();
while(pilha.length&&fibras<40000&&(!canais||!pedidos)){const f=pilha.pop();if(!f||vistos.has(f))continue;vistos.add(f);fibras++;
 const p=f.memoizedProps;if(p&&typeof p==='object'){if(!pedidos&&Array.isArray(p.orders)&&p.orders[0]&&'hasPendingMessage' in p.orders[0])pedidos=p.orders;if(!canais&&p.value&&Array.isArray(p.value.allChannels))canais=p.value.allChannels;}
 if(f.sibling)pilha.push(f.sibling);if(f.child)pilha.push(f.child);}
if(!canais)return {gaveta_aberta:gaveta,selo,canais:null,fibras,ms:Math.round(performance.now()-t0)};
let h=2166136261;const mix=s=>{s=String(s);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0}};
let soma=0,comNaoLidas=0,maxUlt=0,semUlt=0;
for(const c of canais){const u=c.lastMessage;mix(c._url||c.url||'');mix(u&&(u.messageId||u.createdAt)||'');mix(c.unreadMessageCount||0);
 soma+=c.unreadMessageCount||0;if(c.unreadMessageCount>0)comNaoLidas++;if(u&&u.createdAt)maxUlt=Math.max(maxUlt,u.createdAt);else semUlt++;}
const out={gaveta_aberta:gaveta,selo,canais:canais.length,nao_lidas_soma:soma,canais_com_nao_lidas:comNaoLidas,ultima_msg_max:maxUlt?new Date(maxUlt).toISOString():null,
 sem_ultima:semUlt,pedidos:pedidos?pedidos.length:null,pedidos_msg_pendente:pedidos?pedidos.filter(o=>o.hasPendingMessage).length:null,assinatura:h.toString(16),fibras,ms:Math.round(performance.now()-t0)};
if(${estrutura}){const c=canais.find(x=>x.lastMessage)||canais[0];const u=c&&c.lastMessage;const ks=o=>Object.keys(o||{}).filter(nominal).slice(0,60);
 out.estrutura={canal_customType_tipo:typeof (c&&c.customType),canal_data_tipo:typeof (c&&c.data),canal_data_json:(()=>{try{return ks(JSON.parse(c.data))}catch{return null}})(),
  canal_nome_tem_codigo4:!!(c&&/#?[0-9]{4}\b/.test(String(c._name||c.name||''))),ultima_msg:ks(u),remetente:ks(u&&u.sender),ultima_msg_tipo:u&&(u.messageType||u._messageType||null)};}
return out;})()`;
async function amostra(estrutura) {
  const abas = (await json('/json/list')).filter(t => { try { const u = new URL(t.url); return t.type === 'page' && u.origin === 'https://gestordepedidos.ifood.com.br' && u.hash === '#/home/order-display/expedition'; } catch { return false; } });
  if (abas.length !== 1) return { erro: 'abas_' + abas.length };
  const ws = new WebSocket(abas[0].webSocketDebuggerUrl);
  try {
    await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = () => erro(new Error('ws')); setTimeout(() => erro(new Error('ws_timeout')), 4000); });
    const r = await new Promise((ok, erro) => { ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id === 1) ok(m); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: EXPR(estrutura), returnByValue: true } })); setTimeout(() => erro(new Error('eval_timeout')), 6000); });
    return r.result?.result?.value ?? { erro: r.result?.exceptionDetails?.text || 'sem_valor' };
  } finally { try { ws.close(); } catch {} }
}
(async () => {
  let primeira = true;
  while (hm() < FIM) {
    let v; try { v = await amostra(primeira); } catch (e) { v = { erro: e.message }; }
    fs.appendFileSync(OUT, JSON.stringify({ quando: new Date().toISOString(), ...v }) + '\n');
    if (!v.erro && v.canais != null) primeira = false;
    await new Promise(r => setTimeout(r, 60000));
  }
})();
