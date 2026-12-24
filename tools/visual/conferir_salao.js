// Confere o que o leitor do salao viu com o que o caixa vendeu: procura item que esteve na comanda e nao foi vendido, cancelado com registro nem passado para outra mesa.
// SO LEITURA. Roda no computador do caixa pela entrada padrao do node (Get-Content ... | node -), sem salvar nada la. Antes de rodar, trocar as tres marcas pelos dados:
//   __D__    = itens vendidos,  "venda,mesa,hora,codigo,qtd;"  (TEKNISA.VENDA + TEKNISA.ITEMVENDA, com SO as mesas)
//   __P__    = produtos,        "codigo|nome|preco;"           (TEKNISA.PRODUTO)
//   __DIAS__ = dias,            "aaaa-mm-dd,aaaa-mm-dd"        (o banco guarda ~6 dias)
// Medido de 18 a 23/12/2026: 525 contas, 3.567 itens, 0 sem destino. Codigo terminado em 00000 e taxa de servico: ignorar.
// O que NAO ve: item que nunca foi digitado e "desistencia", que o caixa guarda sem hora e sem motivo. A saida nao traz nome de ninguem.
const fs=require("fs"),p=require("path"),d="C:\\Users\\Tata\\TATA-ITAIM-SALAO-ANALISE\\salao-live-v113-shadow";
const nome={};for(const l of `__P__`.split(";")){const [c,n,v]=l.split("|");if(c)nome[c]=[n,Number(v)]}
const db={};for(const l of "__D__".split(";")){if(!l)continue;const [n,m,h,c,q]=l.split(",");const o=db[n]||(db[n]={m,h,p:{}});o.p[c]=(o.p[c]||0)+Number(q)}
const mais=(x,n)=>new Date(Date.parse(x+"T12:00:00Z")+n*864e5).toISOString().slice(0,10);
for(const dia of "__DIAS__".split(",")){const cache={},vend={};let obs=0;
 for(const [dd,ate] of [[dia,"99"],[mais(dia,1),"05"]]){const rd=p.join(d,"receipts-"+dd);if(!fs.existsSync(rd))continue;
  for(const f of fs.readdirSync(rd).filter(x=>x.startsWith("receipt-")&&x.endsWith(".json")).sort()){const r=JSON.parse(fs.readFileSync(p.join(rd,f),"utf8"));if(!r.file)continue;const h=r.observed_at.slice(11,16);if(h.slice(0,2)>=ate)continue;obs++;
   let s=cache[r.file];if(!s){try{s=cache[r.file]=JSON.parse(fs.readFileSync(p.join(d,p.basename(r.file)),"utf8"))}catch(e){continue}}
   for(const v of s.sales){const k=v.sale_key.split("|")[2];const o=vend[k]||(vend[k]={mesa:v.mesa,ab:v.abertura,ini:h,itens:{}});o.fim=h;o.mesa=v.mesa;for(const c of v.commands)for(const i of c.items){const x=o.itens[i.item_key]||(o.itens[i.item_key]={c:i.codigo,ini:h,mx:0});x.q=Number(i.quantidade);x.mx=Math.max(x.mx,x.q);x.can=i.cancelamento;x.fim=h;x.ped=i.pedido;x.dm=i.desconto_manual_raw}}}}
 const T={abertas:0,comVenda:0,semVenda:0,itens:0,cancel:0,transf:0,sumiu:0,vazias:0,abertaAinda:0,menos:0,desc:0};const L=[];const ult=Object.values(vend).map(v=>v.fim).sort().pop();
 for(const k in vend){const v=vend[k];if(!v.ab.startsWith(dia))continue;T.abertas++;const it=Object.values(v.itens);T.itens+=it.length;T.cancel+=it.filter(i=>i.can).length;T.desc+=it.filter(i=>i.dm=="S").length;const viv=it.filter(i=>!i.can);
  for(const i of viv)if(i.mx>i.q){T.menos++;L.push("  QTD DIMINUIU mesa "+v.mesa+" "+(nome[i.c]||[i.c])[0]+" de "+i.mx+" para "+i.q+" ate "+i.fim)}
  if(db[k])T.comVenda++;else{T.semVenda++;if(!it.length){T.vazias++;continue}}
  const s={};for(const i of viv)(s[i.c]=s[i.c]||[]).push(i);
  for(const c in s){let falta=s[c].reduce((a,i)=>a+i.q,0)-((db[k]&&db[k].p[c])||0);if(falta<=0.001)continue;
   for(const i of s[c].sort((a,b)=>a.fim<b.fim?-1:1)){if(falta<=0.001)break;let foi=null;for(const k2 in vend){if(k2==k)continue;if(Object.values(vend[k2].itens).some(j=>j.c==i.c&&j.ped==i.ped&&j.ini>=i.ini)){foi=k2;break}}
    falta-=i.q;if(foi){T.transf++;continue}
    T.sumiu++;L.push("  SEM DESTINO mesa "+v.mesa+" ("+k.slice(-5)+") "+(nome[i.c]||[i.c])[0]+" x"+i.q+" R$"+((nome[i.c]||[0,0])[1]*i.q).toFixed(0)+" pedido "+(i.ped||"").slice(11,16)+" visto ate "+i.fim+(db[k]?" paga "+db[k].h.slice(0,5):" SEM VENDA, mesa vista ate "+v.fim))}}}
 console.log(dia+" obs "+obs+" "+JSON.stringify(T));for(const l of L)console.log(l)}
