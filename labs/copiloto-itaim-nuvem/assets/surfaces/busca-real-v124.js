import {friendlyName} from './tata-cadastro-28nov.js';
// Read-only search and local voice preparation. No network speech fallback, no action execution.
import {lerFala} from './voz-itaim.js';
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const code=s=>/^[A-Za-z0-9]{1,12}$/.test(s),sku=s=>/^[A-Za-z0-9.]{1,32}$/.test(s);
export function parseSearch(raw){
 const q=String(raw??'').trim();if(!q)return {kind:'all',term:''};if(q.length>120)return {kind:'invalid',term:''};
 let m=/^T(\d{3})I([0-9A-Za-z]{1,12})$/i.exec(q);if(m)return {kind:'paired_unverified',term:m[2].toLowerCase()};
 m=/^I([0-9A-Za-z]{1,12})$/.exec(q);if(m)return {kind:'ifood',term:m[1].toLowerCase()};
 m=/^ifood\s+([A-Za-z0-9]{1,12})$/i.exec(q);if(m)return {kind:'ifood',term:m[1].toLowerCase()};
 if(/^(?:teknisa|sequencia|sequência)\b/i.test(q)||/^T\d{3}$/.test(q))return {kind:'teknisa_unavailable',term:''};
 m=/^sku\s+([A-Za-z0-9.]{1,32})$/i.exec(q);if(m&&sku(m[1]))return {kind:'sku',term:m[1].replaceAll('.','').toLowerCase()};
 if(code(q)&&/\d/.test(q))return {kind:'code',term:q.toLowerCase()};
 return {kind:'product',term:normalize(q)};
}
export function matchesSearch(o,p){
 if(p.kind==='all')return true;
 if(['invalid','teknisa_unavailable'].includes(p.kind))return false;
 if(['ifood','code','paired_unverified'].includes(p.kind))return String(o.codigo_curto??'').toLowerCase()===p.term;
 if(p.kind==='sku')return o.itens?.some(i=>[i.sku,i.codigo_arvore].some(k=>typeof k==='string'&&k.replaceAll('.','').toLowerCase()===p.term))??false;
 if(p.kind==='product')return o.itens?.some(i=>normalize(friendlyName(i.codigo_arvore??null,i.sku??null)??i.produto).includes(p.term))??false;
 return false;
}
export function prepareSpeech(transcript,confidence){
 // Reject unrecognized action verbs rather than treating a spoken operational command as search.
 if(/\b(pronto|finalizar|finaliza|enviar|envia|despachar|despacha|cancelar|cancela|confirmar|confirma|liberar|libera|aceitar|aceita|visto|marcar|marca)\b/.test(normalize(transcript)))return {kind:'hold',reason:'Ações operacionais não estão autorizadas. Use uma consulta.'};
 const v=lerFala(transcript,confidence);
 if(!v.confiavel||!Number.isFinite(confidence)||confidence<0.6)return {kind:'hold',reason:'Não foi possível confirmar a fala. Use o teclado.'};
 if(v.intencao==='sacolas')return {kind:'route',menu:'volumes'};
 if(v.intencao==='vence')return v.destino?.vence==='5'?{kind:'route',menu:'atrasos'}:{kind:'hold',reason:'A consulta atual usa uma janela de cinco minutos.'};
 if(['abrir','buscar'].includes(v.intencao)&&v.consulta&&v.consulta.length<=120)return {kind:'query',query:v.consulta};
 return {kind:'hold',reason:'Esta consulta depende de uma fonte ainda não homologada.'};
}
export function localSpeechClass(w){const C=w?.SpeechRecognition??w?.webkitSpeechRecognition;return typeof C==='function'&&typeof C.available==='function'?C:null}
export async function startLocalSpeech(w,{onResult,onStatus,interpret=prepareSpeech}){
 const C=localSpeechClass(w);if(!C){onStatus('Reconhecimento local indisponível. Use o teclado.');return null}
 let recognizer;try{
 // Do not install languages or use the provider/cloud fallback.
 if(await C.available({langs:['pt-BR'],processLocally:true})!=='available'){onStatus('Português local não disponível. Use o teclado.');return null}
 recognizer=new C();if(!('processLocally' in recognizer)){onStatus('Modo local não comprovado. Use o teclado.');return null}
 recognizer.processLocally=true;recognizer.lang='pt-BR';recognizer.continuous=false;recognizer.interimResults=false;recognizer.maxAlternatives=1;
 let ended=false;const stop=()=>{if(ended)return;ended=true;w.clearTimeout(timer);try{recognizer.abort()}catch{}};
 const timer=w.setTimeout(()=>{stop();onStatus('Tempo de escuta encerrado.')},8000);
 recognizer.onresult=e=>{if(ended)return;const a=e.results?.[0]?.[0];if(a)onResult(interpret(a.transcript,a.confidence));else onStatus('Nenhum comando reconhecido. Tente novamente.');stop()};
 recognizer.onerror=()=>{if(ended)return;stop();onStatus('Reconhecimento local interrompido. Use o teclado.')};
 recognizer.onend=()=>{if(ended)return;ended=true;w.clearTimeout(timer);onStatus('Nenhum comando reconhecido. Tente novamente.')};
 recognizer.start();onStatus('Escutando localmente…');return stop;
 }catch{try{recognizer?.abort()}catch{}onStatus('Reconhecimento local indisponível. Use o teclado.');return null}
}
