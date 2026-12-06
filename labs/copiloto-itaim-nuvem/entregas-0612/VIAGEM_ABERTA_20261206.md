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

**(b) Não dá para saber, ou não houve entrega.** O líder de delivery ou o gerente fecha a viagem no console de
Entregas, com o comando **Fechar viagem manualmente** (`CloseTripManually`).

- Essa ação exige o papel `lider_delivery` ou `gerente` e um **motivo escrito**.
- Ela só vale nos estados `em_rota`, `retornando` ou `sem_atualizacao`.
- Exemplo de motivo: "viagem de 04/12 sem GPS e sem confirmação; fechada na conferência de 06/12".

O fechamento manual **não** marca a entrega como confirmada. Ela fica registrada como não confirmada, que é a verdade.

## 5. O que o Claude não fez

O Claude não enviou comando, não fechou a viagem e não confirmou a entrega. Também não alterou o pedido.
