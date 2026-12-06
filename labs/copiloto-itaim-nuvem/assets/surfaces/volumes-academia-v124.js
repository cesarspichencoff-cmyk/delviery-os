// Reconcile two document-based rules without treating either as physical count.
export function regraDeVolumes(o){
 if(o?.retido!==false)return {group:'UNKNOWN',count:null,minimum:null,physical:null};
 const p=o.embalagem,a=o.academia,old=p?.basis==='EXACT_REVISION_DOCUMENT_RULE'&&p.physical_count===null&&p.action_authorized===false?p:null;
 const current=a?.basis==='ACADEMIA_PINNED_EXACT_MATCH'&&a.physical===null&&a.action_authorized===false&&Number.isSafeInteger(a.minimum)&&a.minimum>=1&&a.minimum<=9?a:null;
 const result=(group,count=null,minimum=null,reason=null)=>({group,count,minimum,reason,physical:null});
 if(!current)return old?.review==='MEASURE_EXTERNAL_BAGS'?result('MEASURE_EXTERNAL_BAGS'):old?.review==='ONE_BAG_RULE'?result('ONE_BAG_RULE',1,1):result('UNKNOWN');
 if(old?.review==='ONE_BAG_RULE'&&(current.minimum>=2||current.internal)||old?.review==='MEASURE_EXTERNAL_BAGS'&&!current.internal)return result('RULE_CONFLICT');
 if(current.minimum>=2){if(!current.cans&&!current.bottles)return result('UNKNOWN');return result('MULTIPLE_RULE',current.exact,current.minimum,[current.cans?'6 ou mais latas':null,current.bottles?'Vinho/saquê 720 ml':null].filter(Boolean).join(' + '))}
 if(current.internal)return result('MEASURE_EXTERNAL_BAGS');
 if(current.exact===1)return result('ONE_BAG_RULE',1,1);
 return result('UNKNOWN');
}
