// Server session registry. Never persist raw password, refresh token, ID token or cookie.
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const valid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const identityValid=i=>i&&typeof i.email==='string'&&i.email===i.email.toLowerCase()&&i.email.length<=254&&typeof i.subject==='string'&&i.subject.length>0&&i.subject.length<=128&&Number.isSafeInteger(i.exp);
export function createSessions(db,clock=()=>Date.now()){
 const seconds=()=>Math.floor(clock()/1000);
 async function issue(identity,token,{persistent=false}={}){
  if(!identityValid(identity)||typeof token!=='string'||token.length>3500)return null;
  const owner=persistent?await db.prepare("SELECT 1 AS ok FROM accounts WHERE email=? AND username='cesar' AND sector='gerencia' AND kind='individual' AND status='active'").bind(identity.email).first():null;persistent=owner?.ok===1;const now=seconds(),expiry=persistent?now+7*86400:Math.min(identity.exp,now+3600);if(expiry<=now)return null;
  const {email,subject}=identity;
  // First binding requires an independently verified Firebase email. A different UID
  // cannot silently replace the original binding, even after account deletion/recreation.
  await db.prepare('INSERT OR IGNORE INTO firebase_identities(email,subject,created_at) VALUES(?,?,?)').bind(email,subject,now).run();
  const binding=await db.prepare('SELECT subject FROM firebase_identities WHERE email=?').bind(email).first();
  if(binding?.subject!==subject)return null;
  const nonce=random(),sessionHash=await hash(nonce),tokenHash=await hash(token);
  await db.prepare('DELETE FROM firebase_sessions WHERE session_hash IN (SELECT session_hash FROM firebase_sessions WHERE expires_at<=? LIMIT 100)').bind(now).run();
  const result=await db.prepare("INSERT INTO firebase_sessions(session_hash,token_hash,email,subject,account_version,expires_at,created_at) SELECT ?,?,i.email,i.subject,a.session_version,?,? FROM firebase_identities i LEFT JOIN accounts a ON a.email=i.email WHERE i.email=? AND i.subject=? AND (a.username IS NULL OR (a.status='active' AND a.session_version>0))").bind(sessionHash,tokenHash,expiry,now,email,subject).run();
  return result.meta?.changes===1?{nonce,ttl:expiry-now,persistent}:null;
 }
 async function allows(nonce,token,identity){
  if(!valid(nonce)||typeof token!=='string'||!identityValid(identity))return false;
  const now=seconds();
  const row=await db.prepare("SELECT 1 AS ok FROM firebase_sessions s JOIN firebase_identities i ON i.email=s.email AND i.subject=s.subject LEFT JOIN accounts a ON a.email=s.email WHERE s.session_hash=? AND s.token_hash=? AND s.email=? AND s.subject=? AND s.expires_at>? AND ((a.username IS NULL AND s.account_version IS NULL) OR (a.status='active' AND a.session_version=s.account_version))").bind(await hash(nonce),await hash(token),identity.email,identity.subject,now).first();
  return row?.ok===1;
 }
 async function revoke(nonce){if(!valid(nonce))return;await db.prepare('DELETE FROM firebase_sessions WHERE session_hash=?').bind(await hash(nonce)).run()}
 async function resume(nonce,credential){if(!valid(nonce)||typeof credential!=='string'||credential.length>3500)return null;return await db.prepare("SELECT s.email,s.subject,s.expires_at FROM firebase_sessions s JOIN firebase_identities i ON i.email=s.email AND i.subject=s.subject JOIN accounts a ON a.email=s.email WHERE s.session_hash=? AND s.token_hash=? AND s.expires_at>? AND a.status='active' AND a.username='cesar' AND a.sector='gerencia' AND a.kind='individual' AND a.session_version=s.account_version").bind(await hash(nonce),await hash(credential),seconds()).first()??null}
async function rotate(nonce,oldCredential,newCredential,identity){if(!await resume(nonce,oldCredential)||!await allows(nonce,oldCredential,identity))return false;if(oldCredential===newCredential)return true;const x=await db.prepare("UPDATE firebase_sessions SET token_hash=? WHERE session_hash=? AND token_hash=? AND email=? AND subject=? AND expires_at>? AND EXISTS(SELECT 1 FROM accounts a WHERE a.email=firebase_sessions.email AND a.status='active' AND a.session_version=firebase_sessions.account_version)").bind(await hash(newCredential),await hash(nonce),await hash(oldCredential),identity.email,identity.subject,seconds()).run();return x.meta?.changes===1}
return {issue,allows,revoke,resume,rotate};
}
