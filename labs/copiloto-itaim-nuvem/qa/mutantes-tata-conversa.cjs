// Mutantes do ciclo de vida dos avisos, da conversa e da Kai da Tatá (08/12; revisão t). node qa/mutantes-tata-conversa.cjs <assets> [corpo-api.json]
// Cada mutante quebra uma regra do César; a bateria (assistente-ciclo + tata-conversa + tata-kai) precisa ficar vermelha. Controle sem mudança fica verde.
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const src=path.resolve(process.argv[2]||'assets'),corpo=process.argv[3]||null;
const CP='surfaces/ciclo-pedido.js',AT='surfaces/assistente-turno.js',TC='surfaces/tata-conversa.js',UI='surfaces/tata-conversa-ui.js',KJ='surfaces/tata-kai.js';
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
 [TC,"if(pan.semLeitura&&id!=='reservas'){const it=semLeitura(pan);","if(false){const it=semLeitura(pan);",'sem leitura responde como se houvesse'],
 [TC,"const vl=estados?limparLeitura(v,estados):v;","const vl=v;",'conversa ignora o ciclo de vida'],
 [TC,"out.push(previsao('Previsão do dia (modelo '","out.push(fato('Previsão do dia (modelo '",'previsão do dia apresentada como fato'],
 [TC,"||f.target!==d||","||",'previsão de outro dia aceita'],
 [TC,"||f.authority!==false||","||",'previsão com autoridade aceita'],
 [TC,"p.piorHaMin>=TENDENCIA_MIN?","p.piorHaMin>=0?",'pontual vira persistente na hora'],
 [TC,"if(es>=3&&es>pp)out.push(acao('Agora o aperto","if(false)out.push(acao('Agora o aperto",'entregador esperando pedido vira falta de motoboy'],
 [TC,"if(es>=3&&es>pp)out.push({id:'aperto-producao'","if(false)out.push({id:'aperto-producao'",'aperto na produção nunca vira o problema principal'],
 [TC,"if(ps.length){const p=ps[0];","if(false){const p=ps[0];",'síntese diz calma com problema na tela'],
 [TC,"+'. Nenhuma intervenção necessária agora.'","+'.'",'operação calma sem dizer que não precisa intervir'],
 [TC,"o.gestor?.evento!=='CANCELLED'&&o.prazo?.claim!=='CANCELLED'&&o.prazo);","o.prazo);",'pedido cancelado conta como entrada'],
 [TC,"o.prazo.claim==='READY_TO_PICKUP'&&ok(o.prazo.ready)&&now-o.prazo.ready<=90*MIN","ok(o.prazo.ready)",'registro parado vira fila de retirada'],
 [TC,"const so=out.filter(p=>!fora.includes(p.id));","const so=out;",'setor recebe alerta que não é dele'],
 [TC,"{minMin=5,alvoMin=10}","{minMin=0,alvoMin=10}","'o que mudou' compara a leitura com ela mesma"],
 [TC,"Math.abs(a.preparo-b.preparo)>=5","Math.abs(a.preparo-b.preparo)>=0",'variação irrelevante anunciada como mudança'],
 [TC,"out.push(previsao('Previsão do dia para o delivery: ~'","out.push(fato('Previsão do dia para o delivery: ~'",'previsão do dia vira fato na demanda'],
 [TC,"proprias.map(t=>({nome:t.rider","proprias.map(t=>({...t,nome:t.rider",'coordenada do motoboy entra na leitura da Tatá'],
 [TC,"].filter(id=>id!==atual).slice(0,n)","].slice(0,n)",'sugestão repete a pergunta atual'],
 [TC,"linhas.push({n:p.nivel,t:junta(p)})}","}",'atenção ignora o que a síntese viu (contradiz o topo)'],
 [TC,"linhas.sort((a,b)=>(b.n==='critico')-(a.n==='critico'));","",'atenção lista atenção antes de crítico'],
 [TC,"if(at||es)out.push(fato((s<=3?","if(false)out.push(fato((s<=3?",'demanda diz "acompanhando" com produção atrasada'],
 [KJ,"sem_leitura:'ausente'","sem_leitura:'idle'",'Kai disponível sem leitura'],
 [KJ,"observe:'concentrado'","observe:'feliz'",'Kai feliz com problema na tela'],
 [TC,"out.push(limite('O histórico não separa por dia da semana","out.push(fato('O histórico não separa por dia da semana",'limite do histórico vira fato'],
 [TC,"if(!pan.producaoLida)return [limite('A lista de preparo do Gestor está sem leitura agora: não vejo atraso","if(false)return [limite('",'sem lista de preparo conclui que não há atraso'],
 [UI,"const esc=s=>String(s).replace(/[&<>\"']/g,","const esc=s=>String(s).replace(/[]/g,",'resposta sem escape de HTML'],
 [null,'','','controle (sem mudança)'],
];
const run=(t,dir)=>spawnSync(process.execPath,['--no-warnings',path.join(__dirname,t),dir,...(t==='tata-conversa.test.mjs'&&corpo?[corpo]:[])],{encoding:'utf8'});
let cegos=0;
for(const [F,a,b,nome] of M){const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mutc-'));fs.cpSync(src,tmp,{recursive:true});
 const ctrl=F===null;if(!ctrl){const s=fs.readFileSync(path.join(tmp,F),'utf8');if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(path.join(tmp,F),s.replace(a,()=>b))}
 const rs=['assistente-ciclo.test.mjs','tata-conversa.test.mjs','tata-kai.test.mjs'].map(t=>run(t,tmp)),morto=rs.some(r=>r.status!==0),ult=rs.map(r=>(r.stdout||r.stderr).trim().split('\n').pop()).join(' · ');
 if(ctrl){console.log((morto?'CONTROLE FALHOU ':'CONTROLE OK ')+ult);if(morto)cegos++}else{if(!morto)cegos++;console.log((morto?'MORTO ':'CEGO  ')+nome+' · '+ult)}
 fs.rmSync(tmp,{recursive:true,force:true})}
console.log((M.length-1-cegos)+'/'+(M.length-1)+' mortos + controle');process.exitCode=cegos?1:0;
