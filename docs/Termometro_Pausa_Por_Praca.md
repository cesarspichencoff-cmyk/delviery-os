# Termômetro de Pausa · aviso por praça e tela no DeliveryOS

> 23/12/2026 · Pedido do César: o termômetro dentro do DeliveryOS, e que ele também sugira por praça, no tom
> "a praça X já ficou assim no histórico, confira se precisa pausar".
> **Estado: no ar no DeliveryOS do Itaim desde 23/12/2026, 15h08. O primeiro jantar foi conferido e a correção que ele
> pediu entrou em 24/12, 23h09. As duas publicações foram autorizadas pelo César. Nunca pausa nada sozinho.**
> Datas e tempos de cada praça não estão neste arquivo porque o repositório é público. Eles saem de
> `node tools/termometro-pausa/pracas.js --noites`. O termômetro da loja está em `docs/Termometro_Pausa_V1.md`.

## O que a pessoa vê

| Momento | Na tela Agora | Nas outras telas do delivery |
|---|---|---|
| Em paz | uma frase: "Tudo fluindo. Um pedido que entrar agora fica pronto em cerca de 19 min." | nada |
| Praça cheia e cozinha enchendo | "A praça Duplas já ficou assim", quantos itens tem agora, em quantas noites encheu desse jeito, quanto levaram os pedidos seguintes e **"Confira se precisa pausar."** A praça acende no mapa | o mesmo aviso, menor |
| Loja no limite | "Hora de pausar a loja", com o tempo previsto, o motivo e o tamanho da pausa | menor |
| Esvaziou depois da pausa | "Pode reabrir" | menor |
| Almoço | "No almoço ele só observa" | nada |
| 3 min sem leitura da cozinha | "Sem leitura agora" | nada |

Um aviso por vez, a loja antes da praça, no máximo 15 min cada. Não aparece em TV nem no salão. "Como sei
disso" mostra a última noite igual e de quantas noites saiu a conta.

## Primeiro jantar no ar (23/12)

Conferido depois do fechamento: o registro do caixa (lote `sombra_itaim_2026-12-23`) passou pelo mesmo código que
estava no ar. Ninguém da loja confirmou ainda o que viu na tela.

- Um aviso de praça, um da loja e um "pode reabrir". **Os três certos**, pela mesma régua do histórico.
- A loja parou de receber pedidos cerca de 40 min depois do aviso. O registro não diz se foi pausa.
- No pico os pedidos levaram mais do que o cartão previa. Foi a noite, não um vício do número: nos 26 jantares em que
  ele aprendeu, a diferença mediana fica entre 0 e 2 min em todas as faixas.
- 9 dos 320 minutos ficaram sem leitura. A loja perdeu a ligação com o servidor: o caixa, que não usa esta página, caiu
  junto com as telas. Nesse tempo o cartão diz "Sem leitura agora".
- **Defeito encontrado:** seis minutos depois do "Pode reabrir", o cartão passou a dizer "A cozinha saiu do ritmo, olhe
  a cozinha antes de reabrir". Numa pausa longa só sobram pedidos velhos, mesmo com a cozinha esvaziando depressa.

**Correção, no ar desde 24/12, 23h09.** "Saiu do ritmo" agora exige também que os pedidos não estejam
saindo: menos saídas em 15 min do que os que restam. A frase só fala em reabrir se a loja está parada, e essa mensagem
não ocupa mais o foco. No histórico, os 15 avisos de pausa saem nos mesmos minutos (13 certos), "pode reabrir" segue
certo em 13 de 14 e vem 3, 10 e 17 min mais cedo em três noites.

## 1. O que sabemos com confiança (dado real)

**A regra.** A praça tem itens em preparo no limite dela **e** a cozinha está a caminho do limite da loja
(leitura de 36 min ou mais). As duas coisas por 3 min seguidos, com pedido novo entrando na praça.

| Praça | Combinados | Duplas | Enrolados | Cozinha | Sushi Quentes |
|---|---:|---:|---:|---:|---:|
| Itens em preparo | 24 | 31 | 42 | 21 | 18 |

Limite = volume a partir do qual 45 de cada 100 pedidos da praça passaram de 45 min. É a mesma soma que a tela
da praça já mostra.

**O acerto.** 21 jantares (02 a 22/12), cada um previsto só com as noites anteriores:

