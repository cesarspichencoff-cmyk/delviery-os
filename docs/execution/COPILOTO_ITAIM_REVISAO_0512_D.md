# Copiloto Itaim — revisão 05/12-d: estabilidade, Expedição, Tatá e Sacolas

**Publicada** em 05/12/2026 às 21h42 BRT. Versão do Worker `f95570b6-577b-464c-936b-fdb8047ecc40`, servindo 100%.
**Rollback:** `f0c90e87-9fa8-4e4a-85da-7de31dba188c`.

Só os assets mudaram. O publicador confere cada módulo do Worker contra
`labs/copiloto-itaim-nuvem/MANIFESTO_F0C90E87.json` e recusa publicar se algum diferir.

- Digest dos assets publicados: `d375b5ce4d2cfd39a9b1304ec4b3bf5da4bc16895ad232eacd6b6eba0b6dbaf4`
  (187 arquivos: 4 novos, 71 alterados, 0 removidos).
- Smoke antes e depois: `[200,303,401,405,403]`.
- Recibo: `labs/copiloto-itaim-nuvem/revisao-0512-d/RECIBO_REVISAO_0512_D.json`.
- Limite: os assets exigem sessão (401), então o byte servido não foi comparado de fora. A prova é o digest da pasta
  enviada mais o id da versão.

Rollback em um comando, a partir da pasta do lab:

```
node <wrangler.js> versions deploy f0c90e87-9fa8-4e4a-85da-7de31dba188c@100% --yes --config wrangler.revisao-cesar-0512.json
```

## Classes de evidência

| Classe | O que é |
|---|---|
| **SINTÉTICO** | Fixture inventada, com relógio falso. Prova comportamento da tela, não o turno. |
| **DADO REAL** | Pacote real lido do D1 (só leitura, fora do Git), avaliado no instante da captura. |
| **PRODUÇÃO** | Observado no ar. Nesta revisão: a sonda de 40 min, o heartbeat da R84 e a publicação. Nada desta revisão foi observado em turno com a equipe. |

## Por item

### Prazos (e toda lista do delivery)

**Causa provada.** O leitor declara a lista `UNKNOWN` quando nenhum pedido muda por mais de 180 s
(`deliveryObserved` e a projeção da ponte). Isso acontece mesmo com o leitor `HEALTHY` e o último lote há segundos.
Com a lista `UNKNOWN`, a tela trocava Prazos por "Sem pedidos recentes".

Evidência:
- Bancada da base: Prazos ausente 271 de 360 s no cenário calmo, e 418 de 480 s no `calmo_real`.
- Sonda ao vivo, 05/12, 40 amostras em 40 min: 2 `UNKNOWN`, ambos com leitor saudável; última mudança de até 160 s.

**Correção.** `surfaces/continuidade-lista.js`, no cliente, sem mexer no servidor. A última lista válida continua na
tela só se três condições valerem juntas:
1. A saúde assinada prova que o leitor reobservou depois dela (`checked_at − last_success_s`).
2. Está no mesmo dia de São Paulo.
3. Tem no máximo 15 min.

A tela diz o que está mostrando: "Lista de pedidos das X · nenhum pedido mudou desde Y · leitor saudável (último lote
às Z)". Leitor parado, troca de dia ou 401 limpa a lista.

**Relógio explícito.** `surfaces/relogio-leitura.js` substitui a troca global de `Date.now`, que tinha 216 atribuições
na base. São 142 chamadas migradas para `agora()`. `holdOrDrop` e `render` continuam no relógio real. Ficam separados
seis instantes: capturado, mudou, reobservado, recebido, agora e avaliado.

Testes:
- `qa/continuidade.test.mjs`: 30/30. `qa/mutantes-continuidade.cjs`: 7/7 mortos.
- `qa/qa-tempo.cjs` (SINTÉTICO): 0 ausência, 0 alternância, 0 atribuição a `Date.now`.
- 30 min simulados: heap estável em cerca de 4 MB nos dois ramos, igual à base. Timers no máximo 4, sem acúmulo.

**Pendente no servidor.** O portão de 180 s continua no leitor e no Worker, ambos fora de alcance. O cliente compensa
sem inventar dado.

### Expedição

Reorganizada em `surfaces/expedicao-agora.js`, com a mesma fonte do Gestor 5397: TV de motoboys, produção, contagens
e Entregas. A ordem da tela:
1. Agir agora.
2. Prontos aguardando retirada.
3. Motoboys na loja.
4. Em rota (iFood e entregas próprias).
5. Praças no limite.
6. Conferir no Gestor.

Abre sem a lista do delivery. O histórico do dia no iFood fica recolhido.

DADO REAL, pacote de 05/12:
- 1 caso crítico: iFood 1149, comanda 058, motoboy esperando 14 min, 5 min além do prazo, praças Duplas, Enrolados e
  Sushi Quentes.
- 8 motoboys com folga, sem alerta.
- 2 prontos há 47 e 112 min vão para "Conferir no Gestor", não viram alerta.

Testes: `qa/expedicao.test.mjs` 31/31, `qa/mutantes-expedicao.cjs` 10/10.

**Regras CANDIDATAS** (não homologadas pela equipe; `REGRAS` no arquivo):

| Regra | Limite |
|---|---|
| Crítico: motoboy esperando | ≥ 5 min, com prazo passado ou folga ≤ 3 min |
| Pronto: atenção | ≥ 10 min |
| Pronto: conferir no Gestor | ≥ 45 min |
| Gargalo de praça | ≥ 3 pedidos e ≥ metade dos que estão no limite |

### Tatá

