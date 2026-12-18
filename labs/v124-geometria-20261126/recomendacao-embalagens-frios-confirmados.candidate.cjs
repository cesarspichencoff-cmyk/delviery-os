'use strict';
// Consolidated advisory candidate; 1500 model by human-confirmed food type. No production effects.
const geometry=require('./motor-geometria-modelos-confirmados.candidate.cjs');

const overlay=(()=>{const module={exports:{}};
// Human confirmation in conversation 26/11/2026; exact names only; packaging overlay, not product/kit/print authority.
const m=geometry;
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const rules=Object.freeze({'letra a - comb exec sushi':{box:'750',temp:'frio'},'letra b - comb exec sushi + sashimi':{box:'750',temp:'frio'},'shimeji':{box:'650',temp:'quente'},'ebi spicy':{box:'650',temp:'quente'},'gohan':{box:'650',temp:'frio'},'shitake':{box:'650',temp:'quente'},'choux cream':{box:'450',temp:'frio'},'wasabi':{box:'POT_HYP',temp:'frio'},'tare':{box:'POT_HYP',temp:'frio'},'gengibre porcao':{box:'POT_HYP',temp:'neutro'}});
function applyConfirmedBoxes(groups){
 if(!Array.isArray(groups))return {groups:[],confirmed:[],invalid:true};
 const confirmed=[];
 const result=groups.map(g=>{
  if(!((g?.kind==='desconhecida'&&g.status==='UNKNOWN'&&g.box==null&&g.boxes==null)||(g?.kind==='sem_caixa'&&g.category==='nao_producao'&&g.status==='PROVEN_OPERATIONAL_DOCUMENT'&&g.box==null&&g.boxes===0&&g.products?.length===1&&normalize(g.products[0].name)==='gengibre porcao'))||!Array.isArray(g.products)||g.products.length!==1||g.complement_status==='UNKNOWN')return g;
  const p=g.products[0],n=normalize(p.name),rule=Object.hasOwn(rules,n)?rules[n]:null;
  if(!rule||g.temp!==rule.temp||!Number.isSafeInteger(p.quantity)||p.quantity<1||p.quantity>100||p.quantity!==g.count)return g;
  confirmed.push({name:n,box:rule.box,quantity:p.quantity});
  return {...g,box:rule.box,boxes:p.quantity,status:'HUMAN_CONFIRMED_BOX_20261126',source:'CESAR_CURRENT_20261126'};
 });
 return {groups:result,confirmed,invalid:false};
}
function simulateConfirmed(groups,bags,opts){
 const a=applyConfirmedBoxes(groups);
 // A size based on previously unknown boxes is not authoritative for a newly completed composition.
 const old=a.confirmed.length?{minimum:bags?.minimum,internal_separation_required:bags?.internal_separation_required}:bags;
 const out=m.simulate(a.groups,old,opts);
 return {...out,confirmedBoxRules:a.confirmed,kitDecisionChanged:false,physicalConfirmed:false,actionAuthorized:false};
}
module.exports={applyConfirmedBoxes,simulateConfirmed};
return module.exports;})();

