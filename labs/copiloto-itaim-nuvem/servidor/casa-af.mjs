// Revisão 09/12-af — "Hoje na casa" da TATÁ Central (missão Central, César, 09/12): cardápio do dia, avisos da gerência,
// escalas e as leituras vivas de TATÁ Avaliação. Uma camada na frente da w; nada da w muda de comportamento.
//   · Cardápio: o TATÁ House é a fonte e a autoridade. A Central lê, SÓ LEITURA, a mesma tabela pública que o próprio site
//     do House lê (tata_estado, espaço tata-house, chaves semana.<ISO>), com a chave pública que o House já publica no
//     site dele, guardada aqui como segredo (HOUSE_LEITURA). Só os pratos saem; compras, preços, notas e quantidades
//     ficam no House. Alteração = o prato mudou entre duas leituras da Central (cardapio_house_af guarda cada versão
//     vista, sem apagar). Sem leitura: diz que não leu; nunca mostra um cardápio velho como se fosse o de hoje.
//   · Avisos: próprios da Central (independentes do TATÁ Plus). Escritos pelo César ou pela gerência individual com o
//     módulo; cada aviso escolhe as telas (Central e estações touch por setor), prioridade, início e fim. Retirar é o
//     único jeito de encerrar antes da hora: nada é apagado (gatilhos no D1). Visual próprio, nunca o balão da Kai.
//   · Escalas: a fonte real está fora da Central (planilha importada no TATÁ Plus). Não é lida: dado pessoal da equipe,
//     sem autorização nem leitura própria. A Central diz isso, sem link para o TATÁ Plus.
//   · TATÁ Avaliação: só números públicos da última semana publicada (total, canais, nota média). Nenhum nome ou texto.
import {iconeTata} from './icones-tata.mjs';
import {CSP_CENTRAL} from './central-v.mjs';

export const HOUSE_REST='https://ijnjhxwzazqebogzsxjb.supabase.co/rest/v1/tata_estado';
export const AVALIACAO_DADOS='https://tata-avaliacoes.pages.dev/data/';
export const TELAS=Object.freeze(['central','delivery','salao','sushi','bar']);
export const TELA_ROTULO=Object.freeze({central:'TATÁ Central',delivery:'Estação Delivery',salao:'Estação Salão',sushi:'Estação Sushi',bar:'Estação Bar'});
export const CAMPOS=Object.freeze(['principal','guarnicao','guarnicaoFixa','salada','sobremesa']);
export const CAMPO_ROTULO=Object.freeze({principal:'Prato principal',guarnicao:'Guarnição',guarnicaoFixa:'Acompanhamento',salada:'Salada',sobremesa:'Sobremesa'});
export const ETAPA=Object.freeze({rascunho:'Em planejamento no House',cozinha:'Com a cozinha',compras:'Em compras',recebimento:'Em recebimento',concluido:'Semana concluída'});
export const DIAS=Object.freeze(['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo']);
const CACHE_MS=5*60000,AVALIACAO_MS=30*60000;