`surfaces/assistente-turno.js` v2 fala só do que o modelo da Expedição observou.

- **Níveis.** Crítico, Atenção e Informativo, ordenados por nível e, dentro do nível, pelo pior caso.
- **Repetição.** Um aviso por pedido e tipo. Depois de dispensado, só volta se piorar.
- **Aprendizado.**
  - 3 dispensas seguidas silenciam um tipo Informativo até o fim do dia.
  - 3 dispensas seguidas seguram um tipo de Atenção por 20 min; volta antes disso se piorar 2 degraus.
  - Crítico nunca é silenciado e não some sozinho.
  - A assistente diz quando silencia ou segura.
- **Causa.** Não afirma causa.

`qa/qa-tata.cjs` (SINTÉTICO, Chromium): 17/17. Os contadores de uso (abertos × dispensados) ficam só no aparelho.
Ainda não há tela de revisão deles.

### Sacolas

**Causas provadas, por leitura de código e dado real.**

1. A tela empilhava duas previsões independentes sem dizer o que eram: a regra de montagem (`regraDeVolumes`) e o
   encaixe simulado (`packaging_advice`).
2. Todo contrato de leitura exige `physical_count === null`. A contagem física nunca chega ao sistema; o
   "confirmado" não existe.
3. A regra "2+ sacolas" só conta latas e garrafas. Pedido com quente e frio separados fica sem número na regra e fora
   da lista "Duas ou mais sacolas". No pacote real, o encaixe simula 2 ou 3 sacolas em **12 de 28** desses pedidos.
4. O encaixe usa medidas de catálogo com folga nominal. O modelo da caixa 1500 não está confirmado (SE23 ou CB13), e
   faltam regras para 450 + 750 frios, 240 + 450 frios e 450 frio + 650 quente
   (`CHECKPOINT_EMBALAGENS_*_20261126.md` no lab).

As duas previsões **concordam** nos 23 pedidos comparáveis (0 divergências). O erro está em prever contra a montagem
real, não entre elas.

**Correção.** `surfaces/sacolas-resumo.js` fica no topo da tela. "Confirmado na montagem: sem registro" nunca vira
zero nem previsão. Abaixo dele, as contagens das duas previsões com nome do que são, e a explicação das causas. As
listas antigas foram renomeadas para "Regra de montagem · por pedido" e "Encaixe simulado · por pedido".

Testes: `qa/sacolas.test.mjs` 16/16, `qa/mutantes-sacolas.cjs` 7/7.

**Decisões do César que destravam a precisão:**
- Qual é o modelo da caixa 1500.
- A regra dos três padrões de combinação.
- Se pedido com quente e frio separados conta como 2+ sacolas no aviso.

### SAC

**Cadeia observada:**
- **Cliente:** já consome `v.atendimento` (`aguardando`, `nao_lidas`, `mais_antiga_min`, `lido_em`, até 90 s).
- **Servidor:** não produz o campo. A sonda de 40 min deu `atendimento` ausente em 40 de 40 amostras.
- **Tela da nuvem:** honesta. Mostra "Aguardando resposta: —" e manda consultar o Gestor.
- **Caixa:** a leitura do chat do Gestor 5397 (lista, sem abrir conversa) existe no caixa da Mooca (R14, R45).

**Bloqueio real:** canal para o caixa. O Desktop Commander precisa ser autorizado em `/mcp`.

**Próximo passo:** o gateway do caixa envia a contagem pela ponte assinada que já existe, e o receptor a projeta em
`atendimento`. É um campo novo no contrato da ponte, sem serviço novo.

### Automações iFood (Pronto automático, aviso 2+ sacolas, R84)

**Recuperado sem reconstruir:**
- R83 (Pronto) ativo no caixa.
- R84 publicada em 02/12 com `APP_R84_ENABLE=true`.
- R56 (aviso na montagem): regra do César "2 sacolas a gente envia antes, quando se monta a sacola".

**Observado no D1 às 21h38 BRT:**
- `app_action_r84` está **vazia**: nenhuma ação do app foi registrada.
- O heartbeat da R84 parou às **20h52:37**, 45 min antes. A ponte do leitor, do mesmo caixa, estava fresca (21 s).
- O relógio do Foxxy bate com a Cloudflare em 1 s.

O receptor R84 responde `400 INVALID` igual para assinatura, relógio acima de 15 s, nonce, tipo e corpo. Por isso as
"45 recusas em 46" **não têm causa provada daqui**. O journal está no caixa.

**Próximo passo:**
1. Ler o journal do transporte R84 no caixa.
2. Separar o motivo da recusa por classe no receptor, sem dado de cliente.

Nada foi acionado e nenhuma mensagem foi enviada.

### Entregas

- `https://tata-entregas-itaim.tata-selecao.workers.dev/rider-mobile/` responde 200, HTTPS preservado.
- Entregas próprias em rota aparecem na Expedição pela `dispatch_overview` real.
- A correção candidata da ficha (pagamento, endereço, contato, total) e o checkpoint do ChatGPT estão no CAIXA_MOOCA.
  Bloqueio: o mesmo canal do SAC.

### Regressão

| Suíte | Resultado | Observação |
|---|---|---|
| QA de 05/12 na árvore nova | 19/22 | 2 mudanças intencionais de texto e ordem da Tatá, cobertas por `qa-tata`; 1 pré-existente (fontes do Google em `tokens/organismo-fonts.css`, igual na base) |
| Bancada com pacote real (Sacolas, Expedição, SAC, Agora) | sem erro de página, 0 escrita | |
| Governança | G6b reancorada | `STATE.json` observa `labs/` |