const geometryAdvice=(()=>{const module={exports:{}};
// Uses existing dimensional engine and exact-name human mappings. Advice only.
const m=geometry,{applyConfirmedBoxes}=overlay;
const sizes=['P','M','G'],rank=s=>sizes.indexOf(s),dims=[];for(const l of [140,155,160,170])for(const w of [80,90,95,100])dims.push([l,w,40]);
const bagSignature=p=>p.map(b=>b.size).sort().join('+'),partitionSignature=p=>p.map(b=>b.size+':'+[...b.items].sort((a,b)=>a-b).join(',')).sort().join('|');
const result=(state,extra={})=>({schema:'deliveryos.packaging-advice@1',state,physicalConfirmed:false,actionAuthorized:false,...extra});
function recommend(groups,bags={},kits='UNKNOWN',diagnosticProfiles=null){
 if(!Array.isArray(groups)||!groups.length||groups.length>200||groups.some(g=>!g||typeof g!=='object'||!Array.isArray(g.products)||!g.products.length))return result('SOURCE_INCOMPLETE',{reasons:['INVALID_OR_EMPTY_GROUPS']});
 const a=applyConfirmedBoxes(groups),g=a.groups;
 const b=m.boxes(g,{hypotheses:true,variant1500:'HUMAN_BY_TEMP'}),other=b;
 if(b.missing.length||other.missing.length||!b.items.length)return result('SOURCE_INCOMPLETE',{reasons:[...new Set([...b.missing,...other.missing].map(x=>x.split(':')[0]))]});
 if(b.items.length>30||other.items.length!==b.items.length)return result('REVIEW',{reasons:['BOUNDED_SEARCH']});
 const hasPot=b.items.some(x=>x.model==='POT_HYP'),has450=b.items.some(x=>x.model==='BOX450_HYP'),hasCan=b.items.some(x=>x.model==='CAN350_HYP'),has1500=b.items.some(x=>x.ml===1500);
 const min=Number.isSafeInteger(bags.minimum)&&bags.minimum>=1?bags.minimum:1,exact=bags.exact_bag_count_status==='FACT'&&Number.isSafeInteger(bags.exact_bag_count)?bags.exact_bag_count:null,prior=bags.size_status==='FACT'&&sizes.includes(bags.size)?bags.size:null;
 const assumptions=['BAG_INTERNAL_CLEARANCE_ESTIMATED','STACK_SUPPORT_AND_LOAD_NOT_VERIFIED','KIT_HEADROOM_ESTIMATED','THERMAL_GAP_NOT_VALIDATED',...(has450?['BOX450_DIMENSIONS_ESTIMATED']:[]),...(hasCan?['CAN350_DIMENSIONS_ESTIMATED']:[]),...(hasPot?['POT_DIMENSIONS_ESTIMATED']:[]),...(has1500?['BOX1500_MODEL_HUMAN_CONFIRMED']:[])];
 const legacy={size:prior,minimum:min,exact},enforcedSize=a.confirmed.length?null:prior,common={assumptions,legacy,legacySizeIncomplete:!!(prior&&a.confirmed.length),kitStatus:kits,confirmedMappings:a.confirmed.length};
 if(min>9||exact!==null&&(exact<min||exact>9))return result('REVIEW',{...common,reasons:['LEGACY_CONSTRAINT_INVALID']});
 const scenarios=[],partitions=new Map(),allIds=b.items.map(x=>x.id),cans=b.items.filter(x=>x.model==='CAN350_HYP').map(x=>x.id),requiresCanSplit=cans.length>=6&&cans.length<allIds.length;
 const admissible=p=>Array.isArray(p)&&p.length>=min&&(exact===null||p.length===exact)&&p.length<=9&&p.every(t=>sizes.includes(t.size)&&Array.isArray(t.items)&&t.items.length&&(!requiresCanSplit||t.items.every(i=>cans.includes(i))||t.items.every(i=>!cans.includes(i))))&&p.flatMap(t=>t.items).length===allIds.length&&new Set(p.flatMap(t=>t.items)).size===allIds.length&&p.flatMap(t=>t.items).every(i=>allIds.includes(i))&&(!enforcedSize||p.length!==1||p[0].size===enforcedSize);
 const add=p=>{if(admissible(p)){const v=p.map(t=>({size:t.size,items:[...t.items]}));partitions.set(partitionSignature(v),v)}};
 for(const model of [b])for(const dim of has450?dims:[null])for(const pot of hasPot?[[40,40,20],[55,55,30],[70,70,40]]:[null])for(const profile of (diagnosticProfiles??m.PROFILES)){
  const items=model.items.map(i=>({...i,d:dim&&i.model==='BOX450_HYP'?[...dim]:pot&&i.model==='POT_HYP'?[...pot]:[...i.d]}));
  const plan=m.plan(items,profile,{minimum:min,exact,knownSize:enforcedSize});
  scenarios.push({items,profile,plan});if(plan.state==='FIT_SIMULATED')add(plan.bags);
 }
 // Search a common allocation, not just the independent minimum of each scenario.
 for(const size of sizes)add([{size,items:allIds}]);
 if(min>=2||requiresCanSplit){const groups=requiresCanSplit?[allIds.filter(i=>!cans.includes(i)),cans]:[allIds.slice(0,Math.ceil(allIds.length/2)),allIds.slice(Math.ceil(allIds.length/2))];for(const s of sizes)for(const t of sizes)add([{size:s,items:groups[0]},{size:t,items:groups[1]}])}
 const ordered=[...partitions.values()].sort((p,q)=>p.length-q.length||p.reduce((s,x)=>s+rank(x.size),0)-q.reduce((s,x)=>s+rank(x.size),0)||partitionSignature(p).localeCompare(partitionSignature(q)));
 const tested=new Map(),cache=new Map(),fits=(p,s)=>p.every(bag=>{const items=s.items.filter(i=>bag.items.includes(i.id));const k=JSON.stringify([bag.size,s.profile,items.map(i=>[i.id,i.d,i.temp,i.noStack])]);if(!cache.has(k)){const f=m.fit(items,bag.size,s.profile,5000);cache.set(k,f.state==='FIT_SIMULATED'&&m.validate(items,bag.size,s.profile,f.stacks))}return cache.get(k)});
 // Preserve the explicit human capacity rule, even where the sensitivity model is tighter.
 const four450=b.items.length===4&&b.items.every(i=>i.ml===450&&i.temp===b.items[0].temp)&&min===1&&(exact===null||exact===1)&&(!enforcedSize||enforcedSize==='P');
 let chosen=null;
 for(const p of ordered.slice(0,32)){const passes=scenarios.every(s=>fits(p,s));tested.set(partitionSignature(p),passes);if(passes){chosen=p;break}}
 const base={...common,scenarioCount:scenarios.length,allocationsTested:tested.size,individualPatterns:[...new Set(scenarios.map(s=>s.plan.state==='FIT_SIMULATED'?bagSignature(s.plan.bags):'NO_WITNESS'))]};
 if(four450){const p=[{size:'P',items:allIds}];return result('HUMAN_RULE_REFERENCE',{...base,suggestion:['P'],allScenariosFit:scenarios.every(s=>fits(p,s)),reviewRequired:true,reasons:['PRESERVE_FOUR_450_RULE']})}
 if(!chosen)return result('REVIEW',{...base,reasons:[...(scenarios.some(s=>s.plan.state!=='FIT_SIMULATED')?['SCENARIO_WITHOUT_WITNESS']:[]),...(enforcedSize||exact!==null?['LEGACY_CONSTRAINT_RETAINED']:[]),'NO_COMMON_ALLOCATION_FOUND'],suggestion:null,reviewRequired:true});
 return result('CONSISTENT_SIMULATION',{...base,suggestion:chosen.map(b=>b.size),allScenariosFit:true,allocation:chosen.map(b=>({size:b.size,boxes:b.items.length})),reviewRequired:true,reasons:[...(kits==='FACT'?[]:['KIT_COUNT_UNCONFIRMED']),...(hasCan?['CAN_DIMENSIONS_UNMEASURED']:[]),...(hasPot?['POT_DIMENSIONS_UNMEASURED']:[]),...(common.legacySizeIncomplete?['LEGACY_SIZE_FROM_INCOMPLETE_COMPOSITION']:[])]});
}
module.exports={recommend};
return module.exports;})();

