# Copiloto Itaim — revisão 06/12-e: a lista do delivery deixa de sumir na fonte

**Publicada** em 05/12/2026 às 23h39 BRT. Versão do Worker `e8000da5-0504-4a81-bc69-fde3c6e2166c`, servindo 100%.
**Rollback:** `f95570b6-577b-464c-936b-fdb8047ecc40`, a revisão d.

| Item | Valor |
|---|---|
| Assets | digest `15028dc031c2da5ae86e70b39f348206bf8536913b733912580621e4315311a1`; 3 alterados (`operacao-real.js`, `surfaces/continuidade-lista.js`, `surfaces/prazos-vigencia.js` novo) |
| Servidor | 3 módulos novos: `delivery-vigente-20261206.mjs`, `worker-session-r101-vigente.mjs`, `worker-revisao-0612-e.mjs` |
| Gerador | `labs/copiloto-itaim-nuvem/revisao-0612-e/gerar-servidor.cjs`, por âncora |
| Grafo antigo | idêntico ao manifesto f0c90e87, conferido no publicador |
| Banco | tabela **aditiva** `reader_delivery_vigente` (uma linha, `CREATE TABLE IF NOT EXISTS`); nenhuma tabela existente alterada; a versão anterior simplesmente não a lê |
| Smoke | `[200,303,401,405,403]` antes e depois |
| Ingestão | depois do deploy, o D1 aceitou pacotes das 23h39:54 e 23h40:16 |
| Recibo | `labs/copiloto-itaim-nuvem/revisao-0612-e/RECIBO_REVISAO_0612_E.json` |

## As duas ocorrências de 05/12 — causa provada

A sonda ao vivo tirou 40 amostras em 40 minutos. Em 2 delas a lista veio `UNKNOWN`, nas duas com o leitor `HEALTHY` e
o último lote há 16 s e há 3 s. Nas duas, a amostra anterior estava 148 s e 136 s sem nenhum pedido mudar, e o pacote
seguinte já trazia a lista.

**Duas travas somadas, ambas medindo a última MUDANÇA e não a última LEITURA:**

1. **Caixa.** A ponte do leitor manda `delivery: UNKNOWN`, sem pedidos, quando nenhum pedido muda há mais de 180 s. Ela
   tira junto os blocos que dependem da lista: revisões, consulta comercial, embalagem e contexto. Visto no D1 nas duas
   amostras, com `pedidos: 0`.
2. **Nuvem.** O Worker montava `delivery` com `deliveryObserved(v)` no relógio real. Uma lista que chegava ao D1 com
   150 s sem mudança saía da API como `UNKNOWN` poucos segundos depois.
   - Reproduzido com o pacote real das 21h06: 85 s depois da captura, já 189 s desde a última mudança, a lista sumia.

A revisão d só cobria isso no aparelho que já tinha a lista guardada. TV recém-aberta, aba nova ou aparelho trocado
ficavam sem lista.

## Correção na fonte

**Servidor** (`delivery-vigente-20261206.mjs`), a mesma regra que a tela já usava:

- **Validade da lista.** Vai até o último lote que o leitor provou ter lido, pela `delivery_health` assinada (HEALTHY e
  com progresso recente). A avaliação usa a lente da captura.
- **Lista cortada pelo caixa.** Se o pacote chega sem lista e o leitor prova que releu, a API devolve a última lista
  válida guardada na ingestão, nestas condições:
  - mesmo dia de São Paulo;
  - no máximo 15 min desde a captura dela;
  - `vigencia_servidor.carregada` com a hora dessa captura.
- **Nada rejuvenesce.** Pedidos, carimbos e prazos ficam como a fonte mandou.
- **Falha isolada.** Guardar nunca muda a resposta da ingestão. Tabela ausente desliga a continuidade e nada mais.

**Tela:**

- A lista carregada pelo servidor mostra o aviso "Lista de pedidos das X · nenhum pedido mudou desde Y · leitor
  saudável" e não reinicia a janela de 15 min.
