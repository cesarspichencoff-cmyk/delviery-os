# V7.18 — respostas de 18/12, geometria do V124 e mapa corrigido (18/12/2026)

> Candidato **REVIEW ONLY**. Nada foi instalado no caixa, nada foi impresso, nenhum SQL, nenhuma mudança
> na trava da PR #135. Os pedidos dos testes são **fictícios**. Os números do caixa são **agregados**
> (contagens e nomes de produto do cardápio), lidos em memória, sem gravar nada no host.
> Este documento **substitui o mapa de decisões** do V717 (`V717_MOTOR_CANDIDATO_E_MAPA_DE_DECISOES_20261218.md`, §3).

## 1. O que o César já tinha respondido (e eu perguntei de novo)

Duas das perguntas do mapa V717 já tinham resposta. Elas não deviam ter voltado para ele:

| fonte | o que diz | onde está |
|---|---|---|
| 06/11 | Missoshiro: sem kit; vai em sacola P própria, separado dos frios. 1P: 750 + Kit p/1 + M | `docs/comandas/REGRAS_HUMANAS_CONFERENCIA_MISSOHIRO_COMBINADO_P1_20261106.md` |
| 26/11 | medidas das sacolas e caixas, simulador de encaixe, casos de referência (450+750 frio = M; 450 frio + 650 quente = M com separação; Ebi Spicy/Shitake/Shimeji/Gohan = 650; Grelhados = 1.500 quente) | lab V124 no caixa; cópia de código em `labs/v124-geometria-20261126/` |
| 18/12 | 750 sozinha = sempre M · Carpaccio de Salmão sozinho = Kit Simples · Tuna Shisso sozinho = Kit Simples · Mochi e Tatá Chocolate viajam frios · Missoshiro nunca vai junto com outros pratos | esta conversa |

A falha foi de busca, não de dado: o lab V124 e a regra de 06/11 não foram consultados antes de montar o mapa.

## 2. O que mudou

| peça | V717 | V718 |
|---|---|---|
| motor (tata-academia, branch `claude/sharp-allen-teb94a`) | `f60b03a` | `e028261` · blob `989b171f…` · sha256 `95569e32…` |
| leitor | `v717_motor20261215_REVIEW_ONLY` | `v718_motor20261218_REVIEW_ONLY` (blob `e420294d…`): v717 + ponte Mochi/Tatá Chocolate frios, **só** na Cozinha e só se o motor já os classifica como isopor/sobremesa |
| fixture | `packaging-current-candidate-f60b03a.js` | `packaging-current-candidate-e028261.js` |

No motor `e028261`:
- caixa 750 sozinha → M (FACT, 18/12); par 450 frio + 750 frio → M (26/11);
- 450 frio + 650 quente → **1** sacola M com separação interna (26/11);
- Ebi Spicy, Shitake, Shimeji, Gohan → 650; Grelhados de Frutos do Mar → 1.500 quente (26/11);
- Missoshiro: sem kit; sacola P própria somada às sacolas do resto do pedido (06/11 + 18/12). Mais de um
  Missoshiro → contagem continua **não FACT** (ninguém disse se dois vão na mesma P);
- Carpaccio de Salmão ×1 sozinho e Tuna Shisso ×1 sozinho → Kit Simples (18/12). ×2 ou misturado → não FACT;
- Mochi Individual e Tatá Chocolate → frio (18/12).

## 3. Provas

| prova | resultado |
|---|---|
| `tests/registro_14_10.mjs` (Academia) | 103/103 |
| `tests/embalagem.mjs` (Academia) | 125/125 |
| corrente `npm test` da Academia, passo a passo | 67/72, as mesmas 5 falhas de antes |
| `node tools/verificar_comandas_v718_motor_respostas_1812_offline.cjs` | 36/36 (inclui reversão byte a byte para o v717) |
| mutação: tirar a trava da estação Cozinha | cai para 29/36 |
| mutação: tirar Mochi Individual da lista fria | cai para 27/36 |
| v717 continua | 31/31 |

Um bug foi pego pelo verificador antes do commit: 2 Missoshiros sozinhos faziam o motor entrar em recursão infinita.
Corrigido em `e028261`, com 2 testes de regressão.

