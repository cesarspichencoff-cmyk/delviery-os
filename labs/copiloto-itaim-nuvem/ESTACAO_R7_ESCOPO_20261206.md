# Estação TATÁ R7: o que integra, o que espera o César (06/12, ~03h)

No ar: **R6** (rota `/api/estacao-tata/operacional`, `station-operational-r6-20261205.mjs`, dentro da linhagem da h).
Só agregados: Salão (`mesas_observadas`, `linhas_observadas`) e Delivery (`em_preparo`, `prontos`, `em_rota`,
unidades por praça). Delivery dá 503 `SOURCE_UNAVAILABLE` fora do turno porque o leitor fecha às 23h05 por desenho.

> **Superado pela Q-034 (abaixo).** A tabela e o "por que parar" a seguir são o retrato das 03h, antes da
> decisão do César. Academia, Escalas, Comunicados e Refeitório **não** dependem mais da Q-004: a Q-034 autorizou
> integrar o que já existe. A Q-004 segue aberta só para *módulos novos do DeliveryOS*.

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

## Depois da Q-034 (06/12, ~05h, César)

**Decisão:** integrar as funcionalidades que já existem nas duas estações, Salão e Delivery. Isso não autoriza criar
módulos novos nem reimplementar o que existe. A Q-004 continua aberta, e esta resposta não a responde. A proveniência
está em `docs/execution/PERGUNTAS.jsonl` (Q-034).

| Área | Como entrou | Onde | Prova |
|---|---|---|---|
| Academia | passagem para `tata-academia-jogo.vercel.app` | hub Operação (Salão e Delivery) e Central de gestão, grupo "Casa Tatá" | `qa/casa-tata.test.mjs` 11/11 |
| Escalas | passagem para o Portal Líderes (`rh/escalas.html`) | idem | idem |
| Comunicados | passagem para o Portal Líderes (`rh/comunicacao.html`) | idem | idem |
| Refeitório | passagem para o cardápio da Tatá House no Portal Líderes | idem | idem |

Regras travadas por teste:

- só esses quatro endereços;
- abrem em aba nova, sem referrer nem opener;
- nenhum parâmetro de sessão, pedido ou loja vai junto;
- as TVs não recebem o grupo.

Nenhum dado de escala ou de funcionário entra no DeliveryOS: cada sistema de origem pede o próprio acesso. O toque foi
medido: os hubs de Operação e Gestão têm 347 alvos, nenhum abaixo de 48 px (`toque-0612/RECIBO_REVISAO_I.json`).

**Não integrado, e por quê:**

- **O cliente da Estação TATÁ** que consome `/api/estacao-tata/operacional` não está neste repositório nem no lab da
  R6 (`cloudflare-access-d1-lab-20261124` só tem o Worker, o preflight e o diagnóstico). A R6 continua só com agregados
  de Salão e Delivery. Pôr as quatro passagens na tela da própria estação exige o código desse cliente. Acrescentar um
  campo que ninguém renderiza não seria integração.
- **A publicação** sai com a revisão i, depois da sonda do turno. A revisão h segue no ar.
