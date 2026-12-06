# R84 — por que o batimento parou em 05/12 20h52 (diagnóstico, 06/12 ~02h50)

Só leitura: `wrangler versions view`, `d1 execute` (SELECT), `wrangler tail` sem filtro por 100 s. Nada escrito.
O caixa NÃO foi lido nesta etapa (Desktop Commander sem autenticação).

## Fatos (com a medição)
| # | Fato | Como |
|---|------|------|
| F1 | A versão no ar (d7559efb) tem `APP_R84_ENABLE="true"` e `READER_BRIDGE_PUBLIC_KEY` de 64 hex. | `versions view --json` (só nomes/tipo/tamanho) |
| F2 | O runtime R84 do caixa **continua chamando**: 16 `POST /api/actions/bridge` em 100 s, **16/16 com 400**. No mesmo intervalo, 4+4 ingestões do leitor (mesma máquina) com 200. | `wrangler tail --format json`, contagem por rota+status |
| F3 | Último envelope aceito: `issued` = 1796514772272 (relógio do caixa), batimento = 1796514757338 (relógio do servidor) → **+14 934 ms**; a tolerância da ponte é ±15 000 ms. | `SELECT` em `app_action_r84_nonce` / `_heartbeat` |
| F4 | Nenhum pedido chegou a `acceptNonce` desde 23h54m52Z de 05/12: a linha do nonce de 23h52m52Z sobrevive, e cada aceite apaga as de mais de 120 s. Logo o 400 vem **antes** do nonce: formato, `schema`/`unit`/`kind`, ou `|issued−now|>15 s`. | idem |
| F5 | Não houve deploy às 23h52Z: f0c90e87 entrou às 23h36Z e aceitou batimentos por 16 min. | `deployments list` |
| F6 | `app_action_r84` está **vazia**: nenhuma ação (Pronto, duas sacolas) foi preparada por este caminho neste banco, nunca. "Recuperar a automação" é ligar pela primeira vez, não restaurar. | `SELECT state, COUNT(*)` |

## Hipóteses (não provadas)
- **H1 (líder): relógio do caixa à frente do Cloudflare por mais de 15 s.** F3 mostra +14,9 s no último aceite. Contra: o leitor detalhado recusa `issued_at` no futuro (`date(x,now)` = `x<=now`) e é aceito. Isso só fecha se o leitor não carimbar `Date.now()` cru, o que não foi conferido (nenhuma correção de relógio no repositório).
- **H2: o envelope do runtime mudou às 20h52** (processo da 5397 reiniciado com outra versão do R84): campo a mais ou a menos, ou `schema` diferente.

## Prova que decide (leitura no caixa, ~2 chamadas)
1. `node -e` no caixa: `Date.now()` contra o cabeçalho `Date` de `GET https://tata-delivery-os.tata-selecao.workers.dev/`, 3 amostras, e `w32tm /query /status`.
2. Log do runtime `actions-app-r84-runtime.cjs`, só o `state` e o status das respostas, sem corpo.

## Correção, por hipótese, e quem decide
- H1: ressincronizar o relógio do Windows do caixa (`w32tm /resync`). É configuração de sistema → **Q-033**, PAUSE.
  Não alargar a tolerância de 15 s no servidor: é controle anti-replay de um caminho que escreve em pedido real.
- H2: ajuste no runtime R84. É caminho de ação, com homologação supervisionada.
- Em ambos: ligar Pronto e duas sacolas só em ensaio supervisionado (`pronto-duas-sacolas-r38`, laboratório V124),
  nunca em teste não supervisionado.
