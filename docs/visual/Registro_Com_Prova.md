# Registro com prova — veredito sobre a proposta "Refinamento" e a direção única

> 23/12/2026, atualizado em 24/12 com a primeira conferência de rotina. Responde a três pedidos de César: avaliar a proposta de sete frentes de inteligência visual,
> trazer uma ideia melhor, e "sincronizar as câmeras do salão com os descontos e cortesias lançados".
> Classes de verdade: **[FATO]** medido nesta operação · **[HIPÓTESE]** não testado · **[UNKNOWN]** não observado.
> Nenhuma imagem de pessoa, nome, telefone ou código de pedido neste arquivo.

## 1. Decisão

**A proposta vale a pena, e está certa em começar pelo investigador. Mas as sete frentes são uma máquina só.**
A direção que sobrevive inverte a ordem dela:

> Hoje a pessoa procura o vídeo. **No registro com prova, o registro chama o vídeo:** cada coisa importante que o
> sistema já anota (desconto, cortesia, saída de pedido, reclamação, porta) corta sozinha os seus ~20 segundos, da
> câmera certa e da hora certa, **antes de o gravador apagar**. Ninguém assiste. Só abre o que não fecha.

Sem painel novo, sem modelo de IA, sem reconhecimento facial, sem câmera nova, sem compra.

**Primeiro uso: descontos e cortesias**, a ideia de César. São poucos por dia, é dinheiro direto e a câmera responde
bem à única pergunta necessária: *havia gente naquela mesa naquela hora?*

## 2. O que sabemos com confiança [FATO]

| peça | prova medida |
|---|---|
| O vídeo sai direto do gravador, pela hora real, sem tela nem SIM Next | 75 s em 1080p = 19,5 MB em 2,1 s (`clipe_dvr.js`) |
| O corte acerta o momento de uma saída de pedido | noite de 22/12, portão: 10 pedidos com saída registrada; sacola vista com clareza em **8**, provável em 1, não vista em 1. Um 11º registro era repetido, e **foi o vídeo que mostrou** (a sacola daquele pedido já tinha saído 11 min antes) |
| O cruzamento explica atraso | num pedido 35 min atrasado, o tempo se perdeu **antes** do portão, não na saída |
| **Os descontos e cortesias batem com a câmera** | todas as **34** linhas em mesa de verdade, de 18/12 até o fim de 23/12 (R$ 3.540,33): em **32** havia gente na mesa enquanto a conta estava aberta; **2** foram só lançamento, sem ninguém (R$ 58,98). Tabela no §2.1 |
| O número da mesa aponta para o lugar certo | mapa refeito em 23/12 com a hora de abertura e de pagamento de 435 contas, em 14 horários e 6 câmeras. Prova cruzada: mesa 24 de 22/12, 4 pessoas na conta e 4 na imagem |
| De um registro (hora + mesa) sai uma tira pronta | 4 momentos da mesa + o caixa na hora, em 9 a 28 s por registro (`prova_mesa.ps1`) |
| A lista não precisa ser digitada nem fotografada | hora, mesa, item, valor e motivo do desconto já estão no banco do caixa; uma leitura leva de 39 a 160 ms e não grava nada lá. `ler_descontos_caixa.ps1` devolveu as mesmas 27 linhas da primeira consulta em 81 ms, com o motivo só por categoria, sem nome |
| O gravador do salão guarda pouco | ~9 dias medidos em 22/12. Reclamação que chega depois não tem mais vídeo |
| A máquina inteira já roda sozinha em um caso | porta da peixaria: o próprio sistema percebe, corta o vídeo e monta a página. 208 usos no almoço de 22/12; 24 sorteados, 24 verdadeiros (dossiê §3.6) |

O corte que acerta, o atraso que se explica e a mesa que bate são o motivo de a direção ser esta: **o sistema acerta o trecho, e quem erra é a leitura
apressada.**

### 2.1 As 34 linhas, conferidas uma a uma [FATO]

