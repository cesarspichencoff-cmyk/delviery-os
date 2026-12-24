# Termômetro de Pausa · V1

> 23/12/2026 · Pedido do César: sinalizar o melhor momento de pausar a loja, com termômetro próprio.
> **Estado: testado em histórico real. Nunca pausa nada sozinho.** A tela dentro do DeliveryOS e o aviso por
> praça, pedidos em seguida, estão em `docs/Termometro_Pausa_Por_Praca.md`.
> A tabela de falha hora por hora e a lista de noites não estão neste arquivo porque o repositório é
> público. Elas saem de `node tools/termometro-pausa/historia.js` e da página gerada, fora do Git.

## A resposta

| | Termômetro | Sem tela nenhuma |
|---|---|---|
| **Pausar** | um pedido novo passaria de **40 min** em preparo | passou de **40 pedidos** na cozinha |
| **Reabrir** | leitura em 33 min e 32 pedidos ou menos | voltou a **30 pedidos** |
| Acerto do aviso | 13 de 15 | 14 de 16 |

Pausar só protege quem ainda não entrou. Por isso a pergunta do termômetro não é "quantos estão
atrasados?", e sim **"quanto tempo vai levar quem entrar agora?"**. Quando o atraso aparece na tela, os
pedidos atrasados já entraram faz tempo.

## 1. O que sabemos com confiança (dado real)

Fonte: 28 dias do observador do Itaim (23/11 a 22/12/2026, 26 deles com jantar), 6.965 pedidos com preparo medido. Preparo =
do minuto em que o pedido apareceu "em preparo" até o Pronto, ou até a saída se o Pronto não foi apertado.
O teste cobre 21 jantares (02 a 22/12); **cada noite foi prevista só com as noites anteriores**.

- **A causa é a fila.** 71% dos pedidos do jantar com mais de 45 min entraram com 35 ou mais na cozinha;
  10% pegaram cozinha lenta com fila menor; 19% são isolados. Cada pedido na fila soma cerca de 40 s ao
  próximo. Ter determinada praça no pedido soma de 0 a 3 min.
- **O atraso é invisível quando nasce.** Do começo da falha até três pedidos passarem de 45 min na tela
  vão 43 min (mediana de 28 blocos).
- **A leitura separa bem.** Quem entrou com leitura abaixo de 25 levou 20 min (mediana) e 2% passou de 45.
  Com leitura de 40 a 45, levou 45 min e 49% passou.
- **Outro período confirma a relação** (`nove_meses.js`, 267 dias, 70.071 pedidos, agregados): pico da
  fila × preparo médio do dia tem correlação 0,84. Dia problemático: 0 de 112 quando o pico ficou abaixo
  de 35 pedidos, 30 de 35 quando chegou a 60 ou mais.

| Regra | Avisos certos¹ | Pedidos que entraram com o sinal ligado: >35 / >45 min | Cobre dos >45 | Ligado por noite |
|---|---:|---:|---:|---:|
| **Termômetro, limite 40** | **13 de 15** | 78% / 46% | 62% | 65 min |
| Termômetro, limite 38 | 14 de 19 | 75% / 43% | 68% | 73 min |
| Termômetro, limite 42 | 12 de 13 | 78% / 48% | 54% | 55 min |
| Termômetro, limite 45 | 10 de 11 | 80% / 52% | 47% | 48 min |
| Fila 40 ou mais (volta em 30) | 14 de 16 | 79% / 47% | 59% | 61 min |
| Fila 45 ou mais (volta em 30) | 12 de 12 | 83% / 53% | 50% | 48 min |
| Esperar o atraso: 3 ou mais acima de 45 | 12 de 20 | 56% / 33% | 32% | 68 min |
| Só volume: 20 ou mais em 15 min | 16 de 28 | 70% / 38% | 49% | 50 min |

¹ Certo = os pedidos que entraram nos 15 min seguintes (3 ou mais) tiveram mediana acima de 35 min, o
"preparo longo" que a casa já usa. Pelo corte mais duro, mediana acima de 45, o termômetro acerta 6 de 15.
Sem sinal nenhum, 39% dos pedidos dessas noites passam de 35 min e 19% passam de 45.

**A regra simples de fila acerta praticamente o mesmo.** O termômetro não ganha dela em acerto. Ganha no que
diz junto: minutos, direção, motivo, tamanho da pausa, hora de reabrir e quando não confiar.

Outros resultados: "pode reabrir" certo em 13 de 14; "tudo fluindo" certo em 99% dos minutos; erro médio da
leitura 6,1 min; o aviso sai 38 min antes (mediana) de três pedidos passarem de 45 na tela.

## 2. O que é estimativa ou hipótese

- **Efeito da pausa (simulação, não medição).** Pausando no aviso, os pedidos acima de 45 min cairiam de
  808 para 463 em 21 noites, barrando 271 pedidos (13 por noite, de cerca de 202). Se o efeito da fila for
  menor ou maior do que o suposto, o resultado fica entre 420 e 537.

