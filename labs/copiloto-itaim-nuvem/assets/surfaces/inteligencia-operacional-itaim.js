import { esc } from "../components/ui.js";
import { trabalhoDasPracas } from "./turno-itaim.js";
// Read-only projection. No model of production capacity is substituted for missing physical events.
export function previsaoParaCenario(v, simulado) {
  if (!v) return v;
  // A replay's historic plan remains available for inspection; its old date and rhythm
  // are not injected into decision-making as today's forecast.
  return simulado ? {...v, faixa:-1, ritmo:null} : v;
}
export function leituraInteligencia(o, v, pedidoAtual, {demonstracao=false}={}) {
  const plano = v?.plano;
  const valido = o?.disponivel===true && !o.leitura_velha && o.conferencia_ativa!==false &&
    Array.isArray(o?.previa_por_praca?.grupos) && Array.isArray(o?.pedidos);
  const result = { demonstracao, demanda:{estado:demonstracao?'historico_simulado':plano?.data===v?.dia&&plano?'plano_datado':'sem_plano_do_dia',
    data:plano?.data??null, horizonte15:!demonstracao&&valido&&v?.ritmo?{...v.ritmo,natureza:'extrapolacao_condicional'}:null},
    carga:{estado:valido?'leitura_parcial':'indisponivel',pracas:[],pendentes:null},
    capacidade:{estado:'sem_medicao_fisica',unidadesPorMin:null},recuperacao:{estado:'sem_medicao_fisica',minutos:null}};
  if(!valido)return result;
  result.carga.pendentes=Array.isArray(o.previa_por_praca.pendentes)?o.previa_por_praca.pendentes.length:null;
  for(const g of o.previa_por_praca.grupos) {
    if(!Array.isArray(g.itens))continue;
    const linhas=g.itens.filter(i=>i.etapa==='em preparo' && Number.isSafeInteger(i.quantidade)&&i.quantidade>0 &&
      /^[a-f0-9]{64}$/.test(i.chave_gestor??'') && pedidoAtual(o,i.chave_gestor)?.etapa==='em preparo');
    if(!linhas.length)continue;
    const p=new Map();
    for(const i of linhas){const id=JSON.stringify([i.codigo_produto??null,i.produto??null]);const a=p.get(id)??{codigo:i.codigo_produto??null,nome:i.produto||'Item a conferir',unidades:0,linhas:0,pedidos:new Set()};a.unidades+=i.quantidade;a.linhas++;a.pedidos.add(i.chave_gestor);p.set(id,a);}
    const t=trabalhoDasPracas(o,[g],pedidoAtual);
    result.carga.pracas.push({id:g.praca,rotulo:g.rotulo,unidades:linhas.reduce((a,i)=>a+i.quantidade,0),linhas:linhas.length,pedidos:new Set(linhas.map(i=>i.chave_gestor)).size,
      atrasados:t?.atrasados?.unidades??null,vencendo:t?.vencendo?.unidades??null,produtos:[...p.values()].map(x=>({...x,pedidos:x.pedidos.size})).sort((a,b)=>b.unidades-a.unidades||a.nome.localeCompare(b.nome,'pt-BR'))});
  }
  result.carga.pracas.sort((a,b)=>(b.atrasados??-1)-(a.atrasados??-1)||(b.vencendo??-1)-(a.vencendo??-1)||b.unidades-a.unidades);
  return result;
}
export function painelInteligencia(o,v,pedidoAtual,opts={}) {
  const m=leituraInteligencia(o,v,pedidoAtual,opts), n=x=>x===null?'sem medição':String(x);
  const carga=m.carga.estado==='indisponivel'?'<p>Sem leitura atual e conferida das praças.</p>':
    '<p>Um pedido pode estar em várias praças.</p>'+
    (m.carga.pracas.length?m.carga.pracas.map(p=>'<details class="turno-produto"><summary>'+esc(p.rotulo+' · '+p.unidades+' unidades · '+p.pedidos+' pedidos')+'</summary><p>'+esc(n(p.atrasados)+' atrasadas · '+n(p.vencendo)+' com prazo em até 15 min · '+p.linhas+' linhas')+'</p><ul class="turno-lista">'+p.produtos.map(i=>'<li>'+esc(i.unidades+' × '+i.nome+' · '+(i.codigo||'código a conferir'))+'</li>').join('')+'</ul></details>').join(''):'<p>Sem carga confirmada.</p>')+
    (m.carga.pendentes===null?'':'<p>'+esc(m.carga.pendentes+' linhas sem praça a conferir nesta leitura.')+'</p>');
  return '<section class="turno-pergunta" data-inteligencia-operacional><h3>Inteligência operacional</h3><p>'+esc(m.demonstracao?'Cenário fictício · plano histórico, não previsão de hoje.':'Plano e leitura da operação são fontes distintas.')+'</p>'+
    mostrarFaixaPublicada(o,opts)+'<h4>Carga por praça</h4>'+carga+'<details class="turno-produto"><summary>Capacidade Viva e recuperação</summary><p>Capacidade e tempo indisponíveis.</p><p></p></details></section>';
}

