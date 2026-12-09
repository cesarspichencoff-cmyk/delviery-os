// Mutantes das reservas do Get In (09/12-ab). node qa/mutantes-reservas-dia-r1.cjs
// Cada mutante quebra uma regra: assinatura, janela, privacidade (campo a mais), somas, imutabilidade, ausência ≠ zero,
// limite de interpretação, independência da previsão. qa/reservas-dia-r1.test.mjs precisa ficar vermelho; o controle, verde.
'use strict';const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const raiz=path.join(__dirname,'..'),S='servidor/reservas-dia-r1.mjs',F='servidor/forecast-app-r92b.candidate.mjs',TC='assets/surfaces/tata-conversa.js',UI='assets/surfaces/tata-conversa-ui.js';
const M=[[null,null,null,'controle sem mudança'],
 [S,"if(!await crypto.subtle.verify(","if(false&&await crypto.subtle.verify(",'assinatura ignorada'],
 [S,"Math.abs(n-e.issued)>30000","Math.abs(n-e.issued)>3e9",'janela de 30 s aberta'],
 [S,"if(!exact(v,'authority,captured,day,duplicidades,schema,scope,source_sha256,total,turnos,unit')||","if(",'campo a mais (pessoal) aceito'],
 [S,"return KS.every(k=>v.total[k]===v.turnos.almoco[k]+v.turnos.jantar[k]+v.turnos.outros[k]);","return true;",'turnos não precisam somar'],
 [S,"if(prior?.payload!==b)return out(409,{error:'IMMUTABLE_CONFLICT'});","",'coleta reescrita sem conflito'],
 [S,"![today,nextDay(today)].includes(e.reservas.day)","false",'qualquer dia entra'],
 [S,"return validReservas(v,n)&&v.day===d?v:null}catch{return null}","return v}catch{return null}",'linha corrompida servida'],
 [S,"}catch{return null}};","}catch{throw Error('x')}};",'tabela ausente derruba a previsão'],
 [F,"if(z?.envelope?.schema===RESERVAS)return ingestReservas(z,env,n);","",'reservas não entram'],
 [F,",reservas:await lerReservas(env,requested,n)});","});",'reservas não saem'],
 [TC,"if(r?.hoje)out.push(fato(linhaReservas('Hoje',r.hoje)));else out.push(limite(","if(r?.hoje)out.push(fato(linhaReservas('Hoje',r.hoje)));else out.push(fato('Hoje: 0 reservas.'),limite(",'ausência vira zero'],
 [TC,"  out.push(limite('Reserva registrada não é comparecimento nem capacidade.","  if(0)out.push(limite('Reserva registrada não é comparecimento nem capacidade.",'limite de interpretação some'],
 [TC," if(/reserva|get ?in\\b/.test(q))return 'reservas';\n","",'pergunta de reservas sem resposta'],
 [TC,"&&r.captured<=now&&bloco(r.total)?","&&bloco(r.total)?",'coleta no futuro aceita na Kai'],
 [TC,"if(pan.semLeitura&&id!=='reservas'){","if(pan.semLeitura){",'sem leitura do Gestor esconde as reservas'],
 [UI,"resv=reservasDoDia(j,Date.now())","resv=null",'tela não passa as reservas']];
let vivos=0;for(const [arq,a,b,nome] of M){const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mut-res-'));for(const d of ['servidor','assets'])fs.cpSync(path.join(raiz,d),path.join(tmp,d),{recursive:true});fs.mkdirSync(path.join(tmp,'qa'));fs.copyFileSync(path.join(raiz,'qa','reservas-dia-r1.test.mjs'),path.join(tmp,'qa','reservas-dia-r1.test.mjs'));
 if(arq){const f=path.join(tmp,arq),s=fs.readFileSync(f,'utf8');if(s.split(a).length!==2)throw Error('âncora: '+nome);fs.writeFileSync(f,s.replace(a,()=>b))}
 const r=spawnSync(process.execPath,['--no-warnings',path.join(tmp,'qa','reservas-dia-r1.test.mjs')],{encoding:'utf8',timeout:120000});const ult=(r.stdout||'').trim().split('\n').pop();
 const verde=r.status===0,certo=arq?!verde:verde;if(!certo)vivos++;console.log((arq?(verde?'VIVO ':'MORTO '):(verde?'CONTROLE OK ':'CONTROLE FALHOU '))+nome+' · '+ult);fs.rmSync(tmp,{recursive:true,force:true})}
console.log(vivos?'REPROVADO '+vivos+' cego(s) de '+(M.length-1):'APROVADO '+(M.length-1)+' mutantes, zero cegos + controle');process.exit(vivos?1:0);
