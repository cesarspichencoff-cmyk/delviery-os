import type {TransactionalSqlClient} from "../persistence/sql-client";
export const GPS_SWEEP_MS=5000;
export const GPS_MAX_HEARTBEAT_AGE_SECONDS=30;
/** Candidate only. No coordinates are written to logs. */
export async function sweepGpsDetails(db:TransactionalSqlClient):Promise<number>{
 return db.transaction(async tx=>{
  const deleted=await tx.query<{n:number}>("WITH gone AS (DELETE FROM platform.gps_detail_candidate WHERE expires_at<=clock_timestamp() RETURNING 1) SELECT count(*)::int AS n FROM gone");
  await tx.query("INSERT INTO platform.gps_retention_health_candidate(singleton,last_success) VALUES(true,clock_timestamp()) ON CONFLICT(singleton) DO UPDATE SET last_success=EXCLUDED.last_success");
  return deleted[0].n;
 });
}
export class GpsRetentionScheduler{
 private next=0;
 private active:Promise<boolean>|null=null;
 constructor(private readonly db:TransactionalSqlClient,private readonly now:()=>number=Date.now){}
 tick():Promise<boolean>{
  if(this.active)return this.active;
  if(this.now()<this.next)return Promise.resolve(false);
  this.next=this.now()+GPS_SWEEP_MS;
  this.active=sweepGpsDetails(this.db).then(()=>true,()=>false).finally(()=>{this.active=null});
  return this.active;
 }
}