| como foi paga | linhas | gente na mesa | o que a câmera mostrou |
|---|---|---|---|
| maquininha, na mesa | 21 | **20** | no segundo do pagamento o garçom está ao lado da mesa; em duas o cliente tinha acabado de sair (20/12, mesas 6 e 10) |
| caixa fixo (consumo da casa, permuta, cortesia, aniversariante) | 13 | **12** | o lançamento vem **depois**: a mesa já está vazia ou com outro cliente. A prova está entre a abertura e o fechamento |

As 2 sem ninguém: balcão 44 em 21/12 (conta de 3 min, 2 itens, consumo da casa) e mesa 2 em 22/12 (conta de 1 min, 1 item de R$ 10, funcionário 50%).
As duas têm cara de **uso da mesa só para registrar** [HIPÓTESE]: quem lançou sabe dizer. Não indicam nada além disso.

**Primeira conferência de rotina, 24/12 às 08:45** (leitura de 71 ms no caixa, loja fechada): 7 linhas novas, da noite de 23/12, R$ 397,30, e **as 7 com cliente na mesa**.
Mesas 24, 13, 22 e 8 (cortesia, R$ 221,95) · 4 e 60 (aniversariante, R$ 59,98) · 1 (promoção do cartão, R$ 115,37). A da mesa 8 ficou aberta só 7 min, às 23:47, com um grupo
sentado. Nada para perguntar a ninguém: a rotina rendeu uma linha, que é o que se espera dela num dia normal.

**Segunda conferência, 30/12 às 20:46** (uma leitura de 80 ms no caixa, que esteve fora do alcance de 25 a 30/12; nenhuma linha se perdeu, a loja reabriu em 26/12): 24 linhas novas, de 26/12 até 15h32 de 30/12, R$ 1.713,45, e **as 24 com
cliente na mesa**. Total desde 18/12: 58 linhas, 56 com gente. A mesa 12 de 27/12 (cortesia, R$ 33,99) saiu vazia nos 4 momentos; olhando a conta inteira, havia duas pessoas até ~21:46 e a conta só foi fechada às 22:38.
**Regra que fica:** tira vazia nos 4 momentos pede olhar os primeiros 20 minutos da conta antes de virar pergunta. Nas contas 100+ (sem mesa), 1 lançamento ficou sem motivo escrito (R$ 110).
À noite a câmera 4 aparece em preto e branco e escura: dá para ver se há gente, não detalhe [A VER com a loja vazia].

**O que sobra como pergunta, e não como divergência:** em duas contas de grupo (mesa 17 em 21/12, R$ 42; mesa 11 em 23/12, R$ 139 sobre R$ 278)
o motivo é "funcionário 50%". A câmera mostra um grupo sentado como cliente; não diz, nem deve dizer, quem ali é da equipe.

**Tudo que teve desconto em mesa, 18 a 23/12** (dia 23 até 15h20): 70 vendas. Funcionário 50%: 38, sendo 34 em contas 100+, que não têm mesa física ·
consumo da casa: 11 (R$ 1.361,62) · cortesia ao cliente: 10 (R$ 493,90) · permuta: 4 · promoção do cartão: 3 (R$ 365,94) · aniversariante: 2 ·
acerto de delivery: 2. **Um** item sem motivo escrito. No delivery, 372 vendas têm desconto automático sem motivo (R$ 1.853,92), provável cupom [HIPÓTESE].

**César estava certo sobre o leitor do salão, em parte.** Ele já marca cada item com desconto (22/12: 28 no leitor e 28 no caixa; 18/12: 50 e 50), mas não
guarda valor, motivo nem forma de pagamento. Os três estão no mesmo banco que ele já lê.

**Nenhum item sumiu.** 525 contas e 3.567 itens que o leitor viu, comparados com o que foi vendido: todos vendidos, cancelados com registro ou passados
para outra mesa (`conferir_salao.js`). O que isso **não** vê: item que nunca foi digitado e "desistência", que o caixa guarda sem hora e sem motivo (95 no período).

