# Registro com prova — veredito sobre a proposta "Refinamento" e a direção única

> 23/12/2026. Responde a três pedidos de César: avaliar a proposta de sete frentes de inteligência visual,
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
| As câmeras do salão veem as mesas do mapa | às 22:22:30, as **9 de 9** mesas físicas abertas no sistema tinham gente na imagem; nenhuma "aberta e vazia" |
| De um registro (hora + mesa) sai uma tira pronta | 4 momentos da mesa + o caixa na hora, em 15 a 28 s por registro (`prova_mesa.ps1`) |
| Mesa que não bate quase sempre tem explicação inocente | em 3 testes: 1 bateu no segundo; 1 era fila de espera transferida para a mesa; 1 era conta dividida ou reaberta |
| O gravador do salão guarda pouco | ~9 dias medidos em 22/12. Reclamação que chega depois não tem mais vídeo |
| A máquina inteira já roda sozinha em um caso | porta da peixaria: o próprio sistema percebe, corta o vídeo e monta a página. 208 usos no almoço de 22/12; 24 sorteados, 24 verdadeiros (dossiê §3.6) |

O corte que acerta, o atraso que se explica e a mesa que bate são o motivo de a direção ser esta: **o sistema acerta o trecho, e quem erra é a leitura
apressada.**

## 3. Como funciona para desconto e cortesia

1. Entra a lista do dia: hora, mesa, valor, motivo, quem autorizou.
2. Para cada linha, o sistema monta uma tira: a mesa 10 e 5 min antes, na hora e 5 min depois, mais o caixa na hora.
3. Separa só o que não fecha: mesa vazia na hora · mesa que esvaziou muito antes · motivo fora da lista oficial de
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

- Descontos sem ninguém na mesa são raros, então a lista para olhar será curta.
- Conferir um caso pela tira leva menos de 1 min; procurar à mão leva vários. **O tempo à mão nunca foi cronometrado**:
  sem isso, qualquer "economiza 70%" é chute.
- A conversa do cliente ("faltou item") pode puxar o próprio vídeo pela mesma via, já que o pedido tem hora de saída.

## 6. Falta validar

1. **Os descontos em si [UNKNOWN].** O DeliveryOS ainda não recebe desconto, cortesia, cancelamento nem valor. Só a
   equipe ou o sistema do caixa têm isso.
2. Números de mesa fora do mapa do salão (100 a 130, 170, 180 e 14, 22, 23, 61): o que são.
3. Mesas da varanda à noite: a imagem é escura; não foi testada mesa por mesa.
4. O corte de reclamação, de ponta a ponta, em um caso real.
5. **A hora de saída do pedido some.** Medido em 23/12: nos 200 pedidos já fechados de 22/12, o DeliveryOS não guarda mais a hora em que saíram; ela só existe
   enquanto o pedido está aberto. Consequência dupla: reclamação do dia seguinte não tem o minuto para buscar, e o teste grande de saídas só dá para fazer
   lendo durante o jantar. É a melhor razão para o registro cortar o vídeo **na hora**.

## 7. Risco

- **Ler divergência como culpa.** É o risco maior. Nos testes apareceram 2 divergências, e as duas eram inocentes.
- **Privacidade.** Cliente e colaborador aparecem. Trecho fica só no computador da loja e tem prazo para sumir; a equipe
  precisa saber que existe câmera e para quê. Antes de usar imagem em advertência, conferir com quem cuida do trabalhista.
- **Dependência de um PC antigo.** O Lucas-PC tem 4 GB e já caiu sozinho. O motor retoma de onde parou, mas não corta
  nada enquanto está desligado.
- **Virar vigilância.** Se alguém pedir "quantos descontos deu cada pessoa", a resposta é não: é outra coisa, e quebra a Lei 4.

## 8. Próxima ação mais segura

**Um dia de descontos e cortesias, em foto ou impresso, com hora e mesa.** Rodo todos, mostro as tiras e contamos juntos:
quantos fecham, quantos não, quantos dos que não fecham tinham explicação. Custo zero, nada tocado no caixa.
Só se valer a pena, aí sim: pedir autorização para o leitor do DeliveryOS ler os descontos do sistema do caixa (somente leitura).

Em paralelo: guardar a hora de saída antes de o pedido fechar (mudança pequena no DeliveryOS, a propor em separado) e, com ela, medir as saídas de um jantar
inteiro, com mais de 60 casos.

## 9. O que não fazer agora

Tela nova · IA nas câmeras · reconhecimento facial · ranking de pessoas · aviso de desconto em tempo real · mexer no
sistema do caixa · comprar câmera antes de a prova dos descontos mostrar que falta imagem.