- 21 avisos em 15 noites, no máximo 3 por noite.
- Os pedidos seguintes da praça passaram de 35 min em **15 de 17** avisos, e de 45 min em 9 de 17. Em outros
  4 avisos não entraram três pedidos dela para conferir.
- A loja chegou ao limite dela em até 1 h em 13 dos 21, 17 min depois (mediana).

**De onde vem o acerto** (`--controle`):

| Situação | Pedidos seguintes acima de 35 min |
|---|---:|
| Um pedido qualquer do jantar | 41% |
| Praça cheia, cozinha ainda leve | 43% (20 de 46) |
| Cozinha enchendo, sem olhar praça | 73% (24 de 33) |
| **As duas juntas: o aviso** | **88% (15 de 17)** |

Praça cheia sozinha não quer dizer nada. Por isso o aviso só sai quando a cozinha também está enchendo.

## 2. O que é hipótese

- **Que pausar só a praça resolve.** Não foi medido. No aviso, quem levava a praça demorou mais do que quem não
  levava em 14 de 17, mas a diferença é pequena: 2,5 min (mediana). A praça mostra onde está concentrado, não a
  causa. Nos avisos da loja, a praça mais cheia foi a mais lenta em 3 de 15, o mesmo que o acaso. Por isso o texto
  diz "confira", nunca "a culpa é da praça".
- **Que a praça já foi pausada** quando fica 12 min sem pedido novo. É dedução; o histórico não registra pausa.

## 3. O que falta validar

1. **Uso real.** Uma noite no ar é pouco. O acerto acima é de reprise do histórico, não de uso na loja.
2. **Quantas leituras se perdem no caminho até a tela.** Do caixa ao servidor foi medido no pico de três noites e fica
   dentro do que ele aguenta, igual antes e depois da publicação. Do servidor à tela, ninguém mediu. O que ele aguenta
   (`perda.js`, 26 jantares): perdendo 22% das leituras, 99% dos avisos saem no mesmo minuto; perdendo metade, 95% saem com até
   1 min de diferença. Sem nenhuma por 3 min, ele diz "Sem leitura agora" e não calcula.
3. **O cartão numa tela de verdade.** O arquivo da página só sai com login, então a conferência final é de quem abre a
   Agora. O que foi conferido de fora:
   - as telas baixaram a versão com o termômetro pelo menos 12 vezes em 23/12, das 18h25 às 22h29 (o arquivo cresceu
     16.146 bytes, o peso exato do que a camada acrescenta), e nenhuma baixou a antiga depois da publicação;
   - as camadas do servidor que mexem nessa página têm a mesma impressão digital da cópia testada, e as 12 provas passam
     com a folha de estilo do ar (`/_tata/refino.css`, que não está no Git);
   - **a cópia testada é de 11/12 e a página no ar é de 12 ou 13/12**, com 1.458 bytes a mais. Essa versão não está no
     GitHub. O cartão usa nomes internos da página: se algum mudou, a página sai como sempre, sem ele.
4. **Se 45 min é mesmo a "falha".** Foi corte de trabalho; quem confirma é o César.

## 4. Riscos

- **Poucas noites.** 15 de 17 tem faixa provável de 66% a 97%.
- **Envelhecer.** Mudou cardápio, equipe ou praça: rodar `pracas.js` de novo. `montar.js` recusa precedentes de
  outro limite.
- **Só avisa quem olha.** Não tem voz nem som.
- **Dois aparelhos podem divergir um pouco** se um deles abriu no meio do turno: 0,1 a 1,1 min na leitura
  (mediana), mesmo sinal em 95% a 99% dos minutos.

## 5. Próxima ação mais segura

Recarregar as telas abertas e conferir o próximo jantar, o primeiro com a correção. Depois de algumas noites, incluindo
sexta e domingo, comparar os avisos com o que aconteceu. A noite nova não entra no treino: ela só confere.

## 6. O que não fazer agora

- Não ligar pausa automática, da loja nem da praça.
- Não dar voz nem som ao aviso antes de vê-lo acertar na loja.
- Não dizer que uma praça é a culpada. O dado não sustenta.

## Como funciona

Quatro peças sem tela e sem rede em `src/termometro-pausa/`: `motor.js` (loja), `pracas.js` (praça), `fala.js` (o
que a pessoa lê) e `tela.js` (só a página do histórico). No DeliveryOS, `labs/copiloto-itaim-nuvem/termometro-2312/`:

