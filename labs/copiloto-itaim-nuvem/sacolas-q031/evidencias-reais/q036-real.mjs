// Q-036 sobre os pedidos reais de 05/12 (api-body-e.json): com que frequência cada dúvida aparece de verdade.
// Só leitura; só contagens e nomes de produto. node q036-real.mjs <academia> <api-body.json> <ponte.mjs>
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const [acad,pacote,ponteArq]=process.argv.slice(2);
const {nomeParaAcademia}=await import(pathToFileURL(path.resolve(ponteArq)).href);
const fresh=src=>{const prev=globalThis.TATAPackaging;new Function(src).call(globalThis);const api=globalThis.TATAPackaging;globalThis.TATAPackaging=prev;return api};
const novo=fresh(fs.readFileSync(path.join(acad,'lib','packaging-current.js'),'utf8'));
const data=novo.patchAppData(JSON.parse(fs.readFileSync(path.join(acad,'data','app-data.json'),'utf8')));
const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const NM=p=>p.nome??p.name,FA=p=>p.family??p.classification?.family,SF=p=>p.subfamily??p.classification?.subfamily;
const byName=new Map(data.products.map(p=>[norm(NM(p)),p]));const reg=p=>p&&{nome:NM(p),family:FA(p),subfamily:SF(p)};
const limpar=n=>String(n).replace(/\s*·\s*ref\.\s*\S+\s*$/i,'');
const pareceBebida=n=>/\b\d{3,4}\s*ML\b|\bLATA\b|AGUA|COCA|GUARANA|SPRITE|FANTA|SCHWEPPES|HEINEKEN|CERVEJA|SAQUE|SAKE|VINHO|SUCO|CHA\b|KOMBUCHA/i.test(norm(n));
const v=JSON.parse(fs.readFileSync(pacote,'utf8')),ped=v.delivery.orders;
const R={pedidos:ped.length,com_bebida:0,linhas_bebida:0,bebidas:{},bebida_fora_do_catalogo:{},d1_garrafa_grande_nao_720_com_outros:0,d1_exemplos:{},
 d2_conferir_latas_possiveis:0,d2_exemplos:{},d3_refri350_muda_numero:0,d3_exemplos:{},d3_refri350_qualquer_qtd:0,d4_lata_saque_180_6mais:0,
 regra_720_dispara:0,latas_certas_6mais:0,max_bebidas_num_pedido:0,d5_fora_do_catalogo_total_pedidos:0,d5_sem_nome_sku:0,d5_top:{}};
const inc=(o,k)=>o[k]=(o[k]||0)+1;
for(const o of ped){
 const it=(o.itens||[]).map(i=>({nome:limpar(i.produto),q:i.quantidade}));
 let certa=0,poss=0,refri350=0,saque180=0,l720=0,lOther=0,bebQ=0,naoBeb=0,fora=false;const nomes=[];
 for(const l of it){
  if(/^SKU \d+$/.test(l.nome)){R.d5_sem_nome_sku++;fora=true;continue}
  const n=nomeParaAcademia(l.nome,x=>reg(byName.get(norm(x))),undefined,{motorClassificaBebidas:true}),p=byName.get(norm(n));
  if(!p){if(pareceBebida(l.nome)){inc(R.bebida_fora_do_catalogo,l.nome);bebQ+=l.q;nomes.push(l.q+'x '+l.nome+' (fora do catalogo)')}else{naoBeb++;inc(R.d5_top,l.nome);fora=true}continue}
  if(FA(p)!=='bebida'){naoBeb++;continue}
  R.linhas_bebida++;inc(R.bebidas,NM(p)+' ['+SF(p)+']');bebQ+=l.q;nomes.push(l.q+'x '+NM(p));
  const d=novo.drinkPackaging({name:NM(p),subfamily:SF(p)});
  if(d.can==='certa'){certa+=l.q;if(SF(p)==='refrigerante'&&!/\blata\b/i.test(NM(p)))refri350+=l.q;if(/180/.test(NM(p)))saque180+=l.q}
  if(d.can==='possivel')poss+=l.q;if(d.large720)l720+=l.q;if(d.largeOther)lOther+=l.q}
 if(fora)R.d5_fora_do_catalogo_total_pedidos++;
 if(!bebQ)continue;R.com_bebida++;R.max_bebidas_num_pedido=Math.max(R.max_bebidas_num_pedido,bebQ);const ex=nomes.sort().join(' + ')+(naoBeb?' + comida':'');
 if(lOther&&naoBeb){R.d1_garrafa_grande_nao_720_com_outros++;inc(R.d1_exemplos,ex)}
 if(l720&&naoBeb)R.regra_720_dispara++;
 if(certa>=6)R.latas_certas_6mais++;
 if(certa<6&&certa+poss>=6){R.d2_conferir_latas_possiveis++;inc(R.d2_exemplos,ex)}
 if(refri350)R.d3_refri350_qualquer_qtd++;
 if(certa>=6&&certa-refri350<6){R.d3_refri350_muda_numero++;inc(R.d3_exemplos,ex)}
 if(certa>=6&&certa-saque180<6)R.d4_lata_saque_180_6mais++}
R.d5_top=Object.fromEntries(Object.entries(R.d5_top).sort((a,b)=>b[1]-a[1]).slice(0,12));
console.log(JSON.stringify(R,null,1));
