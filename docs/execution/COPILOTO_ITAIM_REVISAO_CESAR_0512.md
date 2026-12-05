# Copiloto Itaim · revisão do turno de 05/12/2026 (pedido do César)

Restrição desta rodada: **nada foi feito no caixa Mooca** (CAIXA_MOOCA offline e não tocado). Todo o trabalho
rodou na nuvem (Cloudflare Worker `tata-delivery-os`) a partir do Foxxy. O leitor do caixa Itaim não foi alterado.

Código desta rodada: `tools/copiloto-itaim-revisao-0512/`.

## 1. Instabilidade do leitor — causa medida

O sintoma: os números do iFood (almoço/jantar), os itens das praças (ex.: Boqueta) e agora o salão aparecem e somem.

**O leitor não é o problema.** Medido ao vivo, só leitura:

- 11 de 11 pacotes aceitos, com cadência de 22 a 29 s;
- sonda de 90 amostras com o pacote sempre válido (`valido:true`, saúde `HEALTHY`) e todos os blocos presentes
  na captura.

**A causa é o relógio que mede a validade.** Cada bloco tem um prazo (revisão reobservada 30 s; produção e
motoboys 90 s; delivery e pedido 180 s; tela 46 s). Todos esses prazos eram medidos contra o relógio **de quem
pergunta** (servidor e celular), não contra o instante da captura. Atraso de rede somado à cadência do leitor
estoura esses prazos o tempo todo:

| Bloco | Prazo | Medido | Efeito |
|---|---|---|---|
| Revisão reobservada (sequência Teknisa) | 30 s | expira a cada ciclo de 22–29 s mais latência | a sequência some e volta |
| Produção e motoboys (TVs do Gestor) | 90 s | fonte já chega com 42–57 s, mais latência | praças piscam |
| Pedido individual | 180 s desde a **última mudança** | 215 de 218 pedidos parados há mais de 3 min | a sequência na impressão some |
| Tela | 46 s desde o último sucesso; qualquer falha apaga tudo | — | um 503 ou um timeout zerava a tela |

Os patches anteriores por tela (R88, DELIVERY_CONTINUIDADE, STABLE_READER, AGORA_ESTAVEL, AGORA_RECONEXAO…)
seguraram sintomas em telas específicas, mas não mexeram nessa raiz.

## 2. Correção — "lente de leitura"

- **Servidor** (`servidor/receiver-lente-20261205.mjs`): o pacote é validado no instante da captura mais 5 s.
  - Pacote com mais de 90 s volta ao relógio real e degrada como antes.
  - Nenhum contrato foi afrouxado: muda só o instante de referência.
- **Tela** (`aplicar.cjs`): renderiza com a mesma lente.
  - Uma falha passageira não apaga a tela. Ela segura a última leitura por até 10 min, no mesmo dia, com o aviso
    **"LEITURA ANTERIOR · Última leitura às HH:MM:SS"** em âmbar.
  - Passados 10 min, ou com sessão encerrada (401/403), a tela larga a leitura.
  - A impressão continua exigindo leitura recente de verdade (46 s).

## 3. O que mudou para quem está no turno

- **"O que merece atenção" saiu.** No lugar entrou **"Sinais do turno"**: bolinhas lado a lado, logo **abaixo** do
  mapa principal, na ordem do fluxo. Cada bolinha abre a lista completa, com comanda e iFood. As bolinhas são:
  1. Preparo longo (35 min ou mais, ou 10 min além do prazo);
  2. Só quentes;
  3. Quentes + enrolados;
  4. Item único (diz qual é o produto);
  5. Pronto parado (10 min ou mais);
  6. Duas ou mais sacolas;
  7. Motoboy esperando (entregador na loja e o pedido ainda em preparo);
  8. Mensagens sem resposta.

  Sem fonte, a bolinha mostra "—", nunca zero.
- **Assistente do turno (símbolo Tatá).** Mostra um aviso por vez, só a partir dos sinais acima:
  - pronto há 15 min ou mais;
  - motoboy esperando há 5 min ou mais;
  - preparo de 40 min ou mais;
  - pedido de duas sacolas;
  - cinco ou mais pedidos só de quentes.

  Botão **Ver** abre a bolinha; **Ok** dispensa. Um tipo de aviso dispensado 3 vezes seguidas fica em silêncio
  até o fim do dia, e o assistente avisa isso (é assim que ele aprende com a equipe). O assistente fica quieto
  enquanto a tela mostra leitura anterior.
- **Impressão** sai com **"Comanda NNN · iFood XXXX"**, nos dois casos abaixo.
  - Pedido parado há mais de 3 min: antes saía só o iFood.
  - Linha do relatório de motoboys, que nunca tinha sequência: recebe a que a própria fonte emparelhou com o código
    (TV de produção do Gestor, janela KDS ou contexto comprovado da comanda). Isso só acontece quando as fontes
    concordam numa sequência única; com conflito, segue "Comanda —".
- **Salão.**
  - Comandas e mesas mostram quem lançou cada item.
  - Lançamento sem garçom na fonte aparece como "Lançamento sem identificação na fonte". Hoje a fonte traz garçom
    em 57 de 102 linhas do salão.

## 4. Regras alteradas (para o César saber)

1. `order-identity-r60.js`: a sequência confirmada deixou de exigir que o pedido tenha **mudado** nos últimos 3 min.
   Continua exigindo tudo isto:
   - pedido no bloco de delivery válido desta leitura;
   - mesma revisão;
   - contexto `correspondencia_comprovada` do leitor;
   - sufixo único.
