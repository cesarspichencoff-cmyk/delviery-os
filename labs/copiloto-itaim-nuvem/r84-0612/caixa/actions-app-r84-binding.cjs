'use strict';
// Pure adapter: a verified command from the authenticated transport must bind the
// same current Gestor identity/revision checked by the existing supervisor.
// 06/12 (missão final): AVISO aceita 2 a 9 sacolas (o núcleo já aceita 2..9); a frase de confirmação carrega a
// contagem e, para 2, é a mesma de antes (MONTAGEM_2_SACOLAS_CONFIRMADA).
const crypto=require('node:crypto'),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const validCode=x=>typeof x==='string'&&/^\d{4}$/.test(x);
const validN=(t,n)=>t==='AVISO'?Number.isInteger(n)&&n>=2&&n<=9:n===null;
function prepareProof(v){if(v?.blocked||!v?.pedido||!Number.isSafeInteger(v.sourceAt)||!(/^[a-f0-9-]{36}$/.test(v.pedido.idInterno))||!(/^[a-f0-9]{64}$/.test(v.pedido.revisao)))return null;return{identity:hash(v.pedido.idInterno),revision:v.pedido.revisao,sourceAt:v.sourceAt}}
function validClaim(c,now=Date.now()){return c&&c.unit==='ITAIM'&&/^[a-f0-9]{32}$/.test(c.id||'')&&validCode(c.code)&&['PRONTO','AVISO'].includes(c.type)&&validN(c.type,c.n)&&Number.isSafeInteger(c.confirmedAt)&&Number.isSafeInteger(c.expires)&&c.confirmedAt<=now&&now<c.expires&&c.expires-c.confirmedAt<=30000&&/^[a-f0-9]{64}$/.test(c.proof?.identity||'')&&/^[a-f0-9]{64}$/.test(c.proof?.revision||'')&&Number.isSafeInteger(c.proof?.sourceAt)&&c.proof.sourceAt<=c.confirmedAt&&now-c.proof.sourceAt<=90000}
function matches(c,v,now=Date.now()){const p=prepareProof(v);return validClaim(c,now)&&p&&p.identity===c.proof.identity&&p.revision===c.proof.revision&&p.sourceAt<=now&&now-p.sourceAt<=90000}
function confirmation(c){return c.type==='AVISO'?'MONTAGEM_'+c.n+'_SACOLAS_CONFIRMADA':'PEDIDO_INTEGRALMENTE_CONFERIDO'}
// 06/12: o núcleo que recusou na revalidação (estado 'bloqueado') não agiu: BLOCKED, nunca incerto. 'pronto_no_gestor' é o
// clique aceito pelo Gestor; a comprovação pelo READY_TO_PICKUP segue no próprio núcleo (e suspende o tipo se não vier).
function result(r){if(r?.actionAttempted!==true)return 'BLOCKED';if(r.state!=='RESULT_RECEIVED')return 'UNCERTAIN';if(r.result?.estado==='bloqueado')return 'BLOCKED';const z=r.result?.resultado;return ({pronto_confirmado:'CONFIRMED',pronto_no_gestor:'CONFIRMED',ja_pronto:'ALREADY_READY',enviado:'SENT',ja_enviado:'ALREADY_SENT',incerto:'UNCERTAIN'})[z]??(['sem_detalhe','sem_chat','sem_botao','sem_botao_enviar','acao_revogada','gaveta_aberta','identidade_divergente','sem_login','sem_gestor'].includes(z)?'BLOCKED':'UNCERTAIN')}
module.exports={prepareProof,validClaim,matches,confirmation,result,validN};