const humanAdvice=(()=>{const module={exports:{}};
// Narrow documented capacity references, not geometric or physical proof.
const {recommend:base}=geometryAdvice;
const {applyConfirmedBoxes}=overlay;
function recommend(groups,bags={},kits='UNKNOWN'){
 const old=base(groups,bags,kits);
 // Human-confirmed exception: one cold 350ml can may rest on one cold 450ml box in P.
 // Keep general can geometry/stack restrictions for all other combinations.
 if(Array.isArray(groups)&&groups.length===2&&old.state!=='SOURCE_INCOMPLETE'&&bags.minimum===1&&(bags.exact_bag_count_status!=='FACT'||bags.exact_bag_count===1)){
  const g=applyConfirmedBoxes(groups).groups,norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
  const food=g.find(x=>x&&String(x.box)==='450'&&x.boxes===1&&x.temp==='frio'&&x.complement_status!=='UNKNOWN'&&['FACT','PROVEN_OPERATIONAL_DOCUMENT','DERIVED_FROM_PROVEN_CAPACITIES','PROVEN_CURRENT_HUMAN_RULE','HUMAN_CONFIRMED_BOX_20261126'].includes(x.status)&&Array.isArray(x.products)&&x.products.length&&x.products.every(p=>p&&typeof p.name==='string'&&p.name.trim()&&Number.isSafeInteger(p.quantity)&&p.quantity>0));
  const can=g.find(x=>x?.kind==='sem_caixa'&&x.category==='bebida'&&x.status==='PROVEN_OPERATIONAL_DOCUMENT'&&x.temp==='neutro'&&x.box===null&&x.boxes===0&&x.count===1&&x.complement_status!=='UNKNOWN'&&x.products?.length===1&&x.products[0].quantity===1&&/^(?:coca cola zero|sprite) 350ml(?: - un)?$/.test(norm(x.products[0].name)));
  const prior=bags.size_status==='FACT'?bags.size:null,conflict=!!(prior&&prior!=='P'),specific=/content-source\/human-current/i.test(String(bags.size_source??''))||/caso humano|confirmado por cesar|regra humana geral/i.test(String(bags.size_why??''));
  if(food&&can&&!(conflict&&specific))return {...old,state:'HUMAN_RULE_REFERENCE',suggestion:['P'],referenceRule:'COLD_CAN350_ON_COLD_450_P',legacy:{size:prior,minimum:bags.minimum,exact:bags.exact_bag_count_status==='FACT'?bags.exact_bag_count:null},legacySizeConflict:conflict,allScenariosFit:false,allocation:undefined,placementReference:'ONE_COLD_CAN_ON_450_BOX',reviewRequired:true,reasons:['HUMAN_CONFIRMED_COLD_CAN_ON_BOX',...(conflict?['LEGACY_SIZE_CONFLICT_EXPLICIT']:[]),...(kits==='FACT'?[]:['KIT_COUNT_UNCONFIRMED'])],physicalConfirmed:false,actionAuthorized:false};
 }
 // 26/11: four further cold compositions explicitly confirmed.
 if(Array.isArray(groups)&&groups.length&&old.state!=='SOURCE_INCOMPLETE'&&bags.minimum===1&&(bags.exact_bag_count_status!=='FACT'||bags.exact_bag_count===1)){
  const g=applyConfirmedBoxes(groups).groups;
  const valid=g.every(x=>x&&['FACT','PROVEN_OPERATIONAL_DOCUMENT','DERIVED_FROM_PROVEN_CAPACITIES','PROVEN_CURRENT_HUMAN_RULE','HUMAN_CONFIRMED_BOX_LAYOUT_20261126','HUMAN_CONFIRMED_BOX_20261126'].includes(x.status)&&x.complement_status!=='UNKNOWN'&&Number.isSafeInteger(x.boxes)&&x.boxes>0&&Array.isArray(x.products)&&x.products.length>0&&x.products.every(p=>p&&typeof p.name==='string'&&p.name.trim()&&Number.isSafeInteger(p.quantity)&&p.quantity>0)&&x.temp==='frio');
  const total=valid?g.reduce((n,x)=>n+x.boxes,0):0;
  if(total===2||total===3){
   const key=g.flatMap(x=>Array(x.boxes).fill(String(x.box).replaceAll('.',''))).sort((a,b)=>Number(a)-Number(b)).join('+');
   const rule=({'240+450+450':['P','COLD_240_TWO_450_P'],'750+1500':['G','COLD_1500_750_G'],'450+1500':['G','COLD_1500_450_G'],'240+1500':['G','COLD_1500_240_G']})[key];
   if(rule){
    const [size,referenceRule]=rule,prior=bags.size_status==='FACT'?bags.size:null,conflict=!!(prior&&prior!==size),specific=/content-source\/human-current/i.test(String(bags.size_source??''))||/caso humano|confirmado por cesar|regra humana geral/i.test(String(bags.size_why??''));
    if(!(conflict&&specific))return {...old,state:'HUMAN_RULE_REFERENCE',suggestion:[size],referenceRule,legacy:{size:prior,minimum:bags.minimum,exact:bags.exact_bag_count_status==='FACT'?bags.exact_bag_count:null},legacySizeConflict:conflict,allScenariosFit:false,allocation:undefined,internalSeparationRequired:false,reviewRequired:true,reasons:['HUMAN_CONFIRMED_COLD_COMPOSITION',...(conflict?['LEGACY_SIZE_CONFLICT_EXPLICIT']:[]),...(kits==='FACT'?[]:['KIT_COUNT_UNCONFIRMED'])],physicalConfirmed:false,actionAuthorized:false};
   }
  }
 }
 // 26/11: explicit human confirmation of exactly two boxes; no extrapolation to extras.
 if(Array.isArray(groups)&&groups.length&&old.state!=='SOURCE_INCOMPLETE'&&bags.minimum===1&&(bags.exact_bag_count_status!=='FACT'||bags.exact_bag_count===1)){
  const a=applyConfirmedBoxes(groups),g=a.groups;
  const valid=g.every(x=>x&&['FACT','PROVEN_OPERATIONAL_DOCUMENT','DERIVED_FROM_PROVEN_CAPACITIES','PROVEN_CURRENT_HUMAN_RULE','HUMAN_CONFIRMED_BOX_LAYOUT_20261126','HUMAN_CONFIRMED_BOX_20261126'].includes(x.status)&&x.complement_status!=='UNKNOWN'&&Number.isSafeInteger(x.boxes)&&x.boxes>0&&Array.isArray(x.products)&&x.products.length>0&&x.products.every(p=>p&&typeof p.name==='string'&&p.name.trim()&&Number.isSafeInteger(p.quantity)&&p.quantity>0)&&['frio','quente'].includes(x.temp));
  if(valid&&g.reduce((n,x)=>n+x.boxes,0)===2){
   const key=g.flatMap(x=>Array(x.boxes).fill(String(x.box).replaceAll('.','')+':'+x.temp)).sort().join('+');
   const rule=({'450:frio+750:frio':['M','PAIR_450_750_COLD_M',false],'240:frio+450:frio':['P','PAIR_240_450_COLD_P',false],'450:frio+650:quente':['M','PAIR_450_COLD_650_HOT_M',true]})[key];
   if(rule){
    const [size,referenceRule,separate]=rule,prior=bags.size_status==='FACT'?bags.size:null,conflict=!!(prior&&prior!==size);
    // Do not override conflicting, independently confirmed specific human case.
    const specific=/content-source\/human-current/i.test(String(bags.size_source??''))||/caso humano|confirmado por cesar|regra humana geral/i.test(String(bags.size_why??''));
    if(!(conflict&&specific)){
     return {...old,state:'HUMAN_RULE_REFERENCE',suggestion:[size],referenceRule,legacy:{size:prior,minimum:bags.minimum,exact:bags.exact_bag_count_status==='FACT'?bags.exact_bag_count:null},legacySizeConflict:conflict,allScenariosFit:false,allocation:undefined,internalSeparationRequired:separate,reviewRequired:true,reasons:['HUMAN_CONFIRMED_PAIR_CAPACITY',...(separate?['KEEP_HOT_COLD_SEPARATE_INSIDE_BAG']:[]),...(conflict?['LEGACY_SIZE_CONFLICT_EXPLICIT']:[]),...(kits==='FACT'?[]:['KIT_COUNT_UNCONFIRMED'])],physicalConfirmed:false,actionAuthorized:false};
    }
   }
  }
 }
 if(old.state!=='REVIEW'||!Array.isArray(groups)||!groups.length||bags.size_status!=='FACT'||bags.minimum!==1||bags.exact_bag_count_status!=='FACT'||bags.exact_bag_count!==1)return old;
 const a=applyConfirmedBoxes(groups);if(a.confirmed.length)return old;
 const g=a.groups;if(!g.every(x=>x&&['FACT','PROVEN_OPERATIONAL_DOCUMENT','DERIVED_FROM_PROVEN_CAPACITIES','PROVEN_CURRENT_HUMAN_RULE','HUMAN_CONFIRMED_BOX_LAYOUT_20261126'].includes(x.status)&&x.complement_status!=='UNKNOWN'&&Number.isSafeInteger(x.boxes)&&x.boxes>0&&Array.isArray(x.products)&&x.products.length>0&&['frio','quente'].includes(x.temp)))return old;
 const count=g.reduce((n,x)=>n+x.boxes,0),sameTemp=g.every(x=>x.temp===g[0].temp),ml=n=>g.every(x=>Number(String(x.box).replaceAll('.',''))===n);
 let rule=null;if(sameTemp&&ml(450)&&count<=4&&bags.size==='P')rule='UP_TO_FOUR_450_IN_P';
 if(sameTemp&&ml(1500)&&count>=1&&count<=4&&bags.size==='G')rule=count===1&&g[0].temp==='quente'?'SINGLE_HOT_1500_IN_G':'UP_TO_FOUR_SAME_TEMP_1500_IN_G';
 if(!rule)return old;
 return {...old,state:'HUMAN_RULE_REFERENCE',suggestion:[bags.size],referenceRule:rule,allScenariosFit:false,reviewRequired:true,reasons:['DOCUMENTED_CAPACITY_REFERENCE','GEOMETRY_SENSITIVITY',...(kits==='FACT'?[]:['KIT_COUNT_UNCONFIRMED'])],physicalConfirmed:false,actionAuthorized:false};
}
module.exports={recommend};
return module.exports;})();

