// Escopo comercial confirmado pelo gestor; receita física é outro contrato.
export const GRUPOS_COZINHA=Object.freeze([
 {id:"hot",nome:"Hot",itens:[{sku:"9.50.00.060.00",nome:"Hot Roll"},{sku:"9.50.00.080.00",nome:"Hot Tatá"}]},
 {id:"ebiten",nome:"Ebiten",itens:[{sku:"9.50.00.050.00",nome:"Uramaki Ebiten"},{sku:"9.60.00.040.00",nome:"Temaki Ebiten"}]},
 {id:"skin",nome:"Skin",itens:[{sku:"9.50.00.130.00",nome:"Uramaki Skin"},{sku:"9.60.00.050.00",nome:"Temaki Skin"}]},
 {id:"shiso",nome:"Shisso",itens:[{sku:"9.10.05.060.00",nome:"Tuna Shisso"}]}
]);
const mapa=new Map(GRUPOS_COZINHA.flatMap(g=>g.itens.map(i=>[i.sku,g.id])));
export const grupoComercialCozinha=sku=>mapa.get(sku)??null;
export function gruposComerciaisCozinha(linhas,snapshots,cat){
 return GRUPOS_COZINHA.map(g=>({...g,itens:g.itens.map(i=>{
 const sum=c=>snapshots[c]&&cat.has(i.sku)?linhas.filter(l=>l.canal===c&&l.sku.sku===i.sku).reduce((a,l)=>a+l.quantidade,0):null;
 const delivery=sum("delivery"),salao=sum("salao");return {...i,delivery,salao,total:delivery!==null&&salao!==null?delivery+salao:null}
 })}));
}
