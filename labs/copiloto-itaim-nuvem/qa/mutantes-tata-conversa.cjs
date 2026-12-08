// Mutantes do ciclo de vida dos avisos e da conversa da Tatá (08/12). node qa/mutantes-tata-conversa.cjs <assets> [corpo-api.json]
// Cada mutante quebra uma regra do César; a bateria (assistente-ciclo + tata-conversa) precisa ficar vermelha. Controle sem mudança fica verde.
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]||'assets'),corpo=process.argv[3]||null;
const CP='surfaces/ciclo-pedido.js',AT='surfaces/assistente-turno.js',TC='surfaces/tata-conversa.js',UI='surfaces/tata-conversa-ui.js';
const M=[
 [CP,"return ESTAGIO[e]>=ESTAGIO[f==='preparo'?'pronto':f==='expedicao'?'despachado':'concluido']}","return false}",'aviso encerrado nunca sai (filtro final desligado)'],
 [CP,"if(!v||!estados?.size)return v;","return v;",'leitura limpa desligada (lista de preparo atrasada passa)'],
 [CP,"const mesmoPedido=(reg,inicio)=>!reg||inicio===null||reg.em===null||inicio<=reg.em+NOVO_PEDIDO_MS;","const mesmoPedido=()=>false;",'todo preparo vira pedido novo (leitura antiga ressuscita)'],
 [CP,"inicio<=reg.em+NOVO_PEDIDO_MS;","true;",'código repetido mais tarde nunca volta a avisar'],
 [CP,"else if(p?.claim==='READY_TO_PICKUP'||ts(p?.ready))","else if(false)",'Pronto do iFood ignorado'],
 [CP,"if(g?.evento==='CANCELLED')","if(false)",'cancelamento ignorado'],
 [CP,"if(x?.dia===DIA(now)&&","if(",'memória de outro dia reaproveitada'],
 [CP,"const gravar=()=>{try{store?.setItem(chave,JSON.stringify(s))}catch{}};","const gravar=()=>{};",'memória não sobrevive a recarregar'],
 [AT,"if(lote.length>=LOTE_PREPARO){","if(false){",'sem consolidar avisos de preparo'],
 [TC,"now-v.observed_at<=46000","now-v.observed_at<=4.6e9",'leitura velha tratada como atual'],
 [TC,"if(pan.semLeitura){const it=semLeitura(pan);","if(false){const it=semLeitura(pan);",'sem leitura responde como se houvesse'],
 [TC,"const vl=estados?limparLeitura(v,estados):v;","const vl=v;",'conversa ignora o ciclo de vida'],
 [TC,"out.push(previsao('Previsão do dia (modelo '","out.push(fato('Previsão do dia (modelo '",'previsão do dia apresentada como fato'],
 [TC,"||f.target!==d||","||",'previsão de outro dia aceita'],
 [TC,"||f.authority!==false||","||",'previsão com autoridade aceita'],
 [TC,"p.piorHaMin>=TENDENCIA_MIN?","p.piorHaMin>=0?",'pontual vira persistente na hora'],
 [TC,"if(es>=3&&es>pp)","if(false)",'entregador esperando pedido vira falta de motoboy'],
 [TC,"out.push(limite('O histórico não separa por dia da semana","out.push(fato('O histórico não separa por dia da semana",'limite do histórico vira fato'],
 [TC,"if(!pan.producaoLida)return [limite('A lista de preparo do Gestor está sem leitura agora: não vejo atraso","if(false)return [limite('",'sem lista de preparo conclui que não há atraso'],
 [UI,"const esc=s=>String(s).replace(/[&<>\"']/g,","const esc=s=>String(s).replace(/[]/g,",'resposta sem escape de HTML'],
 [null,'','','controle (sem mudança)'],
];
const run=(t,dir)=>spawnSync(process.execPath,['--no-warnings',path.join(__dirname,t),dir,...(t==='tata-conversa.test.mjs'&&corpo?[corpo]:[])],{encoding:'utf8'});
let cegos=0;
for(const [F,a,b,nome] of M){const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mutc-'));fs.cpSync(src,tmp,{recursive:true});
 const ctrl=F===null;if(!ctrl){const s=fs.readFileSync(path.join(tmp,F),'utf8');if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,F),s.replace(a,()=>b))}
 const rs=['assistente-ciclo.test.mjs','tata-conversa.test.mjs'].map(t=>run(t,tmp)),morto=rs.some(r=>r.status!==0),ult=rs.map(r=>(r.stdout||r.stderr).trim().split('\n').pop()).join(' · ');
 if(ctrl){console.log((morto?'CONTROLE FALHOU ':'CONTROLE OK ')+ult);if(morto)cegos++}else{if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+ult)}
 fs.rmSync(tmp,{recursive:true,force:true})}
console.log((M.length-1-cegos)+'/'+(M.length-1)+' mortos + controle');process.exitCode=cegos?1:0;
