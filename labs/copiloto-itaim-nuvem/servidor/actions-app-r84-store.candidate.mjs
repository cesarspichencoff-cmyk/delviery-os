// Candidate D1 migration. Never apply without backup and authenticated bridge tests.
export const schema="CREATE TABLE IF NOT EXISTS app_action_r84 (id TEXT PRIMARY KEY, state TEXT NOT NULL, expires INTEGER NOT NULL, payload TEXT NOT NULL); CREATE UNIQUE INDEX IF NOT EXISTS app_action_r84_one_active ON app_action_r84 ((1)) WHERE state IN ('PREPARING','PREPARED','AUTHORIZED','CLAIMED','UNCERTAIN'); CREATE TABLE IF NOT EXISTS app_action_r84_nonce (nonce TEXT PRIMARY KEY, issued INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS app_action_r84_heartbeat (unit TEXT PRIMARY KEY, observed INTEGER NOT NULL);";
const decode=x=>x?JSON.parse(x.payload):null;
export function createActionStore(db){
 const get=async id=>decode(await db.prepare('SELECT payload FROM app_action_r84 WHERE id=?').bind(id).first());
 return {get,async heartbeat(now){await db.prepare("INSERT INTO app_action_r84_heartbeat(unit,observed) VALUES('ITAIM',?) ON CONFLICT(unit) DO UPDATE SET observed=MAX(observed,excluded.observed)").bind(now).run()},async healthy(now){const r=await db.prepare("SELECT observed FROM app_action_r84_heartbeat WHERE unit='ITAIM'").bind().first();return !!r&&r.observed<=now&&now-r.observed<15000},async next(){return decode(await db.prepare("SELECT payload FROM app_action_r84 WHERE state IN ('PREPARING','AUTHORIZED') ORDER BY expires LIMIT 1").bind().first())},async acceptNonce(nonce,issued,now){await db.prepare('DELETE FROM app_action_r84_nonce WHERE issued<?').bind(now-120000).run();try{const r=await db.prepare('INSERT INTO app_action_r84_nonce(nonce,issued) VALUES(?,?)').bind(nonce,issued).run();return r.meta?.changes===1}catch{return false}},async prepare(r){
  const prev=await get(r.id);if(prev)return prev.code===r.code&&prev.type===r.type&&prev.n===r.n?prev:{state:'INVALID'};
  // Expire requests only before claim; a lost execution result is never replayed.
  await db.prepare("UPDATE app_action_r84 SET state='EXPIRED',payload=json_set(payload,'$.state','EXPIRED') WHERE state IN ('PREPARING','PREPARED','AUTHORIZED') AND expires<=?").bind(r.created).run();
  try{await db.prepare('INSERT INTO app_action_r84(id,state,expires,payload) VALUES(?,?,?,?)').bind(r.id,r.state,r.expires,JSON.stringify(r)).run();return r}catch{return {state:'BUSY_OR_STORE_UNAVAILABLE'}}
 },async transition(id,from,transform,now,allowExpired=false){
  const p=await get(id);if(!p||p.state!==from||(!allowExpired&&p.expires<=now))return {state:'BLOCKED'};
  const next=transform(p),column=next.state==='FINAL'&&next.result==='UNCERTAIN'?'UNCERTAIN':next.state;
  const z=await db.prepare('UPDATE app_action_r84 SET state=?,expires=?,payload=? WHERE id=? AND state=? AND payload=?'+(allowExpired?'':' AND expires>?')).bind(column,next.expires,JSON.stringify(next),id,from,JSON.stringify(p),...(allowExpired?[]:[now])).run();
  return z.meta?.changes===1?next:{state:'BLOCKED'};
 }};
}