export const schemaCasa=`CREATE TABLE IF NOT EXISTS cardapio_house_af(semana TEXT NOT NULL CHECK(semana GLOB '[0-9][0-9][0-9][0-9]-S[0-9][0-9]'),hash TEXT NOT NULL CHECK(length(hash)=64),dias TEXT NOT NULL,etapa TEXT,visto_em INTEGER NOT NULL,PRIMARY KEY(semana,hash));
CREATE TABLE IF NOT EXISTS avisos_af(id TEXT PRIMARY KEY CHECK(length(id)=32),titulo TEXT NOT NULL CHECK(length(titulo) BETWEEN 2 AND 80),texto TEXT NOT NULL CHECK(length(texto)<=400),prioridade TEXT NOT NULL CHECK(prioridade IN ('normal','alta')),telas TEXT NOT NULL CHECK(json_valid(telas) AND json_array_length(telas) BETWEEN 1 AND 5),inicio INTEGER NOT NULL,fim INTEGER CHECK(fim IS NULL OR fim>inicio),criado_por TEXT NOT NULL,criado_em INTEGER NOT NULL,retirado_em INTEGER,retirado_por TEXT);
CREATE TRIGGER IF NOT EXISTS avisos_af_sem_apagar BEFORE DELETE ON avisos_af BEGIN SELECT RAISE(ABORT,'avisos: retire, nunca apague'); END;
CREATE TRIGGER IF NOT EXISTS avisos_af_so_retirar BEFORE UPDATE ON avisos_af BEGIN SELECT CASE WHEN OLD.retirado_em IS NOT NULL OR NEW.retirado_em IS NULL OR NEW.retirado_por IS NULL OR NEW.id IS NOT OLD.id OR NEW.titulo IS NOT OLD.titulo OR NEW.texto IS NOT OLD.texto OR NEW.prioridade IS NOT OLD.prioridade OR NEW.telas IS NOT OLD.telas OR NEW.inicio IS NOT OLD.inicio OR NEW.fim IS NOT OLD.fim OR NEW.criado_por IS NOT OLD.criado_por OR NEW.criado_em IS NOT OLD.criado_em THEN RAISE(ABORT,'avisos: só retirar') END; END;
CREATE TRIGGER IF NOT EXISTS cardapio_house_af_sem_alterar BEFORE UPDATE ON cardapio_house_af BEGIN SELECT RAISE(ABORT,'cardápio: só acrescentar'); END;
CREATE TRIGGER IF NOT EXISTS cardapio_house_af_sem_apagar BEFORE DELETE ON cardapio_house_af BEGIN SELECT RAISE(ABORT,'cardápio: só acrescentar'); END;
CREATE TABLE IF NOT EXISTS escala_importacao_ag(importacao TEXT PRIMARY KEY CHECK(length(importacao)=16),area TEXT NOT NULL CHECK(area IN ('delivery','salao','sushibar_almoco','sushibar_jantar','servicos_gerais')),arquivo_sha256 TEXT NOT NULL CHECK(length(arquivo_sha256)=64),de TEXT NOT NULL,ate TEXT NOT NULL CHECK(ate>=de),rotulo TEXT NOT NULL,aprovado_por TEXT NOT NULL CHECK(length(aprovado_por)>=3),importado_em INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS escala_ag(importacao TEXT NOT NULL REFERENCES escala_importacao_ag(importacao),dia TEXT NOT NULL CHECK(dia GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),ordem INTEGER NOT NULL,nome TEXT NOT NULL CHECK(length(nome) BETWEEN 1 AND 40),funcao TEXT NOT NULL DEFAULT '',estado TEXT NOT NULL CHECK(estado IN ('trabalha','bh_parcial','folga','extra_previsto','telefone')),turnos TEXT NOT NULL CHECK(json_valid(turnos)),marcas TEXT NOT NULL CHECK(json_valid(marcas)),PRIMARY KEY(importacao,dia,ordem));
CREATE TRIGGER IF NOT EXISTS escala_ag_sem_alterar BEFORE UPDATE ON escala_ag BEGIN SELECT RAISE(ABORT,'escala: só importar'); END;
CREATE TRIGGER IF NOT EXISTS escala_ag_sem_apagar BEFORE DELETE ON escala_ag BEGIN SELECT RAISE(ABORT,'escala: só importar'); END;
CREATE TRIGGER IF NOT EXISTS escala_importacao_ag_sem_alterar BEFORE UPDATE ON escala_importacao_ag BEGIN SELECT RAISE(ABORT,'escala: só importar'); END;
CREATE TRIGGER IF NOT EXISTS escala_importacao_ag_sem_apagar BEFORE DELETE ON escala_importacao_ag BEGIN SELECT RAISE(ABORT,'escala: só importar'); END;`;
export const OBJETOS_CASA=Object.freeze(['avisos_af','avisos_af_sem_apagar','avisos_af_so_retirar','cardapio_house_af','cardapio_house_af_sem_alterar','cardapio_house_af_sem_apagar','escala_ag','escala_ag_sem_alterar','escala_ag_sem_apagar','escala_importacao_ag','escala_importacao_ag_sem_alterar','escala_importacao_ag_sem_apagar']);

// ── datas (America/Sao_Paulo; o Brasil não tem horário de verão desde 2019: -03:00 fixo) ──
const ymdSP=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(ms);
const hmSP=ms=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);
const dmSP=ms=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit'}).format(ms);
/** Semana ISO do dia civil de São Paulo (a mesma conta do TATÁ House: isoWeekIdFromDate) e a posição do dia (0 = segunda). */
export function semanaDe(ms){
 const ymd=ymdSP(ms),[y,m,d]=ymd.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d)),dow=dt.getUTCDay()||7;
 const t=new Date(dt);t.setUTCDate(t.getUTCDate()+4-dow);const ini=Date.UTC(t.getUTCFullYear(),0,1);
 const seg=new Date(dt);seg.setUTCDate(seg.getUTCDate()-(dow-1));
 return {data:ymd,idx:dow-1,semana:t.getUTCFullYear()+'-S'+String(Math.ceil(((t-ini)/864e5+1)/7)).padStart(2,'0'),segunda:seg.toISOString().slice(0,10)};
}
const dataDoDia=(segunda,i)=>{const d=new Date(segunda+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10)};
/** "2026-12-09T19:30" (campo datetime-local, hora de São Paulo) → ms; inválido → null. */
export function horaLocal(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))return null;const ms=Date.parse(v+':00-03:00');return Number.isFinite(ms)?ms:null}

