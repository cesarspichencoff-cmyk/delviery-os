# Teste da porta da peixaria — roteiro (1 pessoa, ~15 min)

**Para que serve:** descobrir se a câmera B16 deixa algum rastro quando alguém entra na peixaria **sem**
pegar a japona. Hoje o sistema só sabe medir "japona saiu do lugar" (1 rótulo por estado). Sem este teste,
qualquer marca de "entrou sem japona" seria invenção.

**Quem faz:** quem César escolher, avisado de que é um teste do sistema — ninguém está sendo avaliado.
Melhor fora do pico (ex.: 15h–17h), com o corredor vazio.

**Precisa de:** celular com relógio na tela. Anote a hora **com os segundos** no instante em que a mão
toca a maçaneta.

| # | O que fazer | Hora (hh:mm:ss) |
|---|---|---|
| 1 | Entrar **sem** a japona, ficar 30 s lá dentro, sair, fechar a porta | |
| 2 | Esperar 2 min longe da porta | — |
| 3 | Entrar **sem** a japona de novo, ficar 30 s, sair, fechar | |
| 4 | Esperar 2 min | — |
| 5 | Pegar a japona, entrar, ficar 30 s, sair, pendurar de volta | |
| 6 | Esperar 2 min | — |
| 7 | **Controle:** parar 20 s na frente da porta, sem abrir | |

Depois, mandar as 4 horas para o Claude (ex.: `15:31:12 sem`, `15:33:50 sem`, `15:36:40 com`, `15:39:30 parado`).

**Cuidados:** a entrada sem japona é curta (30 s) e combinada — não é para trabalhar lá dentro sem proteção.
Se alguém da operação precisar passar no meio, tudo bem: anote a hora também.

## O que está gravando (Lucas-PC)

- `teste_porta.ps1`: segunda instância do sensor, **1 leitura por segundo**, recorte de 70×130 px da célula
  B16 em volta da porta e da japona, dividido em 7×13 zonas de 10 px. Grava **só números** (luz, movimento e
  "diferente do fundo" por zona) em `evidencias\teste_porta_*.csv`. Nenhuma imagem. Para sozinho em 24/12 00:30.
- Análise: `node analisar_teste.js <csv> "15:31:12=sem" "15:33:50=sem" "15:36:40=com" "15:39:30=parado"`.

## Como ler o resultado (critério decidido antes do teste)

- **Assinatura achada:** nas 2 entradas sem japona, as zonas da folha da porta ficam "diferentes do fundo"
  por vários segundos, e no controle (pessoa parada na frente) **não**. Aí dá para propor um detector —
  que ainda precisa de mais rótulos antes de valer para qualquer conversa com a equipe.
- **Sem assinatura:** a porta abrindo não aparece diferente de alguém passando na frente. Conclusão: a câmera
  não resolve; o caminho é o sensor de porta (contato magnético).
- Em qualquer caso: **advertência é decisão humana, depois de ver o vídeo do DVR**. O sistema só aponta o minuto.
