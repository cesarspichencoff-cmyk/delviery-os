// Revisão 07/12-o — sessão que dura para as contas da equipe (Q-039).
// O registro de sessões da n (firebase-sessions-persist-v3) só torna persistente (7 dias, renovável) a sessão do César; as
// demais duram no máximo 1 hora. Isso derrubaria a cada hora o monitor coletivo do Salão ou do Delivery. Aqui, e só para quem
// a camada o atende (e-mail fora da lista atual), a mesma regra vale para conta ATIVA de setor (estação coletiva) e para
// gerência individual. O César fica de fora desta variante de propósito: a sessão dele continua sendo emitida e renovada pela
// n, sem mudança. Tudo o mais é o registro da n: mesmas tabelas, mesmo hash, mesmo vínculo e-mail ↔ UID, mesma revogação
// por session_version (aprovar ou bloquear derruba a sessão antiga).
import {createSessions} from './firebase-sessions-persist-v3.candidate.mjs';
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const valid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const identityValid=i=>i&&typeof i.email==='string'&&i.email===i.email.toLowerCase()&&i.email.length<=254&&typeof i.subject==='string'&&i.subject.length>0&&i.subject.length<=128&&Number.isSafeInteger(i.exp);
export const EQUIPE="a.status='active' AND a.session_version>0 AND a.username<>'cesar' AND ((a.sector='gerencia' AND a.kind='individual') OR (a.sector IN ('delivery','salao','bar','sushi') AND a.kind='sector_station'))";
export function sessoesEquipe(db,clock=()=>Date.now()){
 const n=createSessions(db,clock),seconds=()=>Math.floor(clock()/1000);
 async function issue(identity,token,{persistent=false}={}){
  if(!identityValid(identity)||typeof token!=='string'||token.length>3500)return null;
  const equipe=persistent?await db.prepare('SELECT 1 AS ok FROM accounts a WHERE a.email=? AND '+EQUIPE).bind(identity.email).first():null;persistent=equipe?.ok===1;
  const now=seconds(),expiry=persistent?now+7*86400:Math.min(identity.exp,now+3600);if(expiry<=now)return null;
  const {email,subject}=identity;
  await db.prepare('INSERT OR IGNORE INTO firebase_identities(email,subject,created_at) VALUES(?,?,?)').bind(email,subject,now).run();
  const binding=await db.prepare('SELECT subject FROM firebase_identities WHERE email=?').bind(email).first();
  if(binding?.subject!==subject)return null;
  const nonce=random(),sessionHash=await hash(nonce),tokenHash=await hash(token);
  await db.prepare('DELETE FROM firebase_sessions WHERE session_hash IN (SELECT session_hash FROM firebase_sessions WHERE expires_at<=? LIMIT 100)').bind(now).run();
  const result=await db.prepare("INSERT INTO firebase_sessions(session_hash,token_hash,email,subject,account_version,expires_at,created_at) SELECT ?,?,i.email,i.subject,a.session_version,?,? FROM firebase_identities i LEFT JOIN accounts a ON a.email=i.email WHERE i.email=? AND i.subject=? AND (a.username IS NULL OR (a.status='active' AND a.session_version>0))").bind(sessionHash,tokenHash,expiry,now,email,subject).run();
  return result.meta?.changes===1?{nonce,ttl:expiry-now,persistent}:null;
 }
 async function resume(nonce,credential){if(!valid(nonce)||typeof credential!=='string'||credential.length>3500)return null;return await db.prepare('SELECT s.email,s.subject,s.expires_at FROM firebase_sessions s JOIN firebase_identities i ON i.email=s.email AND i.subject=s.subject JOIN accounts a ON a.email=s.email WHERE s.session_hash=? AND s.token_hash=? AND s.expires_at>? AND '+EQUIPE+' AND a.session_version=s.account_version').bind(await hash(nonce),await hash(credential),seconds()).first()??null}
 return {issue,allows:n.allows,revoke:n.revoke,resume,rotate:async()=>false};
}
