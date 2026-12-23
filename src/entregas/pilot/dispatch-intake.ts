import { statSync } from "node:fs";
import { join } from "node:path";
import { handlingFor, PARADA_SO_DEIXAR_S } from "../foundation/dispatch-priority";
import type { AppDispatchOrder } from "./pilot-facade";
import { comandaOf, READER_ROOT } from "./day-orders";
import { lerPedidosReaisDoReader } from "../../platform/leitura/pedidos-reais-do-reader";
export type NeemoBrief = { route:string; address:string; point?:string|null; name:string|null; payment:"online"|"pix"|"levar_maquina"|"dinheiro"|null; forma_pagamento?:string|null; pagamento_online?:boolean|null; valor_pedido?:number|null; contato?:string|null; observacao_entrega?:string|null; number:string; observed:number };
const { loadNeemoOrders, loadNeemoBriefOrders } = require("./neemo-source.cjs") as {loadNeemoOrders(native:unknown,now:number):Map<string,NeemoBrief>;loadNeemoBriefOrders(native:unknown,now:number,refs:readonly string[]):Map<string,NeemoBrief>};
type Candidate = { order_ref:string; label:string; modality:"entrega própria"|"entrega celular"; source:"gestor"|"teknisa"|"neemo"; readyObserved:boolean };
type Result = { candidates:Candidate[]; unavailable:string[] };
const normal=(v:unknown)=>typeof v==="string"?v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase():"";
const day=(ms:number)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(ms);
const code=(v:unknown)=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,20}$/.test(v)?v:null;
const fresh=(value:unknown,now:number,max:number)=>typeof value==="string"&&Number.isFinite(Date.parse(value))&&Date.parse(value)<=now+5000&&now-Date.parse(value)<=max;
export function projectDispatchIntake(view:any,native:any,checkpointFresh:boolean,used:Set<string>,now:number,neemo = new Map<string,NeemoBrief>()):Result{
 const out:Result={candidates:[],unavailable:[]}; const seen=new Set<string>(used);
 if(!view||view.disponivel!==true||view.leitura_velha!==false||!fresh(view.lido_em,now,90000)||!Array.isArray(view.pedidos))out.unavailable.push("gestor");
 else for(const p of view.pedidos){
  const m=normal(p.modalidade); if(!["entrega propria","entrega celular"].includes(m)||p.ativo!==true||!/^[a-f0-9]{64}$/.test(p.chave_gestor??""))continue;
  if(typeof p.etapa!=="string"||!["em preparo","pronto","pronto · entregador na loja","pronto · entregador a caminho"].includes(p.etapa))continue;
  const label=code(p.codigo);if(!label)continue;
  const ref="gestor:"+p.chave_gestor;if(seen.has(ref))continue;seen.add(ref);
  // A confirmação da expedição continua humana; o estado pronto da fonte aparece como evidência.
  out.candidates.push({order_ref:ref,label:"Pedido "+label,modality:m==="entrega celular"?"entrega celular":"entrega própria",source:"gestor",readyObserved:typeof p.etapa==="string"&&(p.etapa==="pronto"||p.etapa.startsWith("pronto · "))});
 }
 if(!checkpointFresh||native?.estado!=="lido"||!Number.isSafeInteger(native.invalidos)||native.invalidos<0||!Array.isArray(native.pedidos))out.unavailable.push("teknisa");
 else {
  // The reader validates each admitted row. One rejected row must not block independently verified Delivery App orders.
  if(native.invalidos!==0)out.unavailable.push("teknisa");
  const ownCounts = new Map<string,number>();
  for(const p of native.pedidos)if(p.origem==="DLV_NMO"&&p.dia===day(now)&&typeof p.codigo_curto==="string")
   ownCounts.set(p.codigo_curto,(ownCounts.get(p.codigo_curto)??0)+1);
  for(const p of native.pedidos){
   const own=p.origem==="DLV_NMO";
   if(!own&&(p.origem!=="DLV_FOS"||native.invalidos!==0))continue;
   if(p.retido!==false||p.dia!==day(now)||!fresh(p.observado_em,now,own?20*60_000:120_000)||
      typeof p.chave!=="string"||!/^0001\|01\|[a-zA-Z0-9_-]{1,40}\|[a-zA-Z0-9_-]{1,40}$/.test(p.chave))continue;
   // Lançado pelo celular não tem número de app: vale a comanda, senão nunca aparecia aqui.
   const label=code(p.codigo_curto)||(own?"":code(comandaOf(p.chave)));if(!label||(own&&ownCounts.get(label)!==1))continue;
   const ref="teknisa:"+p.chave;if(seen.has(ref))continue;seen.add(ref);
   // A printed or imported comanda is not proof that the package is ready to leave.
   out.candidates.push({order_ref:ref,label:"Pedido "+label,modality:own?"entrega própria":"entrega celular",source:own?"neemo":"teknisa",readyObserved:false});
  }
 }
 for(const [ref,order] of neemo){
  if(seen.has(ref)||!fresh(new Date(order.observed).toISOString(),now,120000))continue;
  seen.add(ref);
  out.candidates.push({order_ref:ref,label:"Pedido "+order.number,modality:"entrega própria",source:"neemo",readyObserved:false});
 }
 return out;
}
export function occupiedRefs(snap:any):Set<string>{
 const refs=new Set<string>();for(const o of snap.ready_orders??[])if(typeof o.order_ref==="string")refs.add(o.order_ref);
 for(const t of snap.trips??[])for(const d of t.deliveries??[])if(typeof d.order_ref==="string")refs.add(d.order_ref);return refs;
}
async function readGestorDeliveryView(timeoutMs: number) {
  try {
    const r = await fetch("http://127.0.0.1:5397/api/copiloto?unit_id=ITAIM", {redirect:"error",signal:AbortSignal.timeout(timeoutMs)});
    return r.ok ? (await r.json()).operacao_ifood : null;
  } catch { return null; }
}

