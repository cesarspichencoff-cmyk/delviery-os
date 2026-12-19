# Revisão 19/12 · Resultados do salão

Pedido do César (19/12, 00:02): "Em resultado salão não aparece os resultados do dia no delivery os e a estatística
dos dados do salão está a dias desatualizado". Resposta: "Arruma".

## O que foi encontrado (FACT)

1. **Não existia total do dia.** `resultsR93` só mostrava as mesas abertas no instante (leitura ≤ 3 min) e dizia
   "Retrato parcial, não total acumulado do dia". Com o salão fechado, ficava vazio.
2. **O quadro "Fechamento" nunca funcionou.** `salaoV120` (`adaptadores-reais-v124.mjs`) devolve sempre `history:null`,
   então a tela mostrava "Histórico conciliado indisponível" em toda leitura.
3. **Histórico por período congelado.** `/historico?refino=periodo` lê um acervo fixo empacotado na publicação
   (`previsao-r27-refino-dados.mjs`, privado); só muda quando alguém refaz o arquivo e publica.
4. **Fechamentos do salão pararam em 16/12** (CAIXA_MOOCA, `history-ack-r76.json`: gestor e reader até 18/12, salon
   até 16/12). Causa: a tarefa `TATA-ITAIM-Analise-AprendizadoDiario` falhou em 18/12 03:30 (rc 1) com
   `Dia de coleta reservas divergente` (`aprendizado-diario-v106/coleta.jsonl`). Desde 17/12 11:19 a coleta de reservas
   roda a cada 30 min e grava coletas do **próprio dia** em `reservas-agregadas/`; `integrar-aprendizado-v106.ps1`
   linha 74 só aceita coleta da véspera e lança erro. Sem `aprendizado-diario-v106/2026-12-17-*.json`,
   `history-collect-r76` não fecha o 17/12 e nada de salão sobe ao D1.

## O que mudou nesta branch (candidata, sem publicar)

- `servidor/salao-dia-r1.mjs` — acumula, por dia de SP, cada lançamento de mesa visto (chave `item_ref`, ou comanda +
  produto + horário + ordem entre iguais, marcado como sem identificação) e cada atendimento de mesa; cobertura com a
  maior lacuna dentro do serviço. Tabelas aditivas `salao_dia_item_r1`, `salao_dia_mesa_r1`,
  `salao_dia_cobertura_r1`, criadas sob demanda, retenção de 45 dias. Lê o último fechamento `salon` de
  `reader_daily_history_r76` e lista os dias encerrados que faltam.
- `servidor/salao-resultados-dia-1912.mjs` + `servidor/worker-revisao-1912-salao.mjs` — camada sobre a entrada ak (mesmo
  padrão de `historico-receptor-n`): acumula depois de ingestão 200 (waitUntil), acrescenta `salao.dia` e
  `salao.fechamento` a `/api/operacao-real` 200 e refaz `/historico?refino=periodo` 200 com os dias novos do D1.
  401/403/503 passam intactos; autenticação e ingestão não mudam.
- `servidor/historico-r76-nav-view.mjs` — `period`/`history` aceitam a lista de dias; dias do D1 aparecem marcados "novo".
- `assets/surfaces/salao-resultados-dia-r1.js` + `salao-reader-v120.js` + `salao-insight-r93.js` — "Hoje até agora" e
  "Último fechamento" no topo de Resultados do salão; sai o "Histórico conciliado indisponível"; "Agora · salão" vira
  "Mesas abertas agora".

## Provas

- `node qa/salao-resultados-dia-1912.test.mjs` → **56/56** (SQLite real no lugar do D1).
- 16 mutações, **16/16 mortas, zero cegas** (dia anterior, revisão de quantidade, lacuna da madrugada, repetida, iguais
  sem identificação, pessoas máximo/nulo, dias faltando, D1 fora, 401/503 intactos, ingestão recusada, autorização do
  histórico, período com dias novos, aviso de atraso, tela).
- 29 suítes de `qa/` que tocam salão/histórico/operação: resultado **idêntico antes e depois** (as que já quebravam por
  arquivo privado ausente quebram igual).

## Não comprovado / pendente

- Não publicado. A entrada no ar pode ser posterior à ak; quem publicar troca o import de `worker-revisao-1912-salao.mjs`.
- O acervo privado e o worker inteiro não rodaram aqui (arquivos privados fora do Git).
- "Hoje até agora" só começa a contar a partir da publicação; dias anteriores não são reconstruídos.
- ~~Correção do computador do caixa não aplicada~~ **Atualização 19/12 03:33 — aplicada e verificada no CAIXA_MOOCA.**
  `repair-reservas-d1-20261218.ps1 -Mode Apply` rodou às 00:30 (outra sessão; esta tinha sido bloqueada pela proteção
  automática): `QA_RESERVAS_D1_20261218_Apply.json` = `APPLIED_AND_VERIFIED_LOCAL`, backup
  `integrar-aprendizado-v106.ps1.pre-reservas-d1-20261218` (sha `af3655be…`), script ativo = candidato (`873912fb…`).
  17/12 gerado com o hash previsto no teste (`55c3d178…`, 543 itens, 78 vendas). A tarefa agendada de 19/12 03:30
  terminou rc 0 e gerou 18/12 (`228ec832…`). `history-ack-r76.json` (03:30:36): `salon|2026-12-17` e
  `salon|2026-12-18` = `PRESERVED` na nuvem. Fechamentos do salão em dia de novo.
