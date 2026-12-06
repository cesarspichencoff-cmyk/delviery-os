# Homologação supervisionada: SAC da loja e automações do iFood (06/12/2026)

Este é o roteiro curto. Cada passo diz quem faz e qual evidência fica registrada. Os detalhes estão em
`sac-5397/RECIBO_SAC_LOJA_T2.json` e `r84-0612/ENSAIO_SUPERVISIONADO_IFOOD_20261206.md`.

Regra comum aos dois roteiros: **nenhuma evidência guarda nome, telefone, endereço ou texto de conversa.** Ficam só
contagens, estados, horários e SHA.

## A. SAC da loja (transporte T2)

**Quando:** numa janela segura (loja fechada, 05h20–05h35 SP), com a R84 em CONNECTED/IDLE.

- **Não** na manhã de 07/12: essa janela é da correção do Salão. Duas mudanças na mesma janela não deixam saber qual
  causou um efeito.
- Proposta: 08/12, 05h20.

| # | Quem | O que faz | Evidência coletada |
|---|---|---|---|
| A1 | Claude | `node instalar-sac-loja.cjs conferir` | 12/12 SHA da pasta preparada, SHA da 5397 (`d680400f…`), estado da R84 |
| A2 | Claude | `node instalar-sac-loja.cjs instalar` | backup em `sac-loja-rollback` com SHA, `node --check`, arquivos instalados com SHA |
| A3 | Claude | `node instalar-sac-loja.cjs reiniciar` (recusa sem R84 IDLE) | tempo até o vigia reabrir a 5397; `/robo/estado` respondendo |
| A4 | Claude | `GET /api/sac/chat?unit_id=ITAIM` **uma vez** | status HTTP, schema, quantidade de conversas (zero é válido com a loja fechada) |
| A5 | **César**, no expediente, num momento calmo | Abre o Gestor e, ao lado, `http://127.0.0.1:5397/sac` no caixa. Olha por 2 minutos. | Ver "o que o César confere", abaixo |
| A6 | Claude, depois | Lê o log da 5397 e o contador do robô | quantas leituras do Gestor houve na janela de A5 e quantas falharam |

**O que o César confere em A5** (responder sim ou não a cada item):

1. A lista em `/sac` tem a **mesma quantidade** de conversas que a gaveta do Gestor.
2. As conversas estão na **mesma ordem**.
3. A tela do Gestor **não pula nem atrapalha** quem está atendendo.
   - Ponto de atenção conhecido: para ler, o robô abre a gaveta de conversas quando ela está fechada, rola e fecha.
   - A tela `/sac` pede de novo a cada 30 s, com cache de 15 s e uma leitura por vez.
   - Se isso mexer no Gestor enquanto alguém trabalha, a resposta é **não**, e o SAC volta atrás.
4. Dá para ler e tocar no tablet ou no caixa sem zoom.

**Rollback:** se qualquer resposta for não, executar `node instalar-sac-loja.cjs reverter` e depois
`node instalar-sac-loja.cjs reiniciar`. O backup é o de A2.

**Aceite:** 4 respostas sim e A6 sem falha. A resposta da Q-032 continua sua: o aceite libera o uso, não decide
nada além disso.

## B. Pronto e aviso de sacolas no iFood (R83 executor, R84 transporte)

Estes já estão no ar desde 02/12. Não há o que instalar. Falta **uso real com recibo**: nenhuma ação foi registrada
desde 02/12. Leitura de hoje: livro com 12 registros, todos de 02/12.

