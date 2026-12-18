'use strict';
// Isolated engineering simulation. Millimeters. No print, SQL, writes to production, or action authority.
const BAGS=Object.freeze({P:[180,105,300],M:[220,135,340],G:[280,175,360]});
const MODELS=Object.freeze({
 CB60:{d:[160,80,45],ml:240,ref:'033529'},
 SE05_6:{d:[125,75,60],ml:650,ref:'032799'},SE05_KIDS:{d:[125,75,60],ml:650,ref:'034071'},
 CB58:{d:[145,125,40],ml:750,ref:'033526'},CB58_KIDS:{d:[145,125,40],ml:750,ref:'034069'},
 CB01:{d:[110,110,75],ml:1000,ref:'042207'},CB13:{d:[170,185,45],ml:1500,ref:'033517'},
 SE23:{d:[190,150,50],ml:1500,ref:'028540'},SE23_KIDS:{d:[190,150,50],ml:1500,ref:'034074'},
 CB48:{d:[230,155,45],ml:1600,ref:'033523'},
 // Explicit hypotheses, NOT measurements or authoritative SKU mappings.
 POT_HYP:{d:[55,55,30],ml:0,hypothesis:true,noStack:true},BOX450_HYP:{d:[165,95,40],ml:450,hypothesis:true},CAN350_HYP:{d:[66,66,122],ml:350,hypothesis:true,noStack:true}
});
const PROFILES=[{id:'rigido_nominal',wall:0,head:60,gap:10,overhang:0},{id:'apoio_nominal',wall:0,head:60,gap:10,overhang:10},{id:'apoio_folga_5mm',wall:5,head:80,gap:10,overhang:10},{id:'apoio_folga_10mm',wall:10,head:100,gap:15,overhang:10}];
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function boxes(groups,{hypotheses=false,variant1500='HUMAN_BY_TEMP'}={}){
 const items=[],missing=[],assumptions=[];
 if(!Array.isArray(groups)||groups.length>200)return {items:[],missing:['INVALID_GROUPS'],assumptions:[]};
 const add=(id,temp,count,source)=>{if(!MODELS[id]||!Number.isSafeInteger(count)||count<1||count>100||items.length+count>100){missing.push('UNSUPPORTED_COUNT:'+source);return}for(let i=0;i<count;i++)items.push({id:items.length+1,model:id,temp,d:[...MODELS[id].d],ml:MODELS[id].ml,noStack:!!MODELS[id].noStack,source});if(MODELS[id].hypothesis)assumptions.push(id)};
 for(const g of groups){
  const label=(g.products??[]).map(x=>x.name).join(' + '),n=Number(String(g.box??'').replace(/\./g,'')),t=g.temp;
  if(!['quente','frio','neutro'].includes(t)){missing.push('TEMP:'+label);continue}
  if(g.status==='UNKNOWN'||g.complement_status==='UNKNOWN'||!Number.isSafeInteger(g.boxes)){missing.push('BOX_OR_COMPLEMENT:'+label);continue}
  if(g.box==='POT_HYP'&&hypotheses){add('POT_HYP',t,g.boxes,label);continue}
  if(g.boxes===0){
   if(g.category==='bebida'&&hypotheses&&g.products?.every(x=>/^(?:coca cola zero|sprite) 350ml(?: - un)?$/.test(norm(x.name)))){for(const p of g.products)add('CAN350_HYP','neutro',p.quantity,p.name);continue}
   missing.push('UNMEASURED_ACCESSORY_OR_BEVERAGE:'+label);continue
  }
  let model=({240:'CB60',650:'SE05_6',750:/\bkids\b/.test(norm(label))?'CB58_KIDS':'CB58',1000:'CB01',1500:variant1500==='HUMAN_BY_TEMP'?(t==='quente'?'SE23':t==='frio'?'CB13':null):variant1500,1600:'CB48'})[n];
  if(n===450&&hypotheses)model='BOX450_HYP';
  if(!model){missing.push('DIMENSION:'+n+':'+label);continue}
  if(n===1500)assumptions.push(variant1500==='HUMAN_BY_TEMP'?'1500_MODEL_CONFIRMED:'+model:'1500_MODEL_ASSUMED:'+variant1500);
  add(model,t,g.boxes,label);
 }
 return {items,missing,assumptions:[...new Set(assumptions)]}
}
const support=(w,l,pw,pl,p)=>Math.max(0,w-pw)<=2*(p.overhang??0)&&Math.max(0,l-pl)<=2*(p.overhang??0)&&Math.min(w,pw)*Math.min(l,pl)>=w*l*.8;
const incompatible=(a,b)=>(a==='quente'&&b==='frio')||(a==='frio'&&b==='quente');
function separate(a,b,gap){const g=incompatible(a.temp,b.temp)?gap:0;return a.x+a.w+g<=b.x||b.x+b.w+g<=a.x||a.y+a.l+g<=b.y||b.y+b.l+g<=a.y}
function limits(items,size){if(size==='P'&&(items.some(x=>x.ml>=750)||items.filter(x=>x.ml===650).length>3||items.filter(x=>x.ml===450).length>4))return false;if(size==='M'&&(items.some(x=>x.ml>=1500)||items.filter(x=>x.ml===650).length>4))return false;if(size==='G'&&items.filter(x=>x.ml>=1500).length>4)return false;return true}
// Validate every witness separately: footprint, height, full support, exact item identity, temperature gap and human limits.
function validate(items,size,profile,stacks){
 const [W,D,H]=BAGS[size],w=W-profile.wall,d=D-profile.wall,h=H-profile.head,lookup=new Map(items.map(i=>[i.id,i])),seen=new Set();
 if(!limits(items,size))return false;
 for(const s of stacks){
  if(!Number.isInteger(s.x)||!Number.isInteger(s.y)||s.x<0||s.y<0||!s.layers.length||s.x+s.w>w||s.y+s.l>d)return false;
  let z=0,pw=null,pl=null,maxW=0,maxL=0;for(let j=0;j<s.layers.length;j++){const o=s.layers[j],i=lookup.get(o.id);if(!i||seen.has(o.id)||i.temp!==s.temp||o.z!==z||o.h!==i.d[2]||!((o.w===i.d[0]&&o.l===i.d[1])||(o.w===i.d[1]&&o.l===i.d[0]))||(j>0&&!support(o.w,o.l,pw,pl,profile))||(i.noStack&&s.layers.length!==1))return false;seen.add(o.id);pw=o.w;pl=o.l;maxW=Math.max(maxW,o.w);maxL=Math.max(maxL,o.l);z+=o.h}if(z>h||z!==s.height||maxW!==s.w||maxL!==s.l)return false;
 }
 return seen.size===items.length&&stacks.every((a,i)=>stacks.slice(i+1).every(b=>separate(a,b,profile.gap)))
}
function fit(items,size,profile,nodeLimit=35000){
 const [W,D,H]=BAGS[size],w=W-profile.wall,d=D-profile.wall,h=H-profile.head;
 if(!items.length||!limits(items,size)||items.length>30)return {state:'NOT_FOUND'};
 if(items.some(i=>i.d[2]>h||!((i.d[0]<=w&&i.d[1]<=d)||(i.d[1]<=w&&i.d[0]<=d))))return {state:'NOT_FOUND'};
 if(items.reduce((v,i)=>v+i.d[0]*i.d[1]*i.d[2],0)>w*d*h)return {state:'NOT_FOUND'};
 const ordered=[...items].sort((a,b)=>b.d[0]*b.d[1]-a.d[0]*a.d[1]||b.d[2]-a.d[2]||a.id-b.id);
 let nodes=0,witness=null;
 function walk(k,stacks){
  if(++nodes>nodeLimit)return false;
  if(k===ordered.length){if(validate(items,size,profile,stacks)){witness=stacks;return true}return false}
  const i=ordered[k],orientations=i.d[0]===i.d[1]?[[i.d[0],i.d[1]]]:[[i.d[0],i.d[1]],[i.d[1],i.d[0]]];
  for(const [a,b] of orientations){
   if(!i.noStack)for(let j=0;j<stacks.length;j++){const s=stacks[j],top=s.layers.at(-1);if(s.temp!==i.temp||s.noStack||!support(a,b,top.w,top.l,profile)||s.height+i.d[2]>h)continue;const ns={...s,w:Math.max(s.w,a),l:Math.max(s.l,b),height:s.height+i.d[2],layers:[...s.layers,{id:i.id,w:a,l:b,h:i.d[2],z:s.height}]};if(ns.x+ns.w>w||ns.y+ns.l>d||stacks.some((t,k)=>k!==j&&!separate(t,ns,profile.gap)))continue;const next=stacks.slice();next[j]=ns;if(walk(k+1,next))return true;if(nodes>nodeLimit)return false}
   const xs=[...new Set([0,...stacks.map(s=>s.x+s.w+(incompatible(s.temp,i.temp)?profile.gap:0))])].sort((a,b)=>a-b),ys=[...new Set([0,...stacks.map(s=>s.y+s.l+(incompatible(s.temp,i.temp)?profile.gap:0))])].sort((a,b)=>a-b);
   for(const x of xs)for(const y of ys){if(x+a>w||y+b>d)continue;const s={x,y,w:a,l:b,height:i.d[2],temp:i.temp,noStack:i.noStack,layers:[{id:i.id,w:a,l:b,h:i.d[2],z:0}]};if(stacks.some(t=>!separate(t,s,profile.gap)))continue;if(walk(k+1,[...stacks,s]))return true;if(nodes>nodeLimit)return false}
  }return false
 }
 return walk(0,[])?{state:'FIT_SIMULATED',stacks:witness,nodes}:{state:nodes>nodeLimit?'SEARCH_LIMIT':'NOT_FOUND',nodes}
}
function plan(items,profile,{minimum=1,exact=null,knownSize=null}={}){
 if(!items.length)return {state:'NO_MEASURED_ITEMS'};
 if(items.length>30)return {state:'SEARCH_LIMIT'};
 // Separate external beverage groups per current human policy. Unmeasured bottle is never silently dropped.
 const cans=items.filter(i=>i.model==='CAN350_HYP'),rest=items.filter(i=>i.model!=='CAN350_HYP'),groups=cans.length>=6&&rest.length?[rest,cans]:[items],out=[];
 for(const group of groups){
  let best=null;for(const size of ['P','M','G']){if(knownSize&&groups.length===1&&['P','M','G'].indexOf(size)<['P','M','G'].indexOf(knownSize))continue;const f=fit(group,size,profile);if(f.state==='FIT_SIMULATED'){best={size,items:group.map(x=>x.id),stacks:f.stacks};break}}
  if(best){out.push(best);continue}
  // Bounded constructive partition; a solution is a witness, not a global optimum.
  const bins=[];for(const i of [...group].sort((a,b)=>b.d[0]*b.d[1]-a.d[0]*a.d[1]||a.id-b.id)){let hit=false;for(const bin of bins){const f=fit([...bin.items,i],'G',profile,5000);if(f.state==='FIT_SIMULATED'){bin.items.push(i);hit=true;break}}if(!hit)bins.push({items:[i]})}
  for(const bin of bins){let f=null;for(const size of ['P','M','G']){const x=fit(bin.items,size,profile);if(x.state==='FIT_SIMULATED'){f={size,items:bin.items.map(x=>x.id),stacks:x.stacks};break}}if(!f)return {state:'NO_LAYOUT_FOUND'};out.push(f)}
 }
 if(out.length<minimum)return {state:'HUMAN_MINIMUM_NOT_MET'};
 return {state:'FIT_SIMULATED',bags:out,count:out.length,comparison:exact!==null&&out.length!==exact?'HUMAN_CASE_DIFFERENCE':'NO_COUNT_CONFLICT',physicalConfirmed:false,actionAuthorized:false}
}
function simulate(groups,bags={},options={}){
 const b=boxes(groups,options);const minimum=Number.isSafeInteger(bags.minimum)?bags.minimum:1,exact=bags.exact_bag_count_status==='FACT'?bags.exact_bag_count:null,knownSize=bags.size_status==='FACT'&&['P','M','G'].includes(bags.size)?bags.size:null;
 const scenarios=PROFILES.map(profile=>({id:profile.id,...(b.missing.length?{state:'INCOMPLETE_INPUT',count:null,bags:null}:plan(b.items,profile,{minimum,exact,knownSize}))}));
 return {schema:'deliveryos.packaging-geometry-lab@1',source:'USER_MEASUREMENTS_20261126',completeInput:b.missing.length===0,missing:b.missing,assumptions:[...b.assumptions,'BAG_EXTERNAL_DIMENSIONS_AS_RECTANGULAR_PROXY','HEADROOM_PROXY_NOT_MEASURED_KITS','TEMPERATURE_GAP_PROXY_NOT_THERMAL_VALIDATION','LOAD_AND_STACK_STRENGTH_UNMEASURED','CENTERED_OVERHANG_10MM_AND_80_PERCENT_SUPPORT_ARE_HYPOTHESES'],measuredItems:b.items.length,scenarios,existingRules:{minimum,exact,knownSize},decision:'SIMULATION_ONLY',physicalConfirmed:false,actionAuthorized:false};
}
module.exports={BAGS,MODELS,PROFILES,boxes,fit,validate,plan,simulate};