// ── cardápio ──
const texto=(x,max=120)=>typeof x==='string'?x.replace(/\s+/g,' ').trim().slice(0,max):'';
/** Só os pratos dos 7 dias (segunda a domingo); qualquer outra coisa do House não sai daqui. Formato errado → null. */
export function normalizarDias(dias){
 if(!Array.isArray(dias)||dias.length!==7)return null;
 return dias.map(d=>Object.fromEntries(CAMPOS.map(c=>[c,texto(d?.[c])])));
}
const vazio=d=>CAMPOS.every(c=>!d[c]);
async function sha(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
/** Diferenças entre duas versões da semana: [{dia, campo, antes, depois}]. */
export function mudancas(antes,depois){
 const out=[];for(let i=0;i<7;i++)for(const c of CAMPOS)if((antes?.[i]?.[c]??'')!==(depois?.[i]?.[c]??''))out.push({dia:i,campo:c,antes:antes?.[i]?.[c]??'',depois:depois?.[i]?.[c]??''});return out;
}

async function lerHouse(env,semanas,f){
 const chave=env.HOUSE_LEITURA;if(typeof chave!=='string'||chave.length<20)return {erro:'SEM_LEITURA_CONFIGURADA'};
 const u=HOUSE_REST+'?select=chave,dias:valor->dias,etapa:valor->>etapa,atualizado_em&espaco=eq.tata-house&chave=in.('+semanas.map(s=>'semana.'+s).join(',')+')';
 let r;try{r=await f(u,{headers:{apikey:chave,Authorization:'Bearer '+chave,Accept:'application/json'},signal:AbortSignal.timeout(8000)})}catch{return {erro:'HOUSE_SEM_RESPOSTA'}}
 if(r.status!==200){await r.body?.cancel();return {erro:'HOUSE_'+r.status}}
 let j;try{j=await r.json()}catch{return {erro:'HOUSE_FORMATO'}}
 if(!Array.isArray(j))return {erro:'HOUSE_FORMATO'};
 return {linhas:j};
}

/**
 * Cardápio do dia e da semana. deps: {fetch, agora} (testes). Resultado:
 *   {estado:'ok', semana, hoje:{data,dia,...pratos}, dias:[{data,dia,...pratos,hoje}], proxima:{semana,dias}|null,
 *    etapa, etapa_rotulo, sincronizado_em, mudancas:[…]|null, mudou_em|null, lido_em}
 *   {estado:'sem_cardapio', semana, lido_em} · {estado:'indisponivel', motivo, lido_em}
 */
export function criarCardapio({fetch:f=fetch,agora=()=>Date.now()}={}){
 let cache=null;
 return async function cardapio(env){
  const t=agora(),s=semanaDe(t);
  if(cache&&cache.semana===s.semana&&cache.data===s.data&&t-cache.em<CACHE_MS)return cache.valor;
  const prox=semanaDe(t+7*864e5),lido=await lerHouse(env,[s.semana,prox.semana],f);
  let valor;
  if(lido.erro)valor={estado:'indisponivel',motivo:lido.erro,lido_em:t};
  else{
   const por=Object.fromEntries(lido.linhas.filter(l=>typeof l?.chave==='string').map(l=>[l.chave.slice(7),l]));
   const atual=por[s.semana],dias=normalizarDias(atual?.dias);
   if(!dias||dias.every(vazio))valor={estado:'sem_cardapio',semana:s.semana,lido_em:t};
   else{
    const etapa=typeof atual.etapa==='string'&&Object.hasOwn(ETAPA,atual.etapa)?atual.etapa:null;
    let mud=null,mudouEm=null;
    try{
     const json=JSON.stringify(dias),h=await sha(json);
     await env.ACCESS_DB.prepare('INSERT OR IGNORE INTO cardapio_house_af(semana,hash,dias,etapa,visto_em) VALUES(?,?,?,?,?)').bind(s.semana,h,json,etapa,t).run();
     const vs=(await env.ACCESS_DB.prepare('SELECT hash,dias,visto_em FROM cardapio_house_af WHERE semana=? ORDER BY visto_em DESC LIMIT 2').bind(s.semana).all()).results??[];
     if(vs.length===2&&vs[0].hash===h){mud=mudancas(JSON.parse(vs[1].dias),dias);mudouEm=vs[0].visto_em}else mud=[];
    }catch{mud=null}
    const pd=normalizarDias(por[prox.semana]?.dias);
    valor={estado:'ok',fonte:'TATÁ House',semana:s.semana,
     hoje:{data:s.data,dia:DIAS[s.idx],...dias[s.idx]},
     dias:dias.map((d,i)=>({data:dataDoDia(s.segunda,i),dia:DIAS[i],hoje:i===s.idx,...d})),
     proxima:pd&&!pd.every(vazio)?{semana:prox.semana,dias:pd.map((d,i)=>({data:dataDoDia(prox.segunda,i),dia:DIAS[i],...d}))}:null,
     etapa,etapa_rotulo:etapa?ETAPA[etapa]:null,
     sincronizado_em:Number.isFinite(Date.parse(atual.atualizado_em))?Date.parse(atual.atualizado_em):null,
     mudancas:mud,mudou_em:mudouEm,lido_em:t};
   }
  }
  cache={semana:s.semana,data:s.data,em:t,valor};return valor;
 };
}

// ── TATÁ Avaliação: só números públicos ──
export function criarAvaliacao({fetch:f=fetch,agora=()=>Date.now()}={}){
 let cache=null;
 return async function avaliacao(){
  const t=agora();if(cache&&t-cache.em<AVALIACAO_MS)return cache.valor;
  let valor;
  try{
   const r=await f(AVALIACAO_DADOS+'weeks.json',{signal:AbortSignal.timeout(8000)});if(r.status!==200){await r.body?.cancel();throw Error('w'+r.status)}
   const ws=(await r.json()).filter(w=>w?.unit==='itaim'&&/^\d{4}-\d{2}-\d{2}$/.test(w?.period?.end??'')&&/^[0-9_-]+$/.test(w?.id??'')).sort((a,b)=>a.period.end<b.period.end?1:-1);
   if(!ws.length)valor={estado:'sem_semana',lido_em:t};
   else{
    const w=ws[0],r2=await f(AVALIACAO_DADOS+'weeks/itaim/'+w.id+'.json',{signal:AbortSignal.timeout(8000)});if(r2.status!==200){await r2.body?.cancel();throw Error('s'+r2.status)}
    const j=await r2.json(),rv=Array.isArray(j?.reviews)?j.reviews:[];
    const canais={};for(const x of rv){const c=typeof x?.channel==='string'?x.channel.toLowerCase().slice(0,20):'outro';canais[c]=(canais[c]??0)+1}
    const notas=rv.map(x=>Number(x?.rating)).filter(n=>Number.isFinite(n)&&n>=1&&n<=5);
    const fimMs=Date.parse(w.period.end+'T23:59:59-03:00'),semanas=Math.max(0,Math.floor((t-fimMs)/(7*864e5)));
    valor={estado:'ok',inicio:w.period.start,fim:w.period.end,total:rv.length,canais,nota_media:notas.length?Math.round(notas.reduce((a,b)=>a+b,0)/notas.length*10)/10:null,semanas_sem_publicar:semanas,publicado_em:Number.isFinite(Date.parse(j?.updatedAt))?Date.parse(j.updatedAt):null,lido_em:t};
   }
  }catch{valor={estado:'indisponivel',lido_em:t}}
  cache={em:t,valor};return valor;
 };
}

// ── avisos ──
const telasDe=s=>{try{const a=JSON.parse(s);return Array.isArray(a)?a.filter(x=>TELAS.includes(x)):[]}catch{return []}};
const publico=(a,comAutor)=>({id:a.id,titulo:a.titulo,texto:a.texto,prioridade:a.prioridade,telas:telasDe(a.telas),inicio:a.inicio,fim:a.fim??null,...(comAutor?{criado_por:a.criado_por,criado_em:a.criado_em,retirado_em:a.retirado_em??null,retirado_por:a.retirado_por??null}:{})});
/** Avisos em vigor agora para um ou mais lugares: 'central' (todos que tenham a Central) e/ou o setor da estação. */
export async function avisosEmVigor(db,agora,lugar){
 const lugares=Array.isArray(lugar)?lugar:[lugar];
 const rs=(await db.prepare('SELECT * FROM avisos_af WHERE retirado_em IS NULL AND inicio<=? AND (fim IS NULL OR fim>?) ORDER BY (prioridade=\'alta\') DESC, inicio DESC LIMIT 20').bind(agora,agora).all()).results??[];
 return rs.filter(a=>telasDe(a.telas).some(x=>lugares.includes(x))).map(a=>publico(a,false));
}
export const podeEscreverAvisos=q=>!!q&&(q.perfil==='dono'||(q.perfil==='gerencia'&&q.mods?.has('avisos')));
/** Valida o formulário de um aviso novo. → {aviso} | {erro} */
export function validarAviso(f,agora){
 const titulo=texto(f.get('titulo'),80),corpo=(f.get('texto')??'').toString().replace(/\r\n?/g,'\n').trim().slice(0,400);
 const prioridade=f.get('prioridade')==='alta'?'alta':'normal',telas=TELAS.filter(t=>f.get('tela_'+t)==='1');
 const ini=f.get('inicio')?horaLocal(f.get('inicio')):agora,fim=f.get('fim')?horaLocal(f.get('fim')):null;
 if(titulo.length<2)return {erro:'Escreva um título (2 a 80 letras).'};
 if(!telas.length)return {erro:'Escolha pelo menos uma tela.'};
 if(ini===null||(f.get('fim')&&fim===null))return {erro:'Data ou hora inválida.'};
 if(fim!==null&&fim<=Math.max(ini,agora))return {erro:'O fim precisa ser depois do início e de agora.'};
 if(ini>agora+60*864e5)return {erro:'O início pode ser marcado até 60 dias à frente.'};
 return {aviso:{titulo,texto:corpo,prioridade,telas,inicio:Math.max(ini,agora-60000),fim}};
}

// ── respostas ──
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const HTML={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':CSP_CENTRAL};
const json=(status,x)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const ir=l=>new Response(null,{status:303,headers:{Location:l,'Cache-Control':'private, no-store'}});
const CABECA='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#08130d"><link rel="icon" href="/icons/app-192.png"><link rel="stylesheet" href="/shared/tokens.css"><link rel="stylesheet" href="/tokens/product-tokens.css"><link rel="stylesheet" href="/tokens/organismo-tokens.css"><link rel="stylesheet" href="/tokens/organismo-fonts.css"><link rel="stylesheet" href="/components/components.css"><link rel="stylesheet" href="/operacao-real.css"><link rel="stylesheet" href="/central.css">';
const pagina=(titulo,corpo,status=200)=>new Response(CABECA+'<title>TATÁ Central · '+esc(titulo)+'</title></head><body class="ds central central-pagina"><main class="org central-org"><header class="central-topo"><a class="central-voltar" href="/central">'+iconeTata('seta',{tamanho:18,classe:'central-voltar__ic'})+'Central</a><small class="central-mono">TATÁ · ITAIM</small></header>'+corpo+'</main></body></html>',{status,headers:HTML});
const negado=api=>api?json(403,{error:'MODULO'}):pagina('Módulo não liberado','<h1 class="central-h1">Módulo não liberado</h1><p class="central-p">Quem libera é o César, em Usuários e acessos.</p>',403);

function pratoHTML(d,grande){
 const linha=(c,cls)=>d[c]?'<p class="'+cls+'"><small>'+CAMPO_ROTULO[c]+'</small><span>'+esc(d[c])+'</span></p>':'';
 return grande?'<div class="cardapio-hoje"><p class="cardapio-hoje__principal">'+esc(d.principal||'—')+'</p>'+['guarnicao','guarnicaoFixa','salada','sobremesa'].map(c=>linha(c,'cardapio-hoje__item')).join('')+'</div>'
  :'<div class="cardapio-dia__pratos"><b>'+esc(d.principal||'—')+'</b><span>'+esc([d.guarnicao,d.guarnicaoFixa,d.salada].filter(Boolean).join(' · '))+'</span>'+(d.sobremesa?'<small>Sobremesa: '+esc(d.sobremesa)+'</small>':'')+'</div>';
}
export function cardapioHTML(c,agora){
 if(!c||c.estado==='indisponivel')return '<p class="central-p central-falha">Sem leitura do TATÁ House agora. O cardápio não é mostrado de memória: confira no próprio House.</p>';
 if(c.estado==='sem_cardapio')return '<p class="central-p">O TATÁ House ainda não tem cardápio para esta semana.</p>';
 const sinc=c.sincronizado_em?'sincronizado pelo House '+(ymdSP(c.sincronizado_em)===ymdSP(agora)?'hoje':'em '+dmSP(c.sincronizado_em))+' às '+hmSP(c.sincronizado_em):'sem horário de sincronização';
 const mud=c.mudancas===null?'<p class="cardapio-mud">Alterações: sem registro desta leitura.</p>':!c.mudancas.length?'<p class="cardapio-mud">Sem alteração desde a primeira leitura da Central nesta semana.</p>'
  :'<div class="cardapio-mud"><b>Mudou '+(c.mudou_em?'(visto às '+hmSP(c.mudou_em)+' de '+dmSP(c.mudou_em)+')':'')+'</b><ul>'+c.mudancas.slice(0,8).map(m=>'<li>'+DIAS[m.dia]+' · '+CAMPO_ROTULO[m.campo]+': <s>'+esc(m.antes||'—')+'</s> → '+esc(m.depois||'—')+'</li>').join('')+'</ul></div>';
 const semana='<ol class="cardapio-semana">'+c.dias.map(d=>'<li class="cardapio-dia'+(d.hoje?' cardapio-dia--hoje':'')+'"'+(d.hoje?' aria-current="date"':'')+'><span class="cardapio-dia__nome">'+d.dia+'<small>'+d.data.slice(8,10)+'/'+d.data.slice(5,7)+'</small></span>'+pratoHTML(d,false)+'</li>').join('')+'</ol>';
 const prox=c.proxima?'<details class="cardapio-prox"><summary>Próxima semana · '+dm(c.proxima.dias[0].data)+' a '+dm(c.proxima.dias[6].data)+'</summary><ol class="cardapio-semana">'+c.proxima.dias.map(d=>'<li class="cardapio-dia"><span class="cardapio-dia__nome">'+d.dia+'<small>'+d.data.slice(8,10)+'/'+d.data.slice(5,7)+'</small></span>'+pratoHTML(d,false)+'</li>').join('')+'</ol></details>':'';
 return '<p class="central-sobre">Hoje · '+esc(c.hoje.dia)+' '+c.hoje.data.slice(8,10)+'/'+c.hoje.data.slice(5,7)+'</p>'+pratoHTML(c.hoje,true)+'<p class="central-fonte">TATÁ House · '+esc(c.etapa_rotulo??'etapa não informada')+' · '+sinc+'. Cardápio planejado: o House pode mudar.</p>'+mud+'<h3 class="central-h3">Semana de '+dm(c.dias[0].data)+' a '+dm(c.dias[6].data)+'</h3>'+semana+prox;
}
const dm=d=>d.slice(8,10)+'/'+d.slice(5,7);
const quando=(a,agora)=>(a.inicio>agora?'Começa '+dmSP(a.inicio)+' às '+hmSP(a.inicio):'Desde '+dmSP(a.inicio)+' às '+hmSP(a.inicio))+(a.fim?' · até '+dmSP(a.fim)+' às '+hmSP(a.fim):' · sem fim marcado');
export function avisoHTML(a,agora,admin=false){
 return '<article class="mural-aviso mural-aviso--'+(a.prioridade==='alta'?'alta':'normal')+'" data-aviso="'+esc(a.id)+'">'+iconeTata('avisos',{tamanho:20,classe:'mural-aviso__ic'})+'<div><b>'+esc(a.titulo)+'</b>'+(a.texto?'<p>'+esc(a.texto).replace(/\n/g,'<br>')+'</p>':'')+'<small>'+(a.prioridade==='alta'?'Prioridade · ':'')+'Aviso da gerência · '+quando(a,agora)+(admin?' · '+a.telas.map(t=>TELA_ROTULO[t]).join(', '):'')+'</small></div></article>';
}

// ── escala PLANEJADA (09/12-ag, Q-051: o César mandou os PDFs de Delivery, Salão e Sushibar; a de Serviços Gerais diz
//    "PROPOSTA • NÃO PUBLICAR" e não entra). A importação é um ato do publicador, com o SHA-256 de cada PDF e quem aprovou;
//    a Central só lê. Planejada não é presença: nada aqui diz que alguém chegou. Só quem trabalha hoje aparece pelo nome;
//    folga vira contagem, extras viram "previstos, sujeitos a confirmação"; desligado e não admitido nem são importados.
export const AREAS_ESCALA=Object.freeze({delivery:'Delivery',salao:'Salão',sushibar_almoco:'Sushibar · almoço',sushibar_jantar:'Sushibar · jantar',servicos_gerais:'Serviços Gerais'});
export const MARCA_ROTULO=Object.freeze({fecha:'fecha',telefone:'telefone 17–18h',dobra:'dobra'});
export async function escalaDoDia(db,agora){
 const dia=ymdSP(agora);
 const imps=(await db.prepare('SELECT i.* FROM escala_importacao_ag i WHERE i.de<=?1 AND i.ate>=?1 AND i.importado_em=(SELECT MAX(j.importado_em) FROM escala_importacao_ag j WHERE j.area=i.area AND j.de<=?1 AND j.ate>=?1)').bind(dia).all()).results??[];
 if(!imps.length)return {estado:'sem_escala',dia};
 const linhas=(await db.prepare('SELECT e.* FROM escala_ag e WHERE e.dia=? AND e.importacao IN ('+imps.map(()=>'?').join(',')+') ORDER BY e.ordem').bind(dia,...imps.map(i=>i.importacao)).all()).results??[];
 const areas=Object.keys(AREAS_ESCALA).map(area=>{
  const imp=imps.find(i=>i.area===area);if(!imp)return null;
  const ls=linhas.filter(l=>l.importacao===imp.importacao),js=x=>{try{return JSON.parse(x)}catch{return []}};
  const escalados=ls.filter(l=>l.estado==='trabalha'||l.estado==='bh_parcial').map(l=>({nome:l.nome,funcao:l.funcao,turnos:js(l.turnos),marcas:js(l.marcas)}))
   .sort((a,b)=>(a.turnos[0]?.de??'99').localeCompare(b.turnos[0]?.de??'99')||a.nome.localeCompare(b.nome,'pt-BR'));
  return {area,rotulo:AREAS_ESCALA[area],escalados,extras:ls.filter(l=>l.estado==='extra_previsto').length,folgas:ls.filter(l=>l.estado==='folga').length,
   telefone:ls.filter(l=>l.estado==='telefone').map(l=>l.nome)[0]??null,fonte:{rotulo:imp.rotulo,de:imp.de,ate:imp.ate,importado_em:imp.importado_em,aprovado_por:imp.aprovado_por}};
 }).filter(Boolean);
 return {estado:'ok',dia,total:areas.reduce((n,a)=>n+a.escalados.length,0),areas};
}
const turnoTXT=t=>t.de+'–'+t.ate+(t.vira_dia?'*':'');
export function escalaHTML(e){
 if(!e||e.estado==='indisponivel')return '<p class="central-p central-falha">Sem leitura da escala agora.</p>';
 if(e.estado==='sem_escala')return '<p class="central-p">Nenhuma escala importada cobre hoje.</p><p class="central-fonte">Planejada não é presença.</p>';
 return '<p class="central-fonte">Escala PLANEJADA, dos PDFs da gerência. Não é presença: aqui ninguém “chegou”. * = sai depois da meia-noite.</p>'+e.areas.map(a=>'<div class="escala-area" data-area="'+a.area+'"><h3 class="central-h3">'+esc(a.rotulo)+' <small>'+a.escalados.length+' na escala'+(a.folgas?' · '+a.folgas+' de folga':'')+'</small></h3>'
  +(a.escalados.length?'<ul class="escala-lista">'+a.escalados.map(p=>'<li><b>'+esc(p.nome)+'</b><span>'+p.turnos.map(turnoTXT).map(esc).join(' · ')+'</span>'+(p.marcas.length||p.funcao?'<small>'+esc([p.funcao,...p.marcas.map(m=>MARCA_ROTULO[m]??m)].filter(Boolean).join(' · '))+'</small>':'')+'</li>').join('')+'</ul>':'<p class="central-p">Ninguém na escala hoje.</p>')
  +(a.extras?'<p class="central-fonte">+ '+a.extras+(a.extras===1?' extra previsto':' extras previstos')+', sujeitos a confirmação.</p>':'')
  +(a.telefone?'<p class="central-fonte">Telefone 17–18h: '+esc(a.telefone)+'</p>':'')
  +'<p class="central-fonte">'+esc(a.fonte.rotulo)+' · '+esc(a.fonte.de.slice(8,10)+'/'+a.fonte.de.slice(5,7))+' a '+esc(a.fonte.ate.slice(8,10)+'/'+a.fonte.ate.slice(5,7))+' · importada em '+dmSP(a.fonte.importado_em)+'</p></div>').join('');
}

function casaPagina(c,avisos,agora,escala){
 return pagina('Hoje na casa','<h1 class="central-h1">Hoje na casa</h1><section class="central-sec" id="cardapio" aria-labelledby="t-cardapio"><h2 id="t-cardapio" class="central-h2">'+iconeTata('cardapio',{tamanho:20})+'Refeitório</h2>'+cardapioHTML(c,agora)+'</section>'
  +'<section class="central-sec" id="avisos" aria-labelledby="t-avisos"><h2 id="t-avisos" class="central-h2">'+iconeTata('avisos',{tamanho:20})+'Avisos</h2>'+(avisos===null?'<p class="central-p central-falha">Sem leitura dos avisos agora.</p>':avisos.length?avisos.map(a=>avisoHTML(a,agora)).join(''):'<p class="central-p">Nenhum aviso em vigor para esta tela.</p>')+'</section>'
  +'<section class="central-sec" id="escalas" aria-labelledby="t-escalas"><h2 id="t-escalas" class="central-h2">'+iconeTata('escalas',{tamanho:20})+'Equipe de hoje</h2>'+escalaHTML(escala)+'</section>');
}

function avisosAdmin(lista,agora,msg){
 const grupo=(t,xs)=>'<h3 class="central-h3">'+t+' ('+xs.length+')</h3>'+(xs.length?xs.map(a=>'<div class="mural-admin">'+avisoHTML(a,agora,true)+(a.retirado_em?'<small class="central-fonte">Retirado por '+esc(a.retirado_por)+' em '+dmSP(a.retirado_em)+' às '+hmSP(a.retirado_em)+'</small>':(a.fim&&a.fim<=agora)?'':'<form method="post" action="/central/avisos"><input type="hidden" name="acao" value="retirar"><input type="hidden" name="id" value="'+esc(a.id)+'"><button type="submit" class="central-botao central-botao--discreto">Retirar</button></form>')+'</div>').join(''):'<p class="central-p">Nenhum.</p>');
 const vig=lista.filter(a=>!a.retirado_em&&a.inicio<=agora&&(!a.fim||a.fim>agora)),ag=lista.filter(a=>!a.retirado_em&&a.inicio>agora),fim=lista.filter(a=>a.retirado_em||(a.fim&&a.fim<=agora));
 const caixa=t=>'<label class="central-check"><input type="checkbox" name="tela_'+t+'" value="1"'+(t==='central'?' checked':'')+'> '+TELA_ROTULO[t]+'</label>';
 return pagina('Avisos','<h1 class="central-h1">Avisos da gerência</h1><p class="central-p">Aparecem na Central e nas estações touch que você escolher, com visual próprio. Não são as notificações automáticas da Kai. Retirar encerra na hora; nada é apagado.</p>'
  +(msg?'<p class="central-p central-falha" role="alert">'+esc(msg)+'</p>':'')
  +'<form class="central-form" method="post" action="/central/avisos"><input type="hidden" name="acao" value="criar">'
  +'<label>Título<input name="titulo" required minlength="2" maxlength="80" autocomplete="off"></label><label>Texto (opcional)<textarea name="texto" maxlength="400" rows="3"></textarea></label>'
  +'<fieldset><legend>Telas</legend>'+TELAS.map(caixa).join('')+'</fieldset>'
  +'<fieldset><legend>Prioridade</legend><label class="central-check"><input type="radio" name="prioridade" value="normal" checked> Normal</label><label class="central-check"><input type="radio" name="prioridade" value="alta"> Alta</label></fieldset>'
  +'<div class="central-form__datas"><label>Começa (vazio = agora)<input type="datetime-local" name="inicio"></label><label>Termina (vazio = até retirar)<input type="datetime-local" name="fim"></label></div>'
  +'<button type="submit" class="central-botao">Publicar aviso</button></form>'
  +grupo('Em vigor',vig)+grupo('Agendados',ag)+grupo('Encerrados ou retirados · 14 dias',fim));
}

async function formulario(req){
 const u=new URL(req.url);
 if(req.headers.get('Origin')!==u.origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('Content-Type')??''))return null;
 const t=await req.text().catch(()=>null);if(t===null||t.length>4096)return null;return new URLSearchParams(t);
}

/** A camada: base = a w (precisa de base.quem). deps: {fetch, agora, id} (testes). */
export function casaAF(base,deps={}){
 const agora=deps.agora??(()=>Date.now()),novoId=deps.id??(()=>[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join(''));
 const cardapio=criarCardapio({fetch:deps.fetch??fetch,agora}),avaliacao=criarAvaliacao({fetch:deps.fetch??fetch,agora});
 const ROTAS=new Set(['/central/casa','/api/central/casa','/central/avisos','/api/central/avisos']);
 return {...base,async fetch(req,env,ctx){
  const p=new URL(req.url).pathname;if(!ROTAS.has(p))return base.fetch(req,env,ctx);
  const api=p.startsWith('/api/'),leitura=req.method==='GET'||req.method==='HEAD';
  let q;try{q=await base.quem(req,env,ctx)}catch{return api?json(503,{error:'ACCESS_CHECK_UNAVAILABLE'}):pagina('Indisponível agora','<p class="central-p">Tente de novo em instantes.</p>',503)}
  if(!q)return api?json(401,{error:'SESSAO'}):ir('/');
  const t=agora();
  if(p==='/api/central/avisos'){
   if(req.method!=='GET')return json(405,{error:'METODO'});
   const lugar=['delivery','salao','sushi','bar'].includes(q.perfil)?q.perfil:null;
   if(!lugar)return json(200,{lugar:null,avisos:[]});
   try{return json(200,{lugar,avisos:await avisosEmVigor(env.ACCESS_DB,t,lugar),lido_em:t})}catch{return json(503,{error:'AVISOS_INDISPONIVEIS'})}
  }
  if(p==='/central/casa'||p==='/api/central/casa'){
   if(!leitura)return api?json(405,{error:'METODO'}):pagina('Método não aceito','',405);
   if(!q.mods.has('equipe'))return negado(api);
   const [c,av,esca]=await Promise.all([cardapio(env).catch(()=>({estado:'indisponivel',motivo:'ERRO',lido_em:t})),avisosEmVigor(env.ACCESS_DB,t,['delivery','salao','sushi','bar'].includes(q.perfil)?['central',q.perfil]:['central']).catch(()=>null),escalaDoDia(env.ACCESS_DB,t).catch(()=>({estado:'indisponivel'}))]);
   if(!api)return casaPagina(c,av,t,esca);
   const out={cardapio:c,avisos:av,escalas:esca.estado==='ok'?{estado:'ok',dia:esca.dia,total:esca.total,areas:esca.areas.map(a=>({area:a.area,rotulo:a.rotulo,escalados:a.escalados.length}))}:esca,lido_em:t};
   if(q.mods.has('avaliacoes'))out.avaliacao=await avaliacao().catch(()=>({estado:'indisponivel'}));
   return json(200,out);
  }
  // /central/avisos (administração) e /api/central/avisos já tratados acima
  if(!podeEscreverAvisos(q))return negado(false);
  const corte=t-14*864e5,lista=async()=>((await env.ACCESS_DB.prepare('SELECT * FROM avisos_af WHERE retirado_em IS NULL OR retirado_em>? ORDER BY inicio DESC LIMIT 200').bind(corte).all()).results??[]).map(a=>publico(a,true)).filter(a=>!(a.fim&&a.fim<=corte));
  if(leitura){try{return avisosAdmin(await lista(),t,null)}catch{return pagina('Indisponível agora','<p class="central-p">Os avisos não puderam ser lidos.</p>',503)}}
  if(req.method!=='POST')return pagina('Método não aceito','',405);
  const f=await formulario(req);if(!f)return pagina('Pedido recusado','<p class="central-p">Pedido recusado.</p>',403);
  const ator=q.username??q.perfil;
  try{
   if(f.get('acao')==='criar'){
    const v=validarAviso(f,t);if(v.erro)return avisosAdmin(await lista(),t,v.erro);
    const a=v.aviso;await env.ACCESS_DB.prepare('INSERT INTO avisos_af(id,titulo,texto,prioridade,telas,inicio,fim,criado_por,criado_em) VALUES(?,?,?,?,?,?,?,?,?)').bind(novoId(),a.titulo,a.texto,a.prioridade,JSON.stringify(a.telas),a.inicio,a.fim,ator,t).run();
   }else if(f.get('acao')==='retirar'&&/^[0-9a-f]{32}$/.test(f.get('id')??'')){
    const r=await env.ACCESS_DB.prepare('UPDATE avisos_af SET retirado_em=?,retirado_por=? WHERE id=? AND retirado_em IS NULL').bind(t,ator,f.get('id')).run();
    if(!r?.meta?.changes)return avisosAdmin(await lista(),t,'Esse aviso já tinha sido retirado ou não existe.');
   }else return avisosAdmin(await lista(),t,'Pedido inválido.');
  }catch{return pagina('Indisponível agora','<p class="central-p">O aviso não foi gravado.</p>',503)}
  return ir('/central/avisos');
 }};
}
