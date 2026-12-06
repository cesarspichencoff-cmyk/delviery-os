# Automações iFood (Pronto e aviso de sacolas): ensaio supervisionado (06/12/2026)

Nada aqui é novo. Este roteiro **recupera** o que já estava decidido e executado no caixa, e diz o que falta.

Fontes, lidas no caixa:

- `DeliveryOS-Nucleo-Lab-38670f46/ROTEIRO_ACEITE_EXCLUSIVO_AUTOMACOES_20261130.md`;
- `CHECKPOINT_ACOES_ANTI_REPETICAO_20261202.md` (R80 a R84);
- o livro de ações e a telemetria do R83.

## 1. O que já está decidido (não refazer)

- **Escopo, pelo César em 02/12:** o Pronto e o aviso dependem só do Gestor e do usuário. Não passam pelo Teknisa,
  pelo turno de entrega nem pela conciliação.
- **R83 é o executor, e o R84 é o transporte do app até ele.** Os dois estão no ar desde 02/12 23h32 (gateway 5397
  `d680400f…`). O app tem a área "Pronto rápido" em Delivery/Sacolas. O usuário escolhe o pedido pelo código iFood de 4
  dígitos e dá a confirmação física explícita.
- **Próximo passo, segundo o checkpoint:** uso normal pelo usuário no expediente, com leitura atual. O checkpoint diz
  para **não** pedir novo teste supervisionado por chat e **não** reconstruir o R83 nem o R84.
- **Automáticos desligados.** O R55 só deixa ligar depois de 3 Prontos + 1 aviso **provados** e de 24 h sem nenhum
  INCERTO aberto. Esse portão não pode ser afrouxado.
- **INCERTO nunca é repetido automaticamente.** O método `revisar()` do núcleo só aceita INCERTO. FALHOU não se apaga
  do livro.

## 2. Estado medido hoje (`conferir-acoes.cjs`, só leitura, 15h33Z)

O livro de ações tem 12 registros, todos de 02/12, e o último é de 22h28 BRT:

| Tipo | Quantos |
|---|---|
| PRONTO | 5 |
| AVISO | 7 |

| Estado | Quantos |
|---|---|
| ENVIANDO | 5 |
| FALHOU | 2 |
| INCERTO | 2 |
| JA_PRONTO | 2 |
| FEITO_HUMANO | 1 |

**Nenhuma ação desde 02/12.** Nenhum Pronto e nenhum aviso foram **provados** pelo robô:

- os dois JA_PRONTO tinham o evento nativo **antes** do clique;
- o #5834 foi confirmado pelo usuário, o que não é prova dupla automática.

R84: transporte CONNECTED/IDLE a cada leitura de hoje.

## 3. O ensaio (cada passo com quem faz)

1. **Usuário, no expediente:** abre um pedido **novo** e vigente no app, em Pronto rápido. Para o aviso, o pedido
   precisa ter 2 ou mais sacolas conferidas na embalagem. O usuário confirma fisicamente e aciona **uma** vez. Não pode
   ser nenhum dos pedidos de 02/12.
2. **Usuário:** confere no Gestor se o Pronto ou o aviso aconteceu.
3. **Leitura, depois:** rodar `node conferir-acoes.cjs <hora-do-ensaio-ISO>` no caixa. O resultado tem de ser 1
   registro novo no livro e as etapas da telemetria. Se der INCERTO: não repetir. O usuário confere no Gestor e a
   revisão é humana.
4. **Conta para o portão do R55:** só um registro com prova do robô, isto é, um evento nativo **depois** do clique.
   JA_PRONTO e FEITO_HUMANO não contam.

O critério de 3 Prontos + 1 aviso exige pedidos distintos, um de cada vez, e cada um precisa de recibo. Ligar o
automático depois disso continua sendo decisão do César, já expressa: ligar só depois do portão.

## 4. O que o Claude não faz

O Claude não aciona Pronto nem aviso, não ensaia em teste não supervisionado, não repete pedido, não edita o livro e
não liga automático.
