// V7.18 REVIEW-ONLY CANDIDATE — exact V7.17 fork, SYNTHETIC AND PRIVATE ONLY.
// Two differences, nothing else:
//  1. Executes ONLY the candidate Academy motor tata-academia e028261
//     (blob 989b171f…, sha256 95569e32…): 14/10 ledger + 15/12 answers +
//     Cesar's 18/12 answers (750 alone = M, Carpaccio/Tuna alone = Kit
//     Simples, Mochi/Tata Chocolate travel cold, Missoshiro no kit + own P)
//     + 26/11 boxes and box pairs. V7.17's motor (c4c2d3c5…) is refused.
//  2. Mochi, Mochi Individual and Tata Chocolate printed at the Kitchen are
//     classified as desserts. The motor (18/12) carries them COLD whatever
//     the station says. Choux and Cookie stay CLASSIFICATION_UNKNOWN.
// V7.17 REVIEW-ONLY CANDIDATE — exact V7.16 fork, SYNTHETIC AND PRIVATE ONLY.
// Two differences, nothing else:
//  1. Executes ONLY the candidate Academy motor tata-academia f60b03a
//     (blob 9b5137ff…, sha256 c4c2d3c5…), which carries Cesar's 14/10 ledger
//     and the 15/12 answers. The installed motor (sha256 1e4cf247…) is refused.
//     Not the PR #135 pin; swapping the pin is Cesar's decision.
//  2. The strict "exact name -> motor FACT + routed printer" bridge also
//     accepts caixa_fixa, cold selada_650, combinado (Combinados printers
//     only) and Missoshiro in isopor at the Kitchen (A4 says it is hot).
//     Desserts, Mochi, Cookie and any isopor other than Missoshiro stay
//     CLASSIFICATION_UNKNOWN: they print at the Kitchen (00002) and the motor
//     reads that station as HOT. Temperature for desserts is not declared.
// V7.16 ISOLATED OFFHOST CANDIDATE — SYNTHETIC AND PRIVATE ONLY.
// New file: frozen V7.14 original remains byte-for-byte unchanged.
// Strict temp-only root, confined inputs/outputs, redacted stdout, no Reader
// state read, no production sequence, no SQL, printer or operational authority.
// BEGIN V714 CANDIDATE — SOURCE-IDENTITY AT PARSE TIME
// All eight source hashes correspond to the exact bytes consumed.
// The original V7.13 behavior is preserved except for source-race rejection.
// Offline only; not deployed; never prints.
// END V714 CANDIDATE
// BEGIN V713 CANDIDATE — UNINSTALLED, FAIL CLOSED ON SELF-DECLARED APPROVAL
// Exact V712 fork, with no automatic FACT from JSON human override.
// END V713 CANDIDATE
// BEGIN V712 CANDIDATE — REVIEW ONLY, NOT INSTALLED
// Fork of exact V7.10 V2 + 8-rule-lineage candidate.
// Difference: historical human override never becomes FACT for another snapshot.
// All proofs remain offline; no cutover or printer authorization.
// END V712 CANDIDATE
// BEGIN V710 CANDIDATE HEADER — OFFLINE ONLY, uninstalled
// Source: CAIXA_MOOCA consumer Git blob 22e3bdcbbed1cf245088f32679dd29ffb50766c9.
// Preserve installed V2 observations, allergen guard, aliases and exact order overrides.
// Adds rule lineage; no integration/deployment, no printer, no TATA sequence mutation.
// END V710 CANDIDATE HEADER
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const os = require("node:os");
// V7.14: evidence hashes are bound to the bytes ACTUALLY parsed.
const sourceDigestV714 = new Map();
// BEGIN V710 LINEAGE 1 — same installed V2 consumer plus audited origin hashes
function sha256File(file) {
  const real = path.resolve(file);
  if(sourceDigestV714.has(real))return sourceDigestV714.get(real);
  if(path.basename(real)!=="packaging-current.js")
    throw new Error("RULE_SOURCE_DIGEST_NOT_CAPTURED_FROM_READ");
  return crypto.createHash("sha256").update(fs.readFileSync(labExistingFile(real))).digest("hex");
}
// END V710 LINEAGE 1


const here = __dirname;
// This script is intentionally NOT deployable on the Windows cash register.
const tempRoot=fs.realpathSync(os.tmpdir());
const actualRoot=fs.realpathSync(here);
const suffix=path.relative(tempRoot,actualRoot);
if(path.dirname(actualRoot)!==tempRoot||
  !/^comandas-v718-sandbox-[A-Za-z0-9_-]{6,80}$/.test(suffix)||
  fs.lstatSync(here).isSymbolicLink())
  throw new Error("OFFHOST_DISPOSABLE_LAB_ROOT_REQUIRED");
function labPath(file) {
  if(typeof file!=="string"||!file)throw new Error("LAB_FILE_PATH_INVALID");
  const abs=path.resolve(file);
  const relative=path.relative(actualRoot,abs);
  if(!relative||relative===".."||relative.startsWith(".."+path.sep)||
     path.isAbsolute(relative))throw new Error("LAB_FILE_OUTSIDE_SANDBOX");
  return abs;
}
function labExistingFile(file) {
  const abs=labPath(file);
  const stat=fs.lstatSync(abs);
  if(stat.isSymbolicLink()||!stat.isFile()||
     stat.size>2_000_000||stat.size<1)
    throw new Error("LAB_SOURCE_NOT_REGULAR_BOUNDED");
  return abs;
}
const motorPathV714 = path.join(here, "packaging-current.js");
// Exact approved Academy motor bytes, checked BEFORE the first executable load.
// The read-before/read-after equality below only proves no change during load.
const CANONICAL_MOTOR_SHA256_V714 =
  "95569e326b0892eaf539331249fb6867bfcc431285a8b822a520df94654ca047";