### 2.2 O erro que quase virou conclusão

A primeira versão do mapa tinha **os dois lados da câmera 6 trocados** (8 a 11 no lugar de 20 a 24). A "prova" de 22/12, 9 mesas de 9 com gente, não provava nada:
a casa estava cheia, e qualquer mesa teria gente. O erro só apareceu ao comparar com a hora de pagamento, com poucas contas abertas. Consequências, já corrigidas: 7 das
27 tiras foram refeitas, e **o exemplo enviado a César em 23/12 cedo mostrava as mesas 11 e 10, não a 24**. Regra que fica: conferência de mapa se faz com a casa
quase vazia, quando só um lugar pode estar ocupado.

## 3. Como funciona para desconto e cortesia

1. Entra a lista: abertura, fechamento e pagamento da conta, mesa, valor e motivo. Vem do caixa, só leitura.
2. Para cada linha, o sistema monta uma tira: a conta em 1/3 e em 3/4 do tempo, no fechamento e no pagamento, mais o caixa na hora.
   Olhar só a hora do lançamento **acusaria errado**: conta da casa é lançada depois que a mesa esvazia.
3. Separa só o que não fecha: ninguém na mesa durante a conta inteira · motivo em branco · motivo fora da lista oficial de
   cortesia · sem autorização anotada. São as regras que já existem no POP do caixa (P-22 a P-25).
4. Uma pessoa olha **só essas**. A conferência semanal do POP (P-37), que hoje sorteia três fechamentos, passa a
   receber os casos certos.

**O que a imagem prova:** se havia gente na mesa, quantas pessoas, e o que acontecia no caixa na hora.
**O que ela nunca prova:** que alguém agiu errado. Divergência é pergunta, não acusação. A tira não traz nome de
colaborador, não faz ranking e não avisa em tempo real (Leis 4 e 12). Quem decide é a pessoa, depois de ver o vídeo e
ouvir quem lançou.

## 4. As sete frentes, uma a uma

| frente da proposta | veredito |
|---|---|
| 01 Investigador operacional | **É o motor.** Certo começar por ele, mas ao contrário: o registro corta o vídeo sozinho, em vez de alguém abrir uma investigação |
| 04 Inteligência financeira | **Primeiro uso, e já.** A proposta diz que depende de integrar o caixa. Não depende: a lista de um dia basta para provar |
| 02 Processos · 03 Auditoria · 07 Autônoma | Não são frentes: são perguntas ao mesmo registro com prova. Construir separado seria virar painel |
| 05 Conferência de pedidos | Espera. Com as câmeras de hoje dá para ver **que** a sacola saiu, não **o que** tem dentro. Pede uma câmera de cima da bancada |
| 06 Treinamento | Depois, e só com consentimento de quem aparece. Trecho real vira aula melhor que texto, mas ninguém pode virar exemplo sem saber |
| Exclusões (sem facial, sem nota individual, sem IA em tudo, sem painel novo) | **Concordo com todas.** São o que mantém isto fora da vigilância |

**O teste da proposta precisa mudar.** Ela pede 30 ocorrências e 95% de acerto. Com 30 acertos em 30, só dá para
afirmar que o acerto real passa de ~90%; para afirmar 95% são **59 em 59**. E esperar 30 reclamações leva semanas. Um
único jantar tem mais de 60 saídas de pedido: o mesmo teste, em uma noite.

## 5. Hipóteses [HIPÓTESE]

- ~~Descontos sem ninguém na mesa são raros, então a lista para olhar será curta.~~ **Medido: 2 em 34.**
- Conferir um caso pela tira leva menos de 1 min; procurar à mão leva vários. **O tempo à mão nunca foi cronometrado**:
  sem isso, qualquer "economiza 70%" é chute.
- A conversa do cliente ("faltou item") pode puxar o próprio vídeo pela mesma via, já que o pedido tem hora de saída.

