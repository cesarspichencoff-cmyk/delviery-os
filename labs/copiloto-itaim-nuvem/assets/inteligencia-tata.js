// Inteligência TATÁ na Central (revisão 08/12-v): a camada lógica que relaciona os módulos SEM ser dona de nada.
// Não calcula de novo o que já existe: a leitura da operação é a do Assistente Tatá (panorama/sintese/previsaoDoDia de
// tata-conversa.js, aprovada em 08/12) e a Kai é a da Academia (tata-kai.js). Esta camada só:
//   · aceita ou recusa cada leitura (unidade, modo, relógio, ordem, repetição) antes de usá-la;
//   · põe cada afirmação no vocabulário comum, com classe, origem, atualização e confiabilidade;
//   · cruza módulos só quando as duas pontas foram observadas, e nunca afirma causa;
//   · diz, com o motivo, os cruzamentos que ainda não têm fonte conectada.
// Nunca escreve em lugar nenhum. Ausência de dado nunca vira "tudo certo". Se esta camada falhar, nada mais para.
import {panorama,sintese,previsaoDoDia} from './surfaces/tata-conversa.js';
import {kaiDaOperacao} from './surfaces/tata-kai.js';

export const SCHEMA='tata.inteligencia.central@1';
export const CLASSES=Object.freeze(['observado','derivado','estimativa','previsao','hipotese','recomendacao']);
export const VOCABULARIO=Object.freeze(['unidade','canal','turno','produto','setor','pedido','reserva','indicador','periodo','estado_operacional','origem','atualizacao','confiabilidade']);
const ORIGEM_OPERACAO='Gestor do iFood e leitores do caixa, pela leitura da operação';
const ORIGEM_ASSISTENTE='Assistente Tatá sobre a leitura da operação';
const ORIGEM_CENTRAL='Central de acompanhamento do caixa (Entregas)';
const ORIGEM_MOTOR='Motor preditivo';
const hhmm=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t);
const BASE_VOLTA={gps:'pelo GPS da viagem',plano:'pelo plano da viagem'};
const GESTAO=new Set(['dono','gerencia']);
// Mesmo corte dos cartões: a leitura não mostra módulo nem link que a pessoa não tem. Com a lista de módulos efetivos da
// pessoa (revisão w: data-modulos, a mesma que o servidor impõe), vale a lista; sem ela, o corte fixo por perfil da v.
const COM_ENTREGAS=new Set(['dono','gerencia','delivery']),COM_SALAO=new Set(['dono','gerencia','salao']);
const DESTINO={agora:'/operacao-real#/copiloto?unidade=ITAIM&menu=agora',entregas:'/operacao-real#/entregas?unidade=ITAIM',expedicao:'/operacao-real#/copiloto?unidade=ITAIM&menu=rua',previsoes:'/operacao-real#/copiloto?unidade=ITAIM&menu=previsao',salao:'/operacao-real#/copiloto?unidade=ITAIM&menu=salao'};

// Cruzamentos pedidos para a inteligência geral que ainda não têm as duas pontas conectadas à Central. Ficam visíveis
// para a gestão, com o motivo, em vez de virar estimativa sem base.
export const SEM_FONTE=Object.freeze([
 ['reservas-capacidade','Reservas × previsões × capacidade','As reservas do Get In já chegam (contagens da coleta da véspera, em Previsões), mas o motor não as usa: ainda não há base que comprove melhoria; e não há fonte que meça a capacidade (Q-009).'],
 ['previsao-estoque','Previsões × estoque × validade','O TATÁ OS não publica estoque nem validade para a Central.'],
 ['consumo-cmv','Consumo × compras × CMV × vendas','Sem fonte de compras ou CMV conectada; valores de venda ficam no TATÁ Caixa.'],
 ['academia-desempenho','Academia × desempenho × ocorrências × SAC','A Academia não publica progresso para a Central, e cruzar pessoa com desempenho é decisão do César (uso de dado de funcionário).'],
 ['escalas-demanda','Escalas × demanda × gargalos','As escalas ficam no Portal Líderes, sem leitura conectada; também envolve dado de funcionário.'],
 ['caixa-canais','Caixa × canais × conferência','O TATÁ Caixa é exclusivo do computador do caixa: nada financeiro sai dele.'],
 ['clima-demanda','Clima × reservas × histórico × demanda','Sem fonte de clima conectada à Central; as reservas chegam, mas sem calibração contra a demanda.'],
 ['historico-mudancas','Histórico × mudanças × resultados','O histórico de desempenho existe na Gestão, mas as mudanças da operação não têm registro datado que sirva de fonte.']
]);

