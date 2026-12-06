// SAC 5397: o montador do servidor contra a PRÓPRIA tela R11.5 (sacListModel) e o classificador oficial.
// Conversas SINTÉTICAS (nenhum dado de cliente). node qa/sac-chat-r115.test.mjs
import {montarSacChat,assunto,atestadoValido} from '../sac-5397/sac-chat-r115.mjs';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
// As superfícies são do navegador: copiadas para um temporário marcado como módulo (mesmo padrão das outras suítes).
// node qa/sac-chat-r115.test.mjs [pasta-assets]   (padrão: ../assets)
const src=path.resolve(process.argv[2]??path.join(path.dirname(fileURLToPath(import.meta.url)),'..','assets')),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sac-r115-'));
fs.cpSync(path.join(src,'surfaces'),path.join(tmp,'surfaces'),{recursive:true});fs.writeFileSync(path.join(tmp,'package.json'),'{"type":"module"}');
const {sacListModel,sacListView}=await import(pathToFileURL(path.join(tmp,'surfaces','sac-list-r114.js')).href),{assuntoDaMensagem}=await import(pathToFileURL(path.join(tmp,'surfaces','acoes-itaim.js')).href);
process.on('exit',()=>fs.rmSync(tmp,{recursive:true,force:true}));
let pass=0,fail=0;const t=(n,c)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n)}};
const N=Date.UTC(2026,11,6,23,10,0); // 20h10 em São Paulo
const robo=(lista,extra={})=>({cobertura:'leitura',versao:'autor-20261127',lido_em:new Date(N-20_000).toISOString(),lista,nao_lidas:{clientes:lista.reduce((s,c)=>s+c.nao_lidas,0),atendimento:0},completa:true,...extra});
const SEGREDO='Rua das Flores 123, apto 45, faltou o temaki';
const L=[{codigo:'1234',hora:'20:01',antiga:false,trecho:SEGREDO,nao_lidas:2,autor:'cliente'},{codigo:'2345',hora:'19:50',antiga:false,trecho:'quanto tempo demora?',nao_lidas:0,autor:'cliente'},
 {codigo:'3456',hora:'19:40',antiga:false,trecho:'Seu pedido saiu',nao_lidas:0,autor:'loja'},{codigo:'4567',hora:'10:00',antiga:true,trecho:'oi',nao_lidas:0,autor:'cliente'}];
