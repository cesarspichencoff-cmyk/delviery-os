// Sonda PASSIVA do turno do Itaim (06/12). Só lê o D1 de produção; não chama o Worker, não escreve nada, não toca no
// caixa. Sem dado de cliente: só contagens, estados e horários. Janelas ocultas.
//
// Mede, a cada amostra (padrão 60 s):
//   - lista do delivery na fonte (status, nº de pedidos) e o que o servidor teria para segurá-la:
//       direta       a leitura atual traz a lista;
//       cadeia       a releitura provada cobre a lista (cadeia_ok=1 e a última sequência é a leitura atual);
//       contingencia só a última lista válida de até 15 min;
//       ausente      nada segura a lista DENTRO do horário do leitor (10h30–23h05);
//       fechamento   fora do horário: fechamento programado, NUNCA indisponibilidade.
//     É INDICADOR montado com as tabelas, não a resposta da API: a API passa pelo app original do Worker.
//   - frescor do Salão e da ponte; heartbeat da R84; sessões novas (contagem, sem e-mail); cabeça da linhagem.
// Eventos: troca de fonte da lista, quebra/volta da cadeia, sessão nova, virada do dia, entrada/saída do horário.
// NÃO mede: falha de autenticação (o D1 só registra 'activated'), saúde assinada do leitor (fora do corpo gravado),
// reconexão do aparelho do cliente (só o navegador vê).
//
// Uso: node sonda-turno.mjs <lab> <saida.jsonl> <ate-ISO> [intervalo_s=60]
import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';
const CFG='wrangler.revisao-0612-g.json',DB='delivery-os-itaim-access',CONTINGENCIA_MS=15*60_000;
const cli='C:/Users/italo/deliveryos-cloudflare-fixed-homologacao-20261123/node_modules/wrangler/bin/wrangler.js';
const SQL=`SELECT
 json_extract(d.body,'$.captured_at') cap, json_extract(d.body,'$.delivery.status') ds, json_array_length(d.body,'$.delivery.orders') np,
 json_extract(d.body,'$.salao.status') ss, json_extract(d.body,'$.salao.observed_at') so,
 (SELECT observed_at FROM reader_bridge_latest WHERE source='itaim-reader-bridge') bo,
 (SELECT cadeia_ok FROM reader_delivery_cadeia) ck, (SELECT ultima_sequence FROM reader_delivery_cadeia) cu,
 (SELECT reobservado_ate FROM reader_delivery_cadeia) cr, (SELECT lista_captured_at FROM reader_delivery_cadeia) cl,
 (SELECT captured_at FROM reader_delivery_vigente) vc,
 (SELECT max(observed) FROM app_action_r84_heartbeat) hb,
 (SELECT count(*) FROM firebase_sessions) sn,
 (SELECT version_id FROM publicacao_linhagem WHERE estado='ATIVA') cab
 FROM reader_detail_latest d WHERE d.source='itaim-reader-detail'`.replace(/\s+/g,' ');
