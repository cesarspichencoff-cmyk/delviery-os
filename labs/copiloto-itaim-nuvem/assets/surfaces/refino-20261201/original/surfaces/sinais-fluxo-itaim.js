import {agora as __agoraLeitura} from '../../../relogio-leitura.js';
/**
 * Sinais PASSIVOS de produção — não substituem confirmação física.
 * Nenhuma chamada de rede, botão ou estado "pronto" por item.
 */
const PRACAS = new Set(["combinados", "duplas", "enrolados", "cozinha_quentes", "enrolados_quentes"]);
const NOMES = {combinados:"Combinados",duplas:"Duplas",enrolados:"Enrolados",
  cozinha_quentes:"Cozinha Quentes",enrolados_quentes:"Sushi Quentes"};
const dataValida = (o,agora) => {
  const t=Date.parse(o?.gravado_em||"");
  return o?.disponivel===true && o.leitura_velha!==true && o.conferencia_ativa!==false &&
    Array.isArray(o.pedidos) && Array.isArray(o.previa_por_praca?.grupos) &&
    Number.isFinite(t) && agora>=t-60_000 && agora-t<=120_000;
};
const urgente = p => Number.isFinite(p?.preparo?.passou_min) && p.preparo.passou_min>0 ? 3 :
  Number.isFinite(p?.preparo?.faltam_min) && p.preparo.faltam_min<=5 ? 2 :
  p?.entregador?.situacao==="na loja" ? 1 : 0;
const passou=p=>Number.isFinite(p?.preparo?.passou_min)&&p.preparo.passou_min>0?p.preparo.passou_min:0;
const inteiro = n=>Number.isSafeInteger(n)&&n>0&&n<10000?n:0;

/**
 * Observa a janela compartilhada de até 30, computando demanda visível
 * por praça e a necessidade de conferência das comandas com 2+ praças.
 * Em nenhum momento afirma que um item foi concluído.
 */
export function sinaisDeFluxo(o,{chaves=[],posto="combinados",agora=__agoraLeitura()}={}) {
  if(!dataValida(o,agora))return {valido:false,motivo:"leitura_insuficiente"};
  const permitidos=new Set(chaves);
  if(!permitidos.size||permitidos.size>30)return {valido:false,motivo:"janela_invalida"};
  const pedidos=new Map(o.pedidos.filter(p=>p?.ativo===true&&p.etapa==="em preparo"&&permitidos.has(p.chave_gestor))
    .map(p=>[p.chave_gestor,p]));
  // Uma classificação não reconhecida pode esconder a praça de maior carga.
  // Preservar contagem parcial, mas NÃO publicar liderança definitiva.
  const pendentesNaJanela=(o.previa_por_praca.pendentes||[]).filter(i=>
    pedidos.has(i?.chave_gestor) && i.etapa==="em preparo");
  const coberturaCompleta=pendentesNaJanela.length===0;
  const estat=new Map(),envolvidas=new Map();
  for(const g of o.previa_por_praca.grupos) {
    if(!PRACAS.has(g.praca))continue;
    const st=estat.get(g.praca)||{id:g.praca,nome:NOMES[g.praca],unidades:0,
      pedidos:new Set(),urgentes:new Set(),atrasados:new Set()};
    for(const item of g.itens||[]) {
      const p=pedidos.get(item.chave_gestor);
      if(!p||item.etapa!=="em preparo")continue;
      const q=inteiro(item.quantidade);if(!q)continue;
      st.unidades+=q;st.pedidos.add(p.chave_gestor);
      if(urgente(p)>=2)st.urgentes.add(p.chave_gestor);
      if(passou(p)>0)st.atrasados.add(p.chave_gestor);
      if(!envolvidas.has(p.chave_gestor))envolvidas.set(p.chave_gestor,new Set());
      envolvidas.get(p.chave_gestor).add(g.praca);
    }
    estat.set(g.praca,st);
  }
  const listas=[...estat.values()].map(s=>({id:s.id,nome:s.nome,unidades:s.unidades,
    pedidos:s.pedidos.size,urgentes:s.urgentes.size,atrasados:s.atrasados.size}));
  const permitidas=posto==="enrolados"?new Set(["enrolados"]):new Set(["combinados","duplas"]);
  const local=listas.filter(x=>permitidas.has(x.id)&&x.pedidos>0)
    .sort((a,b)=>b.urgentes-a.urgentes||b.atrasados-a.atrasados||b.unidades-a.unidades||a.nome.localeCompare(b.nome,"pt-BR"));
  // "Mais pressionada" é comparação de demanda observada, NÃO tempo/capacidade real da praça.
  const maior=coberturaCompleta&&local.length&&local[0].urgentes>0?local[0]:null;
  const riscos=[...envolvidas.entries()].filter(([id,pracas])=>pracas.size>=2&&urgente(pedidos.get(id))>=2)
    .map(([id,pracas])=>({id,pracas:[...pracas].map(x=>NOMES[x]||x),
      urgencia:urgente(pedidos.get(id)),passou:passou(pedidos.get(id))}))
    .sort((a,b)=>b.urgencia-a.urgencia||b.passou-a.passou);
  return {valido:true,maior,pracas:listas,riscoComandas:riscos.slice(0,3),
    coberturaCompleta,pendentesNaJanela:pendentesNaJanela.length,
    pedidosObservados:pedidos.size,naoConfirmaConclusao:true};
}
