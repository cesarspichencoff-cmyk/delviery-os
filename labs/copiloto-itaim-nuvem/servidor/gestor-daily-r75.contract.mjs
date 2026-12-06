const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
export const localDay=t=>fmt.format(t);
export function validGestorDaily(x,t){
 const keys='authority,coverage_complete,day,dinner,lunch,outside,schema,source_at,total,unit';
 return !!(Number.isSafeInteger(t)&&x&&Object.keys(x).sort().join(',')===keys&&x.schema==='deliveryos-gestor-daily@1'&&x.unit==='ITAIM'&&x.authority===false&&x.coverage_complete===false&&Number.isSafeInteger(x.source_at)&&x.source_at>0&&x.source_at<=t&&t-x.source_at<=90000&&x.day===localDay(t)&&x.day===localDay(x.source_at)&&[x.lunch,x.dinner,x.outside,x.total].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000)&&x.lunch+x.dinner+x.outside===x.total);
}
