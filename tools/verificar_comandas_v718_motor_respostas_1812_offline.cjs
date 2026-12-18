"use strict";
/**
 * V7.18 = V7.17 verifier + the motor with Cesar's 18/12 answers and the 26/11
 * boxes + fictional orders for each answer. Every order below is invented;
 * product names and tree codes are catalogue data, never a real sale.
 *
 * Actual offhost Node process test. A temp-only copy of the V7.17 consumer
 * is executed with deliberately fictional order + rule files. Never touches
 * Windows cash register, SQL, actual printer, source order or external network.
 */
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const crypto=require("node:crypto");
const {spawnSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");
const original=fs.readFileSync(path.join(root,
 "runtime/shadow/live_shadow_consumer_v2_candidate_v714.cjs"));
const candidate=fs.readFileSync(path.join(root,
 "runtime/shadow/live_shadow_consumer_v2_candidate_v718_motor20261218_REVIEW_ONLY.cjs"));
const blob=x=>crypto.createHash("sha1").update("blob "+x.length+"\0").update(x).digest("hex");
const sha256=x=>crypto.createHash("sha256").update(x).digest("hex");
const note="PRIVATE_FAKE_NOTE_MUST_NOT_REACH_PUBLIC_STDOUT";
let count=0;
function check(name,fn){fn();count++;console.log("PASS "+count+" "+name);}
check("frozen legacy V714 unchanged",()=>{
 assert.equal(blob(original),"8e75fea85437d063c2f6ee2df09ee33962d42ce6");
 assert.notEqual(blob(candidate),blob(original));
});
check("V7.17 stays byte-for-byte; V7.18 differs from it only where declared",()=>{
 const v717=fs.readFileSync(path.join(root,
  "runtime/shadow/live_shadow_consumer_v2_candidate_v717_motor20261215_REVIEW_ONLY.cjs"));
 assert.equal(blob(v717),"3a65f0d8b12c93068a94e74d1bc1f8f69710c7ff");
 // Removing the V7.18 lines and undoing the three renames must give V7.17 back.
 const back=candidate.toString("utf8")
  .replace(/^\/\/ V7\.18 REVIEW-ONLY[\s\S]*?(?=\/\/ V7\.17 REVIEW-ONLY)/,"")
  .replace("comandas-v718-"+"sandbox-","comandas-v717-"+"sandbox-")
  .replace("tata.comandas.v718-offhost-lab-result.v1","tata.comandas.v717-offhost-lab-result.v1")
  .replace("95569e326b0892eaf539331249fb6867bfcc431285a8b822a520df94654ca047",
   "c4c2d3c541b16943014e393ead57c8762ee6514112b26b7009411872fe8aeec5")
  .replace(/\/\/ V7\.18: exact normalized name[^\n]*\nconst HUMAN_COLD_DESSERT_V718[^\n]*\n/,"")
  .replace(/  \/\/ V7\.18: only the three desserts[\s\S]*?(?=  if \(fact\.category === "isopor"\))/,"");
 assert.equal(back,v717.toString("utf8"));
});
check("new fork has no operational state access or full-result stdout",()=>{
 const s=candidate.toString("utf8");
 assert.doesNotMatch(s,/ProgramData.{0,90}TataComandaReader/s);
 assert.doesNotMatch(s,/process\.stdout\.write\s*\(\s*JSON\.stringify\s*\(\s*result\s*\)/);
 assert.match(s,/OFFHOST_DISPOSABLE_LAB_ROOT_REQUIRED/);
 assert.match(s,/LAB_ITAIM_NATIVE_IFOOD_SCOPE_INVALID/);
 assert.match(s,/LAB_NATIVE_SNAPSHOT_HASH_INVALID_NO_OUTPUT/);
 assert.match(s,/OFFHOST_LAB_ONLY_NO_PRODUCTION_SEQUENCE/);
 assert.equal(s.includes('fs.openSync(tmp,"wx",0o600)'),true);
 assert.equal(s.includes('fs.fsyncSync(handle)'),true);
 assert.equal(s.includes('fs.linkSync(tmp,target)'),true);
 assert.equal(s.includes('fs.unlinkSync(tmp)'),true);
 assert.match(s,/fs\.lstatSync\(root\)\.isSymbolicLink\(\)/);
 assert.doesNotMatch(s,/require\(["'](?:node:)?(?:net|http|https|child_process|serialport)["']\)/);
});
const sandbox=fs.mkdtempSync(path.join(os.tmpdir(),"comandas-v718-sandbox-"));
const consumer=path.join(sandbox,"consumer.cjs");
const eventDir=path.join(sandbox,"isolated-events");
const outDir=path.join(sandbox,"isolated-decisions");
const eventPath=path.join(eventDir,"fake-event.json");
const decisionPath=path.join(outDir,"fake-decision.json");
const write=(p,data)=>fs.writeFileSync(path.join(sandbox,p),
 JSON.stringify(data)+"\n",{encoding:"utf8",mode:0o600});
const event={
 schema:"deliveryos.tata-reader-stable-order-event.v1",
 order_key:"0001|01|FAKESALE|FAKEORDER",
 snapshot_hash:"a".repeat(64),
 ready_for_downstream_shadow:false,
 blockers:["NATIVE_CHILD_ITEM_AND_OBSERVATION_TABLES_NOT_READ"],
 service_resolution:{service:null,evidence:"UNKNOWN",source_ref:null,
  blockers:["BUSINESS_FINALITY_NOT_PROVEN"]},
 order:{
  CDFILIAL:"0001",CDLOJA:"01",NRVENDAREST:"FAKESALE",
  NRCOMANDA:"FAKEORDER",NRCOMANDAEXT:"1234",IDORGCMDVENDA:"DLV_IFO",
  IDSTCOMANDA:"3",DTHRABERMESA:"2026-11-09T11:30:00",
  observation_scan_complete:false,
  observation_rows:[{scope_hint:"item",source_field:"DSOBSDESCIT",
   value:note,item_index:0,CDPRODUTO:"FPROD",join_proven:true}],
  items:[{NRPRODCOMVEN:"000001",CDPRODUTO:"FPROD",
   CDARVPROD:"9100507200",QTPRODCOMVEN:"1.000",IDSTPRCOMVEN:"4"}]
 }};
// Same canonical header/item/note basis as the Reader V2 verifier; this
// deliberately does NOT claim independent authenticity or complete commit.
function syntheticSnapshotHash(order){
 const keys=["CDFILIAL","CDLOJA","NRVENDAREST","NRCOMANDA",
  "NRCOMANDAEXT","IDORGCMDVENDA","IDSTCOMANDA","DTHRABERMESA"];
 const itemKeys=["NRPRODCOMVEN","CDPRODUTO","CDARVPROD",
  "QTPRODCOMVEN","IDSTPRCOMVEN"];
 const basis={};
 for(const key of keys)basis[key]=order[key];
 basis.items=order.items.map(item=>{
  const row={};for(const key of itemKeys)row[key]=item[key];return row;
 });
 if(order.observation_rows.length)basis.observation_rows=order.observation_rows;
 return sha256(JSON.stringify(basis));
}
event.snapshot_hash=syntheticSnapshotHash(event.order);
const run=(p=eventPath,out=null)=>spawnSync(process.execPath,
 [consumer,p,...(out?[out]:[])],{encoding:"utf8",timeout:15000,
   windowsHide:true,
  env:{...process.env,NODE_OPTIONS:"",NODE_PATH:""}});
try{
 fs.mkdirSync(eventDir);fs.mkdirSync(outDir);
 fs.copyFileSync(path.join(root,
  "runtime/shadow/live_shadow_consumer_v2_candidate_v718_motor20261218_REVIEW_ONLY.cjs"),consumer);
 fs.copyFileSync(path.join(root,
  "data/comandas_cesar_clarificacoes_20261101_review_only.json"),
  path.join(sandbox,"human-clarifications.json"));
 const installedMotor=fs.readFileSync(path.join(root,
  "tools/fixtures/canonical-packaging-v63-pinned.js"));
 const motor=fs.readFileSync(path.join(root,
  "tools/fixtures/packaging-current-candidate-e028261.js"));
 check("candidate motor (tata-academia e028261) copied byte-for-byte before child execution",()=>{
  assert.equal(blob(installedMotor),"3167c309f02a0ad5a84fb43043b8866e3bee873c");
  assert.equal(blob(motor),"989b171f768809ba35ba2fc6716367176b839183");
  assert.equal(sha256(motor),"95569e326b0892eaf539331249fb6867bfcc431285a8b822a520df94654ca047");
 });
 fs.writeFileSync(path.join(sandbox,"packaging-current.js"),motor);
 write("product-identity-cache-v1.json",{
  schema:"deliveryos.product-identity-cache.v1",
  rows:[{CDPRODUTO:"FPROD",canonical:"9.10.05.072.00",NMPRODUTO:"FAKE DUPLA"}]});
 write("app-data.json",{products:[]});
 write("product-aliases-v1.json",{
  schema:"deliveryos.academia-live-product-aliases.v1",
  aliases:[{live_name:"FAKE DUPLA",canonical_code:"9.10.05.072.00",
   classification:{family:"dupla",station:"duplas",review_required:false}}]});
 write("human-order-overrides-v1.json",{
  schema:"deliveryos.human-exact-order-overrides.v1",orders:[]});
 write("routing.json",{
  schema:"deliveryos.odhen.product-routing.compact.v1",
  products:{"9.10.05.072.00":["00009"]}});
 write("printer-map.json",{
  schema:"deliveryos.runtime-printer-map.v1",
  mappings:[{printer_code:"00009",printer_name:"FAKE_STATION",printer_ip:null}]});
 write("non-production.json",{items:{}});
 fs.writeFileSync(eventPath,JSON.stringify(event),{mode:0o600});
 check("real child executes synthetic candidate with private decision confined",()=>{
  const v=run(eventPath,decisionPath);
  assert.equal(v.status,5,v.stderr);
  assert.equal(v.stderr,"",v.stderr);
  const publicLine=JSON.parse(v.stdout.trim());
  assert.equal(publicLine.schema,"tata.comandas.v718-offhost-lab-result.v1");
  assert.equal(publicLine.status,"HOLD");
  assert.equal(publicLine.synthetic_only,true);
  assert.equal(publicLine.print_authorized,false);
  assert.equal(publicLine.private_decision_written,true);
  assert.ok(!v.stdout.includes(note));
  assert.ok(!v.stdout.includes("FAKESALE"));
  assert.equal(fs.existsSync(decisionPath),true);
  const privateResult=JSON.parse(fs.readFileSync(decisionPath,"utf8"));
  assert.equal(privateResult.ready,false);
  assert.ok(privateResult.blocking_reasons.includes(
   "OFFHOST_LAB_ONLY_NO_PRODUCTION_SEQUENCE"));
  assert.equal(privateResult.effects.print,false);
  assert.equal(privateResult.effects.database_read,false);
  assert.equal(privateResult.order_observations.length,0);
  assert.equal(privateResult.items.length,1);
  assert.equal(privateResult.items[0].observations[0].value,note);
 });
 check("mutated item quantity with stale source hash is rejected before output",()=>{
  const fake=structuredClone(event);
  fake.order.items[0].QTPRODCOMVEN="2.000";
  const input=path.join(eventDir,"mutated-quantity.json");
  const output=path.join(outDir,"mutated-quantity.json");
  fs.writeFileSync(input,JSON.stringify(fake));
  const result=run(input,output);
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/LAB_NATIVE_SNAPSHOT_HASH_INVALID_NO_OUTPUT/);
  assert.equal(fs.existsSync(output),false);
  assert.equal(result.stdout,"");
 });
 check("mutated note with stale source hash is rejected without leaking it",()=>{
  const fake=structuredClone(event);
  fake.order.observation_rows[0].value="PRIVATE_CHANGED_FAKE_NOTE";
  const input=path.join(eventDir,"mutated-note.json");
  const output=path.join(outDir,"mutated-note.json");
  fs.writeFileSync(input,JSON.stringify(fake));
  const result=run(input,output);
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/LAB_NATIVE_SNAPSHOT_HASH_INVALID_NO_OUTPUT/);
  assert.ok(!result.stderr.includes("PRIVATE_CHANGED_FAKE_NOTE"));
  assert.equal(fs.existsSync(output),false);
  assert.equal(result.stdout,"");
 });
 check("duplicate native product ID fails closed instead of last-win",()=>{
  const file=path.join(sandbox,"product-identity-cache-v1.json");
  const original=fs.readFileSync(file);
  try{
    const data=JSON.parse(original);
    data.rows.push({...data.rows[0],canonical:"9.99.99.999.99"});
    fs.writeFileSync(file,JSON.stringify(data));
    const output=path.join(outDir,"duplicate-native-id.json");
    const p=run(eventPath,output);
    assert.notEqual(p.status,0);
    assert.match(p.stderr,/LAB_NATIVE_PRODUCT_DUPLICATE_KEY_HOLD/);
    assert.equal(fs.existsSync(output),false);
    assert.equal(p.stdout,"");
  }finally{fs.writeFileSync(file,original);}
 });
 check("duplicate normalized Academy name is never silently substituted",()=>{
  const file=path.join(sandbox,"app-data.json");
  const original=fs.readFileSync(file);
  try{
    fs.writeFileSync(file,JSON.stringify({products:[
     {nome:"FAKE DUPLA",classification:{family:"dupla",review_required:false}},
     {nome:"fake dupla",classification:{family:"bebida",review_required:false}}
    ]}));
    const output=path.join(outDir,"duplicate-academy-name.json");
    const p=run(eventPath,output);
    assert.notEqual(p.status,0);
    assert.match(p.stderr,/LAB_ACADEMY_PRODUCT_NAME_DUPLICATE_KEY_HOLD/);
    assert.equal(fs.existsSync(output),false);
    assert.equal(p.stdout,"");
  }finally{fs.writeFileSync(file,original);}
 });
 check("duplicate alias is never used as arbitrary classification",()=>{
  const file=path.join(sandbox,"product-aliases-v1.json");
  const original=fs.readFileSync(file);
  try{
    const data=JSON.parse(original);
    data.aliases.push({...data.aliases[0],live_name:"fake dupla",
      classification:{family:"bebida",review_required:false}});
    fs.writeFileSync(file,JSON.stringify(data));
    const output=path.join(outDir,"duplicate-alias.json");
    const p=run(eventPath,output);
    assert.notEqual(p.status,0);
    assert.match(p.stderr,/LAB_APPROVED_ALIAS_NAME_DUPLICATE_KEY_HOLD/);
    assert.equal(fs.existsSync(output),false);
    assert.equal(p.stdout,"");
  }finally{fs.writeFileSync(file,original);}
 });
 check("malformed private JSON has sanitized stderr and no decision",()=>{
  const input=path.join(eventDir,"malformed-note.json");
  const output=path.join(outDir,"malformed-private.json");
  const secret="PRIVATE_FAKE_CONTENT_MUST_NOT_ESCAPE_JSON_PARSE";
  fs.writeFileSync(input,'{"schema":"broken","note":"'+secret+'",');
  const result=run(input,output);
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/LAB_JSON_SOURCE_INVALID/);
  assert.ok(!result.stderr.includes(secret));
  assert.equal(result.stdout,"");
  assert.equal(fs.existsSync(output),false);
 });
 check("stale interrupted temp file is never promoted as final decision",()=>{
  const output=path.join(outDir,"new-atomic-decision.json");
  const stale=output+".tmp-STALE_PARTIAL_FICTION";
  fs.writeFileSync(stale,'{"incomplete":');
  try{
    const result=run(eventPath,output);
    assert.equal(result.status,5,result.stderr);
    assert.equal(result.stderr,"");
    const decision=JSON.parse(fs.readFileSync(output,"utf8"));
    assert.equal(decision.ready,false);
    assert.equal(decision.effects.print,false);
    assert.equal(fs.readFileSync(stale,"utf8"),'{"incomplete":');
    assert.equal(fs.readdirSync(outDir).some(n=>
      n.startsWith("new-atomic-decision.json.tmp-")&&n!==
       path.basename(stale)),false);
  }finally{fs.unlinkSync(stale);}
 });
 check("existing output is never overwritten",()=>{
  const before=fs.readFileSync(decisionPath);
  const v=run(eventPath,decisionPath);
  assert.notEqual(v.status,0);
  assert.equal(fs.readFileSync(decisionPath).equals(before),true);
 });
 check("foreign store is denied before rules or decision creation",()=>{
  const wrong=structuredClone(event);wrong.order.CDLOJA="02";
  wrong.order_key="0001|02|FAKESALE|FAKEORDER";
  const other=path.join(eventDir,"foreign.json");
  fs.writeFileSync(other,JSON.stringify(wrong));
  const out=path.join(outDir,"foreign-decision.json");
  const v=run(other,out);
  assert.notEqual(v.status,0);
  assert.match(v.stderr,/LAB_ITAIM_NATIVE_IFOOD_SCOPE_INVALID/);
  assert.ok(!v.stderr.includes(note));
  assert.equal(fs.existsSync(out),false);
 });
 check("native-origin mismatch is denied before decision creation",()=>{
  const wrong=structuredClone(event);wrong.order.IDORGCMDVENDA="DLV_OTHER";
  const source=path.join(eventDir,"non-ifood.json");
  fs.writeFileSync(source,JSON.stringify(wrong));
  const out=path.join(outDir,"non-ifood-decision.json");
  const v=run(source,out);
  assert.notEqual(v.status,0);
  assert.match(v.stderr,/LAB_ITAIM_NATIVE_IFOOD_SCOPE_INVALID/);
  assert.equal(fs.existsSync(out),false);
 });
 check("input outside sandbox is not accessible",()=>{
  const v=run(path.join(os.tmpdir(),"not-in-this-lab.json"));
  assert.notEqual(v.status,0);
  assert.match(v.stderr,/LAB_FILE_OUTSIDE_SANDBOX/);
 });
 check("output outside sandbox is rejected without creating file",()=>{
  const dest=path.join(os.tmpdir(),
   "comandas-v718-no-output-"+crypto.randomBytes(5).toString("hex")+".json");
  const v=run(eventPath,dest);
  assert.notEqual(v.status,0);
  assert.equal(fs.existsSync(dest),false);
 });
 check("Cesar's tartar enters isolated shadow without printer authority",()=>{
  const files=["product-identity-cache-v1.json","product-aliases-v1.json",
   "routing.json","printer-map.json"];
  const original=files.map(f=>[f,fs.readFileSync(path.join(sandbox,f))]);
  try{
   write("product-identity-cache-v1.json",{
    schema:"deliveryos.product-identity-cache.v1",
    rows:[{CDPRODUTO:"FPROD",canonical:"9.10.05.050.00",
     NMPRODUTO:"TARTAR DE SALMAO"}]});
   write("product-aliases-v1.json",{
    schema:"deliveryos.academia-live-product-aliases.v1",aliases:[]});
   write("routing.json",{
    schema:"deliveryos.odhen.product-routing.compact.v1",
    products:{"9.10.05.050.00":["00006"]}});
   write("printer-map.json",{
    schema:"deliveryos.runtime-printer-map.v1",
    mappings:[{printer_code:"00006",printer_name:"FAKE_SUSHI_2",printer_ip:null}]});
   const fictional=structuredClone(event);
   fictional.order.items[0].CDARVPROD="9100505000";
   fictional.snapshot_hash=syntheticSnapshotHash(fictional.order);
   const source=path.join(eventDir,"tartar-human.json");
   const target=path.join(outDir,"tartar-human.json");
   fs.writeFileSync(source,JSON.stringify(fictional));
   const runResult=run(source,target);
   assert.equal(runResult.status,5,runResult.stderr);
   assert.equal(runResult.stderr,"");
   const result=JSON.parse(fs.readFileSync(target,"utf8"));
   assert.equal(result.ready,false);
   assert.equal(result.items[0].classification_source,
    "CESAR_EXACT_HUMAN_RULE_REVIEW_ONLY");
   assert.equal(result.items[0].classification.station,"enrolados_quentes");
   assert.equal(result.items[0].classification.family,"ITEM_FRIO");
   assert.equal(result.effects.print,false);
   assert.ok(result.blocking_reasons.includes(
    "LAB_REVISION_NOT_INDEPENDENTLY_AUTHENTICATED"));
   assert.ok(!runResult.stdout.includes("TARTAR DE SALMAO"));
  }finally{for(const [file,bytes] of original)
   fs.writeFileSync(path.join(sandbox,file),bytes);}
 });
 check("same human rule rejects conflicting printer area",()=>{
  const files=["product-identity-cache-v1.json","product-aliases-v1.json",
   "routing.json","printer-map.json"];
  const original=files.map(f=>[f,fs.readFileSync(path.join(sandbox,f))]);
  try{
   write("product-identity-cache-v1.json",{
    schema:"deliveryos.product-identity-cache.v1",
    rows:[{CDPRODUTO:"FPROD",canonical:"9.10.05.050.00",
     NMPRODUTO:"TARTAR DE SALMAO"}]});
   write("product-aliases-v1.json",{
    schema:"deliveryos.academia-live-product-aliases.v1",aliases:[]});
   write("routing.json",{
    schema:"deliveryos.odhen.product-routing.compact.v1",
    products:{"9.10.05.050.00":["00002"]}});
   write("printer-map.json",{
    schema:"deliveryos.runtime-printer-map.v1",
    mappings:[{printer_code:"00002",printer_name:"FAKE_KITCHEN",printer_ip:null}]});
   const fictional=structuredClone(event);
   fictional.order.items[0].CDARVPROD="9100505000";
   fictional.snapshot_hash=syntheticSnapshotHash(fictional.order);
   const source=path.join(eventDir,"tartar-invalid-route.json");
   const target=path.join(outDir,"tartar-invalid-route.json");
   fs.writeFileSync(source,JSON.stringify(fictional));
   const runResult=run(source,target);
   assert.equal(runResult.status,5,runResult.stderr);
   assert.equal(runResult.stderr,"");
   const result=JSON.parse(fs.readFileSync(target,"utf8"));
   assert.equal(result.ready,false);
   assert.equal(result.items[0].classification_source,null);
   assert.ok(result.blocking_reasons.includes(
    "CLASSIFICATION_UNKNOWN_9.10.05.050.00"));
   assert.equal(result.effects.print,false);
  }finally{for(const [file,bytes] of original)
   fs.writeFileSync(path.join(sandbox,file),bytes);}
 });
 // ---- V7.17: fictional orders through the widened bridge ------------------
 // Each line: exact catalogue name, a tree code, ONE printer route, quantity.
 // The order, sale, comanda and quantities are invented.
 function fictionalOrder(label,lines){
  const files=["product-identity-cache-v1.json","product-aliases-v1.json",
   "routing.json","printer-map.json"];
  const saved=files.map(f=>[f,fs.readFileSync(path.join(sandbox,f))]);
  try{
   write("product-identity-cache-v1.json",{
    schema:"deliveryos.product-identity-cache.v1",
    rows:lines.map((l,i)=>({CDPRODUTO:"FPROD"+i,canonical:l.code,NMPRODUTO:l.name}))});
   write("product-aliases-v1.json",{
    schema:"deliveryos.academia-live-product-aliases.v1",aliases:[]});
   const products={};for(const l of lines)products[l.code]=[l.route];
   write("routing.json",{schema:"deliveryos.odhen.product-routing.compact.v1",products});
   write("printer-map.json",{schema:"deliveryos.runtime-printer-map.v1",
    mappings:[...new Set(lines.map(l=>l.route))].map(r=>(
     {printer_code:r,printer_name:"FAKE_"+r,printer_ip:null}))});
   const fictional=structuredClone(event);
   fictional.order.observation_rows=[];
   fictional.order.items=lines.map((l,i)=>({NRPRODCOMVEN:String(i+1).padStart(6,"0"),
    CDPRODUTO:"FPROD"+i,CDARVPROD:l.code.replace(/\./g,""),
    QTPRODCOMVEN:l.qty.toFixed(3),IDSTPRCOMVEN:"4"}));
   fictional.snapshot_hash=syntheticSnapshotHash(fictional.order);
   const source=path.join(eventDir,label+".json"),target=path.join(outDir,label+".json");
   fs.writeFileSync(source,JSON.stringify(fictional));
   const r=run(source,target);
   assert.equal(r.status,5,r.stderr);
   assert.equal(r.stderr,"");
   for(const l of lines)assert.ok(!r.stdout.includes(l.name),"name leaked to stdout");
   const d=JSON.parse(fs.readFileSync(target,"utf8"));
   assert.equal(d.ready,false);
   assert.equal(d.effects.print,false);
   assert.ok(d.blocking_reasons.includes("OFFHOST_LAB_ONLY_NO_PRODUCTION_SEQUENCE"));
   return d;
  }finally{for(const [file,bytes] of saved)fs.writeFileSync(path.join(sandbox,file),bytes);}
 }
 const BRIDGE="ACADEMIA_DOCUMENTED_CATEGORY_EXACT_NAME_AND_ROUTED_STATION_2026_10_07";
 const cls=d=>d.items.map(i=>[i.product_name,i.classification_source,
  i.classification&&i.classification.family,i.classification&&i.classification.station]);
 const pkg=d=>d.blocking_reasons.filter(r=>/PACKAGING|BAG_|KITS_|CLASSIFICATION/.test(r));
 const CARP={name:"CARPACCIO DE SALMAO",code:"9.97.00.001.00",route:"00009"};
 const TUNA={name:"TUNA SHISSO TARTAR",code:"9.97.00.002.00",route:"00006"};
 const P1={name:"SALMAO/ATUM 1 PESSOA",code:"9.97.00.003.00",route:"00009"};
 const MISSO={name:"MISSOSHIRO",code:"9.97.00.004.00",route:"00002"};
 const kitsOf=d=>d.kits.kits.map(k=>k.quantidade+"x "+k.kit);
 check("18/12 Carpaccio de Salmao sozinho: 750 + Sacola M + Kit Simples, nothing blocks packaging",()=>{
  const d=fictionalOrder("v718-carpaccio-1",[{...CARP,qty:1}]);
  assert.deepEqual(cls(d),[[CARP.name,BRIDGE,"caixa_fixa","duplas"]]);
  assert.deepEqual(d.packaging.groups.map(g=>[g.box,g.boxes]),[["750",1]]);
  assert.equal(d.packaging.bags.size,"M");assert.equal(d.packaging.bags.exact_bag_count,1);
  assert.equal(d.kits.status,"FACT");assert.deepEqual(kitsOf(d),["1x Kit Simples"]);
  assert.deepEqual(pkg(d),[]);
 });
 check("Carpaccio de Salmao x2: still one 750 + M, but the Kit Simples answer was for ONE",()=>{
  const d=fictionalOrder("v718-carpaccio-2",[{...CARP,qty:2}]);
  assert.deepEqual(d.packaging.groups.map(g=>[g.box,g.boxes]),[["750",1]]);
  assert.equal(d.packaging.bags.size,"M");
  assert.deepEqual(pkg(d),["KITS_NOT_FACT"]);
 });
 check("Carpaccio de Salmao x4 stays PACKAGING_UNKNOWN (A2 stops at 3)",()=>{
  const d=fictionalOrder("v718-carpaccio-4",[{...CARP,qty:4}]);
  assert.equal(d.items[0].classification_source,BRIDGE);
  assert.ok(d.blocking_reasons.includes("PACKAGING_UNKNOWN"));
 });
 check("18/12 Tuna Shisso sozinho: 650 selada + Sacola P + Kit Simples",()=>{
  const d=fictionalOrder("v718-tuna",[{...TUNA,qty:1}]);
  assert.deepEqual(cls(d),[[TUNA.name,BRIDGE,"entrada","enrolados"]]);
  assert.deepEqual(d.packaging.groups.map(g=>g.box),["650"]);
  assert.equal(d.packaging.bags.size,"P");
  assert.deepEqual(kitsOf(d),["1x Kit Simples"]);
  assert.deepEqual(pkg(d),[]);
 });
 check("Salmao/Atum 1 Pessoa (A5): Combinados, 750 + bag M + Kit p/1, no packaging blocker",()=>{
  const d=fictionalOrder("v718-salmao-atum-1p",[{...P1,qty:1}]);
  assert.deepEqual(cls(d),[[P1.name,BRIDGE,"combinado","combinados"]]);
  assert.deepEqual(d.packaging.groups.map(g=>g.box),["750"]);
  assert.equal(d.packaging.bags.size,"M");assert.equal(d.packaging.bags.exact_bag_count,1);
  assert.deepEqual(kitsOf(d),["1x Kit p/1"]);
  assert.deepEqual(pkg(d),[]);
 });
 check("06/11 + 18/12 Missoshiro sozinho: no kit at all, its own Sacola P",()=>{
  const d=fictionalOrder("v718-missoshiro",[{...MISSO,qty:1}]);
  assert.deepEqual(cls(d),[[MISSO.name,BRIDGE,"acompanhamento_quente","cozinha_quentes"]]);
  assert.equal(d.kits.status,"FACT");assert.deepEqual(d.kits.kits,[]);
  assert.equal(d.packaging.bags.size,"P");assert.equal(d.packaging.bags.exact_bag_count,1);
  assert.deepEqual(pkg(d),[]);
 });
 check("Missoshiro + Salmao/Atum 1P: M for the combo + separate P, never the same bag; only Kit p/1",()=>{
  const d=fictionalOrder("v718-missoshiro-1p",[{...MISSO,qty:1},{...P1,qty:1}]);
  assert.deepEqual(d.packaging.bags.bag_sizes,["M","P"]);
  assert.equal(d.packaging.bags.exact_bag_count,2);
  assert.deepEqual(kitsOf(d),["1x Kit p/1"]);
  assert.deepEqual(pkg(d),[]);
 });
 check("2 Missoshiros: bag count stays UNKNOWN (nobody said how many fit one P)",()=>{
  const d=fictionalOrder("v718-missoshiro-2",[{...MISSO,qty:2}]);
  assert.ok(d.blocking_reasons.includes("BAG_COUNT_NOT_FACT"));
 });
 check("18/12 Mochi and Tata Chocolate at the Kitchen: classified as desserts that travel cold",()=>{
  const mochi=fictionalOrder("v718-mochi",[{name:"MOCHI INDIVIDUAL",code:"8.20.00.061.00",route:"00002",qty:1}]);
  assert.equal(mochi.items[0].classification.family,"sobremesa");
  assert.equal(mochi.items[0].classification.truth_class,"PROVEN_ACADEMIA_PACKAGING_RULE_PLUS_HUMAN_COLD_TRAVEL_20261218");
  assert.equal(mochi.packaging.groups[0].temp,"frio");
  // Isopor has no declared bag capacity: the bag stays UNKNOWN, honestly.
  assert.deepEqual(pkg(mochi),["BAG_SIZE_NOT_FACT"]);
  const tata=fictionalOrder("v718-tata-chocolate",[{name:"TATA CHOCOLATE",code:"9.99.00.007.00",route:"00002",qty:1}]);
  assert.equal(tata.packaging.groups[0].temp,"frio");
  assert.equal(tata.packaging.groups[0].box,"450");
  assert.equal(tata.packaging.bags.size,"P");
  assert.deepEqual(kitsOf(tata),["1x Kit Sobremesa"]);
  assert.deepEqual(pkg(tata),[]);
 });
 check("Choux at the Kitchen stays CLASSIFICATION_UNKNOWN (not answered on 18/12)",()=>{
  const d=fictionalOrder("v718-choux",[{name:"CHOUX CREAM",code:"9.97.00.005.00",route:"00002",qty:1}]);
  assert.equal(d.items[0].classification,null);
  assert.ok(d.blocking_reasons.includes("CLASSIFICATION_UNKNOWN_9.97.00.005.00"));
 });
 check("Mochi on a non-Kitchen route never classifies",()=>{
  const d=fictionalOrder("v718-mochi-bar",[{name:"MOCHI INDIVIDUAL",code:"8.20.00.061.00",route:"00007",qty:1}]);
  assert.equal(d.items[0].classification,null);
 });
 check("a route that disagrees with the box never classifies",()=>{
  for(const [label,l] of [["v718-carpaccio-bar",{...CARP,route:"00007"}],
   ["v718-1p-sushi2",{...P1,route:"00006"}],["v718-misso-combinados",{...MISSO,route:"00009"}],
   ["v718-tuna-kitchen",{...TUNA,route:"00002"}]]){
   const d=fictionalOrder(label,[{...l,qty:1}]);
   assert.equal(d.items[0].classification,null,label);
   assert.ok(d.blocking_reasons.includes("CLASSIFICATION_UNKNOWN_"+l.code),label);
  }
 });
 check("Cesar's 01/11 exact rule still outranks the widened bridge (Ceviche)",()=>{
  const d=fictionalOrder("v718-ceviche",[{name:"CEVICHE",code:"9.10.05.070.00",route:"00006",qty:1}]);
  assert.deepEqual(cls(d),[["CEVICHE","CESAR_EXACT_HUMAN_RULE_REVIEW_ONLY","ITEM_FRIO","enrolados_quentes"]]);
 });
 check("installed motor (1e4cf247) and V7.17 motor (c4c2d3c5) are refused before execution",()=>{
  const file=path.join(sandbox,"packaging-current.js");
  const keep=fs.readFileSync(file);
  try{
   for(const [label,bytes] of [["installed",installedMotor],["v717",fs.readFileSync(path.join(root,"tools/fixtures/packaging-current-candidate-f60b03a.js"))]]){
   fs.writeFileSync(file,bytes);
   const target=path.join(outDir,"v718-"+label+"-motor.json");
   const r=run(eventPath,target);
   assert.notEqual(r.status,5);assert.notEqual(r.status,0);
   assert.match(r.stderr,/CANONICAL_PACKAGING_MOTOR_SOURCE_NOT_PINNED_BEFORE_EXEC/);
   assert.ok(!r.stderr.includes(note));assert.ok(!r.stdout.includes(note));
   assert.equal(fs.existsSync(target),false);
   }
  }finally{fs.writeFileSync(file,keep);}
 });
 check("real pinned Itaim routing remains dual-role HOLD on fictional order",()=>{
  const sources=[
   ["routing.json","data/odhen_product_routing_compact_v1.json",
    "d7d4d25bcb882370a37cf748d2d79139b07159a0"],
   ["printer-map.json","data/runtime_printer_map_v1.json",
    "24a3b068598798209f7d9f8492c9cbb3aa973dab"],
   ["non-production.json","data/non_production_delivery_items_v1.json",
    "e14326430770551e132bf6e0f8b54376dee56e6a"]
  ];
  for(const [target,source,expected] of sources){
   const bytes=fs.readFileSync(path.join(root,source));
   assert.equal(blob(bytes),expected,source);
   fs.writeFileSync(path.join(sandbox,target),bytes);
  }
  const output=path.join(outDir,"real-config-fake-order.json");
  const child=run(eventPath,output);
  assert.equal(child.status,5,child.stderr);
  assert.equal(child.stderr,"");
  assert.ok(!child.stdout.includes(note));
  const decision=JSON.parse(fs.readFileSync(output,"utf8"));
  assert.equal(decision.ready,false);
  assert.ok(decision.blocking_reasons.includes(
   "SUSHI1_DUAL_PRODUCTION_ROLE_UNPROVEN_9.10.05.072.00"));
  assert.deepEqual(decision.items[0].targets,[]);
  assert.equal(decision.effects.print,false);
  assert.equal(decision.effects.spooler_write,false);
 });
 check("no output request never writes decision and logs only safe summary",()=>{
  const entries=fs.readdirSync(outDir);
  const v=run();
  assert.equal(v.status,5,v.stderr);
  assert.equal(v.stderr,"");
  const r=JSON.parse(v.stdout.trim());
  assert.equal(r.private_decision_written,false);
  assert.equal(fs.readdirSync(outDir).join("|"),entries.join("|"));
  assert.ok(!v.stdout.includes(note));
 });
}finally{
 fs.rmSync(sandbox,{recursive:true,force:true});
}
check("disposable lab root removed",()=>assert.equal(fs.existsSync(sandbox),false));
if(count!==36)throw Error("V718_OFFHOST_TEST_COUNT_"+count);
console.log("COMANDAS_V718_CANDIDATE_MOTOR_TEST_PASS "+count+"/"+count+
 " SYNTHETIC_ONLY NO_CAIXA_NO_SQL_NO_PRINT");