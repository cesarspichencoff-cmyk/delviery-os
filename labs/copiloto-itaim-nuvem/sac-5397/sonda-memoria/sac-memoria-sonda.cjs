'use strict';
// SONDA ESTRUTURAL, SÓ LEITURA, da alternativa E2 do SAC: com a gaveta de Conversas FECHADA, a lista de conversas existe
// na memória da página do Gestor? Um único Runtime.evaluate na aba de expedição do Edge do robô (9333), sem clique, sem
// tecla, sem emulação, sem rede. Sai SÓ estrutura: nomes de componente, nomes de chave "nominais" (identificadores
// curtos, sem dígitos em sequência), tipos e contagens. Nunca valores, nunca códigos, nunca texto de cliente.
const http = require('http'), fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'sac-memoria-sonda.json');
const json = c => new Promise((ok, erro) => { http.get({ host: '127.0.0.1', port: 9333, path: c, timeout: 5000 }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => { try { ok(JSON.parse(b)); } catch (e) { erro(e); } }); }).on('error', erro); });
const EXPR = String.raw`(()=>{const t0=performance.now();
const nominal=k=>typeof k==='string'&&/^[A-Za-z_$][A-Za-z_$0-9]{0,40}$/.test(k)&&!/[0-9]{3,}/.test(k);
const chaves=o=>{const ks=Object.keys(o||{});const n=ks.filter(nominal);return {nominais:n.slice(0,40),outras:ks.length-n.length}};
const ALVO=/message|mensag|unread|naoLid|chat|conversation|convers|lastMsg/i;
const vis=e=>!!(e.offsetWidth||e.offsetHeight);
const gaveta=[...document.querySelectorAll('button,[role=tab]')].some(e=>vis(e)&&/^Entregador$/.test((e.innerText||'').trim()));
const rootEl=document.getElementById('root')||document.body.firstElementChild;
const ck=rootEl&&Object.keys(rootEl).find(k=>k.startsWith('__reactContainer$'));
let raiz=ck?rootEl[ck]:null; if(raiz&&raiz.stateNode&&raiz.stateNode.current) raiz=raiz.stateNode.current;
const nomeComp=f=>{const t=f&&f.type;return typeof t==='string'?t:(t&&(t.displayName||t.name))||(t&&t._context?'Provider':null)};
const achados=[];let fibras=0;const vistos=new Set();
const olhar=(onde,comp,nome,v)=>{if(achados.length>=60)return;
  if(Array.isArray(v)&&v.length&&v[0]&&typeof v[0]==='object'){const k=chaves(v[0]);if(ALVO.test(nome||'')||k.nominais.some(x=>ALVO.test(x)))achados.push({onde,comp,nome:nominal(nome)?nome:'(nao_nominal)',tipo:'array',tamanho:v.length,chaves_item:k});}
  else if(v&&typeof v==='object'&&!Array.isArray(v)&&ALVO.test(nome||'')){const k=chaves(v);achados.push({onde,comp,nome:nominal(nome)?nome:'(nao_nominal)',tipo:'objeto',chaves:k});}
  else if(typeof v==='number'&&ALVO.test(nome||''))achados.push({onde,comp,nome,tipo:'numero'});};
const pilha=raiz?[raiz]:[];
while(pilha.length&&fibras<40000&&performance.now()-t0<400){const f=pilha.pop();if(!f||vistos.has(f))continue;vistos.add(f);fibras++;
  const comp=nomeComp(f);const p=f.memoizedProps;
  if(p&&typeof p==='object'&&typeof f.type!=='string')for(const k of Object.keys(p)){if(k==='children')continue;olhar('props',comp,k,p[k]);if(p[k]&&typeof p[k]==='object'&&!Array.isArray(p[k])&&k==='value')for(const j of Object.keys(p[k]).slice(0,80))olhar('context',comp,j,p[k][j]);}
  let h=f.memoizedState,i=0;while(h&&typeof h==='object'&&'memoizedState' in h&&i<30){olhar('hook',comp,'hook'+i,h.memoizedState);if(h.memoizedState&&typeof h.memoizedState==='object'&&!Array.isArray(h.memoizedState))for(const j of Object.keys(h.memoizedState).slice(0,60))olhar('hook_obj',comp,j,h.memoizedState[j]);h=h.next;i++;}
  if(f.sibling)pilha.push(f.sibling);if(f.child)pilha.push(f.child);}
const arm=s=>{const r=[];try{for(let i=0;i<s.length;i++){const k=s.key(i);if(ALVO.test(k))r.push({chave:nominal(k)?k:'(nao_nominal)',bytes:(s.getItem(k)||'').length})}}catch{}return r};
const globais=Object.keys(window).filter(k=>/apollo|redux|store|chat|convers|socket|pusher|firebase|__NEXT|__APP/i.test(k)).filter(nominal).slice(0,30);
return {gaveta_aberta:gaveta,react:!!raiz,fibras,ms:Math.round(performance.now()-t0),achados,localStorage:arm(localStorage),sessionStorage:arm(sessionStorage),globais};})()`;
(async () => {
  const abas = (await json('/json/list')).filter(t => { try { const u = new URL(t.url); return t.type === 'page' && u.origin === 'https://gestordepedidos.ifood.com.br' && u.hash === '#/home/order-display/expedition'; } catch { return false; } });
  if (abas.length !== 1) return fs.writeFileSync(OUT, JSON.stringify({ quando: new Date().toISOString(), erro: 'abas_' + abas.length }));
  const ws = new WebSocket(abas[0].webSocketDebuggerUrl);
  await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = () => erro(new Error('ws')); setTimeout(() => erro(new Error('ws_timeout')), 4000); });
  const r = await new Promise((ok, erro) => { ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id === 1) ok(m); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: EXPR, returnByValue: true } })); setTimeout(() => erro(new Error('eval_timeout')), 6000); });
  ws.close();
  const v = r.result?.result?.value ?? { erro: r.result?.exceptionDetails?.text || 'sem_valor' };
  fs.writeFileSync(OUT, JSON.stringify({ quando: new Date().toISOString(), ...v }, null, 1));
})().catch(e => fs.writeFileSync(OUT, JSON.stringify({ quando: new Date().toISOString(), erro: e.message })));
