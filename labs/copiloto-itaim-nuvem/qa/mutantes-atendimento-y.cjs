// Mutantes da revisão y (Q-046): cada regra nova, quebrada numa cópia, tem de derrubar um dos dois testes.
const fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process');
const R=process.argv[2],reais=process.argv[3],corpo=process.argv[4];
const M=[
 ['servidor/contrato-atendimento-0912-y.mjs',"if(!plano(a)||Object.keys(a).sort().join(',')!==ATENDIMENTO_CHAVES)return false;","if(!plano(a))return false;",'chave a chave aberto'],
 ['servidor/contrato-atendimento-0912-y.mjs',"/^\\d{4}$/.test(c.codigo)","/^\\d+$/.test(c.codigo)",'código de qualquer tamanho'],
 ['servidor/contrato-atendimento-0912-y.mjs',"||a.nao_lidas>a.aguardando)return false;",")return false;",'não lidas acima das aguardando'],
 ['servidor/contrato-atendimento-0912-y.mjs',"VALIDADE=180000","VALIDADE=1800000",'validade de 30 min'],
 ['servidor/contrato-atendimento-0912-y.mjs',"capturedAt-a.lido_em>ATRASO_LEITURA","capturedAt-a.lido_em>ATRASO_LEITURA*10",'leitura do chat muito anterior à captura'],
 ['servidor/contrato-atendimento-0912-y.mjs',"||vistos.has(c.codigo))return false","||false)return false",'código repetido'],
 ['servidor/contrato-atendimento-0912-y.mjs',"return naoLidas<=a.nao_lidas;","return true;",'comandas não lidas acima do total'],
 ['servidor/contrato-atendimento-0912-y.mjs',"if(Object.hasOwn(v,'atendimento')&&validAtendimento(atendimento,o.captured_at,now))o.atendimento=atendimento;","if(Object.hasOwn(v,'atendimento'))o.atendimento=atendimento;",'leitura sem conferir validade'],
 ['servidor/receiver-lente-20261205.mjs',"from './contrato-atendimento-0912-y.mjs';","from './contrato-gestor-dispatch-overview-r77.candidate.mjs';",'receptor no contrato antigo'],
 ['servidor/worker-session-r101-cadeia.mjs',"atendimento:v?.atendimento??null,","",'modelo de visão sem o bloco'],
 ['servidor/acessos-w.mjs',"'production_tv','delivery','atendimento']);","'production_tv','delivery']);",'bloco não classificado'],
 ['servidor/acessos-w.mjs',"else if(DELIVERY.includes(k)&&mods.has('delivery-os'))out[k]=j[k];","else if(DELIVERY.includes(k))out[k]=j[k];",'corte sem módulo'],
 ['assets/surfaces/tata-conversa.js',"const fora={producao:['prontos-parados','saida-lenta','cliente-aguardando'],","const fora={producao:['prontos-parados','saida-lenta'],",'produção ouve sobre o chat'],
 ['assets/surfaces/tata-conversa.js',"now-at.lido_em<=180000","now-at.lido_em<=1800000",'Kai com leitura velha do chat'],
 ['assets/surfaces/tata-conversa.js',"vivas=A?A.comandas.filter(c=>c.emAndamento)","vivas=A?A.comandas.filter(c=>true)",'pedido encerrado vira alerta'],
 ['assets/surfaces/tata-conversa.js',"if(pan.atendimento&&!pan.atendimento.parcial&&","if(pan.atendimento&&",'"ninguém esperando" com lista incompleta'],
 ['assets/surfaces/tata-conversa.js',"pm=A.parcial?'Pelo menos ':''","pm=''",'Kai sem "pelo menos"'],
 ['assets/operacao-real.js',"(a.parcial?'Pelo menos ':'')+a.aguardando","a.aguardando",'tela sem "pelo menos"'],
 ['assets/operacao-real.js',"(Number.isFinite(c.espera_min)?'Aguardando há '+c.espera_min+' min':'Aguardando, hora a conferir')","('Aguardando há '+c.espera_min+' min')",'tela inventa espera'],
 ['assets/operacao-real.js',"(a.parcial?'Nenhum cliente aguardando na parte lida do chat':'Nenhum cliente aguardando resposta')","'Nenhum cliente aguardando resposta'",'tela diz ninguém com lista incompleta'],
];
const testes=d=>{const a=spawnSync(process.execPath,['--no-warnings',path.join(d,'qa','atendimento-y.test.mjs'),path.join(d,'servidor'),reais],{encoding:'utf8',timeout:120000});
 const b=spawnSync(process.execPath,[path.join(d,'qa','atendimento-tela-y.cjs'),path.join(d,'assets'),corpo],{encoding:'utf8',timeout:300000});return {a:a.status,b:b.status,ua:(a.stdout||'').trim().split('\n').pop(),ub:(b.stdout||'').trim().split('\n').pop()}};
const copia=()=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'mut-y-'));for(const x of ['servidor','assets','qa'])fs.cpSync(path.join(R,x),path.join(d,x),{recursive:true});return d};
const base=copia(),c0=testes(base);fs.rmSync(base,{recursive:true,force:true});
console.log('controle',JSON.stringify(c0));if(c0.a!==0||c0.b!==0){console.log('CONTROLE NÃO VERDE');process.exit(1)}
let pegos=0;
for(const [f,de,para,nome] of M){const d=copia();try{const p=path.join(d,f),s=fs.readFileSync(p,'utf8');if(s.split(de).length!==2){console.log('NAO_APLICOU '+nome);continue}
 fs.writeFileSync(p,s.replace(de,para));const r=testes(d);const pego=r.a!==0||r.b!==0;if(pego)pegos++;console.log((pego?'PEGO ':'CEGO ')+nome+' · '+r.ua+' / '+r.ub)}finally{fs.rmSync(d,{recursive:true,force:true})}}
console.log('mutantes pegos '+pegos+'/'+M.length);process.exit(pegos===M.length?0:1);
