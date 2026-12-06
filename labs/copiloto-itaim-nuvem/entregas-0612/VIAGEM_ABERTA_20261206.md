# Entregas: a viagem que ficou aberta (06/12/2026)

Leitura só no caixa, pelo console de Entregas (127.0.0.1:5195, rotas `/api/snapshot` e `/api/trip/timeline`).
Os scripts de leitura são `viagem-ativa.cjs`, `viagem-ativa-2.cjs`, `viagem-linha-do-tempo.cjs` e
`pedido-viagem-estado.cjs`, em `claude-0612\`. Nenhum comando foi enviado e nada foi encerrado.

## 1. O que a linha do tempo mostra

| Fato | Valor |
|---|---|
| Viagem | `TR-9f4bb7b8…`, com 1 entrega |
| `trip_created` | 2026-12-04T23:41:41Z (20h41 SP de 04/12), autor `operacao` |
| `trip_started` | 2026-12-04T23:41:48Z, autor `motoboy` |
| Eventos depois da saída | nenhum: sem confirmação de entrega, sem retorno, sem fechamento |
| Rota GPS | nenhum ponto |
| Tempo aberta na leitura | mais de 19 h |

## 2. Uma discrepância que não está resolvida

O leitor do Teknisa põe o pedido dessa viagem no dia operacional de 05/12, com decisão às 20h57 SP de 05/12. A viagem
diz 04/12, 20h41. É um dia de diferença.

A hipótese mais provável é o relógio do aparelho. O `occurred_at` vem do cliente, e o relógio do aparelho já foi um
problema antes (ver `docs/etapa-4-8/RELOGIO.md`). Isso **não** foi provado. Não muda a conclusão abaixo, porque em
qualquer das duas datas a viagem está parada há horas e sem GPS.

## 3. Conclusão

**Não é uma entrega em andamento. É uma pendência operacional esquecida.** Nenhum ponto de GPS em toda a viagem e
nenhum evento depois da saída não combinam com um motoboy na rua. Combinam com a saída marcada e a viagem não
fechada no aplicativo.

## 4. Como regularizar pelo aplicativo (sem encerramento artificial)

Escolha um caminho só, conforme o que aconteceu de verdade.

**(a) O motoboy entregou.** O próprio motoboy confirma a entrega no aplicativo dele, na viagem aberta
(`ConfirmDelivery`). A ação é dele por regra (`RIDER_ACTIONS`). O retorno e o fechamento seguem o fluxo normal.

- Limite: o horário gravado é o do aparelho no momento da confirmação, não o da entrega real.
- Por isso, convém o líder anotar a hora real no motivo ou na observação, se o fluxo pedir.

**(b) Não dá para saber, ou não houve entrega.** O líder de delivery ou o gerente encerra a viagem na console de
Entregas. Na tela, o botão se chama **"Encerrar viagem"**; o comando enviado é `CloseTripManually`. O caminho exato
está no §6.

- Essa ação exige o papel `lider_delivery` ou `gerente`. O domínio exige um motivo, mas a console o preenche sozinha
  com o texto fixo "Encerramento pelo console", e o líder não consegue escrever o motivo real por esse botão (ver §6).
- Ela só vale nos estados `em_rota`, `retornando` ou `sem_atualizacao`.
- O motivo real deve ser anotado fora da console, no registro da operação. Exemplo: "viagem de 04/12 sem GPS e sem
  confirmação; fechada na conferência de 06/12".

O fechamento manual **não** marca a entrega como confirmada. A viagem passa a `encerrada` com
`close_mode: manual`, e a entrega fica no último estado que tinha. Isso é a verdade: nada foi confirmado.

## 5. O que o Claude não fez

O Claude não enviou comando, não fechou a viagem e não confirmou a entrega. Também não alterou o pedido.

## 6. Onde o líder encerra, exatamente

A fonte é o código da console: `src/entregas/ui/console/index.html` e `console.js`. A última mudança é de 01/11, antes do
pacote do serviço instalado no caixa em 04/12. A tela do caixa deve ser a mesma, mas isso **não** foi conferido byte a
byte: o Desktop Commander pediu nova autorização em `/mcp` durante esta rodada, e o caixa ficou inacessível.

1. No computador do caixa, abrir **http://127.0.0.1:5195/console/**.
2. Sem código guardado, a tela mostra **"Entrar"**. O líder entra com o **próprio código de acesso**. O papel vem do
   código, e o servidor usa o papel da sessão, não o da tela. Com o código de um operador comum, o encerramento é
   recusado ("papel não autorizado (líder/gerente)").
3. Na página **Entregas**, ir à coluna **"02 · Acompanhar", lista "Viagens da casa"**, e tocar na viagem do motoboy
   (`TR-9f4bb7b8…`). Quando não há outra viagem, ela já aparece em foco, porque a console foca primeiro a viagem
   `em_rota`.
4. Ela abre no painel da direita, **"Ver viagem em foco"**. O título é "Viagem com <motoboy>." e o estado é "Em rota".
5. Na fileira de botões desse painel, tocar **"Encerrar viagem"**. Os outros botões são "Iniciar retorno" e "Tirar um
   pedido".

Antes de tocar, o líder precisa saber três coisas:

- **Não há tela de confirmação.** Um toque envia o comando. O servidor recusa um segundo envio do mesmo comando.
- **O motivo gravado é fixo:** "Encerramento pelo console". O motivo real (§4) vai para o registro da operação.
- O botão também aparece em "Montagem" (`preparando_saida`), mas o domínio recusa nesse estado. Isso não afeta esta
  viagem, que está `em_rota`.

**Não alterado:** a console fica no Preservation Set (`src/entregas/`). Um campo de motivo livre seria uma mudança de
produto e espera decisão do César.

## 7. A ficha de Entregas depois da regularização

- **O que trava.** O instalador da ficha (`install-order-brief-20261205.cjs`, conduzido pelo vigia `aguardar-ficha.cjs`)
  só instala com **zero viagens ativas**. A conferência de 06/12 13h37Z contou `active: 1`, que é esta viagem. O vigia
  parou às 09h45 SP por desenho, sem instalar.
- **Depois do encerramento.** A viagem fica `encerrada`, e a contagem de ativas deve ir a zero. Assim a condição do
  instalador fica atendida. Isso **não foi verificado**: o caixa está inacessível (Desktop Commander sem autorização), e
  não foi lido se o instalador conta viagens ou entregas. Se contar entregas, a entrega que fica no último estado pode
  continuar travando. Isso é a primeira coisa a conferir.
- **Como prosseguir.** Com o caixa de volta:
  1. rodar o instalador em **modo conferência**, que só lê, e confirmar `active: 0`;
  2. instalar numa janela com a loja fechada;
  3. verificar a URL e a ficha de um pedido real.

  A instalação não deve cair no mesmo horário do Salão (07/12, 05h20–05h35) nem do SAC (08/12, 05h20), para que uma
  regressão tenha uma só causa. Ela pode vir depois do monitoramento do Salão, ou numa janela própria, com a decisão do
  César.

## 8. Rodada e (2026-12-06, noite) — regra exata do instalador, por que a equipe não consegue regularizar, e o encerramento seguro

### 8.1 O que o instalador da ficha considera viagem ativa (lido no caixa, só leitura)
`itaim-dispatch-service-20261204\install-order-brief-20261205.cjs`, função `idle()`:
`GET http://127.0.0.1:5195/api/snapshot` com o token de `config.users[0]` de `console-operacional.json`, e
`active = trips.filter(t => t.state !== "encerrada").length`, `pending = snapshot.pending_sync`.
Instala só com `active === 0 && pending === 0`, conferido duas vezes (antes do estágio e de novo logo antes de parar o
serviço: "Trip became active during preflight"). Qualquer estado diferente de `encerrada` bloqueia — inclusive
`preparando_saida`, `retornando` e `sem_atualizacao`. `users[0]` é `operador_expedicao` ("atendimento"), que vê a casa
inteira (o snapshot de motoboy seria filtrado; não é o caso).

