# Teste da porta da peixaria — roteiro (1 pessoa, ~15 min)

> **Superado em 24/12.** A leitura pela gravação já mostra a porta e separa quem está de japona (dossiê §3.6). Fica só como histórico.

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
| 5 | Pegar a japona **da porta**, vestir, entrar, ficar 30 s, sair, pendurar de volta | |
| 5b | Esperar 2 min; vestir **outra** japona (a da porta fica pendurada), entrar, ficar 30 s, sair | |
| 6 | Esperar 2 min | — |
| 7 | **Controle:** parar 20 s na frente da porta, sem abrir | |

Depois, mandar as 5 horas para o Claude (ex.: `15:31:12 sem`, `15:33:50 sem`, `15:36:40 com`, `15:39:10 outra`, `15:41:30 parado`).

**Cuidados:** a entrada sem japona é curta (30 s) e combinada — não é para trabalhar lá dentro sem proteção.
Se alguém da operação precisar passar no meio, tudo bem: anote a hora também.

## O que está gravando (Lucas-PC) — atualizado 22/12 01:08

**Regra do César (22/12):** quem anda no corredor e some para a esquerda, depois da prateleira preta, entrou na
peixaria. A porta abre para dentro **e** para fora (a versão anterior deste texto supunha só para dentro).
Seguir a pessoa é melhor do que tentar ver a porta; por isso o gravador mudou.

- `rastro_b16.ps1`: célula B16 inteira, **4 leituras por segundo**, 22×13 zonas de ~10 px. Grava onde há
  movimento e onde há algo diferente do fundo. **Só números**, nenhuma imagem. Custo medido parado: 0,9% CPU,
  90 MB. Para sozinho em 24/12 00:30. Substitui o `teste_porta.ps1`.
- `rastro_eventos.js <rastro.csv> --sentido=<sentido.csv> [--mapa] [--tudo]`: ENTROU / SAIU / parado na porta,
  cruzado com a japona. Com luz baixa responde "não dá para dizer", nunca "sem japona".
- **[FATO, César 22/12]** A entrada é o retângulo A da imagem marcada (`--porta=5,1,8,9`).
- **[FATO, César 22/12] Existe mais de uma japona.** Logo, "a japona da porta não saiu" **não** prova entrada sem
  japona. O rastro passou a gravar também a **cor da pessoa** (azul = B−R dos pontos em movimento) na ida e na volta.
  Hipótese: com a japona azul-escura a pessoa mede mais azul. Sem limite definido até o teste; em modo noturno a
  câmera não tem cor e a resposta é "não dá para dizer".
- **Estado:** testado só com dado **sintético** (4 trajetos).

## Como ler o resultado (critério decidido antes do teste)

- **Funciona:** as 4 entradas viram "ENTROU", o controle (parado na frente) **não** vira, e as 2 sem japona saem
  diferentes da entrada com japona **pela cor da pessoa** (não só pela japona da porta).
- **Não funciona:** alguma entrada não aparece, ou o controle vira entrada e nenhum ajuste de área separa os dois
  sem perder as entradas. O caminho passa a ser o sensor de porta (contato magnético).
- Em qualquer caso: **advertência é decisão humana, depois de ver o vídeo do DVR**. O sistema só aponta o minuto.
