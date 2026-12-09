// Reservas do Get In na inteligência compartilhada (César, 09/12: "Garanta que as reservas do Get In alimentem a
// inteligência compartilhada e que a Kai utilize informações atualizadas").
// Fonte real (Q-050): a coleta D+1 do Get In no caixa (TataGetinD1) e o agregado diário que o caixa já arquiva
// (schema tata-itaim-reservas-v106). Aqui entra SÓ o agregado: contagens de reservas e pessoas por turno, confirmadas e
// não confirmadas, a hora da coleta e o hash do relatório de origem. Nenhum nome, telefone, observação ou mesa.
// Entra pela ingestão assinada que a previsão diária já usa (mesma chave Ed25519 da ponte, mesma janela de 30 s) e sai
// na mesma leitura /api/previsao-diaria, com a permissão do módulo Previsões. Reserva registrada não é comparecimento
// nem capacidade (scope), e nada daqui tem autoridade operacional.
export const schemaReservas="CREATE TABLE IF NOT EXISTS reservas_dia_r1(day TEXT NOT NULL,captured INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(day,captured));";
export const ENVELOPE='tata.reservas.signed.v1',SCHEMA='tata.reservas.dia.v1',SCOPE='VISIBLE_RESERVATIONS_NOT_ATTENDANCE';
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const dateSP=n=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(n);
const nextDay=d=>new Date(Date.parse(d+'T12:00:00Z')+86400000).toISOString().slice(0,10);
const day=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(Date.parse(x+'T12:00:00Z')).toISOString().slice(0,10)===x;
const K='pessoas,pessoas_confirmadas,pessoas_pendentes,reservas,reservas_confirmadas,reservas_pendentes',KS=K.split(',');
const n0=x=>Number.isSafeInteger(x)&&x>=0&&x<=5000;
const bloco=b=>exact(b,K)&&KS.every(k=>n0(b[k]))&&b.reservas===b.reservas_confirmadas+b.reservas_pendentes&&b.pessoas===b.pessoas_confirmadas+b.pessoas_pendentes;
const DIA_MS=86400000;
/** Contrato do agregado. `now` é o relógio do servidor. A coleta é D+1 (na véspera), então vale até 48 h antes do dia. */
export function validReservas(v,now){
 if(!exact(v,'authority,captured,day,duplicidades,schema,scope,source_sha256,total,turnos,unit')||v.schema!==SCHEMA||v.unit!=='ITAIM'||v.scope!==SCOPE||v.authority!==false||!day(v.day))return false;
 if(!Number.isSafeInteger(v.captured)||v.captured>now||v.captured<Date.parse(v.day+'T00:00:00-03:00')-2*DIA_MS||dateSP(v.captured)>v.day)return false;
 if(!/^[a-f0-9]{64}$/.test(v.source_sha256??'')||!n0(v.duplicidades))return false;
 if(!bloco(v.total)||!exact(v.turnos,'almoco,jantar,outros')||!['almoco','jantar','outros'].every(t=>bloco(v.turnos[t])))return false;
 return KS.every(k=>v.total[k]===v.turnos.almoco[k]+v.turnos.jantar[k]+v.turnos.outros[k]);
}
const out=(s,v)=>Response.json(v,{status:s,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const fromHex=x=>Uint8Array.from(x.match(/../g),b=>parseInt(b,16));
/** z já é o JSON lido e conferido no tamanho pela rota da previsão. Só hoje e amanhã (SP) entram. */
export async function ingestReservas(z,env,n){
 const e=z?.envelope,today=dateSP(n);
 if(!exact(z,'envelope,signature')||!exact(e,'issued,reservas,schema')||e.schema!==ENVELOPE||!Number.isSafeInteger(e.issued)||Math.abs(n-e.issued)>30000||!/^[a-f0-9]{128}$/.test(z.signature??'')||!validReservas(e.reservas,n)||![today,nextDay(today)].includes(e.reservas.day))return out(400,{error:'CONTRACT'});
 const k=env.READER_BRIDGE_PUBLIC_KEY;if(!/^[a-f0-9]{64}$/.test(k??''))return out(503,{error:'KEY'});
 const key=await crypto.subtle.importKey('raw',fromHex(k),{name:'Ed25519'},false,['verify']);
 if(!await crypto.subtle.verify('Ed25519',key,fromHex(z.signature),new TextEncoder().encode(canonical(e))))return out(403,{error:'SIGNATURE'});
 const v=e.reservas,b=canonical(v);
 await env.ACCESS_DB.prepare('INSERT OR IGNORE INTO reservas_dia_r1(day,captured,payload) VALUES(?,?,?)').bind(v.day,v.captured,b).run();
 const prior=await env.ACCESS_DB.prepare('SELECT payload FROM reservas_dia_r1 WHERE day=? AND captured=?').bind(v.day,v.captured).first();
 if(prior?.payload!==b)return out(409,{error:'IMMUTABLE_CONFLICT'});
 return out(200,{accepted:true,day:v.day,captured:v.captured,reservas:v.total.reservas,pessoas:v.total.pessoas});
}
/** A coleta mais recente do dia pedido e do seguinte. Falha de leitura (tabela ausente, linha fora do contrato) vira
 *  null: nunca derruba a leitura da previsão, e ausência nunca vira "zero reservas". */
export async function lerReservas(env,requested,n){
 const um=async d=>{try{const r=await env.ACCESS_DB.prepare('SELECT payload FROM reservas_dia_r1 WHERE day=? AND captured<=? ORDER BY captured DESC LIMIT 1').bind(d,n).first();if(!r)return null;const v=JSON.parse(r.payload);return validReservas(v,n)&&v.day===d?v:null}catch{return null}};
 return {dia:await um(requested),seguinte:await um(nextDay(requested))};
}