Medido agora com o mesmo usuário (`claude-0612\ficha-ativa.cjs`, só contagens e estados, nunca token):
`trips_por_estado = { em_rota: 1 }`, `ativas_regra_instalador = 1`, `pending_sync = 0`. A viagem é
`TR-9f4bb7b8…`, em `em_rota`, com 1 entrega em `em_rota` (não confirmada).

### 8.2 Achado: na 5195 ninguém pode encerrar administrativamente
`console-operacional.json` tem **dois** usuários: `operador_expedicao` (atendimento) e `motoboy_interno`
(itaim-motoboy-filho). `CloseTripManually` exige `lider_delivery` ou `gerente` (`auth.ts MANUAL_CLOSE`). Portanto o
caminho do §6 ("Entrar com o código do líder") **não existe neste caixa**: o operador recebe recusa do servidor.
Caminhos legítimos que restam:
1. **O próprio motoboy, no app dele:** confirmar a entrega (se de fato entregou) → iniciar retorno → retorno detectado.
   O fechamento automático exige evidência de retorno (`DetectReturn`: dwell e velocidade), ou seja, GPS ligado.
2. **Encerramento administrativo:** exige criar um usuário líder/gerente na 5195 — é **criar credencial**, decisão do
   César; não foi feito.
Nenhuma viagem foi encerrada. Nenhum arquivo da 5195 foi alterado.

