/**
 * Regras físicas do Itaim — referência operacional conservadora.
 * Canal de venda != posto; tarefa != SKU comercial; previsão != produção.
 * As listas de nomes são CANDIDATOS, nunca ficha técnica aprovada.
 */
export const MODELO_FLUXO_ITAIM = Object.freeze({
  versao:"fisico-itaim-20261123",
  cozinha:{id:"cozinha_quentes",recurso:"cozinha_compartilhada",canais:["delivery","salao"]},
  sushiQuentes:{id:"enrolados_quentes",recurso:"sushi_quentes_compartilhado",canais:["delivery","salao"]},
  sequenciaCandidata:["fritura_cozinha","finalizacao_sushi_quentes","boqueta_quentes"],
  unidadeDeVenda:"produto_comercial",
  unidadeDeCapacidade:"tarefa_fisica_sem_duracao_validada",
  prontoDeItemObservado:false,
  salaoObservadoPeloCopiloto:false
});
const nomeNormalizado = nome => String(nome||"").normalize("NFD")
  .replace(/[\u0300-\u036f]/g,"").toLowerCase()
  .replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
const candidatos=new Map([
  ["hot roll","Hot Roll"],
  ["hot roll salmao","Hot Roll"],
  ["hot roll com shimeji","Hot Roll"],
  ["hot roll tata","Hot TATÁ"],
  ["uramaki ebiten","Ebiten"],
  ["uramaki ebiten especial","Ebiten"],
  ["temaki ebiten","Ebiten"]
]);
/** Nome observado serve apenas para TRIAGEM, jamais libera ficha ou fritura automática. */
export function candidatoDeFritura(nome) {
  const chave=nomeNormalizado(nome);
  return candidatos.has(chave)?{
    familia:candidatos.get(chave),confianca:"candidato_por_nome",
    roteiroAprovado:false,precisaFicha:true
  }:null;
}
/**
 * Estado físico depende do momento:
 * almoço: Sushi/Enrolados e Cozinha recebem ambos os canais;
 * jantar: sushi frio pode se separar por canal, mas Cozinha e Sushi Quentes NÃO;
 * não inventa número de equipes nem separa Sushi Quentes por canal.
 */
export function recursosPorTurno(turno) {
  if(turno!=="almoco"&&turno!=="jantar")return null;
  return {
    turno,
    cozinha:MODELO_FLUXO_ITAIM.cozinha,
    sushiQuentes:MODELO_FLUXO_ITAIM.sushiQuentes,
    sushiFrio:turno==="almoco"?"sushi_canais_compartilhados":"sushi_canais_separados_quando_confirmado",
    etapasDuplicamVendas:false,
    cargaSalaoReal:MODELO_FLUXO_ITAIM.salaoObservadoPeloCopiloto?"observada":"desconhecida"
  };
}
/** Apenas itens na PRACA SUSHI QUENTES entram na lista de candidatos.
 * Nunca somar entrada na Cozinha a este subtotal comercial.
 */
export function resumoCandidatosSushiQuentes(grupos,pedidos) {
  const grupo=(grupos||[]).find(g=>g.praca==="enrolados_quentes");
  const ativos=pedidos instanceof Map?pedidos:new Map();
  const familias=new Map();
  let naoClassificados=0;
  for(const i of grupo?.itens||[]) {
    if(i?.etapa!=="em preparo"||!ativos.has(i.chave_gestor))continue;
    const qtd=Number.isSafeInteger(i.quantidade)&&i.quantidade>0&&i.quantidade<10000?i.quantidade:0;
    if(!qtd)continue;
    const familia=candidatoDeFritura(i.produto);
    if(!familia) {naoClassificados+=qtd;continue}
    const atual=familias.get(familia.familia)||{nome:familia.familia,quantidadeComercial:0,pedidos:new Set()};
    atual.quantidadeComercial+=qtd;
    atual.pedidos.add(i.chave_gestor);
    familias.set(familia.familia,atual);
  }
  return {candidatos:[...familias.values()].map(x=>({nome:x.nome,quantidadeComercial:x.quantidadeComercial,pedidos:x.pedidos.size})),
    outrosNaPraca:naoClassificados,base:"apenas_delivery_observado_sushi_quentes",
    roteiroFisicoAprovado:false,
    naoIncluirSalaoSemComanda:true,
    naoSomarCozinhaComoVenda:true};
}