2. `impressao-seletiva-observada.js`: preenche a sequência a partir do emparelhamento código ↔ sequência que a
   **fonte** já faz. Não é dedução a partir do número do iFood: sem fonte que emparelhe, ou com conflito, a linha
   fica sem sequência.

## 5. O que não foi resolvido nesta rodada, e por quê

| Pedido | Situação |
|---|---|
| SAC (nunca mostra nada) | Só existe na porta local 5397 do caixa. Na nuvem não chega nenhum dado de atendimento. Para resolver, o leitor do caixa precisa enviar esse bloco, e isso exige mexer no caixa. |
| Endereço nas entregas em rota | O contrato dos motoboys é deliberadamente sem endereço nem cliente ("No customer data, addresses"). Mostrar endereço é decisão de privacidade do César, mais uma mudança no leitor. |
| "Pronto + duas sacolas" (R38) | Nunca foi publicado. Está desligado de propósito (`CHECKPOINT_R38_PRONTO_SACOLAS_0011_20261130.md`) até haver cadastro do merchant, UUID da comanda, canal oficial do iFood e teste supervisionado. A bolinha "Duas ou mais sacolas" mostra quais pedidos são, mas não age no iFood. |
| Ponte "pronto" do caixa | 45 de 46 pedidos recusados com 400 pela ponte R84: relógio do envelope a mais de 15 s ou envelope inválido no lado do caixa. Não investigado no caixa por restrição. |
| Contagem de sacolas não bate | A contagem é a regra de montagem de referência, não a sacola real. Não há fonte de sacola real. |
| Prazos não abre / Expedição | Não mexido nesta rodada. A Expedição recebeu os sinais "Pronto parado" e "Motoboy esperando" na faixa; reorganizar a tela de Entregas fica para a próxima. |
| Notas baixas, reclamações, mensagem atípica | Nenhuma dessas fontes chega à nuvem. O assistente não inventa: só fala do que observa. |

## 6. Prova

| Requisito | Teste | Estado |
|---|---|---|
| Lente no servidor (5 casos de borda) | `servidor/lente.test.mjs` | 5/5 |
| Tela: faixa abaixo do mapa, 8 bolinhas, lente com produção de 120 s, impressão com comanda, falha de rede segura a leitura, reconexão, 10 min larga, 401 limpa, assistente avisa e não repete, sem erro de página, sem escrita | `qa-revisao.cjs` (Playwright, Chromium, fixture sintética) | **22/22** |
| Controle: a mesma QA contra o rascunho sem lente | idem | 0/8 (a leitura de 70 s apagava tudo) |
| Bytes publicados = bytes testados | digest SHA-256 da árvore montada no Foxxy = digest local | igual |
| Sonda real só leitura (relógio real × lente, mesmo pacote) | `publicar-template3.mjs` passo 4 | 4/4 iguais (pacotes de 15–21 s) |

As fixtures da QA são sintéticas. Elas provam o comportamento da tela, não o turno.

## 7. Publicação

Publicado por `tools/copiloto-itaim-revisao-0512/publicar-template3.mjs` (rodado no Foxxy). Recibo:
`RECIBO_REVISAO_CESAR_0512.json` na pasta do laboratório Cloudflare.

| Item | Valor |
|---|---|
| Versão no ar | `f0c90e87-9fa8-4e4a-85da-7de31dba188c`, 100 %, desde 2026-12-05T23:36:24Z |
| Versão anterior (rollback) | `aba3e65b-d896-4817-a31f-e56b7d4bed49` |
| Arquivos alterados | 10 (8 alterados, 2 novos: `turno-alertas.js` e `assistente-turno.js`) |
| Bytes publicados = testados | digest da árvore igual ao local (`b8fb4612…`) |
| Smoke antes e depois | 200 · 303 · 401 · 405 · 403, idênticos |

**Primeira tentativa:** parou antes de publicar. O digest da base no Foxxy diferia do local porque quatro
arquivos de token visual faltavam na cópia local. O script passou a exigir que esses quatro sejam idênticos entre
a versão no ar e a nova, e a segunda execução publicou.

**Sonda real, 4 amostras no momento da publicação** (pacotes com 15 a 21 s): relógio real e lente deram
**exatamente o mesmo resultado**. Os blocos vieram assim:
- delivery `OBSERVED_PARTIAL`;
- salão `OBSERVED_SHADOW`;
- produção `OBSERVED_PARTIAL`;
- motoboys presentes;
- 50 linhas de revisão;
- 50 de consulta;
- 211 a 213 contextos de comanda.

Ou seja, **nessas amostras o servidor não estava derrubando bloco**. A lente do servidor só age quando o pacote
chega com 30 a 90 s, e esse caso não apareceu nessa janela.

O que a QA prova de ponta a ponta está na tela, onde três defeitos apagavam tudo:
- os 46 s contados desde o último sucesso;
- o `data=null` em qualquer falha;
- o temporizador que removia a revisão reobservada 30 s depois.

Se o pisca continuar no turno, a próxima medida é gravar no celular o horário de cada leitura e de cada falha.

## 8. Não provado

- Uso no jantar real: se as bolinhas e o assistente ajudam ou atrapalham, e se a equipe dispensa ou abre os avisos.
- Celular físico e Safari.
- Os quatro arquivos de token visual (`shared/tokens.css`, `tokens/*.css`) não estavam na cópia local da QA. São
  idênticos no ar e na versão nova, conferido por hash no Foxxy, mas a captura de tela local foi feita sem eles.