### 8.3 Encerramento seguro pelo console — desenvolvido e testado no repositório (não instalado)
`src/entregas/ui/console/console.js` (+ `console.css`), `src/entregas/foundation/close-view.ts`, e o snapshot dos dois
facades (`pilot-facade.ts`, `UiApplicationFacade.ts`) ganhando `close` só em viagem encerrada.
- **Confirmação explícita:** o primeiro toque só abre um painel; nada é enviado.
- **Motivo obrigatório:** texto livre, mínimo 10 caracteres (aparado), máximo 280; o motivo fixo antigo acabou.
- **Responsável identificado:** o painel mostra papel e id da sessão; o servidor já gravava o ator **da sessão** no
  evento `trip_closed_manual` (o ator que a página manda é ignorado no piloto) — provado: gravou `ger-1`.
- **Auditoria:** o evento existente (`trip_closed_manual`, `payload {reason, actorRole, close_mode:"manual"}`,
  `manual_close_actor`, `manual_close_reason`) — sem tabela, evento ou migration novos.
- **Proteção contra acidente:** confirmar fica desabilitado sem motivo válido **e** sem marcar "Entendo que isto não
  confirma nenhuma entrega"; Cancelar e Esc descartam; o botão só aparece onde o domínio aceita
  (`em_rota`, `retornando`, `sem_atualizacao`) — antes aparecia em `preparando_saida` e falhava.
- **Administrativo ≠ entregue:** o painel lista os pedidos que ficam como estão; na lista, viagem encerrada à mão
  mostra "Encerramento administrativo · não confirma entrega · N pedido(s) sem confirmação · Motivo · por <ator>",
  com o motivo escapado; o fim natural mostra "Encerrada no fluxo normal".
- **Servidor:** regra do domínio inalterada (motivo não vazio, papéis líder/gerente). O mínimo de 10 caracteres é da
  interface; subir o mínimo no domínio mudaria contrato de testes existentes ("quero fechar") e fica para o César.

Prova: `src/entregas/ui/run-console-close-tests.ts` (piloto real + Chromium, sintético) **12/12**; **controle**: a mesma
suíte contra o `console.js` anterior reprova (E1: o primeiro toque já encerrava). Suítes existentes verdes:
`run-ui-tests` 24, `run-acceptance-a01-a39`, `run-session-isolation-tests` 20, `foundation/run-tests` 14,
`run-real-trip-ui-tests` (todas exit 0); `tsc --noEmit` limpo.
Execução: `npx tsx src/entregas/ui/run-console-close-tests.ts` (sem script npm: o manifesto é compartilhado, Q-004).
**Não instalado:** a 5195 roda o build `dispatch-intake-candidate-20261203`; levar isto ao caixa é uma publicação com
janela e rollback, junto da ficha, depois da regularização.

## 9. Rodada f (06/12): perfis de líder/gerente e o encerramento seguro na 5195

