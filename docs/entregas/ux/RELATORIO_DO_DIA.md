# Quem levou o quê: a folha do dia

Pedidos do César: em 22/12/2026, "no caixa o do dia precisa mostrar para ter controle de quem levou o que"; em
23/12/2026, "botar o quanto em km cada um percorreu no relatório e também tempo que levou cada entrega e o tempo que
era previsto".
Endereço no computador do caixa: `/relatorio/`. O mês fica na mesma folha (`RELATORIO_DO_MES.md`). Quem lê: expedição, líder e gerente. O motoboy recebe recusa, e o
portão público do celular não tem essa rota.

## O que a folha responde

1. Quem saiu, com quantos pedidos e em quantas viagens.
2. Em cada viagem: a que horas saiu, o que aconteceu com cada pedido e a que horas voltou.
3. Quanto tempo levou cada entrega e quanto era o previsto.
4. Quantos km cada motoboy andou.
5. Que pedido próprio do dia não está em viagem nenhuma.

O dia de trabalho vira às 4h da manhã. Endereço, cliente, pagamento e valor não entram na folha.

## De onde vem cada coisa

| Informação | Fonte | Quando falta |
|---|---|---|
| Viagem, saída, entrega e volta | registros da viagem no banco da loja | "sem horário registrado", "não registrada" |
| Número do pedido, comanda e hora de abertura | eventos que o leitor da Teknisa grava no caixa | só a comanda, ou o código que a pessoa digitou |
| Pedido próprio sem motoboy | pedidos do dia menos os que estão em alguma viagem | "Não consegui ler os pedidos do sistema deste dia." |
| Tempo da entrega | da saída, ou da última parada registrada, até a confirmação | a linha fica sem tempo |
| Previsto | rota calculada quando a viagem foi montada, ou refeita na última troca de ordem | a linha fica sem previsto, e o rodapé explica |
| Km medidos | pontos do GPS do celular durante a viagem | entra o km calculado pelas ruas, com "≈" |
| Km calculados | caminho pelas ruas da loja às paradas, na ordem feita, e de volta; calculado quando a viagem termina | "fora 1 viagem sem medida", "fora 1 parada sem endereço" |

Regras de verdade:

- Entrega que ninguém confirmou aparece como "Entrega não registrada". Nunca vira entregue.
- Viagem encerrada por outra pessoa aparece como "Encerrada pela operação", com o motivo, e não como "Voltou".
- Registro feito em outro dia de trabalho diz a data em que foi feito e não ocupa a coluna de horário.
- Pedido fora de viagem pode ter sido retirado no balcão, cancelado ou levado sem montar a viagem. A folha diz isso e
  não escolhe um dos três.
- Pedido aberto há menos de 1h30 ainda pode estar na loja e fica fora da pendência.
- Viagem de teste (encerrada com motivo que começa com TESTE) não é de ninguém.

- Tempo da entrega inclui tudo que aconteceu no trecho: trânsito, portaria, espera do cliente. Não é tempo parado nem
  velocidade.
- O previsto só aparece no trecho que a rota planejou. Se ele inverteu as paradas na rua, aquele trecho fica sem
  previsto em vez de comparar com outro caminho.
- Km medido e km calculado nunca se confundem. "12,4 km pelo GPS" é medida; "≈ 14 km pelas ruas" é conta. Quando o
  sinal falhou em parte do caminho, a medida vira "pelo menos".
- Quando a viagem termina, o sistema guarda só o número de metros do caminho (`km-pelas-ruas.jsonl`) e apaga o endereço,
  mesmo que a conta falhe. Viagem de hoje e de ontem sem esse número é calculada quando o sistema sobe.
- Pedido sem endereço no sistema (lançado pelo celular) fica fora da soma, e a folha diz quantos ficaram. A viagem com um
  pedido assim não tem previsto.

O que ela não faz: não pontua, não compara motoboys, não dá média nem nota por pessoa.

