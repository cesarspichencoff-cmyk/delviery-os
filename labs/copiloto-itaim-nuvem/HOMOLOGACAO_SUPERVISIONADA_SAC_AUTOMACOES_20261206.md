# Homologação supervisionada: SAC da loja e automações do iFood (06/12/2026)

Este é o roteiro curto. Cada passo diz quem faz e qual evidência fica registrada. Os detalhes estão em
`sac-5397/RECIBO_SAC_LOJA_T2.json` e `r84-0612/ENSAIO_SUPERVISIONADO_IFOOD_20261206.md`.

Regra comum aos dois roteiros: **nenhuma evidência guarda nome, telefone, endereço ou texto de conversa.** Ficam só
contagens, estados, horários e SHA.

## A. SAC da loja (transporte T2)

**Quando:** numa janela segura (loja fechada, 05h20–05h35 SP), com a R84 em CONNECTED/IDLE.

- **Não** na manhã de 07/12: essa janela é da correção do Salão. Duas mudanças na mesma janela não deixam saber qual
  causou um efeito.
- Proposta: 08/12, 05h20.

| # | Quem | O que faz | Evidência coletada |
|---|---|---|---|
| A1 | Claude | `node instalar-sac-loja.cjs conferir` | 12/12 SHA da pasta preparada, SHA da 5397 (`d680400f…`), estado da R84 |
| A2 | Claude | `node instalar-sac-loja.cjs instalar` | backup em `sac-loja-rollback` com SHA, `node --check`, arquivos instalados com SHA |
| A3 | Claude | `node instalar-sac-loja.cjs reiniciar` (recusa sem R84 IDLE) | tempo até o vigia reabrir a 5397; `/robo/estado` respondendo |
| A4 | Claude | `GET /api/sac/chat?unit_id=ITAIM` **uma vez** | status HTTP, schema, quantidade de conversas (zero é válido com a loja fechada) |
| A5 | **César**, no expediente, num momento calmo | Abre o Gestor e, ao lado, `http://127.0.0.1:5397/sac` no caixa. Olha por 2 minutos. | Ver "o que o César confere", abaixo |
| A6 | Claude, depois | Lê o log da 5397 e o contador do robô | quantas leituras do Gestor houve na janela de A5 e quantas falharam |

**O que o César confere em A5** (responder sim ou não a cada item):

1. A lista em `/sac` tem a **mesma quantidade** de conversas que a gaveta do Gestor.
2. As conversas estão na **mesma ordem**.
3. A tela do Gestor **não pula nem atrapalha** quem está atendendo.
   - Ponto de atenção conhecido: para ler, o robô abre a gaveta de conversas quando ela está fechada, rola e fecha.
   - A tela `/sac` pede de novo a cada 30 s, com cache de 15 s e uma leitura por vez.
   - Se isso mexer no Gestor enquanto alguém trabalha, a resposta é **não**, e o SAC volta atrás.
4. Dá para ler e tocar no tablet ou no caixa sem zoom.

**Rollback:** se qualquer resposta for não, executar `node instalar-sac-loja.cjs reverter` e depois
`node instalar-sac-loja.cjs reiniciar`. O backup é o de A2.

**Aceite:** 4 respostas sim e A6 sem falha. A resposta da Q-032 continua sua: o aceite libera o uso, não decide
nada além disso.

## B. Pronto e aviso de sacolas no iFood (R83 executor, R84 transporte)

Estes já estão no ar desde 02/12. Não há o que instalar. Falta **uso real com recibo**: nenhuma ação foi registrada
desde 02/12. Leitura de hoje: livro com 12 registros, todos de 02/12.

| # | Quem | O que faz | Evidência coletada |
|---|---|---|---|
| B1 | **César ou o líder** | Num pedido **novo** do turno (não um de 02/12), abre o app em Delivery/Sacolas → "Pronto rápido", escolhe o pedido pelo código iFood de 4 dígitos, confere fisicamente e aciona **uma vez** | hora do clique (anotar ou dizer) |
| B2 | **César ou o líder** | Confere no Gestor se o Pronto apareceu | sim / não |
| B3 | Claude, depois | `node conferir-acoes.cjs <hora-do-B1>` no caixa (só leitura) | 1 registro novo no livro, com estado; etapas da telemetria |
| B4 | **César ou o líder** | Para o aviso de sacolas: o mesmo de B1–B3 num pedido com **2 ou mais sacolas** conferidas | idem |

Regras do roteiro:

- **INCERTO não se repete.** Confere-se no Gestor, e a revisão é humana.
- **Um pedido por vez.**

**Conta para o portão do R55** só o registro com prova do robô, isto é, um evento nativo **depois** do clique.
JA_PRONTO e FEITO_HUMANO não contam. O portão pede:

- 3 Prontos e 1 aviso provados, em pedidos distintos;
- 24 h sem INCERTO aberto.

Ligar o automático depois disso continua sendo decisão sua.

## C. O que o Claude não faz em nenhum dos dois

O Claude não:

- aciona Pronto ou aviso;
- abre conversa de cliente;
- envia mensagem;
- repete INCERTO;
- liga automático;
- instala o SAC fora da janela segura.
