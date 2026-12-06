# Estabilidade do Delivery no almoço (06/12/2026)

**Estado: NÃO resolvido.** A causa foi isolada com medida, mas não há correção instalada nem provada. Nada foi alterado
no leitor, no banco ou na ponte.

Todas as leituras foram únicas e leves, no expediente: um arquivo de log, um JSON e duas consultas a metadados do SQL
com tempo limite de 3 s. Nenhum dado de pedido ou de cliente foi lido ou impresso. Os scripts estão em `claude-0612\`
no caixa: `analisar-ciclos.cjs`, `falhas-leitor.cjs`, `sql-diagnostico.ps1` e `sql-memoria.ps1`.

## 1. O que os 79 % misturavam

O número veio das últimas 2 h do `health-r90` e juntava três coisas diferentes.

| Hora (SP) | Ciclos | Delivery observado | Delivery perdido | Por quê |
|---|---|---|---|---|
| 10h | 150 | 0 | 150 | fora do horário do Delivery; a ponte lê só o Salão (lote OK). Não é falha. |
| 11h | 150 | 118 | 32 | 29 antes do início do Delivery, 3 por `WATCHER_FAILED` |
| 12h | 150 | 93 | 57 | 54 `WATCHER_FAILED`, 1 `SOURCE_TIMEOUT`, 1 `LOCAL_FAILURE`, 1 sem estado |
| 13h | 150 | 133 | 17 | 16 `WATCHER_FAILED`, 1 `AGGREGATE_RECEIPT` |

No horário de Delivery, **quase toda a perda é `WATCHER_FAILED`**: o lote do leitor de comandas falhou. A captura da
ponte e o envio para a nuvem respondem por 3 casos em 3 horas.

## 2. O caminho da falha, medido

1. O leitor (`tata_reader_continuous_watch_candidate_v2.ps1`, SHA `A6307AEB…`, sob o supervisor) roda em lotes de
   20 consultas, uma a cada 3 s, no SQL Express do próprio caixa.
2. Cada consulta tem `CommandTimeout = 5` s. Em 06/12, as 51 falhas de lote foram todas `WATCHER_EXIT_1` com
   **"Tempo Limite de Execução Expirado"**, na linha 231 (`ExecuteReader`).
3. Em lote limitado, uma consulta que falha **derruba o lote inteiro**: `if($MaxPolls -gt 0){throw}`. Assim, 3 s
   de atraso viram cerca de 60 s sem Delivery, mais a espera antes de tentar de novo.
4. Com o leitor em falha, a ponte marca o Delivery como UNKNOWN. O coletor do Salão também adia
   (`DEFERRED_PROTECT_OPERATION`, 63 ciclos em 2 h). Essa dependência é de proteção e está correta. O efeito é que a
   falha do Delivery também custa o Salão.

## 3. O gargalo não é o custo da consulta: é a fila de memória do SQL

| Medida (desde o reinício do SQL em 05/12 19h27) | Valor |
|---|---|
| Consulta do leitor, tempo médio / máximo de execução | **17 ms / 41 ms** |
| Leituras lógicas por execução / físicas | 664 / 0 |
| Tamanho das tabelas | COMANDAVEN 12.251 · VENDAREST 12.251 · ITCOMANDAVEN 39.319 · PRODUTO 555 |
| Memória **pedida** pela consulta do leitor | **15.536 KB** |
| Memória **usada** por ela | **840 KB** (18 vezes menos) |
| Espera `RESOURCE_SEMAPHORE` no servidor | 285 esperas, 1.355 s no total, **4,75 s em média** |
| Programa `Agent2b` (Teknisa) | 53 sessões: CAIXA_MOOCA 21, DESKTOP-FTIGFBL 17, TOUCHSALAO2 15. Outras consultas pedem cerca de 14 MB cada. |
| Às 14h10, fora do pico | semáforos livres, ninguém esperando, sistema com 5 GB livres |

A leitura dos números:

- A consulta é barata.
- Ela **pede memória de ordenação demais**, por causa das colunas largas de observação dentro do `ORDER BY`. Com isso
  entra na fila grande de memória do SQL, onde disputa com as consultas dos PDVs.
- No pico, a fila espera mais que os 5 s do leitor, e o leitor desiste. A média de 4,75 s por espera bate com o corte
  de 5 s do cliente.

O SQL Server separa pedidos pequenos (abaixo de cerca de 5 MB e de baixo custo) numa fila própria, de 189 MB aqui.

**Hipótese, não provada:** os PDVs com consultas de cerca de 14 MB (`Agent2b`) esgotam a fila grande no almoço.
Prová-lo exige medir a fila durante o pico. Isso é um laço de leitura no expediente, e fica para quando o César
autorizar.

### A madrugada

Em 03, 04 e 05/12, o leitor falhou quase todos os lotes das 00h às 10h, com a loja fechada (cerca de 45 por hora).
Depois do reinício do caixa em 05/12 19h27, a madrugada de 06/12 não teve nenhuma falha.

A causa da madrugada **não está provada**. Candidatos:

- pressão de memória acumulada com dias de máquina ligada (Gestor de Pedidos com 1,1 GB e muita CPU; compressão de
  memória ativa);
- trabalhos noturnos do Teknisa;
- laboratórios noturnos daquelas noites.

Esta noite vai mostrar se volta. O vigia do Salão exige o leitor saudável às 05h20, então uma recaída também impede a
instalação do Salão, como deve ser.

## 4. Outras frentes pedidas

| Frente | Medida | Conclusão |
|---|---|---|
| Capturas acima de 8 s | `durationMs` mede o **ciclo inteiro** da ponte (relógio, ações, captura, demanda, dois envios à nuvem), não a captura. 3 ciclos acima de 8 s às 12h; 1 `SOURCE_TIMEOUT` real da captura em 3 h. | A captura não é o gargalo. O tempo por etapa da captura não é registrado: lacuna de instrumentação, que vai como proposta. |
| Etapa mais lenta | leitor 447 ms (mediana) / 746 ms (p95); Salão 7 / 26 ms; ciclo 4,2 / 6,6 s | Os 4–5 s restantes estão fora das fontes: subprocesso, demanda e envios. Não é o que derruba o Delivery. |
| Concorrência e sobreposição | ponte a cada 23 s com trava (`bridge-fence`); tarefa a cada 2 min sem instância paralela; leitor a cada 3 s | Não há sobreposição de ciclos. A concorrência real é dentro do SQL (memória). |
| CPU, memória e disco | i5-10400F com 12 threads, 34 % de carga às 14h; 16 GB com 4,4 GB livres; C: com 241 GB livres; Gestor de Pedidos com 34.054 s de CPU desde o boot | Disco não é o problema (0 leituras físicas na consulta). CPU e memória do Windows são suspeitos só para a madrugada. |
| Falhas de comunicação | 1 `AGGREGATE_RECEIPT`, 1 `LOCAL_FAILURE` em 3 h; o próximo ciclo recupera em 23 s | Pequeno e já recupera sozinho. |

## 5. Alternativas comparadas

| Alternativa | Ataca a causa? | Risco | Decisão |
|---|---|---|---|
| Aumentar o `CommandTimeout` | Não: só espera mais na mesma fila e atrasa o lote | Esconde o problema | **Recusada**, como pedido |
| **V1:** a mesma consulta com `OPTION (MAX_GRANT_PERCENT = 0.1)` | Sim: o pedido de memória cai para a fila pequena; a ordem continua no SQL | Baixo: muda o plano, não o resultado; derrama em disco só se precisar de mais de cerca de 3,6 MB (usa 0,84) | Candidata |
| **V2:** `TOP` só com chaves estreitas, colunas largas depois, sem `ORDER BY` final (itens ordenados no PowerShell) | Sim: elimina a ordenação larga | Médio: muda o texto da consulta e a ordenação passa ao cliente | Candidata |
| **Tolerância por consulta no lote:** uma falha isolada não derruba o lote | Não a causa; reduz o dano de cerca de 60 s para 3 s | Médio: muda o significado de "lote OK" para a saúde | Segundo passo, depois de V1 ou V2 |
| Ler o Delivery pelo Gestor/iFood | — | Quebra a independência das fontes | **Recusada** |
| Mexer no Teknisa (Agent2b, PDVs, memória do SQL) | Talvez | Não é nosso; afeta o caixa e os PDVs | **Não fazer**; só informar |

## 6. O que roda esta noite (loja fechada, só leitura)

`leitor-lab/noite-leitor-0612.cjs` roda às 23h15, uma vez, só se a 5298 estiver fechada. Ele executa
`lab-consulta-leitor.ps1` (SHA `e71ea866…`, reescrito na rodada d+; o `e28b4c04…` anterior foi substituído no caixa
antes de rodar), que roda V0 (a consulta atual, extraída byte a byte do watcher), V1, V2 e V2s (V2 com a ordem final),
5 vezes cada, e conta operadores `Sort`, concessão pedida/usada e derramamento em disco. O resultado vai para `leitor-lab\RESULTADO_LAB_LEITOR.json`.

Ele mede:

- se o resultado é idêntico ao de V0, por hash por comanda e com a mesma ordem de itens;
- os tempos;
- a memória pedida e a usada.

Aceite de uma variante: resultado igual ao de V0 **e** pedido de memória abaixo de 5 MB.

## 7. O que falta para declarar estabilidade

1. O laboratório desta noite aceitar V1 ou V2.
2. Instalar a variante no watcher numa janela segura, com backup, SHA novo no supervisor e rollback. Isso exige a
   decisão do César.
3. **Medir um almoço inteiro** depois da instalação. A meta é nenhum `WATCHER_FAILED` por tempo limite e Delivery
   observado em pelo menos 99 % dos ciclos do horário de Delivery.

Até lá, a estabilidade **não** está resolvida.

## 8. Rodada e (06/12, atendimento da tarde): a causa medida no instante da falha

Com a autorização do César para monitorar a fila de memória no atendimento, dois amostradores passivos rodam até 23h00:
`caixa/sql-fila-monitor.ps1` (DMVs a cada 10 s, 6–40 ms por amostra, pior 595 ms) e `caixa/memoria-contadores.ps1`
(contadores CIM do Windows e do gerenciador de memória do SQL a cada 5 s, sem conexão ao SQL). SHA no
`caixa/MANIFESTO_SCRIPTS_CAIXA_20261206.json`; cópias no repositório byte a byte iguais às do caixa.

**O que aconteceu na única falha medida até agora** (14h44–15h09: 26 lotes, 25 OK, 1 `WATCHER_FAILED/WATCHER_EXIT_1`,
lote 1172, 14:57:38):

| instante | semáforo 0 livre | semáforo 1 livre | fila | quem esperava |
|---|---|---|---|---|
| 14:57:26 | 3.708 MB | 193 MB | 0 | — |
| 14:57:31 | **10 MB** | **0 MB** | 0 | (concedido quase nada: 3 MB) — a amostra levou 595 ms |
| 14:57:36 | 3.737 MB | 195 MB | **5** | `Agent2b` (Teknisa) ×4, pedindo 1–2 MB cada, esperando até 3,6 s; o leitor pedindo 15,5 MB, `suspended` em `RESOURCE_SEMAPHORE` há 4,4 s |
| 14:57:41 | 3.792 MB | 198 MB | 0 | — (lote 1172 já falhou) |

Leitura (**fato**, desta amostra): o espaço de concessões do SQL **encolheu quase a zero por alguns segundos** sem que
ninguém estivesse usando a memória; todas as consultas que pediram memória nesse intervalo — as do próprio Teknisa
também — ficaram na fila. A do leitor, com `CommandTimeout` de 5 s, estourou. **Não** foi CPU, disco nem trava:
`LCK_M_S` 0, `PAGEIOLATCH_SH` sem espera do leitor, a única espera do leitor foi `RESOURCE_SEMAPHORE`.

**Hipótese** (forte, não provada): pressão de memória do **Windows**. Os contadores mostram que a memória-alvo do SQL
acompanha a memória livre do sistema quase exatamente (alvo 5.392 MB com 5.382 MB disponíveis; teto de workspace
≈ 4 GB derivado dela) e que o `sqlservr` está com só ~400 MB de conjunto de trabalho, com 1,2 GB em "Memory
Compression" e o Gestor de Pedidos com 1,1 GB. Uma queda súbita da memória livre (o caixa tem 16 GB, Gestor, Edge,
WebView2, WhatsApp) derruba o alvo do SQL e esvazia o espaço de concessões. O amostrador de contadores existe para
confirmar ou derrubar isso na próxima falha.

**O que isto muda nas alternativas:**
- Aumentar o `CommandTimeout` esconderia o sintoma e prenderia o lote. Continua recusado.
- Reduzir a concessão do leitor (V1) **não basta sozinho**: pedidos de 1 MB do Teknisa também esperaram. Ajuda, mas não
  tira o leitor da fila.
- **A segunda tentativa do v3 é a proteção certa para este evento**: ele durou ~5 s; 750 ms depois do estouro a memória
  já tinha voltado (14:57:41). O v3 não muda tempo-limite, não esconde erro real (sintaxe continua falhando) e mantém
  atual / anterior / indisponível na ponte.
- **Candidata definitiva a medir:** consulta **sem concessão de memória** (sem operador de ordenação ou hash no plano),
  que nunca entra na fila de `RESOURCE_SEMAPHORE`. O laboratório desta noite já conta operadores `Sort` e mede
  `grant` por variante; se V2s ainda pedir concessão, a próxima variante é a ordenação inteira no PowerShell sobre um
  recorte por data, com prova de equivalência ao TOP 50.
- Nada aqui pede mudar configuração global do SQL Express (e não foi mudada). Reduzir a pressão de memória do Windows
  no caixa (o que mais consome é o Gestor de Pedidos) é assunto de operação, não de código: fica registrado como
  hipótese a confirmar, sem ação.

**Ordem de instalação proposta** (uma mudança por janela): Salão 07/12 → SAC 08/12 → leitor v3 numa janela própria
(09/12 05h20–05h35 é a primeira livre), se `RESULTADO_V3.json` vier `V3_PROVADO_EM_LABORATORIO`. Decisão do César.