## 4. O simulador de geometria V124 **não** virou regra

`node labs/v124-geometria-20261126/backtest_casos_cesar.mjs tools/fixtures/packaging-current-candidate-e028261.js`

| | acerta os casos decididos pelo César |
|---|---|
| simulador V124 sozinho | **8/19** |
| motor da Academia | 19/19 (trivial: esses casos estão escritos nele) |

Nos 11 erros o simulador quase sempre escolhe sacola **maior** (G no lugar de M, ou duas sacolas no lugar de uma).
Também há conflito interno: B13 (650 frio + 650 quente + lata → P+P) contra D2/Exec+Nasu (uma G).
Variações de folga testadas: nenhum perfil passou de 14/19. Três caixas (pote, 450, lata) são hipótese, não medida.

Conclusão: o que deixa o leitor preciso são as **respostas diretas** do César, não a geometria. O simulador fica
como laboratório, fora do caminho que decide.

## 5. Medição no caixa (só leitura, 18/12/2026)

Últimos 7 dias, última revisão de cada pedido: **2006 pedidos**.

| cenário | prontos | % |
|---|---|---|
| gravado hoje (leitor + motor instalados) | 378 | 18,8 |
| v717 | 477 | 23,8 |
| **v718** | **675** | **33,6** |
| v718, se o turno/serviço estivesse resolvido | 679 | 33,8 |

### Mapa corrigido: pedidos travados por uma única pergunta

| trava | pedidos | estado |
|---|---|---|
| quente + frio: 1 ou 2 sacolas | 87 | ver H2 abaixo |
| combinação de kit não julgada (genérica) | 54 | aberta |
| Shimeji e Shitake: classificação | 48 | **já tem regra (01/11)**; entra quando for promovida |
| 750 com 2 ou mais caixas | 44 | ver H1 abaixo (a 750 **sozinha** já está resolvida) |
| Carpaccio de Salmão **misturado com outros itens**: kit | 35 | aberta |
| Salmão/Atum 2 Pessoas | 28 | **já tem regra (01/11)** |
| Tuna Shisso **misturado**: kit | 20 | aberta |
| Batera de Salmão: kit | 19 | aberta |
| misturas frias de kit (temaki+enrolado, sashimi+dupla…) | 96 só entre as 30 travas mais frequentes | abertas, uma por combinação |

**Correção minha:** no V717 escrevi "Carpaccio de Salmão **sozinho** leva qual kit? (35)". Os 35 pedidos são
Carpaccio **junto com outros itens**. A pergunta estava mal escrita. A resposta de 18/12 (sozinho = Kit Simples)
foi integrada, mas não libera esses 35. O mesmo vale para os 20 da Tuna.

## 6. Duas propostas tiradas dos casos do próprio César (só medidas, **não** são regra)

Pedidos que só ficam travados por sacola e que cada padrão liberaria:

| | padrão | casos dele que sustentam | contra-exemplo | libera |
|---|---|---|---|---|
| **H1** | só frio, maior caixa 750, até 3 caixas → **1 sacola M** | 8332, B3, B5, B6, B8, Exec+Temaki, Exec+Sashimi (todos M) | nenhum | **42** |
| **H2** | quente 1.500 → G própria + frio separado; quente 650 (até 2) + frio até 750 → **1 sacola** | D2, D3, D5, Exec+Nasu, Kids, par 26/11 | **B13** (650+650+lata → P+P) | **77** |
| | H1 ou H2 | | | **119** → 794/2006 (39,6%) |

H2 tem um contra-exemplo nos próprios casos. Por isso ele **não** entra sem o César dizer se o B13 é exceção
(a lata?) ou se a regra é outra.

## 7. O que **não** foi feito (portões do César)

- Trocar a trava do motor da PR #135 (26 arquivos fixam `3167c309`/`1e4cf247`).
- Apontar manifesto e release-hold para v718: hoje nomeiam v714.
- Promover as regras de 01/11 (Shimeji/Shitake, 2P) ou H1/H2.
- Instalar no caixa, imprimir, publicar a Academia (`evolucao/v33-product-pass` intocada em `6396427`).
