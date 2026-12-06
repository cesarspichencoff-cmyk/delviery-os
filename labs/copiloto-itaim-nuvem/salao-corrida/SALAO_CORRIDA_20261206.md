# Salão — corrida entre o recibo e o feed (06/12/2026)

## 1. Causa

Cada arquivo do Salão já é publicado de forma atômica: o coletor v113 escreve um temporário e troca com
`[IO.File]::Replace`, e o materializador v119 faz temporário + `rename`. O problema é que são **dois** arquivos, em dois
momentos. O coletor troca o `latest.json` por volta de :03 de cada minuto, e o materializador troca o
`latest-feed.json` 1–2 s depois. A `lerSalao` (reader v120 r6) já confere se as duas pontas são da mesma geração: cursor
com o SHA do recibo, digest do recibo dentro do feed e releitura final dos dois arquivos. Quando algo muda no meio, ela
devolve `UNKNOWN` com `SOURCE_CHANGED`, `CURSOR`, `RECEIPT`, `FILE` ou `READ_OR_PARSE_FAILED`.

Ela **detecta** a mistura de gerações corretamente, mas **desiste** já na primeira leitura.

## 2. Alternativas comparadas

| Alternativa | Leitores existentes | Complexidade | Veredito |
|---|---|---|---|
| Espera fixa de 1,5 s antes de ler | Mesmos | Mínima | Recusada (o César vetou). Atrasa toda leitura, inclusive as boas, e não garante nada se o materializador demorar mais. |
| Publicação atômica dos dois arquivos juntos (diretório de geração + ponteiro único) | Todos teriam de mudar: coletor PowerShell, materializador, reader e ainda as cópias antigas do reader que outros leitores importam | Alta | Recusada. É a solução "certa no papel", mas mexe no produtor, em produção, para um problema que o reader já sabe detectar. |
| Validar a mesma geração | Já existe na `lerSalao` | Zero | Mantida como está: é ela que decide se uma leitura vale. |
| **Releitura limitada, só nos motivos de leitura rasgada** | Mesma forma de objeto; nenhum campo novo | Uma função de 10 linhas | **Escolhida.** Só os 5 motivos transitórios disparam nova leitura. As esperas são 250, 600 e 1000 ms, com prazo. Qualquer outro motivo volta na hora, como hoje. |

O módulo é `ler-salao-estavel.mjs`. Os testes estão em `ler-salao-estavel.test.mjs`: **19/19**, com **8 mutantes,
todos mortos** (reler em qualquer UNKNOWN, uma releitura só, `agora` fixo, devolver a primeira leitura, orçamento de
0,85 s, sem espera, sem prazo, prazo frouxo).

A releitura do delivery (`r77c`) já tinha um `salonFallback`: uma releitura **imediata e única**. A instalação aproveita
esse mesmo ponto. Não cria um mecanismo paralelo.

## 3. Laboratório (no caixa, raiz própria, nunca a produção)

Os scripts ficam em `laboratorio/`. O preparo copia os recibos do dia e os estados que eles citam. Depois o escritor
publica 40 gerações reais com a **mesma** função `Atomic` do coletor e roda o **materializador real**. Dois leitores
rodam ao mesmo tempo sobre os arquivos, a cada 120 ms: a `lerSalao` real e a estável.

**Rodada 1** (12h07–12h11 SP; esperas 250+600 ms; 40 gerações):

| | amostras | rasgadas (transitórias) | OK |
|---|---|---|---|
| original | 1852 | **28** (24 CURSOR + 4 SOURCE_CHANGED) | 1790 |
| estável | 1823 | **2** (CURSOR) | 1790 |

O problema foi **reproduzido**. A releitura recuperou 26 das 28 leituras rasgadas. O escritor mediu o intervalo entre
o `latest.json` e o feed: **1583–1662 ms**. Esperas que somam 0,85 s não cobrem esse intervalo, e daí vieram as 2 que
sobraram. As esperas passaram a [250, 600, 1000], que somam 1,85 s.