| # | Quem | O que faz | Evidência coletada |
|---|---|---|---|
| B1 | **César ou o líder** | Num pedido **novo** do turno (não um de 02/12), abre o app em Delivery/Sacolas → "Pronto rápido", escolhe o pedido pelo código iFood de 4 dígitos, confere fisicamente e aciona **uma vez** | hora do clique (anotar ou dizer) |
| B2 | **César ou o líder** | Confere no Gestor se o Pronto apareceu | sim / não |
| B3 | Claude, depois | `node conferir-acoes.cjs <hora-do-B1>` no caixa (só leitura) | 1 registro novo no livro, com estado; etapas da telemetria |
| B4 | **César ou o líder** | Para o aviso de sacolas: o mesmo de B1–B3 num pedido com **2 ou mais sacolas** conferidas | idem |

Regras do roteiro:

- **INCERTO não se repete.** Confere-se no Gestor, e a revisão é humana.
- **Um pedido por vez.**

**Conta para o portão do R55** só o registro com prova do robô, isto é, um evento nativo **depois** do clique.
JA_PRONTO e FEITO_HUMANO não contam. O portão pede:

- 3 Prontos e 1 aviso provados, em pedidos distintos;
- 24 h sem INCERTO aberto.

Ligar o automático depois disso continua sendo decisão sua.

## C. O que o Claude não faz em nenhum dos dois

O Claude não:

- aciona Pronto ou aviso;
- abre conversa de cliente;
- envia mensagem;
- repete INCERTO;
- liga automático;
- instala o SAC fora da janela segura.

## D. SAC em 08/12: autorizado, com condições (rodada d, 06/12 noite)

O César autorizou a instalação na janela proposta de 08/12. A autorização está condicionada à saúde dos sistemas, ao
rollback e à homologação supervisionada. Os portões abaixo valem **todos**; qualquer um que falhe adia para outra
janela, sem tentar de novo no mesmo dia.

1. **Janela:** 08/12, entre 05h20 e 05h35 SP, com a loja fechada e a 5298 sem atendimento.
2. **Salão resolvido antes:** a instalação do Salão de 07/12 está decidida, instalada e estável, ou desfeita e
   confirmada como desfeita. O SAC não entra se o vigia do Salão ainda estiver medindo ou tiver desfeito por regressão
   sem diagnóstico.
3. **Saúde:**
   - leitor do Delivery sem `WATCHER_FAILED` na última hora;
   - ponte com ciclo nos últimos 5 min;
   - 5397 respondendo;
   - R84 CONNECTED/IDLE e sem pedido aberto.
4. **Base igual:** `conferir` mostra os 12 SHA da pasta preparada e o SHA da 5397 (`d680400f…`) iguais ao recibo T2.
   Se a 5397 mudou, não instala: o gancho é por âncora exata.