## 6. Falta validar

1. ~~Os descontos em si~~ **respondido:** estão no banco do caixa, que guarda poucos dias (em 23/12, o mais antigo era 18/12). O DeliveryOS continua sem receber
   valor nem motivo.
2. ~~Números de mesa fora do mapa~~ **respondido:** 14, 22 e 23 são mesas físicas (14 junto da 15; 23 e 22 entre a 24 e a 21). 100 a 119, 130, 170, 171 e 180 não têm
   mesa: equipe, consumo da casa e acertos, a confirmar com César. A 61 não apareceu em 6 dias.
3. Mesas da varanda: 65 e 66 conferidas por pagamento, à noite inclusive. 60, 62 e 64 seguem só pela posição na planta.
4. O corte de reclamação, de ponta a ponta, em um caso real.
5. ~~A hora de saída do pedido some~~ **corrigido:** ela some da tela quando o pedido fecha, mas o DeliveryOS guarda um diário por minuto (preparo, pronto, saiu,
   cancelado), com a chave do pedido embaralhada. `ler_delivery_caixa.ps1` lê esse diário. Limites: o diário para antes do fechamento e na pausa da tarde, e a ligação
   com o pedido do caixa é pela hora de chegada (certa só quando o caixa também marca o cancelamento).

## 7. Risco

- **Ler divergência como culpa.** É o risco maior. Nesta conferência, **todas** as divergências aparentes do começo eram falsas: vinham do meu mapa errado da câmera 6 e de conta da casa lançada depois que a mesa esvaziou.
- **Perder o prazo.** O caixa guarda ~6 dias e o gravador ~9. Quem confere uma vez por semana perde o começo dela.
- **Câmera 6 (Salão 2) falhando.** Em 9 de 64 amostras de 15 a 22/12 a imagem veio cinza e deslocada (dossiê §10.2). Onze mesas aparecem nela, quatro só nela (20 a 23): sem conserto, parte das tiras sai ilegível.
- **Privacidade.** Cliente e colaborador aparecem. Trecho fica só no computador da loja e tem prazo para sumir; a equipe
  precisa saber que existe câmera e para quê. Antes de usar imagem em advertência, conferir com quem cuida do trabalhista.
- **Dependência de um PC antigo.** O Lucas-PC tem 4 GB e já caiu sozinho. O motor retoma de onde parou, mas não corta
  nada enquanto está desligado.
- **Virar vigilância.** Se alguém pedir "quantos descontos deu cada pessoa", a resposta é não: é outra coisa, e quebra a Lei 4.

## 8. A rotina, aprovada por César em 24/12

**Conferência duas vezes por semana, segunda e quinta de manhã, antes de abrir** (o caixa guarda ~6 dias; uma vez por semana não alcança). Uma leitura curta no
caixa, sem instalar nada; as tiras saem no Lucas-PC; César recebe só o que não fechou e um total de uma linha. Último dia conferido: **30/12, até 15h32**. Desde 30/12 inclui os **cancelados e tirados da conta** (`ler_cancelados_caixa.ps1`; resultado de 26 a 30/12 no dossiê §9.1.10) e, desde 31/12, as contas **com pedido e sem cobrança**. Para parar: desligar a
tarefa agendada "Conferência dos descontos"; nada fica instalado no caixa.

Depois de um mês, a conta que decide se vale continuar: quantas linhas, quantas não fecharam, quantas tinham explicação.

Em paralelo: guardar a hora de saída antes de o pedido fechar (mudança pequena no DeliveryOS, a propor em separado) e, com ela, medir as saídas de um jantar
inteiro, com mais de 60 casos.

## 9. O que não fazer agora

Tela nova · IA nas câmeras · reconhecimento facial · ranking de pessoas · aviso de desconto em tempo real · mexer no
sistema do caixa · comprar câmera antes de a prova dos descontos mostrar que falta imagem.