## Km do GPS com o nome do motoboy: travado pelo termo

O termo de localização publicado na loja promete que, depois da viagem, ficam só números "sem posição, endereço nem
nome, usados para calcular as médias da loja". Km do GPS ao lado do nome quebra essa promessa. Por isso a folha só usa
a medida do celular de quem aceitou um termo que avisa (campo `trip_distance_by_name`, que muda o código do termo e
obriga novo aceite). Enquanto ninguém aceitar, os km são sempre os calculados pelas ruas, que não dependem do celular.
O mesmo termo guarda o registro da operação por até 90 dias: folha de um dia mais antigo sai com os números e sem nome.
A frase nova está em `docs/entregas/pilot/termo-localizacao-itaim-v4-rascunho.json`, não publicada: a decisão é do
César.

## O que o histórico tem e não tem

Medido na loja em 23/12/2026, só leitura: das 26 viagens desde 04/12, todas têm o tempo de cada entrega; só 1 tem
previsão gravada e só 1 tem km do GPS. A folha de dias antigos mostra isso como está. O previsto passa a existir nas
viagens montadas depois da publicação do mapa maior (`docs/entregas/MAPA_DE_RUAS.md`). Os km pelas ruas passam a existir
em toda viagem encerrada depois da publicação; das anteriores a dois dias, o endereço já não existe.

## Princípios do Sprint Visual V2 usados

Uma leitura dominante (a frase do dia) · confiança como solidez (cheio e interrompido) · âmbar só para o que pede
alguém · silêncio quando nada pede · Spectral no texto editorial, Hanken Grotesk na interface, IBM Plex Mono nos
horários · detalhe técnico escondido.

## Matriz de linhagem visual

| Elemento | Sprint Visual V2 | DeliveryOS V3.3 | Folha do dia | Justificativa |
|---|---|---|---|---|
| Superfície | creme quente, leitura editorial | a mesma | creme, sem cartões | é um documento para ler e imprimir |
| Atenção soberana | um foco por estado | cartão de foco | a frase do dia em Spectral; só o trecho com pendência fica âmbar | quem abre lê uma frase e já sabe se precisa descer |
| Solidez | cheio é fato, tracejado é incompleto | "em validação" tracejado | linha da viagem cheia onde alguém registrou, interrompida onde ninguém registrou | a falta de registro se vê sem legenda |
| Âmbar | tensão operacional | bordas de atenção | entrega não feita e pedido sem motoboy | nada mais usa âmbar |
| Tipografia | Spectral, Hanken, Plex | a mesma | a mesma | horário em Plex alinha a coluna |
| Composição | espaço generoso, contexto à margem | foco central com lateral | quem à esquerda, o que levou à direita | é a ordem da pergunta |
| Vazio | "Em fluxo" | "Nada precisa de você agora" | "Nenhum pedido próprio sem motoboy registrado" | dia sem pendência fica quieto |
| Anti-SaaS | sem anéis nem percentuais | foco único | sem gráfico, total em destaque ou ranking | controle de saída, não painel |
| Tempo e previsto | dado com origem, sem alarde | número pequeno à margem | tempo em Plex à direita da entrega, previsto menor embaixo; atraso não muda de cor | a folha informa; quem julga é a pessoa |
| Papel | não previsto | não previsto | A4, duas colunas corridas, sem menu nem botões; um dia comum cabe em uma página | o caixa pode guardar a folha |

Divergência do cânone: a folha não tem ação soberana verde. Ela é só leitura; a ação do dia continua em Entregas.

## Provas

`run-quem-levou-o-que-tests` (leitura do dia, frases, tempos, previsto, km, trava do termo e custo da lista de viagens)
e as provas R14, R15 e R16 de `test:entregas:real-trip-ui` (navegador real). Os prints usados na revisão foram feitos com um dia inventado e não
entram no Git.