/** Ordem e repetição: só aceita leitura da operação mais nova que a anterior, da unidade, real e com relógio plausível. */
export function aceitar(anterior,nova,now){
 if(!nova||nova.schema!=='deliveryos-real-viewmodels@1'||nova.unit!=='ITAIM'||nova.demonstracao!==false||!Number.isSafeInteger(nova.observed_at))return {aceita:false,motivo:'formato'};
 if(nova.observed_at>now+60000)return {aceita:false,motivo:'relogio_adiante'};
 if(anterior&&Number.isSafeInteger(anterior.observed_at)){
  if(nova.observed_at<anterior.observed_at)return {aceita:false,motivo:'fora_de_ordem'};
  if(nova.observed_at===anterior.observed_at)return {aceita:false,motivo:'repetida'};
 }
 return {aceita:true,motivo:null};
}

const item=(id,modulo,classe,texto,origem,atualizado_em,extra={})=>({id,modulo,classe,texto,origem,atualizado_em,confiabilidade:'atual',...extra});

/**
 * Leitura da Central. v = corpo de /api/operacao-real (ou null); z = corpo de /api/previsao-diaria (ou null).
 * Retorna sempre um objeto: com problema na leitura, estado 'sem_leitura' e nenhuma afirmação sobre a operação.
 */
