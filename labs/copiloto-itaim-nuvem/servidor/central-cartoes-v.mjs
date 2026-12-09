// Revisão 08/12-v — TATÁ Central: os cartões do menu principal e quem vê cada um (missão de consolidação, César, 08/12).
// Só passagem: cada cartão abre o aplicativo de origem, no endereço que já existia, com o acesso que ele já exige.
// Nada aqui lê, copia, guarda ou recalcula dado de outro aplicativo. Mostrar um cartão NÃO concede acesso: o aplicativo
// de destino continua decidindo (a operação pelo servidor da n/o; TATÁ OS, Academia, Reservas e Portal Líderes pelo
// próprio login). O corte por perfil é feito aqui, no servidor, antes de a página sair.
// A conta Atendimento não entra aqui: o acesso dela é só a tela própria (comanda ↔ código iFood), e a Central a manda
// de volta para essa tela (central-v.mjs).
export const PERFIS=Object.freeze(['dono','gerencia','delivery','salao','sushi','bar']);
const TODOS=PERFIS,GESTAO=['dono','gerencia'];
const op=menu=>'/operacao-real#/copiloto?unidade=ITAIM&menu='+menu;
// Onde o Delivery OS abre para cada perfil (o mesmo destino que o login já dava, com a Gerência no Agora: a Gestão
// agora tem cartão próprio).
export const MENU_DO_PERFIL=Object.freeze({dono:'agora',gerencia:'agora',delivery:'delivery',salao:'agora',sushi:'agora',bar:'agora'});
export const TATA_OS='https://tata-os-p10-production.vercel.app/';
export const ACADEMIA='https://tata-academia-jogo.vercel.app/';
// 09/12-ad (Q-050): as reservas atuais do restaurante estão no Get In (a coleta do caixa lê este mesmo endereço). O app
// antigo do Dia dos Namorados (Supabase pausado) saiu do cartão. O Get In decide o acesso com o próprio login.
export const RESERVAS='https://operacional.getin.app/';
export const AVALIACOES='https://tata-avaliacoes.pages.dev/';
export const HOUSE='https://tata-house.github.io/';
// 09/12-af (missão Central): a Central não depende mais do TATÁ Plus (Portal Líderes): nenhum link, atalho ou dado dele.
// O cardápio do dia vem do TATÁ House (leitura pública do próprio House, só leitura); os avisos são próprios da Central.
export const SELECAO='https://www.tata-selecao.workers.dev/gestao/login';
// Q-045 (César, 09/12): Entregas pelo menu principal abre o console de verdade, não um resumo. O console mora só no
// computador do caixa (a 5195 escuta em 127.0.0.1; nada é exposto): o link só abre lá, em aba nova, sem Referer e sem
// código, token ou sessão no endereço. Quem entra é o próprio console, com o código de cada perfil (operador, motoboy,
// gerente, líder); o GPS e as permissões são os dele. De outro aparelho, o resumo da nuvem continua no mesmo cartão.
export const CONSOLE_ENTREGAS='http://127.0.0.1:5195/console/';
export const CENTRAL_ENTREGAS='http://127.0.0.1:5195/central/';
export const LOCAIS=Object.freeze([CONSOLE_ENTREGAS,CENTRAL_ENTREGAS]);

