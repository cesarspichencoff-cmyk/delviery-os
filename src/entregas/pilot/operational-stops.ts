import { createHash } from "node:crypto";

export const PRESET_DESTINATIONS = Object.freeze({
  pinheiros: Object.freeze({label:"TATÁ Sushi Pinheiros",address:"Av. Brigadeiro Faria Lima, 120 - Pinheiros, São Paulo - SP, 05426-200"}),
  poke: Object.freeze({label:"TATÁ Poke",address:"Rua Tucambira, 212 - Pinheiros, São Paulo - SP, 05428-020"}),
});
const PURPOSES = ["entrega_avulsa","transferencia","retirada","servico"] as const;
export type OperationalPurpose = typeof PURPOSES[number];
export type OperationalStop = {order_ref:string;client_ref:string;purpose:OperationalPurpose;label:string;destination:string;note:string};
const OP_REF = /^OPS-(entrega_avulsa|transferencia|retirada|servico)-[a-f0-9]{32}$/;
export const isOperationalRef = (v:unknown):v is string => typeof v==="string" && OP_REF.test(v);
export const operationalPurpose = (v:string):OperationalPurpose|null => {
  const m=OP_REF.exec(v); return m ? m[1] as OperationalPurpose : null;
};
export function operationalLabel(v:string):string {
  return ({"entrega_avulsa":"Entrega avulsa","transferencia":"Transferência","retirada":"Retirada","servico":"Serviço interno"} as Record<string,string>)[operationalPurpose(v)??""] ?? "Serviço operacional";
}
function bad(message:string):never {throw new TypeError(message);}
/** Texto de uma linha, com os espaços arrumados. Fora do tamanho ou com caractere de controle, recusa. */
export function clean(v:unknown,min:number,max:number):string {
  if(typeof v!=="string"||/[\u0000-\u001f\u007f]/.test(v))return bad("Texto inválido.");
  const s=v.trim().replace(/\s+/g," ");
  if(s.length<min||s.length>max)return bad("Confira o texto informado.");
  return s;
}
function record(v:unknown):Record<string,unknown> {
  if(!v||typeof v!=="object"||Array.isArray(v))return bad("Confira as paradas avulsas.");
  return v as Record<string,unknown>;
}
export function prepareOperationalSelection(input:{
  actor:{role:string;actor_id:string}|null;unit:string;requestId:unknown;refs:string[];manual:unknown;maxStops:number;
}):{refs:string[];commercialRefs:string[];stops:OperationalStop[];uiByRef:Map<string,string>} {
  const {actor,unit,requestId,refs,manual,maxStops}=input;
  if(!actor||actor.role!=="motoboy_interno"||!actor.actor_id||unit!=="ITAIM")return bad("Perfil não autorizado.");
  if(!Number.isInteger(maxStops)||maxStops<1||refs.length<1||refs.length>Math.min(maxStops,5)||new Set(refs).size!==refs.length||
    refs.some(r=>typeof r!=="string"||!/^[A-Za-z0-9:_|.-]{1,128}$/.test(r)))return bad("Confira as paradas selecionadas.");
  const drafts=manual===undefined?[]:manual;
  if(!Array.isArray(drafts)||drafts.length>refs.length)return bad("Confira as paradas avulsas.");
  if(drafts.length&&(typeof requestId!=="string"||!/^ct-[A-Za-z0-9-]{32,36}$/.test(requestId)))return bad("Identificador inválido.");
  const seen=new Set<string>(),same=new Set<string>(),byClient=new Map<string,OperationalStop>();
  for(const raw of drafts){
    const x=record(raw);
    if(Object.keys(x).some(k=>!["client_ref","preset","address","purpose","note"].includes(k)))return bad("Campos não permitidos.");
    const c=x.client_ref;
    if(typeof c!=="string"||!/^OPS-DRAFT-[A-Za-z0-9-]{32,36}$/.test(c)||!refs.includes(c)||seen.has(c))return bad("Parada inválida ou repetida.");
    seen.add(c);
    if(typeof x.purpose!=="string"||!PURPOSES.includes(x.purpose as OperationalPurpose))return bad("Escolha a finalidade.");
    const purpose=x.purpose as OperationalPurpose;
    let destination:string,label:string;
    if(x.preset!==undefined&&x.preset!==null){
      if(typeof x.preset!=="string"||!Object.prototype.hasOwnProperty.call(PRESET_DESTINATIONS,x.preset)||x.address!==undefined)return bad("Destino fixo inválido.");
      const p=PRESET_DESTINATIONS[x.preset as keyof typeof PRESET_DESTINATIONS];destination=p.address;label=p.label;
    }else{destination=clean(x.address,6,180);label=operationalLabel("OPS-"+purpose+"-"+"0".repeat(32));}
    const note=x.note===undefined?"":clean(x.note,0,160);
    const sig=JSON.stringify([purpose,destination.toLocaleLowerCase("pt-BR"),note]);
    if(same.has(sig))return bad("Parada duplicada.");same.add(sig);
    const id=createHash("sha256").update(JSON.stringify([unit,actor.actor_id,requestId,c,sig])).digest("hex").slice(0,32);
    byClient.set(c,{order_ref:"OPS-"+purpose+"-"+id,client_ref:c,purpose,label,destination,note});
  }
  const commercialRefs=refs.filter(r=>!byClient.has(r));
  if(commercialRefs.some(r=>r.startsWith("OPS-")))return bad("Referência operacional reservada.");
  const stops=refs.flatMap(r=>{const s=byClient.get(r);return s?[s]:[];});
  return {refs:refs.map(r=>byClient.get(r)?.order_ref??r),commercialRefs,stops,
    uiByRef:new Map(stops.map(s=>[s.order_ref,s.client_ref]))};
}