// A projeção da ponte original não autoriza ações nem representa capacidade física.
const PRACAS_PUBLICADAS={combinados:'Combinados',duplas:'Duplas',enrolados:'Enrolados',enrolados_quentes:'Sushi Quentes',cozinha_quentes:'Cozinha Quentes',bar_bebidas:'Bar',montagem_outros:'Montagem/outros'};
const horaMin=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):null;
const inteiro=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
export function faixaPublicada(o,{demonstracao=false,agora=Date.now()}={}) {
 const f=o?.previsao_publicada,t=Date.parse(o?.gravado_em??''),g=Date.parse(f?.gerado_em??'');
 if(!f||o.disponivel!==true||o.leitura_velha!==false||!Number.isFinite(t)||!Number.isFinite(agora)||t>agora||agora-t>180000||
 f.versao_contrato!==1||f.fonte!=='arquivo_aprovado'||f.canal!=='delivery_ifood'||!Number.isFinite(g)||g>t||!/^[a-f0-9]{64}$/.test(f.sha256??'')||
 !['modelo','metodo','referencia'].every(k=>typeof f[k]==='string'&&f[k].trim().length>0&&f[k].length<=180)||
 !inteiro(f.pedidos_15m,999))return null;
 const sp=ms=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms));const v=k=>parts.find(x=>x.type===k)?.value;return {dia:v('year')+'-'+v('month')+'-'+v('day'),min:Number(v('hour'))*60+Number(v('minute'))}};
 const at=sp(t),now=sp(agora),ini=horaMin(f.inicio),fim=horaMin(f.fim);
 if(ini===null||fim===null||ini%15!==0||fim-ini!==15||f.dia!==at.dia||f.dia!==now.dia||at.min<ini||at.min>=fim||now.min<ini||now.min>=fim)return null;
 if(!f.unidades_por_praca||typeof f.unidades_por_praca!=='object'||Array.isArray(f.unidades_por_praca))return null;
 const linhas=Object.entries(f.unidades_por_praca);
 if(linhas.some(([k,v])=>!Object.hasOwn(PRACAS_PUBLICADAS,k)||!inteiro(v,9999)))return null;
 return {demonstracao,dia:f.dia,inicio:f.inicio,fim:f.fim,pedidos:f.pedidos_15m,pracas:linhas.map(([id,unidades])=>({id,nome:PRACAS_PUBLICADAS[id],unidades})),modelo:f.modelo,metodo:f.metodo,referencia:f.referencia};
}
export function mostrarFaixaPublicada(o,opts={}) {
 const p=faixaPublicada(o,opts);
 if(!p)return '<section data-faixa-publicada="indisponivel"><h4>Previsão de 15 minutos</h4><p>Sem previsão disponível.</p></section>';
 return '<section data-faixa-publicada="'+(p.demonstracao?'simulada':'disponivel')+'"><h4>'+esc(p.demonstracao?'Ensaio fictício · previsão de 15 minutos':'Plano publicado · previsão de 15 minutos')+'</h4><p>'+esc(p.dia+' · '+p.inicio+'–'+p.fim+' · '+p.pedidos+' pedidos iFood previstos')+'</p><ul class="turno-lista">'+p.pracas.map(g=>'<li>'+esc(g.nome+' · '+g.unidades+' unidades previstas')+'</li>').join('')+'</ul><p>'+esc('Modelo: '+p.modelo+' · Método: '+p.metodo+' · Referência: '+p.referencia)+'</p><p>Demanda prevista.</p></section>';
}