const ler=lab=>{const r=spawnSync(process.execPath,[cli,'d1','execute',DB,'--remote','--json','--config',CFG,'--command',SQL],{cwd:lab,windowsHide:true,encoding:'utf8',timeout:90000,env:{...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'}});
 if(r.status!==0)return {erro:(r.stderr||r.stdout||'').slice(-200)};try{return JSON.parse(r.stdout)[0].results[0]??{erro:'sem linha'}}catch{return {erro:'resposta ilegível'}}};
const sp=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const parte=t=>{const o=Object.fromEntries(sp.formatToParts(t).map(p=>[p.type,p.value]));return {dia:o.year+'-'+o.month+'-'+o.day,hhmm:Number(o.hour+o.minute)}};
/** Classificação pura, exportável para teste. */
export function classificar(x,now){
 const {dia,hhmm}=parte(now),noHorario=hhmm>=1030&&hhmm<2305;
 let fonte;
 if(x.ds==='OBSERVED_PARTIAL')fonte='direta';
 else if(x.ck===1&&x.cu!=null&&x.cu===x.cap&&x.cl!=null&&parte(x.cl).dia===parte(x.cap).dia)fonte='cadeia';
 else if(x.vc!=null&&now-x.vc<=CONTINGENCIA_MS&&parte(x.vc).dia===dia)fonte='contingencia';
 else fonte=noHorario?'ausente':'fechamento';
 return {dia,hhmm,noHorario,fonte,pedidos:x.np??null,
  idade_leitura_s:x.cap!=null?Math.round((now-x.cap)/1000):null,idade_salao_s:x.so!=null?Math.round((now-x.so)/1000):null,
  idade_ponte_s:x.bo!=null?Math.round((now-x.bo)/1000):null,idade_r84_s:x.hb!=null?Math.round((now-x.hb)/1000):null,
  cadeia_ok:x.ck??null,sessoes:x.sn??null,cabeca:x.cab??null,salao:x.ss??null};
}
if(process.argv[1]?.endsWith('sonda-turno.mjs')){
 const [lab,saida,ate,intervalo='60']=process.argv.slice(2);
 if(!lab||!saida||!ate||!Number.isFinite(Date.parse(ate)))throw Error('uso: node sonda-turno.mjs <lab> <saida.jsonl> <ate-ISO> [intervalo_s]');
 const FIM=Date.parse(ate),PASSO=Math.max(30,Number(intervalo))*1000,trava=saida+'.lock';
 // Uma sonda por arquivo: trava com o pid; trava de processo morto é retomada.
 try{const p=Number(fs.readFileSync(trava,'utf8'));if(p&&p!==process.pid){let vivo=false;try{process.kill(p,0);vivo=true}catch{}if(vivo)throw Error('JA_RODANDO pid '+p)}}catch(e){if(e.message.startsWith('JA_RODANDO'))throw e}
 fs.writeFileSync(trava,String(process.pid));
 const resumo={inicio:new Date().toISOString(),amostras:0,erros:0,por_fonte:{},ausente_no_horario:0,max_idade_salao_no_horario_s:0,eventos:0};
 let ant=null;const grava=o=>fs.appendFileSync(saida,JSON.stringify(o)+'\n');
 const fim=()=>{resumo.fim=new Date().toISOString();grava({resumo});try{fs.rmSync(trava)}catch{}process.exit(0)};
 process.on('SIGINT',fim);process.on('SIGTERM',fim);
 grava({sonda:'inicio',ate:new Date(FIM).toISOString(),passo_s:PASSO/1000,nao_mede:['falha de autenticação','saúde assinada do leitor','reconexão do aparelho']});
 while(Date.now()<FIM){
  const now=Date.now(),x=ler(lab);resumo.amostras++;
  if(x.erro){resumo.erros++;grava({t:now,erro:x.erro})}
  else{const c=classificar(x,now);resumo.por_fonte[c.fonte]=(resumo.por_fonte[c.fonte]??0)+1;if(c.fonte==='ausente')resumo.ausente_no_horario++;
   if(c.noHorario&&c.idade_salao_s!=null)resumo.max_idade_salao_no_horario_s=Math.max(resumo.max_idade_salao_no_horario_s,c.idade_salao_s);
   const ev=[];if(ant){if(ant.fonte!==c.fonte)ev.push('fonte '+ant.fonte+'→'+c.fonte);if(ant.cadeia_ok!==c.cadeia_ok)ev.push('cadeia '+ant.cadeia_ok+'→'+c.cadeia_ok);
    if(c.sessoes!=null&&ant.sessoes!=null&&c.sessoes>ant.sessoes)ev.push('sessão nova (+'+(c.sessoes-ant.sessoes)+')');if(ant.dia!==c.dia)ev.push('virada do dia');
    if(ant.noHorario!==c.noHorario)ev.push(c.noHorario?'leitor entra no horário':'fechamento programado (23h05)');if(ant.cabeca!==c.cabeca)ev.push('linhagem mudou de cabeça')}
   resumo.eventos+=ev.length;grava({t:now,...c,...(ev.length?{eventos:ev}:{})});ant=c}
  const espera=Math.min(PASSO,Math.max(0,FIM-Date.now()));if(espera)await new Promise(r=>setTimeout(r,espera));
 }
 fim();
}
