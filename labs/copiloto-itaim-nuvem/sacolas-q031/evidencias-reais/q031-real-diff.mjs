// Q-031: motor antigo x motor novo da Academia sobre os PEDIDOS REAIS do pacote de 05/12 (api-body-e.json, 244 pedidos).
// Só leitura, no Foxxy. Saída: só contagens e nomes de PRODUTO (nunca cliente, endereço ou código de pedido).
// node q031-real-diff.mjs <academia-checkout> <api-body.json> <ponte-nomes-academia.mjs> [saida.json]
import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const [acad,pacote,ponteArq,saida]=process.argv.slice(2);
const {nomeParaAcademia,guardaQ031}=await import(pathToFileURL(path.resolve(ponteArq)).href);
const fresh=src=>{const prev=globalThis.TATAPackaging;new Function(src).call(globalThis);const api=globalThis.TATAPackaging;globalThis.TATAPackaging=prev;return api};
const novo=fresh(fs.readFileSync(path.join(acad,'lib','packaging-current.js'),'utf8'));
const antigo=fresh(execFileSync('git',['show','6396427220b5eb2e2d1a570ef58437a4d302ff49:lib/packaging-current.js'],{cwd:acad,encoding:'utf8'}));
const data=novo.patchAppData(JSON.parse(fs.readFileSync(path.join(acad,'data','app-data.json'),'utf8')));
const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const byName=new Map();const NM=p=>p.nome??p.name,FA=p=>p.family??p.classification?.family,SF=p=>p.subfamily??p.classification?.subfamily;for(const p of data.products)byName.set(norm(NM(p)),p);
const reg=p=>p&&{nome:NM(p),family:FA(p),subfamily:SF(p)};
const produto=n=>reg(byName.get(norm(n)));
const limpar=n=>String(n).replace(/\s*·\s*ref\.\s*\S+\s*$/i,'');
const v=JSON.parse(fs.readFileSync(pacote,'utf8')),pedidos=v.delivery.orders;
const r={pacote_observado:new Date(v.observed_at).toISOString(),pedidos:pedidos.length,avaliados:0,nao_mapeados:0,
 replay_antigo_confere_com_caixa:{comparaveis:0,iguais:0,diferentes:0},identicos:0,mudaram:0,mudancas:{},com_bebida:0,produtos_nao_mapeados:{}};
for(const o of pedidos){
 const linhas=(o.itens||[]).map(i=>({nome:limpar(i.produto),q:i.quantidade}));
 const map=linhas.map(l=>{const n=nomeParaAcademia(l.nome,produto,undefined,{motorClassificaBebidas:true});return {l,p:byName.get(norm(n))}});
 const falta=map.filter(m=>!m.p);if(!linhas.length||falta.length){r.nao_mapeados++;for(const m of falta)r.produtos_nao_mapeados[m.l.nome]=(r.produtos_nao_mapeados[m.l.nome]||0)+1;continue}
 r.avaliados++;
 const itens=map.map(m=>({product:m.p,quantity:m.l.q}));
 const a=antigo.packComanda(itens).bags,b=novo.packComanda(itens).bags;
 if(map.some(m=>FA(m.p)==='bebida'))r.com_bebida++;
 if(o.academia&&Number.isFinite(o.academia.minimum)){r.replay_antigo_confere_com_caixa.comparaveis++;
  if(o.academia.minimum===a.minimum&&(o.academia.exact??null)===(a.exact_bag_count??null))r.replay_antigo_confere_com_caixa.iguais++;else r.replay_antigo_confere_com_caixa.diferentes++}
 const motivosB=b.causes.map(c=>c.replace('grupo externo','sacola').replace('vinho/saque','vinho ou saquê'));
 const guarda=guardaQ031(map.map(m=>({produto:reg(m.p),quantidade:m.l.q})),motivosB);
 const ka={min:a.minimum,ex:a.exact_bag_count??null},kb={min:b.minimum,ex:b.exact_bag_count??null,conferir:(b.conferir||[]).length,guarda};
 if(ka.min===kb.min&&ka.ex===kb.ex&&!kb.conferir&&!guarda){r.identicos++;continue}
 r.mudaram++;const beb=map.filter(m=>FA(m.p)==='bebida').map(m=>m.l.q+'x '+NM(m.p)).sort().join(' + ');
 const chave=JSON.stringify({antes:ka,depois:kb,causas:b.causes,conferir:b.conferir,bebidas:beb});r.mudancas[chave]=(r.mudancas[chave]||0)+1}
console.log(JSON.stringify(r,null,1));if(saida)fs.writeFileSync(saida,JSON.stringify(r,null,1));