export function deliveryBriefFromGestor(view: any, refs: readonly string[], now: number) {
  const result = new Map<string, {cliente: string | null; horario_fonte: string | null}>();
  if (!view || view.disponivel !== true || view.leitura_velha !== false || !fresh(view.lido_em, now, 90000) ||
      !Array.isArray(view.pedidos)) return result;
  const wanted = new Set(refs.filter(ref => /^gestor:[a-f0-9]{64}$/.test(ref)));
  const conflicting = new Set<string>();
  for (const entry of view.pedidos) {
    if (!entry || entry.ativo !== true || !["entrega propria","entrega celular"].includes(normal(entry.modalidade))) continue;
    const ref = "gestor:" + entry.chave_gestor;
    if (!wanted.has(ref) || conflicting.has(ref)) continue;
    const name = typeof entry.nome_cliente === "string" ? entry.nome_cliente.trim() : "";
    const cliente = name && name.length <= 100 && !/[\u0000-\u001f<>]/.test(name) ? name : null;
    const horario_fonte = typeof entry.entrega_ate === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(entry.entrega_ate)
      ? entry.entrega_ate : null;
    if (result.has(ref)) { result.delete(ref); conflicting.add(ref); }
    else result.set(ref, {cliente, horario_fonte});
  }
  return result;
}

export async function loadGestorDeliveryBrief(refs: readonly string[], now = Date.now()) {
  const gestorRefs = refs.filter(ref => ref.startsWith("gestor:"));
  return deliveryBriefFromGestor(gestorRefs.length ? await readGestorDeliveryView(1800) : null, gestorRefs, now);
}

function readNativeDispatch(now: number) {
 const root = READER_ROOT;
 const file = join(root, "state", "reader-watch-checkpoint-v1.json");
 for (let attempt = 0; attempt < 2; attempt++) {
  try {
   const before = statSync(file);
   const age = Date.now() - before.mtimeMs;
   if (!before.isFile() || age < -5000 || age > 120000) break;
   const native = lerPedidosReaisDoReader(root, new Date(now));
   const after = statSync(file);
   if (before.mtimeMs === after.mtimeMs && before.size === after.size && native.estado === "lido") {
    return {native,checkpointFresh:true};
   }
  } catch { /* One retry covers a checkpoint replaced while it is being read. */ }
 }
 return {native:null,checkpointFresh:false};
}

const appLocalClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const localStamp = (ms: number) => appLocalClock.format(ms).replace(" ", "T");

