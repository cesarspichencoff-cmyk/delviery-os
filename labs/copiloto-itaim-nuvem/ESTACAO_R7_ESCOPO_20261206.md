# Estação TATÁ R7: o que integra, o que espera o César (06/12, ~03h)

No ar: **R6** (rota `/api/estacao-tata/operacional`, `station-operational-r6-20261205.mjs`, dentro da linhagem da h).
Só agregados: Salão (`mesas_observadas`, `linhas_observadas`) e Delivery (`em_preparo`, `prontos`, `em_rota`,
unidades por praça). Delivery dá 503 `SOURCE_UNAVAILABLE` fora do turno porque o leitor fecha às 23h05 por desenho.

| Área | Fonte real hoje | Situação | Pode seguir sem o César? |
|---|---|---|---|
| Salão | leitor Salão v120 (`OBSERVED_SHADOW`) | R6 no ar, 200 com métricas | sim, já está |
| Delivery | `gestor_status` + `production_tv` | R6 no ar, 503 fora do turno, por desenho | sim, já está; prova no turno |
| Gerência | só `gerencia-teste-r75.mjs`: acesso de teste que **venceu em 02/12 03h00Z** | sem superfície própria | só leitura do que Salão e Delivery já dão; acesso novo é permissão → César |
| Etiquetas | `impressao-itaim.js` (bobina 80 mm do caixa, só com toque e confirmação) | existe na Copiloto, fora da estação | sim, como atalho de leitura; impressão segue humana |
| Academia | `Estrutura_Minima_Academia_V1_L8.md`: "funciona em papel", "Onda 1 independente de integração" | sem dado nem superfície | **não**: Treinamento, Q-004 |
| Escalas | nenhuma | — | **não**: RH, Q-004; dado pessoal de funcionário (LGPD) |
| Comunicados | nenhuma | — | **não**: Gestão, Q-004 |
| Refeitório | nenhuma | — | **não**: RH, Q-004 |

**Por que parar:** a Q-004 ("CRM, Evolução, Treinamento, RH e Gestão são módulos do DeliveryOS?") está no Preservation Set
da branch, `PAUSE`, e não pode ser respondida implicitamente por código. Criar Academia, Escalas, Comunicados ou
Refeitório na estação seria essa resposta. Abas vazias "fonte não conectada" também não: seria um painel sem fonte,
o que a constituição recusa.

**O que destrava:** resposta explícita do César à Q-004. Se for "são módulos", cada área ainda precisa de uma fonte
real (quem escreve a escala? onde vive o comunicado?) antes de virar tela, pelo mesmo ciclo
bruto → inventário → parser → validação → relatório → aprovação.