**Rodada 2: abortada por mim às 12h15.** Às 12h09 o coletor do Salão começou a adiar por `DELIVERY_NOT_HEALTHY`
(proteção do delivery no almoço). Às 12h12 teve um ERROR (`MethodInvocationException`) e entrou em cooldown. Voltou ao
normal às **12h16:03**. Já tinha havido um `DELIVERY_NOT_HEALTHY` às 11h59, antes de qualquer laboratório meu, então o
adiamento do almoço existe sem mim. Mesmo assim, não consigo excluir que a carga do laboratório agravou. **Regra a
partir daqui: nenhum laboratório no caixa durante o expediente.**

**Rodada 3** (com o módulo final, que tem prazo): marcada para **23h40 SP de 06/12**, oculta, por
`janela-salao-0712.cjs --so-laboratorio`. É depois do fechamento e depois do fim da sonda (23h20). O veredito sai por
`lab-avaliar.mjs` em `salao-lab\RESULTADO_LAB_ESTAVEL.json`:

- passa só se o original reproduzir a falha;
- o estável tem de terminar com **zero** leituras rasgadas;
- o estável precisa de pelo menos 90% das amostras do original;
- a chamada mais longa do estável tem de ficar em até 2,5 s.

## 4. Prazo: a ponte mata a captura em 8 s

Medido no caixa: a captura só do Salão (`r76`) leva 160–182 ms. A do expediente com delivery (`r77c`) leva
**2,2–7,1 s**, e o pico de 7,1 s foi sob a carga do laboratório. Se 1,85 s de espera fossem somados a isso sem limite,
um Salão rasgado poderia virar `SOURCE_TIMEOUT`, e esse erro derruba a captura inteira. Por isso há o prazo
`ate: performance.timeOrigin + 6000`: nenhuma espera pode terminar depois de 6 s de processo. Sem folga, a resposta é
o UNKNOWN de hoje. A releitura nunca troca o Salão desconhecido por uma perda maior.

## 5. Instalação (preparada, não feita)

`instalar-salao-estavel.cjs` segue o padrão da releitura r7:

- grava ao lado dos originais `capture-salao-only-r76e.candidate.mjs`, `capture-gestor-integrado-r77d.lab.mjs` e
  `ler-salao-estavel.mjs`, sem tocar nos originais;
- a ponte troca **uma** linha, com os dois nomes de captura;
- a troca vale no próximo lançamento da ponte, sem reiniciar nada.

Garantias do `--instalar`:

- recusa fora da janela de 05h20 a 05h35 SP;
- faz backup e confere o SHA dos originais;
- roda cada captura nova uma vez, como a ponte roda;
- desfaz sozinho se alguma captura falhar.

`--desfazer` devolve a linha original.

`--ensaio` foi executado no caixa às 15h21Z, só leitura:

- âncoras encontradas;
- ponte em `0f2a3265…`, o "depois" do recibo r7;
- `node --check` aprovou os três arquivos gerados: r76e `f1384be3…`, r77d `b6babe9b…`, módulo `6b3ae6e0…`.

**A instalação automática na janela foi bloqueada pela política de execução desta sessão** (classificador de ações).
Ficou para decisão humana. O vigia noturno só roda o laboratório. Para instalar, depois do PASSOU, na janela de 05h20 a
05h35:

```
node C:\Users\Tata\DeliveryOS-Ensaio\claude-0612\instalar-salao-estavel.cjs C:\Users\Tata\DeliveryOS-V124-Integracao-Lab C:\Users\Tata\DeliveryOS-Ensaio\claude-0612\salao-lab\ler-salao-estavel.mjs --instalar
```

## 6. O que não está provado

- Recuperação com o módulo final (esperas de 1,85 s e prazo): só nos testes unitários. Falta a rodada 3.
- Efeito na nuvem: o Salão `UNKNOWN` por leitura rasgada deveria cair a zero. A sonda passiva mede isso depois da
  instalação.
- Que a rodada 1 não agravou o adiamento do almoço.