const potAdvice=(()=>{const module={exports:{}};
// Human capacity policy: these three small accompaniments do not drive bag sizing.
const {recommend:base}=humanAdvice;
const {applyConfirmedBoxes}=overlay;
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const names=new Set(['wasabi','gengibre porcao','tare']);
function recommend(groups,bags={},kits='UNKNOWN'){
 if(!Array.isArray(groups)||!groups.length||groups.length>200||groups.some(g=>!g||!Array.isArray(g.products)||!g.products.length))return base(groups,bags,kits);
 const mapped=applyConfirmedBoxes(groups),main=[],accessories=[];
 for(let i=0;i<groups.length;i++){const g=mapped.groups[i],p=g.products[0];
 if(g.box==='POT_HYP'&&g.products.length===1&&names.has(norm(p.name))&&g.status==='HUMAN_CONFIRMED_BOX_20261126'&&g.complement_status!=='UNKNOWN'&&Number.isSafeInteger(p.quantity)&&p.quantity>0&&p.quantity===g.count&&p.quantity===g.boxes){accessories.push({name:p.name,quantity:p.quantity});continue}
 main.push(groups[i]);}
 if(!accessories.length)return base(groups,bags,kits);
 const out=main.length?base(main,bags,kits):{schema:'deliveryos.packaging-advice@1',state:'REVIEW',suggestion:null,reasons:['ACCOMPANIMENT_ONLY_ORDER'],physicalConfirmed:false,actionAuthorized:false};
 return {...out,accompaniments:accessories,accompanimentCapacityPolicy:'HUMAN_CONFIRMED_NEGLIGIBLE',physicalConfirmed:false,actionAuthorized:false};
}
module.exports={recommend};
return module.exports;})();

