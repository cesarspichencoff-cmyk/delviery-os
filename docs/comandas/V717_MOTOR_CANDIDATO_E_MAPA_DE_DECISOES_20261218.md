# V7.17 — motor candidato, classificação estendida e mapa de decisões (18/12/2026)

> Candidato **REVIEW ONLY**. Nada foi instalado no caixa, nada foi impresso, nenhum SQL, nenhuma
> mudança na trava da PR #135. Os pedidos dos testes são **fictícios**. Os números do caixa abaixo
> são **agregados** (contagens e nomes de produto do cardápio), lidos em memória e sem gravar nada no host.

## 1. O que mudou

| peça | antes | agora |
|---|---|---|
| motor de embalagem | instalado `1e4cf247…` (tata-academia 6396427, 07/10) | candidato `c4c2d3c5…` (tata-academia `f60b03a`, branch `claude/sharp-allen-teb94a`): registro 14/10 + respostas de 15/12 + Missoshiro sem Kit Quente inventado |
| leitor | `v716_isolated_REVIEW_ONLY` (intocado, blob `ce6ec4fc…`) | `v717_motor20261215_REVIEW_ONLY`: idêntico ao v716 + duas diferenças declaradas |
| fixture | `tools/fixtures/canonical-packaging-v63-pinned.js` (intocado) | `tools/fixtures/packaging-current-candidate-f60b03a.js` (blob `9b5137ff…`) |

Diferenças do v717 sobre o v716 (o verificador remove as duas e confere que volta **byte a byte** ao v716):

1. Só executa o motor candidato `c4c2d3c5…`. O instalado é recusado antes de executar.
2. A ponte "nome exato → FACT do motor + rota da impressora" passa a aceitar:
   - `caixa_fixa` (Carpaccio) só na rota Duplas;
   - `selada_650` fria (Tartar, Tuna Shisso, Ceviche) só em Duplas/Enrolados;
   - `combinado` (ex.: Salmão/Atum 1 Pessoa) só nas impressoras Combinados (00003/00009), com estação `combinados`;
   - Missoshiro em isopor só na Cozinha, porque o registro 14/10 (A4) diz que ele é **quente**.

   **Fora, de propósito:** Mochi, Tatá Chocolate, Choux e Cookie. Eles imprimem na Cozinha (00002), e o
   motor lê a estação Cozinha como **quente**. Ninguém declarou a temperatura dessas sobremesas.

As regras exatas do César de 01/11 continuam vencendo a ponte: o teste do Ceviche prova isso.

## 2. Prova offline

`node tools/verificar_comandas_v717_classificacao_motor_candidato_offline.cjs` → **31/31**: os 21 testes
do v716, mais a reversão byte a byte, mais 9 pedidos fictícios.

Pedidos fictícios e o que o motor devolveu:

| pedido | classificação | embalagem |
|---|---|---|
| 2× Carpaccio de Salmão | caixa_fixa / duplas | 1 caixa 750 + sacola M; kit UNKNOWN |
| 4× Carpaccio de Salmão | caixa_fixa / duplas | PACKAGING_UNKNOWN (A2 vai até 3) |
| Tuna Shisso Tartar | entrada / enrolados | 650 selada + sacola P; kit UNKNOWN |
| Salmão/Atum 1 Pessoa | combinado / combinados | 750 + sacola M + Kit p/1: **sem bloqueio de embalagem** |
| Missoshiro (Cozinha) | acompanhamento_quente / cozinha_quentes | isopor; kit UNKNOWN (não inventa Kit Quente) |
| Mochi / Tatá Chocolate / Choux (Cozinha) | CLASSIFICATION_UNKNOWN | não roda |
| Carpaccio no Bar, 1P no Sushi 2, Missoshiro em Combinados, Tuna na Cozinha | CLASSIFICATION_UNKNOWN | não roda |

Mutações: cada uma tem que derrubar o verificador, e cada uma derrubou.

| mutação | testes que ainda passam |
|---|---|
| Mochi declarado quente | 24/31 |
| selada aceita Cozinha | 1/31 |
| combinado sem conferir rota | 25/31 |