// Read once: only these exact authenticated bytes may be executed. A second
// filesystem read by require() would create a check-to-execute swap window.
const motorBytesV714 = fs.readFileSync(labExistingFile(motorPathV714));
const motorDigestBeforeV714 =
  crypto.createHash("sha256").update(motorBytesV714).digest("hex");
if(motorDigestBeforeV714!==CANONICAL_MOTOR_SHA256_V714)
  throw new Error("CANONICAL_PACKAGING_MOTOR_SOURCE_NOT_PINNED_BEFORE_EXEC");
require("node:vm").runInThisContext(motorBytesV714.toString("utf8"),
  {filename:motorPathV714,timeout:1500});
const motorDigestAfterV714 = sha256File(motorPathV714);
if(motorDigestBeforeV714!==motorDigestAfterV714)
  throw new Error("PACKAGING_ENGINE_CHANGED_DURING_LOAD");
sourceDigestV714.set(path.resolve(motorPathV714),motorDigestBeforeV714);
const P = globalThis.TATAPackaging;
if (!P) throw new Error("PACKAGING_ENGINE_MISSING");

function readJson(p) {
  const buf = fs.readFileSync(labExistingFile(p));
  // Current human decisions are copied byte-for-byte from our pinned Git file.
  if(path.basename(p)==="human-clarifications.json"){
    const actual=crypto.createHash("sha1").update("blob "+buf.length+"\0")
      .update(buf).digest("hex");
    if(actual!=="1b87373bdd6412adc33cf2723448625de5100e8e")
      throw new Error("LAB_HUMAN_RULE_SOURCE_DRIFT");
  }
  sourceDigestV714.set(path.resolve(p),
    crypto.createHash("sha256").update(buf).digest("hex"));
  let text;
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    text = buf.subarray(2).toString("utf16le");
  } else {
    text = buf.toString("utf8").replace(/^\uFEFF/, "");
  }
  // Node's JSON.parse SyntaxError can quote the malformed source near the
  // failure, including customer notes. Never propagate those bytes to stderr.
  try{return JSON.parse(text);}
  catch{throw new Error("LAB_JSON_SOURCE_INVALID");}
}
function norm(s) {
  return String(s ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}
// V7.18 (OFFLINE HOLD): mirror the already-audited V6.8 raw quantity
// contract at this separately executed V2 consumer boundary. Never normalize
// an invalid quantity into a fabricated single unit.
function validRawQuantityV718(raw) {
  if(typeof raw!=="string" || !/^\d+(?:\.0+)?$/.test(raw)) return null;
  const n=Number(raw);
  return Number.isSafeInteger(n)&&n>0?n:null;
}
function canonical(raw) {
  const d = String(raw ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (d.length !== 10) return null;
  return d.slice(0,1)+"."+d.slice(1,3)+"."+d.slice(3,5)+"."+d.slice(5,8)+"."+d.slice(8,10);
}
function isExec(n) {
  return /\bcomb(?:inado)?\s+exec(?:utivo)?\b/.test(n) || /\bcombinado\s+executivo\b/.test(n);
}
function isComboOperationalName(n) {
  return /^comb(?:inado)?\b/.test(n);
}
function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const aa = [...a].sort();
  const bb = [...b].sort();
  return aa.every((x, i) => x === bb[i]);
}
// V7.17: exact normalized name -> 14/10 ledger id that states it is HOT.
const HUMAN_HOT_ISOPOR_V717 = Object.freeze({ "missoshiro":"A4" });
// V7.18: exact normalized name -> Cesar's 18/12 statement that it travels cold.
const HUMAN_COLD_DESSERT_V718 = Object.freeze({ "mochi individual":"18/12", "mochi":"18/12", "tata chocolate":"18/12" });
function classificationFromPackagingFactStrict(name, routes) {
  // Source-first bridge: only exact live product name -> FACT from the
  // installed canonical packaging engine. No fuzzy aliases or station guessing.
  const fact = P.categoryOf({ nome:name });
  if (!fact || fact.status !== P.FACT || !fact.category || !routes.length) return null;
  const byRoute = {
    "00002":"cozinha_quentes", "00003":"duplas", "00009":"duplas",
    "00004":"enrolados", "00006":"enrolados", "00007":"bar_bebidas"
  };
  const stations = routes.map(r => byRoute[String(r)] || null);
  if (stations.some(x => !x) || new Set(stations).size !== 1) return null;
  const station = stations[0];
  const allowed = {
    dupla_dyo:["duplas"],
    sashimi:["duplas"],
    enrolado:["enrolados"],
    temaki:["enrolados"],
    prato_quente:["cozinha_quentes"],
    bebida:["bar_bebidas"],
    // V7.17: cold boxes only. A selada_650 routed to the Kitchen would be a hot
    // entry; it keeps the existing Academy/human path and is not opened here.
    caixa_fixa:["duplas"],
    selada_650:["duplas","enrolados"]
  };
  // V7.17: Combinado keeps the existing operational station name used by the
  // Combinados bridge and by Cesar's 01/11 rules; never derived from a guess.
  if (fact.category === "combinado") {
    if (station !== "duplas" || !routes.every(r => r === "00003" || r === "00009")) return null;
    return {
      family:"combinado",
      subfamily:fact.executive ? "executivo" : "combinado",
      station:"combinados",
      truth_class:"PROVEN_ACADEMIA_PACKAGING_RULE",
      review_required:false
    };
  }
  // V7.17: isopor says nothing about temperature. Only Missoshiro has a human
  // statement (14/10 A4: "sopa_acompanhamento_quente"), and only the Kitchen
  // route agrees with it. Mochi (also isopor) prints at the Kitchen too, but
  // nobody declared it hot: it stays unknown until its temperature is declared.
  // V7.18: only the three desserts Cesar answered on 18/12, only at the Kitchen.
  if (Object.hasOwn(HUMAN_COLD_DESSERT_V718, norm(name))) {
    if (station !== "cozinha_quentes" || !["isopor","sobremesa"].includes(fact.category)) return null;
    return {
      family:"sobremesa",
      subfamily:fact.category,
      station,
      truth_class:"PROVEN_ACADEMIA_PACKAGING_RULE_PLUS_HUMAN_COLD_TRAVEL_20261218",
      review_required:false
    };
  }
  if (fact.category === "isopor") {
    if (station !== "cozinha_quentes" || !Object.hasOwn(HUMAN_HOT_ISOPOR_V717, norm(name))) return null;
    return {
      family:"acompanhamento_quente",
      subfamily:"isopor",
      station,
      truth_class:"PROVEN_ACADEMIA_PACKAGING_RULE_PLUS_HUMAN_TEMPERATURE_" + HUMAN_HOT_ISOPOR_V717[norm(name)],
      review_required:false
    };
  }
  if (!(allowed[fact.category] || []).includes(station)) return null;
  const families = {
    dupla_dyo:"dupla",
    sashimi:"sashimi",
    caixa_fixa:"caixa_fixa",
    enrolado:"enrolado",
    temaki:"temaki",
    selada_650:"entrada",
    prato_quente:"prato_quente",
    bebida:"bebida"
  };
  return {
    family:families[fact.category],
    subfamily:fact.category,
    station,
    truth_class:"PROVEN_ACADEMIA_PACKAGING_RULE",
    review_required:false
  };
}
function safeInputPath(file){
  const root=path.join(actualRoot,"isolated-events");
  const target=labPath(file);
  if(path.dirname(target)!==root||
     fs.lstatSync(root).isSymbolicLink()||!fs.statSync(root).isDirectory()||
     !/^[A-Za-z0-9_-]{1,110}\.json$/.test(path.basename(target)))
    throw new Error("LAB_INPUT_NOT_IN_EVENTS_DIRECTORY");
  return labExistingFile(target);
}
function safeOutputPath(file){
  const root=path.join(actualRoot,"isolated-decisions");
  const target=labPath(file);
  if(path.dirname(target)!==root||
     !/^[A-Za-z0-9_-]{1,110}\.json$/.test(path.basename(target))||
     fs.lstatSync(root).isSymbolicLink()||!fs.statSync(root).isDirectory())
    throw new Error("LAB_OUTPUT_NOT_IN_DECISIONS_DIRECTORY");
  if(fs.existsSync(target))throw new Error("LAB_DECISION_ALREADY_EXISTS");
  return target;
}
function writeAtomicJson(outPath,value){
  const target=safeOutputPath(outPath);
  // A crash during a direct write would leave a partial decision under its
  // final name. Stage in the same directory; publish only after full fsync.
  // Hard-link creation is exclusive and never replaces an existing decision.
  const tmp=target+".tmp-"+crypto.randomBytes(12).toString("hex");
  let opened=false;
  try{
    const handle=fs.openSync(tmp,"wx",0o600);
    opened=true;
    try{
      fs.writeFileSync(handle,JSON.stringify(value)+"\n",{encoding:"utf8"});
      fs.fsyncSync(handle);
    }finally{fs.closeSync(handle);}
    fs.linkSync(tmp,target);
  }finally{
    if(opened&&fs.existsSync(tmp))fs.unlinkSync(tmp);
  }
}
const eventPath=process.argv[2];
const outPath=process.argv[3]||null;
if(!eventPath||process.argv.length>4)throw new Error("OFFHOST_LAB_EVENT_REQUIRED");
const event=readJson(safeInputPath(eventPath));
if(event.schema!=="deliveryos.tata-reader-stable-order-event.v1")
 throw new Error("LAB_EVENT_SCHEMA_INVALID");
const hdr=event.order;
const parts=[hdr?.CDFILIAL,hdr?.CDLOJA,hdr?.NRVENDAREST,hdr?.NRCOMANDA];
if(!hdr||hdr.IDORGCMDVENDA!=="DLV_IFO"||
   parts[0]!=="0001"||parts[1]!=="01"||
   parts.some(v=>typeof v!=="string"||v.length<1||v.length>10||
     /[|\x00-\x1f\x7f]/.test(v))||
   event.order_key!==parts.join("|"))
 throw new Error("LAB_ITAIM_NATIVE_IFOOD_SCOPE_INVALID");

// Recompute the exact Reader V2 snapshot projection (same eight header
// fields, five fields per item, and canonical observation row order).
// This proves only self-consistency of the supplied event, NOT source
// authenticity or finality of the application's database transaction.
function canonicalSnapshotHashV716(order){
  const head=["CDFILIAL","CDLOJA","NRVENDAREST","NRCOMANDA",
    "NRCOMANDAEXT","IDORGCMDVENDA","IDSTCOMANDA","DTHRABERMESA"];
  const itemKeys=["NRPRODCOMVEN","CDPRODUTO","CDARVPROD",
    "QTPRODCOMVEN","IDSTPRCOMVEN"];
  if(!order||!Array.isArray(order.items)||
    !Array.isArray(order.observation_rows)||order.items.length<1||
    order.items.length>200||
    head.some(k=>!Object.hasOwn(order,k))||
    order.items.some(i=>!i||itemKeys.some(k=>!Object.hasOwn(i,k))))
    return null;
  const basis={};
  for(const k of head)basis[k]=order[k];
  basis.items=order.items.map(item=>{
    const fields={};for(const k of itemKeys)fields[k]=item[k];return fields;
  });
  if(order.observation_rows.length)basis.observation_rows=order.observation_rows;
  return crypto.createHash("sha256").update(JSON.stringify(basis)).digest("hex");
}
if(typeof event.snapshot_hash!=="string"||
  !/^[a-f0-9]{64}$/i.test(event.snapshot_hash)||
  canonicalSnapshotHashV716(hdr)!==event.snapshot_hash.toLowerCase())
  throw new Error("LAB_NATIVE_SNAPSHOT_HASH_INVALID_NO_OUTPUT");

const cache = readJson(path.join(here, "product-identity-cache-v1.json"));
const academy = readJson(path.join(here, "app-data.json"));
const aliases = readJson(path.join(here, "product-aliases-v1.json"));
const orderOverrides = readJson(path.join(here, "human-order-overrides-v1.json"));
const humanClarifications=readJson(path.join(here,"human-clarifications.json"));
const routing = readJson(path.join(here, "routing.json"));
const printerMap = readJson(path.join(here, "printer-map.json"));
const nonProduction = readJson(path.join(here, "non-production.json"));
// BEGIN V710 LINEAGE 2 — eight files that actually determine this decision
const ruleLineage = Object.freeze({
  academy_rule_refs: Object.freeze([
    "tata-academia:installed/packaging-current.js#sha256=" + sha256File(path.join(here, "packaging-current.js")),
    "tata-academia:installed/app-data.json#sha256=" + sha256File(path.join(here, "app-data.json"))
  ]),
  delivery_rule_refs: Object.freeze([
    "deliveryos:installed/routing.json#sha256=" + sha256File(path.join(here, "routing.json")),
    "deliveryos:installed/printer-map.json#sha256=" + sha256File(path.join(here, "printer-map.json")),
    "deliveryos:installed/non-production.json#sha256=" + sha256File(path.join(here, "non-production.json")),
    "deliveryos:installed/product-identity-cache-v1.json#sha256=" + sha256File(path.join(here, "product-identity-cache-v1.json")),
    "deliveryos:installed/product-aliases-v1.json#sha256=" + sha256File(path.join(here, "product-aliases-v1.json")),
    "deliveryos:installed/human-order-overrides-v1.json#sha256=" + sha256File(path.join(here, "human-order-overrides-v1.json")),
    "deliveryos:review-only/human-clarifications.json#sha256=" + sha256File(path.join(here,"human-clarifications.json"))
  ])
});
// END V710 LINEAGE 2


if (cache.schema !== "deliveryos.product-identity-cache.v1") throw new Error("IDENTITY_CACHE_SCHEMA_MISMATCH");
if (aliases.schema !== "deliveryos.academia-live-product-aliases.v1") throw new Error("PRODUCT_ALIASES_SCHEMA_MISMATCH");
if (orderOverrides.schema !== "deliveryos.human-exact-order-overrides.v1") throw new Error("ORDER_OVERRIDES_SCHEMA_MISMATCH");
if(humanClarifications.schema!==
  "tata.comandas.cesar-operational-clarifications-20261101.v1.review-only"||
   humanClarifications.store_scope!=="ITAIM_0001_01"||
   humanClarifications.origin!=="CESAR_DIRECT_CHAT_THIS_TURN"||
   humanClarifications.print_authorized!==false||
   !Array.isArray(humanClarifications.product_rules)||
   humanClarifications.product_rules.length!==6)
  throw new Error("LAB_HUMAN_REVIEW_RULES_SCHEMA_INVALID");
if (routing.schema !== "deliveryos.odhen.product-routing.compact.v1") throw new Error("ROUTING_SCHEMA_MISMATCH");
if (printerMap.schema !== "deliveryos.runtime-printer-map.v1") throw new Error("PRINTER_MAP_SCHEMA_MISMATCH");

// Never let Map's implicit last-wins turn duplicate native IDs, Academy
// names or approved aliases into a silently substituted product identity.
// Production catalogs can have legitimate ambiguity: this laboratory
// candidate refuses to choose without independent resolution.
function indexUniqueV716(rows,keyOf,label){
  if(!Array.isArray(rows)||rows.length>10000)
    throw new Error("LAB_"+label+"_CATALOG_STRUCTURE_INVALID");
  const index=new Map();
  for(const row of rows){
    if(!row||typeof row!=="object"||Array.isArray(row))
      throw new Error("LAB_"+label+"_CATALOG_ROW_INVALID");
    const key=keyOf(row);
    if(typeof key!=="string"||!key||key!==key.trim()||key.length>250)
      throw new Error("LAB_"+label+"_CATALOG_KEY_INVALID");
    if(index.has(key))throw new Error("LAB_"+label+"_DUPLICATE_KEY_HOLD");
    index.set(key,row);
  }
  return index;
}
// Exact human rule, already decided by Cesar. Review evidence only; this
// cannot identify the first native print, attest SQL, or authorize a ticket.
const HUMAN_LOGICAL_STATION=Object.freeze({
 SUSHI_QUENTES:"enrolados_quentes",COZINHA:"cozinha_quentes",
 BAR:"bar_bebidas",COMBINADOS:"combinados"
});
const HUMAN_LOGICAL_PRINTER_CODES=Object.freeze({
 SUSHI_QUENTES:["00004","00006"],COZINHA:["00002"],
 BAR:["00007"],COMBINADOS:["00003","00009"]
});
function humanReviewClassificationV1(code,name,routes){
 const rules=humanClarifications.product_rules.filter(r=>r.code===code);
 if(rules.length!==1)return null;
 const r=rules[0];
 if(norm(r.label)!==norm(name)||
    !Object.hasOwn(HUMAN_LOGICAL_STATION,r.stated_area)||
    !Array.isArray(routes)||routes.length!==1||
    !HUMAN_LOGICAL_PRINTER_CODES[r.stated_area]?.includes(routes[0])||
    r.conference_ticket_policy!=="UNCHANGED"||
    typeof r.new_production_ticket_policy!=="string"||
    !r.new_production_ticket_policy.startsWith("BY_PROVEN_"))
  return null;
 return {family:r.stated_family,station:HUMAN_LOGICAL_STATION[r.stated_area],
   review_required:false};
}
const cacheByProduct=indexUniqueV716(cache.rows,
  r=>r.CDPRODUTO===null||r.CDPRODUTO===undefined?"":String(r.CDPRODUTO),
  "NATIVE_PRODUCT");
const academyByName=indexUniqueV716(academy.products,
  p=>norm(p.nome),"ACADEMY_PRODUCT_NAME");
const aliasByName=indexUniqueV716(aliases.aliases,
  a=>norm(a.live_name),"APPROVED_ALIAS_NAME");
// V8.45: A duplicated printer code is ambiguous, even if its last row has
// a plausible address. Keep the first row for review; NEVER silently last-win.
const printerByCode = new Map();
const duplicatePrinterCodes = new Set();
for (const p of (printerMap.mappings || [])) {
  const rc = String(p?.printer_code ?? "");
  if (printerByCode.has(rc)) duplicatePrinterCodes.add(rc);
  else printerByCode.set(rc, p);
}
const observationRows = Array.isArray(event.order?.observation_rows)
  ? event.order.observation_rows
  : [];
const orderObservations = [];
const itemObservationsByIndex = new Map();
const seenObservationKeys = new Set();
const observationBlockers = [];
if (event.order?.observation_scan_complete !== true) {
  observationBlockers.push("OBSERVATION_SOURCE_NOT_PROVEN_COMPLETE");
}
for (const row of observationRows) {
  if (!row || typeof row !== "object") continue;
  const value = String(row.value ?? "").trim();
  if (!value) continue;
  const sourceField = String(row.source_field ?? "UNKNOWN_FIELD").trim();
  const scope = row.scope_hint === "item" || row.scope_hint === "order"
    ? row.scope_hint
    : "unknown";
  if (row.join_proven !== true) {
    observationBlockers.push("OBSERVATION_JOIN_NOT_PROVEN:" + sourceField);
    continue;
  }
  // Alergia declarada em observacao confiavel exige revisao humana.
  // Nunca converter mencao textual em permissao implicita de imprimir ou manipular alimento.
  // Aplicar inclusive quando a regra de embalagem/kit esta completa.
  if (/\balerg(?:ia|ico|ica|icos|icas)\b|\banafilaxia\b/.test(norm(value))) {
    observationBlockers.push("ALLERGEN_NOTE_REQUIRES_HUMAN_REVIEW");
  }  const key = sourceField + "|" + value.toLocaleUpperCase("pt-BR") + "|" + String(row.item_index ?? "");
  if (seenObservationKeys.has(key)) continue;
  seenObservationKeys.add(key);
  const entry = { source_field: sourceField, value };
  if (scope === "order") {
    orderObservations.push(entry);
    continue;
  }
  if (scope === "item") {
    const idx = Number(row.item_index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= (event.order?.items || []).length) {
      observationBlockers.push("OBSERVATION_ITEM_JOIN_TARGET_INVALID:" + sourceField);
      continue;
    }
    const current = itemObservationsByIndex.get(idx) || [];
    current.push(entry);
    itemObservationsByIndex.set(idx, current);
    continue;
  }
  observationBlockers.push("OBSERVATION_SCOPE_NOT_PROVEN:" + sourceField);
}

// V8.44: The upstream readiness bit is not allowed to hide source blockers.
// This V7.14 fork is an UNINSTALLED shadow candidate: never authorizes print.
const upstreamBlockers = [];
if (event.ready_for_downstream_shadow !== true) {
  upstreamBlockers.push("UPSTREAM_EVENT_NOT_READY");
}
if (!Array.isArray(event.blockers)) {
  upstreamBlockers.push("UPSTREAM_EVENT_BLOCKERS_MALFORMED");
} else {
  for (const blocker of event.blockers) {
    upstreamBlockers.push("UPSTREAM_" + String(blocker));
  }
}
if (!Array.isArray(event.service_resolution?.blockers)) {
  upstreamBlockers.push("UPSTREAM_SERVICE_BLOCKERS_MALFORMED");
} else {
  for (const blocker of event.service_resolution.blockers) {
    upstreamBlockers.push("UPSTREAM_SERVICE_" + String(blocker));
  }
}
const blockers = [...upstreamBlockers, ...observationBlockers];
const items = [];
const packEntries = [];

for (const [index, raw] of (event.order.items || []).entries()) {
  const quantity = validRawQuantityV718(raw?.QTPRODCOMVEN);
  if(quantity===null) {
    blockers.push("RAW_ITEM_QUANTITY_INVALID:" + String(index+1));
    // Do not produce a fictitious item, box or kit from corrupted raw input.
    continue;
  }
  // Every raw line needs its own original product identity.
  if(typeof raw?.CDPRODUTO!=="string" || !raw.CDPRODUTO.trim()) {
    blockers.push("PACKAGING_SOURCE_PRODUCT_ID_MISSING:" + String(index+1));
    continue;
  }
  const id = cacheByProduct.get(raw.CDPRODUTO);
  const code = canonical(raw.CDARVPROD);
  if (!id) {
    blockers.push("IDENTITY_NOT_FOUND_" + raw.CDPRODUTO);
    continue;
  }
  if (id.canonical !== code) {
    blockers.push("IDENTITY_CANONICAL_MISMATCH_" + raw.CDPRODUTO);
    continue;
  }

  const name = String(id.NMPRODUTO || "").trim();
  const n = norm(name);
  let routes = Array.isArray(routing.products?.[code]) ? [...routing.products[code]] : [];
  // Preserve the configured list for review; a repeated destination is not
  // two independent production stations or permission to print twice.
  if (new Set(routes).size !== routes.length)
    blockers.push("ROUTE_DUPLICATED_FOR_PRODUCT_" + code);
  for (const rc of routes) {
    if (duplicatePrinterCodes.has(String(rc)))
      blockers.push("PRINTER_CODE_AMBIGUOUS_" + code);
  }
  const np = nonProduction.items?.[code] || null;
  let routingStatus = "ROUTED";

  if (!routes.length) {
    if (np) routingStatus = "NO_OWN_PRODUCTION_TICKET";
    else blockers.push("ROUTE_NOT_FOUND_" + code);
  }

  // A pair in the official product map is NOT a verified LUNCH/DINNER
  // switch. The observed Odhen ImpressaoPedido.php source has separate
  // production and production2 flows; the actual runtime effect still
  // requires proof. Until then neither station may be asserted as chosen.
  // Keep other independent stations visible for diagnosis only; the entire
  // decision remains held and has no printer/spooler effects.
  if (routes.includes("00009") && routes.includes("00003")) {
    blockers.push("SUSHI1_DUAL_PRODUCTION_ROLE_UNPROVEN_" + code);
    routes = routes.filter(x => x !== "00009" && x !== "00003");
  }
  if (routes.includes("00006") && routes.includes("00004")) {
    blockers.push("SUSHI2_DUAL_PRODUCTION_ROLE_UNPROVEN_" + code);
    routes = routes.filter(x => x !== "00006" && x !== "00004");
  }

  const targets = routes
    .map(rc => printerByCode.get(rc))
    .filter(Boolean)
    .map(p => ({
      printer_code: p.printer_code,
      printer_name: p.printer_name,
      printer_ip: p.printer_ip
    }));
  if (routes.length !== targets.length) blockers.push("PRINTER_MAP_MISSING_" + code);
  // V8.46: verify the LOGICAL station identifier in shadow.
  // Offline receipt previews deliberately use fictitious printers without IP.
  // Endpoint availability/identity belongs to the separate physical preflight.
  if (routes.some(rc => {
    const p = printerByCode.get(rc);
    return !!p && (
      typeof p.printer_code !== "string" || !/^[0-9]{5}$/.test(p.printer_code) ||
      p.printer_code !== rc ||
      typeof p.printer_name !== "string" || !p.printer_name.trim());
  })) blockers.push("PRINTER_TARGET_INCOMPLETE_" + code);

  let classification = null;
  let classificationSource = null;
  const alias = aliasByName.get(n);
  const humanReview=humanReviewClassificationV1(code,name,routes);
  const exactAcademy=academyByName.get(n);
  if(humanReview && exactAcademy?.classification?.review_required===false &&
     norm(exactAcademy.classification.station)!==norm(humanReview.station))
    blockers.push("HUMAN_ACADEMY_STATION_CONFLICT_"+code);
  if(humanReview && alias && alias.classification?.review_required===false &&
     norm(alias.classification.station)!==norm(humanReview.station))
    blockers.push("HUMAN_ALIAS_STATION_CONFLICT_"+code);

  // Compute a strict documented fallback but never outrank human aliases or
  // exact Academy classification. Only use it for classifications not mapped.
  const packagingClassification = classificationFromPackagingFactStrict(name, routes);  const routedToCombinados = routes.includes("00009") || routes.includes("00003");

  if (alias && String(alias.canonical_code || "").trim() === code) {
    // A human alias may exist but still require review; absence is NOT false.
    if(alias.classification?.review_required === false) {
      classification = alias.classification;
      classificationSource = "HUMAN_CONFIRMED_NAME_ALIAS_2026_10_05";
    } else if(humanReview){
      classification=humanReview;
      classificationSource="CESAR_EXACT_HUMAN_RULE_REVIEW_ONLY";
    } else blockers.push("ALIAS_CLASSIFICATION_UNREVIEWED_" + code);
  } else if (alias) {
    blockers.push("ALIAS_CANONICAL_IDENTITY_MISMATCH_" + code);
  } else if (isExec(n) && routedToCombinados) {
    classification = {
      family: "combinado",
      subfamily: "executivo",
      station: "combinados",
      review_required: false
    };
    classificationSource = "ACADEMIA_OPERATIONAL_COMBO_BRIDGE_2026_10_07";
  } else if (isComboOperationalName(n) && routedToCombinados) {
    classification = {
      family: "combinado",
      subfamily: "combinado",
      station: "combinados",
      review_required: false
    };
    classificationSource = "ACADEMIA_OPERATIONAL_COMBO_BRIDGE_2026_10_07";
  } else {
    const exact = exactAcademy;
    if (exact?.classification?.review_required === false) {
      classification = exact.classification;
      classificationSource = "ACADEMIA_EXACT_NAME";
    } else if (humanReview){
      classification=humanReview;
      classificationSource="CESAR_EXACT_HUMAN_RULE_REVIEW_ONLY";
    } else if (
      n === "sashimi tataki de salmao" &&
      code === "9.10.05.072.00" &&
      (sameSet(routes, ["00009"]) || sameSet(routes, ["00003"]))
    ) {
      const academyVariant = academyByName.get("sashimi tataki");
      if (academyVariant?.classification?.review_required === false) {
        classification = academyVariant.classification;
        classificationSource = "ACADEMIA_EXACT_VARIANT_CANONICAL_ROUTE_2026_10_07";
      } else {
        blockers.push("CLASSIFICATION_VARIANT_SOURCE_MISSING_" + code);
      }
    } else if (
      n === "sprite 350ml - un" &&
      code === "8.00.05.040.00" &&
      sameSet(routes, ["00007"])
    ) {
      const academyVariant = academyByName.get("sprite 350ml");
      if (academyVariant?.classification?.review_required === false) {
        classification = academyVariant.classification;
        classificationSource = "ACADEMIA_EXACT_VARIANT_CANONICAL_ROUTE_2026_10_07";
      } else {
        blockers.push("CLASSIFICATION_VARIANT_SOURCE_MISSING_" + code);
      }
    } else if (
      n === "coca cola zero 350ml - un" &&
      code === "8.00.05.010.00" &&
      sameSet(routes, ["00007"])
    ) {
      classification = {
        family: "bebida",
        subfamily: "refrigerante",
        station: "bar_bebidas",
        review_required: false
      };
      classificationSource = "LIVE_EXACT_ALIAS_2026_10_05";
    } else if (!exact && packagingClassification && routingStatus === "ROUTED") {
      classification = packagingClassification;
      classificationSource = "ACADEMIA_DOCUMENTED_CATEGORY_EXACT_NAME_AND_ROUTED_STATION_2026_10_07";
    } else if (routingStatus === "NO_OWN_PRODUCTION_TICKET") {
      classification = {
        family: "nao_producao",
        subfamily: np.logical_plaza || "nao_producao",
        station: null,
        review_required: false
      };
      classificationSource = "NON_PRODUCTION_AUTHORITY";
    } else {
      blockers.push("CLASSIFICATION_UNKNOWN_" + code);
    }
  }

  const item = {
    item_index: index + 1,
    CDPRODUTO: String(raw.CDPRODUTO),
    canonical_code: code,
    product_name: name,
    quantity,
    routing_status: routingStatus,
    targets,
    classification,
    classification_source: classificationSource,
    observations: itemObservationsByIndex.get(index) || []
  };
  items.push(item);

  if (classification?.review_required === false &&
      typeof classificationSource === "string" && !!classificationSource &&
      !!name && typeof classification.family === "string" &&
      !!classification.family.trim()) {
    packEntries.push({ product: { nome: name, classification }, quantity });
  } else {
    blockers.push("PACKAGING_INPUT_CLASSIFICATION_NOT_PROVEN:" + String(index+1));
  }
}

let packaging = null;
let kits = null;
// V7.41: neither motor may receive a filtered subset of the original order.
// Preserve original line order and distinguish two rows of the same product.
const sourceRows = Array.isArray(event.order?.items) ? event.order.items : [];
const lineIds = sourceRows.map(row => row?.NRPRODCOMVEN);
const sourceLinesUnique = sourceRows.length > 0 &&
  lineIds.every(v => typeof v === "string" && /^\d{1,6}$/.test(v)) &&
  new Set(lineIds).size === lineIds.length;
const packInputExact = sourceLinesUnique && sourceRows.length === items.length &&
  items.length === packEntries.length &&
  items.every((item,i) => {
    const original = sourceRows[i];
    const input = packEntries[i];
    return item.item_index === i+1 &&
      item.CDPRODUTO === original.CDPRODUTO &&
      item.canonical_code === canonical(original.CDARVPROD) &&
      item.quantity === validRawQuantityV718(original.QTPRODCOMVEN) &&
      item.product_name === input.product.nome &&
      item.classification === input.product.classification &&
      item.classification?.review_required === false &&
      typeof item.classification_source === "string" &&
      !!item.classification_source &&
      input.quantity === item.quantity;
  });
if (!sourceLinesUnique) blockers.push("PACKAGING_INPUT_SOURCE_LINE_IDS_UNPROVEN");
if (packInputExact) {
  packaging = P.packComanda(packEntries);
  kits = P.kitVerdict(packEntries);
} else {
  blockers.push("PACKAGING_SKIPPED_INCOMPLETE_OR_UNREVIEWED_ORDER");
  if (blockers.some(x => x.startsWith("RAW_ITEM_QUANTITY_INVALID:")))
    blockers.push("PACKAGING_SKIPPED_INVALID_RAW_QUANTITY");
}

// BEGIN V712 HUMAN OVERRIDE GATE — no future order may inherit a historical override
const exactOrderOverrides = (orderOverrides.orders || []).filter(o =>
  String(o.teknisa_sequence || "") === String(event.order.NRCOMANDA || "") &&
  String(o.ifood_sequence || "") === String(event.order.NRCOMANDAEXT || "")
);
const exactOrderOverride = exactOrderOverrides.length === 1 ? exactOrderOverrides[0] : null;
const exactOverrideBound = exactOrderOverride &&
  exactOrderOverride.scope === "EXACT_SNAPSHOT_ONLY" &&
  exactOrderOverride.store_id === event.order.CDFILIAL &&
  exactOrderOverride.loja_id === event.order.CDLOJA &&
  exactOrderOverride.operational_date === String(event.order.DTHRABERMESA || "").slice(0,10) &&
  exactOrderOverride.order_key === event.order_key &&
  /^[a-f0-9]{64}$/.test(String(exactOrderOverride.snapshot_hash || "")) &&
  exactOrderOverride.snapshot_hash === event.snapshot_hash &&
  Array.isArray(exactOrderOverride.source_refs) &&
  exactOrderOverride.source_refs.length > 0 &&
  exactOrderOverride.source_refs.every(ref => typeof ref === "string" &&
    ref.length >= 12 && ref.length <= 200 && !/[\r\n]/.test(ref));
if (exactOrderOverrides.length > 1) blockers.push("HUMAN_ORDER_OVERRIDE_AMBIGUOUS");
else if (exactOrderOverride && !exactOverrideBound)
  blockers.push("HUMAN_ORDER_OVERRIDE_NOT_BOUND_TO_EXACT_SNAPSHOT");
// BEGIN V713 INDEPENDENT AUTHORITY BOUNDARY
// An exact structural claim is STILL only a self-asserted JSON file.
// Even a matching digest and plausible review refs do not authenticate an
// operator or establish that César approved new bags/kits for this snapshot.
// No historical override may create FACT until a separate reviewed authority
// protocol exists and has been proven. Current effect is BLOCKED SHADOW only.
if (exactOrderOverride && exactOverrideBound) {
  blockers.push("HUMAN_ORDER_OVERRIDE_ATTESTATION_NOT_VERIFIED");
}
// END V713 INDEPENDENT AUTHORITY BOUNDARY

if (!packaging) {
  blockers.push("PACKAGING_NOT_RUN");
} else {
  if (packaging.has_unknown === true) blockers.push("PACKAGING_UNKNOWN");
  if (!packaging.bags || packaging.bags.size_status !== "FACT") blockers.push("BAG_SIZE_NOT_FACT");
  if (packaging.bags?.exact_bag_count_status !== "FACT") blockers.push("BAG_COUNT_NOT_FACT");
}
if (!kits || kits.status !== "FACT") blockers.push("KITS_NOT_FACT");

// No ProgramData lookup, no current or provisional production number.
const sequence=null;
blockers.push("OFFHOST_LAB_ONLY_NO_PRODUCTION_SEQUENCE");
blockers.push("LAB_REVISION_NOT_INDEPENDENTLY_AUTHENTICATED");

const core = {
  order_key: event.order_key,
  snapshot_hash: event.snapshot_hash,
  ifood_sequence: event.order.NRCOMANDAEXT,
  teknisa_sequence: event.order.NRCOMANDA,
  service: event.service_resolution,
  items,
  order_observations: orderObservations,
  observation_scan_complete: event.order?.observation_scan_complete === true,
  packaging,
  kits,
  sequence
};
const fingerprint = crypto.createHash("sha256")
  .update(JSON.stringify(core))
  .digest("hex");

const result = {
  schema: "deliveryos.live-shadow-decision.v1",
  generated_at: new Date().toISOString(),
  ready: blockers.length === 0,
  blocking_reasons: [...new Set(blockers)].sort(),
  fingerprint,
  ...core,
  // BEGIN V710 LINEAGE 3 — outside legacy V2 core fingerprint on purpose
  rule_lineage: ruleLineage,
  // END V710 LINEAGE 3
  effects: {
    database_read: false,
    database_write: false,
    sequence_binding_write: false,
    print: false,
    spooler_write: false,
    odhen_write: false,
    fiscal_action: false,
    sefaz_call: false
  }
};

if (outPath) writeAtomicJson(outPath, result);
process.stdout.write(JSON.stringify({
 schema:"tata.comandas.v718-offhost-lab-result.v1",
 status:"HOLD",
 synthetic_only:true,
 private_decision_written:Boolean(outPath),
 blocker_categories_count:result.blocking_reasons.length,
 item_count:result.items.length,
 real_order_proven:false,
 production_sequence_authorized:false,
 print_authorized:false
})+"\n");
process.exit(result.ready ? 0 : 5);