const bottleAdvice=(()=>{const module={exports:{}};
// Exact catalog alias + documented external-bag rule; no invented bottle dimensions.
const {recommend:base}=potAdvice;
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const isBottle=g=>g?.kind==='sem_caixa'&&g.category==='bebida'&&g.status==='PROVEN_OPERATIONAL_DOCUMENT'&&g.temp==='neutro'&&g.box===null&&g.boxes===0&&g.complement_status!=='UNKNOWN'&&g.products?.length===1&&norm(g.products[0].name)==='kizakura karakuchi seco 720ml'&&g.count===1&&g.products[0].quantity===1;
function recommend(groups,bags={},kits='UNKNOWN'){
 const old=base(groups,bags,kits);
 if(old.state!=='SOURCE_INCOMPLETE'||!Array.isArray(groups))return old;
 const bottle=groups.filter(isBottle);
 if(bottle.length!==1)return old;
 const food=groups.filter(g=>!isBottle(g));
 if(!food.length)return {...old,state:'HUMAN_RULE_REFERENCE',suggestion:['G'],referenceRule:'SINGLE_SAKE_720_G',allScenariosFit:false,reviewRequired:true,reasons:['DOCUMENTED_BOTTLE_TRANSPORT'],physicalConfirmed:false,actionAuthorized:false};
 // Narrow case: one known 1500 food box, G explicitly documented as food group.
 if(food.length!==1||food[0].complement_status==='UNKNOWN'||food[0].status!=='DERIVED_FROM_PROVEN_CAPACITIES'&&food[0].status!=='PROVEN_OPERATIONAL_DOCUMENT'&&food[0].status!=='PROVEN_CURRENT_HUMAN_RULE'||food[0].boxes!==1||Number(String(food[0].box).replaceAll('.',''))!==1500||!['frio','quente'].includes(food[0].temp))return old;
 if(bags.status!=='PROVEN_OPERATIONAL_DOCUMENT'||bags.size_status!=='FACT'||bags.size!=='G'||bags.minimum!==1||bags.exact_bag_count_status!=='FACT'||bags.exact_bag_count!==1||!Array.isArray(bags.group_sizes)||bags.group_sizes.length!==1||!bags.group_sizes.some(g=>g.group==='food'&&g.size==='G'&&g.status==='FACT'))return old;
 return {...old,state:'HUMAN_RULE_REFERENCE',suggestion:['G','G'],referenceRule:'SINGLE_FOOD_1500_AND_SEPARATE_SAKE_720',legacy:{size:bags.size,minimum:bags.minimum,exact:bags.exact_bag_count},legacyCountIncomplete:true,allScenariosFit:false,reviewRequired:true,reasons:['DOCUMENTED_BOTTLE_TRANSPORT','DOCUMENTED_FOOD_BAG_REFERENCE','LEGACY_COUNT_OMITTED_BOTTLE',...(kits==='FACT'?[]:['KIT_COUNT_UNCONFIRMED'])],physicalConfirmed:false,actionAuthorized:false};
}
module.exports={recommend};
return module.exports;})();

