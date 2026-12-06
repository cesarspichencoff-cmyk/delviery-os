// Counts only; no customer details, commands or inferred order state.
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const num=x=>Number.isSafeInteger(x)&&x>=0&&x<=250;
export function validGestorStatus(x,captured,now=captured){
 if(!keys(x,'authority,coverage,source,source_at,unit,schema,preparo,prontos,rota,aceite,chegada,ativos'.split(',').sort().join(','))||x.schema!=='deliveryos-gestor-status@1'||x.unit!=='ITAIM'||x.source!=='LOCAL_5397_GESTOR_VM'||x.authority!==false||x.coverage!=='ACTIVE_ROWS_RECONCILED')return false;
 if(![x.source_at,captured,now].every(t=>Number.isSafeInteger(t)&&t>0)||x.source_at>captured||captured>now||now-x.source_at>90000)return false;
 return [x.preparo,x.prontos,x.rota,x.aceite,x.chegada,x.ativos].every(num)&&x.ativos===x.preparo+x.prontos+x.rota+x.aceite&&x.chegada<=x.preparo+x.prontos;
}
