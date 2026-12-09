// Manual operacional TATÁ Itaim (sem nenhum segredo). Uso: node gerar-manual.mjs  → MANUAL_OPERACIONAL_TATA_ITAIM.pdf
// Segredos (códigos, e-mails de login, links das TVs) ficam só no arquivo privado, fora do Git.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';import {pathToFileURL,fileURLToPath} from 'node:url';
const aqui=path.dirname(fileURLToPath(import.meta.url));
const qrTmp=path.join(os.tmpdir(),'qr-local-'+process.pid+'.mjs');fs.copyFileSync(path.join(aqui,'..','assets','qr-local.js'),qrTmp);
const {qrMatriz}=await import(pathToFileURL(qrTmp).href);fs.rmSync(qrTmp,{force:true});
const STATUS=JSON.parse(fs.readFileSync(path.join(aqui,'status.json'),'utf8'));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const qr=(t,px=118)=>{const m=qrMatriz(t),n=m.size+8;let r='';for(let y=0;y<m.size;y++)for(let x=0;x<m.size;x++)if(m.dark(y,x))r+=`M${x+4} ${y+4}h1v1h-1z`;return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${r}"/></svg>`};
const APP='https://tata-delivery-os.tata-selecao.workers.dev',OP=APP+'/operacao-real#/copiloto?unidade=ITAIM&menu=',TOUCH_SALAO=OP+'salao&estacao=touch-salao',TOUCH_DELIVERY=OP+'delivery&estacao=touch-delivery',RIDER='https://tata-entregas-itaim.tata-selecao.workers.dev/rider-mobile/';
const c=s=>`<code>${esc(s)}</code>`;
const linha=(...t)=>'<tr>'+t.map(x=>`<td>${x}</td>`).join('')+'</tr>';

const css=`@page{size:A4;margin:13mm 14mm}body{font:10.5pt/1.42 "Segoe UI",system-ui,Arial;color:#111}h1{font-size:20pt;margin:0}h2{font-size:13.5pt;margin:20px 0 6px;padding-bottom:3px;border-bottom:2px solid #111;page-break-after:avoid}h3{font-size:11pt;margin:12px 0 4px;page-break-after:avoid}table{border-collapse:collapse;width:100%;margin:4px 0 8px}td,th{border:1px solid #aaa;padding:4px 6px;vertical-align:top;text-align:left}th{background:#eee}tr{page-break-inside:avoid}code{font:9pt Consolas,monospace;word-break:break-all;background:#f2f2f2;padding:0 3px}.ok{color:#075}.pend{color:#a40;font-weight:600}.no{color:#b00;font-weight:600}.box{border:2px solid #111;padding:8px 10px;margin:8px 0}.qrs{display:flex;gap:18px;margin:6px 0}.qrs div{text-align:center;font-size:9pt}ol,ul{margin:4px 0 6px;padding-left:20px}li{margin:2px 0}small{color:#444}`;
let h=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Manual operacional TATÁ Itaim</title><style>${css}</style><body>
<h1>TATÁ Itaim — manual operacional do DeliveryOS</h1>
<small>Versão de ${esc(STATUS.data)}. Endereços conferidos em ${esc(STATUS.conferido)}. Este manual não tem senha, código nem link de TV: esses ficam no arquivo privado do César (<b>ACESSOS_PRIVADOS_TATA_ITAIM.pdf</b>).</small>
<div class="box"><b>Em uma frase:</b> a equipe trabalha como sempre no Gestor de Pedidos e no Teknisa; o DeliveryOS lê, organiza e mostra.
${esc(STATUS.automacoes_resumo)} Cada setor entra no DeliveryOS com a própria conta, aprovada pelo César. Entregas fica no caixa; as TVs de produção abrem por link; o motoboy usa o app do aparelho vinculado.</div>
<div class="box"><b>TATÁ Central — ${esc(STATUS.tata_central_estado)}</b> Depois do login, o DeliveryOS abre a <b>TATÁ Central</b> (${c(APP+'/central')}): um cartão para cada aplicativo liberado para a pessoa. O perfil dá o padrão e o César ajusta por pessoa em <b>Usuários e acessos</b> (${c(APP+'/central/usuarios')}). Em <b>Operação</b>: Delivery OS, Entregas, Salão, TATÁ OS, TATÁ Caixa e Academia. Em <b>Gestão e inteligência</b> (padrão: César, Binho e Cinthia): Gestão, Previsões, Reservas, Relatórios, Avaliações, Equipe e Estações e Telas. Nos módulos do DeliveryOS, tirar o módulo tira também o acesso, inclusive pelo endereço direto. Ver um cartão não dá acesso aos apps de fora: TATÁ OS, Academia, Reservas, Avaliações, Portal Líderes e TATÁ House continuam pedindo o próprio login, e esconder o cartão deles não tira o acesso (a página diz onde administrar cada um). O <b>TATÁ Caixa</b> não tem link: só abre no computador do caixa. O cartão <b>Entregas</b> abre o console completo (despacho, viagens, motoboys, mapa e GPS) só no computador do caixa, numa aba nova, e o console pede o código do seu perfil: o cartão não dá acesso. Em outro aparelho, use o resumo da nuvem, no mesmo cartão. No alto, a Kai resume a operação: a atenção principal e o que fazer, e logo abaixo até três outros pontos, cada um tocável. Cada frase diz a origem (Agora, Estimativa, Previsão), e as fontes da leitura ficam em <b>Como a Tatá sabe</b>; sem leitura atual, ela não afirma nada. A conta <b>Atendimento</b> continua abrindo a tela dela. Aparelho em modo estação touch segue direto para a estação. Todos os links, QR Codes e atalhos antigos abrem o mesmo lugar de antes. Não confundir com a <b>Central de acompanhamento</b> (o mapa das viagens no Entregas, só no caixa).</div>
<div class="box"><b>Códigos do Entregas trocados em ${esc(STATUS.codigos_trocados_em)}.</b> Os quatro códigos (Atendimento/Operador, Filho, Gerente e Líder) mudaram por segurança; as permissões de cada um continuam as mesmas. Os códigos antigos não entram mais. Quem estava com o Entregas aberto toca <b>Sair</b> e entra com o código novo; o Filho faz o mesmo no app dos motoboys. Os códigos novos estão só no arquivo privado do César; o arquivo de códigos que existia no caixa foi esvaziado.</div>

<h2>1. Endereços (conferidos)</h2>
<table><tr><th>O quê</th><th>Endereço</th><th>Quem abre</th><th>Conferido</th></tr>
${linha('<b>DeliveryOS</b> (entrada, login, primeiro acesso)',c(APP),'Todos; depois do login abre a TATÁ Central (a Atendimento abre a tela dela)','<span class=ok>200</span>')}
${linha('<b>TATÁ Central</b> (menu principal)',c(APP+'/central'),'Contas ativas; cada perfil vê os seus cartões','<span class=ok>'+esc(STATUS.tata_central_conferido)+'</span>')}
${linha('Pedir acesso',c(APP+'/acesso'),'Quem já confirmou o e-mail e ainda não tem conta','<span class=ok>exige login</span>')}
${linha('Aprovar acessos',c(APP+'/usuarios'),'Só o César','<span class=ok>401 sem login</span>')}
${linha('Usuários e acessos (criar, aprovar, perfil, módulos por pessoa, desativar, encerrar sessões, histórico)',c(APP+'/central/usuarios'),'Só o César','<span class=ok>'+esc(STATUS.usuarios_acessos_conferido??'—')+'</span>')}
${linha('Salão (hub do Salão)',c(OP+'salao'),'Contas ativas (link do monitor do Salão)','<span class=ok>exige login</span>')}
${linha('Agora (Sushi, Bar)',c(OP+'agora'),'Contas ativas','idem')}
${linha('Operação / Estação TATÁ',c(OP+'operacao'),'Contas ativas','idem')}
${linha('Delivery',c(OP+'delivery'),'Contas ativas (Delivery abre aqui)','idem')}
${linha('Gestão',c(OP+'gestao'),'César, Binho, Cinthia','idem')}
${linha('Etiquetas (atalho)',c(OP+'etiquetas'),'Contas ativas','idem')}
${linha('<b>Estações e Telas</b> (QR, link e Copiar dos 7 equipamentos)','Gestão → Estações e Telas ('+c(OP+'gestao')+')','Gerência; os links das TVs, só o César','idem')}
${linha('<b>Touch Salão</b> (estação interativa)',c(TOUCH_SALAO),'Conta coletiva <b>Salão</b>','idem')}
${linha('<b>Touch Delivery</b> (estação interativa)',c(TOUCH_DELIVERY),'Conta coletiva <b>Delivery</b> (não a Atendimento)','idem')}
${linha('Entregas em rota (nuvem)',c(APP+'/operacao-real#/entregas?unidade=ITAIM'),'Contas ativas','idem')}
${linha('<b>Entregas</b> e <b>Console do Líder</b>','Atalho <b>Entregas</b> no caixa ('+c('http://127.0.0.1:5195/console/')+')','Operador, Líder, Gerente (cada um com o seu código)','<span class=ok>200 no caixa; 4 perfis entram</span>')}
${linha('<b>Central de acompanhamento</b> (mapa das viagens)','Link <b>Central no mapa</b> no Entregas ('+c('http://127.0.0.1:5195/central/')+')','Operador, Líder, Gerente (o mesmo código do Entregas); motoboy não','<span class="'+(STATUS.central_ok?'ok':'pend')+'">'+esc(STATUS.central_estado)+'</span>')}
${linha('<b>Copiloto do caixa</b> (Agora, impressões, sacolas)',c('http://127.0.0.1:5397/'),'Equipe no caixa','<span class=ok>no ar no caixa</span>')}
${linha('<b>SAC do caixa</b>',c('http://127.0.0.1:5397/sac'),'Equipe no caixa','<span class=ok>200</span>')}
${linha('<b>Aplicativo dos motoboys</b>',c(RIDER),'Motoboy, aparelho vinculado','<span class=ok>200</span>')}
${linha('<b>Sushi 1, Sushi 2, Sushi 3, Cozinha, Painel dos motoboys</b>',c(APP+'/tv#t=')+' + código de cada TV (arquivo privado)','A própria TV, sem login','<span class=ok>5/5 códigos válidos</span>')}
${linha('Academia',c('https://tata-academia-jogo.vercel.app/'),'Equipe (acesso próprio)','<span class=ok>200</span>')}
${linha('Escalas',c('https://lideres.tatasushi.tech/compliance/kpis/rh/escalas.html'),'Portal Líderes (acesso próprio)','<span class=ok>200</span>')}
${linha('Comunicados',c('https://lideres.tatasushi.tech/compliance/kpis/rh/comunicacao.html'),'Portal Líderes','<span class=ok>200</span>')}
${linha('Refeitório',c('https://lideres.tatasushi.tech/compliance/kpis/tatahouse/cardapio.html'),'Portal Líderes','<span class=ok>200</span>')}
${linha('Etiquetas — TATÁ OS oficial',c('https://tata-os-p10-production.vercel.app/'),'Equipe','<span class=ok>200</span>')}
</table>
${STATUS.nota_caixa?'<p class="box"><b>Atenção:</b> '+esc(STATUS.nota_caixa)+'</p>':''}
<small>TATÁ OS, Academia, Reservas, Avaliações, Escalas, Comunicados, Refeitório e TATÁ House estão na TATÁ Central (os de gestão, só para César, Binho e Cinthia). Cada um pede o próprio acesso; nenhum dado deles entra no DeliveryOS. No menu de cima do DeliveryOS ficam Central, Agora e Operação; Gestão, TVs e Etiquetas entram pela Central, e os endereços antigos continuam abrindo.</small>
<div class="qrs"><div>${qr(APP)}<br>DeliveryOS</div><div>${qr(TOUCH_SALAO)}<br>Touch Salão</div><div>${qr(TOUCH_DELIVERY)}<br>Touch Delivery</div><div>${qr(RIDER)}<br>App dos motoboys</div><div>${qr('https://tata-os-p10-production.vercel.app/')}<br>TATÁ OS (etiquetas)</div><div>${qr('https://tata-academia-jogo.vercel.app/')}<br>Academia</div></div>

<h2>2. Acessos por setor</h2>
<p>Cada perfil tem <b>um</b> e-mail (pessoal, ou o do setor para a estação coletiva). O usuário de cada um, quando a conta já está ativa, está no arquivo privado. Contas de setor e da gerência ficam conectadas até 7 dias no mesmo aparelho; quem não tem conta ativa fica no máximo 1 hora e só vê a tela de pedir acesso.</p>
<table><tr><th>Setor / perfil</th><th>Link</th><th>Como entra</th><th>Pode</th><th>Não pode</th><th>Situação (${esc(STATUS.conferido_contas)})</th></tr>
${linha('<b>César</b> (gerência, dono)',c(APP),'E-mail e senha pessoais','Tudo; <b>aprova acessos</b> em '+c('/usuarios')+'; Estações e Telas com os links e QR das TVs; Entregas como Gerente','—','<span class=ok>ativa</span>')}
${linha('<b>Binho, Cinthia</b> (gerência individual)',c(OP+'gestao'),'Conta pessoal (pedir “Binho · Gerência” / “Cinthia · Gerência”)','Operação real em leitura + Gestão (histórico, ações do dia); <b>aviso de sacolas</b> pelo canal','Aprovar acessos, links das TVs, Pronto pelo canal (é no Gestor)','<span class=pend>'+esc(STATUS.contas.binho)+' / '+esc(STATUS.contas.cinthia)+'</span>')}
${linha('<b>Salão</b> (estação coletiva)',c(OP+'salao'),'Conta do setor (pedir “Salão”)','Operação real em leitura, hub do Salão','Gestão, aprovar, TVs, ações','<span class=pend>'+esc(STATUS.contas.salao)+'</span>')}
${linha('<b>Sushi</b> (estação coletiva)',c(OP+'agora'),'Conta do setor (pedir “Sushi”)','Operação real em leitura; TVs do Sushi pelo link','Gestão, aprovar, TVs, ações','<span class=pend>'+esc(STATUS.contas.sushi)+'</span>')}
${linha('<b>Bar</b> (estação coletiva)',c(OP+'agora'),'Conta do setor (pedir “Bar”)','Operação real em leitura','Gestão, aprovar, TVs, ações','<span class=pend>'+esc(STATUS.contas.bar)+'</span>')}
${linha('<b>Delivery</b> (estação coletiva)',c(OP+'delivery'),'Conta do setor (pedir “Delivery”)','Operação real em leitura, Delivery, ações do dia; <b>aviso de sacolas</b> pelo canal (“Conferi N sacolas”)','Gestão, aprovar, TVs, Pronto pelo canal (é no Gestor)','<span class=pend>'+esc(STATUS.contas.delivery)+'</span>')}
${linha('<b>Atendimento</b> (estação do Delivery)',c(APP),'Conta Atendimento (existente)','Tela Atendimento: comanda ↔ código iFood','O resto do DeliveryOS. <b>Não</b> é a conta do Touch Delivery','<span class=ok>ativa</span>')}
${linha('<b>Líder do Delivery</b>','Entregas no caixa','Código “Líder” (arquivo privado)','Despachar, acompanhar, <b>encerrar viagem com motivo</b>','—','<span class=ok>ativo</span>')}
${linha('<b>Gerente da loja</b>','Entregas no caixa','Código “Gerente”','Igual ao Líder','—','<span class=ok>ativo</span>')}
${linha('<b>Operadores</b>','Entregas, Copiloto e SAC no caixa','Código “Atendimento” (o de Operador)','Despachar e acompanhar; Pronto e aviso pelo gesto; SAC','Encerrar viagem','<span class=ok>ativo</span>')}
${linha('<b>Motoboys</b>',c(RIDER),'Aparelho vinculado (sem senha)','Saída, entrega, retorno; GPS só em viagem','—','<span class=ok>ativo</span>')}
${linha('TVs (Sushi 1-3, Cozinha, Motoboys)','Link de cada TV (arquivo privado)','Uma vez, sem login','Só ver','—','<span class=ok>5/5</span>')}
</table>
<h3>Como uma pessoa ou um setor ganha acesso (e só o César libera)</h3><ol>
<li>Abre ${c(APP)}, toca <b>Primeiro acesso</b>, usa o próprio e-mail (ou o do setor) e uma senha de 12 ou mais caracteres.</li>
<li>Confirma o e-mail pelo link que chega na caixa de entrada.</li>
<li>Entra com e-mail e senha. Aparece só <b>Solicitar acesso</b>: escolhe o perfil (Salão, Sushi, Bar, Delivery, Binho · Gerência, Cinthia · Gerência) e envia.</li>
<li><b>César</b> abre ${c(APP+'/usuarios')} ou <b>Usuários e acessos</b> na Central, confere o e-mail e toca <b>Aprovar</b> (ou Recusar). Pela Central, o César também pode criar a conta direto (nome curto, perfil e e-mail). Só a conta do César aprova; isso é regra do banco, não da tela.</li>
<li>A pessoa sai e entra de novo: abre a TATÁ Central com os cartões do setor; o cartão <b>Delivery OS</b> abre no menu do setor.</li></ol>
<p><b>Aviso de sacolas pelas contas da equipe</b> (desde a revisão 07/12-p): com a conta <b>Delivery</b> ativa, ou a de <b>Binho</b> ou <b>Cinthia</b>, o toque <b>Conferi N sacolas</b> (2 a 9) na ficha do pedido manda o aviso ao cliente pelo mesmo canal do caixa que o César usa: o caixa revalida o pedido e não repete aviso já enviado. O <b>Pronto</b> continua no Gestor: nessas contas a ficha não oferece o botão e diz isso. Impressões são do navegador e funcionam em qualquer conta ativa. O ícone de imprimir da praça abre o diálogo do navegador: no computador do caixa a impressora oferecida é a <b>CAIXA</b>; para sair na praça, escolha a impressora dela (COZINHA, BAR, BALCAOSUSHI, DELIVERY SUSHI). Um toque imprime um bilhete só, o da praça tocada. Em <b>Imprimir relatórios</b>, cada prévia imprime uma vez: para outra cópia, gere a prévia de novo. Se a leitura estiver parada ou a produção não estiver confirmada, a tela diz por que não imprimiu: use a comanda física. Salão, Sushi e Bar não têm ação no iFood.</p>
<small>Senhas: o DeliveryOS não guarda nenhuma. Esqueceu: ${c(APP+'/recuperar-senha')}. Perfil já ocupado não pode ser pedido de novo; a conta coletiva da Gerência é bloqueada por desenho.</small>

<h2>3. O que cada um faz no turno</h2>
<h3>Operador / caixa</h3><ol>
<li><b>Pronto:</b> marque Pronto no Gestor de Pedidos, como sempre. O DeliveryOS lê esse clique. Não marque de novo em outra tela.</li>
<li><b>Aviso de sacolas:</b> quando quiser avisar, use o gesto de um toque no Copiloto (painel no Agora ou em Praças; também “pronto 1234” digitado ou falado preenche o painel). A quantidade vem preenchida como <b>prevista</b> (2 a 9). Confira e envie. Há 6 segundos para cancelar.</li>
<li>Na tela, <b>prevista</b>, <b>conferida</b> e <b>aviso enviado</b> aparecem separadas. Prevista não é conferida.</li>
<li><b>Impressões:</b> as sete opções e os ícones de bolha do Agora continuam iguais.</li>
<li><b>SAC:</b> cada conversa mostra a situação do pedido no Gestor. “Pedido não identificado” = sem pedido único; confira no Gestor. “Leitura parcial” = a lista do Gestor não foi lida até o fim; role a lista.</li>
<li><b>Entregas:</b> despache e acompanhe pelo atalho Entregas com o código de Operador.</li></ol>
<h3>Líder do Delivery e Gerente</h3><ul>
<li>Entram no Entregas com o próprio código. Só eles veem <b>Encerrar viagem</b>, sempre com motivo; o nome do perfil fica gravado na linha do tempo.</li>
<li>Encerramento administrativo <b>não</b> confirma entrega: a tela diz isso. Use só quando a viagem de fato acabou e o app não fechou.</li></ul>
<h3>Central de acompanhamento (Gerência e Expedição)</h3><ul>
<li>No Entregas, toque <b>Central no mapa</b> (ou abra ${c('http://127.0.0.1:5195/central/')} no caixa, já com o código). À esquerda, quem está na rua; no mapa, a loja, os destinos numerados e a rota pelas ruas.</li>
<li>Toque um motoboy para ver a viagem inteira: há quanto tempo está na rua, próximas entregas com horário previsto, volta prevista à TATÁ, distância que falta, última atualização e atrasos. Toque de novo, no ×, ou Esc para fechar. O mapa se atualiza sozinho a cada 8 s sem mudar o zoom nem a posição que você escolheu.</li>
<li><b>Como ler:</b> linha cheia escura = trajeto percorrido (GPS real); tracejado verde = caminho previsto pelas ruas; tracejado cinza = <b>sem sinal — não é parada</b>; losango = parada observada (2 min ou mais no mesmo lugar, com sinal). “Passou do previsto” = o plano de saída já venceu e não há posição para recalcular; a central não inventa hora.</li>
<li><b>Sequência sugerida:</b> quando outra ordem economiza 2 min ou mais, a central mostra. É só sugestão; a decisão é da equipe. Os tempos são do motor de rotas, sem trânsito ao vivo; depois de 5 viagens reais em cada recorte (região, horário, número de entregas) passam a ser ajustados pelo que de fato aconteceu.</li>
<li><b>GPS:</b> ${esc(STATUS.gps_estado)}</li>
<li><b>Privacidade:</b> só Gerência e Expedição abrem a central; o painel dos motoboys na TV continua só informativo, sem endereço nem trajeto. Encerrada a viagem, ficam só tempo, distância e desempenho, sem coordenada, endereço, cliente ou nome.</li></ul>
<h3>Motoboy</h3><ul><li>Abre o app no aparelho vinculado e segue o fluxo: saída, entrega, retorno. ${esc(STATUS.gps_motoboy)}</li>
<li>Aparelho novo ou trocado: o app mostra “ID deste aparelho” e “Código de vínculo”. Mande os dois ao César; o vínculo é um ato administrativo no caixa.</li></ul>
<h3>Produção (Sushi, Cozinha)</h3><ul><li>As TVs só mostram. Ninguém toca nelas no turno. Tela com aviso de código: chame a gerência (§4).</li></ul>
<h3>Assistente Tatá, com a Kai (todos os setores)</h3><ul><li><b>Quem é:</b> a Kai, a tartaruga da TATÁ Academia, agora é o rosto do Assistente. Ela fica no topo, ao lado de Conta, e muda de expressão com a operação: tranquila quando nada pede intervenção; concentrada quando algo merece atenção; com o painel aberto, pensativa enquanto confere uma leitura que mudou o quadro e confiante quando há algo a fazer; feliz uma vez quando um problema sai da tela. Sem leitura, ela fica apagada e parada. Com “reduzir movimento” ligado no aparelho, ela não se mexe.</li><li><b>Avisos:</b> o balão de sempre, no canto da tela, não mudou. Pedido em preparo pode avisar. Quando o Pronto chega (pelo Gestor ou pelo iFood), o aviso de preparo some na mesma atualização. Despachado não volta a avisar preparo; concluído ou cancelado encerra tudo daquele pedido. Três ou mais pedidos atrasados viram um aviso só.</li><li><b>Perguntar:</b> toque na Kai. O painel abre pela direita com o resumo da operação primeiro (o que está acontecendo e o que fazer), depois os números do momento e a resposta para “O que merece minha atenção agora?”. As perguntas sugeridas mudam com a operação: com atraso aparecem prioridade e praça; com entregador esperando aparece motoboys. Em “Todas as perguntas” ficam as outras: maior problema, onde perdemos tempo, praça que precisa de ajuda, pedidos a priorizar, motoboys, o que antecipar, comparação com o habitual, o que mudou, dando conta da entrada, por que atrasa e montagem. Também dá para escrever do seu jeito (“vamos precisar de mais motoboys?”); a Tatá mostra qual pergunta entendeu. Esc ou Fechar fecha.</li><li><b>Como ler a resposta:</b> <b>Agora</b> = visto nesta leitura · <b>Estimativa</b> = pelo ritmo medido hoje ou pela Central de Entregas (volta prevista) · <b>Previsão</b> (borda tracejada) = modelo ou histórico, não é fato · <b>Fazer</b> = sugestão · <b>Limite</b> = o que o sistema não sabe. Atraso de produção (pedido ainda em preparo) e de expedição (pronto parado sem entregador) aparecem separados. Quando nada pede intervenção, ela diz isso e para. Sem leitura atual, ela não afirma nada; nunca diz “tudo bem”.</li><li><b>Por setor:</b> a Produção (Sushi, Cozinha) vê o que depende dela, inclusive entregador esperando pedido ainda em preparo; o Salão vê a produção e as mesas abertas; Delivery e Gerência veem também prontos parados, entregadores em rota e o ritmo de entrada e saída.</li><li><b>O que ela ainda não sabe:</b> comparar com o mesmo dia da semana (o histórico começou em 06/12 e junta os dias do mesmo turno); quem está no turno e quando cada motoboy volta: com o GPS de viagem ligado (desde 08/12), a volta prevista fica na Central do caixa, porque a ponte não lê a Central para a leitura não entrar na auditoria de rota em nome de uma pessoa; com o GPS desligado, a Central manda só quantos motoboys da casa estão cadastrados e a volta prevista pelo plano de saída, sem posição; como a Central não registra presença, quem não está em viagem não é, só por isso, motoboy livre; “o que mudou” só conta o que esta tela viu desde que foi aberta. O Assistente não usa nem envia a posição dos motoboys.</li><li>O histórico cresce sozinho pela ponte do caixa, sem tela aberta. As médias são reais; sem dado, a tela diz que não há dado. A decisão é sempre de quem está na operação.</li></ul>
<h3>Etiquetas</h3><ul><li>O atalho abre o TATÁ OS oficial. A impressão física depende do agente de impressão do TATÁ OS, que está desligado; a impressão sanitária não foi ativada.</li></ul>

<h2>4. Equipamentos</h2>
<h3>Monitor touch ligado ao caixa (Delivery)</h3><ol>
<li>No navegador do caixa, abra o <b>Copiloto</b> em ${c('http://127.0.0.1:5397/')} e deixe em tela cheia (F11). É onde ficam Agora, impressões, bolhas, Pronto e aviso.</li>
<li>Abra o atalho <b>Entregas</b> em outra janela e entre com o código de Operador.</li>
<li>SAC: ${c('http://127.0.0.1:5397/sac')}. Esses três endereços só abrem no próprio caixa.</li></ol>
<h3>Estações interativas: Touch Salão e Touch Delivery (monitor touch 4:3, 1024 × 768)</h3>
<p>Abrem a estação completa do setor (Agora, Operação, Etiquetas e o menu do setor), com botões e menu maiores para o toque. Os links e QR Codes estão na <b>Gestão → Estações e Telas</b>, com o botão <b>Copiar link</b> (o monitor pode não ter câmera). O link não leva senha nem código: quem entra é a conta coletiva do setor, aprovada pelo César, com as permissões de sempre. O QR não dá acesso de gerência.</p><ol>
<li>No monitor, abra o Chrome e cole o link copiado na Gestão (ou leia o QR no celular e abra o mesmo link no monitor). Touch Salão: ${c(TOUCH_SALAO)}. Touch Delivery: ${c(TOUCH_DELIVERY)}.</li>
<li>Entre com a conta coletiva do setor: <b>Salão</b> no Touch Salão; <b>Delivery</b> no Touch Delivery (nunca a Atendimento, nunca uma conta pessoal). Fica conectado até 7 dias no mesmo aparelho, como as outras contas de setor.</li>
<li>Confira, no alto, “<b>Estação touch ligada</b>”. Se não aparecer (o login às vezes volta para a tela inicial), toque <b>Conta → Ligar modo estação touch</b>. A escolha fica guardada no monitor; para voltar ao normal, <b>Conta → Desligar modo estação touch</b>.</li>
<li>Atalho na tela inicial: no Chrome, <b>⋮ → Transmitir, salvar e compartilhar → Criar atalho</b>, marque <b>Abrir como janela</b>. O atalho abre o menu do setor da conta.</li>
<li>Com o modo ligado, a página pede ao Chrome para manter a tela acesa e continua se atualizando sozinha, sem piscar. Se o monitor ainda apagar, ajuste a energia do Windows para não desligar a tela.</li></ol>
<ul><li>Nunca use a conta pessoal do César num monitor coletivo: ela dá poder de gerência (aprovar acessos, ver códigos das TVs) a quem estiver na frente.</li>
<li>Sushi e Bar: conta do setor, ${c(OP+'agora')}.</li></ul>
<h3>Quatro Smart TVs da produção e painel dos motoboys</h3><ol>
<li>Na TV, abra o navegador.</li>
<li>Digite o link da TV (arquivo privado) <b>ou</b> leia o QR do arquivo privado no celular e abra o mesmo link na TV. Um link por TV: Sushi 1 (Combinados + Duplas), Sushi 2 (Enrolados), Sushi 3 (Sushi Quentes), Cozinha 1, Painel dos motoboys.</li>
<li>Deixe em tela cheia. O código fica guardado na TV; não precisa repetir, nem fazer login.</li>
<li>TV trocada, aviso de código ou link perdido: o César abre <b>Gestão → Estações e Telas → Mostrar links e QR Codes das TVs</b>, toca <b>Copiar link</b> (ou lê o QR) e reabre o link na TV. Os links somem da tela em 10 min.</li></ol>

<h2>5. Automações: exatamente como funcionam</h2>
<table><tr><th></th><th>Pronto</th><th>Aviso de sacolas</th></tr>
${linha('<b>O que aciona</b>','O clique de Pronto que a equipe já dá no Gestor (medido: 233 de 240 pedidos em 07/12). O DeliveryOS lê esse evento.','O gesto de um toque do operador no Copiloto, na hora que ele escolher (antes, durante ou depois da expedição).')}
${linha('<b>Sai sozinho?</b>',esc(STATUS.pronto_sozinho),esc(STATUS.aviso_sozinho))}
${linha('<b>Gesto no Copiloto</b>','Opcional: “pronto 1234” faz o robô clicar o Pronto do próprio Gestor, conferindo antes a loja e o pedido; 6 s para cancelar; nunca repete.','Sempre disponível, 2 a 9 sacolas; 6 s para cancelar; nunca repete.')}
${linha('<b>Proteção</b>','Falha ou dúvida suspende só aquele tipo; o botão humano continua. A tela pede “Já está feito” ou “Não foi feito”.','Igual.')}
</table>
<h3>Automação pelo evento do Gestor — situação: <span class=pend>${esc(STATUS.automacoes_estado)}</span></h3>
<p>Decisão do César (07/12): as automações funcionam pelo evento operacional válido mais simples. O gatilho foi escrito sobre o motor que já existe na 5397, sem nova bateria supervisionada:</p><ul>
<li><b>Pronto:</b> o evento é o Pronto que a equipe já dá no Gestor. O DeliveryOS só <b>registra</b> esse Pronto no livro (origem Gestor). O robô <b>nunca</b> clica de novo o que o Gestor já tem.</li>
<li><b>Aviso de sacolas:</b> no mesmo Pronto (fim real da montagem), se o motor de sacolas publicou para aquele pedido uma quantidade <b>exata</b> de 2 a 9, o núcleo agenda o aviso automático, com janela de cancelamento, revalidação e livro. Fica registrado como <b>previsto exato</b>, nunca como conferido. Com “mínimo”, “a conferir”, uma sacola, leitura velha, pedido cancelado ou antigo: nada sai, o gesto continua.</li>
<li>Pedido cujo Pronto é anterior à instalação nunca dispara (sem acúmulo).</li></ul>
<p>${esc(STATUS.automacoes_detalhe)}</p>

<h2>6. Pendências humanas — passo a passo</h2>
<h3>6.1 Encerrar uma viagem que ficou aberta (Líder ou Gerente) — <span class=ok>a viagem de 04/12 já foi resolvida</span></h3>
<p>${esc(STATUS.viagem_0412)} Se outra viagem ficar aberta sem entrega, o caminho é este:</p><ol>
<li><b>Antes, pergunte ao motoboy.</b> Se ele entregou, o melhor caminho é ele confirmar a entrega no próprio app; a viagem segue o fluxo normal e nada mais precisa ser feito.</li>
<li>Se não dá para saber ou não houve entrega: no caixa, abra <b>Entregas</b> e entre com o código <b>Líder</b> (ou Gerente).</li>
<li>Em <b>02 · Acompanhar → Viagens da casa</b>, toque a viagem. Ela abre em <b>Ver viagem em foco</b>, estado “Em rota”.</li>
<li>Toque <b>Encerrar viagem</b>. Abre um painel; nada é enviado ainda.</li>
<li>Escreva o motivo real (mínimo 10 letras), por exemplo: “viagem sem confirmação de entrega, fechada na conferência do dia”.</li>
<li>Marque <b>“Entendo que isto não confirma nenhuma entrega”</b> e toque <b>Confirmar</b>.</li>
<li>Pronto: a viagem passa a “Encerramento administrativo · não confirma entrega · por lider-itaim”. A entrega fica como estava, porque nada foi confirmado.</li></ol>
<h3>6.2 Ficha de pedido no app do motoboy — <span class="${STATUS.ficha_ok?'ok':'pend'}">${esc(STATUS.ficha_estado)}</span></h3>
<p>${esc(STATUS.ficha_detalhe)}</p>
<h3>6.3 Permissão da outbox e banco do GPS — <span class=ok>feito em 08/12, 02h51</span></h3>
<p>O ato único do banco do GPS (Q-041) já incluiu a contagem da outbox: o serviço do Entregas conta os itens pendentes de envio (coluna ${c('state')} de ${c('platform.outbox')}) sem ler o conteúdo nem poder escrever. Ninguém precisa rodar o “Conceder leitura minima da outbox”.</p>
<p>Conferir quando quiser, sem senha: dois cliques em <b>Conferir banco do GPS</b>, em ${c('C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612\\central\\retencao-0013')}.</p>
<h3>6.4 Contas da equipe — <span class=pend>cada pessoa ou setor pede; o César aprova</span></h3>
<p>O app aceita o primeiro acesso de qualquer e-mail confirmado (Q-039). Versão no ar: ${esc(STATUS.versao_nuvem)}, desde ${esc(STATUS.versao_nuvem_em)}. Ninguém inventou e-mail: as contas Salão, Sushi, Bar, Delivery, Binho e Cinthia continuam esperando que a pessoa (ou o setor) faça o primeiro acesso e peça o perfil (§2). Cada aprovação é do César, em ${c(APP+'/usuarios')}.</p>
<h3>6.5 Salão</h3><p>${STATUS.salao}</p>

<h2>7. Se algo parar</h2><ul>
<li><b>Entregas e o acesso HTTPS do motoboy</b> se recuperam sozinhos pelas tarefas do caixa. O NetBird não é mais necessário.</li>
<li><b>Supervisor do caixa</b> (tarefa ${c('DeliveryOS-Itaim-Supervisor')}, oculta, no logon e a cada 5 min): confere Copiloto 5397, leitura do Gestor 5298, vigia, Entregas, acesso HTTPS, ponte, leitores do Salão e do Delivery. Religa só pelos caminhos que já existem (no máximo 12 vezes por dia por componente, 15 min entre tentativas), nunca mata processo e nunca reinicia o computador. Em toda passada confere também a partida da 5298, para uma divergência aparecer na hora e não só no próximo reinício. Estado em ${c('C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612\\supervisor\\estado.json')}.</li>
<li><b>Caixa desligado ou reiniciado</b>: ligue e entre no Windows com o usuário de sempre. Em poucos minutos tudo volta sozinho; instalação pendente acontece na próxima janela segura.</li>
<li><b>Desligou no meio de uma instalação</b> (gatilho ou Salão): na primeira passada depois de ligar, o supervisor confere o que ficou. Se a instalação já tinha terminado e conferido a saúde, só registra. Se parou no meio, desfaz pelo backup e confere que os arquivos voltaram exatamente aos originais (pelo SHA-256); a próxima janela tenta de novo. No Salão, se a instalação estava íntegra, ele retoma a medição e desfaz sozinho se piorar. Se o desfazer não conferir, isso vira falha crítica (abaixo).</li>
<li><b>Falha crítica persistente</b> (um componente que não volta depois de 12 tentativas ou de 30 minutos, partida da 5298 divergente, desfazer não conferido, Salão em erro, ou o próprio supervisor falhando 3 vezes seguidas): o supervisor registra <b>um</b> aviso por ocorrência em ${c('supervisor\\avisos-gerencia.json')} e no ${c('supervisor.log')}. Se continuar, repete no máximo uma vez a cada 24 h; quando normalizar, registra uma vez “normalizado”. Cada aviso traz o problema, desde quando, o impacto, o que a recuperação tentou e a situação. Oscilação curta não conta, nem a 5298 fora do horário da loja. ${esc(STATUS.avisos_canal)}</li>
<li><b>Leitor do Delivery</b>: se parar, o supervisor do leitor reinicia sozinho.</li>
<li><b>Tela do DeliveryOS diz “sem dado”</b>: é verdade, não erro. O sistema nunca preenche com estimativa.</li>
<li><b>TATÁ Central diz “Central indisponível agora”</b>: os aplicativos seguem funcionando. Toque <b>Abrir a operação</b> ou use os endereços diretos (§1). Se a Kai diz “Sem leitura atual”, é a leitura da operação que está parada, não a Central.</li>
<li><b>Nada de laboratório nem instalação no caixa durante o expediente.</b></li></ul>
</body></html>`;
const html=path.join(aqui,'MANUAL_OPERACIONAL_TATA_ITAIM.html'),pdf=path.join(aqui,'MANUAL_OPERACIONAL_TATA_ITAIM.pdf');
fs.writeFileSync(html,h);
const perfil=path.join(os.tmpdir(),'manual-nav-'+process.pid);
const r=spawnSync(process.env.NAV||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--disable-extensions','--no-pdf-header-footer','--user-data-dir='+perfil,'--print-to-pdf='+pdf,pathToFileURL(html).href],{windowsHide:true,timeout:90000});
try{fs.rmSync(perfil,{recursive:true,force:true,maxRetries:5,retryDelay:500})}catch{}
console.log('nav',r.status,fs.existsSync(pdf)?'pdf '+fs.statSync(pdf).size+' bytes':'SEM PDF');