- `cola.js` roda no navegador, no fim do `/operacao-real.js`. Usa a leitura que a tela já recebeu; não faz pedido à
  rede e não grava no servidor. Guarda a noite no próprio aparelho, para recarregar a página sem repetir o aviso.
- `montar.js` junta tudo num bloco compacto e gera a camada do servidor, igual à da voz (19/12). A camada só
  acrescenta o bloco a esse arquivo. **Se qualquer coisa falhar, a página sai como está hoje, sem o termômetro.**

## Correções sobre o que foi dito antes

- **Contagem por praça incompleta até 30/11.** O observador contava só os 30 primeiros pedidos da fila: 116
  minutos de jantar em 4 noites. Agora valem como não observados. Refeita a conta, só Combinados mudou (25 → 24).
- **São 26 jantares, não 28.** O lote tem 28 dias, mas 24/11 e 27/11 só têm almoço.

## Como refazer, publicar e desligar

```bash
node tools/termometro-pausa/testes.js                        # 66 provas com noites inventadas, sem o lote
node tools/termometro-pausa/pracas.js --noites --controle    # limites, acerto, controle e precedentes
node tools/termometro-pausa/perda.js                         # os avisos quando a tela perde leituras
node labs/copiloto-itaim-nuvem/termometro-2312/testes.mjs    # 14 provas da camada do servidor
node labs/copiloto-itaim-nuvem/termometro-2312/provas.cjs <assets>                    # 12 provas na página
node labs/copiloto-itaim-nuvem/termometro-2312/provas.cjs <assets> --noite 2026-12-18 # noite real contra o motor
node labs/copiloto-itaim-nuvem/termometro-2312/montar.js <módulo principal no ar>     # gera a camada, fora do Git
```

Nas noites reais de 11, 18 e 21/12 a página disse o mesmo que o motor nos 951 minutos com leitura. Com a correção de
24/12, o mesmo em 18/12 (316 minutos) e em 23/12 (307 minutos, com a queda da ligação no meio).

Em 23/12, às 14h02, a leitura real que estava no servidor passou pelas duas funções que leem a lista: 7 pedidos em
preparo, itens por praça e 32 s de idade. A lista chega completa. O limite de 40 que aparece nela é só a janela da TV
da cozinha.

**Publicar** (só com autorização do César para esta publicação):

1. Conferir que a versão no ar é a mesma usada para montar. Se mudou, montar de novo.
2. Subir uma versão com todos os módulos que estão no ar, sem mexer neles, mais `termometro-2312.js` como principal.
   As ligações são herdadas e os arquivos do site mantidos. **Nunca subir os arquivos do site a partir do Git:** ele
   parou em 11/12 e a página voltaria para trás.
3. Comparar as impressões digitais de cada módulo com as de antes e só então ativar.
4. Conferir erros do servidor nos minutos seguintes e a tela Agora com os próprios olhos.
5. Recarregar as telas que já estavam abertas. Elas não buscam a versão nova sozinhas.

**Publicação de 23/12/2026, 15h08, loja fechada:** versão 149. A volta é a 148 em 100%. Só entrou o módulo novo: os
cinco que já estavam no ar, as 13 ligações, a configuração do site e a de execução saíram iguais na comparação. Nos 20
minutos seguintes, 554 chamadas e nenhum erro, e o caixa continuou gravando.

**Publicação de 24/12/2026, 23h09, sem pedidos na cozinha:** versão 150. A volta é a 149 em 100%. Só mudou o módulo do
termômetro; os outros cinco, as 13 ligações, a configuração do site e a de execução saíram iguais. Nos 5 minutos
seguintes, 119 chamadas e nenhum erro, e o caixa continuou gravando. Falta vê-la com movimento: até ali nenhuma tela
tinha recarregado a página.

O registro de publicações do projeto (`publicacao_linhagem`) está parado em 13/12: as versões de 17 a 24/12 não
foram anotadas, e os commits que ele cita de 10 a 13/12 não estão neste repositório. Acertar isso antes de usar o
publicador antigo de novo, que confere a base por ali.

**Desligar:** variável `TERMOMETRO_PAUSA=0`, ou ativar de novo a versão anterior.