- Prazos com lista carregada passa a classificar como estava na leitura da lista.
  - O prazo que venceu depois disso entra em "Prazo atingido · conferir".
  - Sem isso, a evidência de 90 s de cada pedido envelhecia e a tela mostrava "Prazo atingido · 0", calando o 1149
    vencido.
  - A regra de evidência não foi afrouxada: o que já estava "a conferir" continua "a conferir".

## Provas

| Teste | Classe | Resultado |
|---|---|---|
| `qa/vigente.test.mjs` | sintético + derivado do real | **40/40**; reproduz a trava da nuvem antes de corrigir |
| `qa/mutantes-vigente.cjs` | | **10/10** mortos |
| `qa/vigente-integracao.mjs` | receptor publicado + SQLite real + Ed25519 real + pacote real | **14/14** (detalhe abaixo) |
| `qa/prazos-vigencia.test.mjs` | sintético | **14/14**; reproduz "Prazo atingido · 0" |
| `qa/mutantes-prazos-vigencia.cjs` | | **7/7** mortos |
| `qa/continuidade.test.mjs` | sintético | **36/36** |
| `qa/mutantes-continuidade.cjs` | | **11/11** mortos |
| Navegador, aba nova, pacote cortado | derivado do real | Prazos com aviso, 1 atingido (1149), 1 em 5 min, 26 posteriores, iguais à leitura das 21h06; Sacolas, Expedição e Delivery abrem |
| `qa-tempo` calmo_real | 480 s | 0 s de ausência em 6 telas |
| `qa-tempo` intermitente | | sem ausência |
| `qa-tempo` leitor parado | | lista cai depois de ~10 min, como projetado |
| Expedição / Sacolas / Tatá | | 31/31, 16/16, 17/17; mutantes 10/10 e 7/7 |
| QA de 05/12 | | 19/22, as mesmas 3 de antes (2 mudanças intencionais e o pedido de fontes externas, pré-existente) |

O teste de integração percorre este caminho:
1. O pacote assinado entra (200) e a lista é guardada.
2. O pacote cortado entra (200) e não sobrescreve a lista guardada.
3. Reproduz: o Worker publicado responderia `UNKNOWN`.
4. A API devolve as 244 entregas, carregadas e com a hora das 21h06.
5. Replay recusado.
6. Sem a tabela, a ingestão segue 200 e a API cai como antes.

**Não provado ainda: PRODUÇÃO com o leitor aberto.** O leitor de delivery fecha às 23h05 por desenho. A partir do
primeiro pacote com lista em 06/12, `reader_delivery_vigente` deve ter uma linha:

```
SELECT sequence,captured_at FROM reader_delivery_vigente
```

E a sonda de 40 min não deve ver a API sem lista com o leitor saudável.

## Outras frentes

- **Identidade da comanda na lista carregada.** Aparece "Comanda —", porque o bloco que prova a comanda vem cortado
  junto com a lista. A regra do projeto proíbe deduzir a comanda do código do iFood. Expedição e Tatá seguem com a
  comanda vinda da produção.
- **Outra frente publicando no mesmo Worker.** A "estação Tatá R6" subiu `8bcd8edd` às 23h20 sobre a `f95570b6` e voltou
  sozinha às 23h21 (`RECIBO_ESTACAO_TATA_R6_20261205.json` no lab: ROLLED_BACK, delivery 503 depois das 23h05).
  - Ela usa `wrangler.estacao-tata-r6-release.json`, cujo `main` não é o desta revisão.
  - Se publicar de novo assim, **desfaz o servidor da revisão e**. Precisa partir de `e8000da5`.
- **R84.** `app_action_r84` vazia e heartbeat parado desde 20h52:37, com a ponte do leitor fresca. Nenhuma publicação
  do Worker coincide: as publicações foram às 20h36, 21h41 e 23h20. A causa está no runtime do gateway 5397, no caixa.
- **SAC.** O cliente consome `atendimento`, mas nenhum pacote o traz: 0 de 40 na sonda. O produtor fica no caixa.
- **Caixa.** O canal é o Desktop Commander, que pede autorização em `/mcp`. SAC, R84 e a ficha de Entregas dependem dele.