// [id, grupo, título, descrição, destino|null, perfis, sublinks[[rótulo, url, perfis?]], origem externa?]
export const CARTOES=Object.freeze([
 ['delivery-os','operacao','Delivery OS','Operação em tempo real: Agora, praças, pedidos, prazos, montagem, sacolas, impressões e SAC.',null,TODOS,[],false],
 ['entregas','operacao','Entregas','Console de Entregas: despacho, viagens, motoboys, mapa e GPS, com as funções do seu perfil.',CONSOLE_ENTREGAS,['dono','gerencia','delivery'],[['Central de acompanhamento',CENTRAL_ENTREGAS],['Resumo na nuvem · qualquer aparelho','/operacao-real#/entregas?unidade=ITAIM']],false],
 ['salao','operacao','Salão','Mesas, comandas, equipe e resultados do salão.',op('salao'),['dono','gerencia','salao'],[],false],
 ['tata-os','operacao','TATÁ OS','Recebimento, custódia, estoque, validade e etiquetas.',TATA_OS,TODOS,[['Treinamento de etiquetas',TATA_OS+'training.html'],['Rastreabilidade · Raio-X',TATA_OS+'object-passport.html']],true],
 ['caixa','operacao','TATÁ Caixa','Fechamento, borderô e Gerencial. Exclusivo do computador do caixa: não abre pela internet.',null,GESTAO,[],false],
 ['academia','operacao','TATÁ Academia','Treinamentos, produtos, perguntas, ranking e progresso, com a Kai.',ACADEMIA,TODOS,[],true],
 ['gestao','gestao','Gestão','Saúde do caixa, automações iFood, ações do dia e planejamento.',op('gestao'),GESTAO,[],false],
 ['previsoes','gestao','Previsões','Previsão do turno pelo motor preditivo, por canal e produto.',op('previsao'),GESTAO,[],false],
 ['reservas','gestao','Reservas','Get In, com a própria sessão. A contagem do dia (só números) aparece em Previsões; nome, mesa e telefone ficam no Get In.',RESERVAS,GESTAO,[],true],
 ['relatorios','gestao','Relatórios','Relatórios do turno e histórico por período.',op('relatorios'),GESTAO,[['Histórico','/historico?refino=periodo'],['Resultados do salão',op('salao')+'&salao_view=resultados']],false],
 ['avaliacoes','gestao','TATÁ Avaliação','Avaliações dos clientes publicadas por semana, por unidade e canal.',AVALIACOES,GESTAO,[['SAC do delivery',op('atendimento')]],true],
 ['selecao','gestao','TATÁ Seleção','Recrutamento: candidaturas, entrevistas e trajetória, com o login da Seleção.',SELECAO,GESTAO,[],true],
 ['avisos','gestao','Avisos','Escrever avisos da gerência e escolher em quais telas aparecem.','/central/avisos',GESTAO,[],false],
 ['usuarios','gestao','Usuários e acessos','Contas, perfis e módulos de cada pessoa.','/usuarios',['dono'],[],false],
 ['equipe','casa','Hoje na casa','Cardápio do dia do TATÁ House, avisos da gerência e escalas.','/central/casa',TODOS,[['TATÁ House',HOUSE]],false],
 ['estacoes','gestao','Estações e Telas','Monitores touch e painéis das praças, com QR Code e link de cada um.',op('tvs'),['dono'],[],false]
]);
export const GRUPOS=Object.freeze([['operacao','Aplicativos'],['casa','Hoje na casa'],['gestao','Gestão e inteligência']]);

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const externo=u=>u.startsWith('https://')||LOCAIS.includes(u);
const ancora=(url,conteudo,cls)=>'<a class="'+cls+'" href="'+esc(url)+'"'+(externo(url)?' target="_blank" rel="noopener noreferrer"':'')+'>'+conteudo+'</a>';
const NO_CAIXA='<small>Abre só no computador do caixa e pede o código do seu perfil.</small>';

/** Os cartões que o perfil vê, na ordem fixa. Perfil desconhecido: nenhum. */
export function cartoesDoPerfil(perfil){
 if(!PERFIS.includes(perfil))return [];
 return CARTOES.filter(c=>c[5].includes(perfil)).map(([id,grupo,titulo,texto,destino,,subs,ext])=>({id,grupo,titulo,texto,
  destino:id==='delivery-os'?op(MENU_DO_PERFIL[perfil]):destino,
  subs:subs.filter(s=>!s[2]||s[2].includes(perfil)).map(([r,u])=>[r,u]),externo:ext}));
}

function cartao(c){
 const sub=c.subs.length?'<span class="central-cartao__subs">'+c.subs.map(([r,u])=>ancora(u,esc(r),'central-sub')).join('')+'</span>':'';
 const origem=c.externo?'<small>Abre no sistema de origem, com o seu próprio acesso.</small>':LOCAIS.includes(c.destino)?NO_CAIXA:'';
 if(!c.destino)return '<article class="central-cartao central-cartao--local" data-cartao="'+c.id+'"><h3>'+esc(c.titulo)+'</h3><p>'+esc(c.texto)+'</p></article>';
 return '<article class="central-cartao" data-cartao="'+c.id+'">'+ancora(c.destino,'<h3>'+esc(c.titulo)+'</h3><p>'+esc(c.texto)+'</p>'+origem,'central-cartao__abrir')+sub+'</article>';
}

/** HTML dos grupos para o perfil (o que não é do perfil nunca sai do servidor). */
export function grupoHTML(perfil){
 const cs=cartoesDoPerfil(perfil);
 return GRUPOS.map(([g,nome])=>{const x=cs.filter(c=>c.grupo===g);return x.length?'<section class="central-grupo" data-grupo="'+g+'"><h2>'+nome+'</h2><div class="central-grade">'+x.map(cartao).join('')+'</div></section>':''}).join('');
}

/** Põe os cartões e o perfil na página. O modelo precisa ter exatamente um marcador e um body com data-perfil vazio. */
export function htmlCentral(modelo,perfil){
 if(!PERFIS.includes(perfil))throw new Error('PERFIL');
 if(modelo.split('<!--CARTOES-->').length!==2||modelo.split('data-perfil=""').length!==2)throw new Error('MODELO');
 return modelo.replace('data-perfil=""','data-perfil="'+perfil+'"').replace('<!--CARTOES-->',()=>grupoHTML(perfil));
}
