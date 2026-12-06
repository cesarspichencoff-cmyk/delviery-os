# Entregas: a viagem que ficou aberta (06/12/2026)

Leitura só no caixa, pelo console de Entregas (127.0.0.1:5195, rotas `/api/snapshot` e `/api/trip/timeline`).
Os scripts de leitura são `viagem-ativa.cjs`, `viagem-ativa-2.cjs`, `viagem-linha-do-tempo.cjs` e
`pedido-viagem-estado.cjs`, em `claude-0612\`. Nenhum comando foi enviado e nada foi encerrado.

## 1. O que a linha do tempo mostra

| Fato | Valor |
|---|---|
| Viagem | `TR-9f4bb7b8…`, com 1 entrega |
| `trip_created` | 2026-12-04T23:41:41Z (20h41 SP de 04/12), autor `operacao` |
| `trip_started` | 2026-12-04T23:41:48Z, autor `motoboy` |
| Eventos depois da saída | nenhum: sem confirmação de entrega, sem retorno, sem fechamento |
| Rota GPS | nenhum ponto |
| Tempo aberta na leitura | mais de 19 h |

## 2. Uma discrepância que não está resolvida

O leitor do Teknisa põe o pedido dessa viagem no dia operacional de 05/12, com decisão às 20h57 SP de 05/12. A viagem
diz 04/12, 20h41. É um dia de diferença.

A hipótese mais provável é o relógio do aparelho. O `occurred_at` vem do cliente, e o relógio do aparelho já foi um
problema antes (ver `docs/etapa-4-8/RELOGIO.md`). Isso **não** foi provado. Não muda a conclusão abaixo, porque em
qualquer das duas datas a viagem está parada há horas e sem GPS.

## 3. Conclusão

**Não é uma entrega em andamento. É uma pendência operacional esquecida.** Nenhum ponto de GPS em toda a viagem e
nenhum evento depois da saída não combinam com um motoboy na rua. Combinam com a saída marcada e a viagem não
fechada no aplicativo.

## 4. Como regularizar pelo aplicativo (sem encerramento artificial)

Escolha um caminho só, conforme o que aconteceu de verdade.

**(a) O motoboy entregou.** O próprio motoboy confirma a entrega no aplicativo dele, na viagem aberta
(`ConfirmDelivery`). A ação é dele por regra (`RIDER_ACTIONS`). O retorno e o fechamento seguem o fluxo normal.

- Limite: o horário gravado é o do aparelho no momento da confirmação, não o da entrega real.
- Por isso, convém o líder anotar a hora real no motivo ou na observação, se o fluxo pedir.

**(b) Não dá para saber, ou não houve entrega.** O líder de delivery ou o gerente encerra a viagem na console de
Entregas. Na tela, o botão se chama **"Encerrar viagem"**; o comando enviado é `CloseTripManually`. O caminho exato
está no §6.

- Essa ação exige o papel `lider_delivery` ou `gerente`. O domínio exige um motivo, mas a console o preenche sozinha
  com o texto fixo "Encerramento pelo console", e o líder não consegue escrever o motivo real por esse botão (ver §6).
- Ela só vale nos estados `em_rota`, `retornando` ou `sem_atualizacao`.
- O motivo real deve ser anotado fora da console, no registro da operação. Exemplo: "viagem de 04/12 sem GPS e sem
  confirmação; fechada na conferência de 06/12".

O fechamento manual **não** marca a entrega como confirmada. A viagem passa a `encerrada` com
`close_mode: manual`, e a entrega fica no último estado que tinha. Isso é a verdade: nada foi confirmado.

## 5. O que o Claude não fez

O Claude não enviou comando, não fechou a viagem e não confirmou a entrega. Também não alterou o pedido.

## 6. Onde o líder encerra, exatamente

A fonte é o código da console: `src/entregas/ui/console/index.html` e `console.js`. A última mudança é de 01/11, antes do
pacote do serviço instalado no caixa em 04/12. A tela do caixa deve ser a mesma, mas isso **não** foi conferido byte a
byte: o Desktop Commander pediu nova autorização em `/mcp` durante esta rodada, e o caixa ficou inacessível.

1. No computador do caixa, abrir **http://127.0.0.1:5195/console/**.
2. Sem código guardado, a tela mostra **"Entrar"**. O líder entra com o **próprio código de acesso**. O papel vem do
   código, e o servidor usa o papel da sessão, não o da tela. Com o código de um operador comum, o encerramento é
   recusado ("papel não autorizado (líder/gerente)").
3. Na página **Entregas**, ir à coluna **"02 · Acompanhar", lista "Viagens da casa"**, e tocar na viagem do motoboy
   (`TR-9f4bb7b8…`). Quando não há outra viagem, ela já aparece em foco, porque a console foca primeiro a viagem
   `em_rota`.
4. Ela abre no painel da direita, **"Ver viagem em foco"**. O título é "Viagem com <motoboy>." e o estado é "Em rota".
5. Na fileira de botões desse painel, tocar **"Encerrar viagem"**. Os outros botões são "Iniciar retorno" e "Tirar um
   pedido".

Antes de tocar, o líder precisa saber três coisas:

- **Não há tela de confirmação.** Um toque envia o comando. O servidor recusa um segundo envio do mesmo comando.
- **O motivo gravado é fixo:** "Encerramento pelo console". O motivo real (§4) vai para o registro da operação.
- O botão também aparece em "Montagem" (`preparando_saida`), mas o domínio recusa nesse estado. Isso não afeta esta
  viagem, que está `em_rota`.

**Não alterado:** a console fica no Preservation Set (`src/entregas/`). Um campo de motivo livre seria uma mudança de
produto e espera decisão do César.

## 7. A ficha de Entregas depois da regularização

- **O que trava.** O instalador da ficha (`install-order-brief-20261205.cjs`, conduzido pelo vigia `aguardar-ficha.cjs`)
  só instala com **zero viagens ativas**. A conferência de 06/12 13h37Z contou `active: 1`, que é esta viagem. O vigia
  parou às 09h45 SP por desenho, sem instalar.
- **Depois do encerramento.** A viagem fica `encerrada`, e a contagem de ativas deve ir a zero. Assim a condição do
  instalador fica atendida. Isso **não foi verificado**: o caixa está inacessível (Desktop Commander sem autorização), e
  não foi lido se o instalador conta viagens ou entregas. Se contar entregas, a entrega que fica no último estado pode
  continuar travando. Isso é a primeira coisa a conferir.
- **Como prosseguir.** Com o caixa de volta:
  1. rodar o instalador em **modo conferência**, que só lê, e confirmar `active: 0`;
  2. instalar numa janela com a loja fechada;
  3. verificar a URL e a ficha de um pedido real.

  A instalação não deve cair no mesmo horário do Salão (07/12, 05h20–05h35) nem do SAC (08/12, 05h20), para que uma
  regressão tenha uma só causa. Ela pode vir depois do monitoramento do Salão, ou numa janela própria, com a decisão do
  César.
