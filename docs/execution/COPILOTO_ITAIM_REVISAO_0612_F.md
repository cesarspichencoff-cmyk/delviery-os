# Copiloto Itaim — revisões 06/12-f, g e h: uma linhagem só, cadeia de releitura, interface e regra dos 180 s

| Revisão | Versão do Worker | Base / rollback | Publicada (BRT) | Recibo |
|---|---|---|---|---|
| f | `e582e19a-77af-4de4-b4bc-cc3b14005746` | `e8000da5` (e) | 06/12 ~01h19 | `labs/copiloto-itaim-nuvem/revisao-0612-f/RECIBO_REVISAO_0612_F.json` |
| g | `d0d1e082-005c-4ac8-9a7f-c41ccdb406aa` | `e582e19a` (f) | 06/12 01h43 | `labs/copiloto-itaim-nuvem/revisao-0612-g/RECIBO_REVISAO_0612_G.json` |
| **h (no ar)** | **`d7559efb-c79f-4f66-b94d-c2b06d4d9509`** | `d0d1e082` (g) | 06/12 02h19 | `labs/copiloto-itaim-nuvem/revisao-0612-h/RECIBO_REVISAO_0612_H.json` |

Smoke `[200,303,401,405,403]` igual antes e depois, nas duas. A g não mexe no servidor: os módulos foram conferidos byte a byte
contra o recibo da f, e os bindings são idênticos.

## 1. Uma linhagem de publicação (f)

**Problema.** Em 05/12 a Estação Tatá R6 publicou sobre a revisão d enquanto a e estava em preparo. Um publicador antigo
podia sobrescrever uma versão nova.

**Correção.**
- Uma entrada só: `worker-revisao-0612-f.mjs`, com a rota da estação R6 (byte a byte igual, sha256 `d6720388…`) na frente da sessão da e.
- `labs/copiloto-itaim-nuvem/linhagem/guarda-publicacao.mjs` guarda a linhagem no D1 de produção:
  - `publicacao_trava`: exclusão mútua com validade de 20 min, que vale entre máquinas;
  - `publicacao_linhagem`: cabeça ATIVA, base, commit, manifesto e estado.
- O publicador recusa quando a versão no ar ≠ cabeça.
- Rollback só se a versão no ar ainda for a sua (`ROLLBACK_SKIPPED_FOREIGN` caso contrário).
- Os publicadores d, e e R6 deixaram de rodar, porque a base deles não é mais a versão no ar.

**Testes.** `qa/guarda.test.mjs` 10/10. A concorrência foi testada com dois donos no mesmo banco, a trava vencida foi retomada, e um valor hostil foi recusado antes de chegar ao SQL.

## 2. Cadeia de releitura (f): os 15 min viram só contingência

`servidor/delivery-cadeia-20261206.mjs`, com a tabela aditiva `reader_delivery_cadeia`.

**Regra.**
- A lista carregada vale enquanto a saúde assinada provar uma releitura nova com lacuna ≤ 180 s, no mesmo dia de São Paulo.
- Pacote duplicado ou fora de ordem é ignorado.
- A quebra é permanente até chegar lista nova.
- `order_context` e `packaging_advice` da mesma leitura voltam com a lista, presos por ref + revisão.
- Sem cadeia, vale a contingência de 15 min, e a tela avisa: «leitura contínua não comprovada».
- Em nenhum dos casos `autoriza_acao` é `true`.

**Tempos distinguidos.**
- observação da fonte
- última alteração
- última confirmação de leitura (`reobservado_ate`)
- emissão
- recebimento
- apresentação

**Testes.**

| Teste | Resultado |
|---|---|
| `qa/cadeia-integracao.mjs` | 29/29 |
| mutantes | 9/9 + controle |
| `qa/unificado.test.mjs` | 15/15 |

A integração usa SQLite como D1, Ed25519 real e pacotes derivados do real. Cobre:
- 40 cortes (~17 min) pela cadeia, com a comanda 227 e a embalagem 70 em todos;
- replay;
- pacotes fora de ordem;
- falha de gravação;
- lacuna de 6 min;
- lista nova reiniciando a cadeia;
- DEGRADED;
- tabela ausente;
- concorrência;
- virada do dia;
- lacuna de exatamente 180 s.

O unificado roda sobre o **pacote do wrangler**, com a ingestão real.

## 3. QA 19/22 → 23/23 (f)

As 3 falhas eram do roteiro, não do produto. As causas foram provadas por trace:
- O aviso crítico precede o de atenção.
- Leitura `atual` precisa de espera ativa.
- O salto único de 24 s no relógio falso vencia o `AbortSignal.timeout(10 s)` do fetch. Agora o relógio avança de 1 em 1 s.

Os assets da e falham igual, com capturas. A fonte externa (`fonts.googleapis.com`) foi trocada por fontes locais embutidas.

## 4. Interface (g)

**Sacolas.** A explicação dizia que quente e frio iam em sacolas separadas. A **regra do César de 05/10/2026**, gravada
no motor da Academia (commit `248923d4`), diz outra coisa:
- quente e frio se separam **dentro** da sacola;
- sacola externa a mais só com 6 ou mais latas, ou com vinho/saquê de 720 ml junto de outros itens.

A tela agora diz isso e nomeia as lacunas Q-031 (latas reconhecidas pelo nome; saquês de 720 ml nunca disparam). Com
isso, a leitura V0 §11.1 de `docs/Logica_Embalagens_DeliveryOS_V0.md` fica **superada**, e a pergunta da revisão d, «quente/frio conta como 2+?», está respondida: não conta.

