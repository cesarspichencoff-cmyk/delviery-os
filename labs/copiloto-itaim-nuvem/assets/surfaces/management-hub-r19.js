// Navigation only: no new source, permission, action or operational claim.
const href=q=>'#/copiloto?unidade=ITAIM&menu='+q;
const operation = [
 // Estação TATÁ (R7, 07/12): os módulos que já existem, num grupo só, para o monitor touch. Só navegação.
 // 08/12-v: Gerência, TVs e Etiquetas (TATÁ OS) e a Casa Tatá têm a entrada principal na TATÁ Central (/central); os
 // endereços antigos (menu=gestao, menu=tvs, menu=etiquetas) continuam abrindo o mesmo conteúdo.
 ['Estação TATÁ', [
  ['Agora · Foco do turno', href('agora')], ['Praças', href('pracas')], ['Montagem · sacolas e avisos', href('sacolas')], ['Impressões', href('imprimir')], ['TATÁ Central · Gestão, TATÁ OS e telas', '/central']
 ]],
 // 08/12 (homologação): o Salão saiu do Delivery OS; a entrada dele é o cartão Salão da TATÁ Central. O endereço antigo
 // (menu=salao) continua abrindo o mesmo conteúdo, só não aparece mais na navegação do Delivery OS.
 ['Atendimento', [
  ['Pedidos do delivery', href('delivery')], ['Prazos', href('atrasos')], ['Atendimento ao cliente · SAC', href('atendimento')]
 ]],
 // 08/12 (homologação, item 6): a bancada da Boqueta (menu=boqueta) é o painel de confirmações compartilhadas, desligado até
 // homologar; na nuvem abria vazio. A montagem usa a previsão de sacolas, o aviso confirmado e o Pronto, que estão em
 // menu=sacolas; menu=volumes era cópia exata de menu=sacolas. Os endereços antigos continuam abrindo o mesmo conteúdo.
 ['Preparo e montagem', [
  ['Produção · Salão e Delivery', href('preparo')], ['Acompanhamento de pedidos',href('imprimir')+'&consulta=pracas'], ['Composição do pedido', href('composicao')]
 ]],
 ['Saída e entrega', [
  ['Motoboys na loja', href('motoboys')], ['Expedição', href('rua')], ['Entregas em rota', '#/entregas?unidade=ITAIM']
 ]]
];
const tv = [['Telas por praça', [
 ['Combinados e Duplas', 'sushi-combinados'], ['Enrolados', 'sushi-enrolados'], ['Boqueta Quentes', 'boqueta-quentes'], ['Cozinha', 'cozinha-v112']
].map(([label, screen])=>[label, '#/copiloto?unidade=ITAIM&tela='+screen])]];
const management = [
 ['Planejamento e resultados', [['Previsão do turno',href('previsao')],['Resultados do salão',href('salao')+'&salao_view=resultados'],['Relatórios',href('relatorios')],['Histórico','/historico?refino=periodo'],['Impressão',href('imprimir')]]],
 ['Configurações', [['Usuários','/usuarios'],['Conexões e diagnóstico',href('fontes')],['Eventos e reservas','/eventos']]]
];
// Casa Tatá (R7, Q-034 de 06/12): as funcionalidades que JÁ existem, no sistema de origem e com o acesso de cada um.
// Nada é copiado, lido ou reimplementado aqui; só a passagem. Não é módulo do DeliveryOS (Q-004 segue aberta).
export const CASA_TATA=Object.freeze([
 ['Academia','https://tata-academia-jogo.vercel.app/','TATÁ Academia'],
 ['Escalas','https://lideres.tatasushi.tech/compliance/kpis/rh/escalas.html','Portal Líderes'],
 ['Comunicados','https://lideres.tatasushi.tech/compliance/kpis/rh/comunicacao.html','Portal Líderes'],
 ['Refeitório · cardápio da semana','https://lideres.tatasushi.tech/compliance/kpis/tatahouse/cardapio.html','Portal Líderes · Tatá House']
]);
const casa=['Casa Tatá',CASA_TATA.map(([l,u,o])=>[l,u,o])];
// Etiquetas (07/12, missão final): as funcionalidades OFICIAIS do TATÁ OS que estão no ar (P18), só a passagem, nas
// estações do Salão e do Delivery. Cadastro, modelos, validade, regra sanitária, impressão e rastreabilidade continuam
// no TATÁ OS, com o acesso de cada um; nada é copiado, lido, guardado ou impresso a partir daqui.
export const TATA_OS='https://tata-os-p10-production.vercel.app/';
export const ETIQUETAS_TATA_OS=Object.freeze([
 ['Etiquetas · operação real',TATA_OS,'TATÁ OS · recebimento e etiqueta, com o seu acesso'],
 ['Treinamento de etiquetas',TATA_OS+'training.html','TATÁ OS · sem efeito operacional'],
 ['Rastreabilidade · Raio-X',TATA_OS+'object-passport.html','TATÁ OS · consulta da etiqueta']
]);
const etiquetas=['Etiquetas · TATÁ OS',ETIQUETAS_TATA_OS.map(([l,u,o])=>[l,u,o])];
function section([title,links]){
 const ext=links.some(([,url])=>url.startsWith('https://'));
 return '<section class="management-group"'+(ext?' data-casa-tata':'')+'><h3>'+title+'</h3>'+(ext?'<p>Abre no sistema de origem, com o seu próprio acesso.</p>':'')+'<div class="management-links">'+links.map(([label,url,origem])=>url.startsWith('https://')?'<a href="'+url.replaceAll('&','&amp;')+'" target="_blank" rel="noopener noreferrer"><strong>'+label+'</strong><small>'+origem+'</small></a>':'<a href="'+url.replaceAll('&','&amp;')+'"><strong>'+label+'</strong></a>').join('')+'</div></section>';
}
export function managementHub(v=null,area='gestao'){
 const groups=area==='operacao'?operation:area==='etiquetas'?[etiquetas]:area==='tvs'?tv:[...management,casa];
 const title=area==='operacao'?'Operação':area==='etiquetas'?'Etiquetas':area==='tvs'?'TVs do restaurante':'Central de gestão';
 return '<section class="real-card management-hub" data-management-hub><h2>'+title+'</h2>'+(area==='gestao'?automationDetails(v):'')+groups.map(section).join('')+(area==='tvs'?'<details id="tvs-originais"><summary>Consultas completas e modo original</summary><div class="management-links">'+[['Combinados e Duplas','sushi-combinados'],['Enrolados','sushi-enrolados'],['Boqueta Quentes','boqueta-quentes'],['Cozinha','cozinha-v112']].map(([n,t])=>'<a href="#/copiloto?unidade=ITAIM&amp;tela='+t+'&amp;modo=original">'+n+'</a>').join('')+'</div></details>':'')+'</section>';
}
function actionStatus(v){const a=v?.action_status,t=v?.observed_at,valid=v?.unit==='ITAIM'&&v.demonstracao===false&&Number.isSafeInteger(t)&&a?.schema==='deliveryos-action-status@1'&&a.unit==='ITAIM'&&Number.isSafeInteger(a.observed_at)&&a.observed_at<=t&&t-a.observed_at<=90000&&[a.manual_ready,a.manual_notices,a.incertos].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=100000)&&[a.link_verified,a.automatic_ready,a.automatic_notice,a.requested_ready,a.requested_notice].every(x=>typeof x==='boolean');if(!valid)return '<section class="management-group"><h3>Automações iFood</h3><p>Estado atual indisponível. Consulte o Gestor antes de agir.</p></section>';const flag=(x)=>x?'Ligado':'Desligado';return '<section class="management-group"><h3>Automações iFood</h3><p>Testes individuais pelo chat. Automático geral desligado até validação.</p><div class="management-links"><div><strong>Vínculo</strong><p>'+(a.link_verified?'Registrado como verificado':'Não verificado')+'</p></div><div><strong>Prontos supervisionados</strong><p>'+a.manual_ready+' / 3</p></div><div><strong>Avisos na montagem</strong><p>'+a.manual_notices+' / 1</p></div><div><strong>Pronto automático</strong><p>'+flag(a.automatic_ready)+'</p></div><div><strong>Aviso automático</strong><p>'+flag(a.automatic_notice)+'</p></div><div><strong>Resultados incertos</strong><p>'+a.incertos+'</p></div></div><details id="testes-supervisionados"><summary>Como testar</summary><ol><li>Pronto: após conferir tudo, informe o código do pedido no chat (3 testes).</li><li>2+ sacolas: durante a montagem, confirme as sacolas e informe o código no chat (1 teste).</li></ol><p>Se o resultado for incerto, confira no Gestor antes de repetir.</p></details></section>'}

function automationDetails(v){
 const panel=actionStatus(v);
 return panel.replace('<section class="management-group"><h3>Automações iFood</h3>', '<details id="automacoes-ifood" class="management-group automation-details"><summary><h3>Automações iFood</h3></summary>').replace(/<\/section>$/, '</details>');
}
