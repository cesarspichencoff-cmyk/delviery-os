# Autorização e papéis

O domínio exige `ActorContext { actor_id, role }`. Quem é a pessoa vem do acesso; o que ela pode vem do papel; e o motoboy,
além do papel, só age na **própria** viagem (`assertOwnTrip`).

## Papéis

| Papel | O que pode |
|---|---|
| `operador_expedicao` | criar e mudar viagem, incluir depois da saída, entregar à plataforma, abrir ocorrência |
| `motoboy_interno` | na própria viagem: montar, mudar e desfazer antes da saída; incluir, tirar e reordenar na rua; sair, confirmar entrega, avisar a volta; abrir ocorrência |
| `lider_delivery` · `gerente` | tudo do operador e do motoboy, tirar uma parada escolhida, encerrar viagem, fechar ocorrência |
| `sistema` | o que o contrato permite à automação |
| `observador_fila` | só ler a fila |
| `integracao_futura` | reservado |

## O motoboy mudando a rota (D159)

| Momento | Pode | Fica registrado |
|---|---|---|
| antes da saída | montar, incluir, tirar, trocar a ordem, informar endereço, desfazer a viagem | quem, quando e a ordem antes e depois |
| na rua | incluir, tirar, trocar a ordem do que falta, informar endereço | o mesmo, mais o motivo de quem entrou ou saiu depois da saída |
| depois de avisar a volta | nada entra; se a loja tirou a última parada, ele volta e termina | — |

## Proibições

- Operação crítica anônima.
- Motoboy encerrando viagem fora dos dois casos: desfazer **antes** da saída, ou declarar a volta com tudo resolvido
  (`riderMayClose`, em `foundation/trip-machine.ts`).
- Qualquer pessoa tirar da viagem um pedido **já entregue**: ele voltaria para a lista de quem ainda não recebeu.
- Campo impresso "Entregador" valer como motoboy.

Código: `src/entregas/operational/auth.ts`. Contrato: §16 e §18.3 (`cor-v1-0-3/`), que não se edita; as duas extensões estão em
`docs/execution/DECISIONS.md` D159.
