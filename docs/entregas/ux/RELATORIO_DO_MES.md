# Onde o tempo foi embora: o mês das entregas

Pedido do César, 23/12/2026: "Também preciso de um relatório mensal bem inteligente ok".
Endereço: `/relatorio/?mes=2026-12`, no botão **Mês** da mesma folha do dia. Quem lê: expedição, líder e gerente. O
motoboy recebe recusa, e o portão público do celular não tem essa rota.

## A ideia

Uma folha que faz as contas e diz o que achou. Ela faz todo mês as mesmas quatro perguntas, na mesma ordem:

1. Quando aperta? Dia da semana e hora em que o pedido mais demora para sair, ou um dia que destoou sozinho.
2. Por que o pedido espera? Se quem levou ainda estava na rua com outra viagem, ou se foi na segunda parada.
3. O que mudou? Contra o mês anterior; sem ele, a última semana contra o começo do mês.
4. O previsto acerta? Só com pelo menos 10 entregas com rota calculada.

Cada pergunta tem no máximo uma resposta. Sem prova, a folha se cala ou diz o que falta para saber.

## Quando ela pode afirmar

- Tempo típico é o do meio: metade levou menos, metade levou mais. Uma entrega esquecida aberta não puxa o mês.
- Menos de 5 pedidos não é típico de nada, e a folha diz que é pouco.
- Um dia ou horário só é apontado quando a diferença passa de 8 minutos, se repete em mais de um dia e o acaso não
  explica. A régua foi medida em 1.500 meses inventados sem padrão nenhum: o corte usado apontaria um culpado falso em
  2% deles; um corte mais solto, em 31%.
- O mês vai até ontem. O dia de hoje ainda muda.
- Proposta de mudar a conta do previsto é proposta: "Só muda com a sua aprovação."

## O que ela não faz

Não dá nota, não compara e não ordena motoboys. De cada um mostra só o total do que fez: pedidos, viagens, dias, tempo
na rua e km, em ordem alfabética. Tempo típico e previsto são da operação, nunca da pessoa. Endereço, cliente, pagamento
e valor não entram.

## Km

O mesmo da folha do dia. Medido pelo GPS só com aceite de um termo que avisa. Senão, o caminho pelas ruas da loja às
entregas e de volta, com "≈". Quando uma viagem termina, o sistema calcula esse caminho, guarda só o número de metros e
apaga o endereço. Pedido sem endereço fica fora da soma, e a folha diz: "fora 1 parada sem endereço".

## Nome depois de 90 dias

O termo de localização publicado promete guardar o registro da operação por até 90 dias. Folha do dia ou do mês que
começa antes disso continua com todos os números e sai sem o nome de ninguém. O prazo vem do termo em uso, não está
escrito no código.

**Falta fazer:** o que some é o nome na folha. O registro em si continua no banco, porque ainda não existe a limpeza
automática do histórico. O primeiro registro é de 04/12/2026, então o prazo começa a vencer em 04/03/2027.

## Princípios do Sprint Visual V2 usados

Uma leitura dominante (a frase do mês) · silêncio quando nada pede · solidez (barra cheia é medida; semana sem medida
fica sem barra, com o motivo escrito) · âmbar só para o que pede alguém · Spectral no texto, Hanken Grotesk na interface,
IBM Plex Mono nos números.

## Matriz de linhagem visual

| Elemento | Sprint Visual V2 | DeliveryOS V3.3 | Folha do mês | Justificativa |
|---|---|---|---|---|
| Atenção soberana | um foco por estado | cartão de foco | a frase do mês em Spectral | quem lê uma linha já sabe onde o tempo foi |
| Achados | dado com origem, em linguagem humana | motivo e próxima ação | título que afirma, a prova embaixo e a sugestão | a folha conclui; não manda garimpar |
| Barras | sem anéis nem percentuais | não previsto | dois trechos por semana (loja e rua), na mesma escala, com o número escrito | compara semanas sem eixo nem legenda à parte |
| Pessoas | sem vigilância | equipe como apoio | totais em ordem alfabética | controle do trabalho feito, não placar |
| Vazio | "Em fluxo" | "Nada precisa de você agora" | "Nada destoou" | mês sem padrão fica quieto |
| Papel | não previsto | não previsto | A4, uma página num mês comum | dá para levar para a reunião |

Divergência do cânone: a folha não tem ação soberana verde. Ela é só leitura.

## Provas

`run-relatorio-do-mes-tests` (18), a prova R17 de `test:entregas:real-trip-ui` (navegador real, impressão e celular de
360 px) e as rotas em `run-quem-levou-o-que-tests` e `run-portao-de-campo-tests`. Os prints da revisão usaram um mês
inventado e não entram no Git.