| Limite | Pausas em 21 noites | Barrados por noite | Acima de 45 (base 808) | Atrasos evitados por barrado, no degrau |
|---:|---:|---:|---:|---:|
| 45 | 14 | 7,5 | 555 | 1,53 |
| 42 | 17 | 9,6 | 522 | 0,77 |
| **40** | **23** | **12,9** | **463** | **0,84** |
| 38 | 33 | 16,1 | 399 | 0,96 |
| 35 | 47 | 23,4 | 299 | 0,65 |
| 32 | 68 | 32,4 | 221 | 0,41 |

  O melhor ponto está entre 38 e 45. Abaixo de 38, recusar custa mais do que salva. O número final é
  decisão de negócio do César.
- **Cortes de entrada.** O histórico não registra quem pausou. 23 intervalos sem nenhum pedido, que o acaso
  não explica, *parecem* pausas. Em 10 dos 15 avisos houve um deles depois; no meio-tempo entraram 349
  pedidos, 166 acima de 45. Reabrir com menos de 33 na cozinha foi seguido de pedidos de 27 min; com 33 ou
  mais, de 38 min.
- **"Fora do ritmo"** (10 ou mais na cozinha, 35% deles acima de 45 min e menos saídas em 15 min do que os que
  restam) baixa a confiança e impede o termômetro de dizer "calmo" ou "pode reabrir". São poucos casos: é
  proteção, não resultado provado. A terceira condição entrou em 24/12, depois do primeiro jantar no ar.

## 3. O que falta validar

1. **Se "falha" é mesmo 45 min.** Foi corte de trabalho; quem confirma é o César.
2. **Uso ao vivo.** Os números são de reprise do histórico. O primeiro jantar no ar (23/12) está em
   `docs/Termometro_Pausa_Por_Praca.md`; uma noite é pouco.
3. **O efeito real de pausar.** Só se mede pausando no aviso e registrando a hora.
4. **Noite de cozinha travada.** Em 22/12 a cozinha travou com fila pequena e a lista de pedidos não mostra
   por quê. O termômetro perdeu essa noite e a de 02/12: avisou 6 das 8 ruins (20% ou mais acima de 45).
5. **Poucas noites.** 13 de 15 tem faixa provável de 73% a 100%.

## 4. Riscos

- **Confiança demais no número.** Ele erra 6 min em média e não vê gente faltando, equipamento parado nem salão.
- **Avisar à toa.** Aconteceu em 13/12 (seguintes em 34 min) e 19/12 (25 min).
- **Envelhecer.** Os pesos são de dezembro. Mudou equipe, cardápio ou praça: rodar `backtest.js` e revisar.
- **Almoço não está coberto.** O atraso ali não vem da fila; o motor só observa e diz isso.

## 5. Próxima ação mais segura

A proposta era ligar em sombra, sem mostrar à equipe. Em 23/12 o César decidiu que ele aparece no DeliveryOS e
também sugere por praça. O que foi feito, o que falta e como publicar: `docs/Termometro_Pausa_Por_Praca.md`.

## 6. O que não fazer agora

- Não ligar pausa automática no iFood. A máquina mostra, a pessoa decide.
- Não mostrar aviso no almoço.
- Não trazer de volta o que já foi testado e reprovado (abaixo) sem dado novo.

## Como funciona

`leitura = 13,1 + 0,54 × pedidos na cozinha + 0,36 × entradas em 15 min + 0,50 × ritmo da noite`

*Ritmo da noite* é quanto os pedidos que já saíram hoje passaram do esperado para a fila que pegaram; começa
em zero, cresce com a prova e esquece em cerca de uma hora. A leitura precisa se sustentar por 2 min.

| Estado | Quando | Consciência |
|---|---|---|
| calmo · enchendo | abaixo do limite | silêncio · ambiente |
| **pausar** | passou do limite; no máximo 15 min | **foco** |
| segurar · acima | entrada parada há 8 min · segue acima | ambiente |
| **voltar** | leitura 33 e 32 na cozinha | foco curto, só se a entrada estava parada |
| observando · sem leitura | almoço · lista velha, bloqueada ou ausente | declara que não sabe |

É um motor separado: não toca em `motor.js` nem em `decisao.js`. Não usa dado de pessoa.

## Testado e deixado de fora

- Contagem regressiva "chega ao limite em N min": errou 17 de 26. Removida.
- Ritmo de saída, idade mediana, pedidos parados e modelo mais complexo (árvores): não melhoraram ou
  gritaram à toa.
- Praça, equipe escalada, salão e reservas: não explicaram as noites lentas neste lote (talvez o salão, em 04/12).

## Como refazer

O lote fica fora do Git (`docs/Inventario_Dados_Primarios.md`, `sombra_itaim_2026-12`).

```bash
node tools/termometro-pausa/testes.js      # 62 provas do motor, das praças e das falas, sem o lote
node tools/termometro-pausa/historia.js    # hora por hora, motivos, cortes prováveis
node tools/termometro-pausa/backtest.js    # acerto, comparação de regras, simulação, pesos
node tools/termometro-pausa/nove_meses.js  # outro período (precisa da branch research/proposta-b-claude)
node tools/termometro-pausa/gerar_tela.js  # página com as noites reais → data/generated/termometro-pausa/
```