const layoutAdvice=(()=>{const module={exports:{}};
// Exact confirmed composition patterns. Geometry inputs only; no physical or print authority.
const {recommend:base}=bottleAdvice;
const rules=Object.freeze({'3:0':['1500'],'4:0':['1500'],'3:2':['1500','450'],'3:3':['1500','750'],'5:1':['1500','750']});
function layout(g){
 if(g?.kind!=='faixa'||!['enrolados','enrolados_quentes'].includes(g.station)||g.temp!=='frio'||String(g.box)!=='1.500'||g.boxes!==1||g.complement_status!=='UNKNOWN'||!['PROVEN_CURRENT_HUMAN_RULE','DERIVED_FROM_PROVEN_CAPACITIES'].includes(g.status)||!Array.isArray(g.products)||!g.products.length)return null;
 let e=0,t=0;for(const p of g.products){if(!p||!['enrolado','temaki'].includes(p.category)||typeof p.name!=='string'||!p.name.trim()||!Number.isSafeInteger(p.quantity)||p.quantity<1||p.quantity>6)return null;if(p.category==='enrolado')e+=p.quantity;else t+=p.quantity}
 if(e+t!==g.count||g.category!==(t?'mixed':'enrolado'))return null;
 const k=e+':'+t;if(!Object.hasOwn(rules,k))return null;
 return {enrolados:e,temakis:t,boxes:[...rules[k]]};
}
function recommend(groups,bags={},kits='UNKNOWN'){
 if(!Array.isArray(groups))return base(groups,bags,kits);
 const confirmed=[],geometry=[];
 for(let i=0;i<groups.length;i++){const g=groups[i],v=layout(g);if(!v){geometry.push(g);continue}
 confirmed.push({groupIndex:i,station:g.station,temp:g.temp,...v,source:'HUMAN_CONFIRMED_20261126',assignmentOfProductsToIndividualBoxes:null});
 if(v.boxes.length===1){geometry.push({...g,complement_status:null,status:'HUMAN_CONFIRMED_BOX_LAYOUT_20261126'});continue}
 // No invented product assignment: proxy groups encode ONLY geometry, never order lines.
 for(const box of v.boxes)geometry.push({kind:'geometry_reference',box,boxes:1,count:1,temp:g.temp,status:'HUMAN_CONFIRMED_BOX_LAYOUT_20261126',products:[{name:'REFERENCIA GEOMETRICA DO GRUPO '+i,quantity:1}]});
 }
 if(!confirmed.length)return base(groups,bags,kits);
 const out=base(geometry,bags,kits);
 return {...out,confirmedGroupLayouts:confirmed,physicalConfirmed:false,actionAuthorized:false};
}
module.exports={layout,recommend};
return module.exports;})();