Também conferido:
- v716 continua 21/21.
- Academia `f60b03a`: `registro_14_10` 83/83 (o N17 falha no motor 069eec4 e passa agora). A corrente
  `npm test` rodada passo a passo dá 67/72, com as mesmas 5 falhas que já existiam antes.

## 3. Medição no caixa (só leitura, 18/12/2026)

Últimos 7 dias, última revisão de cada pedido: **2006 pedidos**.

O primeiro passo conferiu se a simulação é fiel. O motor instalado, rodado de novo fora do leitor,
reproduziu os bloqueios de embalagem gravados em **1980/1980** pedidos (os outros 26 não tinham item legível).

| cenário | prontos | % |
|---|---|---|
| gravado hoje (leitor + motor instalados) | 378 | 18,8 |
| motor candidato, classificação de hoje | 448 | 22,3 |
| **v717: motor candidato + ponte estendida** | **477** | **23,8** |
| v717, se o turno/serviço estivesse resolvido | 479 | 23,9 |

O v717 classificou 459 linhas que hoje chegam sem classificação:

| produto | linhas |
|---|---|
| Carpaccio de Salmão | 138 |
| Missoshiro | 84 |
| Tuna Shisso Tartar | 59 |
| Coca 350 | 40 |
| Salmão/Atum 1P | 34 |
| Tartar de Salmão | 33 |
| Ceviche | 21 |
| Carpaccio de Polvo | 18 |
| Fishkatsu Kids | 13 |
| Tartar de Atum Spicy | 10 |
| outros | 9 |

Limites da medição:
- A réplica não inclui as 6 regras de 01/11. Com elas o v717 classificaria ainda mais: Shimeji e
  Shitake, Salmão/Atum 2P e Água com gás.
- A réplica não separa ROUTE_NOT_FOUND de item já classificado. Esse motivo é raro (119 em 40 mil decisões).

### Mapa de decisões: pedidos travados por uma única pergunta

> **Substituído** por `V718_RESPOSTAS_1812_GEOMETRIA_E_MAPA_CORRIGIDO_20261218.md` §5. Duas perguntas abaixo
> (750 genérica e quente+frio) já tinham resposta de 06/11 e 26/11, e "Carpaccio sozinho" estava mal escrita.

| pergunta para o César | pedidos (7 dias) |
|---|---|
| **Sacola da caixa 750 genérica: P, M ou G?** | **210** |
| **Quente + frio: quando é 1 sacola e quando são 2?** | **69** |
| Shimeji e Shitake (já tem regra 01/11; entra quando ela for promovida) | 47 |
| Carpaccio de Salmão sozinho leva qual kit? | 35 |
| Salmão/Atum 2 Pessoas (já tem regra 01/11) | 26 |
| Tatá Chocolate: temperatura/transporte | 24 |
| Mochi Individual: temperatura/transporte | 23 |
| Combinação de kit ainda não julgada (genérica) | 23 |
| Tuna Shisso Tartar sozinho leva qual kit? | 19 |

Se cada uma das duas primeiras respostas for uma **regra fixa** (não "depende de medir"), os pedidos
travados só por elas, juntas ou separadas, somam 210 + 69 + 35 = **314**. Isso levaria o total de
477 para até **791/2006 (39%)**. Se a resposta for "depende de medir", esses pedidos continuam travados,
e isso é o correto.

Combinações mais frequentes com duas ou mais perguntas: kit não julgado + quente/frio (83); kit não
julgado + 750 (54); Missoshiro sem kit + sem sacola + quente/frio (41); kit + 750 + quente/frio (36);
Ebi Spicy sem caixa + kit + quente/frio (26).

## 4. O que **não** foi feito (portões do César)

- Trocar a trava do motor da PR #135 (26 arquivos fixam `3167c309`/`1e4cf247`).
- Apontar o manifesto e o release-hold para v716/v717: hoje eles nomeiam v714.
- Instalar qualquer coisa no caixa, imprimir, promover as regras de 01/11 ou de 14/10 a FACT do leitor
  instalado, publicar a Academia (`evolucao/v33-product-pass` intocada em `6396427`).