const AT={schema:'deliveryos-sac-atestado@1',unit_id:'ITAIM',pergunta:'Q-032',autorizado_por:'Cesar',autorizacao_ref:'mensagem de teste',valido_ate:N+3600_000};
// 1. Sem atestado (estado real hoje: Q-032 aberta).
const sem=montarSacChat(robo(L),{now:N});
t('sem atestado: indisponível com motivo loja_nao_comprovada',sem.estado_leitura==='indisponivel'&&sem.motivo==='loja_nao_comprovada'&&sem.previas.length===0);
t('sem atestado: a tela diz "identidade não comprovada"',sacListModel(sem,N).state==='unverified'&&sacListView(sem,N).includes('Identidade da loja não comprovada'));
t('sem atestado: nenhuma contagem nem código sai',!('contagens' in sem)&&!JSON.stringify(sem).includes('1234'));
t('atestado vencido não vale',montarSacChat(robo(L),{now:N,atestado:{...AT,valido_ate:N-1}}).motivo==='loja_nao_comprovada');
for(const [k,v] of [['unit_id','MOOCA'],['pergunta','Q-031'],['autorizado_por','Robo'],['autorizacao_ref','x'],['schema','outro']])t('atestado com '+k+' errado não vale',!atestadoValido({...AT,[k]:v},N));
// 2. Com atestado válido: a tela aceita, contagens batem, nada de texto.
const com=montarSacChat(robo(L),{now:N,atestado:AT}),m=sacListModel(com,N);
t('com atestado: a tela lê como atual ('+m.state+')',m.state==='current');
t('estados em partição: 1 não lida, 2 aguardando, 1 respondida',m.counts.nao_lida===1&&m.counts.aguardando_resposta===2&&m.counts.respondida===1&&m.counts.total===4);
t('trecho nunca sai (nem endereço nem palavra)',!JSON.stringify(com).includes('Flores')&&!JSON.stringify(com).includes('temaki')&&com.previas.every(p=>p.trecho===''));
t('assunto calculado no servidor só para autor cliente',com.previas[0].assunto.id==='endereco'&&com.previas[1].assunto.id==='tempo'&&com.previas[2].assunto===null);
t('espera em minutos desde a última mensagem (20h01 → 9 min)',m.rows.find(r=>r.code==='1234').min===9);
t('conversa de outro dia: sem minutos',com.previas[3].ultima_em===null&&m.rows.find(r=>r.code==='4567').min===null);
t('nenhuma conversa se diz vinculada (não há revisão do Gestor na loja)',m.rows.every(r=>r.linked===false)&&com.contagens.sem_vinculo===4);
// 3. Lista incompleta, velha, robô parado, código repetido.
{const x=montarSacChat(robo(L,{completa:false}),{now:N,atestado:AT});t('lista incompleta: contrato parcial (estado_leitura, motivo, integral) e tela "pelo menos"',x.estado_leitura==='parcial'&&x.motivo==='lista_incompleta'&&x.integral===false&&sacListModel(x,N).state==='partial')}
t('leitura de 3 min atrás: velha',sacListModel(montarSacChat(robo(L,{lido_em:new Date(N-180_000).toISOString()}),{now:N,atestado:AT}),N).state==='stale');
for(const [c,mot] of [['sem_login','gestor_sem_login'],['erro','erro_leitura'],['indisponivel','robo_parado']]){const x=montarSacChat({cobertura:c,lista:[],texto:'Error: segredo'},{now:N,atestado:AT});t('robô '+c+' → indisponível ('+mot+'), sem texto do erro',x.estado_leitura==='indisponivel'&&x.motivo===mot&&!JSON.stringify(x).includes('segredo'))}
// cobertura desconhecida: só aí o motivo do robô seria lido (as conhecidas já têm motivo fixo).
t('motivo do robô com formato livre não passa',montarSacChat({cobertura:'nova',motivo:'Nome Do Cliente',lista:[]},{now:N}).motivo==='robo_parado');
t('motivo do robô curto e bem formado passa',montarSacChat({cobertura:'nova',motivo:'sessao_expirada',lista:[]},{now:N}).motivo==='sessao_expirada');
t('código repetido: a tela marca a leitura a conferir',sacListModel(montarSacChat(robo([L[0],{...L[1],codigo:'1234'}]),{now:N,atestado:AT}),N).state==='invalid');
t('lido_em no futuro: recusado',montarSacChat(robo(L,{lido_em:new Date(N+120_000).toISOString()}),{now:N,atestado:AT}).motivo==='erro_leitura');
t('lista vazia completa: zero legítimo',(()=>{const x=sacListModel(montarSacChat(robo([]),{now:N,atestado:AT}),N);return x.state==='current'&&x.counts.total===0})());
// 4. Paridade do classificador com a tela.
const corpus=['tenho alergia a camarão','qual o número do apto?','faltou o hot','quero trocar o arroz','vai chegar quando?','obrigado!','não acho a portaria','sem cebolinha por favor','CEP 01234','já saiu?','sou alérgico','intolerante','sou celíaca','tá atrasado','cadê o pedido','esqueceram o molho','bloco B','acrescentar shoyu'];
t('assunto idêntico ao assuntoDaMensagem oficial em '+corpus.length+' frases',corpus.every(s=>JSON.stringify(assunto(s))===JSON.stringify(assuntoDaMensagem(s))));
console.log(pass+'/'+(pass+fail));process.exitCode=fail?1:0;