const codeAdvice=(()=>{const module={exports:{}};
// Explicit code+name confirmation for two formerly unclassified single-line orders.
// Advisory only: the production classification, kits, readiness and print gates remain unchanged.
const {recommend}=layoutAdvice;
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const rules=Object.freeze({'9.15.00.060.00':{native:'0000001465',name:'salmao/atum 1 pessoa',box:'750',temp:'frio',category:'combinado'},'9.65.00.010.00':{native:'0000001659',name:'grelhados de frutos do mar',box:'1500',temp:'quente',category:'prato_quente'}});
function confirmedGroup(d,e){
 if(d?.schema!=='deliveryos.live-shadow-decision.v1'||e?.schema!=='deliveryos.tata-reader-stable-order-event.v1'||d.order_key!==e.order_key||!/^0001\|01\|/.test(d.order_key??'')||!(/^[a-f0-9]{64}$/i.test(d.snapshot_hash??''))||d.snapshot_hash.toLowerCase()!==String(e.snapshot_hash).toLowerCase()||e.order?.IDORGCMDVENDA!=='DLV_IFO'||d.ready!==false||d.packaging!=null||d.effects?.print!==false||d.effects?.spooler_write!==false||d.effects?.sequence_binding_write!==false||!Array.isArray(d.items)||d.items.length!==1||!Array.isArray(e.order?.items)||e.order.items.length!==1)return null;
 const i=d.items[0],j=e.order.items[0],r=rules[i?.canonical_code];if(!r||i.CDPRODUTO!==r.native||j.CDPRODUTO!==r.native||j.CDARVPROD!==i.canonical_code.replaceAll('.','')||norm(i.product_name)!==r.name||i.quantity!==1||Number(j.QTPRODCOMVEN)!==1||i.classification!=null)return null;
 const expected=['CLASSIFICATION_UNKNOWN_'+i.canonical_code,'KITS_NOT_FACT','PACKAGING_NOT_RUN'];if(!Array.isArray(d.blocking_reasons)||d.blocking_reasons.length!==3||!expected.every(x=>d.blocking_reasons.includes(x))||!Array.isArray(e.blockers)||e.blockers.length)return null;
 return {kind:'documentada',category:r.category,box:r.box,boxes:1,count:1,temp:r.temp,status:'HUMAN_CONFIRMED_BOX_20261126',products:[{name:i.product_name,quantity:1}],source:'HUMAN_CONFIRMED_CODE_20261126'};
}
function adviseDecision(d,e){
 const g=confirmedGroup(d,e),k=d?.kits?.status??'UNKNOWN';if(!g)return recommend(d?.packaging?.groups??[],d?.packaging?.bags??{},k);
 let out=recommend([g],{},'UNKNOWN');
 if(g.box==='1500'&&g.temp==='quente')out={...out,state:'HUMAN_RULE_REFERENCE',suggestion:['G'],referenceRule:'SINGLE_HOT_1500_IN_G',allScenariosFit:false,reviewRequired:true,reasons:['DOCUMENTED_CAPACITY_REFERENCE','KIT_COUNT_UNCONFIRMED','CLASSIFICATION_BLOCK_RETAINED']};
 return {...out,confirmedBox:g.box,classificationBlockRetained:true,kitStatus:'UNKNOWN',physicalConfirmed:false,actionAuthorized:false};
}
module.exports={confirmedGroup,adviseDecision};
return module.exports;})();

