// Teste do registro de sessões da equipe (revisão 07/12-o) sobre SQLite real (node:sqlite), com as tabelas que o registro
// da n usa. Controle: o registro da n (createSessions) NÃO dá sessão persistente ao Salão — é exatamente a diferença.
// Uso: node sessoes-equipe-o.test.mjs <pasta-servidor>
import path from 'node:path';import {pathToFileURL} from 'node:url';import {DatabaseSync} from 'node:sqlite';
const S=path.resolve(process.argv[2]??path.join(import.meta.dirname,'..','servidor'));
const {sessoesEquipe}=await import(pathToFileURL(path.join(S,'sessoes-equipe-o.mjs')).href);
const {createSessions}=await import(pathToFileURL(path.join(S,'firebase-sessions-persist-v3.candidate.mjs')).href);
function d1(){const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE accounts(username TEXT PRIMARY KEY,sector TEXT,kind TEXT,status TEXT,email TEXT UNIQUE,session_version INTEGER);
 CREATE TABLE firebase_identities(email TEXT PRIMARY KEY,subject TEXT NOT NULL,created_at INTEGER);
 CREATE TABLE firebase_sessions(session_hash TEXT PRIMARY KEY,token_hash TEXT,email TEXT,subject TEXT,account_version INTEGER,expires_at INTEGER,created_at INTEGER);
 INSERT INTO accounts VALUES('cesar','gerencia','individual','active','dono@exemplo.test',3),('salao','salao','sector_station','active','salao@exemplo.test',1),('binho','gerencia','individual','active','binho@exemplo.test',1),('sushi','sushi','sector_station','pending_activation',NULL,0),('gerencia','gerencia','sector_station','blocked','coletiva@exemplo.test',1);`);
 return {raw:db,prepare(sql){let a=[];const st={bind(...x){a=x;return st},async first(){return db.prepare(sql).get(...a)??null},async run(){const r=db.prepare(sql).run(...a);return {meta:{changes:r.changes}}},async all(){return {results:db.prepare(sql).all(...a)}}};return st}}}
let agora=1_900_000_000_000;const relogio=()=>agora,seg=()=>Math.floor(agora/1000);
const id=(email,sub)=>({email,subject:sub??'uid-'+email,exp:seg()+3600});
const falhas=[];let total=0;const T=(c,n)=>{total++;if(!c)falhas.push(n)};
{const db=d1(),s=sessoesEquipe(db,relogio);
 const a=await s.issue(id('salao@exemplo.test'),'b'.repeat(64),{persistent:true});T(a?.persistent===true&&a.ttl===7*86400,'salão ativo: sessão de 7 dias');
 T(await s.allows(a.nonce,'b'.repeat(64),id('salao@exemplo.test')),'sessão do salão vale (allows da n)');
 T(!!await s.resume(a.nonce,'b'.repeat(64)),'salão renova');
 const g=await s.issue(id('binho@exemplo.test'),'c'.repeat(64),{persistent:true});T(g?.persistent===true,'gerência individual: 7 dias');
 const c=await s.issue(id('dono@exemplo.test'),'d'.repeat(64),{persistent:true});T(c&&c.persistent===false&&c.ttl<=3600,'César não ganha sessão por esta variante (fica com a n)');
 T(await s.resume(c.nonce,'d'.repeat(64))===null,'César não renova por esta variante');
 const nova=await s.issue(id('nova@exemplo.test'),'e'.repeat(64),{persistent:true});T(nova&&nova.persistent===false&&nova.ttl<=3600,'sem conta: 1 hora, sem renovação');
 T(await s.resume(nova.nonce,'e'.repeat(64))===null,'sem conta não renova');
 const blq=await s.issue(id('coletiva@exemplo.test'),'f'.repeat(64),{persistent:true});T(blq===null,'conta bloqueada não recebe sessão');
 T(await s.issue(id('salao@exemplo.test','outro-uid'),'g'.repeat(64),{persistent:true})===null,'outro UID para o mesmo e-mail recusado');
 db.raw.exec("UPDATE accounts SET session_version=2 WHERE username='salao'");T(await s.resume(a.nonce,'b'.repeat(64))===null&&!await s.allows(a.nonce,'b'.repeat(64),id('salao@exemplo.test')),'troca de versão da conta derruba a sessão');
 const a2=await s.issue(id('salao@exemplo.test'),'h'.repeat(64),{persistent:true});agora+=7*86400e3+1000;T(await s.resume(a2.nonce,'h'.repeat(64))===null,'sessão vencida não renova');
 T(await s.rotate()===false,'rotate desligado');}
{const db=d1(),n=createSessions(db,relogio);const x=await n.issue(id('salao@exemplo.test'),'b'.repeat(64),{persistent:true});T(x&&x.persistent===false,'controle: o registro da n não dá 7 dias ao Salão')}
if(falhas.length){console.error('REPROVADO '+falhas.length+'/'+total+': '+falhas.join(' | '));process.exit(1)}
console.log('APROVADO '+total+'/'+total);