export function leituraCentral(v,now,{perfil=null,z=null,modulos=null}={}){
 const M=modulos instanceof Set?modulos:null;
 const gestao=M?M.has('gestao'):GESTAO.has(perfil),comEntregas=M?M.has('entregas'):COM_ENTREGAS.has(perfil),comSalao=M?M.has('salao'):COM_SALAO.has(perfil),comDelivery=M?M.has('delivery-os'):true,comPrevisao=M?M.has('previsoes'):gestao;
 const base={schema:SCHEMA,unidade:'ITAIM',gerado_em:now,perfil,itens:[],cruzamentos:[],sem_fonte:gestao?SEM_FONTE.map(([id,cruzamento,motivo])=>({id,cruzamento,motivo})):[]};
 let prev=null;try{prev=comPrevisao&&z?previsaoDoDia(z,now):null}catch{prev=null}
 let pan;try{pan=panorama(v,now,{previsaoDia:prev})}catch{pan={semLeitura:true,observado:null}}
 if(prev)base.itens.push(item('previsao-dia','Previsões','previsao','Previsão do dia ('+prev.modelo+'), emitida às '+hhmm(prev.emitida)+': '+[prev.delivery?'delivery ≈ '+Math.round(prev.delivery.total)+' itens':null,prev.salao?'salão ≈ '+Math.round(prev.salao.total)+' itens':null].filter(Boolean).join(' · ')+'.',ORIGEM_MOTOR+' '+prev.modelo,prev.emitida,{limites:['Previsão diária: não vira previsão por hora.'],destino:DESTINO.previsoes}));
 if(!pan||pan.semLeitura){
  return {...base,estado:'sem_leitura',kai:'ausente',titulo:'Sem leitura atual da operação',
   detalhe:(Number.isSafeInteger(pan?.observado)?'Última leitura às '+hhmm(pan.observado)+'. ':'')+'Não dá para afirmar nada até ela voltar; confira no Gestor.',observado_em:pan?.observado??null};
 }
 const s=sintese(pan),t=v.observed_at;
 const out={...base,estado:s.estado,kai:kaiDaOperacao(s.estado),titulo:s.titulo,detalhe:s.detalhe,observado_em:t,turno:pan.turno??null};
 // Operação (Delivery OS): os problemas do Assistente são regra sobre o observado; a ação é a que ele já recomenda.
 for(const p of comDelivery?s.problemas.slice(0,3):[]){
  out.itens.push(item('op-'+p.id,'Delivery OS','derivado',p.titulo+'. '+p.detalhe,ORIGEM_ASSISTENTE,t));
  if(p.acao)out.itens.push(item('acao-'+p.id,'Delivery OS','recomendacao',p.acao,ORIGEM_ASSISTENTE,t,{destino:DESTINO.agora}));
 }
 const L=pan.logistica??{};
 // Entregas: viagens próprias em rota e volta prevista (estimativa da Central do caixa; nunca coordenada).
 const proprias=Array.isArray(L.proprias)?L.proprias:null;
 if(proprias&&comEntregas){
  const emRota=proprias.filter(x=>x.estado==='em_rota');
  out.itens.push(item('entregas-rota','Entregas','observado',emRota.length===1?'1 viagem própria em rota.':emRota.length+' viagens próprias em rota.',ORIGEM_CENTRAL,t,{destino:DESTINO.entregas}));
  const voltas=emRota.filter(x=>Number.isSafeInteger(x.volta)&&BASE_VOLTA[x.baseVolta]).sort((a,b)=>a.volta-b.volta);
  if(voltas.length)out.itens.push(item('entregas-volta','Entregas','estimativa','Próxima volta prevista às '+hhmm(voltas[0].volta)+' ('+BASE_VOLTA[voltas[0].baseVolta]+').',ORIGEM_CENTRAL,t,{limites:['Estimativa: o motoboy pode voltar antes ou depois.'],destino:DESTINO.entregas}));
  else if(emRota.length)out.itens.push(item('entregas-volta','Entregas','estimativa','Volta prevista indisponível para as viagens em rota.',ORIGEM_CENTRAL,t,{confiabilidade:'indisponivel',limites:[L.comVolta?'A Central não deu hora com base válida.':'A volta prevista não chegou da Central do caixa nesta leitura.']}));
  // Cruzamento Delivery × Entregas: só com as duas pontas observadas agora; lado a lado, sem causa.
  const esperando=Array.isArray(L.esperandoPreparo)?L.esperandoPreparo.length:0;
  if(esperando>0&&voltas.length)out.cruzamentos.push(item('delivery-entregas',['Delivery OS','Entregas'].join(' × '),'derivado',(esperando===1?'1 entregador esperando':esperando+' entregadores esperando')+' pedido em preparo; a próxima volta de motoboy da casa está prevista às '+hhmm(voltas[0].volta)+'.',ORIGEM_ASSISTENTE+' e '+ORIGEM_CENTRAL,t,{limites:['Lado a lado, sem relação de causa.','A volta é estimativa.'],destino:DESTINO.expedicao}));
 }
 const prontosParados=Array.isArray(L.prontosParados)?L.prontosParados.length:0;
 if(comDelivery&&prontosParados>0)out.itens.push(item('expedicao-prontos','Delivery OS','derivado',(prontosParados===1?'1 pedido pronto parado':prontosParados+' pedidos prontos parados')+' aguardando saída.',ORIGEM_ASSISTENTE,t,{destino:DESTINO.expedicao}));
 // Salão × produção compartilhada: os dois números lado a lado (a cozinha é a mesma); sem estimar efeito.
 // A contagem em preparo só vale com a lista de produção LIDA nesta leitura: lista não lida não é "zero em preparo".
 const sal=pan.salao,emPreparo=pan.producaoLida===true&&Array.isArray(pan.emPreparo)?pan.emPreparo.length:null;
 if(sal&&Number.isSafeInteger(sal.mesas)&&sal.mesas>0&&Number.isSafeInteger(emPreparo))out.cruzamentos.push(item('salao-producao','Salão × Delivery OS','observado','Salão com '+sal.mesas+(sal.mesas===1?' mesa':' mesas')+(Number.isSafeInteger(sal.pessoas)&&sal.pessoas>0?' e '+sal.pessoas+' pessoas':'')+' enquanto o delivery tem '+emPreparo+(emPreparo===1?' pedido':' pedidos')+' em preparo.',ORIGEM_OPERACAO,t,{limites:['Mesma cozinha; o efeito de um sobre o outro não é medido.'],...(comSalao?{destino:DESTINO.salao}:{})}));
 // Pedidos do dia (Gestor) ao lado da previsão do dia (itens): unidades diferentes, não se comparam.
 const gd=pan.gestorDia;
 if(gestao&&gd&&Number.isSafeInteger(gd.total))out.itens.push(item('pedidos-dia','Delivery OS','observado',(Number.isSafeInteger(gd.unificado)?'Pedidos do dia no Delivery: '+gd.unificado+(gd.completo?' (iFood pelo Gestor '+gd.total+', App '+gd.app+', Celular '+gd.celular+')':' (iFood pelo Gestor; App e Celular sem leitura agora)')+'.':'Pedidos do dia no Gestor: '+gd.total+(Number.isSafeInteger(gd.almoco)&&Number.isSafeInteger(gd.jantar)?' (almoço '+gd.almoco+', jantar '+gd.jantar+')':'')+'.'),ORIGEM_OPERACAO,t,{limites:prev?['A previsão conta itens; aqui são pedidos: não se comparam.']:[]}));
 return out;
}