### 9.1 Perfis individuais — preparados, não emitidos
`perfil-entregas.cjs` usa a autenticação que a 5195 já tem (config `users`: actor_id, papel, rótulo, token próprio; todo
comando grava o `actor_id` de quem agiu). `conferir` só lê (comprimento do token, nunca o token). `emitir` exige
`--decisao-cesar`, aceita só `lider_delivery` ou `gerente`, gera token de 32 bytes mostrado **uma vez, só na tela**,
faz backup por SHA, escreve atômico e **restaura a config** se qualquer invariante quebrar: usuários existentes byte a
byte iguais, exatamente um perfil novo, ids e tokens únicos, nada fora de `users` muda. A auditoria
(`perfis-auditoria.jsonl`) guarda só os 12 primeiros hex do SHA-256 do token. `revogar` só tira líder/gerente. Operador
comum e motoboy nunca são tocados. Testado localmente em config sintética (recusas, emissão, auditoria sem token,
`findUserByToken` resolvendo o líder, revogação). **Efeito só depois do reinício do piloto da 5195**, que lê a config
na partida — outra janela segura. **Emitir é decisão do César** e não foi feito. Achado lateral: o token do motoboy na
config de produção tem 14 caracteres.

### 9.2 Encerramento seguro portado para a console da 5195
A 5195 serve outra linhagem de console (rota, intake, roster do servidor). `portar-encerramento-5195.cjs` aplica o
encerramento de 0c8bb518 por **substituições ancoradas** (cada âncora existe uma vez no `console.js` de SHA
`806465513C9C2F46…`, ou nada é gerado) e o CSS por **acréscimo conferido** (`D905F3AD…` + `console-encerramento.css` =
`53DB1417…`, byte a byte o `console.css` de 0c8bb518). No caixa: porte gerado em `claude-0612\entregas\staging\`
(`2A515AD4…`), `node --check` como módulo verde, produção intocada (SHA conferido depois).

**Teste noturno** (`teste-encerramento-5195-noite.cjs`, armado oculto para 06/12 23h50, só com a 5298 fechada): sobe o
**mesmo build de servidor** da 5195 noutro processo, porta, dados e config sintéticos (`source_mode: simulated`,
nenhuma variável `ENTREGAS_*`/`DELIVERYOS_*` herdada), UI copiada para um temporário, Chrome do caixa pelo
playwright-core do candidato. **Controle primeiro:** o E1 contra o console ORIGINAL tem de reprovar (lá o 1º toque já
encerra); se passar, o veredito é `INVALIDO`. Depois E1–E8, E10–E12 adaptados. Limites declarados no próprio resultado:
o snapshot da 5195 não traz `close`, então a lista não distingue encerramento administrativo (E9 vira limite, não
aprovação) — a distinção fica no evento `trip_closed_manual` (`close_mode: manual`) e na linha do tempo; se a linha do
tempo não expuser o motivo, também é registrado.

**Instalação:** `instalar-encerramento-5195.cjs` (só UI, sem reiniciar o piloto): portões = teste APROVADO com controle
vermelho **e os mesmos SHA** (original, portado, CSS, servidor) que estão no disco, produção ainda no SHA testado, 5298
fechada, 5195 servindo o original, janela 05h20–05h35; backup; cópia atômica; confere o SHA **servido** pela própria
5195 e reverte se não bater. `conferir` hoje: só faltam o teste, a loja fechada e a janela. `janela-encerramento-1012.cjs`
armado para **10/12 05h22–05h30** (07 Salão, 08 SAC, 09 leitor: uma mudança por janela). Instalar sem perfil é inofensivo:
na config de hoje ninguém é líder/gerente, então ninguém vê o botão.

### 9.3 Sequência até a ficha
1. Teste noturno APROVADO (06/12) → instalação do console (10/12, automática se os portões passarem).
2. **César decide** quem recebe perfil (`emitir … --decisao-cesar`) → reinício do piloto numa janela segura.
3. O líder, com o próprio código, encerra a viagem antiga pelo painel (motivo + declaração). **O Claude não encerra.**
4. Viagem regularizada → instalador da ficha de Entregas (§7) volta a ser elegível.