module.exports={recommend:layoutAdvice.recommend,adviseDecision:codeAdvice.adviseDecision,confirmedGroup:codeAdvice.confirmedGroup,layout:layoutAdvice.layout};
// Diagnostic options kept separate from recommendation; never authorize handling.
function diagnosticAlternatives(groups,bags={},kits='UNKNOWN'){
 const before=layoutAdvice.recommend(groups,bags,kits);
 if(before.state!=='REVIEW'||!Array.isArray(groups)||!groups.length||groups.length>200)return before;
 const projected=[];
 for(const g of groups){const l=layoutAdvice.layout(g);if(l){for(const box of l.boxes)projected.push({kind:'geometry_reference',box,boxes:1,count:1,temp:g.temp,status:'HUMAN_CONFIRMED_BOX_LAYOUT_20261126',products:[{name:'REFERENCIA GEOMETRICA',quantity:1}]});}else projected.push(g)}
 const mapped=overlay.applyConfirmedBoxes(projected).groups.filter(g=>!(g?.box==='POT_HYP'&&g.status==='HUMAN_CONFIRMED_BOX_20261126'&&g.products.length===1));
 const legacy={size:bags.size_status==='FACT'?bags.size:null,count:bags.exact_bag_count_status==='FACT'?bags.exact_bag_count:null},relaxed={...bags,size:null,size_status:'UNKNOWN',exact_bag_count:null,exact_bag_count_status:'UNKNOWN'},nominal=geometry.PROFILES.filter(x=>x.wall===0),options=[];
 function add(v,basis){if(v.state!=='CONSISTENT_SIMULATION'||!Array.isArray(v.suggestion)||!v.suggestion.length)return;const sizes=v.suggestion.slice(),key=sizes.slice().sort().join('+');if(options.some(o=>o.key===key))return;
 options.push({key,sizes,basis,legacySizeConflict:legacy.size!==null&&sizes.length===1&&sizes[0]!==legacy.size,legacyCountConflict:legacy.count!==null&&sizes.length!==legacy.count,geometryOnly:true,physicalConfirmed:false,actionAuthorized:false});}
 add(geometryAdvice.recommend(mapped,relaxed,kits),'ALL_ESTIMATED_PROFILES_LEGACY_RELAXED');
 add(geometryAdvice.recommend(mapped,bags,kits,nominal),'NOMINAL_CLEARANCE_ONLY');
 add(geometryAdvice.recommend(mapped,relaxed,kits,nominal),'NOMINAL_CLEARANCE_AND_LEGACY_RELAXED');
 return options.length?{...before,conditionalAlternatives:options.map(({key,...o})=>o),conditionalOnly:true,physicalConfirmed:false,actionAuthorized:false}:before;
}
module.exports.diagnosticAlternatives=diagnosticAlternatives;