/**
 * Todo pedido próprio do dia que o leitor viu: app (DLV_NMO) e lançado pelo celular no sistema (DLV_FOS).
 *
 * Não esconde por idade nem por retenção: a retenção do leitor é sobre impressão, e o mais atrasado é
 * justamente o que precisa aparecer. A idade vai junto, e quem monta a viagem decide.
 * Estado nativo: só "X" tira da lista (cancelado ou retirado no balcão). "P" é o caixa liberando a comanda para a
 * entrega, não a entrega feita: de 12 a 22/12, em 3 dos 5 pedidos do app com viagem que chegaram a "P", ele veio
 * antes da entrega; e um das 20h17 de 22/12 virou "P" aos 4 minutos, sumiu da lista e ficou sem viagem.
 */
export function projectAppDispatch(
  native: ReturnType<typeof lerPedidosReaisDoReader> | null, checkpointFresh: boolean, since: number, now: number,
  briefs: ReadonlyMap<string, NeemoBrief> = new Map(),
): AppDispatchOrder[] {
  if (!checkpointFresh || native?.estado !== "lido" || !Number.isSafeInteger(since) || since > now) return [];
  const earliest = localStamp(since), latest = localStamp(now + 120_000), today = day(now);
  const afterMidnight = localStamp(now - 6 * 3600_000);
  const rows = native.pedidos.filter(p => {
    const opened = p.aberto_em_local, app = p.origem === "DLV_NMO";
    return p.estado_nativo !== "X" && (app ? /^[0-9]{1,12}$/.test(p.codigo_curto ?? "") : p.origem === "DLV_FOS") &&
      /^0001\|01\|[a-zA-Z0-9_-]{1,40}\|[a-zA-Z0-9_-]{1,40}$/.test(p.chave) &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(opened) && opened >= earliest && opened <= latest &&
      (p.dia === today || opened >= afterMidnight);
  });
  const repeated = new Map<string, number>();
  for (const p of rows) if (p.origem === "DLV_NMO") repeated.set(p.codigo_curto!, (repeated.get(p.codigo_curto!) ?? 0) + 1);
  return rows.map((p): AppDispatchOrder => {
    const order_ref = "teknisa:" + p.chave, app = p.origem === "DLV_NMO";
    const comanda = comandaOf(p.chave), brief = briefs.get(order_ref);
    return { order_ref, source: app ? "app" : "celular", opened_at: new Date(p.aberto_em_local + "-03:00").toISOString(),
      label: !app ? "Lançado no celular · comanda " + comanda
        : "Pedido " + p.codigo_curto + " · App" + (repeated.get(p.codigo_curto!)! > 1 ? " · comanda " + comanda : ""),
      ...(brief ? { payment: brief.payment, quick: handlingFor(brief) === PARADA_SO_DEIXAR_S } : {}) };
  });
}

export function loadAppDispatchOrders(since: number, now = Date.now()) {
  const {native,checkpointFresh} = readNativeDispatch(now);
  // Cada linha já é validada sozinha: uma ilegível não pode esconder todas as outras de quem monta a viagem.
  return {available:checkpointFresh && native?.estado === "lido",
    unreadable:native?.estado === "lido" ? native.invalidos : 0,
    orders:projectAppDispatch(native,checkpointFresh,since,now,checkpointFresh ? loadNeemoOrders(native,now) : undefined)};
}

export function loadNeemoDeliveryBrief(refs: readonly string[], now=Date.now()) {
  if (!refs.some(ref=>ref.startsWith("teknisa:0001|01|"))) return new Map<string,NeemoBrief>();
  const {native,checkpointFresh}=readNativeDispatch(now);
  return selectNeemoBrief(refs,checkpointFresh ? loadNeemoBriefOrders(native,now,refs) : new Map());
}

function selectNeemoBrief(refs: readonly string[], records:Map<string,NeemoBrief>) {
  const wanted=new Set(refs);
  return new Map([...records].filter(([ref])=>wanted.has(ref)));
}

export async function loadDispatchIntake(snap:unknown,now=Date.now()) {
 const view = await readGestorDeliveryView(5000);
 const {native,checkpointFresh}=readNativeDispatch(now);
 const neemo=checkpointFresh ? loadNeemoOrders(native,now) : new Map<string,NeemoBrief>();
 const result=projectDispatchIntake(view,native,checkpointFresh,occupiedRefs(snap),now,neemo);
 const ready=(snap as {ready_orders:{order_ref:string}[]}).ready_orders.map(o=>o.order_ref);
 const route_hints=[...selectNeemoBrief(ready,neemo)].map(([order_ref, record])=>({order_ref,destination:record.route}));
 return {...result,route_hints};
}