5. **Rollback pronto:** backup em `sac-loja-rollback\` com SHA conferido. `reverter` e `reiniciar` ficam escritos no
   recibo antes de instalar.
6. **Depois:** A3, A4 (uma leitura) e o recibo. A5, a conferência do César, fica para o expediente, num momento calmo.
   **Antes de A5 o SAC não é declarado aceito.**

**O que falta:** o vigia que executa esses portões sozinho ainda **não** está no caixa. Durante esta rodada, o Desktop
Commander passou a pedir nova autorização em `/mcp`, e o caixa ficou inacessível. O vigia do Salão (pid 25328) e o
laboratório noturno do leitor (pid 31688) já estavam lá e seguem sozinhos, sem o canal.

Sem o canal de volta antes de 08/12 05h20, **o SAC não é instalado em 08/12**. Nenhum caminho contorna o bloqueio.

## E. Ler o SAC sem abrir a gaveta do Gestor

**O problema:** o robô (`robo-gestor.cjs` → `mensagens()`) lê a lista de conversas abrindo a gaveta quando ela está
fechada, rolando e fechando. Enquanto `/sac` está aberta, isso acontece até uma vez a cada 30 s (cache de 15 s, uma
leitura por vez). No expediente, isso é interferência no atendimento.

Alternativas, das que usam o que já existe para as mais novas:

| # | Como | Já existe? | Abre a gaveta? | Risco | Situação |
|---|---|---|---|---|---|
| E1 | **Selo primeiro.** O contador de não lidas fica no botão da gaveta, visível com ela fechada. A 5397 lê só o selo, num `Runtime.evaluate` de leitura do mesmo tipo que o `gestor_mounted_demand_feed_v1.cjs` já roda a cada 10 s. A gaveta só abre quando o selo **muda**, ou quando a lista em cache passa de 10 min. Sem mudança, `/sac` devolve a última lista com a hora real da leitura (`lido_em`). | Sim: o robô, o padrão de evaluate só leitura e o campo `nao_lidas_lista` do contrato R11.4 | Só quando há conversa nova | Baixo. Uma resposta da loja não muda o selo, então "respondida" pode aparecer com até 10 min de atraso. A tela já mostra `lido_em` e não esconde isso. | **Recomendada.** Implementação pequena, no robô e na `sac-loja-5397.cjs` |
| E2 | **Memória da página.** Ler a lista direto do estado do aplicativo do Gestor (props/store do React), como o sensor `scanMountedOrderProps` faz com os cartões de pedido. | O mecanismo, sim. O dado, **não se sabe**: com a gaveta fechada, a lista pode nem estar montada. | Não | Médio. Depende da estrutura interna do Gestor, que muda sem aviso. | Precisa de **uma** observação só de leitura (nomes de chaves e contagem, nenhum conteúdo), com o caixa de volta. |
| E3 | **Rede passiva.** Pelo DevTools, ver as respostas da API de conversas que o Gestor já busca para atualizar o selo. | Não | Não | Alto: liga a captura de rede na página inteira, que vê dados de cliente, e passa a depender de API interna. | **Recusada** por privacidade e fragilidade |
| E4 | API de chat do iFood para parceiros | Não: credencial e integração novas | Não | Custo, credencial, contrato | **Recusada** agora: não é recurso existente |

**Direção:** E1 agora e E2 como investigação. E1 reduz a abertura da gaveta de "a cada 30 s com `/sac` aberta" para
"quando chega mensagem nova". Isso não muda o contrato nem a tela. E1 **não está implementado**: o robô só existe no
caixa, e o caixa está inacessível. A medida de aceite é a mesma de A5 e A6, mais o contador de aberturas da gaveta
por hora.

## F. Automações do iFood com o mínimo de intervenção humana

O roteiro B fica como está, com todas as proteções:

- um pedido por vez;
- INCERTO não se repete;
- o automático fica desligado até o portão do R55 e a decisão do César.

O que dá para tirar das mãos humanas sem afrouxar nada:

| Passo | Antes | Agora |
|---|---|---|
| B1 Pronto | humano | **Continua humano.** É a ação sob teste num pedido real, e só a equipe pode acioná-la. |
| B2 conferir no Gestor | humano | **Automático.** O robô já lê o estado do pedido no Gestor. A prova que conta para o R55 é o evento nativo **depois** do clique, e a `conferir-acoes.cjs` já lê esse evento. O "sim/não" do humano vira conferência extra, não obrigatória. |
| B3 recibo | Claude, na hora | **Automático e noturno.** Um vigia só de leitura roda `conferir-acoes.cjs` sobre o livro do dia, depois que a loja fecha. Ele grava um recibo com os Prontos e avisos provados, JA_PRONTO, FEITO_HUMANO e INCERTO, contra o portão do R55. Não aciona nada. |
| B4 aviso de sacolas | humano, num pedido escolhido | **Humano, quando acontecer.** Não é preciso escolher pedido: qualquer pedido do turno com 2 ou mais sacolas conferidas e aviso acionado conta no recibo da noite. |
| Anotar a hora do clique | humano | **Dispensado.** O livro tem a hora. |

Resultado: a equipe só usa o app como no dia a dia. O resto é leitura automática à noite. O vigia noturno também
precisa do caixa de volta para ser colocado lá.

## G. Rodada e (06/12, tarde) — SAC sem gaveta medido; automações: o estado real

### G.1 O selo sozinho não basta — e a memória da página tem a lista com a gaveta fechada
O César apontou o defeito da E1: se uma conversa é lida e outra chega, o total fica igual e o selo não muda; resposta da
loja também não muda o selo. Por isso a E2 (memória da página) foi investigada **antes** de implementar a E1.

Sonda estrutural, um `Runtime.evaluate` só de leitura no Edge do robô (9333), gaveta **fechada**, sem clique, tecla,
emulação ou rede (`sac-5397/sonda-memoria/sac-memoria-sonda.cjs`; saída só com nomes de chave e contagens):
- 3.624 nós React percorridos em **11 ms**;
- um provedor de contexto guarda **`allChannels`** (11 canais do chat do Sendbird que o Gestor usa), cada um com
  `unreadMessageCount`, `lastMessage` (`createdAt`, `messageId`, `messageType`…), `customType`, `data`, `members`;
- cada pedido do quadro tem **`hasPendingMessage`**;
- o armazenamento local não guarda a lista (só duas chaves de modelos do Sendbird).

**Primeira divergência medida:** às 15h07 o botão de Conversas dizia **0** não lidas e a memória dizia **1** não lida,
num canal cuja última mensagem é do tipo `admin` (mensagem de sistema). Ou seja: selo e memória já não contam a mesma
coisa. Qual é a "verdade" para o SAC (mensagem de sistema conta?) fica para a leitura comparada — não se decide por
palpite.

Amostrador passivo rodando até 23h00 (`sac-memoria-amostra.cjs`, 1 leitura por minuto, ~1 ms): canais, soma e
quantidade de canais com não lidas, maior hora de última mensagem, pedidos com mensagem pendente, o selo, e uma
**assinatura** (hash de canal + id da última mensagem + não lidas) que muda quando **qualquer** conversa muda — inclusive
resposta da loja com o total igual. Nada de texto, nome, código ou url sai. Às 15h12, 5 amostras estáveis (tarde parada).

**Direção que sobrevive:** E2 como fonte primária da `/sac` — a lista vem da memória, sem abrir a gaveta; a gaveta só
abre para o que a memória não dá (o *trecho* já sai vazio por contrato, R11.5), e nunca em laço. A E1 vira só um
alarme redundante. **Falta, antes de implementar:** (1) a leitura desta noite mostrar a assinatura mudando junto com o
selo e também sem ele; (2) uma sonda de **correspondência** canal↔pedido (se o id do pedido aparece em `data`/`customType`/url
do canal — resposta booleana e contagem, nunca o valor); (3) comparar, numa leitura da gaveta já existente, que os 11
canais da memória são as mesmas conversas da lista. Identidade da loja Itaim (Q-032) e privacidade: preservadas — nada
disso sai do caixa.

### G.2 Automações do iFood: estado exato hoje (lido da 5397, só GET)
`GET /nucleo/estado` (`nucleo-estado.cjs`, sem código de pedido na saída):

| portão | estado |
|---|---|
| vínculo da loja verificado (`vinculoVerificado`) | **falso** |
| pedido do gerente: Pronto automático / aviso automático | **desligado / desligado** (`habilitadoEm` vazio) |
| evidência real no livro | **0 de 3** Prontos confirmados, **0 de 1** aviso comprovado |
| efetivo para a tela | Pronto automático **falso**, aviso automático **falso** |

O livro só tem ações de **botão** humano (últimas em 02–03/12: 2 `JA_PRONTO`, 1 aviso `FEITO_HUMANO` com robô `incerto`,
2 avisos `FALHOU` com `sem_detalhe`). O `robo-gestor.log` não muda desde 03/12 01h28Z e tem 15 linhas na vida toda;
**nenhum Pronto bem-sucedido do robô**. Confirma a frase do César: a R84 recuperada **não** significa automação funcionando —
hoje ela está desligada nos três portões, por desenho.

**Caminho com o mínimo de intervenção humana, usando só o que existe:** o próprio núcleo já tem a
`supervisaoIndividual` (teste autorizado de um código, com validade) e a regra "automático efetivo = gerente liga **e**
há evidência real". Sequência: (1) verificar o vínculo da loja com a identidade Itaim já provada (Q-032) e gravar
`vinculoVerificado`; (2) numa sessão **supervisionada** (pessoa ao lado, pedido real escolhido pela equipe), 3 Prontos e
1 aviso individuais, cada um com prova no livro; (3) só então o gerente liga os interruptores. Preservados: código
inequívoco, anti-duplicidade do livro, conferência física para o aviso de 2+ sacolas, liga/desliga, nada contra pedido
real sem supervisão. **Nada foi ligado, enviado ou alterado nesta rodada.** Os dois avisos `FALHOU/sem_detalhe` de 02–03/12
pedem leitura do motivo antes da sessão supervisionada (próxima sessão).

## G.3 Rodada f (06/12, tarde)

### Automações do iFood: o vínculo loja↔pedido, medido
Sonda só de leitura (`claude-0612\sonda-vinculo-pedido.cjs`, saída só com contagens): dos **89 pedidos** que o núcleo de
ações lê do Gestor local (`criarFonte` → `lerPedidosDoGestorLocal`), **nenhum traz campo de loja** (merchant, restaurant,
loja, store ou unidade) e **0** contêm o merchant do pino ITAIM no registro bruto. O caminho do robô para Pronto e aviso
(`robo-gestor.cjs` `3011623D…`) confere a **identidade do pedido** (o `idInterno` do detalhe aberto é o esperado, antes e
depois do clique), mas **não confere a loja da sessão** nesse caminho — a leitura do pino (linha 165) só serve hoje à
`/robo/mensagens` do SAC. `vinculoVerificado` é um booleano estático em `_arquivo/acoes-itaim/config.json`, hoje `false`.

**Direção que sobrevive:** o vínculo não deve ser uma chave que alguém liga; deve ser **provado em cada ação**, na mesma
aba e na mesma passada do CDP: (1) a sessão do Gestor tem exatamente uma loja e ela bate em todos os campos do
`PINO_ITAIM` (Q-032); (2) o detalhe aberto é o `idInterno` esperado; (3) o detalhe abriu dentro dessa sessão — e o Gestor
só mostra pedidos das lojas da sessão, então (1)+(3) prendem o pedido à loja. Falhou qualquer um: `identidade_divergente`,
nada é clicado. Isso é mudança no robô da 5397 (candidato + regressão + janela própria, depois de 10/12) e **não liga
automação nenhuma**: Pronto e aviso automáticos continuam desligados nos três portões (vínculo, pedido do gerente,
evidência 0/3 e 0/1). Livro de ações: últimas entradas de 03/12 (2 `JA_PRONTO`, 2 `INCERTO`, 1 `FEITO_HUMANO`); nenhum
Pronto bem-sucedido do robô. **Conexão da R84 recuperada não é funcionalidade operacional.**

### SAC pela memória da página: primeira tarde
`sac-memoria-amostra` (até 23h): 64 amostras, intervalo constante de 60 s, **gaveta nunca aberta**, 11–12 conversas,
0 falhas, 1 troca de assinatura e 1 avanço da última mensagem em ~1 h. É pouco evento para homologar: dos cenários pedidos
(mensagem nova, resposta da loja, não lidas inalteradas, troca de posição, recarga do Gestor, sessão expirada, troca de
loja) **nenhum foi isolado ainda**; a leitura noturna cruza a amostra com o selo para separá-los. Frescor: a memória
existir não prova renovação — o critério é `ultima_msg_max` e a assinatura acompanharem um evento observado por outra via.
Privacidade e identidade da loja (Q-032) preservadas: nada sai do caixa além de contagens.