Continuam com o César:
- o modelo da caixa 1500;
- a regra de 450+750 frios, 240+450 frios e 450 frio + 650 quente;
- Q-031.

O confirmado continua «sem registro»: nunca vira zero nem previsão.

**Tatá.** Os contadores do aparelho (aberto × dispensado) ganharam uma revisão no fim da Expedição. Ela mostra:
- o que está silenciado ou segurado, e até quando;
- um botão **Reativar** de 48 px, que desfaz só isso.

Aviso dispensado continua dispensado até piorar, e crítico nunca aparece silenciado.

**Testes da g, no recibo, sobre os assets copiados:**

| Teste | Resultado |
|---|---|
| sacolas (pacote real) | 17/17; mutantes 7/7 |
| tata-revisao | 13/13; mutantes 8/8 + controle |
| expedicao | 31/31; mutantes 10/10 |
| continuidade | 36/36 |
| prazos | 14/14 |
| cadeia | 29/29 |
| unificado | 15/15 |
| vigente | 14/14 |
| guarda | 10/10 |

No Chromium: `qa/qa-tata.cjs` 20/20 (inclui o alvo de 48 px e o Reativar) e `qa-revisao.cjs` 23/23.

**Limite declarado.** Os 5 assets novos respondem 401 sem sessão, então a comparação byte a byte do que está servido não foi
feita. O que subiu é o diretório com digest `771c36bc…`, conferido arquivo a arquivo antes do upload.

## 5. Regra dos 180 s na ponte (h + caixa): última leitura ≠ última mudança

**Causa, provada no caixa.** `deliveryModel` (consolidado r6) tomava `latest = max(observado_em)`, a última **mudança**, e
marcava a lista HISTORICAL_PARTIAL depois de 180 s sem nenhum pedido mudar, embora o leitor relesse o checkpoint a cada
ciclo (saúde HEALTHY, último sucesso ~15–60 s). O contrato assinado (`contrato-detalhado-embalagens-r2`) cortava pelo
mesmo critério: no caixa, na ingestão do Worker e na leitura. Num turno calmo, a lista sumia sem defeito nenhum, e a cadeia da f só
conseguia segurar uma lista que já tivesse chegado.

**Correção (contrato v2).** A lista também vale pela **releitura provada**: a `delivery_health` assinada do mesmo pacote,
com `recent_progress` (só existe com HEALTHY e as duas idades ≤ 180 s), no instante mais antigo entre o último sucesso e o
checkpoint, a ≤ 180 s do relógio de quem valida e no mesmo dia da lista. `latest_observed_at` **continua** sendo a última
mudança, e `observado_em` continua por pedido. Lista vazia continua inválida. Os 15 min seguem só como contingência.
- **Worker (h):** só o contrato muda; a entrada, os módulos, os assets e os bindings são os da g. Publicado pela guarda da linhagem.
- **Caixa:** `capture-gestor-integrado-r77c` + `consolidado-leitores-releitura-r7` ao lado dos originais; a ponte trocou
  uma linha (r77b → r77c); a cópia local do contrato virou a v2, gerada da v1 local e conferida pelo sha da v2 do
  repositório (`eae6f4a2…`). Na captura vale ≤ 150 s, folga para a nuvem, que exige ≤ 180 s. Recibo:
  `labs/copiloto-itaim-nuvem/caixa-ponte-0612/RECIBO_CAIXA_RELEITURA_V2.json`. Desfazer: `ensaio-v2.cjs --desfazer`.

**Testes.**

| Teste | Resultado |
|---|---|
| `qa/releitura-contrato.test.mjs` (receptor + cadeia, SQLite, Ed25519, pacote real envelhecido) | 18/18, reproduz a recusa da v1 |
| `qa/mutantes-releitura.cjs` | 10/10 + controle |
| teste no caixa, módulos reais | 17/17, reproduz a r6 cortando |
| regressão: cadeia, vigente-integracao, vigente, mutantes da cadeia | 29/29, 14/14, 36/36, 9/9 |
| no pacote da h (recibo) | releitura 17/17, unificado 15/15, cadeia 29/29, vigente 14/14, continuidade 36/36, prazos 14/14, guarda 10/10 |

**Achado no caminho.** No pacote real, `revision_observations.rows[].emitted_at` e `commercial_consultation.rows[].emitted_at`
são o `observado_em` do pedido (49 + 49 linhas). Um pacote de teste que mexa na última mudança sem mexer nos dois é
recusado por outro motivo. Por isso o teste os mantém juntos, e os mutantes provam que a recusa vem da regra certa.

## Não provado

- **A lista mantida sem mudança durante o turno.** A instalação foi às 02h23, sem pedidos do dia. Depois dela, a nuvem
  seguiu recebendo (leitura com 4 s e 20 s), e r77b e r77c capturaram igual. No turno, a sonda deve mostrar `direta` mesmo
  com minutos sem mudança.

- **A cadeia com o leitor aberto.** Conferir no turno de 06/12: `SELECT ultima_sequence,cadeia_ok,reobservado_ate FROM reader_delivery_cadeia`.
- **A estação delivery com dado.** À 01h43, deu 503 `SOURCE_UNAVAILABLE`, porque o leitor fecha às 23h05 por desenho. O Salão deu 200 com métricas.
- **Tudo que depende do caixa:**
  - a instabilidade do Salão;
  - o SAC 5397;
  - o heartbeat da R84 e as recusas;
  - a ficha de Entregas.

  O Desktop Commander precisa ser autorizado em `/mcp`.
- **As regras candidatas da Expedição**, que a equipe ainda não homologou.
