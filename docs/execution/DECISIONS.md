---
lifecycle:
  artefato: docs/execution/DECISIONS.md
  status: ACTIVE
  authority_scope: decisions
  superseded_by: null
  atualizado_em: "2026-12-31"
  state_basis: 6b00de5
---

# Decisões — Macro-Prompt 1/3

> Uma decisão entra aqui quando escolher diferente teria produzido um sistema
> diferente. O que é consequência óbvia de outra decisão não entra.
>
> Cada uma diz o que foi decidido, **contra o quê**, e o que ela custa. Decisão
> sem alternativa registrada é decisão que ninguém consegue revisar depois.

---

## D1 — O crítico grava, o assíncrono consome

**Decidido:** dois processos separados, com o mesmo código e ciclos de vida
diferentes. O crítico nunca espera de forma síncrona por CRM, Copiloto, IA ou
qualquer coisa da lista `FORBIDDEN_IN_CRITICAL`.

**Contra:** um processo só com módulos internos, que é mais simples de operar.

**Por quê:** a rua não pode parar porque uma projeção travou. Num processo só,
qualquer consumidor lento vira latência de quem está entregando — e o sintoma
aparece como "o app está lento", nunca como "o CRM está lento".

**Custo:** dois processos para operar, duas imagens para acompanhar, e uma
classe nova de problema (backlog) que não existiria no monólito.

**Como está protegida:** testes estruturais afirmam sobre os *imports reais*
que o Entregas não importa módulo proibido e que o crítico não importa o worker.

---

## D2 — PostgreSQL é a fonte de verdade online; o FileUnitOfWork fica

**Decidido:** o banco passa a ser a verdade quando há rede. O
`FileUnitOfWork` existente permanece **intocado**, como caminho local e de
recuperação.

**Contra:** migrar tudo para o banco e apagar o caminho em arquivo.

**Por quê:** o caminho em arquivo é o que já rodou e é o que funciona quando o
banco não responde. Apagá-lo agora trocaria uma redundância barata por uma
dependência total, antes de o banco ter histórico de operação.

**Custo:** dois caminhos de persistência para manter coerentes.

---

## D3 — `pg` entra como primeira dependência de runtime, isolado atrás de uma porta

**Decidido:** o repositório, que tinha zero dependências de runtime, passa a ter
uma: o driver `pg`. Ele é usado em **um** arquivo (`persistence/sql-client.ts`).
Os repositórios conhecem só a interface `SqlClient`.

**Contra:** (a) falar com o banco via `psql` por processo filho, mantendo zero
dependências; (b) usar o SDK do provedor hospedado direto.

**Por quê:** (a) é frágil e lento para o caminho crítico. (b) foi vetado pela
arquitetura congelada — acoplar o domínio ao SDK de um provedor transforma
troca de fornecedor em reescrita. A porta preserva a promessa de "contratos de
provedor substituíveis" ao custo de uma dependência ubíqua e MIT.

**Custo:** uma dependência a auditar. O `npm audit` continua com o mesmo
apontamento pré-existente (`xlsx`), e nenhum novo.

---

## D4 — Migration nova em vez de editar a aplicada

**Decidido:** `device_id` e `sequence_local` entraram no event log pela
migration `0002`, e não editando a `0001`.

**Contra:** editar a `0001`, que era mais limpo — nada estava em produção.

**Por quê:** a `0001` já tinha sido aplicada e validada contra um PostgreSQL
real. Reescrever migration aplicada é exatamente como o schema fica diferente
entre duas máquinas sem ninguém perceber. A disciplina só vale se valer quando
é inconveniente.

**Custo:** um arquivo a mais e um histórico com um passo que poderia ter sido
um só.

---

## D5 — Schema no boot só em ambiente local

**Decidido:** `DELIVERYOS_MIGRATE_ON_BOOT` é ligado por padrão apenas em
`local`. Em piloto e produção, a migration é um passo explícito
(`npm run migrate`, ou o serviço `deliveryos-migrate` da composição).

**Contra:** aplicar sempre no boot, que dispensa um passo do deploy.

**Por quê:** N réplicas subindo juntas correriam a mesma migration ao mesmo
tempo. Um deploy vira corrida, e o resultado depende de quem chegou primeiro.

**Custo:** um passo a mais no procedimento de deploy, e a possibilidade de
alguém esquecê-lo — mitigada pelo `depends_on: service_completed_successfully`.

---

## D6 — `/health` e `/ready` são rotas diferentes

**Decidido:** `/health` descreve o estado com detalhe, para gente. `/ready`
responde ao balanceador, e só é 200 quando o processo consegue **persistir**.
`degraded` responde 200; `blocked` responde 503.

**Contra:** uma rota só, que é o padrão da maioria dos serviços.

**Por quê:** um processo vivo que não grava está saudável como processo e
inútil como destino. E o inverso também importa: tirar do balanceador um
crítico degradado por ausência do consumidor assíncrono seria derrubar a rua
por causa de um backlog.

**Custo:** duas rotas para manter coerentes entre si.

---

## D7 — A sonda de armazenamento escreve

**Decidido:** `probeStorage` executa um `INSERT ... ON CONFLICT DO UPDATE`, e
não um `SELECT 1`.

**Contra:** `SELECT 1`, que é mais barato e é o que quase todo mundo faz.

**Por quê:** `SELECT 1` passa com o disco cheio e com a réplica em modo somente
leitura — os dois cenários em que o crítico precisa dizer "bloqueado". Uma
sonda que não exercita a capacidade que promete não é sonda.

**Custo:** uma escrita a cada verificação, numa linha dedicada da tabela de
migrations.

---

## D8 — Lease vencido não consome tentativa

**Decidido:** `reclaimExpired` devolve o job à fila sem incrementar `attempts`.

**Contra:** contar, tratando "sumiu" como "falhou".

**Por quê:** lease vencido significa que o processo morreu — o trabalho sequer
chegou a falhar. Cobrar tentativa ali mataria por dead-letter um job que nunca
foi executado, e faria uma reinicialização de máquina parecer erro de negócio.

**Custo:** um job que trava o worker de forma reprodutível pode ser retomado
para sempre. Aceito porque o sintoma disso é backlog visível, e não dado
perdido em silêncio.

---

## D9 — Jitter determinístico, não aleatório

**Decidido:** o jitter do backoff é derivado por hash da chave de idempotência.

**Contra:** `Math.random()`, que é o padrão.

**Por quê:** o objetivo do jitter — evitar que mil mensagens que falharam
juntas voltem juntas — é atingido igual. Mas com hash, a mesma mensagem espera
sempre o mesmo tempo, e uma investigação pode ser reproduzida.

**Custo:** duas mensagens com a mesma chave teriam o mesmo atraso. Não acontece:
a chave é única por construção.

---

## D10 — Append-only por trigger no banco, não por disciplina no código

**Decidido:** `UPDATE` e `DELETE` no `platform.event_log` são recusados por uma
trigger do PostgreSQL.

**Contra:** garantir no código da aplicação, que é mais simples de testar.

**Por quê:** o event log é a memória da operação. Uma garantia que depende de
todo mundo lembrar de respeitá-la não é garantia — e "todo mundo" inclui
scripts de manutenção, correções manuais e o próprio teste. A prova disso é que
a limpeza da suíte de repositórios **bateu na trava** e teve que usar
`TRUNCATE`.

**Custo:** correções legítimas exigem passo deliberado.

**Correção (2026-09-23, Append-Only Closure).** A "prova" acima era o buraco.
A trava é `FOR EACH ROW`, e `TRUNCATE` não dispara trigger de linha: a suíte
não bateu na trava, passou por baixo dela. A garantia valia linha a linha e
não valia para a tabela inteira. A decisão não muda; a migration 0004 a
estende ao `TRUNCATE`, com trigger de comando e a mesma função, e nenhuma
suíte limpa mais o event log, porque cada uma cria o próprio banco. Ver
`docs/etapa-4-8/APPEND-ONLY.md`.

---

## D11 — Conexão remota sem TLS é recusada no boot

**Decidido:** `createPgClient` lança se a URL não for local e `ssl` for falso.

**Contra:** avisar no log e seguir.

**Por quê:** credencial e dado de operação atravessando a internet em claro não
é escolha de configuração, é defeito. Localhost fica liberado porque o
PostgreSQL efêmero de teste não tem certificado, e exigir TLS ali empurraria
alguém a desligar a checagem inteira.

**Custo:** um ambiente com TLS mal configurado não sobe. É o comportamento
desejado.

---

## D12 — A composição não publica porta nenhuma

**Decidido:** nenhum serviço tem `ports:`. Banco e crítico usam `expose`.

**Contra:** publicar a porta do banco para facilitar inspeção.

**Por quê:** numa VM com IP público, publicar o PostgreSQL é entregar o banco
para a internet — e é um erro de uma linha, fácil de introduzir e difícil de
notar. A auditoria trava isso, e o teste foi verificado por injeção de defeito.

**Custo:** inspecionar o banco exige entrar na rede do Docker.

---

## D13 — O gate de endereço do Android roda no grafo de tarefas

**Decidido:** a recusa de endereço não-HTTPS ou local acontece em
`gradle.taskGraph.whenReady`, e vale só para `pilot` e `release`.

**Contra:** validar na configuração do projeto, que foi a primeira versão.

**Por quê:** medido — na configuração, o gate derrubava `assembleDebug`,
`testDebugUnitTest` e até `tasks`. O desenvolvedor perdia a bancada inteira por
causa de uma variante que não pediu.

**Custo:** o erro aparece um pouco mais tarde no build. Irrelevante: ele aparece
antes de qualquer bit ser compilado para a variante.

---

## D14 — `pilot` é variante separada de `release`

**Decidido:** três variantes, com `applicationIdSuffix = ".pilot"`.

**Contra:** usar `release` para o piloto.

**Por quê:** são binários com propósitos diferentes, e o sufixo permite conviver
com outra instalação no mesmo aparelho. Sem ele, instalar o piloto apagaria os
dados locais da outra — inclusive eventos ainda não sincronizados.

**Custo:** uma variante a mais para manter.

---

## D15 — O que não pôde ser provado é declarado, não contornado

**Decidido:** Docker Desktop (licença comercial) não foi instalado; conta em
provedor de nuvem não foi criada; APK não foi para aparelho. Cada ausência
está registrada em `STATE.json` com o substituto e o que exatamente falta.

**Contra:** instalar e seguir, ou omitir a limitação.

**Por quê:** licença comercial e criação de recurso com potencial de cobrança
são decisões do César, e silêncio nunca é autorização. Omitir seria pior: um
relatório que não distingue "verificado" de "escrito" não serve para decidir
nada.

**Custo:** o veredito carrega itens abertos, e alguém precisa fechá-los.

---

# Decisões da recuperação — 2026-07-27

> O Macro-Prompt 2 foi interrompido pelo fim dos créditos antes de qualquer
> checkpoint. Estas seis decisões são sobre **como preservar**, não sobre o que
> construir.

## D16 — Snapshot externo ANTES de qualquer operação Git

**Decidido:** copiar os 78 arquivos não rastreados um a um para fora do
repositório, e gerar o patch dos rastreados, antes de criar branch ou commitar.

**Contra:** ir direto ao commit WIP, que já preserva tudo.

**Por quê:** o commit WIP depende do Git funcionar como esperado. O snapshot
não depende de nada — é cópia de arquivo. Se qualquer operação Git tivesse
saído errado, o trabalho ainda existiria.

**Custo:** duplicação temporária. Aceito: o custo de duplicar 78 arquivos é
nulo perto do custo de perdê-los.

**Detalhe que quase custou caro:** o `tar` do Git Bash interpretou `C:/...`
como host remoto e falhou — mas falhou **ruidosamente**, e a verificação de
contagem (78 = 78) foi o que confirmou a cópia manual. Um `tar` que falhasse em
silêncio teria produzido um snapshot vazio com cara de completo.

## D17 — WIP e checkpoint principal SEPARADOS

**Decidido:** duas referências. `wip/macro2-interrupted-recovery-20260727`
guarda tudo, sem juízo. A branch principal recebe só o comprovado.

**Contra:** um commit só, marcado como "WIP", na branch principal.

**Por quê:** misturar preservação com aprovação faz o histórico da branch
principal deixar de significar "isto funciona". Quem olhar o log daqui a três
meses precisa poder confiar que cada commit ali passou em teste.

**Custo:** uma branch a mais para lembrar de limpar depois.

## D18 — O port do Conference Brain NÃO foi aceito

**Decidido:** 309/314 fica só no WIP.

**Contra:** aceitar com os 5 documentados como inaplicáveis.

**Por quê:** duas razões independentes, e cada uma bastaria. Primeira: o
subagente **terminou em erro** por limite de gasto — o resultado é de um
processo interrompido, não de um processo que concluiu. Segunda: a hipótese de
que os 5 são guardas de compatibilidade a módulos vizinhos é **coerente com as
mensagens de erro, e não foi provada**. Coerente não é provado.

**Custo:** o trabalho fica um passo atrás. Recuperável a qualquer momento a
partir do WIP.

**O que NÃO fazer na retomada:** apagar os 5 testes para ficar verde. Eles
existem para impedir que um sprint quebre o motor de 8 praças. Apagá-los remove
a proteção, não o problema.

## D19 — `shadow.ts` entrou no checkpoint

**Decidido:** incluir, contrariando a suposição de que estaria incompleto.

**Contra:** deixá-lo no WIP junto do resto, por precaução.

**Por quê:** a suposição foi verificada e é falsa. O arquivo fecha com `}`, não
tem marcador de interrupção, passa no `tsc`, e tem teste dedicado dentro dos 45
verdes — inclusive o que afirma que o estado `executed` **não existe** no
contrato. Excluir por precaução, com a evidência apontando o contrário, seria
substituir medição por medo.

**Custo:** nenhum identificado. A ressalva real — que ele não está **integrado**
— está registrada em três lugares, e vale igualmente para os outros três
módulos da ponte.

## D20 — O P0 do Android não foi corrigido nesta missão

**Decidido:** reproduzir e documentar, não corrigir.

**Contra:** corrigir, já que a causa é conhecida e o JDK funciona nesta máquina.

**Por quê:** a missão de recuperação proíbe implementação nova, e com razão. A
correção não é de uma linha: exige decidir o modelo de autenticação de
dispositivo, e essa decisão é a próxima frente inteira. Começá-la com crédito
incerto produziria exatamente o estado que esta missão existe para desfazer.

**Custo:** o P0 continua aberto. Está reproduzido com precisão de arquivo:linha,
então a retomada começa da correção, não da investigação.

## D21 — O Figma não foi consultado

**Decidido:** nenhuma chamada ao MCP do Figma.

**Contra:** ao menos registrar o que o agente interrompido chegou a criar lá.

**Por quê:** a missão proíbe explicitamente. E o que importa saber já está
registrado e verificado: o arquivo aceita escrita, as três páginas existem, e
`docs/figma/` não existe no repositório.

**Custo:** não se sabe se o agente interrompido chegou a criar variáveis no
arquivo antes de morrer. A retomada precisa **verificar antes de criar**, senão
duplica.

---

## D22 — O consumidor guarda o fato e recalcula

**Decidido:** o consumidor da Operação Viva registra o fato e recomputa a
projeção inteira a cada leitura.

**Contra:** aplicar o efeito de cada mensagem sobre um estado mutável, que é o
padrão e é mais rápido.

**Por quê:** a alternativa mutável exige que cada aplicação seja idempotente
**e** comutativa — duas propriedades que dependem de quem escreve cada handler
lembrar delas. Guardando fato e recomputando, idempotência, ordem e expiração
deixam de ser casos a tratar e viram consequência de `projetar` ser função
pura. A evidência de que funciona: os 23 testes passaram de primeira.

**Custo:** recomputar é O(n) por leitura. Aceitável enquanto n é o volume de um
turno; quando não for, a saída é snapshot periódico + replay incremental, sem
mudar a semântica.

## D23 — Roteabilidade antes do payload

**Decidido:** a ingestão verifica se o tipo tem consumidor antes de validar o
conteúdo.

**Contra:** validar o payload primeiro, que era a ordem original.

**Por quê:** o teste mostrou o diagnóstico errado — um tipo sem consumidor era
recusado como "payload inválido", o que mandaria o produtor consertar
exatamente o que já está certo. Um erro que aponta o lugar errado custa mais
que nenhum erro.

**Custo:** nenhum identificado.

## D24 — Replay não emite mensagem de outbox

**Decidido:** `reconstruirPorReplay` recalcula estado derivado e não enfileira
nada.

**Contra:** reprocessar a outbox junto, o que reconstruiria "tudo".

**Por quê:** emitir trabalho crítico de novo faria um fato de ontem disparar
efeito hoje. Replay reconstrói o que é DERIVADO; o que já aconteceu no mundo
não acontece duas vezes.

**Custo:** um efeito externo perdido por bug de consumidor não volta por
replay. Correto — ele precisa de decisão humana, não de reprocessamento
automático.

---

## D25 - A rota mora fora do servidor HTTP

**Decidido:** `tratarLoteGps` recebe cabecalhos e corpo e devolve status e
corpo. O `critical.ts` le o socket e escreve a resposta.

**Contra:** tratar a requisicao dentro do `createServer`, como e o comum.

**Por que:** testar a rota subindo servidor exige sincronizar processos por
texto - e isso ja produziu falso verde nesta base (L3). Separada, a cadeia
inteira (autenticacao, contrato, transacao, resposta) e testavel em processo,
com relogio injetado e sem porta.

**Custo:** o `critical.ts` tem um trecho de leitura de corpo que nao e coberto
pelos testes de wiring. Registrado como nao exercitado.

## D26 - A rota e `/api/gps/batch`, a que o Android ja fala

**Decidido:** o servidor adota o caminho e o formato existentes do aparelho.

**Contra:** desenhar um endpoint novo, mais limpo, e adaptar o Kotlin.

**Por que:** mudar o Kotlin significa recompilar e reinstalar em cada aparelho
em campo, e um aparelho com versao velha pararia de sincronizar no dia do
deploy. O servidor e a peca barata de mudar; o parque de celulares e a cara.

**Custo:** o adaptador de formato fica no servidor para sempre. Aceito - e onde
ele custa menos.

## D27 - O handler lanca em vez de engolir

**Decidido:** mensagem nao aplicavel faz o handler lancar.

**Contra:** registrar e devolver, tratando como processada.

**Por que:** o `AsyncRuntime` traduz excecao em tentativa contada, backoff e
dead-letter com motivo. Engolir devolveria "processado" para algo que ninguem
processou, e o problema sumiria da fila sem nunca ter sido resolvido.

**Custo:** uma mensagem estruturalmente incoerente consome tentativas antes de
morrer. Correto: ela precisa aparecer, nao desaparecer.

---

## D28 - Port seletivo do nucleo do Conference Brain

**Decidido:** portar ~18 arquivos do nucleo, com adapter de entrada novo.

**Contra:** (B) reimplementar sobre os contratos atuais; (C) portar tambem os
vizinhos para satisfazer os 5 guardas; (D) portar os 65.

**Por que:** o nucleo e autocontido - a varredura de `require` devolve so
`crypto`, `fs`, `path` e `playwright` opcional. Ele passa 309/309 no isolamento
e o gate independente confirma 12/12 as correcoes dos Sprints 2.3 e 2.4.

Reimplementar (B) descartaria doze correcoes de seguranca adversarial que
existem **porque a versao obvia delas estava errada** - PII por allowlist com
`fullMatch`, canonicalizacao de hostname, determinismo de empate, idempotencia
por identidade de fato - e faria isso sem os 309 testes para acusar o erro.

Portar os vizinhos (C) traria dois modulos que o DeliveryOS nao usa, so para
satisfazer guardas que protegem um repositorio onde aqueles modulos existem.
Aqui eles nao existem, e o guarda perde o objeto.

**Custo:** os 5 guardas ficam inaplicaveis e precisam de marcacao explicita.
**Nao devem ser apagados** - se um dia os modulos existirem, eles voltam a
valer. Apagar remove a protecao, nao o problema.

**Risco identificado:** o bloco 4B4. As duas listas de nove dimensoes descrevem
coisas diferentes - as do Brain sao sobre PEDIDO observado em tela, as da
Operacao Viva sao sobre CARGA da operacao. Forcar correspondencia campo a campo
produziria um mapeamento que parece certo e mente.

---

## D29 - O adapter da Operacao Viva nao emite pedido nenhum

**Decidido:** `orders` e sempre `[]`. O adapter atravessa escopo, saude da
fonte, contexto e procedencia - e recusa, por escrito, tudo que exigiria
identidade de pedido.

**Contra:** (A) usar `trip_id` como `external_id`, que era o caminho obvio e o
unico que produziria um adapter "que funciona"; (B) mapear `estado` da viagem
para `order_state`; (C) mapear a viagem para `courier_state`.

**Por que:** o risco registrado no 4B4 nao era teorico, e a causa dele e mais
funda do que vocabulario divergente. O Brain indexa por **pedido**
(`external_id`); a Operacao Viva indexa por **viagem** (`trip_id`); e a
projecao do HEAD **nao carrega identidade de pedido**. `order_id` existe no
envelope (`contracts/event-catalog.ts:95`) e e usado como chave de particao na
ingestao (`ingest/ingest-service.ts:131`), mas `projetar()` nao o propaga para
`ViagemAcumulada`. Nao ha a que prender uma observacao de pedido.

(A) faria o Brain gravar `live_observations` com um `trip_id` no campo do
pedido, abrir relogio de Conferencia para uma viagem e reconciliar dimensoes de
pedido a partir de fato de motoboy. (B) fundiria LOGISTICA com PRODUCAO -
`entregue` e sobre a rua, `finalized` e sobre a cozinha - que e exatamente o
erro que o modelo multidimensional do Sprint 2.1 existe para impedir. (C)
afirmaria que o iFood alocou entregador, quando o motoboy e da propria loja.

As tres produziriam um sistema que roda, mostra numero e mente. Ausencia
declarada e pior de vender e melhor de operar.

**Custo:** o Brain nao recebe nenhuma dimensao de pedido desta fonte, e vai
continuar assim ate alguem decidir - com evidencia, no lugar certo - o que uma
viagem afirma sobre um pedido. O custo esta pago em visibilidade: os dez campos
ausentes viajam em `signals.criticalFieldsMissing` e o observador os grava em
`live_cycle_runs.fields_missing`, entao a ausencia vive no registro duravel do
proprio Brain, nao num comentario.

**O que destravaria:** propagar `order_id` em `ViagemAcumulada`. E decisao de
produto, nao de adapter - por isso, se um `order_id` aparecer numa viagem hoje,
o adapter o REGISTRA em `recusas.identidade_de_pedido` e continua nao emitindo
pedido. Aparecer e motivo de decisao humana, nunca de mapeamento automatico.

---

## D30 - A unica ponte semantica e a saude da fonte

**Decidido:** `integridade_sinal` da Operacao Viva traduz para
`LIVE_SOURCE_HEALTH` do Brain. E a unica traducao de valor que este adapter faz.

**Contra:** nao traduzir nada, deixando o Brain classificar a saude por conta
propria com `classifyCycleHealth`.

**Por que:** e legitima por um motivo preciso, e nao por conveniencia: os dois
lados falam da **qualidade da observacao**, nao da operacao. `stale` de um lado
e `stale` do outro querem dizer a mesma coisa - "o que eu sei esta velho".

A alternativa foi rejeitada por ser ativamente mentirosa: `classifyCycleHealth`
espera sinais de TELA (`containerFound`, `captchaDetected`,
`layoutSignatureMatch`). Sem `containerFound`, ela devolve `layout_changed` -
e nao existe layout nenhum aqui para ter mudado. Por isso o adapter entrega
`health` pronta e nao fabrica um unico sinal de tela.

**Custo:** `available` nunca e emitido, em nenhum caminho. No Brain, `available`
e o que autoriza `mayAffirmOperationalLoad`, e esta fonte nao observa um unico
pedido - deixar passar um `available` daqui faria a Conferencia afirmar carga
com base em dado que nao e dela. Consequencia aceita: a Conferencia nunca fica
"disponivel" so porque a Operacao Viva esta saudavel.

---

## D31 - A carga do store valida com o mesmo porteiro da escrita

**Decidido:** `load()` valida cada registro com o MESMO `validate()` que `put()`
usa. O que nao passa vai para `invalid_lines`, contado em `health()`, nunca para
a memoria.

**Contra:** manter a carga rapida e confiar que, como so o `put` grava, o que
esta no disco ja passou pelo porteiro uma vez.

**Por que:** o argumento do "ja passou uma vez" descreve o caminho feliz e
ignora todos os outros. O arquivo e JSONL em disco, editavel por fora:
correcao manual num incidente, restauracao de um backup ruim, uma versao
anterior do codigo com schema diferente, um merge de arquivos. Foi reproduzido
antes de corrigir - um registro com `customer_name` acrescentado ao arquivo
voltava inteiro na memoria no reinicio, com PII e tudo, e a saude nao acusava
nada porque so contava linha ILEGIVEL.

Uma garantia que vale so no caminho de escrita nao e garantia do sistema, e sim
do caminho. E o custo de descobrir isso e assimetrico: quem escreve errado
descobre na hora; quem CARREGA errado descobre meses depois, decidindo com base
no dado ressuscitado.

**Custo:** a carga passa a validar registro a registro. Aceito - e o mesmo
trabalho que a escrita ja fazia, e acontece uma vez por reinicio, nao por
operacao.

**Detalhe que precisou de cuidado:** o diagnostico da linha recusada nao pode
guardar o registro. `erroSeguro` mantem o sufixo so dos codigos cujo sufixo e
NOME DE CAMPO - decidivel, e o contrato ja nomeia chave proibida ao recusar
(mesma escolha de `checkEvent`). Os codigos que podem embutir VALOR
(`status_invalido:<valor>`) perdem o sufixo. Guardar o diagnostico bruto teria
reaberto exatamente o vazamento que a validacao existe para fechar.

---

## D32 - Toda afirmacao de ZERO carrega um controle positivo

**Decidido:** no gate do 4B5, cada teste que afirma "a Operacao Viva nao produz
pedido / nao abre relogio / nao cria observacao" tem, ao lado, a MESMA cadeia
alimentada por uma fonte legitima de pedido, exigindo que ela produza um.

**Contra:** afirmar so os zeros, que e o que o bloco pedia literalmente.

**Por que:** zero e a asserção mais facil de falsificar por acidente que existe.
Um observador quebrado, um store que nao grava, um `fetchOrders` que devolve
lista vazia por bug - todos produzem exatamente o mesmo zero que a recusa
deliberada produz. Sem o par positivo, metade do gate passaria com a cadeia
morta, e passaria em silencio, com placar verde.

**Custo:** uma fonte de teste a mais para manter, e a lembranca de que o
controle positivo usa fonte SINTETICA - ele prova que a cadeia esta viva, nao
que existe fonte real de pedido neste repositorio. Essa ausencia continua
registrada em D29 e no `nao_comprovado`.

---

# Decisoes da Unidade 5 - Copiloto em sombra

## D33 - As duas fronteiras sao espelhos, e nenhuma e uma dependencia

**Decidido:** o Copiloto recebe conclusoes do Brain como OBJETO SIMPLES, e a
extracao dessas conclusoes mora do lado do Brain. Nenhum dos dois subsistemas
importa o outro, em nenhuma direcao.

**Contra:** (A) o Copiloto importar `src/conference-brain/` e ler o store
direto, que e o caminho curto; (B) o extrator morar do lado do Copiloto, junto
de quem consome.

**Por que:** a Unidade 4 ja tinha estabelecido a metade dessa simetria - o
adapter e Brain-side e recebe a projecao como objeto simples. Fechar o espelho
custa quase nada agora e vale muito depois: os dois subsistemas podem ser
movidos, versionados ou substituidos sem que o outro recompile.

(B) foi rejeitada por um motivo mais forte que simetria: do lado do Brain vivem
as tres coisas que a extracao precisa e que ja foram provadas - o `PiiGuard`,
o `mayAffirmOperationalLoad` que decide o que pode ser afirmado, e a
reconciliacao recalculada do historico. Move-la para o outro lado significaria
reimplementar as tres (L20).

**Custo:** a fronteira e um contrato de dados versionado
(`conference-brain-conclusion@1.0.0`), e major diferente e recusa explicita.
Alguem precisa mante-lo dos dois lados - o teste G11 exige que as duas pontas
declarem a mesma versao.

## D34 - `status` e `evidence_grade` sao eixos separados

**Decidido:** o ciclo de vida da recomendacao (proposta, vencida, retirada,
invalidada) e a qualidade da evidencia que a sustenta (sustentada, degradada,
stale) sao dois campos, nunca um.

**Contra:** um `status` unico com mais valores - `insufficient_evidence` e
`degraded` entrando como estados ao lado de `expired` e `dismissed`, que e o
que a leitura literal do briefing sugeria.

**Por que:** sao fatos independentes que mudam em momentos diferentes e por
causas diferentes. Uma recomendacao degradada pode expirar; uma sustentada pode
ser retirada. Num campo so, cada combinacao viraria um valor novo, e a lista
cresceria ate ninguem conseguir dizer o que cada um significa.

E o argumento decisivo e local: este repositorio ja pagou por esse erro. O
modelo multidimensional do Sprint 2.1 do Brain existe porque um unico
`LIVE_ORDER_STATUS` estava carregando producao, prontidao e logistica ao mesmo
tempo. Repetir isso na Unidade 5 seria desaprender.

**Custo:** dois campos para ler em vez de um. Aceito.

**Consequencia que precisou de cuidado:** `insuficiente` NAO e um valor de
`evidence_grade` no armazenamento. Evidencia insuficiente e o motivo de a
recomendacao NAO existir - ela viaja em `recusas`, nunca como atributo de uma
recomendacao que existe. O schema recusa o valor.

## D35 - O Copiloto grava no store do Conference Brain

**Decidido:** a entidade `copilot_recommendations` entra em
`contracts/schemas.js` e usa o store que ja existe.

**Contra:** um store proprio do Copiloto, que manteria os subsistemas
independentes tambem na persistencia.

**Por que:** aquele armazenamento ja teve provado, uma peca de cada vez, tudo o
que a Unidade 5 precisa: chave natural idempotente, JSONL append-only,
recuperacao por `load` COM validacao de schema (D31), contagem de linha
corrompida e a guarda de PII por nome de campo. Um store proprio significaria
reprovar tudo isso do zero - e, pior, dois caminhos de persistencia que
divergiriam no primeiro defeito corrigido so de um lado.

A independencia que importa e a de CODIGO, e ela esta preservada por D33: o
Copiloto nao importa o Brain nem para gravar. Quem persiste e quem compoe.

**Custo:** o store do Brain passa a hospedar dado de outro subsistema, e o
`schemas.js` cresce. Aceito - o schema e o registro de entidades daquele
armazenamento, e e exatamente onde uma entidade nova deve ser declarada.

**Ganho que nao estava no plano:** as travas da Unidade 4 passaram a valer no
disco. O schema recusa recomendacao de pedido sem identidade de pedido e
recomendacao de fonte com identidade de pedido - a fronteira semantica deixou
de depender so do motor.

---

## Unidade 6 — Product System (2026-08-01)

### D36 — Estender o frontend existente, não criar um segundo

**Decisão.** O Product System vive em `src/product/`, em HTML/CSS/JS vanilla, servido por
`tools/product_system_server.ts`, e carrega `src/entregas/ui/shared/tokens.css` **pelo mesmo
arquivo**, servido em `/shared/tokens.css` — sem cópia.

**Alternativa recusada.** Introduzir React/Vite e construir um frontend moderno separado.

**Por quê.** O repositório não tem framework nenhum: `package.json` tem `pg`, `typescript`,
`playwright` e `xlsx`. Trazer um framework criaria um segundo frontend, um segundo Design System e
uma segunda verdade — exatamente o que o bloco proíbe. O custo é real: sem componentização de
framework, a reutilização é por função e por classe CSS.

**Custo aceito.** Sem type-checking no JS das superfícies (elas são `.js`, não `.ts`). Mitigado por
view models tipadas: toda regra e toda forma de dado vivem no TS, e o `.js` só desenha.

### D37 — `Campo<T>` como trava de tipo contra `null` virando zero

**Decisão.** Todo valor que pode faltar viaja como
`{observado: true, valor, origem, observado_em} | {observado: false, motivo, explicacao}`.
Não existe caminho de tipo que leia `valor` sem antes provar `observado === true`.

**Alternativa recusada.** `valor: number | null` com o componente decidindo o que fazer com `null`.

**Por quê.** `null | number` deixa o `?? 0` a uma tecla de distância, e um `0` falso numa tela
operacional é indistinguível de um `0` medido. A mutação M2 confirmou: transformar a ausência de
capacidade em `observado(0)` derruba o gate.

**Custo aceito.** Mais verboso em todo ponto de leitura.

### D38 — Superfície de leitura sem rota de escrita, e não com rota de escrita desativada

**Decisão.** `product_system_server.ts` recusa qualquer método diferente de `GET`/`HEAD` **antes**
de olhar o caminho, e não tem leitura de corpo de requisição.

**Alternativa recusada.** Implementar as rotas de ação e desativá-las por flag.

**Por quê.** Flag se liga. Rota que não existe não se liga por engano, e a garantia deixa de
depender da disciplina de quem escrever a próxima tela. A mutação M4 confirmou que remover a trava
derruba dois testes.

### D39 — Tokens `ink/*` separados das cores de sinal

**Decisão.** `signal/*` serve a ponto, traço e glifo. Texto pequeno usa `ink/*`, sete cores novas
criadas no Figma e no CSS ao mesmo tempo.

**Alternativa recusada.** Escurecer as próprias `signal/*` para passarem em 4,5:1.

**Por quê.** As `signal/*` já estão em uso na fundação e carregam o clima do Campo Vivo; escurecê-las
mudaria a leitura de toda a paleta para resolver um problema que é só de texto pequeno. Medido:
`signal-calm` 3,72:1 e `text-faint` 3,77:1 sobre `surface/work`.

**Custo aceito.** Duas famílias de cor para o mesmo conceito. Mitigado por um teste com **controle
positivo**: ele exige que `signal-calm` continue reprovando, senão a razão de existir dos `ink`
teria desaparecido sem ninguém notar.

---

## Checkpoint canônico de realinhamento (2026-08-01)

> Consolida as declarações do César e a documentação recuperada pelas duas auditorias.
> Índice vinculante: `docs/product/DELIVERYOS_CANONICAL_SOURCE_INDEX.md`.

### D40 — DeliveryOS é a plataforma; o Copiloto é um ativo dentro dela

**Decisão.** DeliveryOS é a plataforma operacional completa — domínios, dados, interfaces, memória e
ativos de inteligência. O Copiloto é um ativo operacional central **dentro** dela: atua sobre sinais
e estados já sustentados e, dentro do Foco, reduz a decisão e oferece orientação prática. Não é banco
de dados, não é a plataforma inteira, não é rede de informações. A decisão operacional relevante
permanece humana.

**Alternativa recusada.** Tratar DeliveryOS e Copiloto como sinônimos — leitura que a primeira
auditoria fez a partir de `PRODUCT_CONSTITUTION.md` §1.

**Por quê.** O César corrigiu explicitamente, e o `Mapa_Mestre_Dominios` §1 lhe dá razão: a
plataforma tem domínios (Operação Viva, Entregas, Suprimentos, Caixa e Atendimento) e um motor
soberano. A frase da constituição de produto é sobre **nome de marca**, não sobre arquitetura.

**Custo.** Nenhum. Corrige um erro de leitura antes que ele governasse um redesenho.

### D41 — Operação Viva é a única dona de Calmo, Ambiente e Foco

**Decisão.** Operação Viva é o núcleo de consciência e a única dona dos três estados. Nenhum outro
domínio cria Foco diretamente. A projeção de viagens hoje chamada `operacao-viva.ts` **é preservada**,
mas representa apenas uma camada menor da definição original.

**Alternativa recusada.** Renomear qualquer um dos dois agora.

**Por quê.** `Mapa_Mestre_Dominios` §2.1 é explícito. E o código atual tem **zero** ocorrências de
calmo/ambiente/foco — o nome sobreviveu, a função foi trocada, e nenhum documento registrou a troca.
Renomear antes de decidir quem fica com o nome só trocaria a confusão de lugar.

**Custo.** A divergência de nome permanece aberta (conflito C2), deliberadamente.

### D42 — Calmo não é tela vazia, e nenhum problema relevante fica escondido

**Decisão.** Todos os problemas relevantes permanecem visíveis; os mais urgentes recebem maior
destaque; apenas **uma** orientação principal ocupa o Foco; os demais sinais **não desaparecem**.
Verde/amarelo/vermelho dos ambientes não substituem Calmo/Ambiente/Foco. Um ambiente vermelho nunca
fica escondido.

**Alternativa recusada.** A leitura da primeira auditoria — "um foco por vez, esconde o resto".

**Por quê.** Três provas convergem: o protótipo original em execução mostra **três problemas
simultâneos** (dois em Ambiente, um em Foco); `Mapa_Ambientes` §10 diz que *"Vermelho não fica
escondido no Ambiente"*; e `Mapa_Sinais_Operacionais` classifica 🟢 calmo como *"responde sempre"*.
A exclusividade de slot governa a **ação prescrita**, não a visibilidade.

**Custo.** Resta o conflito C1: o César quer orientação prática também nos secundários, e o
`Modelo` §3 proíbe bloco de ação em Ambiente. Só ele resolve.

### D43 — Os dois motores do Copiloto não são conectados neste checkpoint

**Decisão.** O motor original (`src/perfil-delivery/decisao.js`) e o Copiloto Shadow
(`src/platform/copiloto/`) são ativos diferentes, aparentemente complementares, e **não devem ser
conectados** antes de decisão explícita do César sobre quem é o dono da atenção.

**Alternativa recusada.** Ligar `decisao.js` ao pipeline novo agora, aproveitando que os dois existem
e funcionam.

**Por quê.** `sess.active.sit` é a fonte da verdade da atenção. Dois donos do Foco recriam exatamente
o defeito medido em **30,8% dos onsets** e corrigido no commit `37ca1c9`. O ganho aparente de ligar
cedo é menor que o custo de reabrir um defeito já fechado.

**Custo.** O produto continua sem o ranking por impacto físico até a decisão. Registrado como
bloqueio PB9/C3.

### D44 — Bloqueio de produto passa a ser categoria de primeira classe

**Decisão.** `BLOCKERS.md` ganha a seção **BLOQUEIOS DE PRODUTO E DECISÕES HUMANAS**, separada de
infraestrutura, Android, PostgreSQL, Docker, nuvem e aparelho físico. `CLAUDE.md` §11 passa a mandar
ler o índice canônico do produto **antes** do estado técnico.

**Alternativa recusada.** Registrar as perguntas pendentes apenas no relatório de auditoria.

**Por quê.** Esta é a correção da causa-raiz. 32 perguntas ao César ficaram sem resposta em quatro
documentos, e nenhuma aparecia em `BLOCKERS.md` — que registrava Docker e backup. O sistema de
memória tinha lugar para bloqueio técnico e nenhum lugar para bloqueio humano. Sem esta mudança, a
deriva se repete na próxima sessão longa.

**Custo.** Nenhum. Só disciplina.

---

## Fase de recuperação do produto operacional — checkpoint (2026-08-01)

### D45 — Nomenclatura das praças, confirmada por dado

**Decisão.** `enrolados_quentes` = **Sushi Quentes**, subárea de **Sushi**.
`cozinha_quentes` = **Cozinha / Quentes da Cozinha**, ambiente próprio.
"Sushi Quentes" nomeia **praça e fluxo**, nunca temperatura.

**Alternativa recusada.** Reclassificar itens por conhecimento genérico de culinária — o que teria
tirado tartar de salmão e ceviche do grupo por serem frios.

**Por quê.** Os 11 itens de `enrolados_quentes` cobrem item por item a lista do César (hot roll,
skin, Tuna Shisô, tartar de salmão, ceviche, ebiten, Hot Tatá). O mapa original estava certo desde
julho; faltava só a confirmação humana. Encerra a questão material P1 e o conflito C4.

**Custo.** Fica registrado um defeito de rótulo: `DISPLAY.cozinha_quentes = "Quentes"` exibe a
Cozinha com o nome que o César usa para Sushi Quentes. **Não corrigido** — `motor.js` é núcleo e
exige gate próprio (ação R1).

### D46 — Sushi é ambiente geral com subáreas visíveis

**Decisão.** Sushi é ambiente geral; Combinados, Duplas, Enrolados e Sushi Quentes permanecem
visíveis como subáreas. O sistema pode dizer "Sushi carregado" **sem esconder** qual subárea causa o
congestionamento.

**Alternativa recusada.** Sushi como área única e opaca — que teria escondido a bancada gargalo.

**Por quê.** É a alternativa B escolhida pelo César, e é coerente com o protótipo original, que já
mostrava "Duplas carregando" e "Combinados acima do normal" como dois rótulos distintos. Encerra P7.

**Custo.** Mais de um rótulo por ambiente; o teto de 2 rótulos do Ambiente precisa ser reavaliado
quando a home for construída.

### D47 — "Só quentes" é sinal de roteamento, não de temperatura

**Decisão.** "Só quentes" significa que o pedido **não precisa passar pela área do Sushi** e **pode
ser montado na bancada do caixa**. Serve a roteamento e simplificação da montagem. **Não** implica
prioridade automática.

**Alternativa recusada.** Tratar como etiqueta de temperatura ou como prioridade — as duas leituras
que a auditoria tinha levantado como hipótese.

**Por quê.** Confirmação do César. É compatível com S12 (*"só pratos quentes, sem itens frios
pendentes"*) e mais específico: a fonte dizia "verificar se dá pra fechar"; o César especifica o
destino. Encerra P4.

**Custo.** Nenhum. O dado já existe e é real (14–23% dos pedidos).

### D48 — Contrato antes de conexão; a fase para no contrato

**Decisão.** O contrato de responsabilidades entre Operação Viva, motor do Copiloto, garantias
Shadow e Conference Brain foi escrito (`docs/product/CONTRATO_CONSCIENCIA_COPILOTO.md`), com dez
invariantes (I1–I10) que precisam estar verdes **antes** de qualquer conexão de runtime. A home, os
sinais e o Figma **não foram implementados** nesta sessão.

**Alternativa recusada.** Implementar uma home parcial com o contexto restante.

**Por quê.** A própria missão determina: *"caso a conexão segura não caiba nesta sessão, conclua a
home e os contratos, registre o checkpoint e não improvise"*. Uma home construída às pressas sobre um
contrato não testado reproduziria o defeito de 30,8% que `37ca1c9` corrigiu — e seria exatamente a
entrega por aproximação que o §16 proíbe.

**Custo.** A fase fica em checkpoint, não concluída. Registrado com honestidade em vez de veredito
inflado.

### D49 — A correcao de nomenclatura vive na apresentacao, nao no identificador

**Decisao.** `DISPLAY.cozinha_quentes` passou a valer `"Cozinha"` e
`DISPLAY.enrolados_quentes` passou a valer `"Sushi Quentes"`. As chaves internas
`cozinha_quentes` e `enrolados_quentes` **nao foram renomeadas**.

**Alternativa recusada:** renomear os identificadores para `cozinha` e
`sushi_quentes`. Recusada porque eles sao chave de `cardapio_knowledge_seed.json`
(199 itens), do `BASELINE` calibrado em 30 dias reais e de todos os replays
historicos em `data/generated/`. Renomear exigiria migrar dado historico para
corrigir um defeito que vivia inteiro na camada de exibicao.

**Custo aceito:** duas nomenclaturas coexistem, e um leitor de codigo ve
`enrolados_quentes` onde a operacao diz "Sushi Quentes". Mitigado por
`src/product/viewmodels/areas.ts`, que e o unico lugar onde id vira nome, e pelo
gate `test:platform:r1`, que proibe identificador interno de chegar a uma pessoa.

**Achado que sustenta a decisao:** o campo `temperatura` do seed marca Ceviche,
Tartar de Salmao e Tuna Shiso Tartar como `"quente"` — pratos frios. O campo e
sombra do nome da praca, nao classificacao independente (43 itens "quentes"
contra 31 na Cozinha). Nenhuma heuristica termica pode substituir o mapa canonico.

---

### D50 — Sinal declara se e PRESSAO ou informacao

**Decisao.** Todo sinal carrega `pinta_ambiente: boolean`. So sinal de pressao
muda a cor de uma area.

**Alternativa recusada:** colorir por severidade pura, como o prototipo fazia.
Recusada por medicao: com severidade pura, a cena Calmo — cinco pedidos, nenhum
atraso — pintava Sushi, Cozinha e Conferencia de amarelo, porque "so quentes",
"pedido simples" e "item saindo rapido" tem severidade 1. Uma operacao saudavel
aparecia inteira em atencao, e a tela mentia para baixo.

**Custo aceito:** cada sinal novo precisa declarar sua especie, e errar a
declaracao e silencioso. Mitigado pelo teste H18 (roteamento nao pode pintar).

---

### D51 — Verde exige leitura observada, nao promessa de fonte

**Decisao.** Um ambiente medido por carga so aparece verde se a carga foi
OBSERVADA. Fonte que se declara saudavel e nao entrega leitura nenhuma nao
sustenta verde; a area cai para `sem_medicao`.

**Alternativa recusada:** confiar no estado declarado da fonte. Recusada porque
uma fonte saudavel com zero leituras e indistinguivel de um cano entupido — o
mesmo argumento do controle positivo de L26/D32, aplicado a cor da area.

**Custo aceito:** uma area genuinamente vazia e com fonte viva aparece
`sem_medicao` ate a primeira leitura chegar. Preferimos isso a verde falso.

---

### D52 — A ordem visual e vinculante e mora na ordem de leitura, nao no codigo

**Decisao.** A expressao visual do DeliveryOS obedece, nesta ordem: **(1) Sprint
Visual DeliveryOS V2 · (2) Organismo Operacional V3.3 · (3) handoffs e regras
canonicas associados · (4) Design System atual, para producao e acessibilidade ·
(5) `app-v1` e prototipos antigos, so como referencia historica ou
comportamental.** O Nivel 5 **nao** define expressao visual final. A ordem passa
a viver em `CLAUDE.md` §11 item 4 e no indice canonico §2.1, com guarda
executavel `npm run test:platform:visual-order`.

**Alternativa recusada:** deixar a hierarquia so em `docs/design/` e confiar em
disciplina. Recusada porque foi exatamente isso que ja existia — e falhou duas
vezes, na Unidade 6 e no bloco R2. Um documento que a ordem de leitura nao
alcanca nao e autoridade, e decoracao.

**Segunda alternativa recusada:** uma auditoria visual extensa que medisse
parentesco de cor, tipografia e forma contra o canone. Recusada por
desproporcao: o defeito nao foi de execucao visual, foi de **fonte de
autoridade**. Uma terceira camada de processo sobre o mesmo erro de uma linha
custa mais do que protege. A guarda checa a ordem, nao o CSS.

**Custo aceito:** a guarda nao impede que alguem leia a hierarquia e mesmo assim
desenhe errado. Ela impede que alguem **nao a encontre**, que e a causa raiz
registrada em L33.

---

### D53 — A ligacao entre areas nasce no view model, nunca no CSS

**Decisao.** As relacoes ativas entre areas (`ligacoes` em `home-vm.ts`) sao
derivadas da leitura operacional na camada de view model, com o caminho real do
pedido declarado em `areas.ts` (`CAMINHO_DO_PEDIDO`). A superficie so as
desenha. Uma ligacao existe sempre como caminho e so fica **ativa** quando a area
de ORIGEM esta no degrau `amarelo` (ativa) ou `vermelho` (carregada). O degrau
vem do motor; a ligacao apenas o transpoe.

Area em `sem_medicao` nunca origina ligacao ativa. Sem leitura, o sistema nao
afirma que a pressao esta passando por ali — e por isso a cena `degradado` tem o
caminho inteiro inerte, mesmo com a Cozinha respondendo.

**Alternativa recusada:** deixar `home.js` decidir quando desenhar a linha,
olhando a cor da area. Recusada porque seria a interface escolhendo ligacao — o
contrato canonico diz, em letra propria, que a interface nao calcula, nao
escolhe e nao inventa ligacoes. Alem disso um teste sobre o view model consegue
provar "ligacao so aparece quando ativa"; um teste sobre CSS, nao.

**Custo aceito:** area sem medicao nunca origina ligacao ativa, mesmo que a
operacao real esteja empurrando pressao por ali. E o mesmo custo de D51: sem
observacao, o sistema nao afirma.

---

### D54 — OriginKit e referencia externa de movimento, nunca dependencia

**Decisao.** O OriginKit e **referencia de ritmo, continuidade, suavidade,
feedback, transicao, qualidade de microinteracao e clareza de estado**. Ele
**nao** e dependencia, **nao** governa a identidade e **nao** prevalece sobre o
Sprint Visual V2 nem sobre o Organismo V3.3. Nao entra no `package.json`, nao
entra por MCP, nao e copiado componente a componente.

A identidade, a composicao, a hierarquia e os estados continuam vindo do V2/V3.3.
O sistema de movimento executavel continua sendo `docs/figma/MOTION_SYSTEM.md` e
`MOTION_TOKENS.json`, deste repositorio.

**Alternativa recusada:** instalar a biblioteca e usar os componentes prontos.
Recusada porque movimento aqui precisa declarar **o que afirma sobre a operacao**
— a linha que pulsa so pode pulsar quando a fonte foi observada viva. Uma
biblioteca de efeito nao carrega essa regra, e adota-la significaria herdar
movimento que nao comunica mudanca, que a Lei do movimento deste produto proibe.

**Custo aceito:** tudo e CSS `transition` e `@keyframes` escritos aqui. Menos
sofisticacao de animacao do que uma biblioteca daria, em troca de cada animacao
ter dono, motivo e guarda. Guardas: O18 e o teste `motion: nenhuma dependencia de
biblioteca foi adicionada`.

---

### D55 — Tracejado em movimento e FLUXO; tracejado parado e ESPERA

**Decisao.** As tres intensidades de ligacao tem tres linguagens visuais
distintas, e nenhuma depende de animacao para ser lida:

| Intensidade | Linha | Movimento | Significado |
|---|---|---|---|
| `inerte` | 1px cheia, cor de caminho | nenhum | o caminho existe; a dependencia nao esta ativa |
| `ativa` | 2px tracejada | **parado** | a tensao chegou na relacao e ainda nao passou — espera |
| `carregada` | 3px tracejada | **em movimento** | a pressao esta atravessando — fluxo |

Fonte: Organismo V3.3, prancha 13 — *"O tracejado em movimento indica fluxo;
parado, indica espera."*

**Alternativa recusada:** animar as duas intensidades ativas, que era o estado
anterior. Recusada por medicao: no Foco isso produzia **oito animacoes infinitas
simultaneas**, e o custo nao era so agitacao — era **informacao perdida**. A
diferenca entre uma dependencia que se forma e uma que ja e atravessada
desaparecia dentro do mesmo movimento.

**Efeito colateral, e ele e desejado:** o Ambiente passou a nao ter nenhuma linha
correndo. Ambiente e clima; Foco e o trecho que carrega. A superficie deixou de
parecer agitada exatamente onde precisa parecer grave.

**Custo aceito:** quem esperava ver movimento em toda relacao ativa vai achar o
Ambiente parado. E o ponto. Guarda O20, com par simetrico.

---

### D56 — A evidencia nao anima, e a contradicao entre dois documentos canonicos fica registrada

**Decisao.** Evidencia, sinal, ocorrencia, fonte e erro **aparecem inteiros**,
sem `reveal` e sem stagger. Guarda O25.

**A contradicao, que NAO foi resolvida em silencio.** `MOTION_TOKENS.json` lista
`bloco de evidencia` em `reveal.permitido_em`. `MOTION_COMPONENT_MAPPING.md` diz,
na linha de `bloco-evidencia`: *"evidência não anima, em hipótese nenhuma"*. Os
dois sao canonicos e discordam.

**Alternativa recusada:** seguir o `MOTION_TOKENS.json` por ser o arquivo de
valores. Recusada porque, em duvida entre animar e nao animar numa superficie
operacional, a regra do proprio sistema decide: movimento que nao comunica
mudanca nao entra. A evidencia nao muda — ela sustenta. Atrasa-la em 200ms na
sexta-feira de pico e custo sem contrapartida.

**Pendencia registrada:** os dois documentos precisam concordar. Nao foi
corrigido aqui porque decidir qual dos dois cede e decisao de produto, e este
bloco e de sincronizacao. Fica em `CANONICAL_MOTION_PARITY.md` §4.

---

### D57 — O OriginKit e referencia externa OPCIONAL, e nao bloqueia nada

**Decisao.** `OriginKit external review deferred — non-blocking`. O OriginKit
**nao** e autoridade visual, **nao** e dependencia, **nao** prevalece sobre
V2/V3.3, **nao** bloqueia o Figma, **nao** bloqueia a paridade e **nao** bloqueia
o fechamento visual. A revisao podera acontecer depois como **refinamento**,
nunca como reconstrucao obrigatoria.

**O que NAO muda.** A evidencia de PB12 fica preservada inteira: a navegacao
abre, o titulo chega, e toda leitura de conteudo falha (`Policy check temporarily
unavailable` no navegador, `403` no WebFetch), com localhost lendo normal na
mesma sessao. Continua proibido declarar que ele foi analisado, reconstruir
componentes de memoria ou inventar a matriz de referencia — ela segue vazia de
proposito em `CANONICAL_MOTION_PARITY.md` §1.

**Alternativa recusada:** manter PB12 como bloqueio ate o acesso existir.
Recusada porque prendia o fechamento visual do produto a um site de terceiro que
nunca foi autoridade de nada aqui. O movimento canonico do DeliveryOS mora em
`docs/figma/MOTION_SYSTEM.md`, neste repositorio, e ja governava tudo.

**Custo aceito:** a matriz de referencia OriginKit pode ficar vazia para sempre.
E o preco certo — melhor uma coluna honestamente vazia do que uma coluna
preenchida com titulo de resultado de busca.

---

### D58 — Node ID pendente tem um token, e ele e verificavel

**Decisao.** Na matriz de paridade do organismo, a coluna Node ID aceita
**dois** valores e so dois: um ID real no formato `123:456`, lido do arquivo, ou
o token exato `PENDENTE-PB13`. Vazio, tracinho, "TBD" ou ID malformado
**reprovam** no gate (`npm run test:platform:figma-parity`, teste R1). E uma
linha pendente nao pode declarar paridade no campo Divergencia (teste R2).

**Por que isso e uma decisao e nao um detalhe de formato.** A cota do plano Figma
cortou leitura e escrita no meio desta missao (**PB13**). O caminho facil seria
deixar a celula vazia e escrever a ressalva em prosa — e prosa nao e executavel.
Com o token, a matriz declara a ausencia de um jeito que uma maquina checa, e o
dia em que os frames existirem basta trocar o token pelo ID: o gate fica verde
sozinho, sem que nenhuma asercao precise ser afrouxada.

**Alternativa recusada:** preencher a coluna com IDs plausiveis e corrigir
depois. Recusada pelo motivo de sempre neste repositorio — um numero inventado e
indistinguivel de um numero medido quando alguem le a tabela seis meses depois.

**Custo aceito:** o gate nasce verde com 18 linhas pendentes, o que pode parecer
aprovacao. Nao e, e a §0 da matriz diz isso em letra propria: o gate prova que a
matriz e honesta sobre o estado, nao que o Figma esta sincronizado.

---

### D59 — PB11 bloqueia o fechamento documental, nao o produto

**Decisao do Cesar, 2026-08-03.** O Figma permanece pendente: **sem upgrade de
plano** e **sem redesenho manual** dos 18 cenarios. PB11 passa a bloquear
**apenas** (a) o fechamento documental do ciclo visual e (b) a paridade NATIVA
com o Figma. Ele **nao** bloqueia a continuidade tecnica do DeliveryOS e **nao**
bloqueia R5.

**O que sustenta.** A autoridade visual nunca foi o Figma — e o Sprint Visual V2
e o Organismo Operacional V3.3. A expressao vigente ja esta implementada,
revisada no navegador e coberta por 27 testes de organismo, 44 de home e 23 de
paridade. O Figma e o **espelho documental** dessa expressao: exigido, util, e
nao soberano. Tratar o espelho como pre-requisito do produto inverteria a
hierarquia que PB9 existe para proteger.

**O que continua em vigor, sem excecao:** PB13 registrado com a medicao intacta ·
os 18 `PENDENTE-PB13` e nenhum node ID inventado · o frontend aprovado como
referencia visual EXECUTAVEL · V2 e V3.3 como autoridades · Motion System e as
duas matrizes como documentacao canonica · **proibicao de qualquer alteracao
visual durante R5**.

**Alternativa recusada:** manter PB11 como bloqueio duro ate o Figma existir.
Recusada porque prenderia o produto inteiro a uma cota de plano de terceiro —
exatamente o erro que D57 acabou de corrigir para o OriginKit, na mesma semana.

**Custo aceito:** o ciclo visual fica formalmente ABERTO por tempo
indeterminado, e o Figma continua mostrando a linguagem da Unidade 6 para quem
o abrir. Mitigacao: a §0 e a §9 da matriz do organismo dizem isso em letra
propria, e o gate impede que qualquer linha se declare sincronizada.

---

### D60 — R5 nao comeca pelo fio: a dona de Calmo/Ambiente/Foco nao tem dimensao temporal

**Achado, medido nesta sessao, antes de qualquer implementacao.** O contrato da
consciencia (§1) diz que a Operacao Viva e dona do estado cognitivo e lista
mecanismos que "nao se negociam": DEBOUNCE 3 min · COOLDOWN 45 min · MAXFOCUS
8 min · STALE 120 min · exclusividade de slot. Eles existem — em
`src/perfil-delivery/motor.js:42-46`, com estado de sessao (`sess.pending`,
`sess.active`, `sess.firedAt`) em `motor.js:274-278`.

**E a superficie que hoje e dona de Calmo/Ambiente/Foco nao os tem.**
`src/product/viewmodels/home-vm.ts:607` elege o modo assim:

```
foco !== null ? "foco" : sinais.some(s => s.severidade >= 2) ? "ambiente" : "calmo"
```

Severidade instantanea. **Zero tempo.** Sem debounce, sem cooldown, sem teto de
duracao, sem histerese. Nao aparece hoje porque cada cena e uma fixture estatica
— numa leitura ao vivo, a mesma operacao oscilaria entre Calmo e Foco a cada
atualizacao.

**Decisao.** R5 **nao** comeca conectando `decisao.js` a `shadow.ts`. Comeca
dando a Operacao Viva a dimensao temporal que o contrato ja lhe atribui. Ranquear
orientacao dentro de um Foco sem persistencia garantida e refinar uma causa raiz
que pode ter mudado entre duas leituras — que e a familia do defeito de 30,8%
corrigido em `37ca1c9`.

**Alternativa recusada:** ligar os motores primeiro e tratar a histerese como
ajuste posterior. Recusada porque o defeito so apareceria com fonte ao vivo, que
e exatamente quando ele custa caro.

**Custo aceito:** R5 fica maior do que "ligar dois motores", e o primeiro bloco
nao produz nada visivel. E o preco de nao repetir 30,8%.

---

### D61 — A politica temporal e domínio proprio, e o view model so consome

**Decisao.** `TemporalAttentionPolicy` vive em
`src/product/atencao/politica-temporal.ts`, como funcao pura de dominio.
`home-vm.ts` recebe o resultado por um parametro OPCIONAL `EleicaoTemporal` com
dois campos — `modo` e `orientacao_permitida` — e nada mais.

**Por que o parametro e opcional, e por que isso nao e afrouxamento.** As cenas
de demonstracao sao INSTANTES ISOLADOS, nao sequencias: nenhuma delas tem eixo
de tempo, e nenhuma consegue provar debounce. Sem o parametro, a view model
mantem o caminho de fotografia e **declara** que e fotografia, no proprio codigo.
Fingir que uma fixture estatica prova permanencia seria pior do que dizer que ela
nao prova. O dominio nao foi enfraquecido — ele so nao e exercitado por uma
entrada que nao tem tempo.

**Alternativa recusada:** semear o estado temporal das fixtures para que elas
caissem em Foco na primeira leitura. Recusada porque produziria um Foco que
nenhum debounce sustentou, e o gate deixaria de distinguir uma eleicao legitima
de uma eleicao encenada.

**Custo aceito:** enquanto nao houver leitura ao vivo, a home continua elegendo
por severidade. O ganho e que agora existe UM lugar que sabe eleger com tempo, e
ele e testado com relogio controlado.

---

### D62 — `STALE:120` nao e frescor de fonte, e por isso nenhum limiar foi inventado

**Achado.** `FLOORS.STALE = 120` do `motor.js` e **teto de plausibilidade da
espera observada de um pedido**, aplicado em `motor.js:212` e `:218` sobre
`wmin = t - o.p` e `wait = t - o.r`, com o comentario canonico: *"no dado real,
NENHUMA espera legitima passou de 104 min... Acima de STALE o dado e suspeito:
nao entra em contagem, nao vira foco, nao e nomeado."*

**Decisao.** A politica temporal NAO define limiar de frescor de fonte. Nenhum
existe no canone. A obsolescencia entra como **estado observado** (`saudavel ·
parcial · stale · indisponivel`, de `sinais.ts:76`) mais a **idade da leitura**;
a politica decide a CONSEQUENCIA — nunca o diagnostico.

**Alternativa recusada:** reaproveitar 120 min como "fonte parada ha mais de 2
horas". Recusada porque sao grandezas diferentes — uma mede a espera de um
pedido, a outra mede o silencio de uma fonte — e usar o numero de uma para a
outra inventaria uma regra com aparencia de medicao.

**Consequencia comprovada:** fonte obsoleta nunca vira Calmo (guarda R5A-14),
nao promove a Foco (R5A-12), preserva o Foco vivo com a degradacao declarada
(R5A-13), e a retirada por obsolescencia tem motivo proprio, distinto do fim da
tensao (`fonte_obsoleta` contra `causa_desapareceu`).

**Custo aceito:** sem limiar, uma fonte que envelhece devagar so e tratada quando
alguem a declara obsoleta. Preferivel a fabricar o momento.

---

### D63 — Uma leitura REAL nao pode omitir a eleicao temporal, e a recusa e executavel

**Decisao.** `home-vm.ts` passa a receber `OrigemDaLeitura`, um tipo
discriminado: `{ tipo: "demonstracao", motivo }` ou `{ tipo: "real", temporal }`.
Uma leitura com `procedencia === "real"` que chegue sem `tipo: "real"` **lanca**.

**Por que isso e uma decisao e nao um detalhe.** R5-A deixou a eleicao temporal
OPCIONAL, e por um bom motivo: as cenas de demonstracao sao instantes isolados,
sem eixo de tempo. Isso resolveu a fixture e **abriu uma porta** — um chamador
real poderia simplesmente nao passar o resultado da politica e voltar a eleger
por fotografia, sem que nada acusasse. O bypass nao seria uma violacao visivel;
seria uma omissao silenciosa, que e a especie que este repositorio mais sofre.

`motivo` e obrigatorio no ramo de demonstracao porque "nao passei" nao e motivo,
e omissao. Uma demonstracao precisa DIZER por que pode pular a politica.

**Alternativa recusada:** deixar a fronteira como convencao documentada. Recusada
porque prosa nao e executavel, e a proxima sessao que escrever o primeiro
chamador real nao vai ler este arquivo antes de chamar a funcao.

**Custo aceito:** o controle positivo H28b do gate da home precisou passar a
fornecer a eleicao temporal. O que ele prova continua identico — leitura real nao
vira demonstracao —, mas ele nao pode mais entrar pela porta de fixture. Foi a
UNICA alteracao de teste exigida pela fronteira.

---

### D64 — I1 e I2 sao invariantes de DOMINIO, e o motor original ja estava aqui

**Achado.** O contrato dizia que I1 e I2 exigiriam integracao para serem
provados. Nao exigiam: `src/perfil-delivery/decisao.js` esta neste repositorio,
e `decidir(snap, INFO, opts)` e uma funcao chamavel. Um harness isolado monta a
fotografia do minuto, chama, e inspeciona o retorno.

**Decisao.** I1 e I2 sao provados no DOMINIO, executando o motor de verdade —
nunca por regex sobre `dentroDoEscopo`. Neutralizar a funcao muda o VALOR que
`decidir()` devolve, e e o valor que o teste examina. Nenhuma conexao foi criada:
o harness le comportamento, nao integra nada. D43 continua de pe.

**Alternativa recusada:** adiar I1 e I2 para R5-C, sob o argumento de que "a
integracao que poderia viola-los ainda nao existe". Recusada pela regra da
propria missao: nao se declara verde um invariante porque a violacao e
impossivel hoje. E, no caso, nem era necessario — o motor estava a um `require`
de distancia.

**Custo aceito:** o harness constroi `sits` e `INFO` na mao, entao ele prova a
REGRA DE ESCOPO, nao a producao de situacoes pelo `MOTOR.step`. Registrado como
limitacao, nao como cobertura.

---

### D65 — O Shadow nao tem SUJEITO, e por isso D29 e protegida no tradutor

**Achado, da comparacao formal dos dois lados.** `Recomendacao` (shadow.ts:43)
nao tem campo de sujeito: `recommended_action` e texto. Logo **o contrato do
Shadow nao consegue distinguir** uma recomendacao de pedido de uma de fonte, e
**D29 nao e protegida por ele**.

**Decisao.** `EscopoDoSujeito` — `fonte | ambiente | subarea | pedido` — vive na
ENTRADA do tradutor, e a recusa acontece **antes de o draft nascer**. Sujeito
`pedido` exige `order_id` real; `identidadeDePedidoLegitima()` recusa numero
visual, posicao, indice, horario, hash improvisado, chave de fixture e o id curto
do iFood que o motor exibe. E **nao ha downgrade silencioso**: quando a acao fala
de um pedido e o sujeito declarado nao e pedido, bloqueia — trocar o sujeito para
caber e exatamente o que D29 proibe.

**Alternativa recusada:** acrescentar sujeito ao `Recomendacao` do Shadow.
Recusada porque criaria um segundo modelo de recomendacao concorrente, e porque
o Shadow ja esta provado por 39 testes — mexer nele para acomodar uma fronteira
que ainda nao existe em runtime inverteria a ordem de risco.

**Custo aceito:** a garantia mora fora do schema que persiste. Mitigacao: o draft
so pode nascer pelo tradutor, e o gate prova que nenhum caminho de runtime o
chama.

---

### D66 — Confianca nao atravessa a fronteira: rotulo nao vira numero

**Achado.** O motor devolve `confianca: "alta" | "média" | "baixa"` — rotulo. O
Shadow exige `confidence: number` em 0..1. **Nao existe regra canonica** ligando
os dois no patrimonio do projeto.

**Decisao.** O tradutor **nao converte**. `confianca_rotulo` permanece no
adaptador da saida legada, sem virar numero, e o `confidence` vem do chamador,
sustentado por evidencia. Sem numero: `bloqueada: confianca_sem_evidencia`. Fora
de faixa: `confianca_fora_de_faixa`, usando `exigirConfianca` **importada** do
Shadow, nunca reescrita.

**Alternativa recusada:** mapear alta=0,9 · media=0,6 · baixa=0,3. Recusada por
fabricar precisao — os tres numeros teriam a aparencia de medicao e a origem de
palpite, que e a Lei 5 invertida.

**Custo aceito:** nenhuma traducao passa hoje sem um chamador que forneca
confianca com lastro. E o ponto: hoje esse chamador nao existe, e a fronteira
declara isso em vez de simular.

**Nota que vale guardar:** zero **nao** e ausencia. `confidence: 0` traduz
normalmente; ausencia e `null` e bloqueia.

---

### D67 — O validador do Shadow passa a ter UM lugar, e o runtime o chama

**Decisao.** `validarDraftShadow()` mora em `src/platform/copiloto/shadow.ts`,
`recomendar()` monta a candidata e **chama a funcao** antes de empilhar, e o
tradutor de R5-C **reexporta** a mesma referencia. Nao existe segunda
implementacao.

**Por que era urgente.** R5-C declarou, no proprio relatorio, que o harness
"reproduz as recusas de `recomendar()`". Isso e um par que diverge em silencio: o
dia em que a regra mudar de um lado, o outro continua aprovando o que ja nao
vale — e o teste continuaria verde, que e a pior forma de falhar.

**Como a equivalencia foi provada:** os 39 testes do Shadow continuam verdes, sem
regra alterada, reduzida ou acrescentada. A validacao continua **sem efeito** —
ciclo de vida, ordenacao e store ficaram fora da funcao.

**A guarda que texto nao daria:** o teste compara a **identidade de referencia**
das duas importacoes (`validadorDaFronteira === validadorDoShadow`). Duas copias
parecidas passariam em qualquer comparacao textual e falham nesta.

**Alternativa recusada:** manter o validador do teste e sincronizar por
disciplina. Recusada pelo mesmo motivo de sempre — disciplina nao e executavel.

---

### D68 — O Caminho B nao tem linhagem de evento, e a identidade NUNCA ENTRA

**Achado, medido.** Existem dois caminhos, e so um preserva identidade:

```
A  event log -> projetar() -> ViagemProjetada.eventos[] -> input_event_ids   PRESERVA
B  LeituraOperacional -> sinaisDe() -> causa -> politica -> decidir()        NAO TEM
```

O Caminho B e o que produz o **Foco**. `LeituraOperacional` (`sinais.ts:91`) nao
tem campo de evento, e `sinais.ts` **nao cita `event_id` em nenhuma linha**. A
`Evidencia` do produto e `{tipo, referencia, observado_em}`, e `referencia` e um
alvo de dominio — nunca um id do log.

**Entao a identidade nao se perde no meio: ela nunca entra.** A diferenca importa,
porque "perdeu" sugere um ponto para consertar, e o que existe e uma fonte que
nasceu sem o campo.

**Decisao.** Todo sinal de `sinais.ts` fica `eligible_for_shadow: false` com
`reason: event_lineage_unavailable`. **Nenhum backfill sintetico** — um id
inventado depois e pior que a ausencia, porque parece verificavel.

**Mudanca minima registrada e NAO implementada:** fazer `LeituraOperacional`
carregar os `event_id` que a sustentam e `sinaisDe()` propaga-los. Isso exige que
a leitura nasca do event log em vez de nascer de uma fotografia — runtime amplo,
fora desta missao.

---

### D69 — Confianca e Caso C: o Shadow exige numero e nenhuma politica existe

**Achado.** `Recomendacao.confidence` e `number` **obrigatorio**
(`shadow.ts:52`), e nao existe politica canonica que produza esse numero a partir
do Caminho B. `exigirConfianca` valida FAIXA, nunca ORIGEM.

**Decisao.** A regra **nao foi inventada**. `ConfiancaDeclarada` tem dois ramos —
`nao_estimada` (ausencia explicita, que **nao e zero**) e `apurada` com **regra
declarada** —, e `conferirConfianca` recusa duas conversoes proibidas: regra que
menciona severidade (`severity_used_as_confidence`) e regra que menciona rotulo
qualitativo (`qualitative_label_not_convertible`).

As tres alternativas reais ficam registradas com impacto e risco em
`CONTRATO_LINHAGEM_EVIDENCIA.md` §3, para o Cesar decidir: tornar a confianca
opcional no Shadow · definir politica canonica com evidencia · manter bloqueado.
**Nenhuma foi escolhida em silencio, e R5-D permanece bloqueado.**

**Defeito registrado, NAO corrigido:** `home-vm.ts:474` faz
`severidade >= 3 ? 0.8 : 0.6` — severidade virando confianca, exatamente o que a
separacao conceitual proibe. Nao foi corrigido porque as view models estao
congeladas nesta missao. A guarda D16 impede que essa regra entre no caminho novo.

**Custo aceito:** nenhuma recomendacao do Caminho B pode nascer hoje. E o ponto:
o contrato declara a ausencia em vez de simular precisao.

---

### D70 — Confianca vira uniao discriminada: `nao_estimada` ou `apurada`

**Decisao do Cesar, 2026-08-03.** `Recomendacao.confidence: number` obrigatorio
deu lugar a `confianca: ConfiancaDaRecomendacao`:

```ts
| { estado: "nao_estimada" }
| { estado: "apurada"; valor; politica; versao_da_politica; evidencias }
```

**Por que NAO `confidence?: number`.** Um campo opcional deixaria a ausencia
AMBIGUA: quem le nao saberia se ninguem apurou, se a apuracao falhou, ou se
alguem esqueceu de preencher. Com o discriminante, nao estimar e uma decisao
declarada — e ela tem forma, cabe no tipo e sobrevive a serializacao.

**`nao_estimada` nao e zero e nao e confianca baixa.** Zero e uma apuracao de
valor zero, que e uma afirmacao. Nao estimada e a recusa de afirmar. O ramo nem
sequer tem campo `valor`, entao a confusao e estruturalmente impossivel.

**`apurada` exige politica, versao e evidencias** — um numero sem as tres coisas
e palpite com aparencia de medicao, e agora o validador recusa com motivo proprio
(`confianca_sem_politica`, `confianca_sem_evidencia`).

**O tradutor PRESERVA e nunca calcula.** Nao arredonda, nao completa, nao
converte. O rotulo do motor continua rotulo (D66), e severidade continua sem
virar confianca.

**Alternativa recusada:** definir uma politica canonica de calculo agora — a
alternativa 2 do Caso C. Recusada porque exige medicao que nao existe: inventar a
formula repetiria o erro que D66 evitou. Ela continua disponivel para quando
houver dado real.

**Custo aceito:** o contrato do Shadow mudou de forma, e isso alcancou
`conference-bridge.ts`, `copiloto-vm.ts` e tres gates. O registro duravel do
store **nao** mudou: `paraRegistro` continua emitindo numero quando apurado, e
`null` quando nao — que o schema recusa em voz alta em vez de gravar zero.

---

### D71 — A severidade deixou de virar confianca na home

**Defeito corrigido.** `home-vm.ts:474` fazia `sinal.severidade >= 3 ? 0.8 : 0.6`
e apresentava o resultado como confianca observada. Era um numero com a aparencia
de medicao e a origem de um degrau de severidade — a conversao que a separacao
conceitual proibe, e que R5-D0 registrou sem poder corrigir porque as view models
estavam congeladas.

**Agora** a home declara `nao_observado` com motivo, e a superficie **nao
apresenta o campo**: mostrar um bloco de ausencia ocuparia espaco para dizer "nao
sei" numa tela cuja regra e dar a unica coisa e esconder o resto.

**Alternativa recusada:** manter o numero e marca-lo como derivado. Recusada
porque um numero exibido e lido como medicao, por mais rotulo que tenha ao lado.

**Custo aceito:** o Foco perde uma linha de informacao. Ela nao fazia falta —
fazia dano.

---

### D72 — O mecanismo de linhagem existe; o produtor real nao

**Achado, medido antes de implementar.** O UNICO produtor de
`LeituraOperacional` no repositorio e
`src/product/demo/seed-home-demonstracao.ts` — quatro cenas de fixture. **Nao
existe produtor real**, e nao e so ausencia de codigo: o catalogo de eventos tem
`trip_created`, `gps_batch_received`, `arrival_detected`, `delivery_confirmed`,
`occurrence_created`, `trip_closed` — **eventos de viagem e entrega**. Nenhum
descreve carga por praca, baseline, chegadas na hora ou estado de producao de
pedido, que e o que a leitura carrega. Os dois que poderiam
(`source_event_received`, `order_state_changed`) sao recusados no roteamento por
nao terem produtor nem consumidor (B4).

**Decisao.** Construir o MECANISMO inteiro e prova-lo ponta a ponta —
`EventEnvelope -> LeituraOperacional -> Sinal -> CausaCandidata -> Foco` — e
**nao declarar nenhum sinal elegivel**. Elegibilidade exige produtor real
comprovado. Um tipo que aceita ids nao produz ids.

**Como o carimbo ficou estruturalmente honesto:** os 13 construtores de sinal
passaram a devolver `SinalBruto = Omit<Sinal, "linhagem">`. Um construtor **nao
consegue** produzir linhagem, mesmo que alguem tente; ela entra num lugar so,
`sinaisDe()`, e vem da leitura.

**Alternativa recusada:** adaptar as viagens para produzir `LeituraOperacional`.
Recusada porque as viagens nao descrevem a cozinha — seria fabricar semantica, que
e pior que fabricar id, porque parece integracao de verdade.

**Custo aceito:** o gate prova um caminho que ninguem percorre hoje. E o preco de
ter a fronteira pronta quando o produtor existir, em vez de improvisa-la no dia.

---

### D73 — O preflight passa a ter QUATRO condicoes, e a quarta e a duravel

**Decisao.** `avaliarProntidaoR5D` verifica separadamente `event_lineage`,
`confidence_contract`, `durable_confidence_compatibility` e
`shared_shadow_validator`.

**Por que a quarta existe.** R5-D0-C resolveu a confianca no contrato em memoria
e deixou uma consequencia viva: o **schema duravel** do store continua exigindo
numero. Uma recomendacao `nao_estimada` seria **aceita pelo validador e recusada
no registro** — passaria em todos os testes de contrato e morreria na hora de
gravar. Fundir as duas verificacoes esconderia exatamente esse degrau.

**Alternativa recusada:** alterar o schema duravel agora para aceitar
`nao_estimada`. Recusada porque esta missao proibe tocar o schema duravel, e
porque mudar formato de registro pede a sua propria rodada de prova — replay,
recuperacao, compatibilidade com o que ja esta gravado.

**Custo aceito:** R5-D continua bloqueado mesmo com a linhagem completa. E o
estado honesto: o bloqueio mudou de nome, nao desapareceu.

---

### D74 — A confianca duravel vira a MESMA uniao do dominio, versionada

**Decisao.** O registro passa a carregar `confianca_schema: "confianca@2"` e
`confianca`, a uniao discriminada de D70. `confidence` **saiu de `required`** e
continua sendo escrito **apenas quando apurada**, como ESPELHO de leitura — nunca
como verdade.

**Por que era bloqueio e nao detalhe.** R5-D0-C resolveu a confianca em memoria e
deixou um degrau: uma recomendacao `nao_estimada` **passava no validador e morria
na hora de gravar**, porque o schema exigia numero. Contrato e disco discordando e
a especie de divergencia que so aparece em producao.

**O espelho tem guarda propria.** Quando `confidence` existe, ele precisa
concordar com `confianca.valor` (`espelho_numerico_divergente`), e
`nao_estimada` nao pode carrega-lo (`nao_estimada_com_espelho_numerico`). Dois
registros da mesma coisa discordando no disco seria pior que um registro so.

**Alternativa recusada:** manter `confidence: number | null`. Recusada porque
`null` recria a ambiguidade que a uniao existe para desfazer — nao diz se ninguem
apurou, se falhou, ou se esqueceram.

**Custo aceito:** o schema mudou de forma, e um registro gravado antes desta
missao nao passa mais na carga. E rejeicao CONTROLADA — o store ja empurra linha
invalida para `health().invalid_lines` com codigo (D31), entao ninguem perde dado
em silencio.

---

### D75 — Numero legado nao e promovido: ele ganha um ramo proprio

**Decisao.** `deConfiancaDuravel` devolve tres ramos: `ok` (a uniao do dominio),
**`legado`** (um numero antigo, sem uniao e sem schema) e `incompativel`.

**Por que `legado` existe.** Um numero gravado antes desta missao **nao tem
politica e nao tem as evidencias** que sustentariam a apuracao. Chama-lo de
`apurada` seria inventar as duas coisas — exatamente o que D69 recusou quando o
assunto era rotulo virando numero. O ramo proprio permite LER e auditar o
registro antigo sem nunca promove-lo, e o dominio nao aceita esse ramo: ninguem
consegue confundi-lo com uma apuracao.

**Alternativa recusada:** migracao automatica preenchendo `politica: "legado"`.
Recusada porque uma politica inventada tem a aparencia de procedencia e a origem
de um `replace`.

**Custo aceito:** nao existe caminho automatico do formato antigo para o novo.
Migracao, quando alguem quiser, e funcao separada e testada — e vai precisar
decidir o que fazer com a politica que nunca foi registrada.

---

### D76 — A LeituraOperacional e projecao, e nao existe evento que a declare criada

**Decisao vinculante.** A `LeituraOperacional` e uma **projecao deterministica**
de eventos operacionais observados. Ela nao e persistida como verdade primaria,
nao e criada por adapter, nao e promovida de fixture em runtime, e **nao existe
`leitura_operacional_criada`**.

**Por que o evento nao existe.** Um evento que declara a leitura criada
transformaria o RESULTADO em FATO DE ORIGEM. A partir dele, reconstruir por
replay deixaria de ser possivel — o sistema teria dois lugares dizendo a mesma
coisa, e o dia em que discordassem ninguem saberia qual manda. Projecao se
reconstroi; fato se guarda. Misturar os dois e o erro que event sourcing existe
para nao cometer.

**Quatro fatos de origem, versionados:** `pedido_ciclo_observado@1`,
`trabalho_praca_observado@1`, `capacidade_praca_observada@1` e
`source_health_changed@1`. Catalogo IRMAO do de viagem
(`platform/contracts/event-catalog.ts`), que fica intocado: os dois falam de
operacoes diferentes e versionam separado.

**Alternativa recusada:** estender o catalogo de viagem com os tipos da cozinha.
Recusada porque acoplaria duas versoes que precisam evoluir em ritmos diferentes
— e porque `trip_*` e `gps_batch_received` descrevem a rua, nao a bancada.

**Custo aceito:** dois catalogos para manter. Mitigado por versao propria em cada
um e por validacao que recusa tipo e versao desconhecidos em voz alta.

---

### D77 — Carga nasce de trabalho aberto contado; ausencia nunca vira numero

**Decisao.** A carga por praca e DERIVADA de `trabalho_praca_observado` — abertos
contados, aguardando e iniciados separados, idade do mais antigo calculada. Ela
**nunca chega como numero** no payload.

**Por que.** R5-D0 encontrou exatamente isso na leitura antiga: `carga_por_praca`
era um numero sem linhagem. Aceitar o numero de volta pela porta do evento
recriaria o problema com aparencia de event sourcing.

**As cinco capacidades sao distintas, e nenhuma e zero:** `observada`,
`indisponivel`, `nao_fornecida`, `praca_temporariamente_indisponivel`,
`observacao_expirada`. Fundir qualquer par faz ausencia virar numero em algum
ponto — e validade vencida vira o quarto modo, nunca capacidade zero.

**Trabalho sem praca** e fato observado legitimo: o envelope o aceita e a
**projecao o recusa em voz alta**, como lacuna. Recusar no envelope esconderia a
falha da fonte dentro de "evento invalido".

**Confianca: sempre `nao_estimada`.** Nao existe politica canonica de confianca
operacional (D69), e o projetor nao inventa a regra que falta. Quantidade de
eventos nao e confianca.

---

### D78 — Ordem canonica e `occurred_at`, nunca `ingested_at`

**Decisao.** A projecao ordena por `occurred_at`, depois `source_revision`,
depois a chave idempotente como desempate estavel. **`ingested_at` fica fora.**

**Por que.** `ingested_at` descreve quando o sistema soube, nao quando o fato
aconteceu. Ordenar por ele faria a leitura depender de quem chegou primeiro no
cano — duas ingestoes da mesma ordem causal produziriam leituras diferentes, e a
diferenca apareceria como conflito inventado.

**Estado nao regride em silencio.** Um evento atrasado que tentaria voltar o
ciclo e recusado e vira `regressao_de_estado_recusada` — o conflito FICA na
leitura, porque uma fonte que emite fora de ordem e coisa que quem opera precisa
saber.

**Duplicata identica e idempotente; duplicata divergente e conflito.** O primeiro
fato permanece e o divergente **nao sobrescreve**. A impressao do fato exclui
`event_id`, `ingested_at` e `correlation_id` de proposito: dois envelopes que
descrevem o MESMO fato precisam colidir, senao reingerir viraria divergencia.

**Custo aceito:** relogios de origem ruins produzem ordem ruim. Mitigado pela
recusa de `occurred_at > observed_at`, que impede o relogio da origem de mandar
sozinho.

---

### D79 — PB8 resolvido por autoridade de evento: o bloqueio e de EMISSAO, nao de acesso

**Decisao.** Nao existe fonte unica. **Cada tipo de evento tem produtor
autoritativo proprio**, e uma fonte so pode emitir os fatos que efetivamente
conhece. A qualificacao completa esta em
`docs/product/QUALIFICACAO_PRODUTORES_VIVOS.md`.

**O achado que muda a natureza de PB8.** A pergunta antiga era de ACESSO — "o
pedido some do Odhen, fica gravado?". A resposta e que, para
`trabalho_praca_observado`, **nenhum acesso resolve**: a comanda do Odhen e
UNICA, sem separacao por praca (`Auditoria_Fonte_Viva_Loja_V1.md` §85). A praca
seria INFERIDA do item, nunca declarada pela fonte. E o interior da producao nao
e emitido pelo iFood — `src/core/adaptadores.ts:66` ja registrava isso em codigo.

**Decisao por evento:** `pedido_ciclo_observado` **parcialmente qualificada**
(Gestor iFood como primario, relatorio em lote como secundario; sem carimbo
absoluto por etapa, sem historico, sem chave idempotente) · `trabalho_praca_
observado` **REJEITADA** · `capacidade_praca_observada` **ainda inacessivel** ·
`source_health_changed` **qualificada** — o unico, e justamente o que nao depende
de fonte externa.

**Alternativa recusada:** derivar trabalho por praca do status geral do pedido,
ou chamar impressao de comanda de "inicio de producao". Recusada porque o canal
de impressao prova **emissao**, e promover emissao a inicio inventaria o interior
da cozinha — a mesma familia do defeito que D77 fechou para a carga.

**Custo aceito:** dois dos quatro eventos ficam sem produtor por tempo
indeterminado. E o preco de nao fabricar operacao: **PB8 deixa de ser bloqueio de
acesso e vira bloqueio de EMISSAO**, e a proxima decisao e da operacao, nao da
engenharia.

---

### D80 — Probe cuja seguranca nao se prova e recusado, sem tentar

**Decisao.** Nenhum probe contra fonte externa foi executado em R5-D2.
`CAMINHO_DE_LEITURA_SEGURO = false`.

**Por que, e nao e falta de vontade.** Nao ha implementacao de captura para
exercitar; nao ha credencial, e credencial nao entra em codigo, fixture, log nem
commit; e **este ambiente nao e o computador da loja** — o spool, o banco e a
sessao do Gestor vivem la.

**A regra que fica:** seguranca de probe que nao se prova vira `nao_qualificada`,
sem tentar. Tentar para ver o que acontece, numa fonte que atende a operacao ao
vivo, e o oposto de leitura passiva.

**Alternativa recusada:** rodar um probe "so de leitura" contra o Gestor iFood
por curiosidade. Recusada porque abrir cada pedido para ler itens **e interacao**,
nao observacao — e numa sexta-feira de pico ninguem quer descobrir isso.

**Custo aceito:** a qualificacao e documental e contratual, nao empirica. Ela
prova que existe um caminho POSSIVEL, e nao que ele funciona. Disponibilidade
viva so pode ser declarada quando o adapter real existir, testado e conectado.

---

### D81 — Trabalho por praca vem de REGISTRO EXPLICITO, nunca de inferencia

**Decisao.** O primeiro produtor de `trabalho_praca_observado@1` e a propria
bancada declarando o que fez — `src/product/eventos/produtor-trabalho-praca.ts`.

**Por que nao o Odhen.** R5-D2 provou (D79) que a comanda e UNICA, sem separacao
por praca: a praca so poderia ser INFERIDA do item, e a impressao prova emissao,
nunca inicio de preparo. Nenhum acesso conserta — o dado nao existe na fonte.

**Alternativa recusada:** derivar trabalho do status geral do pedido, ou tratar
impressao como inicio. Recusada porque inventaria o interior da cozinha, que e a
mesma familia do defeito que D77 fechou para a carga.

**Custo aceito:** exige gesto humano na bancada. E menos automatico e
infinitamente mais honesto — quem registra sabe qual praca e sabe quando comecou.

**PII:** `operador` e pseudonimo OPACO (terminal, cracha, apelido de turno). O
produtor recusa o que parecer nome, e-mail, telefone ou CPF.

---

### D82 — Shadow mode e desligado por padrao, e o ledger e outro arquivo

**Decisao.** `criarLedgerShadow` nasce `habilitado: false`; desligado,
`registrar()` nao escreve e devolve `ignorado_shadow_desligado`. O construtor
**lanca** se o caminho contiver `oficial`/`official`.

**Por que as duas guardas.** Um shadow que nasce ligado vira producao por
descuido; um shadow que grava no ledger de verdade nao e shadow. As duas falhas
sao silenciosas — so aparecem quando alguem confia no dado errado.

**Alternativa recusada:** flag de ambiente. Recusada porque esta missao proibe
flag, e porque variavel de ambiente e configuracao invisivel: ligar precisa ser
decisao de quem chama, no codigo.

**Custo aceito:** ninguem coleta nada ate alguem ligar explicitamente. E o ponto.

---

### D83 — O laboratório experimental nasce fora dos caminhos protegidos

**Decisão.** A rota `/lab/operacao-viva-v4` vive em `labs/operacao-viva-v4/`, com entrypoint, base
path, fixtures, componentes e testes próprios. Ela reutiliza o produto **por importação**
(`sinaisDe`, `homeVM`, `areas.ts`, `estados.ts`, `motor.js`) e não altera nenhum arquivo de
`src/product/ui/` nem de `src/product/viewmodels/`.

**Por que, e não é preferência de organização.** Os gates R5 congelam por
`git diff --name-only <baseline> -- <pathspecs>` exigindo saída vazia. Isso não protege só edição: um
arquivo **novo** commitado nesses caminhos passa a aparecer no diff e derruba o **PF4**
(`run-r5d1-event-lineage-tests.ts`, baseline `73f2f0b`) e com ele `npm run test:platform:r5`.

**Alternativa recusada:** reancorar o baseline do PF4 ou abrir exceção de caminho para acomodar o
Lab. Recusada pelo César em letra própria — enfraquecer um gate para caber trabalho novo é como
apagar o teste que reprova.

**Segunda opção aplicada:** o César autorizou `apps/deliveryos-experience-lab/`, com
`labs/operacao-viva-v4/` caso o repositório não usasse `apps/`. Não usa. Razão registrada em
`docs/execution/DELIVERYOS_REVOLUTION_0A_PROGRESS.md` §5.

**Custo aceito:** o Lab tem `tsconfig.json` e servidor próprios, e não aparece na navegação do
Product System. Ele é experimental — aparecer lá seria promovê-lo sem decisão.

---

### D84 — Sushi Quentes é unidade operacional EXPERIMENTAL, e o domínio não mudou

**Decisão.** Dentro do Lab, `enrolados_quentes` é representado como unidade operacional própria
(`SUSHI_QUENTES`, `parent = SUSHI`), com estado, carga, ritmo, gargalo e Foco próprios.
**`src/product/viewmodels/areas.ts` não foi alterado. D45 e D46 continuam canônicos. A migração de
domínio NÃO ocorreu.**

**Por que.** O César declarou em 2026-08-04 que o Sushi Quentes fica fisicamente separado do Sushi, no
salão e perto do Caixa, com produção própria — e pode estar sobrecarregado com o Sushi calmo. Tratado
só como subárea agregada, esse gargalo pode desaparecer dentro do estado do Sushi.

**Medido, não suposto.** Na cena `sushi-quentes-isolado`, com carga 6 contra baseline real 3, o Lab
mostra Sushi Quentes vermelho **e o Sushi verde ao lado**. Guarda `G2b`, com par simétrico; mutação
`MD3` devolve a absorção e é acusada.

**Divergência registrada, não corrigida:** `sinais.ts` decide S12 ("só quentes") por
`ambienteDaPraca(pr) !== "sushi"`, então um pedido só de Sushi Quentes **não** recebe o sinal.
`sinais.ts` está protegido pelo PF4 e mudar regra de sinal exige o César (índice canônico §6).

**Custo aceito:** existe uma diferença viva entre o domínio canônico e a leitura do Lab, e ela está
escrita em `docs/product/PROPOSTA_EVOLUCAO_SUSHI_QUENTES.md`, com o impacto em contratos, sinais,
projeções, fixtures, replay, testes e migração — inclusive o fato de que migrar exige **reancorar os
sete gates de congelamento**.

---

### D85 — Um pedido, um ponto de consolidação. E o Caixa nunca por omissão

**Decisão.** `ONE_ORDER_ONE_CONSOLIDATION_ENVIRONMENT`, declarada pelo César em 2026-08-04: para cada
pedido existe **um** ponto de abertura e consolidação; todas as sacolas daquele pedido são abertas
ali; não existe parte no Caixa e parte no Delivery, não existe junção posterior, e sacola já aberta
não muda de ambiente.

- pedido **com qualquer item de Sushi** → Delivery/Conferência, **obrigatório**;
- pedido **sem Sushi** → **apenas candidato**. O Caixa só é recomendado com as **seis** condições
  positivamente comprovadas antes da abertura da sacola.

**Ausência de Sushi não é elegibilidade.** Condição não observada, desconhecida ou não comprovada
mantém o pedido no fluxo normal. Guardas `G8a`–`G8e`; mutação `MD4` transforma o padrão de
`nao_observada` em `comprovada` e é acusada.

**Alternativa recusada:** tratar "sem Sushi" como rota direta ao Caixa. Recusada porque independência
produtiva não é independência de consolidação, e porque decidir por omissão é decidir sem lastro.

**Custo aceito, e ele é grande:** com as fontes de hoje a rota do Caixa é **inalcançável fora de
fixture** — `capacidade_do_caixa` não pode ser comprovada por medição, porque nenhuma fonte mede a
fila da Caixa (PB5). A regra está implementada, testada, e se recusa a funcionar sem fonte.

---

### D86 — A validação humana é local ao navegador, e o servidor continua sem escrita

**Decisão.** O Modo de Validação persiste em **IndexedDB**, no navegador de quem valida, atrás da
interface `ValidationRepository`. O servidor do Lab recusa qualquer método que não seja GET ou HEAD,
com **405** e `Allow: GET, HEAD`, antes de olhar o caminho.

**Por que.** D38 (não existe rota de escrita) e B7 (não existe autenticação, logo não existe ação)
continuam valendo. Oferecer um controle de escrita sem identidade de quem escreve seria fingir um
controle — e feedback humano é parte permanente do produto, então ele precisava existir sem quebrar
nenhuma das duas.

**Alternativa recusada:** criar a primeira rota de escrita do produto para receber validação.
Recusada porque exigiria decidir sessão, identidade, idempotência, CSRF, retenção e LGPD — e nada
disso cabe numa missão de experiência.

**Custo aceito:** a validação **não** é multiusuário, **não** é sincronizada, **não** é autenticada e
**não** é persistência operacional. O ator é `LOCAL_ANONYMOUS_VALIDATOR`, que não é identidade. A tela
diz isso permanentemente. Provado em navegador: `[C6]` isolamento entre contextos, `[C7]` nenhuma
requisição de escrita sai do cliente, `[C8]` o servidor recusa.

---

### D87 — Confiança não estimada é EXIBIDA, não omitida

**Decisão.** Quando nenhuma política apurou confiança, a superfície escreve literalmente
`Confiança: não estimada`, sem percentual, score, nota ou cor. Ela não some da tela.

**Por que.** D69/D70/D71 já proibiam inventar confiança, e a home passou a **não apresentar** o campo.
Não apresentar resolve a mentira e cria outra: quem lê não sabe que aquele limite existe. O César
determinou em 2026-08-04 que o usuário precisa enxergar o limite da leitura.

**Alternativa recusada:** exibir `—`, `n/d` ou uma barra vazia. Recusada porque símbolo de ausência
sem explicação é indistinguível de dado que não carregou.

**Custo aceito:** ocupa espaço numa tela que já é densa. Guarda `G4` exige o texto **e** proíbe
qualquer `%` no campo.

---

### D88 — A página repassa ao Kotlin as políticas que o servidor deu; o piloto não abre `/api/policies` sem sessão (Q-018)

**Decisão.** A rider-mobile busca `/api/policies` com a sessão do motoboy e entrega ao Kotlin o
corpo **exato** que recebeu, pela ponte (`EntregasNative.applyServerPolicies`), que o guarda pelo
mesmo `PolicyStore.applyServerPolicies` de sempre. O aceite do termo é montado pelo servidor e a
página entrega ao Kotlin o registro que o servidor devolveu.

**Por que.** O `SyncWorker` fala com o piloto sem credencial — o piloto não emite token de aparelho
— e recebe 401 em `/api/policies` e em `/api/term/acknowledge`. Sem política, o portão nativo nunca
teria a flag nem o hash do termo: nenhuma captura ligaria, mesmo com tudo certo na tela. A sessão é
humana e só a página a tem.

**Alternativas recusadas:** (P1) abrir `/api/policies` sem sessão — exporia flag, hash e unidade a
qualquer um na rede, e o aceite continuaria sem caminho; (P3) entregar ao Kotlin o token do motoboy
— a Cadeia Real fixou que credencial humana não vive no app.

**Custo aceito:** o nativo só recebe política nova quando a página abre com rede; offline vale a
última guardada. Flag desligada no servidor no meio de uma viagem só chega ao aparelho na próxima
abertura da página. O aceite que a página grava no Room fica `pending` para o `SyncWorker`, que
continua recebendo 401 do piloto — inofensivo, porque o servidor já o tem e o registro é idempotente
pelo id.

---

### D89 — O registro que liga a captura é do servidor, e só o próprio motoboy o escreve (Q-018)

**Decisão.** A página pergunta ao **servidor** (`GET /api/term?device_id=`) se este motoboy já
respondeu a este termo neste aparelho, pelo id determinístico do registro. O aparelho não responde
por ninguém. Os dois caminhos de escrita do aceite só aceitam o motoboy da sessão: o novo monta o
registro com ele; o legado recusa `rider_id` diferente da sessão (403 `not_rider`).

**Por que.** Num telefone compartilhado, o Room guarda o último motoboy que aceitou (`KEY_RIDER_ID`)
e o portão nativo diria "termo ok" para o próximo. E o caminho legado gravava para qualquer
`rider_id`, vindo de qualquer sessão: reproduzido, um operador plantava `accepted` em nome do
motoboy e recebia 200. Com a página decidindo a partir desse registro, isso ligaria a captura sem o
consentimento de quem dirige.

**Alternativas recusadas:** confiar em `status().term_ok` do nativo para pular a tela — recusada pelo
telefone compartilhado; manter o legado aberto para um aceite supervisionado por operador
(`origin: supervised_device`) — não existe produtor disso hoje, e se o César quiser esse fluxo ele
entra como caminho próprio, com o ator registrado, não como porta aberta.

**Custo aceito:** registro legado com id não determinístico não é reconhecido pela página; o motoboy
vê o termo de novo naquele aparelho. Hoje não há produtor desse formato fora dos testes.

---

### D90 — O termo sintético de laboratório é travado no boot do piloto, não na disciplina de quem configura

**Decisão.** O piloto recusa subir (exit 1) quando o termo carregado traz "SEM VALOR LEGAL — APENAS
TESTE SIMULADO" e o laboratório não está declarado (`ENTREGAS_LABORATORIO=1`) ou o modo é remoto. A
fixture mora em `tools/`, fora de `config/`, e a saúde declara `term_synthetic`.

**Por que.** O César autorizou a fixture só para o emulador, com quatro proibições (dado legal
inventado, default de pilot/release, produção, checklist legal). Uma regra que depende de ninguém
copiar o arquivo para o lugar errado não é regra; um aceite de texto sem valor legal colhido em
operação não autorizaria ninguém.

**Alternativas recusadas:** confiar no caminho padrão ignorado pelo Git (uma cópia manual o
anularia); um binário de "piloto de laboratório" separado (segunda verdade do servidor).

**Custo aceito:** quem sobe a bancada precisa lembrar da flag — e o piloto diz exatamente qual.

---

### D91 — Independência da data civil se prova deslocando o relógio dos dois processos, não injetando relógio no servidor

**Decisão.** `tools/relogio_deslocado.cjs`, carregado por `NODE_OPTIONS`, desloca só a data civil do
teste e do servidor que ele sobe; o gate `test:entregas:persistence-recreate:relogio` roda a suíte em
cinco datas e exige que a data fixa antiga (mutante) reprove hoje e passe só na própria data.

**Por que.** O validador do servidor julga com o relógio dele, então o "agora" do teste precisa ser o
mesmo relógio — lido uma vez. Provar isso em várias datas exige que as duas pontas mudem de data
juntas.

**Alternativa recusada:** um relógio injetável no piloto para testes — código de produção com um
caminho que deslocaria o tempo por configuração, exatamente o tipo de porta que não deve existir.

**Custo aceito:** o deslocamento vale para `Date`; datas criadas pelo próprio Node (cabeçalho HTTP,
`mtime`) continuam reais — declarado no arquivo.


---

### D92 — O WebView do app mostra os diálogos da página pelo WebChromeClient padrão

**Decisão.** A `MainActivity` registra `webChromeClient = WebChromeClient()`, sem override. A página
continua dona da interação: a confirmação da saída e a da entrega são dela, por `confirm()`. O Kotlin
só hospeda.

**Por que.** Sem cliente, o WebView cancela o `confirm()` em silêncio e a página recebe `false`
(Chromium, `WebViewContentsClientAdapter.handleJsConfirm`). O motoboy tocaria "Confirmar saída" e nada
aconteceria: a viagem não iria a `em_rota` e a captura nunca ligaria. O cliente padrão só habilita os
diálogos. Permissão é negada (`request.deny()`), o seletor de arquivo é abortado (`targetSdk` ≥ 21) e
janela não abre — conferido na fonte do framework e do adaptador.

**Alternativas recusadas:** trocar o `confirm()` por uma confirmação desenhada na página (muda a
interação do motoboy em Entregas — decisão de produto, e redesenho visual não autorizado); um cliente
próprio com `AlertDialog` (mais Kotlin sem compilar e texto novo sem revisão); injetar
`window.confirm = () => true` (apagaria a confirmação — a saída sairia por toque acidental).

**Custo aceito:** o diálogo é o do sistema, com o título que o Android põe (a origem da página). Texto
e aparência não foram revisados pelo César.


---

### D93 — Entregas se organiza pela LEITURA DO SERVIDOR; a demonstração vira faixa própria

**Decisão.** A superfície `/entregas` abre pela leitura da rua, na anatomia do Contrato Visual de Estados
Técnicos (camada técnica, linha de sinal, título humano, explicação, restrição): uma frase que conta o
que foi visto (`3 viagens na rua em ITAIM; 1 sem posicao recente.`), a idade de cada fato contra o
instante da leitura, o que pede conferência, as viagens agrupadas pelo ciclo de vida já projetado e os
aparelhos. A demonstração em memória sai do topo e vai para uma faixa própria, tracejada, recolhida
quando há leitura. Sem banco, o lugar da rua é do estado técnico (linha interrompida) e a demonstração
aparece aberta, depois dele. Tudo é função pura da porta de realidade que já existia: nenhuma fonte,
estado, janela ou regra nova.

**Por que.** Medido na tela de 2026-10-09 (servidor com banco, 1440×900 e 390×844): a primeira dobra
inteira era de números da demonstração; a leitura do servidor começava abaixo de ~1100 px; carimbos ISO
em UTC obrigavam a fazer a conta de idade de cabeça; unidades misturadas; uma viagem ENCERRADA marcada
`stale` ao lado das viagens na rua; e o texto do aparelho da demonstração afirmava "não existe rota de
leitura" enquanto a mesma tela mostrava o aparelho lido do banco.

**Alternativas recusadas:** (1) um painel de contagens no topo — é exatamente o dashboard que o
Manifesto e a decisão de 2026-08-07 rejeitam; (2) uma lista de alertas — o DeliveryOS "nunca será lista
de alertas", e a Operação Viva é a única dona do Foco; a conferência diz o que foi visto, desde quando,
a evidência e o que NÃO dá para concluir, sem botão; (3) mapa — `DESIGN_RED_TEAM` proíbe mapa-first e
GPS como Foco; (4) apagar a demonstração — quem avalia a tela ainda precisa dela.

**Custo aceito:** a tela ficou mais longa no desktop (a lista de limitações cresceu); o fuso de exibição
é `America/Sao_Paulo` declarado na tela, porque a porta de realidade não devolve
`identity.unit.timezone`. Autoridade: missão de 2026-10-09; exceção registrada no envelope M1 e
confirmação pedida em `Q-022`.

---

### D94 — Procedência não se infere: o relato de fila do aparelho é "modo não declarado"

**Decisão.** Na leitura da rua, a conferência que nasce do relato de fila (B5) carrega `procedencia:
null` e a tela escreve **modo não declarado**. O campo `fila_offline` do view model, do B5, não foi
alterado.

**Por que.** `POST /api/device/queue-depth` e as colunas de `identity.device` não carregam
`source_mode`; um aparelho cujos lotes são todos `simulated` tinha o relato de fila rotulado `real`.
`estados.ts` diz "Procedência nunca inferida", e a Q-017 diz "ausente não é real".

**Alternativas recusadas:** herdar o modo do último lote de GPS (inferência: um aparelho pode trocar de
modo); mudar o `origem` do `fila_offline` para outro valor (exige vocabulário novo em `estados.ts` e
`DESIGN_TOKENS.json`, e o contrato B5 é da frente Android em curso). A pergunta de contrato vai ao
César em `Q-023`.

**Custo aceito:** até a resposta, o `fila_offline` do B5 continua `real` no JSON; só a leitura da rua
deixa de afirmar o modo.

---

### D95 — A leitura envelhece NA TELA; ela não se atualiza sozinha

**Decisão.** A superfície mostra `Leitura do servidor as 09h43 · lida ha 6 min`. A idade é medida desde
a CHEGADA da resposta com `performance.now()`; as janelas são as da Operação Viva (`JANELAS`, 120 s e
300 s), entregues pela própria view model. Passou da primeira, a linha de sinal fica tracejada; passou
da segunda, pontilhada, e aparece "Esta leitura nao e a mais recente". Reler é um botão que só faz GET.

**Por que.** "Não chamar a tela de real-time só porque o servidor está acessível": uma aba esquecida
aberta por 20 min continuaria dizendo "posição há 40 s". Comparar o relógio do navegador com o do
servidor misturaria relógios — a mesma classe de defeito do relógio do aparelho (`docs/etapa-4-8/RELOGIO.md`).

**Alternativas recusadas:** recarregar a cada N segundos (vira painel que pisca, gasta banco e, sem
declarar a idade, continua mentindo entre recargas); calcular a idade com `Date.now()` do navegador
contra `lida_em` do servidor.

**Custo aceito:** quem quer o estado atual precisa tocar em "Atualizar leitura".

### D96 — Procedência do feed: o servidor atribui o modo depois de provar o produtor; recusa é quarentena por evento

**Decisão.** O consumidor do feed público de Entregas só admite um registro assinado (`pa1`, Ed25519
sobre os bytes transmitidos) por chave de `platform.producer_key`, para a unidade, o tipo e o modo da
concessão. O modo gravado é o ATRIBUÍDO pela concessão; `real` não é concedível (CHECK da 0010) e o
consumidor isola `real` mesmo com a fronteira desligada (decisão do César, 20/10/2026). Recusa
permanente vira quarentena durável e avança o cursor, decidida uma vez por `(source_ref, envelope)`;
indisponibilidade do registro não grava nem avança. Frescor é a vida da chave, não a hora do poll.
Fronteira desligada por padrão (`DELIVERYOS_ENTREGAS_PRODUCER_ATTESTATION=off`).

**Por que.** O lab de 16/10 provou que `source_mode`, `source` e `unit_id` são declarações. A outbox é
durável: medir o frescor contra o poll mandaria para a quarentena todo o backlog legítimo depois de uma
parada maior que a janela; travar o lote até alguém pôr em quarentena na mão pararia a ingestão por um
único registro forjado.

**Alternativas recusadas:** bloquear o lote inteiro até haver quarentena manual (lab de 20/10, cedo);
assinar `JSON.stringify` re-serializado (não canônico, e o JSONB reordena); FK universal para
`domain_event` (mataria os sinais independentes); falhar o comando de Entregas quando a assinatura
não for possível (pararia a operação para proteger um consumo que já é fail-closed).

**Custo aceito:** revogar uma chave quarentena o que ela assinou e ainda não foi consumido — rotação
exige drenar antes de revogar. A tabela de admissão cresce com todo evento consumido.

### D97 — Demanda observada no Gestor entra na Home como LEITURA PARCIAL: feed em arquivo, fatos derivados, nada promovido

**Decisão.** Por ordem do César (13/11/2026: ligar o sensor do Edge, o reconciliador e a Home pelo
motor existente, distinguindo *demanda observada*, *pedido conciliado* e *estado físico confirmado*),
o sensor que já existia ganha o executor que faltava (`runtime/reporting/gestor_mounted_demand_feed_v1.cjs`):
um processo Node que avalia o sensor na página de expedição **já aberta**, pelo DevTools em loopback,
e escreve um feed local e um diário. O servidor da Home lê o feed como lê a saúde do leitor TATÁ
(arquivo, mesma máquina, mesmo relógio), e `src/product/eventos/demanda-gestor.ts` transforma cada
pedido montado em `pedido_ciclo_observado@1` do catálogo existente, passa por `projetarLeitura`, pela
eleição temporal e por `homeVM`. A Home ganha um estado de **apresentação** — "Leitura parcial" — e um
índice do que cada pedido leva. Esta entrega é só o nível 1. Nenhum pedido é declarado conciliado,
pronto, despachado ou cancelado, e a contagem da casa continua ausente.

**Por que.** Medido em `c5e85542`: nada no repositório executava o sensor (só o supervisor tocava o
DevTools, para um booleano), o resultado dele nunca saía da página, e `/api/home` montava sempre zero
pedido. O receptor V2 é só estrutura. Faltava o elo, não outro leitor.

**Alternativas recusadas:** (a) o servidor gravar eventos num ledger a cada requisição — ele é
somente leitura por construção, e dois armazenamentos mutáveis para o mesmo fato são dual-write; os
fatos são função determinística do feed, e a chave `pedido:revisão` os torna idempotentes; (b) estado
novo `observado` no catálogo — `catalogo-operacional.ts` é caminho protegido e isso é decisão de
domínio; `aceito` é a entrada do ciclo e a afirmação mais fraca que o catálogo tem; (c) declarar a
fonte `saudavel` para reaproveitar "N pedidos em andamento" — cartões montados não provam o total;
(d) traduzir o status de cabeçalho do iFood em `em_producao`/`pronto`/`despachado` — a semântica não
foi qualificada na página real; ele segue opaco, e a única leitura feita é na direção segura
(alegação de cancelamento retira o pedido da demanda, e a retirada é contada); (e) classificar item
em praça pelo nome — `praca` e `categoria` ficam ausentes, e nenhuma carga por praça nasce daqui.

**Custo aceito:** a tela do Gestor é fotografia e o motor é de eventos — a regra de ponte é "é atual
o que a última janela fresca ainda afirma", e sair da tela não emite nada. O `PF3` do `r5d1`, que já
estava vermelho na base por três chamadores, ganha um quarto: o projetor passa a ter chamador de
runtime, de propósito, e o gate precisa ser reescrito por decisão própria. A eleição temporal segue
sem estado entre requisições, porque nenhuma causa candidata existe no nível 1. Uma observação com
padrão de dado pessoal retém a janela inteira (fecha fechado). O estado próprio do executor volta do
feed anterior depois de um reinício; pedidos que entraram e saíram com o executor parado só existem
no Reader.

### D98 — "Conciliado" é o que o reconciliador existente casa E as quantidades confirmam; nada além

**Decisão.** O nível 2 (`src/product/eventos/conciliacao-reader.ts`) não decide casamento: monta a
entrada e entrega ao reconciliador de janela que já existia
(`tools/gestor-native-shadow-reconcile/reconcile.cjs`), que valida escopo, frescor das duas capturas,
colisão de número curto e revisão ambígua. Um pedido só sobe a `conciliado` quando esse reconciliador
o devolve como candidato único **e** linhas, unidades e o multiconjunto de quantidades batem com a
tela do Gestor. Diferença de conteúdo é `divergente` e aparece em texto sob o pedido; número repetido
ou revisão que o próprio Reader reteve é `ambiguo`; ausência é `nao_encontrado`. O Reader é lido por
uma porta estreita (`src/platform/leitura/pedidos-do-reader.ts`), só para o cruzamento.

**Por que.** O feed existente do Reader descarta o número curto do iFood, que é a chave do
cruzamento, e bloqueia o modo real pela lacuna N2-B — que é sobre completude de observações para
imprimir comanda, não sobre identidade e linhas. Conciliar não precisa das tabelas filhas.

**Alternativas recusadas:** casar por número curto neste módulo (segunda regra de casamento para o
mesmo fato); promover o pedido conciliado a estado do ciclo (conciliado não é físico: continua
`aceito`, e a fonte de pedidos continua `parcial`); usar `compare()` agora (exige o registro de
processamento com nomes e o minuto local, que este leitor não lê — fica para o próximo passo).

**Custo aceito:** "conciliado" significa número, dia e quantidades por linha — não UUID ↔ chave
nativa (N4 aberto), não nomes de produto, não observações. O cruzamento exige a janela do Gestor com
menos de 30 s, que é o limite do reconciliador; janela em retenção não é cruzada, e a Home diz por quê.

### D99 — A Home chega a outros aparelhos pela origem do piloto, com a credencial do piloto

**Data:** 2026-11-14. **Contexto:** o César exigiu a V1 em vários aparelhos. A apresentação só escuta em loopback e não sabe
quem pede; o piloto já é o único processo exposto, atrás do proxy HTTPS, com códigos, papéis e limite de tentativas.

**Decisão.** O piloto serve a Home num hostname próprio, na mesma porta. Sem sessão não sai nada; código de gerente ou líder
abre sessão em cookie `__Host-`, reconferida no piloto a cada requisição; só GET/HEAD segue para o loopback, sem cookie nem
credencial do visitante. Desligado por padrão; configuração parcial ou insegura derruba o boot
(`src/platform/auth/home-operator-gateway.ts`).

**Por que.** É a menor mudança que não cria outro sistema: nenhuma credencial nova, nenhum cadastro novo, nenhuma porta nova,
nenhuma regra nova de firewall, e a interface aprovada não é tocada. A fonte de verdade continua onde está — a leitura é feita
na máquina do Gestor e do Reader, e todos os aparelhos leem a mesma resposta.

**Alternativas recusadas:** Cloudflare Tunnel/Access e Tailscale (outro agente e outra conta no caixa, com o NetBird já instalado
e protegido por guard); ligar a apresentação na interface de rede (ela não autentica ninguém); montar a Home num prefixo do
piloto (a interface usa caminhos absolutos); hospedar em nuvem agora (custo e credencial são decisão do César e não são
pré-requisito para a V1); o acesso individual por e-mail já construído (melhor identidade, mas depende de provisionar o
provedor — fica como evolução, sem bloquear).

**Custo aceito:** identidade é a do código do terminal, não a da pessoa; sessão vive na memória do piloto; com o caixa fora do
ar os aparelhos veem erro do proxy, não "sem leitura"; a escolha da Home pelo `Host` depende de o proxy real preservar o
cabeçalho, o que só o proxy real prova.

### D100 — A posse da viagem na ingestão de GPS vem de uma concessão emitida pelo piloto (X1)

**Data:** 2026-11-14. **Contexto:** a ingestão aceitava qualquer `trip_id` de um aparelho autenticado (X1, medida em 13/11).
Quem sabe de quem é a viagem é o piloto; quem sabe quem é o aparelho é a plataforma.

**Decisão.** O piloto emite uma concessão de captura (HMAC-SHA256 por unidade, segredo próprio, propósito no MAC) que prende
unidade, motoboy, aparelho, viagem e a janela da viagem, na consulta de captura que o app já faz e numa rota autenticada pela
credencial delegada pt1. A plataforma confere a concessão por ponto (`src/entregas/foundation/trip-capture-grant.ts`). Sem segredo
configurado, a ingestão de GPS fica fechada, retentável. Ponto captado na viagem sobe depois do fim; ponto novo depois do fim não;
ponto recebido com a viagem aberta entra qualquer que seja o relógio do aparelho (política de relógio já decidida).

**Alternativas recusadas:** ler a atribuição em `entregas.trip` no crítico (no caixa o piloto que aceita lote nativo grava em arquivo,
não nessa tabela); conferir pela projeção assíncrona (recusaria ponto legítimo de viagem recém-criada); o crítico perguntar ao piloto a
cada lote (acoplamento síncrono e perda da fila offline de viagem encerrada); reaproveitar a chave de produtor (registro que nunca
admite `real` e mistura propósito); mandar o token da plataforma ao piloto pelo SyncWorker (quebra invariante testada).

**Custo aceito:** segredo compartilhado a mais entre piloto e crítico; concessão válida por 72 h para subir fila offline; aparelho
adulterado do PRÓPRIO motoboy ainda pode forjar horário dentro da própria viagem.

### D101 — Celulares dos motoboys falam HTTPS pelo proxy existente, numa superfície mínima; sem NetBird no celular

**Data:** 2026-11-14. **Decisão técnica, implantação depende do César.** Um serviço próprio no proxy NetBird, com `/` bloqueado e só os
caminhos de campo liberados (rider-mobile e seus estáticos; sessão, termo, políticas, snapshot, capture-state, trip-grants e lote de
eventos do piloto; sessão, delegação, fila e GPS do crítico por um encaminhador local), uma origem só no APK. A autenticação continua no
servidor (token de aparelho, pré-vínculo, pt1, concessão de viagem, código do motoboy).

**Por que venceu:** instala só o APK; funciona em Wi-Fi e rede móvel com certificado público; não ocupa a VPN única do Android nem
consome usuário do plano gratuito; revogação e troca de celular continuam no servidor. **Recusadas:** NetBird em cada celular (segunda
app, VPN única, bateria — issue 1354 aberta —, só o APK de depuração aceitaria o certificado de laboratório); senha global do proxy no
APK; o piloto encaminhando para o crítico (o segredo do aparelho passaria pelo processo do piloto).

**Pré-requisitos antes de expor:** X1 (feito); teto de corpo no piloto (feito); códigos longos para motoboys e limite de tentativas
que funcione atrás do proxy (todos chegam de 2 origens); no hostname de campo o piloto só atende papel de motoboy; encaminhador da 8080
sem TLS só para os dois proxies; confirmar na conta real Bypass/Block por caminho, Host preservado e dois alvos no mesmo peer.

**Adendo à D101 (14/11/2026):** em vez de depender de bloqueio por caminho no proxy NetBird (recurso beta, não confirmado na
conta real), o proxy aponta para UM alvo — o portão de campo (`src/platform/campo/portao-de-campo.ts`), que só repassa a lista
fechada de rotas, com teto de corpo por rota, sem cookie, e marca as requisições do piloto; com a marca o piloto aceita só papel de
motoboy. A lista do proxy vira defesa em profundidade, não a única barreira. Recusado: repassar ao crítico pelo próprio piloto
(o segredo do aparelho passaria pelo processo de domínio). O comando direto (`/api/command`) fica na lista: a página do motoboy
cai para ele quando a fila do aparelho não está anunciada, e o domínio já exige que a viagem seja do motoboy.

### D102 — Decisões do César em 15/11/2026 sobre o campo

1. **Preparação do caixa pelo conector:** autorizada e feita (ver evidência `caixa-preparacao-feed-gestor-2026-11-15`).
2. **Ações offline do motoboy:** o piloto de campo volta a gravar em ARQUIVO (tem recibo nativo durável). Implementação no caixa
   entra na instalação do candidato, que ainda depende de autorização própria (troca de processo em produção).
3. **Códigos de acesso continuam com quatro dígitos** (decisão de 31/10 mantida). Risco aceito e declarado: pela porta pública todo
   acesso chega de dois endereços do proxy; erros repetidos travam por 15 min o login NOVO de todos naquela origem (quem já entrou
   segue) e a adivinhação fica limitada a 5 tentativas a cada 15 min por origem.
4. **Serviço de campo no NetBird:** autorizado. Ordem obrigatória: só depois do candidato instalado no caixa (piloto e crítico com a
   correção X1 e a restrição de papel); expor o portão na frente da versão atual do caixa exporia a falha X1.
5. **Aparelhos físicos:** por último.

### D103 — Entregas na Home do gerente (15/11/2026)

**Decisao do Cesar** (mensagem "AUTORIZACAO AMPLIADA", Frente C, prioritaria): o gerente acompanha o delivery pela Home. Implementado
como a MESMA leitura da rua da superficie /entregas (`leituraDaRuaDe`, pura) sobre a MESMA porta de realidade, anexada a /api/home:
nenhum motor, tabela, fila ou SQL novo; linha calma + dobra na Home, link para /entregas. Sem coordenada, previsao ou confirmacao de
entrega; procedencia por item (simulado nunca real); ausencia declarada sem banco ou com banco fora (Home segue 200).

**Alternativa recusada:** um viewmodel proprio da Home para Entregas. Duplicaria as regras de frescor, solidez e conferencia que a
leitura da rua ja tem, e as duas telas poderiam divergir sobre o mesmo motoboy.

**Achado:** a leitura declara que o ciclo de vida da viagem (saida e fim) ainda nao chega pela cadeia canonica; viagem com GPS fica
"ciclo nao confirmado". A Home diz isso; nao chama de "na rua" nem diz "nenhuma viagem".


### D104 — Gestor do iFood lido do proprio armazenamento do aplicativo, como fonte separada (15/11/2026)

**Decisao** (missao "Reader V3 + Gestor iFood + Copiloto V3.3"): os pedidos do iFood chegam a Home pelo que o aplicativo Gestor de
Pedidos ja grava no disco do caixa (`Local Storage\leveldb`), lido como arquivo, sem abrir o banco, sem janela, sem DevTools, sem API
e sem token (`pedidos-do-gestor-local.ts`), e conciliados com a Teknisa por funcao pura (`conciliacao-gestor-teknisa.ts`). Bloco
proprio na Home ("pedidos no ifood"), ligado so por `DELIVERYOS_GESTOR_LOCAL_DIR`. Identidade: codigo curto + horario + itens por
`externalCode` = `CDARVPROD` (medido: 22/22 pares; o `CDPRODUTO` nao e o codigo do iFood).

**Alternativa recusada:** alimentar o pipeline de demanda observada existente (feed do sensor de tela + reconciliador de janela).
Aquele caminho afirma "cartao montado na expedicao", exige o Edge com DevTools que nao existe no caixa hoje, e nunca rodou em campo;
vestir a fonte local com o formato dele faria um dado gravado pelo aplicativo parecer tela observada. O pipeline segue intacto e
desligado.

**Limites declarados:** janela movel de ~25 pedidos, nao o total do dia; ausencia na Teknisa nao prova falha da integracao; a
documentacao oficial do iFood recusou leitura automatizada (403) — etapas vem dos eventos que o proprio Gestor grava.


### D105 — Decisões do César em 06/12/2026 (missão Ecossistema Operacional Tatá Itaim, rodada e)

**1. Sacolas — confirmação humana definitiva.** "O FISHKATSU KIDS, código 9800000000 do Teknisa, corresponde ao Fish Katsu
do Menu Kids da Academia, e não ao Combinado Kids." Registrada como `CONFIRMADO_HUMANO_DEFINITIVO` na fonte oficial
`labs/copiloto-itaim-nuvem/sacolas-q031/correspondencia/CORRESPONDENCIAS_OFICIAIS_Q036.json` (os outros 23 pares seguem
`CANDIDATO_AUTORIZADO`). Regra de embalagem continua vindo só do catálogo da Academia (motor + guarda Q-031). A Q-036 segue
aberta nas 5 dúvidas de regra física.
**Alternativa recusada:** gravar a correspondência dentro do validador ou do adaptador da nuvem — duas fontes que poderiam
divergir. O validador lê a fonte oficial e falha (`FONTE_OFICIAL_DIVERGE`) se ela não bater.

**2. Q-004 — escopo, não resposta.** "A integração da Academia, escalas, comunicados, refeitório e etiquetas já está
autorizada. Não volte a bloquear essas funcionalidades pela Q-004." A Q-004 continua **aberta** para a pergunta dela (CRM,
Evolução, Treinamento, RH e Gestão são módulos do DeliveryOS?, `default_behavior: PAUSE`). Estas cinco funcionalidades da
Estação TATÁ **não** ficam travadas por ela. Continuam valendo: sem duplicar banco, leitor, motor ou regra; R7 independente.
**Alternativa recusada:** marcar a Q-004 como respondida — a autorização é de funcionalidades da Estação, não diz se aqueles
cinco placeholders são módulos.

**3. Monitoramento passivo do SQL no atendimento.** "Autorizo o monitoramento passivo e leve das filas de memória do SQL
durante o atendimento, desde que não prejudique o Teknisa." Exercido por `sql-fila-monitor.ps1` (uma consulta de DMVs a cada
10 s, CommandTimeout 2 s) e `memoria-contadores.ps1` (contadores CIM, sem conexão ao SQL). Nenhuma configuração global do SQL
Express foi alterada.

**4. Encerramento de viagem pelo console.** Exigências: confirmação explícita, motivo obrigatório, responsável identificado,
auditoria, proteção contra acidente, distinção entre encerramento administrativo e entrega confirmada — "sem encerrar
nenhuma viagem por conta própria". Implementado no console (`src/entregas/ui/console/`) sem mudar o domínio; prova
`src/entregas/ui/run-console-close-tests.ts` 12/12 e controle vermelho no console anterior. Não instalado na 5195.

### D106 — Rodada f (06/12/2026): leitura sem concessão, encerramento na linhagem da 5195, vínculo provado por ação

**1. Leitor Delivery sem memória de execução (V3z).** O plano não tem Sort nem Hash; a ordenação e o corte das 50 vão
para o cliente; a janela cresce por `COUNT(*)` em fluxo. A consulta não entra na fila `RESOURCE_SEMAPHORE`, então a
proteção vale com a fila indisponível — o que pedir menos memória (V1, V2s) não garante. Instalação condicionada (09/12
05h20–05h35, cinco critérios, reversão automática), autorizada pelo César.
**Alternativa recusada:** `MAX_GRANT_PERCENT`/Resource Governor ou mudar a memória do SQL Express — são configurações
globais do Teknisa/SQL, vetadas; e o Resource Governor nem existe no Express.

**2. Encerramento seguro portado, não reescrito.** A console da 5195 é de outra linhagem; o encerramento entra por
substituições ancoradas sobre o SHA de produção, testado à noite contra o mesmo build de servidor, e instalado só de UI.
**Alternativa recusada:** copiar o `console.js` do repositório para a 5195 — apagaria rota, intake e roster que só existem
lá.

**3. Perfis de líder/gerente pela autenticação existente.** Um token por pessoa, papel restrito a líder/gerente,
auditoria sem o token. Emitir é do César. **Alternativa recusada:** dar ao operador comum o papel de encerrar — amplia
permissão do operador, vetado.

**4. Vínculo loja↔pedido provado em cada ação, não ligado por chave.** Medido: os pedidos lidos não carregam a loja.
**Alternativa recusada:** gravar `vinculoVerificado: true` — seria afirmar um vínculo que o caminho do Pronto não confere.

### D107 — Missão final (06/12/2026): ativação sem homologação supervisionada, suspensão por tipo, SAC pela memória

Autorização do César em 06/12: integrar, instalar, publicar e ativar o escopo da missão definitiva na infraestrutura
existente, sem as homologações supervisionadas repetidas e sem esperas arbitrárias; proteção essencial fica.

**1. Pronto automático e aviso de sacolas ativados por dispensa explícita, não por evidência inventada.** O núcleo da
5397 passa a aceitar `dispensaEvidenciaSupervisionada` (gravada pela autorização acima) no lugar dos três Prontos
supervisionados; identidade da loja, recibo validado, anti-duplicidade pelo livro, janela de cancelamento e chave de
desligar continuam obrigatórios. Aviso só com montagem conferida e ≥ 2 sacolas. Prova: cópia corrigida da 5397,
`automacoes-0612/testar-auto.cjs` 19/19 (fixture, nada de produção). **Alternativa recusada:** escrever no livro três
Prontos "supervisionados" que ninguém supervisionou — maquiagem de evidência.

**2. `vinculoVerificado` passa a ser verdadeiro porque o vínculo é provado em cada ação.** O robô confere a identidade da
loja na sessão do Gestor imediatamente antes do clique; divergência vira `identidade_divergente` → FALHOU. Isso responde
à recusa de D106.4: a chave não afirma mais um vínculo que o caminho não confere.

**3. Erro suspende só a automação afetada.** FALHOU ou INCERTO suspende o tipo (PRONTO ou AVISO), não o conjunto; o botão
humano segue disponível; a liberação é pela revisão humana existente (`revisar`). **Alternativa recusada:** desligar
tudo no primeiro erro — trocaria uma falha localizada por perda total da função.

**4. SAC lê a memória da página, gaveta só como reserva.** A lista de conversas sai do provedor React do chat (gaveta
fechada), o pedido sai do id na URL do canal pelo leitor local do Gestor (só código único, nunca aproximação), a loja pelo
mesmo pino. A gaveta só entra se a memória falhar, no máximo uma vez a cada 5 min. Sem prova de fim da lista, o estado é
`parcial`, nunca `ok`. Medido ao vivo no caixa (leitura, sem instalar): 20 conversas em 243 ms, gaveta fechada, loja pela
sessão, 20/20 com código, trecho vazio na saída. Prova: `qa/sac-memoria-5397.test.mjs` 18/18.

**5. Instalação pelo orquestrador noturno, com reversão por parte.** `automacoes-0612/ativacao-noite.cjs` instala SAC e
automações depois do fechamento, confere saúde (núcleo com vínculo e dispensa; `/sac` 200) e desfaz só a parte que falhar;
segue com encerramento da 5195, perfis, leitor V3 (só se a prova do laboratório for fresca) e a ficha (só com zero viagens
ativas). **Alternativa recusada:** instalar durante o atendimento — reiniciar a 5397 com pedidos correndo.

**6. Perfis gerente/líder emitidos** (`entregas-0612/perfil-entregas.cjs --arquivo-token`), um token por perfil, sem nome
pessoal, gravados só no caixa; nunca impressos nem versionados.

### D108 — Instalação imediata (06/12/2026, 19h SP), por ordem do César: "Pode instalar tudo agora"

**Entrou durante o atendimento:** automações Pronto/aviso na 5397 (19h07), SAC pela memória (19h12) e a revisão de toque
i+j na nuvem (19h14, versão `20b50fd5`, rollback `d7559efb`). Custo medido: três reinícios da 5397 de ~20 s cada (um a
mais que o previsto, por defeito do instalador, corrigido em `e02693dd`) e o Salão fora da nuvem por ~4 min (19h13–19h16)
pela proteção da ponte depois dos reinícios; voltou sozinho às 19h17 já na i+j.
**Fica para a loja fechada (condição, não data):** encerramento seguro e perfis na 5195 (o teste do encerramento abre um
Chrome no caixa, e a pressão de memória do Windows é a causa medida das falhas do Delivery — D105/D106), a prova e a
instalação do leitor V3 e o laboratório do Salão (leem o SQL do Teknisa sob carga). O orquestrador `--sem-p1` instala cada
um assim que a sua prova passar. **Alternativa recusada:** rodar esses laboratórios agora — é exatamente o que derrubaria
o Delivery que eles existem para proteger.

### D109 — Ponte da ficha para o núcleo pela R84, telas informativas e guarda de publicação (06/12/2026, 20h30 SP)

**Causa medida dos zero disparos:** a equipe marca "pronto no iFood" e as sacolas na **ficha da nuvem**, que não tinha
adaptador de ações — o canal R84 publicado nunca recebia comando. **Fechado no fluxo real, sem segunda tela e sem motor
novo:** `assets/acoes-r84-navegador.js` liga a ficha ao broker R84 já publicado (preparar → status PREPARED → confirmar
com a frase do servidor → FINAL); o executor do caixa passa a ter o modo **AUTOMATICO** (vínculo verificado + evidência
suficiente do próprio núcleo; sem grant) e manda o pedido ao `/nucleo/intencao` + `/nucleo/confirmar` com o código de 4
dígitos e, no aviso, a contagem de sacolas (2 a 9; frase `MONTAGEM_<n>_SACOLAS_CONFIRMADA`). Identificação da loja e do
pedido, confirmação, autenticação, idempotência (uma ação ativa no D1 + livro do núcleo) e verificação do resultado
preservadas. Pronto só pelo gesto da equipe, nunca por tempo ou previsão. Recusa do núcleo no confirmar vira `BLOCKED`
(nada feito), nunca `UNCERTAIN`. Entrega própria não ganha ação. Prova: `qa/acoes-r84.test.mjs` **24/24** (broker real
+ caixa simulado); no caixa, PRONTO `0000` → `BLOCKED nao_encontrado`, `actionAttempted:false`.
**Limite declarado:** um `UNCERTAIN` (resultado sem prova) congela o canal até revisão humana da linha no D1 — preferido a
repetir uma ação que pode já ter acontecido.

**Telas informativas** (`/tv`, `/tv/a/*`, `/api/tv/quadro`): Sushi 1/2/3, Cozinha 1 e Motoboys, cada uma com código
próprio de 80 bits (só o SHA-256 na configuração; códigos no cofre DPAPI do Foxxy), sem sessão, sem escrita, sem função
administrativa; projeção **sem cliente** (lista fechada de campos; salão sem garçons, pessoas ou atores). Mesma TV passiva
da operação: `qa/tv-quadro.test.mjs` **36/36**, inclusive "TV com a projeção = TV com a leitura completa" nas cinco telas
sobre a leitura real. Reconexão 5→60 s, faixa "Sem conexão há N min", wake lock, recarga a cada 6 h.

**Publicação:** revisão 07/12-k, versão `407aec84` (rollback `20b50fd5`), 13 checagens no recibo, linhagem registrada.
Caixa: executor/binding/cliente/transporte instalados às 20h32 (backups `*.antes-0712-k`); o executor vale na hora, o
resto entra no reinício único da 5397 agendado para a loja fechada (`r84-k/reiniciar-5397-k.cjs`, portão R84 IDLE). Até
lá, aviso com 3+ sacolas falha sem agir (o transporte antigo recusa o preparo).

**Guarda de publicação:** `tools/git-hooks/pre-push` recusa o push sem `GOVERNANCE_GATE_GREEN` (o push de `e02693dd`
saiu com a governança vermelha por um `| tail -1 && git push`). **Alternativa recusada:** confiar na disciplina do comando.

## D110 — 2026-12-06 — Revisão 07/12-l: impressão por bolha, sete impressões, inteligência por tempos medidos e links das TVs na Gerência

**Impressão por bolha do Agora:** cada bolha de praça ganha um alvo próprio de impressão (44×36 px, fora da bolha, 2 px
acima dela; medido na prévia em 375 px, sem sobreposição), que imprime o resumo da praça exatamente como a tela mostra —
produto, quantidade, comanda, prazo e total por produto quando repete em mais de uma comanda — pelo mesmo papel e
`window.print()` da área de impressão. O toque na bolha segue igual.

**Área de impressão:** só as sete opções pedidas (Atraso dos Motoboys, Quentes, Quentes e enrolados, Combinados,
Enrolados, Um item na comanda, Duas sacolas). "iFood sem comanda Teknisa" fica como leitura, não como impressão.

**Inteligência por médias:** Foco e Assistente comparam praça com praça dela mesma e produto com ele mesmo, pelo tempo de
comanda do turno de hoje (comanda exclusiva de uma praça; item único qty 1), janela dos últimos 45 min contra o resto do
turno, com mínimo de amostras. **Não existe histórico de preparo na nuvem**: a tela diz "média de outros dias ainda não
medida" em vez de inventar. Sem leitura, o Foco diz que não há leitura — nunca calma falsa.
**Alternativa recusada:** médias fixas ou de outro produto como referência.

**TVs na Gerência:** `/api/gerencia/tvs` passa pela porta do dono do canal de ações (401 anônimo, 403 outro site, 400 com
query, 503 se o segredo não bate com os SHA-256 das telas) e devolve os cinco links; o cartão só busca ao toque, gera o QR
localmente (`qrcode` 1.5.4, MIT) e some em 10 min. Nenhum código nos assets. Prova: `qa/agora-impressao-medias.test.mjs`
**51/51** com a leitura real.

**Publicação:** versão `f43606b3` (rollback `407aec84`), 14 checagens no recibo, linhagem registrada; `/api/gerencia/tvs`
anônimo → 401 em produção.

## D111 — 2026-12-06 — Revisão 07/12-m: o gesto da equipe chega à 5397, sacolas confirmadas e histórico que cresce sozinho

**Onde o fluxo parava (provado, não suposto):**
- `app_action_r84` no D1 tem **zero linhas**, desde sempre, com o caixa em batimento.
- A ficha do Copiloto (`/`), que tinha o gesto, lê `/api/copiloto`. Na nuvem, essa rota devolve fixture de
  demonstração; e quem tem a sessão autorizada é redirecionado para `/operacao-real`.
- O gatilho automático da 5397 (`nucleo-tela-itaim.js`) só roda numa aba da bancada local, e nenhuma tela da loja
  estava conectada a `:5397` (só conexões do próprio caixa). O livro de ações não tem linha nova desde 03/12, embora
  o núcleo diga que as automações estão ligadas.
- Na operação real, o painel R84 ficava fora do Agora, só oferecia "Duas sacolas" e pedia um "Confirmar" à parte.

**Correção, na tela que a equipe já usa:**
- O painel aparece também no Agora e em Praças.
- "pronto 1234" (digitado ou falado) preenche o painel.
- O aviso aceita de 2 a 9 sacolas, já com a previsão da Academia.
- Depois que o caixa prova o pedido, a confirmação sai sozinha em 5 s; "Cancelar" dentro da janela deixa a
  preparação expirar, e nada é executado.
- `UNCERTAIN` segue congelando o painel.
- **Alternativa recusada:** gatilho automático sem gesto (por tempo ou por conclusão da comanda no Teknisa). O núcleo
  exige conferência (`completo` / `montagem`), e inventar esse evento seria Pronto sem fato.

**Sacolas:** o CONFIRMADO vem de `/api/acoes/hoje`, avisos `SENT`/`ALREADY_SENT` do canal, separado da previsão.
Sem aviso confirmado, continua "sem registro".

**Histórico:**
- A tabela aditiva `desempenho_dia` guarda uma linha por dia com os tempos de comanda medidos, separados por turno:
  - comanda;
  - praça exclusiva;
  - produto em comanda de item único, como referência **indireta**.
- A gravação sai da mesma leitura que a tela recebe, no máximo a cada 10 min e só se o resumo mudou.
- Foco e Assistente comparam com os dias anteriores do mesmo turno, com mínimo de 6 comandas em 2 dias e faixa
  p25–p75. A frase diz de onde vem o típico.
- Só o Delivery iFood tem início e pronto nesta fonte; o salão não entra.

**Estação TATÁ:** o hub de Operação ganha o grupo "Estação TATÁ" (Agora, Praças, Montagem, Impressões, Gerência, TVs),
só com navegação. "Etiquetas TATÁ OS" não tem fonte localizada e fica fora.

**Publicação:** versão `7d21c3bb` (rollback `f43606b3`), 15 checagens no recibo. Testes:
- `qa/gesto-historico.test.mjs` **37/37**;
- as 15 suítes anteriores verdes no pacote;
- rotas novas: 401 anônimo e 403 vindo de outro site.

## D112 — 2026-12-07 — Revisão 07/12-n, noite de 06→07/12: instalações reais, perfis ativos, histórico pelo receptor, etiquetas e o limite da automação

**Instalações noturnas: causa de nenhuma ter rodado.** O portão "loja fechada" de todos os scripts noturnos era a 5298
sem escutar. A 5298 é o `servir-5298.cjs`, que não fecha: em produção, o portão nunca passa.
- A troca foi pelo sinal real: hora SP entre 23h10 e 05h40 **e** núcleo 5397 sem pedido e sem nada a conferir.
- Foi aplicada em nove scripts, com backup `*.antes-portao` e checagem de sintaxe; os que estavam rodando foram
  relançados (`ATIVACAO_NOITE.jsonl`, passos `portao_corrigido*`).

**Resultados reais da noite (caixa, 07/12):**

| Item | Resultado |
|---|---|
| Reinício K da 5397 | 23h46, ponte R84 `CONNECTED`, saúde `suficiente pronto/aviso` |
| Salão, laboratório estável | **PASSOU**: 4 → 0 linhas rasgadas, máx. 308 ms. Instala só em 07/12 05h20–05h35, com os portões completos. Efeito colateral do relançamento: o vigia repetiu o laboratório, a repetição falhou antes de gravar e o PASSOU de 02:45Z ficou intacto |
| Encerramento seguro, teste noturno | **REPROVADO** em E10: a linha do tempo não traz o ator da sessão. O instalador não roda; nada foi instalado |
| Perfis Gerente/Líder (P3) | Primeira tentativa revertida pelo próprio orquestrador. Causa: `abrir-entregas-itaim.cjs` exigia `users.length===2` (`CONFIG_INCOMPATIVEL`) |
| Leitor V3 (P4) e histórico de itens | em andamento |

**Perfis Gerente/Líder: ativos e comprovados.**
- A config emitida em 06/12 foi reconstruída **sem credencial nova**: SHA-256 `21087c16…`, igual byte a byte ao
  `config_sha_depois` da auditoria; os dois tokens conferem com `token_sha256_12`.
- O lançador ganhou uma correção estreita: os dois usuários originais continuam exigidos nas mesmas posições; podem
  entrar até dois extras, só `gerente`/`lider_delivery`, com id válido, token de 43 caracteres e ids únicos. Backup em
  `.antes-perfis`; reverte sozinho se algo falhar.
- 5195 saudável (`real`, `postgres`, GPS desligado). `POST /api/session`: gerente-itaim → 200 `gerente`, lider-itaim
  → 200 `lider_delivery`, token falso → 401.
- O fechamento de viagem continua humano e com motivo, e só depois do teste E10.

**Automação "verdadeira" de Pronto e aviso: o limite medido, não contornado.**
- O gatilho automático da 5397 procura `.bancada-pedido[data-completo="true"]`, e **nenhum arquivo da 5397 produz esse
  atributo**. O livro não tem nenhum registro `volumes:`; o último registro é de 03/12.
- Eventos existentes, medidos em 06/12 (257 pedidos iFood):
  - Teknisa: o status de item `IDSTPRCOMVEN` já nasce "4", e a comanda abre e fecha cerca de 0,5 min depois do
    CONFIRMED, uns 30 min antes do Pronto;
  - iFood: o motoboy chega (`ARRIVED_AT_ORIGIN`) em média 7 min antes do Pronto;
  - a equipe já marca `READY_TO_PICKUP` no Gestor em 247 de 257 pedidos.
- A regra de sacolas da Academia declara `physical:null` e `action_authorized:false`.
- Conclusão: **não existe evento operacional válido que prove o pedido fisicamente pronto, nem a quantidade
  conferida de sacolas.** Disparar Pronto ou aviso a partir de qualquer um deles seria fato inventado, e a proteção
  `conferencia_incompleta` do núcleo existe exatamente para recusar isso.
- **Alternativa recusada:** Pronto pela comanda fechada no Teknisa, pelo motoboy na loja ou pelo tempo; aviso pela
  regra mínima da Academia.
- A automação real depende de um sinal físico novo, decisão do César: **Q-037**, `PAUSE`. O gesto da m continua como
  alternativa, não como obrigação.

**Histórico pelo receptor (revisão n).**
- Depois de cada `POST /api/reader-detail/ingest` aceito, a nuvem relê a **mesma** leitura vigente (`detailReceiver` +
  cadeia + adaptador v125, como no ar) e grava `desempenho_dia`. Regras: no máximo a cada 10 min, só se mudou, em
  `waitUntil`, e nunca altera nem derruba a ingestão.
- Antes: a tabela estava **vazia**; a rota da m só gravava com tela do dono aberta, o que não aconteceu.
- Provado com pacote real assinado pelo receptor real: 125 comandas, igual ao que a tela mede.
- Tempo individual de produção continua inexistente na fonte: produto = referência indireta pelo tempo da comanda.
  Aviso enviado continua separado de sacola conferida.

**Etiquetas.**
- Versão vigente do TATÁ OS identificada pelo que está servido em `tata-os-p10-production.vercel.app`, shell P18:
  - `index.html` sha256 `e9084870…`;
  - `production-shell.js` sha256 `32f1c534…`;
  - `p10-receiving-surface.js` sha256 `a89b72d5…`.
- O projeto Vercel não está na conta conectada, então o commit não foi mapeado.
- Funcionalidades oficiais no ar: recebimento real com etiqueta (ADMIN), treinamento de etiquetas sem efeito e
  rastreabilidade (Raio-X).
- Integração: item "Etiquetas" na navegação comum das estações do Salão e do Delivery e atalho na Estação TATÁ, **só
  passagem**, sem parâmetro, em aba nova, sem cadastro nem regra copiados.
- A impressão física depende do agente local do TATÁ OS: a tarefa `TATA-PrintAgent-Itaim` está **desabilitada** e não
  foi tocada (infraestrutura do projeto independente).

**Publicação.**
- Versão `82bbdc23` (rollback `7d21c3bb`), 15 checagens no recibo e 17 suítes no pacote, incluindo
  `qa/receptor-etiquetas-n.test.mjs` **28/28**.
- Smoke `[200,303,401,405,403]` antes = depois; estação R6 íntegra.
- **Não comprovado:** a primeira linha de `desempenho_dia` gravada pelo receptor em produção sai no almoço de 07/12,
  quando houver pedido pronto no dia.

## D113 — 2026-12-07 — Madrugada final de 07/12: leitor por recuperação, E10, SAC pelo id do Gestor, Entregas sem NetBird, outbox e Q-037

Medido no caixa entre 00h18 e 01h30 SP, com a loja parada (portão `lojaParada`) e scripts ocultos.

**Leitor Delivery V1: instalado por recuperação.**
- A guarda antiga era circular: exigia o leitor v2 saudável para trocar o leitor v2 doente (15 `WATCHER_EXIT_1` seguidos).
- Trocada, só para este ato (`leitor-lab/recuperar-leitor-v1.cjs`), por guardas de recuperação:
  - prova da V1 com os 5 critérios e o SHA do manifesto;
  - SHA da v2 e da config;
  - serviço `Running` e supervisor vivo (heartbeat < 30 s, sem fatal ou bloqueio);
  - integridade da v2 verificada e checkpoint em JSON legível;
  - loja parada e lote corrente vazio.
- Antes da troca, backup de config, v2 e checkpoint, conferido por SHA, com a contagem de eventos.
- Sucesso exigido: 2 lotes OK seguidos com o SHA da V1 em 6 min, checkpoint legível e eventos sem redução. Senão, devolve
  a config e, se preciso, o checkpoint.
- **Resultado: INSTALADO às 04:08:03Z.**
  - 2 lotes OK, 20 consultas, 0 erros;
  - eventos 35145 → 35145;
  - rollback em `leitor-lab/rollback-recuperacao-2026-12-07T04-05-56-659Z`.
- Nenhuma variante nova: a V3z segue reprovada pelo critério estrito, que não foi alterado.

**Encerramento seguro + E10: instalado.**
- O responsável autenticado (`actor_id` da sessão, já gravado pelo servidor em `closeTripManual`) passou a aparecer na
  linha do tempo: `src/entregas/pilot/trip-timeline.ts` e o JS compilado do build da loja (backup `.antes-e10`).
- Teste noturno **APROVADO**: 11/11 com controle vermelho.
- Primeira instalação **revertida sozinha**: o lançador oficial confere a release (18 arquivos, SHA-256) e recusou o
  console novo (`ARQUIVOS_ALTERADOS`). A guarda estava certa.
- Segunda passada (`entregas/instalar-e10-release.cjs`):
  - a release precisava estar íntegra antes;
  - só a entrada `console.js` mudou (`806465513c9c` → `2a515ad4081e`) e só porque é o arquivo testado do staging;
  - as outras 17 entradas batem intactas; backup `.antes-e10`.
- 5195 reaberta pelo lançador oficial: `real` e `postgres`, console servido = testado, prova de perfis com código 0.
- **Regularização de viagem antiga:** o botão de encerramento, com motivo obrigatório, aparece só para Líder e Gerente.
  Nenhuma viagem foi encerrada por script. A ficha de Entregas (P5) segue no orquestrador e só instala com zero viagens
  ativas.

**SAC: conversa ↔ pedido pelo id do pedido no Gestor.**
- O canal do chat traz o id interno do pedido, que o leitor local do Gestor resolve para `codigo_curto` e o contexto:
  último evento, horários (confirmado, pronto, entregador na loja, saiu, no destino, concluído, cancelado), previsão,
  número de itens e entrega por.
- Nunca saem nome de item, cliente ou texto.
- Id ambíguo (dois códigos) ou ausente fica "Pedido não identificado". Conversa de outro dia fica sem contexto.
  Horário futuro não aparece.
- Vínculo declarado (`vinculo: 'gestor'`) só onde há pedido; `contagens.vinculadas` e `sem_vinculo` ficam explícitas.
  Leitura parcial continua dita como parcial.
- Testes: `qa/sac-vinculo-gestor.test.mjs` 17/17, sac-chat 43/43, sac-memória 18/18, sac-loja 35/35, mutantes 19/19 e
  9/9.
- **Instalado na 5397** (`sac-0712/aplicar-sac-0712.cjs`: SHA antes e depois, backup, `node --check`, manifesto, R84
  `IDLE`).
- Prova no ar: núcleo 200 e `/api/sac/chat` 200. As 49 conversas lidas eram de outros dias, logo 0 vinculadas, que é o
  comportamento certo.
- **Não comprovado:** a primeira conversa do dia vinculada sai no próximo serviço.
- A tela da nuvem (`sac-list-r114.js`) não foi republicada.

**Entregas: recuperação sem NetBird.**
- `recuperar-entregas-itaim.cjs` exigia o endereço NetBird e gravava `RECOVERY_BLOCKED` mesmo com o acesso de campo
  vigente (HTTPS: túnel Cloudflare existente → gateway loopback 5196) saudável.
- Agora:
  - **sem NetBird**, vale o HTTPS se o watchdog dele é recente e saudável e a guarda da 5196 responde 404. Se não
    estiver, roda o `recover-field-https.cjs` existente e confere de novo; só então bloqueia;
  - **com NetBird**, nada mudou.
- Backup `.antes-netbird`. Prova real: `HEALTHY`, nada reiniciado, NetBird ausente.
- Nenhuma regra de gateway ou túnel foi afrouxada. Nenhuma infraestrutura nova ou paga.

**`permission denied for table outbox`: causa achada, correção preparada, não aplicada.**
- Identidade: o runtime crítico do Itaim conecta como `deliveryos_itaim_critical` (pgpass próprio) no banco
  `deliveryos_itaim_operacional_stage`.
- O papel só lê `identity.*` e `platform.schema_migration`. `platform.outbox` tem ACL vazia (dono `deliveryos_owner`).
- O `/ready` do crítico chama `pendingCount()` (`SELECT count(*) … WHERE state='pending'`): 1.492 negações desde 04/12,
  uma a cada 2 min.
- Concessão mínima preparada: `GRANT SELECT (state) ON platform.outbox TO deliveryos_itaim_critical`. É uma coluna, sem
  payload e sem escrita, e a transação aborta se sair disso.
- Verificador como o próprio crítico: hoje dá **vermelho** (controle medido).
- **Falta:** a senha do dono, que não está acessível a esta execução e não foi procurada. Ação humana:
  `claude-0612/infra/Conceder leitura minima da outbox.cmd`.

**Q-037: respondida pela operação.**
- O Pronto já tem evento humano real: o clique de Pronto no Gestor (`READY_TO_PICKUP` em 233 de 240 pedidos do leitor
  local). O Pronto da 5397 é esse mesmo clique (`authorized-ready-2202.cjs`).
- O DeliveryOS lê, não duplica. O gesto R84 fica opcional.
- Nada vira pronto por tempo, por comanda fechada ou por motoboy na loja.
- O aviso de sacolas tem momento (o mesmo Pronto, ou o gesto antes, durante ou depois da expedição), mas não tem
  quantidade conferida fisicamente. Isso virou uma decisão objetiva, **Q-038** (`PAUSE`), com a recomendação mais
  simples.
- **Alternativa recusada:** inventar uma confirmação física, ou marcar pronto por previsão.

**Agendado, não visto nesta escrita:** a instalação do Salão às 05h20–05h35 SP (`janela-salao-0712.v2`, pid 20876, com
o laboratório PASSOU 4 → 0 e todas as condições).

## D114 — 2026-12-07 — Pacote de uso da equipe: acessos reais, chave automática alinhada à Q-037/Q-038, portão de contas

Pedido do César (07/12, madrugada): um pacote único para pôr a equipe a usar o ecossistema — perfis, links, equipamentos,
automações, pendências, manual em PDF e um arquivo privado de acessos. Sem funcionalidade nova.

**Entregue.**
- Manual sem segredo: `labs/copiloto-itaim-nuvem/manual/` (`gerar-manual.mjs` → HTML e PDF; `status.json` traz só datas e
  o resultado do Salão).
- Arquivo privado de acessos: gerado no computador do César, em `%LOCALAPPDATA%\TATA\EstacaoTataR6\` (fora do Git e do
  OneDrive). Os códigos do Entregas vieram do caixa cifrados (AES-256-GCM, chave RSA-OAEP de uso único, apagada depois);
  nenhum valor passou pela conversa nem por arquivo versionado.

**Medido antes de escrever (nada suposto).**
- Endereços públicos: 16 conferidos. Entrada, login, cadastro, recuperar senha, TV, app do motoboy, Academia, Escalas,
  Comunicados, Refeitório e TATÁ OS dão 200. `/acesso`, `/usuarios` e `/operacao-real` dão 401 sem login, como devem.
- No caixa: console Entregas 200, SAC 200, Copiloto 302 (redireciona para a tela).
- TVs: os 5 códigos do cofre passam em `GET /api/tv/quadro` (200), cada um na sua tela (Sushi 1, 2, 3, Cozinha 1,
  Motoboys). Controle: código inválido dá 401.
- Entregas 5195: os 4 perfis entram pelo mesmo `POST /api/session` da tela (operador, motoboy interno, gerente, líder).
  Controle: código inválido dá 401.
- A viagem antiga `TR-9f4bb7b8…` continua `em_rota`, com 1 entrega e `pending_sync` 0. É a única ativa.

**Achado 1: o DeliveryOS completo abre só para o César.** Na linhagem publicada, `worker-session-r101-cadeia` autoriza
`/operacao-real` só para a conta `cesar` (gerência individual). A conta Atendimento cai na tela Atendimento
(`atendimento-real-r74`); outro setor ativo cairia na página de estação.

**Achado 2: o portão inicial aceita dois e-mails.** `firebase-initial-gate-r101` admite login, cadastro e recuperação só
para o e-mail do César e o da conta Atendimento. O fluxo de aprovação existe e está vivo no D1 (gatilhos
`request_guard`, `request_review_guard`, `request_review_apply`, `request_log`: aprovar em `/usuarios` ativa a conta).
Mas nenhum outro e-mail chega a pedir acesso. As contas Salão, Sushi, Bar, Delivery coletiva, Binho e Cinthia seguem
`pending_activation`.
- Abrir o portão é decisão de acesso e muda o app publicado: **Q-039** (`PAUSE`).
- Não foi feita nenhuma ativação, nem por SQL direto. A ferramenta de ativação planejada antes não foi construída: o
  gatilho já ativa na aprovação.

**Achado 3: a chave automática contradizia a Q-037/Q-038.** O `config.json` das ações da 5397 estava com
`prontoAutomatico: true` e `avisoAutomatico: true`, ligados em 06/12 (D107). Nada disparava só porque o gatilho da tela
nunca encontra `data-completo` (D111).
- A tela, porém, agenda o aviso sozinha quando há sacolas conferidas ≥ 2. Uma aba de bancada com conferência mandaria
  aviso sem gesto, contra a resposta da Q-038.
- **Desligadas as duas chaves** (07/12 ~02h15 SP), com backup, escrita atômica e os demais campos conferidos iguais.
  Ferramenta: `claude-0612/chave-automacoes.cjs conferir|desligar|ligar|reverter`.
- O núcleo só consulta essas chaves em `automatico()`. O gesto humano (`direto`/`confirmar`) não passa por elas. Lidas a
  cada ação, sem reinício.
- **Alternativa recusada:** deixar ligadas e escrever no manual "nada sai sozinho". Seria uma garantia sustentada pela
  ausência de um atributo, não pela decisão.

**Não feito / não provado.**
- Os QR Codes não foram lidos por máquina: não há decodificador aqui, e não foi baixado nenhum pacote. Eles saem do
  mesmo gerador que o app usa na Gerência, e o link vai escrito ao lado.
- Os monitores touch não têm registro de onde estão. O manual instrui por tipo de aparelho (ligado ao caixa ou não), sem
  supor.

## D115 — 2026-12-07 — Acesso da equipe por setor no ar (Q-039); gatilho das automações escrito e não instalado

Pedido do César (07/12, a partir de `769f98a8`): corrigir o acesso da equipe (perfis Salão, Sushi, Bar, Delivery, Gerência,
Binho, Cinthia; pedido por e-mail com aprovação da Gerência; estações coletivas com acesso próprio; sem permissão
administrativa indevida), pôr as automações para funcionar pelo evento operacional mais simples, e entregar os acessos por
setor num arquivo privado.

**Q-039 respondida e publicada: revisão 07/12-o, versão `cc7656bc` (rollback `82bbdc23`, a n).**
- Uma camada na frente da n (`servidor/acesso-setores-o.mjs`). César e Atendimento seguem para a n sem mudança.
- Login, primeiro acesso e recuperação aceitam qualquer e-mail. Ficam as travas do portão: mesma origem, formulário,
  12 tentativas por IP a cada 5 min na mesma tabela, corpo ≤ 4 KB. A identidade exige e-mail confirmado no Firebase.
- Sem conta ativa, a pessoa só vê `/acesso` e pede um perfil. Só o César aprova. Isso vem dos gatilhos do D1
  (`request_guard`, `request_review_guard`, `request_review_apply`), lidos do banco publicado antes de escrever.
  Regras: um e-mail por perfil, perfil ocupado não se pede, gerência coletiva bloqueada.
- Conta ativa lê a operação real (`somente_leitura`, sem autoridade operacional), com o menu do setor. Gerência individual
  (Binho, Cinthia) vê também a Gestão: histórico de desempenho e ações do dia. Delivery vê as ações do dia. A leitura
  reusa o mesmo código da n (`createFinalCandidate`), sem dado de cliente no contrato.
- Continuam só do César, na n, onde outra identidade é anônima (401): canal de ações (Pronto/aviso), links das TVs,
  `/usuarios`, bancada, Pronto por voz, ingestão.
- **Sessão das estações coletivas** (`servidor/sessoes-equipe-o.mjs`). O registro da n só renovava a sessão do César;
  as outras caíam em até 1 h, e um monitor do Salão pediria login a cada hora. Na camada o, conta ativa de setor e
  gerência individual passam a ter a mesma sessão de 7 dias, renovável. O César fica de fora dessa variante: a sessão
  dele continua na n. Aprovar ou bloquear derruba a sessão antiga (`session_version`).
- A estação abre pelo link do setor. Não foi publicada outra versão só para mudar a tela de entrada.
- Prova antes:
  - `qa/acesso-setores-o.test.mjs`: 93/93, com o cadastro real e um D1 em memória que reproduz os gatilhos;
    14 mutantes vermelhos e 2 equivalentes declarados (a segunda trava é real: cadastro r101 e CHECK do D1);
  - `qa/sessoes-equipe-o.test.mjs`: 14/14 em SQLite real; o controle é o registro da n, que não dá 7 dias ao Salão;
  - ensaio do publicador com as 21 suítes verdes no pacote real.
- Prova depois (recibo `RECIBO_REVISAO_0712_O.json`, 16 conferências):
  - cinco rotas originais iguais; TVs 5/5 na sua tela; Gerência das TVs 401/403; ações e histórico 401/403;
  - Estação R6 íntegra (503 `SOURCE_UNAVAILABLE` sem leitura, como esperado de madrugada);
  - portão: um endereço reservado `.invalid` chega ao Firebase (200, nenhuma conta, nenhum envio); outra origem 403;
    `/usuarios` 401 e canal de ações 401 para anônimo; linhagem registrada.
- Junto foi para a nuvem a lista do SAC da D113 (`surfaces/sac-list-r114.js`, pedido pelo id do Gestor), que já estava no
  caixa. Testada no pacote: SAC 17/17 e 43/43.
- Nenhum e-mail foi inventado e nenhuma conta foi ativada. As seis contas seguem `pending_activation` até a pessoa (ou o
  setor) pedir e o César aprovar.

**Automações: gatilho pelo evento do Gestor escrito; teste disparado no caixa com resultado NÃO lido; NÃO instalado.**
- `automacoes-0712/gatilho-gestor-itaim.cjs`:
  - Pronto = o Pronto que a equipe já dá no Gestor (READY_TO_PICKUP), só registrado no livro e nunca repetido;
  - aviso = no mesmo Pronto, se o motor de sacolas publicou quantidade exata de 2 a 9 para aquele pedido, pelo
    `automatico()` do núcleo, marcado como `PREVISTA_EXATA`, nunca como conferida;
  - leitura velha, "mínimo", pedido antigo, cancelado ou de uma sacola não disparam.
- `instalar-gatilho.cjs`:
  - `testar` roda E1–E12 sobre cópias corrigidas do núcleo, com controle vermelho no núcleo instalado;
  - `aplicar` só roda na janela da loja fechada, faz backup, religa as duas chaves, reinicia pelo caminho oficial e
    confere a saúde, revertendo sozinho;
  - `reverter`.
- **Não instalado.** O teste foi disparado no caixa, e o caixa saiu do ar por volta das 04h03 SP, antes de o
  resultado ser lido: o Desktop Commander deu offline e o app dos motoboys 503. Às 05h00 a janela fechou. As chaves seguem
  desligadas, o gesto humano vale. Próxima janela: 07/12, 23h30.

**Salão:** instalação programada no caixa para 05h20–05h35. Com o caixa fora do ar, o resultado **não foi observado**.

**Arquivo privado por setor:** `manual/gerar-acessos-privados.mjs` (sem segredo; lê o cofre e nunca imprime valor) gera
`ACESSOS_PRIVADOS_TATA_ITAIM.pdf` no cofre do César: link, usuário, como entrar e o que pode, um setor por página. Os
códigos do Entregas vieram do PDF privado anterior, porque o caixa estava fora do ar. A lista de contas veio do D1. As
entradas temporárias foram apagadas.

**Alternativa recusada:** ampliar o `authorize` da n para os setores. A mesma função abre o canal de ações e os links das
TVs, então daria poder do dono a todos.

## D116 — 2026-12-07 — Reboot do caixa: 5298 religada (recibo da Q-031); gatilho e Salão agendados para a noite, não feitos

O caixa ficou desligado de cerca de 04h03 a 10h38 SP de 07/12. Isso tirou do ar as janelas da madrugada (gatilho até 05h00,
Salão 05h20–05h35) e todas as vigias noturnas.

**5298 (leitura do Gestor que alimenta o Copiloto e a 5397): reproduzido, corrigido, observado.**
- Sintoma: `ECONNREFUSED` no expediente. As duas recuperações que já existem tentaram 12 vezes, até o limite do dia:
  `vigia-robo` → `reader-5298-recovery` 6/6, e `acordar-5298` 6/6. O `estado-5298.json` não mudou, porque o processo
  morria antes de gravar.
- Causa provada (`conferir-5298.cjs`): a conferência de partida do `servir-5298.cjs` recusa 2 arquivos de 24, os dois da
  Academia de sacolas (`embalagem-academia.js` e `.json`), trocados em 06/12 08h19Z pela instalação aprovada da Q-031.
  O recibo `instalacao.json` ficou com os SHAs anteriores, iguais aos do `q031-rollback/manifesto.json`. A 5298 em memória
  continuou servindo até o reboot.
- Correção (`religar-5298.cjs`), só se valessem as três condições:
  - os dois arquivos atuais são byte a byte os do estágio da Q-031;
  - o recibo tem os SHAs de antes da Q-031;
  - nenhuma outra divergência.
  Antes de mexer, cópia do recibo. Escrita atômica, com a marca `ajuste_q031`. Depois o lançador existente sem extração e
  espera de 200. Se não subir, o recibo antigo volta.
- Resultado: `servindo` às 15h39Z (12h39 SP). As recuperações automáticas voltam a funcionar em qualquer reboot futuro.
- O histórico do Teknisa (`atualizar-historico.ps1`) não rodou: no expediente, só o servidor.

**Gatilho das automações: AGENDADO para 07/12 ≥23h35, NÃO instalado.**
- `TESTE_GATILHO.json` APROVADO (05h45Z), base conferida às 12h42: núcleo, http e gatilho com os mesmos SHAs. As chaves
  seguem desligadas.
- Achado que impediria a instalação: o portão "loja fechada" do `instalar-gatilho.cjs` usava "5298 parada". Desde 05/12 a
  5298 roda sem encerramento programado (`"sem_encerramento_programado"`), então o portão recusaria para sempre.
- Novo portão: janela 23h30–05h00 E núcleo parado (`/nucleo/estado` sem pedido e `aConferir` vazio). É o mesmo critério da
  janela do Salão. O resto do instalador não mudou.
- Cópia no caixa idêntica à do repositório: SHA `b2128fcc…`; o anterior, `073fb1da…`, fica em `.antes-portao-0712`.
- O `noite-0712.cjs` (oculto, lançado por `.vbs`) roda `aplicar` a partir de 23h35. Com `LOJA_EM_MOVIMENTO`, tenta de novo
  a cada 10 min até 04h30. Qualquer outro erro: para e registra em `RESULTADO_GATILHO_NOITE.json`.

**Salão: AGENDADO para 08/12 05h20–05h35, NÃO instalado.**
- `janela-salao-0812.cjs` (SHA `d593d392…`) é a v2 com a data trocada e sem laboratório novo.
- O laboratório de 06/12 23h45 PASSOU: original rasgou 4 vezes, estável 0. O módulo tem o mesmo SHA (`6b3ae6e0…`), e o
  portão c confere isso.
- A segunda execução do laboratório, às 23h50, falhou (`NativeCommandError`) por correr sobre a raiz da primeira. Ela não
  sobrescreveu o `RESULTADO_LAB_ESTAVEL.json`.
- `--diagnostico` às 12h41: `base_ok` true; Delivery RUNNING com 0 falhas; Salão fresco; ponte 10/10 aceita.
- Portões, backup, medição e reversão são os da v2.

**Ficha:** a vigia (`aguardar-ficha.cjs`) só age até 09h45. O mesmo `noite-0712.cjs` a relança às 00h05 de 08/12 a 14/12.
Antes, apaga a trava só se ela for anterior ao boot.

**Limite declarado:** se o caixa desligar de novo, o `noite-0712.cjs` morre com ele. Não foi posto na inicialização do
Windows, para não criar uma configuração permanente nova.

**Alternativa recusada:** relaxar a conferência de partida da 5298. Ela pegou exatamente a deriva que devia pegar.

## D117 — 2026-12-07 — Supervisor permanente do caixa, instalação que atualiza a conferência, aviso de sacolas pelas contas da equipe (revisão p)

Pedido do César (07/12, a partir de `2fde6208`, "MISSÃO FINAL"): recuperação automática definitiva no Windows pelo
Agendador existente, sem processos temporários; instalação que atualiza a conferência de partida sem desligar guarda;
instalações nas janelas programadas sem laboratório novo; cada setor fazendo o próprio trabalho sem a conta pessoal do
César, com aprovação da Gerência e permissão individual; manual e arquivo privado atualizados.

**Recuperação: supervisor permanente registrado e OBSERVADO rodando (07/12 13h49).**
- Tarefa `DeliveryOS-Itaim-Supervisor` (oculta: `wscript //B` → `supervisor-itaim.vbs` → `node supervisor-itaim.cjs`),
  no logon e a cada 5 minutos. Passada sem memória: estado em `supervisor\estado.json`, log em `supervisor.log`.
- Confere sete componentes: por porta a vigia do robô do Gestor (5395), o núcleo (5397), o leitor 5298, o Entregas
  (5195) e o gateway HTTPS (5196); por frescor a ponte e o leitor do Salão. Religa **pelos caminhos que já existiam**
  (a vigia de inicialização, que religa 5397 e 5298; as tarefas de recuperação do Entregas, do gateway, da ponte e do
  Salão), com os limites de tentativa deles. Não cria processo duplicado: só religa o que está fora.
- Em toda passada confere a partida da 5298 contra `instalacao.json`: a deriva que derrubou o caixa em 07/12 (D116)
  passa a aparecer no mesmo dia, não no reboot seguinte.
- Assume as janelas que eram de processos temporários: gatilho (23h35–04h30, `instalar-gatilho.cjs aplicar`, 3 falhas
  = espera a noite seguinte), Salão (lança `janela-salao-auto.cjs` entre 05h00 e 05h30; instala só 05h20–05h35 com os
  portões da v2; trava e resultado próprios) e ficha (00h05–09h30). O `noite-0712.cjs` e as vigias temporárias foram
  aposentados (`aposentar-temporarios.cjs`); nada na inicialização aponta para eles.
- Prova: `qa/supervisor-itaim.test.mjs` 40/40. Não houve reboot para testar (expediente).

**Integridade das instalações: o instalador atualiza a conferência no mesmo passo.**
- `caixa-supervisor/manifesto-partida.cjs` `escrever(destino, buf, origem)`: grava o arquivo e a linha dele no
  `instalacao.json` de forma atômica, com cópia em `claude-0612\manifestos-backup`, e confere depois. A guarda de partida
  da 5298 não foi relaxada.
- O instalador da Q-031 (`sacolas-q031/instalar-q031-caixa.cjs`, caixa = repositório `89cb43ea…`) passou a gravar por
  ele na instalação e na reversão. O modelo segue testável sem o caixa (`Q031_TESTE_D`).

**Aviso de sacolas pelas contas da equipe: revisão 07/12-p no ar, `a61f2e40` (rollback `cc7656bc`, a o).**
- `servidor/acoes-setores-p.mjs`, camada na frente da o: só os quatro caminhos `/api/actions/*`. Conta Delivery ativa e
  gerência individual (Binho, Cinthia) recebem o canal **só com AVISO**: confirmar e consultar conferem o tipo gravado; o
  autor (`por`) vai no registro. César, Atendimento e quem não é elegível seguem para a o sem mudança.
- **O Pronto continua no Gestor, sem ação duplicada:** sem PRONTO na capacidade, o adaptador responde 422 "nesta conta o
  Pronto é dado no Gestor" e a tela diz isso. O aviso pela conta da equipe é o gesto humano "Conferi N sacolas"; a
  previsão exata do motor nunca vira conferida.
- Mesma chave de ligação (`APP_R84_ENABLE`), mesmo armazenamento, nenhum segredo, tabela ou binding novo.
- Prova antes: `qa/acoes-setores-p.test.mjs` 38/38, 14/14 mutantes vermelhos (um cego achado e apertado: a tela exige
  "Gestor" no motivo e nenhuma escrita). Prova depois: `RECIBO_REVISAO_0712_P.json`, 16 conferências, incluindo cinco
  rotas originais iguais, TVs na sua praça, estação R6 íntegra e portão com `/usuarios` e ações 401 para anônimo.
- Impressões são do navegador e funcionam em qualquer conta ativa; Salão, Sushi e Bar não têm ação no iFood.

**Acessos: os da revisão o preservados; manual e arquivo privado regenerados (14h06).**
- Contas no D1 às 14h10: César e Atendimento ativas; Salão, Sushi, Bar, Delivery, Binho e Cinthia
  `pending_activation`; Gerência coletiva bloqueada. Nenhum e-mail inventado, nenhuma conta ativada por mim.
- `ACESSOS_PRIVADOS_TATA_ITAIM.pdf` e `MANUAL_OPERACIONAL_TATA_ITAIM.pdf` no cofre local
  (`%LOCALAPPDATA%\TATA\EstacaoTataR6`). Os códigos dos perfis da 5195 vieram cifrados (RSA-OAEP + AES-GCM);
  envelope, chave de transporte e entradas temporárias apagados.
- **Incidente declarado:** ao abrir o envelope, o resumo que eu imprimi não reconheceu o formato `users` e mostrou os
  quatro códigos dos perfis da 5195 na saída da sessão (arquivo local da sessão neste computador; nada em área
  pública). A 5195 só escuta em 127.0.0.1 do caixa. Trocar esses quatro códigos fica como ação recomendada.

**Não observado (agendado, não feito):** gatilho a partir de 07/12 23h35; Salão em 08/12 05h20–05h35; ficha presa à
viagem humana TR-9f4bb7b8; primeiro aviso real por conta de equipe.

**Limites declarados:** se o caixa desligar no meio da medição do Salão, a instalação fica e a reversão automática por
piora não acontece. Alertas do supervisor ficam só no `estado.json` (nenhum envio).

**Alternativas recusadas:** pôr o `noite-0712.cjs` na inicialização (seria mais um temporário permanente); desligar ou
afrouxar a conferência de partida; dar PRONTO às contas da equipe (duplicaria o Pronto do Gestor).

## D118 — 2026-12-07 — Troca dos quatro códigos do Entregas, guarda contra imprimir segredo, retomada de instalação interrompida, avisos de falha crítica

Pedido do César (07/12, à tarde): trocar já os quatro códigos do Entregas (Atendimento, Filho, Gerente, Líder),
invalidar os anteriores, preservar as permissões, atualizar o arquivo privado sem exibir os códigos; corrigir o
mecanismo que deixou as credenciais aparecerem; supervisor que retoma instalação interrompida por desligamento, com
conferência e rollback; avisos de falha crítica persistente à Gerência sem repetição; manual e acessos definitivos.

**Incidente (07/12 ~14h).** Um resumo ad hoc meu, ao conferir o `console-operacional.json` da 5195, imprimiu os quatro
códigos na conversa. Não foram para Git, log do caixa nem PDF público. Causa: o resumo escolhia o que **esconder**
(lista de chaves proibidas); um formato que ele não conhecia passou inteiro.

**Mecanismo corrigido: `labs/copiloto-itaim-nuvem/cofre/cofre-seguro.cjs`.**
- Inverte a regra: o resumo só mostra o que está numa lista **permitida** de chaves (`actor_id`, `role`, `label`,
  `username`, …) e com forma humana (palavra minúscula ou nome próprio); todo o resto vira `<tipo lenN>`.
- `dizer()` recusa (`COFRE_RECUSA_IMPRIMIR_SEGREDO`) qualquer saída que contenha um segredo conhecido.
- Transporte selado (RSA-OAEP sha256 + AES-256-GCM); `abrirParaCofre` grava no cofre e apaga envelope e chave.
- Prova: `qa/cofre-seguro.test.mjs` **15/15**, com controle vermelho (o resumo de 07/12 vaza no formato que vazou) e
  **6/6 mutantes vermelhos**.

**Troca feita e conferida no caixa (07/12 15h31 SP): `TROCADO`.**
- `entregas-5195/trocar-codigos-5195.cjs`: gera códigos novos do mesmo tamanho, nunca iguais aos anteriores; troca
  só os quatro valores (confere que o resto do arquivo não muda); grava atômico com cópia; religa a 5195 pelo caminho
  oficial (`abrir-entregas-itaim.cjs --verificar`) só depois de conferir que o processo na porta é o servidor do
  Entregas; atualiza o código do Filho no app só se era igual ao antigo; esvazia `CODIGOS_PERFIS_ITAIM.txt`.
- Conferência por HTTP real: **novos 4/4** dão o ator certo (papéis iguais aos de antes); **antigos 4/4** sem ator.
  Em falha, restaurava os três arquivos e religava (`REVERTIDO`); não foi preciso.
- Os códigos novos saíram do caixa só num envelope selado, aberto direto no cofre DPAPI deste computador
  (`entregas-5195.dpapi.json`). Recibo sem segredo em `RECIBO_TROCA_CODIGOS_5195.json`. Nenhum código na conversa,
  em log ou no Git. `gerar-acessos-privados.mjs` lê os códigos só do DPAPI e imprime por `dizer()`.
- Consequência humana: consoles abertos e o app do Filho precisam de **Sair** e entrar com o código novo.

**Retomada de instalação interrompida (supervisor `13bf6cf2`, janela `63df0f60`, no caixa 07/12 15h42).**
- Gatilho: marca `gatilho-0712\EM_CURSO.json` antes de aplicar. Na passada seguinte a um desligamento, lê as linhas do
  instalador desde a marca: `saude ok` → só registra `INSTALADO_E_SAUDAVEL`; `revertido_por_saude` → registra;
  qualquer passo no meio → `instalar-gatilho.cjs reverter` e confere saída 0, gatilho ausente e SHA-256 de núcleo e
  http iguais aos do backup; se não conferir, `REVERSAO_NAO_CONFERIDA` (crítico).
- Salão: `janela-salao-auto.cjs` grava a fase (`instalando`, `medindo`) em `JANELA_SALAO_EM_CURSO.json`; o
  supervisor lança `--retomar` (oculto). Instalado e íntegro (SHA novos + backup) → retoma a medição e a regra de
  desfazer; original → `NAO_INSTALADO`; outro estado → `--desfazer` e confere a base; sem voltar → `ERRO`.
  Fecha o limite declarado no D117.
- Prova: `qa/supervisor-itaim.test.mjs` **56/56** (8 mutantes vermelhos); ensaio do `--retomar` com instalador falso,
  5 caminhos `PASSOU`; no caixa, `--retomar` sem nada em curso sai limpo. Desligamento real: **não testado**.

**Falha crítica persistente.** Crítico = componente sem voltar depois de 12 tentativas ou 30 min fora, partida
divergente, reversão não conferida, Salão em erro, ou 3 erros seguidos do supervisor (5298 fora do horário não conta).
`supervisor\avisos-gerencia.json`: `FALHA` uma vez por ocorrência, `AINDA_EM_FALHA` no máximo a cada 24 h,
`NORMALIZADO` uma vez. Observado no caixa às 15h45: arquivo criado, nenhum aviso (8/8 componentes ok).
**Entrega à Gerência não ligada:** nenhum canal existente chega à Gerência sem criar funcionalidade nova (sem e-mail
ou WhatsApp configurado no caixa; a nuvem não tem rota de alerta). Fica para o César escolher o canal.

**Acessos por setor (conferidos 07/12 15h50):** D1 `atendimento` e `cesar` ativas; `salao`, `sushi`, `bar`,
`delivery`, `binho`, `cinthia` em `pending_activation` sem pedido; `gerencia` bloqueada. App 200, `/usuarios` 401,
`/api/operacao-real` 401 sem login, rider-mobile 200. Entregas: quatro perfis com código novo.

**Não observado (agendado, não feito):** gatilho a partir de 07/12 23h35; Salão em 08/12 05h20–05h35; ficha presa
à viagem humana TR-9f4bb7b8; entrega de aviso à Gerência.

**Alternativas recusadas:** mostrar os códigos ao César na conversa (é o vazamento de novo); trocar só os vazados de
uma vez sem conferir os antigos (troca sem prova); mandar aviso por e-mail inventado ou por canal novo.

## D119 — 2026-12-07 — Saúde do caixa na Gestão (revisão q), avisos com impacto, e-mail indisponível pelos mecanismos existentes

Pedido do César (07/12, fim da tarde): avisos de falha crítica persistente pelo e-mail da Gerência e pelos mecanismos
existentes; estado de saúde discreto na Gerência do app; aviso só com impacto operacional (leitor indisponível, perda
prolongada de comunicação, automações indisponíveis, falha no app dos motoboys, recuperação malsucedida), com problema,
horário, impacto, tentativa e situação, e aviso de restabelecimento; nada por oscilação; sem infraestrutura paga nem
serviço externo novo; se o e-mail não existir pelos mecanismos atuais, fica o indicador.

**E-mail: indisponível pelos mecanismos existentes.** Nenhum código do sistema envia e-mail (sem SMTP, sem binding de
envio no Worker, sem serviço de mensagens); o único e-mail que sai é o do Firebase (confirmação e senha), que não leva
texto livre. Criar envio seria serviço novo. Decisão do próprio pedido: fica o indicador na Gestão.

**Indicador na Gestão — revisão 07/12-q `7fdf5085` no ar (rollback `a61f2e40`, a p), 07/12 17h59.**
- `servidor/saude-caixa-q.mjs`, camada na frente da p. `POST /api/caixa-saude/ingest`: retrato assinado com a MESMA
  chave Ed25519 da ponte (`READER_BRIDGE_PUBLIC_KEY`), envelope fechado, emitido há ≤ 2 min, sequência estritamente
  crescente; guarda só o último no D1 (`caixa_saude_q`, criada no primeiro retrato). `GET /api/gerencia/saude-caixa`:
  dono pela porta do canal de ações da o (como as TVs) ou gerência individual ativa; 401 anônimo, 403 outro site.
  Sem notícia por 15 min → `SEM_NOTICIA`: a perda de comunicação é decidida na nuvem.
- `assets/surfaces/saude-caixa.js`: no topo da Gestão, "Caixa: tudo funcionando · conferido às …"; com problema,
  problema, desde, impacto, recuperação e situação; "Caixa sem comunicação" quando a nuvem não recebe. Some quando volta.
- Publicação pelo roteiro da p (trava, cabeça = no ar, servidor/assets conferidos, 24 suítes no pacote, smoke, TV,
  estação, portão, linhagem). Prova: `qa/saude-caixa-q.test.mjs` **33/33**, **15 mutantes vermelhos**.
- **Ponta a ponta observada:** passada do supervisor às 18h02 → nuvem 200 → linha no D1 com 8 componentes, 0 problemas.
  A tela logada da Gestão **não foi vista** por mim (sem credencial de gerência); coberta pelo teste do cartão real.

**Supervisor `ecca9f65` no caixa (07/12 18h01, backup `.antes-d119`).**
- `criticosDe`: só falha com impacto, por categoria — leitor (5298 no horário da loja, Salão, Delivery), comunicação
  (ponte), automações (5397, vigia do robô), motoboys (5195, 5196), recuperação (partida divergente, reversão do gatilho
  não conferida, Salão em erro, supervisor falhando). Cada uma com problema, desde, impacto, tentativa e situação.
- Oscilação não avisa: crítico só com 30 min fora ou as 12 tentativas do dia esgotadas (regra do D118, mantida).
  `FALHA` uma vez, `AINDA_EM_FALHA` no máximo a cada 24 h, `NORMALIZADO` uma vez.
- Retrato assinado a cada passada (`loadKey` da ponte, DPAPI do usuário do caixa); falha no envio nunca derruba a passada.
- Prova: `qa/supervisor-itaim.test.mjs` **65/65** (Q1–Q9, inclusive assinatura do supervisor conferida pela camada real
  da nuvem); mutantes **13/13** vermelhos.

**Não observado (agendado, não feito):** gatilho a partir de 07/12 23h35; Salão em 08/12 05h20–05h35; um aviso real
de falha; a linha da Gestão vista numa sessão de gerência.

**Alternativas recusadas:** enviar e-mail pelo conector Gmail desta sessão (não é mecanismo do sistema e pararia com a
sessão); serviço de e-mail transacional (serviço externo novo); avisar a cada passada fora (oscilação).

### D120 — Central de acompanhamento, termo do GPS e kit único do banco (07/12/2026, 21h SP)

**Central (preparada em `780ca524`):**
- Módulo `central-mapa` em cima do motor de rotas instalado, pelos custos do `LocalRoadNetwork`, sem motor novo.
- Sinal ao vivo, atrasado ou perdido, sem confundir lacuna de sinal com parada.
- Referências por recorte só com 5 ou mais viagens; depois da viagem, só indicadores sem coordenada.
- Instalação marcada para a janela de 07/12, 23h10–23h33 (`noite-central.cjs compilar` + `instalar-central-5195.cjs
  instalar`), junto com a troca dos quatro códigos (D118, envelope selado até o cofre).

O resultado da noite entra abaixo, quando observado.

**Termo:** `docs/entregas/pilot/termo-localizacao-itaim-v1.json`, preenchido com os dados que o César informou em 07/12:
- razão social, CNPJ candidato da matriz e endereço;
- canal (11) 3078-2006, atendido pela Gerência do Itaim;
- retenção de 24 h para o detalhado e 90 dias para os eventos.

Validado pelas regras do próprio produto (`term.ts`): só `effective_date` e `approved` ficam pendentes. O termo segue
**não publicável** até o César confirmar matriz ou filial, o atendimento do canal, os 90 dias e a vigência (`Q-040`
atualizada).

O `event_log` é append-only, e nenhum código apaga evento aos 90 dias (Q-015). O texto diz 90 dias porque essa foi a
decisão do César, e a pendência ficou registrada no próprio arquivo. O evento de GPS não guarda posição (0013), mas
guarda a viagem, o aparelho e o horário.

**Banco: achado medido como o próprio crítico, sem a senha do dono.**
- `deliveryos_itaim_critical` só lê `identity.*` e `platform.schema_migration`.
- Não tem `INSERT` nem `SELECT` em `platform.event_log`, nem na outbox. O GPS canônico nunca teria gravado no Itaim,
  com ou sem a 0013.
- O dono é superusuário.
- O ledger tem 0001–0012 com os mesmos checksums da pasta oficial, e a 0013 do caixa tem `6e089691399c0b92`.

**Kit único** (`labs/copiloto-itaim-nuvem/entregas-5195/central/retencao-0013/`, copiado ao caixa e conferido por SHA
em LF). É um `.cmd` e uma senha, nesta ordem:
1. Conferência do banco.
2. Backup `pg_dump`, lido de volta, numa pasta só do usuário.
3. 0013 pelo `migrate.js` oficial, com `lock_timeout` de 15 s.
4. Ao crítico, o bloco CRÍTICO de `deploy/sql/papeis_minimos.sql`. Ele já inclui a leitura da outbox preparada no D118,
   e o `.cmd` separado da outbox deixa de ser necessário. O crítico também passa a gravar o detalhe e a ler só pela
   visão de 24 h.
5. Papel `deliveryos_itaim_gps_retencao`, com o mínimo para limpar. A senha é gerada no processo, vai ao banco como
   verificador SCRAM e fica só num arquivo de credencial com acesso restrito ao usuário.
6. Prova na mesma transação.
7. Tarefa oculta `DeliveryOS-Itaim-GPS-Retencao`, que roda a cada 5 s o `sweepGpsDetails` do código instalado.
8. Prova sem a senha do dono.

A reversão recusa com o GPS da 5195 ligado, e também com ponto guardado, a menos que se use `--apagar-pontos`.

**Limpeza parada ⇒ GPS não grava.** Já é a regra do gravador instalado: batida de no máximo 30 s
(`pg-repositories.js`). O ensaio do kit testa isso: o portão tem de estar fechado depois de 40 s sem limpeza.

**Alternativas recusadas:**
- Ligar o `async-runtime` inteiro: ele também drena a outbox para consumidores, o que nunca foi aprovado no Itaim.
  Seria uma frente nova.
- Reusar o papel `deliveryos_async`: traria poderes sobre a outbox que a limpeza não precisa.
- Reescrever a 0013 sem o cabeçalho "candidato": mudaria o checksum, e o preflight do crítico acusaria divergência.

**Não observado:**
- o kit contra o banco instalado, que depende da senha do César;
- o ensaio em cluster descartável, marcado para 08/12, 04h36;
- a 5195 com o GPS ligado;
- o aceite do motoboy;
- o GPS no aparelho físico.

### D121 — Execução imediata da MISSÃO FINAL no caixa (07/12/2026, a partir de 21h26 SP)

**Autorização.** O César mandou executar já tudo que estava em janela ("execução imediata de todas as pendências...
sem interromper o Teknisa, perder pedidos ou comprometer viagens em andamento"). Por isso só saiu o **relógio** de cada
instalador, com a opção explícita `--autorizado-agora`, registrada no log de cada um. Os portões de estado real ficaram:
- núcleo 5397 sem pedido e sem nada a conferir;
- na 5195, nenhuma viagem aberta e `pending_sync` 0, lidos pelos dois perfis do instalador da ficha;
- base conferida por SHA, backup, saúde e reversão automática.

Cópias no caixa e no repositório conferidas byte a byte em LF.

**Kit 0013: ensaio feito em cluster descartável** (porta 55499, restaurado do backup de 04/12), 00h29–00h31Z.
- **14/14 passos ok**:
  - conferir, backup lido de volta e 0013 pelo `migrate.js` oficial;
  - aplicar de novo sem efeito (idempotente);
  - prova como cleanup e como crítico: o crítico lê a visão, conta a outbox e vê a saúde; não lê o detalhe cru, não
    altera fato e não apaga detalhe;
  - portão aberto com a limpeza viva e **fechado depois de 40 s sem limpeza**;
  - reverter, conferir de volta (ledger 12) e a leitura mínima da outbox fica.
- Senha nunca no texto; cluster apagado.
- O portão do kit perdeu o relógio (fica núcleo parado e a janela do Salão). A aplicação no banco instalado segue sendo
  o ato do César com a senha do dono (`Q-041`).

**Gatilho das automações: instalado e saudável às 00h31Z.**
- Instalador oficial: teste APROVADO com os mesmos SHA, backup, cópia e as duas chaves ligadas.
- Reinício oficial da 5397: 11 s, com r84 `CONNECTED/IDLE` antes e depois.
- `GATILHO_saude ok`: vínculo, Pronto e aviso automáticos efetivos e o gatilho contando ciclos.
- Ao vivo às 01h06Z: **139 ciclos e 18 Prontos registrados**. Nenhum aviso agendado, porque os 18 estavam
  `sem_previsao_exata`; a regra só avisa com previsão exata.

**Correção do leitor do Salão: instalada e medida.**
- Portões verdes: laboratório PASSOU, núcleo parado, base ORIGINAL por SHA, Delivery, Salão e ponte saudáveis, e backup
  conferido.
- O instalador rodou as capturas novas uma vez (r76e e r77d ok); a ponte passou a usá-las a partir de 00h35Z.
- **`INSTALADO_E_MEDIDO`** em 31 ciclos: aceitos 1,000, Delivery 1,000, Salão 1,000, zero erros, p95 7,7 s. Linha de base
  das 2 h anteriores: 0,997, 0,997 e 0,987, com 1 `LOCAL_FAILURE`.

**Achado (pré-existente, corrigido só no estado, não no código).** `janela-salao-auto.cjs` faz `return medirAte(...)` sem
`await` dentro do `try`. O `finally` registra "fim" e apaga a trava enquanto a medição continua. O supervisor veria a janela
"morta" com a fase gravada e lançaria uma retomada em duplicidade. A trava foi devolvida ao pid vivo, e não houve retomada.
A correção do código (`return await`) fica registrada, sem nova frente.

**Central e troca dos códigos.** Às 21h26 havia **1 viagem do Filho em rota**. Reiniciar a 5195 e trocar os códigos no meio
dela comprometeria a viagem, porque a troca desloga o motoboy. A vigia `vigia-5195-agora.cjs` espera:
- nenhuma viagem aberta e o núcleo parado;
- compila e confere o SHA testado (ok às 00h34Z);
- instala a central;
- confere de novo e troca os 4 códigos, com o envelope selado.

Nunca encerra viagem.
Às 01h19Z (22h19 SP) a viagem seguia `em_rota`, sem `pending_sync`, e a vigia seguia viva (pid 30892). O snapshot da 5195 não traz horário de saída, então não deu para dizer se a viagem está de fato na rua ou ficou aberta no app. Encerrar é da equipe, nunca da vigia.

**Termo v2** (complementa a D120, que ainda dizia "90 dias para os eventos"):
- detalhado até 24 h;
- histórico da operação sem posição, preservado e sem exclusão automática prometida;
- vigência na data efetiva da ativação;
- `retention.operational_event_days=0` trava a publicação de propósito até a política ser confirmada (`Q-040`).

**Não observado / segue com o César:**
- `Q-040` (matriz ou filial, canal, política do histórico);
- `Q-041` (o kit no banco instalado, com a senha do dono);
- 5195 com GPS ligado, aceite do motoboy e GPS no aparelho físico.

### D122 — Viagem de teste de 04/12 encerrada administrativamente; Central bloqueada por defeito do instalador e depois por caixa offline (07→08/12/2026)

**Autorização.** O César disse que a viagem do Filho `TR-9f4bb7b8…1faa58` (04/12) foi "exclusivamente um teste meu, que não
consegui finalizar devido ao problema de conexão do NetBird. Não corresponde a uma entrega real", e autorizou o encerramento
administrativo com o motivo verdadeiro, sem confirmar entrega, preservando a auditoria e fora dos indicadores.

**Encerramento (feito).** Pelo comando já existente `CloseTripManually` da 5195, com a sessão de `gerente-itaim`, uma vez:
- evento `trip_closed_manual` às 2026-12-08T02:15:48.901Z, motivo começando com "TESTE do César em 04/12 (não finalizado por
  falha de conexão do NetBird); não houve entrega real…";
- `confirms_delivery: false`: a entrega da viagem segue `em_rota`, sem confirmação inventada;
- nada apagado: o fato entra no log append-only e a linha do tempo da viagem fica inteira;
- depois: 0 viagens abertas nos dois perfis e `pending_sync` 0.

**Indicadores (feito, teste primeiro).** A Central gravaria a viagem em `central-indicadores.jsonl` no fechamento.
O teste novo reprovou antes (44/46). `central-mapa.ts` passou a pular `trip_closed_manual` cujo motivo começa com `TESTE`,
e um controle com motivo comum continua virando indicador. Agora 46/46, e o JS compilado no caixa é igual ao compilado
aqui (`48fdc134…`, `ESPERADO_JS` do `noite-central.cjs`).

**Instalação da Central (não concluída).** Tentativa às 02h16Z, logo após o encerramento:
- teste do instalador APROVADO (17 provas);
- revertida no passo `node --check`, porque o Node 24 do caixa recusa a extensão `.js.novo` (`ERR_UNKNOWN_FILE_EXTENSION`).
  Reproduzido isolado: `.js.novo` sai com status 1, o mesmo conteúdo em `.js` sai com 0;
- o desfazer funcionou: 5195 de volta ao original, health 200 com `source_mode: real`, `storage_backend: postgres` e
  `gps_production: false`.

Correção mínima: o temporário passa a ser `*.novo.js`. Aplicada no repositório e no caixa, LF sha16 `dfe0bc62e82f8a68` no
repositório; a conferência do SHA no caixa ficou por fazer.

**Bloqueio atual.** Na retomada, o CAIXA_MOOCA estava **offline no Desktop Commander** (visto pela última vez cerca de 3 h
antes), e o Foxxy online. Por isso seguem **NÃO executados**:
- a segunda tentativa da Central;
- a troca dos 4 códigos, o envelope, o cofre, os acessos privados e o manual;
- as conferências de integração, perfis e leitores.

Nada disso foi forçado nem simulado. A vigia `vigia-5195-agora.cjs` (pid 30892) já tinha sido parada.

**Retomada exata, com o caixa online e sem viagem aberta:**
1. conferir o SHA do instalador no caixa;
2. `node rodar-central.cjs` (confere 0 viagens e núcleo parado, depois `instalar --autorizado-agora`);
3. `noite-central.cjs trocar --autorizado-agora`;
4. `noite-central.cjs hex`;
5. `transporte-0712n.cjs abrir`, no Foxxy;
6. `gerar-acessos-privados.mjs`;
7. `gerar-manual.mjs`.

**Retomada às 02h02 de 08/12** (caixa de volta no Desktop Commander; a máquina estava ligada desde 07/12 às 10h38 e só a
conexão tinha caído):
- SHA do instalador na caixa igual ao do repositório.
- 2ª tentativa às 05h02Z: passou do `node --check`, mas foi revertida na prova HTTP `console com o link da central`
  (9/10 provas ok). O desfazer funcionou de novo.
  - Causa reproduzida: o servidor passa a `transformHtml` o caminho **pedido** (`/console/`, que é o que a equipe abre),
    não o arquivo resolvido, e o trecho do link só reagia a `/console/index.html`.
  - O teste do instalador não cobria isso. Ganhou a prova `link da central no caminho real /console/`, que reprovou no código
    de antes (`console:false, index:true, outra:false`).
  - Correção: só a condição do link passou a ser `/console/` ou `/console/index.html`. Texto e layout ficaram iguais.
  - O link de "Leitura de comandas" (`operatorRuntime`) tem o mesmo defeito, anterior a esta decisão; ficou intocado.
- **Central INSTALADA às 05h04Z (02h04 SP)**:
  - teste APROVADO 18/18 e provas HTTP 10/10, com o link no console e o motoboy barrado (403);
  - 0 viagens, health 200 com `source_mode: real`, `storage_backend: postgres` e `gps_production: false`.
  - Nenhum `central-indicadores.jsonl` existe na caixa: a viagem de TESTE não virou indicador.
- **Códigos TROCADOS às 05h05Z (02h05 SP)**:
  - `trocar --autorizado-agora`: novos 4/4, antigos sem ator 4/4 e o aviso no lugar do txt de códigos.
  - Envelope de 1260 bytes, sha16 `ed8cf11158b95843`. Lido em blocos de 8 hex (não pelo modo `hex`, que apagaria antes de
    conferir), conferido igual no Foxxy e aberto no cofre (`ABERTO_NO_COFRE`, chave privada apagada).
  - Depois disso, envelope, pública e saída apagados na caixa.
- **Perfis conferidos**: os hashes curtos dos 4 códigos são iguais no cofre e na caixa. Os quatro entram em `/api/snapshot`
  (200); `/api/central/mapa` dá 200 para operador, gerente e líder e 403 para o motoboy; código inválido dá 401.
- **Cofre, arquivo privado e manual**:
  - `gerar-acessos-privados.mjs` lê as contas da nuvem por `SELECT` (sem custo) direto no cofre, cifra os códigos por DPAPI
    e apaga as duas entradas em claro;
  - o PDF tem os 4 códigos e o aviso "trocados em 08/12/2026, 02h05";
  - `status.json` foi atualizado (data, troca, `central_ok`) e o manual regenerado: versão de 08/12, nenhum texto antigo.
- **Supervisor às 05h10Z**: os 8 componentes ok, sem alertas, integridade da 5298 24/24, nuvem 200, gatilho INSTALADO e
  Salão INSTALADO_E_MEDIDO.

**Achado — ficha de pedido (P5) não pode instalar como está.** À 00h05 SP o supervisor achou zero viagens e chamou
`install-order-brief-20261205.cjs --install`. O instalador recusou com `Manifest mismatch` e não mexeu em nada.
- Causa: o `console.js` de 07/12 (E10, `80646551 → 2a515ad4`) só foi registrado no grupo `files` do manifesto.
- O pacote da ficha foi montado sobre o servidor de 05/12: ele substituiria o servidor (`830c19f3` contra `e13a31e1` no
  disco) e mais 6 arquivos, apagando a Central e o que veio depois.
- A recusa protegeu a caixa. Instalar a P5 exige remontar o pacote sobre a base atual, o que é reconstrução e fica com o
  César (não feito).

**Limpeza**: 46 scripts e saídas temporárias de D121/D122 foram movidos para `central\_arquivo-d121-d122`; nenhum processo
temporário segue vivo.

### D123 — Ficha de pedido (P5) integrada ao Entregas atual, manifesto reconciliado (08/12/2026, 02h30 SP)

**Autorização.** O César autorizou atualizar o pacote P5 sobre a versão atual, nestas condições:
- preservar integralmente a Central e as melhorias posteriores;
- corrigir o link "Leitura de comandas";
- reconciliar os manifestos;
- integrar de forma incremental, com backup e rollback;
- não reabrir a Q-039.

**Reproduzido antes.** O pacote P5 (05/12, `qa.json` `STAGE_VERIFIED`) mexe em 9 arquivos.
- Nos 7 que não são o servidor, o disco é **idêntico** à base do pacote: nada mudou depois.
- O servidor de antes da Central (`7adbf554`) e o servidor P5 (`830c19f3`) diferem **só** pelos 3 trechos da P5,
  nas linhas 1271–1282 (`fc`), no JS e no TS. Não havia patch só no JS que a compilação da P5 perderia.
- O servidor no disco é **byte a byte** a base da P5 mais o patch da Central (conferido pelo próprio `patchJs`/`patchTs`).

**Integração (`entregas-5195/p5/integrar-p5.cjs`), nada reconstruído.** Servidor = servidor P5, depois o **mesmo** patch da
Central (o instalador da D120/D122 passou a exportar `patchJs`/`patchTs` sem executar nada quando importado), depois a
condição `/console/` nos dois avisos do console. Os outros 7 arquivos são os do pacote verificado.
- `tsc -p --noEmit` do projeto inteiro: 0 erros. Sintaxe do app do motoboy ok.
- E2E r2 da própria P5 (PostgreSQL descartável restaurado do backup e navegador real) contra o candidato:
  **NEEMO_SYNC_VERIFIED, 33 verificações, 0 escritas na operação**, limpeza confirmada.
  - A 1ª rodada parou em "only dispatch can list Neemo intake". Causa: o preload do teste trocava a fonte pelo caminho
    fixo do stage, e o candidato carrega o próprio módulo. É defeito do arnês, não da integração.
  - O passo `e2e` passou a gerar a cópia do preload apontada para o candidato. A lógica do teste não mudou.
- **Instalada às 05h28Z (02h28 SP).** Portões: 0 viagem, 0 pendente e núcleo parado. Antes da troca, backup dos 9 arquivos
  e do manifesto em `p5\rollback-p5`.
  - **16/16 provas**: as 10 da Central (motoboy 403, link em `/console/`), saúde real/postgres/recibos nativos/GPS
    desligado, fila de prontos do motoboy, `rider.js` com "Forma de pagamento" e "Valor a receber", snapshot ITAIM e
    marcador do autodespacho intacto.
  - O instalador antigo da P5 não pode mais agir: a 1ª asserção dele exige o servidor da base de 05/12.

**Manifesto reconciliado.** `RELEASE_COMBINED_RETENTION_20261204.json`: 48 entradas atualizadas, **só** de mudanças com
registro (E10 no `console.js`, Central e P5 no servidor, P5 nos seus arquivos); qualquer outra divergência recusaria.
- Ganhou `order_brief_20261205` (9 ativos) e `p5_registro`.
- Depois da instalação: 9 grupos e 96 entradas, **zero divergências**.

**"Leitura de comandas" — correção do relato da D122.** O link não aparece em lugar nenhum porque o módulo de acesso
individual (`/copiloto/pedidos/`, `ENTREGAS_OPERATOR_CONFIG`) não está configurado nesta instalação. Não era só o caminho.
- A condição agora vale para `/console/` e `/console/index.html`, e o mesmo para a linha "Ensaio · Copiloto".
- Nada visível muda enquanto o módulo estiver desligado. Ligar o módulo seria ativação nova (lista de pessoas, endereço
  público), fora da autorização.

**Preservado e conferido depois:**
- os 4 códigos têm os mesmos hashes curtos, os 4 perfis entram, a Central dá 403 ao motoboy e código inválido dá 401;
- GPS desligado;
- supervisor e automações (ver evidência).

**Q-039**: não reaberta. O manual mantém primeiro acesso por e-mail confirmado e aprovação pela Gerência.

### D124 — Banco do GPS (Q-041) aplicado com a credencial do dono já configurada no caixa (08/12/2026, 02h51 SP)

**Pedido.** O César rodou `Ativar banco do GPS.cmd` e o kit pediu a senha do dono, que ele não tem. Ele pediu para
verificar se havia credencial administrativa autorizada já configurada no ambiente e, se houvesse, usá-la sem expor; se
não, apontar o responsável e o procedimento de recuperação, sem redefinir senha e sem comprometer serviço.

**O que existia (só metadados).**
- O cluster `127.0.0.1:55436` (`pgdata`, PostgreSQL 16) foi criado pela preparação do laboratório
  (`tools/windows-local-lab/prepare-local.cjs`, 26/10, 18h24Z). Ela gerou a senha do `deliveryos_owner` e a guardou
  em `C:\Users\Tata\DeliveryOS-Ensaio\private-local.json` (campo `admin`, 64 hex) e no `pg-password.txt` usado no
  `initdb`. Os dois valores são iguais (comparados só como booleano).
- O inventário do caixa (`INVENTARIO_CAIXA_MOOCA_2026-11-01.md`) já declara esse dono e o meio dele
  (`local-control.cjs migrate`, `pg-backup-restore.cjs`). A D120 ("o Claude não a procura") não sabia disso.
- O `pg_hba.conf` exige `scram-sha-256` em todas as linhas. Não há `trust`, e nenhuma senha foi trocada.

**Como foi usada.**
- `entregas-5195/central/retencao-0013/kit-com-dono-do-lab.cjs` não muda o kit (SHA `14437f7c6f5f37ee` igual).
  - Exige exatamente um `private-local.json` e o formato gerado pela preparação.
  - Entrega o valor pelo stdin ao prompt oculto do kit: nunca por argumento, variável de ambiente ou tela.
- Teste `teste-kit-com-dono-do-lab.cjs`: **7/7** no Foxxy e no caixa (mesmo SHA, `ae13f2097b84c981`):
  - a senha chega e não aparece;
  - sem arquivo, formato errado, dois arquivos ou modo diferente, nada roda.
- `conferir` (só leitura) às 05h50Z: OK, ledger 12, 0013 ausente, papel da limpeza ausente.

**Aplicado às 05h51Z** (`aplicar`, portão do kit aberto: núcleo sem pedido, fora da janela do Salão):
- backup `pg_dump` verificado (88 627 bytes, sha `a6ac8e07d8d1bc49`, acesso restrito);
- 0013 pelo `migrate.js` oficial;
- concessões do bloco CRÍTICO, que incluem a contagem da outbox: o `.cmd` separado do manual §6.3 deixou de ser preciso;
- papel e pgpass da limpeza (ACL só do usuário Tata);
- tarefa oculta `DeliveryOS-Itaim-GPS-Retencao` em `Running`;
- **PRONTO**.
- `verificar`, sem a senha do dono: `ok`. Limpeza viva, ledger com a 0013, o crítico conta a outbox, lê a visão e vê a
  saúde, mas não lê o detalhe cru, não altera fato e não apaga detalhe. `gps_5195:false`.
- Nenhuma saída nem linha de `ATIVACAO_NOITE.jsonl` contém algum dos dois segredos (conferido no caixa antes de mostrar).

**Serviços preservados.**
- 5195 `200` (`real`, `postgres`, `gps_production:false`) e 5397 `200`; 5298, 5195, 5397 e 55436 escutando.
- Supervisor 8/8 sem alertas.
- Limpeza com 25 passadas e 0 falhas.

**Não feito.** O GPS da 5195 não foi ligado: falta a Q-040 (termo), o religamento com a loja parada e o aceite do motoboy.
A janela que o César abriu às 02h43 ficou no prompt; com qualquer senha errada ela só recusa. Manual regenerado (§6.3
feito; estado do GPS atualizado).

### D125 — Senha do dono do banco em cofre DPAPI; ativação do GPS preparada num ato só, com as confirmações jurídicas para o César (08/12/2026, 03h–07h SP)

**Pedido do César.**
- Concluir a última etapa do GPS.
- Proteger a senha administrativa existente com cofre DPAPI e permissões restritas, sem trocá-la, sem expô-la e sem
  perder os meios legítimos de recuperação e manutenção.
- Manter no máximo 24 h para a coordenada detalhada.
- Deixar só as confirmações jurídicas e o aceite do motoboy.
- Preservar serviços, acessos, supervisor e banco.
- Não abrir frente nova.

**Cofre do dono** (`entregas-5195/cofre-dono/`, instruções em `INSTRUCOES-COFRE-DONO.md`):
- `cofre-dono.cjs` (`dcc6584009f35083`) selou o campo do dono por DPAPI do usuário `Tata`, que roda todos os serviços
  e tarefas do DeliveryOS (os demais rodam como SISTEMA).
  - Cofre em `ROOT\cofre-dono\dono-55436.dpapi`, com ACL restrita.
  - O valor abre igual ao original (sha16 `f666d16aad60489a`), e `conferir` entra como dono.
- **Cópia de recuperação no Foxxy**: envelope RSA-3072 + AES-256-GCM de uso único (880 bytes), aberto direto no cofre
  DPAPI do César (`recuperacao-foxxy.cjs abrir`).
  - `conferir`: mesmo sha16.
  - Chave privada e envelope apagados.
- Só depois das duas cópias conferidas: `retirar-claro f666d16aad60489a`.
  - O campo do dono saiu de `private-local.json`; os outros 6 campos ficaram intactos.
  - `pg-password.txt` foi apagado e a ACL de `private-local.json` ficou restrita.
- Conferência final:
  - `cofre_abre`, `dono_entra`, `acl_cofre_restrita` e `acl_laboratorio_restrita`: verdadeiros;
  - `claro_no_laboratorio` e `pwfile_existe`: falsos.
- **Nenhuma senha foi trocada nem impressa.**
- **Quem lia o campo:** só ferramentas de manutenção e de laboratório. Cada uma lê
  `path.join(__dirname,'private-local.json')`, e só existe a cópia da raiz. Nenhum serviço em execução o lê.
- **Manutenção preservada:** `com-dono.cjs` (`634f7cc38d13919f`) injeta o campo **em memória**, por
  `injetar-dono.cjs`, na leitura daquele arquivo.
  - `prova-manutencao.cjs`: sem injeção, `campo_dono_visivel:false`; com injeção, entra como superusuário e
    `em_recuperacao:false`.
  - `kit-com-dono-do-lab.cjs` (`5b5660314c6df79c`) lê o cofre primeiro. Se o cofre existir e não abrir, recusa sem
    procurar a senha em outro lugar. Teste 11/11 (Foxxy), `teste-cofre-dono.cjs` 13/13 (Foxxy).
  - `kit-com-dono-do-lab.cjs conferir` pelo cofre: OK, ledger 13, 0013 já aplicada.
- **Último recurso** (trust temporário + `ALTER ROLE`): documentado, **não feito**, e exige o César, porque troca a
  senha.

**Retenção de 24 h**, conferida, não alterada:
- `CHECK (expires_at <= recorded_at + 24h)` em `platform.gps_detail_candidate`;
- limpeza a cada 5 s, viva (376 passadas, 0 falhas, medido no caixa);
- crítico só grava com batida da limpeza de até 30 s;
- 0 pontos guardados.

**Ativação preparada** (`entregas-5195/central/gps-ativacao/`, também no caixa, mesmo SHA; instruções em
`INSTRUCOES.md`):
- `ativacao-gps.cjs` (`8f04204acbd4235d`) troca **só** dois arquivos do caminho vivo, o lançador e a recuperação da
  5195. Cada um é gerado do original com SHA-256 fixado, por substituições que casam exatamente uma vez. O original
  fica guardado e volta byte a byte.
  - A 5195 ligada lê um arquivo de flags próprio.
  - O `gps-disabled.json` compartilhado (gateways, recuperação, laboratório) **nunca** muda.
  - O segredo de leitura central ↔ crítico é gerado e selado por DPAPI, nunca impresso.
- `Ligar GPS.cmd` só roda na janela da loja fechada, fora do Salão, e com o núcleo sem pedido. Pede ao César:
  - CNPJ, com dígito conferido, e razão social;
  - canal e quem atende, com `SIM`;
  - prazo do histórico em dias: `0` recusa, porque `term.ts` exige prazo. A tela lembra a obrigação de `Q-015`;
  - `LIGAR GPS`.

  Em seguida:
  - monta o termo, confere por `isPublishable` e mantém `detailed_point_days = 1`;
  - publica e liga;
  - reinicia a 5195 e o crítico;
  - prova o resultado. Qualquer falha desfaz sozinha.
- `Desligar GPS.cmd` volta tudo ao estado de hoje.
- **Teste no caixa 22/22** (`teste-ativacao-gps.cjs`, `7e0e02a01169ed4c`), com cópias dos originais reais, DPAPI real
  e as regras de termo instaladas. O caminho vivo não é tocado.
- `conferir` real: `DESLIGADO`, os dois originais intactos, as versões ligadas passam em `node --check`, banco 0013,
  limpeza 24 h viva e crítico mínimo.
- O termo-base é o blob do Git (`b00eaa49…`, LF). Pendências dele, em `pendingFields`: `effective_date`,
  `operational_event_days` e `approved`, que o ato preenche.

**Serviços preservados** (07h SP, só leitura):
- supervisor 8/8;
- 5195 `/api/health` 200, `ok` e `gps_production:false`;
- 5397, 5298, 8185 e 5395 respondem 200;
- 5196 responde em loopback;
- `kit-0013 verificar` `ok` (limpeza com 3 s de idade, crítico mínimo);
- `gps-disabled.json` com `false`.

Arquivos de rascunho removidos do caixa. Manual regenerado (estado do GPS).

**Não feito, e por quê.**
- O GPS **não** foi ligado. As confirmações jurídicas do termo são do César (`Q-040`): controlador, canal e prazo
  do histórico.
- O aceite é do motoboy.
- **Não provado:**
  - o reinício real com o GPS ligado, que só acontece no ato e tem reversão;
  - a tela bloqueada e o aparelho físico.

### D126 — Conferência pós-"Ligar GPS": o ato foi RECUSADO no prazo do histórico; nada mudou; pergunta do passo 3 sem ambiguidade (08/12/2026, 07h40 SP)

**O César informou que concluiu a ativação.** O registro do caixa mostra o contrário.
- `ativacao-gps.jsonl`, às 10h34Z (07h34 SP): `{"passo":"ligar","estado":"RECUSADO","erro":"histórico sem prazo: termo não publicável pelas regras do produto"}`.
- Conferido às 10h36Z, sem nada alterado:
  - nenhum arquivo de ativação existe (flags próprias, termo publicado, cofre de leitura, leitor, originais guardados);
  - `/api/health` da 5195: 200, com `gps_production`, `term_publishable` e `dispatch_location_read_configured`
    em `false`;
  - `gps-disabled.json` continua `false`;
  - `conferir` dá `DESLIGADO`, com os dois originais intactos.
- **O GPS não está ligado.** Não há ponto de GPS para a Central receber.

**A Central e os serviços** (só leitura, 10h36Z):
- Central `/central/` 200; `/api/central/mapa` 401 sem sessão, como desenhado.
- Supervisor: os 8 componentes ok, sem alertas e com integridade da 5298 ok. A ficha está `INSTALADO_INTEGRADO` (D123);
  o `FAILED` de 03h05Z no log é anterior à reconciliação da D123.
- 5397, 5298, 8185 e 5395: 200. 5196 responde.
- `kit-0013 verificar` ok: limpeza com 2 s de idade, crítico mínimo.
- Endereços públicos conferidos do Foxxy:
  - DeliveryOS 200; `/acesso` e `/usuarios` 401 sem login, como desenhado;
  - app dos motoboys 200;
  - TATÁ OS, Academia, Escalas, Comunicados e Refeitório 200.

**Por que recusou, e o que mudou.** A mensagem era a mesma para quatro respostas diferentes, e a resposta digitada
não é registrada:
- `0`, que é a recusa consciente, prevista na tela;
- vazio;
- "1825 dias";
- "5 anos".

Agora:
- `ativacao-gps.cjs` (`916c63ce34ed65ae`) aceita só um número inteiro de dias, com "dias" opcional;
- palavras ("5 anos", "sem prazo") recusam com "digite só o número de dias", sem conversão por palpite;
- `0` recusa dizendo que o histórico sem prazo não é publicável (`term.ts`, Preservation Set: não alterado).

O teste no caixa (`teste-ativacao-gps.cjs`, `3641dce3cb475904`) passou **23/23**, com o caso novo "5 anos" e o
termo ligado com "1825 dias". O caminho vivo não foi tocado, e `conferir` deu `DESLIGADO`.

**Manual regenerado** com o estado real do GPS e da Central.
- `ACESSOS_PRIVADOS_TATA_ITAIM.pdf` (cofre do Foxxy, D123, 05h30Z) segue sendo o vigente para acessos, e não muda
  nada de acesso desde então.
- Regenerá-lo exige de novo o arquivo de contas, que é apagado por desenho.

**Pendente, só do César e do motoboy:**
- refazer "Ligar GPS.cmd" com um prazo numérico definido pelo jurídico, ou decidir que o histórico fica sem prazo
  (então o GPS não liga pelas regras do produto: `Q-040`);
- o aceite do motoboy;
- a prova numa viagem real e no aparelho físico.

### D127 — Gerência · Estações e Telas e modo estação touch para 1024 × 768; revisão 08/12-r `2ec1fdc8` no ar (08/12/2026, 08h50 SP)

**Pedido do César (08/12):** uma área única na Gerência com os sete equipamentos em dois grupos, cada um com nome,
QR Code, link, Copiar link e instrução. Os touch abrem a estação completa do setor com a conta coletiva (Delivery, não
Atendimento), sem acesso administrativo pelo QR. Monitores 4:3. Sem app, infraestrutura ou custo novos.

**O que mudou (só assets; nenhum arquivo de servidor, segredo, binding ou tabela novo; o Worker é o da q):**
- `assets/surfaces/gerencia-tvs.js`: o cartão "TVs da produção" virou **Estações e Telas**, com dois grupos.
  - **Estações interativas:** Touch Salão (`menu=salao`) e Touch Delivery (`menu=delivery`). O link é o da operação
    real mais `&estacao=touch-…`, sem código, token ou sessão. Quem entra é a conta coletiva, pelo login de sempre,
    com as permissões do perfil decididas pelo servidor (`htmlDoPerfil`).
  - **Painéis de acompanhamento:** Sushi 1, 2, 3, Cozinha e Motoboys, sempre na mesma ordem. Os links continuam saindo só
    de `/api/gerencia/tvs` (porta do dono), só ao tocar, e somem em 10 min. Antes disso, o lugar do QR fica tracejado.
  - **Copiar link:** usa a área de transferência e, se faltar, a cópia de reserva. Se nada copiar, diz "Não copiou" e
    não finge.
- `assets/surfaces/estacao-touch.js` (novo): o **modo estação touch** é só apresentação, neste aparelho, guardado no
  navegador. O login descarta o fim do link, por isso a escolha fica guardada. Liga e desliga também por
  Conta → Ligar/Desligar.
  - Menu do topo fixo, com 60 px.
  - Botões com 56 px.
  - Texto mínimo de 14 px.
  - Pedido de tela acesa (o mesmo do painel dos motoboys).
  - Não toca em conta, sessão, `fetch`, cookie nem permissão.
- `operacao-real.html`: o botão do modo no menu Conta e o aviso "Estação touch ligada". A palavra "TVs" do menu ficou
  igual, porque o filtro do servidor depende dela.

**Achados reproduzidos e corrigidos antes de publicar (tela 1024 × 768 com toque):**
- O menu ficava em 48 px e 14 px: a regra nova perdia em especificidade para a antiga e para o piso de 14 px de 06/12.
- Havia texto de 11 a 13 px no assistente, no Salão e nos rótulos.
- O ícone de imprimir do Agora tinha 44 × 36.
- Os links das TVs tinham 34 px de altura.
- **Recuo deliberado:** subir os rótulos do diagrama de fluxo para 14 px fazia o texto sair do círculo e encolhia o
  título. Eles ficam fora, como o piso de 06/12 já decidira. O selo da marca também fica fora.

**Prova:**
- `qa/estacoes-telas.test.mjs` **49/49**. Inclui um leitor de QR independente (formato, desmascaramento e
  Reed-Solomon conferidos), com controle: recusa um QR com um módulo trocado. Cada um dos sete QR decodifica exatamente
  para o seu link.
- O mesmo teste prova o filtro de perfil do servidor com o HTML novo: Delivery, Salão, Sushi e Bar ficam sem TVs, sem
  Gestão e sem Demonstração.
- `qa/estacao-touch-tela.cjs` **67/67**, com Playwright em 1024 × 768, toque e fixture sintética, em nove menus com o
  modo ligado:
  - zero alvos abaixo de 48 px;
  - menu com ≥ 56 px e fixo;
  - sem rolagem horizontal;
  - zero texto abaixo de 14 px (fora as exceções de 06/12);
  - o modo sobrevive ao recarregar sem o fim do link;
  - Conta → Desligar e Ligar funcionam;
  - Copiar escreve o link exato;
  - Mostrar dá 7 QR;
  - nenhum erro de página.
- O teste do cartão de 06/12 continua verde (51/51 com a leitura real).

**Publicação:** `revisao-0812-r/publicar.mjs`, mesmas travas da q. Ensaio e publicação com 24 suítes verdes no pacote
real. Ficou no ar às 08h33 SP:
- smoke igual antes e depois (`[200,303,401,405,403]`);
- as 5 TVs, cada código na sua praça;
- `/api/gerencia/tvs` 401/403;
- saúde do caixa 401/403 e 405/400;
- estação R6 íntegra;
- portão conferido;
- linhagem com a nova cabeça.

Os cinco assets alterados respondem 401 sem login: o conteúdo servido não foi comparado de fora, como na q.

**Manual:** §1 ganhou a Gestão → Estações e Telas e os links do Touch Salão e do Touch Delivery, com QR. §4 traz o passo
a passo:
- conta coletiva **Delivery** (não a Atendimento);
- conferir "Estação touch ligada";
- criar o atalho do Chrome, com Abrir como janela;
- Copiar link.

**Não observado:**
- os monitores touch físicos;
- QR lido por um celular de verdade;
- a tela logada na produção (sem credencial de gerência aqui);
- o atalho instalado num aparelho;
- a tela acesa sem apagar num monitor real.

As contas coletivas Salão e Delivery seguiam "esperando pedido" na última conferência (07/12, 14h10). Elas precisam do
pedido e da aprovação do César. A Atendimento continua existindo, só para a tela Atendimento.

**Alternativas recusadas:**
- código ou token próprio no link do touch: substituiria a autenticação e daria acesso a quem tivesse o QR;
- trocar o menu padrão do perfil no servidor: muda as permissões do setor;
- aplicativo separado para a estação: outro app.

### D128 — Assistente Tatá: ciclo de vida dos avisos e Perguntar à Tatá; revisão 08/12-s `909707c8` no ar (08/12/2026, 09h13 SP)

**Pedido do César (08/12, missão final do Assistente):**
- parar de avisar preparo de pedido já pronto, pelo estado real da fonte, no mesmo ciclo, sem piscar e sem ressuscitar;
- transformar o Assistente em inteligência operacional (preventiva, prioridades, logística, montagem, gerencial);
- poder perguntar à Tatá sobre a operação, de forma determinística e gratuita;
- ligar o motor preditivo sem duplicá-lo;
- notificações relevantes, consolidadas, sem previsão como fato, adaptadas ao setor;
- preservar o visual aprovado do balão.

**Causa reproduzida antes de corrigir:** os avisos de preparo vinham só da lista de preparo do Gestor (TV de produção) e
da TV de motoboys, que podem chegar atrasadas em relação ao Pronto. O estado do pedido no iFood (`prazo.claim`,
`prazo.ready`, evento terminal), que já vem na mesma leitura (`delivery.orders`), não era consultado, e não havia
memória do estágio. `qa/assistente-ciclo.test.mjs` no código anterior: **REPROVADO 3/9**.

**O que mudou (só assets; o Worker é o mesmo da q e da r):**
- `assets/surfaces/ciclo-pedido.js` (novo): estágio de cada pedido (preparo → pronto → despachado → concluído/cancelado)
  pelas evidências da leitura (iFood e sinais de pronto do Gestor). Memória do dia neste aparelho: o estágio só avança.
  Um código curto repetido que começou depois do fim registrado conta como outro pedido. A leitura limpa mantém os
  contratos (vaga ausente, espera recalculada) e não muda a tela da fonte.
- `assistente-turno.js`: os motores recebem a leitura limpa. No fim, um filtro final tira todo aviso de pedido
  encerrado: pronto apaga preparo; despachado apaga expedição; concluído ou cancelado apaga tudo. Três ou mais
  atrasados viram um aviso só, com o mais atrasado à frente. Aviso informativo de expedição só no setor que expede.
  O balão e o seu visual não mudaram.
- `operacao-real.js`: o Foco usa a mesma leitura limpa; o setor vem do menu aberto.
- `tata-conversa.js` (novo): a leitura do turno montada só com os motores que já existem:
  - `modeloExpedicao`;
  - `inteligenciaMedias` (ritmo das praças contra a própria referência, prioridades, gargalo);
  - `turnoSignals` (sacolas pela Academia, só quentes, item único);
  - `modeloSetorial` (referência por janela);
  - `/api/previsao-diaria` (previsão do dia já publicada, só lida, validada por unidade, dia, emissão e sem autoridade).

  Oito perguntas determinísticas, e texto livre por regras simples. Cada frase vem marcada: Agora (fato desta
  leitura), Estimativa (ritmo medido hoje), Previsão (modelo ou histórico), Fazer, Limite. Sem leitura, nunca diz
  "tudo bem". Pior que o próprio normal por 20 min seguidos vira "persistente"; antes disso é "pontual". Causa nunca
  é afirmada. Entregador esperando pedido em preparo indica aperto na produção, não falta de motoboy.
- `tata-conversa-ui.js` (novo): o botão **Perguntar** no topo, ao lado de Conta, abre uma janela.
  - A resposta vem primeiro; as outras perguntas ficam abaixo.
  - Só troca o conteúdo quando o texto muda.
  - Esc fecha e devolve o foco.
  - Previsão aparece com borda tracejada.
  - Alvos de 48 px (56 px no modo touch), texto de 14 px ou mais, sem animação com movimento reduzido.
  - O botão some nas TVs e na impressão.

**Achados na leitura real gravada (06/12, 21h06), corrigidos antes de publicar:**
- "há 0 min" virou "apareceu nesta leitura";
- com 7 entregadores esperando pedido em preparo e 2 prontos parados, a resposta dizia "pode faltar entregador";
  agora diz que o aperto está na produção;
- a estimativa "~0 pedidos" sem ritmo medido virou um limite declarado;
- a referência por janela vinha `setorial: null` nessa leitura, e o "não chegou" estava correto.

Nessa leitura, nenhum pedido estava na lista de preparo e já pronto ao mesmo tempo: o defeito foi reproduzido na fixture
sintética, não na leitura real.

**Prova:**
- `assistente-ciclo` **28/28**: pronto no mesmo ciclo, leitura antiga, recarregar, despachado, cancelado, concluído,
  código repetido, outro dia, contratos da leitura limpa, filtro final por fase e consolidação.
- `tata-conversa` **83/83** com a leitura real.
- `mutantes-tata-conversa` **20/20 mortos** + controle verde.
- `tata-conversa-tela` **70/70** com Playwright em 1024 × 768 com toque, 375 × 812 e 1440 × 900:
  - botão e janela dentro da tela;
  - zero alvos abaixo de 48 px e zero texto abaixo de 14 px na janela;
  - previsão tracejada;
  - nenhuma reescrita sem mudança;
  - Esc devolve o foco;
  - depois do Pronto do iFood, o balão e a conversa deixam o pedido na leitura seguinte e ele não volta;
  - zero erros e zero escritas.
- Sem regressão:
  - `estacao-touch-tela` 67/67;
  - `qa-tata` 20/20;
  - `tata-revisao` 13/13 e mutantes 8/8;
  - `qa-toque` com os mesmos alvos e textos pequenos de antes (+15 alvos, todos o botão novo com 48 px ou mais).

**Publicação:** `revisao-0812-s/publicar.mjs`, mesmas travas da r. Ensaio e publicação com 27 suítes verdes no pacote
real (pacote `70f1454e`, igual ao da r: o servidor não mudou). Ficou no ar às 09h13 SP:
- smoke `[200,303,401,405,403]` antes e depois;
- linhagem com a nova cabeça, trava do D1, servidor e bindings iguais aos da r, as 5 TVs cada código na sua praça, /api/gerencia/tvs 401/403, saúde do caixa 401/403 e 405/400, estação salão 200 e delivery 503 SOURCE_UNAVAILABLE (como na r), portão conferido; de fora: / 200, /operacao-real 303, manifest 200, /api/gerencia/tvs 401, /usuarios 401, /tv 200.

Os seis assets alterados respondem 401 sem login, como na r: o conteúdo servido não foi comparado de fora.

**Não observado:**
- um turno real com a Tatá nova;
- a janela num aparelho real da loja;
- a tela logada na produção (sem credencial de gerência aqui);
- a previsão do dia lida por uma conta de setor no ar (a rota está aberta a todas as sessões, mas não foi chamada
  logada);
- a comparação por dia da semana: não existe, porque o histórico começou em 06/12;
- disponibilidade e retorno dos motoboys próprios: não existem na nuvem; ficam na Central do caixa;
- a referência por janela (`setorial`), que só aparece quando o leitor a envia.

**Alternativas recusadas:**
- IA paga ou serviço novo para conversar: custo e saída de dado; as regras cobrem as perguntas pedidas;
- reconstruir a previsão por hora a partir do diário: duplicaria o motor preditivo e inventaria precisão;
- mudar o servidor para entregar o estado do pedido: ele já vinha na leitura; seria tocar o Worker sem necessidade;
- esconder o aviso por tempo: o César pediu remoção no mesmo ciclo, sem temporizador.

### D129 — Assistente Tatá com a Kai: identidade, inteligência e painel; revisão 08/12-t `3aae82ad` no ar (08/12/2026, 14h21 SP)

**Pedido do César (08/12, missão final do Assistente):**
- a tartaruga da TATÁ Academia como identidade do Assistente, recuperada dos arquivos originais, viva e discreta;
- os motores existentes conversando entre si: preparo, prontos, expedição, prazos, praças, motoboys, montagem, demanda e
  previsão, sem motor novo, sem dependência nova e sem coordenada de motoboy;
- interpretar e recomendar ações proporcionais, e reconhecer quando nada precisa ser feito;
- perguntas em linguagem natural, respostas curtas e determinísticas;
- reconstrução visual profunda, movimento com propósito, sem piscar, sem perder pergunta, foco ou rolagem;
- o visual aprovado das notificações e a correção da revisão s intactos.

**Identidade (Kai):**
- Os seis bustos TATÁ Core da Academia (`tata-academia/assets/kai`), byte a byte: sha256 e tamanho iguais aos do
  `_manifest.json` da Academia. O foco do rosto (fx/fy) é o medido pela Academia em `data/kai-system.json`, e cada
  estado usa a expressão do contrato de estados dela:
  - disponível = neutro;
  - atenção = concentrado;
  - conferir = pensativo;
  - orientar = confiante;
  - conclusão = feliz.
  Nenhum pixel novo. Não se achou um original com fundo transparente: os bustos entram com recorte redondo.
- **Entrega por módulo e canvas, não por imagem.** O handler de arquivos do Worker publicado só entrega .js, .css e
  .html, e a CSP de `/operacao-real` (sem `img-src`) recusa imagem `data:` e `blob:`. Isso foi lido no código do
  Worker, não observado logado no ar.
  - Cada expressão vai num módulo `surfaces/kai/arte-<expressão>.js`, com os mesmos bytes em base64, gerado por
    `kai-origem/gerar-artes.mjs`.
  - O módulo é decodificado com `createImageBitmap` e desenhado num canvas.
  - Cada módulo só é baixado quando a expressão é usada.
  - O canvas é desenhado no tamanho de exibição (60 px no topo e 89 px no painel, vezes a densidade da tela, nunca acima
    da arte nativa), com suavização alta: o navegador encolhendo 2–3× a arte inteira serrilhava os brilhos dos olhos
    (comparação ampliada antes e depois).
- Movimento só por CSS, em transform e opacity: respiração no disponível, piscar raro, reação curta ao entrar em
  atenção, conferir, indicar e uma celebração única. Com movimento reduzido, nada se mexe; sem leitura, a Kai fica
  apagada e parada.

**Inteligência (só assets; reaproveita os motores):**
- `modeloExpedicao`, `inteligenciaMedias`, `turnoSignals`, `modeloSetorial`, o ciclo de vida da s e
  `/api/previsao-diaria`.
- Uma síntese única da operação abre o painel e governa as respostas.
  - **Defeito achado pela auditoria de coerência e reproduzido:** com a síntese crítica, "O que merece minha atenção
    agora?" ainda podia dizer "Nada pedindo intervenção". Corrigido.
  - Crítico vem antes de atenção. Ninguém diz "tudo em ordem" com problema na tela.
  - A auditoria dá 0 contradições em 6 cenários × 12 perguntas e em 5 cenários × 4 setores.
- Atraso de produção (pedido em preparo) separado de atraso de expedição (pronto parado sem entregador). Entregador
  esperando pedido em preparo é aperto na produção, não falta de motoboy.
- Ritmo de entrada × saída: "mesmo ritmo, mas a produção está atrasada" ou "entrou mais do que ficou pronto". A previsão
  diária nunca vira previsão por hora.
- Praça que segura, montagem e embalagens do dia, o que mudou desde que esta tela abriu, comparação com o habitual
  declarada como limite onde o histórico não sustenta.
- 12 perguntas e texto livre por regras simples; a tela mostra qual pergunta foi entendida.
- Perguntas sugeridas pelos problemas desta leitura e pelo setor:
  - a Produção não recebe prontos parados;
  - o Salão não recebe a logística do delivery;
  - Delivery e Gerência recebem tudo.
- Nenhuma latitude ou longitude entra em resposta (teste).

**Integração: o que está ligado de verdade (conferido antes de publicar, a pedido do César):**
- **Central de Entregas: PARCIAL.**
  - O que chega à nuvem: o resumo das viagens próprias em curso (`dispatch_overview`: nome do entregador, estado,
    paradas e entregues). Esse resumo vem pelo leitor do caixa, sem coordenadas, e a nuvem só o aceita com até 2 min de
    idade. Na leitura real gravada havia 1 viagem ("Filho em rota").
  - O que **não** chega: motoboys próprios livres, previsão de retorno e capacidade de expedição da Central. O Assistente
    diz isso como limite.
  - Trazer esses dados exige mudar o leitor e a ponte do caixa (laboratório noturno) e uma decisão do César. Fica fora
    desta revisão. O César autorizou em 08/12 a opção "só contagens e horários previstos de retorno, sem coordenadas"
    (Q-042); a execução está em D130 (Worker 08/12-u + ponte do caixa à noite).
- **A TV dos motoboys não é a Central.** "Entregadores esperando pedido em preparo", "prontos parados" e "na loja" vêm da
  TV de motoboys do Gestor (sinais do iFood e do Gestor): é leitura real, mas não é integração com a Central de Entregas.
- **Motor preditivo: PARCIAL.**
  - Previsão diária: o motor a publica todo dia no D1. Uma consulta só de leitura em 08/12 achou os dias de 03 a 08/12;
    a de hoje foi emitida às 05h30, modelo R86, `authority:false`, 452 linhas.
  - O pacote real de hoje passa no validador do Assistente e vira "Previsão do dia (modelo R86, emitida às 05:30)", com
    borda tracejada, só em "O que devo antecipar?". Nunca vira meta nem previsão por hora.
  - Não observado: o navegador logado chamando `/api/previsao-diaria` no ar.
  - A referência intradiária por janela (`setorial`) e o `forecast` da leitura vieram `null` na leitura real
    gravada: estão ligados no código, mas não foram exercidos com dado real.
  - Não existe previsão de retorno de motoboy.
- **Montagem (Academia): ligada.** A regra de sacolas (`turnoSignals`) e as embalagens do dia (`gestor_daily`) foram
  exercidas na leitura real. O `packaging_advice` não é usado (simulação/revisão).
- **Copiloto: ligado.** O Assistente vive na tela do Copiloto e usa os motores dela, sem duplicá-los.

**Painel (reconstrução):** três composições foram capturadas com a mesma leitura real:
- **A**: folha escura à direita (escolhida);
- **B**: cartão creme central na linguagem do balão;
- **C**: falas em balões com indicadores em pílulas.

A venceu: mantém a operação visível ao lado e não confunde o painel com o balão de aviso. B cobria o centro e disputava
com o balão creme aprovado. C somava caixas.

No painel, a síntese e o "Fazer" vêm primeiro, depois os sinais e a resposta. As perguntas sugeridas ficam junto do campo.

**Defeitos vistos nas capturas e corrigidos:**
- reabrir mantinha rolagem 60 e "Todas as perguntas" aberto (teste vermelho antes);
- um separador "·" ficava solto;
- o anel de foco aparecia cortado.

Atualização durante a interação: a resposta não é reescrita sem mudança, e a pergunta digitada, o foco e a rolagem ficam.

**Notificações:** o balão e o ciclo de vida da s não mudaram. Nenhum seletor do balão foi tocado no CSS: o diff é todo
de `.tata-kai`, `#tata-perguntar` e `#tata-conversa`. Nenhum temporizador entrou na remoção de aviso resolvido: o
pedido que ficou pronto sai do balão e do painel na leitura seguinte e não volta (teste de tela).

**Leitura real gravada (05/12, 21h06 SP, sábado), respostas conferidas:**
- crítico "Aperto na produção — 7 entregadores esperando pedido em preparo";
- tempo: preparo com mediana de 34 min (54 prontos na última hora), expedição com mediana de 2 min (10 saídas): o tempo
  está no preparo;
- demanda: 31 entraram e 28 ficaram prontos em 30 min, "mesmo ritmo, mas a produção está atrasada";
- motoboys: "o aperto está na produção, não nos motoboys";
- montagem com as embalagens de hoje em 270 pedidos conhecidos;
- comparação por dia da semana declarada como limite.

A leitura prova as respostas sobre um turno real gravado. Ela não prova a tela no ar.

**Prova:**
- `tata-kai` **65/65** com a Academia ao vivo. No pacote, sem a raiz da Academia, deu 42/42 e a conferência ao vivo foi
  declarada PULADA.
- `tata-conversa` **311/311** com a leitura real.
- `mutantes-tata-conversa` **36/36 mortos** + controle verde. O mutante que tirava a ordenação crítico→atenção era cego
  e passou a morrer com um cenário próprio.
- `tata-conversa-tela` **129/129** com Playwright em 1024 × 768 com toque, 375 × 812 com toque e 1440 × 900:
  - Kai desenhada a partir dos bytes;
  - nenhum .webp buscado, só os módulos usados;
  - alvos de 48 px ou mais (56 px no touch) e texto de 14 px ou mais;
  - 12 perguntas e texto livre;
  - atualização sem reescrita e sem perder foco nem rolagem;
  - pronto sai do balão e do painel;
  - sem leitura: Kai ausente e nenhum número;
  - movimento reduzido sem animação;
  - 0 erros e 0 escritas.
- Sem regressão:
  - `estacao-touch-tela` 67/67;
  - `qa-tata` 20/20;
  - `tata-revisao` 13/13 e mutantes 8/8;
  - `assistente-ciclo` 28/28;
  - `qa-toque` idêntico ao da s em alvos abaixo de 48 px (10/10/11) e em texto abaixo de 14 px (103/97/113).

**Kai fora da bancada (conferido antes de publicar):**
- **CSP de produção:** a página foi servida com a CSP exata de `/operacao-real` e os assets com os cabeçalhos do Worker
  (`nosniff` incluído), lidos do pacote publicado. No Chromium e no WebKit, a Kai foi desenhada nos dois tamanhos e a
  camada de piscar também, com zero erros.
  - As 28 violações de `font-src data:` são **anteriores e iguais na s**: `tokens/organismo-fonts.css` embute fontes
    que a CSP recusa, então no ar o texto cai na fonte substituta. Isso é achado pré-existente e não foi corrigido nesta
    revisão, porque mexe na tipografia de todas as áreas e na CSP do Worker. O César autorizou a correção em 08/12
    (Q-043); a execução está em D130 (Worker 08/12-u, com captura antes e depois de todas as áreas).
  - Com a CSP aplicada (Chromium 1024 × 768 e WebKit iPhone), o painel mantém o desenho com a fonte substituta: títulos um
    pouco mais largos que a Spectral da bancada, sem corte. As capturas de estados foram feitas sem a CSP, com as fontes
    embutidas que o ar não carrega.
- **Safari:** o WebKit do Playwright (motor do Safari 26.5) no Windows, com tela e toque de iPhone (390 × 844, densidade 3).
  - A Kai foi desenhada a partir dos bytes: 180 px no topo e 230 px no painel.
  - O painel abriu dentro da tela; a pergunta livre e o Esc funcionaram; com movimento reduzido, nenhuma animação.
  - Nenhum .webp foi buscado; zero erros de página. Os únicos 404 foram APIs que o servidor de bancada não serve.
  - Isso **não é** o Safari de um iPhone físico.
- **Fluidez:** Chromium com CPU 1× e 6× mais lenta, 10 s por janela, painel fechado.
  - A Kai animada custou cerca de 6 ms (1×) e 30 ms (6×) a mais de tarefa a cada 10 s.
  - O recálculo de estilo foi igual com e sem animação, e não houve layout: a animação roda no compositor.
  - Uma primeira medição com laço por quadro mostrou recálculo a cada quadro. Era artefato do próprio laço, confirmado
    por um controle mínimo (0 recálculos) e pela medição sem laço.
  - Com o painel aberto, a diferença ficou dentro do ruído das atualizações da leitura.

**Publicação:** `revisao-0812-t/publicar.mjs`, mesmas travas da s, mais o teste da Kai.
- Ensaio e publicação com 28 suítes verdes.
- Pacote `70f1454e`, igual ao da r e da s: o servidor não mudou.
- Ficou no ar às 14h21 SP, com smoke `[200,303,401,405,403]` antes e depois e TV (5 praças), Gerência, ações, histórico, saúde do caixa, estação R6 e portão conferidos; publicada às 14h21, antes da janela das 15h, por ordem do César ("Pode publicar agora").
- Rollback: `wrangler versions deploy 909707c8-9bb8-4683-8fc5-dc0c859aec6d@100% --config wrangler.revisao-0812-s.json`.

Os assets alterados respondem 401 sem login, como na s: o conteúdo servido não foi comparado de fora.

**Não observado:**
- a Kai carregada numa sessão logada no ar: os módulos respondem 401 anônimo, como todo asset protegido, e nenhuma sessão
  humana foi usada aqui. O pós-deploy só registra o 401;
- motoboys livres, previsão de retorno e capacidade de expedição da Central: não chegam à nuvem;
- a previsão do dia lida pelo navegador logado no ar;
- a referência intradiária (`setorial`) com dado real;
- um turno real com a Kai;
- a tela num iPhone, Android, Touch Salão, Touch Delivery ou monitor 4:3 físicos (só emulados no Playwright, com toque);
- a tela logada na produção;
- desempenho medido num computador da loja;
- navegador sem `createImageBitmap`: a moldura fica sem a arte (decisão, não testada num aparelho assim);
- comparação por dia da semana (histórico desde 06/12);
- motoboys próprios livres e retorno: não existem na nuvem, ficam na Central do caixa;
- "o que mudou" só cobre o que a tela viu desde que foi aberta.

As capturas de estados usam fixtures sintéticas: provam a interface, não a operação.

**Alternativas recusadas:**
- servir .webp ou liberar `img-src data:` na CSP: seria tocar o Worker ou afrouxar a CSP só para uma imagem;
- redesenhar a tartaruga: o César pediu a original;
- IA paga para conversar;
- previsão por hora derivada da diária;
- composições B e C.

### D130 — Q-042 e Q-043 autorizadas: fontes do Organismo no ar e volta prevista da Central; revisão 08/12-u `2a29dff9` (08/12/2026, 15h02 SP)

**Autorização do César (08/12, depois da auditoria de integração da D129):** "Autorizo Q-042 e Q-043 conforme as
orientações anteriores", nas janelas seguras, sem ampliar o escopo e sem custo.
- Q-042: levar só contagens e horários previstos de retorno, sem coordenadas, com laboratório noturno no caixa.
- Q-043: carregar as fontes do Organismo no ar, com captura antes e depois de todas as áreas.

**Q-043 — fontes do Organismo:**
- **Causa (D129):** a CSP de `/operacao-real` não tem `font-src`, então cai em `default-src 'self'` e recusa as
  fontes embutidas (`data:`) de `tokens/organismo-fonts.css`. Por isso todas as áreas usavam a fonte substituta no ar.
- **Correção:** entrada nova do Worker, `worker-revisao-0812-u.mjs` + `fontes-organismo-u.mjs`, que embrulha a q.
  - Só a página `/operacao-real` (e `.html`), e só quando a CSP é exatamente a de antes, ganha `font-src 'self' data:`.
  - Script, estilo, imagem, conexão, frame, base e formulário seguem iguais.
  - As duas origens da página (sessão do César e camada dos setores) usam a mesma CSP exata: o invólucro cobre as duas.
  - As demais páginas (login, acesso, usuários, TV) não carregam essas fontes e não mudam.
- **Antes e depois, todas as 21 áreas do menu**, com a CSP de cada lado e os cabeçalhos dos assets lidos do pacote:
  - Chromium 1024 × 768: antes, 14 violações e Spectral em 0 de 21 áreas; depois, 0 violações e Spectral e Hanken
    Grotesk carregadas nas 21, sem erro de página e sem rolagem lateral.
  - WebKit (motor do Safari 26.5) em tela de iPhone: antes, 294 violações e Spectral em 0 de 21; depois, 0 violações e
    Spectral e Hanken nas 21, sem erro e sem rolagem lateral.
  - O desenho não muda: muda a família (Spectral nos títulos, Hanken Grotesk no texto, IBM Plex Mono nos horários), como
    nas capturas de bancada aprovadas. Capturas em `qa/capturas/fontes-0812-u/` (fora do Git).

**Q-042 — Central de Entregas → nuvem, só contagem e horário:**
- **O que sai do caixa agora:** por viagem própria aberta, a hora prevista de volta e a base dela (`gps`, `plano` ou
  `plano_vencido`); e quantos motoboys da casa estão cadastrados.
  - Nenhuma coordenada, trilha, endereço, cliente ou distância.
  - A hora vem do cálculo que a Central já faz para a Gerência (`/api/central/mapa` da 5195: plano de saída ou posição
    real pelas ruas). Nenhum motor novo.
- **Contrato (`dispatch-overview-itaim.mjs`, o mesmo no Worker e no caixa):** aceita o formato de antes e o novo.
  - Recusa: coordenada (nos dois formatos), base desconhecida, hora fora de ±6 h, plano vencido com hora e cadastrados
    acima de 60.
  - Se a parte nova sair do contrato, o caixa manda o resumo de antes: a parte nova nunca derruba a antiga.
- **"Livres" não existe na Central.** Ela não registra quem está no turno: `internal_riders` é o cadastro de motoboys
  da casa, não presença.
  - Por isso o Assistente diz "Motoboys da casa: N cadastrados; M viagens próprias abertas" como fato e
    "quem não está em viagem não é, só por isso, motoboy livre" como limite.
  - A volta prevista sai como **Estimativa**, com a base: "(Central: plano de saída)" ou "(Central: posição real e
    ruas)". Volta vencida pelo plano vira limite, sem hora inventada.
  - Sem os campos novos, a resposta mantém o limite de antes.
- **Ponte do caixa (`dispatch-overview-source-itaim.mjs`):**
  - lê a Central no máximo 1 vez por minuto, só com viagem própria aberta;
  - com a Central fora do ar, manda o formato de antes;
  - para de ler quando a Central responde `gps_active`. Com o GPS de viagem ligado, a Central registra a leitura de rota na
    auditoria em nome da conta usada (operador de expedição), e leitura de máquina não deve entrar na auditoria de
    pessoas. Hoje o GPS de viagem está desligado (D120/D125), então a volta vem do plano de saída.
- **Ordem e rollback:** o Worker u entra antes da ponte, porque a t recusa o detalhe com os campos novos. Para voltar o
  Worker para a t, primeiro desfazer a ponte (`caixa-central-0812/instalar-central-volta.cjs --desfazer`).

**Prova:**
- `qa/central-fontes-u.test.mjs` 42/42:
  - contrato, nos dois formatos e nas recusas;
  - produtor, com Central, sem Central, Central velha, hora absurda e retorno ao formato de antes;
  - ponte, com 1×/min, sem viagem aberta, Central fora do ar e GPS ligado;
  - Assistente, nos textos exatos, sem coordenada e com leitura velha;
  - CSP, só a página e só a exata.
- Controles: com o contrato de antes, 31/36; com os assets de antes, 37/41.
- Toda a bateria da t continua verde, inclusive `tata-conversa` 311/311 e os mutantes 36/36.
- Na tela, Chromium 1024 × 768 e WebKit iPhone, com a CSP da u e fixture sintética: com a Central, Estimativa, Limite e
  fato de cadastrados; sem ela, o limite de antes; 0 violações, 0 erros, sem rolagem lateral.
- Instalador do caixa ensaiado numa pasta falsa: instalar (repetível), desfazer (repetível); recusa arquivo do lab
  desconhecido e arquivo novo com hash errado.
- Publicação: `revisao-0812-u/publicar.mjs`, testes do pacote 29 suítes verdes, central-fontes-u 42/42, pacote 02bb1a0e. Smoke [200,303,401,405,403] igual ao de antes. TV,
  Gerência, rotas, saúde do caixa, estação R6 e portão conferidos. Linhagem: nova cabeça. Rollback: `3aae82ad-63c5-47d0-8963-8ceaebf9ddd3` (t),
  depois de desfazer a ponte se ela já tiver sido instalada.
- Estação R6: Salão 200; Delivery 503 `SOURCE_UNAVAILABLE`, aceito pela trava. Às 15h02 a ponte do caixa estava em
  `SALON_ONLY` (delivery fora de serviço entre os turnos), conferido no `BRIDGE_CONSOLIDADO_LAST_RUN.json` do caixa.
  Os pacotes da ponte depois do deploy foram aceitos (200, `accepted`) com o resumo de viagens no formato de antes.

**Ponte do caixa:** PENDENTE — janela noturna (depois das 23h10), por pacote com SHA-256, janela oculta, com cópia dos
originais e `--desfazer`.

**Não observado:**
- página logada no ar com as fontes (anônimo recebe 303; nenhuma sessão humana foi usada);
- a volta prevista com dado real na nuvem, até a ponte do caixa rodar com viagem própria aberta;
- GPS de viagem ligado (a volta pela posição real não foi exercida com dado real);
- Safari de iPhone físico (só WebKit 26.5 no Windows).

**Alternativas recusadas:**
- servir as fontes como arquivo .woff2: o handler do Worker só entrega .js, .css e .html, então seria mudar o handler;
- afrouxar a CSP inteira ou de todas as páginas;
- chamar de "livres" os cadastrados sem viagem;
- criar conta própria da ponte na 5195 para a auditoria (seria criar identidade nova sem pedido);
- mandar ETA por parada ou distância restante (passa do que foi autorizado).

### D131 — Ponte da Q-042 instalada agora, por autorização do César; GPS ligado desde 07h59; ponte corrigida para não pôr leitura de máquina na auditoria de rota (08/12/2026, 16h02–16h20 SP)

**Autorização do César (08/12, depois das 15h50):** "Reavalie a restrição de horário da instalação da ponte. Autorizo a
intervenção agora, desde que seja tecnicamente segura, com backup, rollback imediato e sem comprometer a operação.
Aproveite o intervalo entre os turnos, se ainda estiver disponível."
- É uma exceção pontual à regra "sem laboratório no caixa no expediente" (06/12).
- Só troca dois arquivos do lab da ponte, sem reiniciar nenhum serviço.
- Foi feita entre os turnos. O log de saúde da ponte mostra o Delivery fora de serviço das 15h00 às 18h00 em 07/12 e em
  08/12.

**Instalação (16h02 SP):**
- Pacote com SHA-256: `pacote.json` `56e1b168…`, `desempacotar.cjs` `723082c7…`. Os dois conferem no caixa por
  `certutil`.
- Ensaio numa cópia: os dois arquivos do lab estavam ORIGINAL; autoteste 7/7.
- `--instalar`: cópia dos originais ao lado (`.antes-central-volta-0812`) e escrita atômica.
- `--conferir`: formato antigo, 0 viagens próprias abertas, sem coordenada.
- A janela seguinte da ponte foi aceita: às 19:03Z, resumo incluído e detalhe 200 aceito.

**Achado: o GPS de viagem está ligado desde 07h59 SP.**
- O registro `ativacao-gps.jsonl` do caixa diz: 10:59:27Z, passo "ligar", LIGADO, termo `itaim-2026-12-08-v3`,
  histórico de 90 dias.
- A prova da ativação passou em todos os itens: console real, GPS na 5195, termo publicável, leitura da Central, crítico
  pronto, banco e limpeza.
- Entre 16h03 e 16h10, `/api/health` da 5195 respondeu 200 com `gps_production`, `term_publishable` e
  `dispatch_location_read_configured` verdadeiros.
- Às 16h15, `kit-0013 verificar` deu ok: limpeza viva com 3 s de idade e crítico mínimo.
- A D130 ("hoje o GPS de viagem está desligado") e o manual estavam errados. Ficam corrigidos aqui e no manual.
- O ato foi do César, pela `Ligar GPS.cmd`: a Q-040 foi respondida por ele.
- O termo publicado diz 90 dias de histórico, e hoje nada apaga evento por data. Esta é uma obrigação com data: antes de
  08/03/2027.

**Defeito da ponte v1, reproduzido e corrigido (16h10 SP):**
- **Causa:** cada janela da ponte é um processo novo. A v1 só deixava de ler a Central depois de ver `gps_active` na
  resposta.
  - Então, com o GPS ligado e uma viagem própria aberta, a primeira leitura de cada janela entraria na auditoria de rota
    em nome da conta de operador de expedição, sem ninguém ter olhado.
  - Seria no máximo 1 registro a cada 10 min por viagem: `buildRouteAudit`, pela Central da 5195.
- **Não aconteceu.** A v1 só lê a Central com viagem própria aberta, e as conferências de 19:02Z e 19:10Z deram 0 viagens
  abertas.
- **Correção (v2, `a43c8de0…`):** antes da Central, a ponte lê `/api/health` da 5195, que não usa sessão e fica fora da
  auditoria.
  - Só segue se vier `gps_production === false`.
  - Saúde fora do ar, ou resposta sem o campo, também não segue.
- **Teste:** `qa/central-fontes-u.test.mjs` 45/45, com 3 casos novos, cada um num processo novo:
  - GPS ligado na saúde;
  - saúde fora do ar;
  - saúde sem o campo.
- **Controle:** com a v1, 40/45 (os 3 casos novos e 2 sequências de chamadas).
- **Instalador (`5a370817…`):** aceita a v1 como ANTERIOR.
  - Ensaio local numa pasta falsa: v1 → v2, repetir, desfazer e reinstalar.
  - No caixa:
    - ensaio: antes NOVO/ANTERIOR, autoteste 7/7;
    - `--instalar`: depois NOVO/NOVO;
    - `--conferir` ok.
- **Rollback:** `--desfazer` volta os dois originais byte a byte (as cópias `.antes` são as de 16h02). Para voltar o
  Worker para a t, desfazer a ponte primeiro (D130).

**Consequência, dita como é:**
- Com o GPS ligado, a volta prevista e os cadastrados não chegam à nuvem.
- O Assistente mantém o limite de antes ("a Central do caixa mostra isso").
- A Central do caixa mostra a volta prevista, pela posição real.
- Para a Kai receber a volta com o GPS ligado, é preciso uma conta própria da ponte na 5195: papel de leitura da Central,
  identificada como "ponte" na auditoria.
- Criar essa identidade e reiniciar a 5195 para carregá-la é decisão do César: Q-044, com `default_behavior` PAUSE (a
  ponte não lê a Central com o GPS ligado).

**Conferência geral, só leitura (16h00–16h20 SP), sem repetir os testes das revisões r–u:**
- **Supervisor:** 8/8 componentes ok:
  - vigia 5395, núcleo 5397, leitor 5298, Entregas 5195 e gateway 5196;
  - ponte, leitor do Salão e leitor do Delivery.

  Também deu 0 alertas, integridade da 5298 ok e nuvem 200. Estados das instalações: gatilho INSTALADO, Salão
  INSTALADO_E_MEDIDO, ficha INSTALADO_INTEGRADO.
- **Ponte:**
  - log de saúde de 08/12: 2.439 passadas, 2.428 aceitas;
  - Delivery lido das 11h00 às 15h00 (BOTH); Salão o dia todo;
  - em 07/12, o Delivery foi lido das 11h00 às 15h00 e das 18h00 às 23h20;
  - nas leituras de 19:11Z e 19:19Z o arquivo da última janela mostrava `passed:false` no topo, mas a janela ainda
    estava em andamento: todos os slots saíram com `passed:true` e detalhe aceito (200), e a leitura depois do fim da
    janela mostra `passed:true` (19:13Z; e 19:20Z para a janela de 19:19Z, 5/5 slots).
- **Nuvem:**
  - smoke `[200,303,401,405,403]`, igual ao de antes;
  - `/tv` 200;
  - `/acesso`, `/usuarios` e `/gerencia` 401 sem sessão.
- **Automações iFood (5397):**
  - Pronto e aviso automáticos ligados, vínculo verdadeiro, nenhuma suspensa.
  - Gatilho do Gestor, desde 21h31 de 07/12:
    - 4.492 ciclos;
    - 116 Prontos dados no Gestor e registrados (origem GESTOR, CONFIRMADO; o robô não repete);
    - 1 aviso agendado;
    - 115 sem previsão exata de 2 a 9 sacolas (o gesto segue humano);
    - 0 recusas.
  - O único aviso automático (22h39 de 07/12) FALHOU com `robo: sem_detalhe`. Nada foi enviado, e o botão humano segue
    disponível.
  - **Correção de registro:** no código (`ativar-automacoes.cjs`), a suspensão por tipo acontece por INCERTO aberto ou
    por identidade divergente nas últimas 24 h. FALHOU não suspende; a D107 dizia "FALHOU ou INCERTO".
- **SAC:** `/sac` 200.
- **Motor preditivo:**
  - A previsão diária (R86, emitida todo dia no D1) é a integração com dado real.
  - A referência intradiária `setorial` é um retrato congelado que só vale para 30/11
    (`antecipacao-r29-adapter`: `target 2026-11-30`), por isso vem `null` todo dia. Não é integração faltando.
  - Previsão por hora ou por janela não existe no motor e seria desenvolvimento novo.

**Não observado:**
- ponto de GPS real chegando: depende do aceite do termo v3 no app e de viagem real;
- aviso automático enviado com sucesso: até agora, 1 tentativa, que falhou sem efeito;
- página logada no ar.

**Alternativas recusadas:**
- ler a Central com o GPS ligado pela conta de operador de expedição: a auditoria diria que uma pessoa viu a rota;
- usar o perfil de gerente ou de líder para a ponte: é a mesma falsidade, com nome de cargo;
- calcular a volta pelo plano dentro da ponte: duplicaria o motor da Central;
- reiniciar a 5195 agora para criar a conta sem decisão do César.

### D132 — Q-044 autorizada e executada no caixa; revertida sozinha pela trava de perfis do lançador da 5195; Q-045 aberta (08/12/2026, 17h24–17h30 SP)

**Autorização do César (08/12, antes das 18h):** "Autorizo" para criar a conta própria da ponte na 5195 e reiniciar a
5195 entre turnos (Q-044), para a volta prevista chegar à Kai com o GPS de viagem ligado.

**O que foi preparado (sem mudar `src/entregas`, `route-access.ts` nem o piloto):**
- `entregas-5195/ponte-q044/conta-ponte-5195.cjs`: conta `ponte-nuvem`, papel `operador_expedicao` (o menor papel que
  vê a rota na Central), no FIM de `users`. O código nunca sai em tela, log ou recibo; a auditoria de perfis guarda só 12
  hex do SHA-256. Antes de aceitar a escrita, confere:
  - os perfis de antes ficam byte a byte iguais e na mesma ordem;
  - entra exatamente 1 conta, a da ponte, no fim;
  - o resto da config não muda;
  - o primeiro operador continua sendo pessoa.

  Senão, volta do backup. Revogar devolve os bytes exatos de antes da emissão quando nada mudou no meio; se a troca de
  códigos rodou no meio, só retira a conta.
- Ponte v3 (`dispatch-overview-source-itaim.mjs`, `c0e0786a…`): com a conta na config, lê a Central com ela, com o GPS
  ligado ou não. Sem a conta, é a v2 da D131. O resumo das viagens segue com o atendimento humano.
- `trocar-codigos-5195.cjs` (D118) passa a aceitar a 5ª conta, troca o código dela junto e a deixa fora do envelope do César.
  A porta passa a vir da URL; o padrão segue 5195.
- `executar-q044.cjs`: um ato só, com prova e rollback automático.
  - Recusa com viagem aberta.
  - Instala a ponte v3, emite a conta, religa SÓ a 5195 pelo caminho da D118 (`abrir-entregas-itaim.cjs --verificar`).
  - Prova: saúde, atendimento, sessão da ponte e Central 200.
  - Em qualquer falha, revoga, religa e prova o atendimento.

**Prova local:**
- `teste-q044.cjs` **46/46**, com uma 5195 falsa (processo próprio que lê a config só na partida), parada e aberta de
  verdade. Cobre:
  - conta, com 3 mutantes de escrita pegos pela invariante;
  - executor: ensaio, recusa com viagem aberta, rollback com falha injetada, execução e desfazer;
  - troca de códigos com 4 e 5 perfis, e com uma 5ª conta estranha;
  - instalador da v1 e da v2 para a v3, e desfazer.

  Controles: com a troca da D118, o teste reprova; com o executor sem rollback, 45/46.
- `central-fontes-u.test.mjs` **55/55** (10 casos novos da Q-044); com a ponte v2 como controle, 50/55.

**No caixa (pacote com SHA-256 em `DeliveryOS-V124-Integracao-Lab\ponte-q044-0812`):**
- Ensaio às 17h24: PRONTO. Saúde 200, processo do piloto na porta, 0 viagens abertas, a conta não existia, a troca de
  códigos do caixa era exatamente a da D118 e a ponte v3 passou no ensaio.
- Execução às 17h24m20:
  - ponte v3 INSTALADA (v2 → v3);
  - troca de códigos do caixa → versão D132, com cópia `.antes-q044`;
  - conta EMITIDA e 5195 parada;
  - **a 5195 não voltou em 30 s**.
- Causa, pelo próprio caixa (`abrir-entregas-ultimo-erro.txt`, 17h24m24): `CONFIG_INCOMPATIVEL`. O lançador oficial
  recusa config com mais de 4 perfis, ou com perfil do terceiro em diante que não seja gerente ou líder. É a trava da P3,
  já ampliada antes só para gerente e líder.
- Rollback automático:
  - conta revogada com os bytes exatos de antes (`config_igual_a_antes: true`);
  - 5195 aberta pelo mesmo lançador em menos de 5 s;
  - prova: saúde 200, `gps_production: true`, atendimento entrando;
  - kit-0013 ok, supervisor 8/8 sem alerta.

  A recuperação do supervisor às 17h25m19 achou a 5195 `HEALTHY`.
- **Efeito na operação:** a 5195 ficou fora cerca de 35 s, entre turnos, com 0 viagens abertas.
- Depois, `--conferir`: janelas da ponte `passed: true`, detalhe 200 aceito, formato de antes (GPS ligado, sem a conta),
  nenhuma coordenada.

**Estado que fica:**
- Ponte v3 instalada. Sem a conta, é a v2: com o GPS ligado, não lê a Central.
- Troca de códigos D132 no caixa (funciona com 4 perfis).
- Config da 5195 igual à de antes.
- A volta prevista com o GPS ligado segue só na Central do caixa, e a Kai declara o limite.

**Por que parou aqui:** abrir exceção na trava de perfis do lançador é mudar um controle de segurança que a P3 fixou de
propósito, e isso não estava na autorização. Virou a **Q-045** (PAUSE). Se o César autorizar:
- uma linha no lançador, com cópia, aceitando exatamente `ponte-nuvem`/`operador_expedicao` na 5ª posição;
- `executar-q044.cjs --executar` de novo, que recusa sozinho com viagem aberta.

**Alternativas recusadas:**
- afrouxar a trava do lançador sem decisão;
- dar à máquina papel de gerente ou líder para caber na trava (mais poder, e ainda passaria de 4 perfis);
- ler a Central com a conta do atendimento (leitura de máquina na auditoria de pessoas, D131);
- calcular a volta na ponte (motor duplicado);
- tentar de novo às pressas antes das 18h.

### D133 — TATÁ Central como menu principal depois do login (revisão 08/12-v): publicada, `fb69b398` (08/12/2026, 20h34 SP)

**Decisão do César (missão de consolidação do ecossistema, 08/12):**
- a TATÁ Central vira o menu principal depois do login, com os aplicativos por perfil;
- o Delivery OS deixa de conter os outros aplicativos;
- Gestão, Previsões, Reservas e Relatórios entram pela Central;
- endereços antigos, atalhos, sessões e QR Codes continuam valendo;
- sem SSO simulado, sem token em endereço, e sem nada do TATÁ Caixa fora do computador do caixa.

Nada aqui responde a Q-004 nem toca manifesto npm, `.gitignore`, `src/entregas`, Copiloto M1, Home M1 ou o event log.

**O que mudou (commit `905938a8`, entrada nova sobre a u; detalhe em `labs/copiloto-itaim-nuvem/TATA_CENTRAL.md`):**
- **`/central`** serve os cartões do perfil, cortados no servidor:
  - o dono vê 13;
  - a gerência individual vê 12;
  - Delivery vê 4; Salão vê 4; Sushi e Bar veem 3.

  Sem sessão, a resposta é 303 para o login de sempre. Se o perfil não puder ser decidido, a resposta é 503 e a u não
  é tocada. A conta Atendimento volta para a tela própria, porque a base só dá a ela a comanda ↔ código iFood.
- **`/`**: a u responde como sempre. Só o destino do 303 de quem já entrou passa a ser `/central?inicio=1`, com os
  mesmos cookies de renovação. Login, acesso pendente, demonstração e erro saem como vieram.
- **Estação touch**: o aparelho em modo estação segue da Central direto para a estação do setor. Isso só acontece
  com `?inicio`, então quem toca o link "Central" fica na Central.
- **TATÁ Caixa**: cartão sem link, com o aviso "Exclusivo do computador do caixa: não abre pela internet".
- **Apps de login próprio** (TATÁ OS, Academia, Reservas, Avaliações, Portal Líderes, TATÁ House): o cartão abre a
  origem em nova aba, sem `Referer`, e diz que o acesso é o do próprio sistema.
- **Delivery OS**:
  - o menu de cima passa a ser Central · Agora · Operação;
  - Gerência, TVs e Etiquetas saíram da Estação TATÁ, e Casa Tatá saiu do hub Operação;
  - os hubs gestao/tvs/etiquetas e todos os endereços continuam iguais.
- **Inteligência TATÁ** (`tata.inteligencia.central@1`):
  - reaproveita o Assistente aprovado e classifica cada afirmação: observado, derivado, estimativa, previsão,
    hipótese ou sugestão;
  - recusa leitura velha, fora de ordem, repetida, de demonstração ou com relógio adiantado;
  - cruza só com as duas pontas observadas, sem causa;
  - declara à gestão 8 cruzamentos sem fonte, com o motivo;
  - não escreve em nada.

**Achado e correção na mesma revisão:** a base só entrega `.js`/`.css` a César e Atendimento. Por isso, uma conta de
equipe ativa abriria a operação (desde a o, Q-039) e a Central sem estilo e sem código. Reproduzido pela leitura da
cadeia no lab: o único servidor de arquivos é a base de 04/12, que exige admitido. A v entrega o arquivo só quando a u
**recusa com 401** e quem pede tem conta de equipe **ativa**, pela mesma regra da o. Ficam fora: `.html`, `/api`,
`..`, robô e qualquer outra resposta da u. Hoje isso não aparece porque nenhuma conta de equipe está ativa: a prova
real vem com a primeira aprovação do César.

**Prova local:**
- `qa/central-v.test.mjs` **110/110**, com o corpo real da operação de 05/12;
- `qa/mutantes-central-v.cjs` **25/25** mutantes pegos e controle verde;
- suítes antigas atualizadas para a regra nova, ainda provando que os endereços antigos abrem: casa-tata 8/8,
  receptor-etiquetas 28/28, estacoes-telas 49/49;
- bancada `qa/central-v-tela.mjs` em 1024×768 e no celular: 7 perfis, encaminhamento da estação e sem rolagem lateral.
  Dois defeitos achados na tela e fechados antes: "0 pedidos em preparo" com a produção não lida, e o cartão do Salão
  em linha.
- Ensaio de `revisao-0812-v/publicar.mjs` sobre `905938a8`, às 18h14: `ENSAIO_VERIFICADO`, com o conjunto de arquivos
  de tela `8c725259…`.

**Publicação (autorizada pelo César às 20h29: "Pode publicar tudo"; antes, a ideia era esperar o fechamento):**
- O risco de publicar no expediente é pequeno, porque o que muda é só o destino depois do login. Nenhuma conta de
  equipe está ativa; a Atendimento volta à tela dela; estação touch e TVs seguem como antes, e a própria publicação
  confere isso.
- **1ª tentativa, 20h29: `NOT_PUBLISHED`.** A trava achou mais arquivos de tela alterados do que os 6 esperados
  (`assets alterados inesperados`). Nada subiu. A trava da linhagem foi liberada (0 linhas em `publicacao_trava`) e
  o lab foi restaurado. O recibo ficou como `RECIBO_REVISAO_0812_V.nao-publicado-1.json`.
- **Causa:** os arquivos de tela no ar (u) têm quebra de linha CRLF, porque saíram de um checkout no Windows. O Git
  guarda esses arquivos com LF e com o atributo `-text`, então qualquer cópia tirada do Git sai com LF. A cópia
  isolada da v diferia da u em todos os arquivos não tocados. Foi a trava funcionando.
- **Correção, sem tocar código:** a cópia foi refeita com os arquivos da u como estão no ar, mais os 6 da Central
  vindos do commit. O conjunto inteiro deu o mesmo SHA-256 do ensaio (`8c725259…`), ou seja, é o mesmo conjunto
  ensaiado. O código do servidor (os 3 arquivos novos) também é idêntico ao do ensaio.
- **2ª tentativa, 20h31–20h34: `PUBLISHED`, versão `fb69b398-6867-4618-8bc3-041ca5ac9c47`.**
  - 32 baterias verdes, entre elas `central_v` 110/110, os 25 mutantes da Central, `tata_conversa` 311/311,
    `acesso_setores` 93/93, `estacoes_telas` 49/49, `tv` 36/36 e `central_fontes_u` 55/55.
  - 18 conferências no ar, entre elas:
    - os 5 códigos das TVs são os mesmos da u;
    - os tokens da estação batem;
    - as ligações são as da u;
    - as cinco rotas originais estão preservadas;
    - a estação R6 está íntegra;
    - a Central sem sessão dá 303 para o login, o modelo nunca sai cru, e os arquivos dão 401 como os demais;
    - a linhagem tem a v como nova cabeça.

**Volta:** `wrangler versions deploy 2a29dff9-2f70-463c-bb4e-4ad171d8908b@100% --config wrangler.revisao-0812-u.json`.
Não há ordem a respeitar, porque nenhum contrato da ponte mudou.

**Não comprovado:**
- a Central **com sessão no ar**, porque não entro com senha de ninguém;
- conta de equipe ativa abrindo arquivos;
- login dos apps externos;
- TATÁ Caixa ao vivo. O caixa é lido pelo Remote Desktop Commander, só leitura e fora do expediente (D135).

R59, CP73, Gerencial V17 e um borderô novo aprovado não tinham registro neste computador: a investigação está na D135.

**Alternativas recusadas:**
- pôr a Central dentro do Delivery OS (o pedido era o contrário);
- SSO por token em URL ou cookie compartilhado com apps externos;
- link para o TATÁ Caixa pela nuvem;
- calcular de novo na Central o que o Assistente já calcula;
- liberar `.js`/`.css` para qualquer sessão, ou antes de a u decidir;
- afrouxar a trava de arquivos alterados para passar a 1ª tentativa, em vez de reconstruir o conjunto ensaiado.

### D134 — Usuários e acessos por pessoa na TATÁ Central (revisão 08/12-w): publicada, `f8039bf2` (08/12/2026, 20h40 SP)

**Pedido do César (08/12, depois da v):**
- nada de cartões fixos por perfil: o César cria e aprova usuários, define o perfil principal, aplica o padrão do
  papel, mostra ou retira módulos por pessoa, desativa, encerra sessões e vê o histórico;
- três camadas — visibilidade no menu, autorização efetiva e permissões internas;
- "Mostrar um cartão não pode conceder acesso automaticamente", e nada de "falsa centralização que apenas esconda
  cartões enquanto o usuário continua tendo acesso pelo endereço direto";
- a Kai respeita as permissões reais;
- estações touch, aparelhos vinculados, motoboys e códigos das TVs preservados;
- o Caixa segue exclusivo do computador do caixa, qualquer que seja a visibilidade.

Nada aqui responde a Q-004 nem toca manifesto npm, `.gitignore`, `src/entregas`, Copiloto M1, Home M1 ou o event log
da plataforma.

**Investigação: quem permite gestão central de verdade.**
- **Desta nuvem (Worker `tata-delivery-os`, contas no D1):** Delivery OS, Entregas (resumo), Salão, Previsões, Gestão,
  Relatórios. Aqui a autorização é imposta no servidor.
- **Login próprio, sem integração segura comprovada:**
  - TATÁ OS: papéis no banco dele, sem tela de usuários publicada (H1 em espera).
  - Academia: apelido + PIN, com `gerencia.html`.
  - Reservas: login único da equipe.
  - Avaliações: `/admin` pelo Cloudflare Access.
  - Portal Líderes: portão próprio.
  - TATÁ House: PIN por função.

  Para estes, a página diz "esconder o cartão não tira o acesso" e dá o caminho de administração.
- **TATÁ Caixa:** cartão sem link. Nada abre pela internet, com ou sem o cartão.

**O que mudou (entrada nova `worker-revisao-0812-w.mjs` + `acessos-w.mjs` sobre a v; detalhe em `TATA_CENTRAL.md`):**
- **D1, só acrescenta (`revisao-0812-w/acessos-w.sql`):**
  - `acesso_modulos` guarda só a diferença em relação ao padrão do perfil (mostrar/retirar);
  - `acesso_eventos` é o histórico de toda mudança, só acrescenta (gatilhos recusam UPDATE e DELETE);
  - o gatilho de guarda só aceita evento do César, pelo mesmo teste do `request_review_guard`, e recusa:
    - mirar a conta do dono;
    - nome, perfil ou e-mail inválido;
    - na conta Atendimento, qualquer coisa além de desativar, reativar ou encerrar sessões;
    - Gestão, Relatórios ou Caixa para estação coletiva;
  - o gatilho de aplicação muda `accounts`, `firebase_sessions` e `acesso_modulos` na mesma transação do evento.
    Desativar, mudar perfil e encerrar sessões sobem a `session_version` e apagam as sessões: o mecanismo que a n e a o
    já respeitam.
- **Autorização efetiva no servidor, inclusive pelo endereço direto:**
  - `/operacao-real` e `/api/operacao-real` exigem um módulo de operação;
  - `/api/previsao-diaria` exige Previsões;
  - `/historico` exige Relatórios;
  - `/api/historico/desempenho` exige Gestão ou Relatórios;
  - `/api/acoes/hoje` exige Gestão (ou Delivery OS na estação Delivery);
  - recusa: 403.

  Os dados da operação saem cortados por **lista branca** para conta de equipe:
  - `dispatch_overview` só com Entregas, `salao` só com Salão, o resto só com Delivery OS;
  - chave nova não classificada fica fora;
  - `ETag`, `Last-Modified` e `Content-Length` saem.

  A w renova a sessão de equipe ela mesma, como a o. Assim um token vencido não escapa do corte.
- **Central:** os cartões saem da lista efetiva (padrão do perfil + diferença), e `data-modulos` leva a mesma lista à
  página e à Kai. Sem Previsões, não há leitura de previsão; sem Entregas, Salão ou Delivery OS, não há item desses
  módulos.
- **`/central/usuarios`** (só o dono; quem não é dono vai para a Central, e POST dele é 403):
  - criar e aprovar (nome curto, perfil, e-mail; nenhuma senha passa por aqui);
  - aprovar ou recusar pedidos;
  - ativar conta pendente;
  - perfil principal;
  - tabela por módulo (no menu / acesso / dentro do app), com mostrar, retirar e voltar ao padrão;
  - desativar e reativar; encerrar sessões;
  - histórico.

  O POST exige Origin do próprio site, formulário de até 4 KB e nenhuma chave repetida. A página não tem script.

**Prova local:**
- `qa/acessos-w.test.mjs` **86/86**: DDL real de produção, gatilhos em SQLite, camada do Worker, Central,
  administração e Kai;
- `qa/mutantes-acessos-w.cjs` **35/35** mutantes pegos, com controle verde. Dois eram cegos na primeira rodada e o teste
  foi fortalecido: desativar sem subir a versão, e e-mail repetido mascarado pelo índice UNIQUE;
- `qa/central-v.test.mjs` 110/110 com os assets da w;
- **ensaio da migração** (`revisao-0812-w/migrar.mjs`) numa cópia local isolada do esquema real:
  - MIGRATED;
  - esquema existente idêntico: 13 objetos, mesmo hash;
  - segunda execução ALREADY_PRESENT;
  - estado parcial recusado;
  - no D1 local, o gatilho criou a conta, recusou outro ator e recusou UPDATE e DELETE do histórico.
- **Defeito pego antes de ir ao ar:** a lista dos seis objetos estava fora da ordem de `ORDER BY name` nos dois
  scripts. A trava da publicação teria reprovado contra o D1 real. Corrigida.
- Ensaio de `revisao-0812-w/publicar.mjs` sobre `20657424`, às 20h35, com a v já no ar: `ENSAIO_VERIFICADO`. Foram
  34 baterias verdes, entre elas `acessos_w` 86/86 com o servidor real do lab, 35/35 mutantes e `central_v` 110/110.
  Só 2 arquivos de tela mudam sobre a v (`central.js` e `inteligencia-tata.js`); conjunto `e0ec1027…`.
- A cópia isolada da w foi montada como a da v (D133): os arquivos de tela da v ensaiada, mais os 2 da w vindos do
  commit, iguais byte a byte a `20657424`.

**Migração no D1 de produção (20h34m52–20h35m13, `revisao-0812-w/migrar.mjs`): `MIGRATED`.**
- O arquivo tinha só as 2 tabelas e os 4 gatilhos `acesso_*` (SHA-256 `da15dd2c…`).
- As colunas que os gatilhos usam existem em `accounts` e `firebase_sessions`, e a conta do dono está no formato que
  a guarda exige.
- Os 6 objetos ficaram com o SQL do arquivo.
- O esquema que já existia ficou idêntico antes e depois: 30 objetos, mesmo SHA-256 `2a45a0c6…`.
- As tabelas novas estão vazias (0 e 0).
- Recibo: `MIGRACAO_ACESSOS_W.json` no lab.

**Publicação (autorização do César às 20h29, "Pode publicar tudo"; 20h37–20h40): `PUBLISHED`, versão
`f8039bf2-6be6-492f-a3bf-fecf1e6dd4b3`, volta `fb69b398` (a v).**
- 34 baterias verdes no pacote e nos arquivos copiados.
- 20 conferências no ar, entre elas:
  - o D1 tem os 6 objetos;
  - o servidor e os arquivos de tela são a v mais os acessos;
  - os 5 códigos das TVs são os mesmos;
  - os tokens da estação batem;
  - as ligações e as cinco rotas originais estão preservadas;
  - a estação R6 está íntegra;
  - a Central sem sessão dá 303 para o login;
  - **administração:** GET anônimo dá 303 para `/central`, POST anônimo dá 403, e o histórico ficou intacto
    (0 → 0 eventos).

**Depois da troca (leitura do D1, só consulta):**
- A saúde do caixa chegou às 20h40.
- A leitura do detalhe da operação teve uma **lacuna de 2min22**: a última antes da troca foi às 20h39m04 e a
  seguinte às 20h41m26. Daí em diante, numa série de 8 leituras, a idade ficou entre 5 e 32 s.
- A causa da lacuna **não foi estabelecida**. Ela coincide com a troca de versão, e na v não houve medida igual.
- Durante a lacuna, a Kai e a operação mostram "Sem leitura atual" e não preenchem nada.
- `acesso_eventos` e `acesso_modulos` seguem vazios: nenhuma pessoa foi alterada.

**Volta:**
- `wrangler versions deploy fb69b398-6867-4618-8bc3-041ca5ac9c47@100% --config wrangler.revisao-0812-v.json`;
- as tabelas novas podem ficar, porque a v não as lê;
- o histórico de acessos não se apaga (append-only).

**Não comprovado:**
- a administração **com sessão no ar** (não entro com a senha do César);
- conta de equipe ativa vendo o corte no ar: nenhuma está ativa;
- integração da autorização dos apps de login próprio, que **não existe** e a página diz isso.

**Alternativas recusadas:**
- esconder cartão sem impor no servidor (falsa centralização);
- banco ou serviço novo de identidade;
- SSO com os apps externos por token ou cookie compartilhado;
- editar `accounts` direto da página, sem evento;
- deixar chave nova dos dados da operação passar por padrão.

### D135 — Homologação real da TATÁ Central: correções da revisão 08/12-x, publicada, `da6e0434` (09/12/2026, 00h01 SP)

**Pedido do César (08/12, "Homologação real e correção da TATÁ Central"):** corrigir, simplificar e tornar útil o que
já existe, sem funcionalidade nova. Cada problema relatado foi reproduzido antes da correção. Nada aqui responde a
Q-004 nem toca manifesto npm, `.gitignore`, `src/entregas`, Copiloto M1, Home M1 ou o event log da plataforma.

**1. Kai parada em "Sem leitura atual" (com balão sumido e impressão muda).**
- Causa reproduzida: uma exceção dentro do desenho da tela, no `finally` da leitura do Delivery OS, matava o laço de
  releitura. Daí em diante não havia leitura nova até recarregar a página. A tolerância não foi aumentada.
- Correção (`operacao-real.js`): o desenho que falha é relatado e o laço continua. Sessão sem renovação (503 da
  sessão) não é mais descrita como leitor fora. A Central (`central.js`) lê pela validade da leitura (46 s, folga de
  1,5 s, retomada em 8 s, nunca abaixo de 4 s) e redesenha ao voltar para a aba: leitura vencida nunca aparece como
  atual.
- Prova: `qa/kai-leitura-tela.cjs` 14/14 (relógio controlado, falha de desenho injetada, recuperação sem recarregar).
- O visual aprovado das notificações não foi alterado. O balão sumia pela mesma causa. Nenhuma notificação fictícia
  foi gerada em produção.

**3. Delivery OS e Salão separados.** O Salão saiu das abas do Delivery OS e do menu Atendimento; entra pelo cartão da
Central. O endereço antigo (`menu=salao`) continua abrindo. `qa/casa-tata.test.mjs` 10/10.

**4. TATÁ OS.** O endereço da Central (`tata-os-p10-production.vercel.app`) serve, byte a byte, o conteúdo da branch
`feature/gagent-v4-bootstrap-gated-20261109` (6 de 6 arquivos por SHA-256). A atualização paralela é a linha H1
(branch `claude/loving-johnson-im1dpw` e o commit local `436115fd`, pacote R19): **não está publicada** e está em
espera até a janela do H1. A Central aponta para o ambiente oficial que existe; nada do trabalho paralelo foi
sobrescrito nem publicado.

**5. SAC "aguardando resposta".** Causa: por desenho, nada do SAC sai do caixa (fronteira registrada no recibo do SAC).
A nuvem mostra "—", que quer dizer não lido, nunca zero. A contagem completa existe no `/sac` do caixa. Levar um resumo
sem dados do cliente à nuvem muda essa fronteira: **Q-046**, `PAUSE`.

**6. Boqueta e conferência de volumes.** A bancada continua bloqueada até a homologação própria e não foi reativada.
Na navegação, Montagem aponta para Sacolas, onde já estão separados previsão, confirmado na montagem e aviso enviado.
A cópia "Pedidos com 2+ sacolas" saiu do menu. Os endereços antigos continuam abrindo.

**7. Sequência da comanda Teknisa.** Já é a referência principal quando há prova (`correspondencia_comprovada` ou
consulta comercial). Na leitura medida, 59 pedidos não tinham prova (44 sem contexto e 15 com complemento não lido) e
aparecem como "Comanda —". Nenhum vínculo foi inventado e nenhum código mudou.

**8. Impressão da praça.**
- O caminho do navegador funciona: um toque, uma impressão; na mídia de impressão só o bilhete aparece, com cabeçalho,
  praça e comanda, sem nome de cliente; o Chromium gera PDF real.
- Falha silenciosa encontrada: com a leitura parada há mais de 46 s, o toque não fazia nada. Agora diz por quê.
- Achado ao conferir: com a leitura em dia e a produção das praças não confirmada, o aviso dizia "nenhum item
  observado", o que era falso (praça vazia imprime o próprio bilhete). Agora diz que a produção não está confirmada e
  manda usar a comanda física.
- Prova: `qa/impressao-praca-aviso.cjs` 11/11; a versão anterior do texto reprova a verificação nova (10/11).
- O que acontece no caixa está em D136.

**9. Usuários e acessos (D1 de produção, só leitura, 08/12 23h5x, sem e-mail nem segredo).** 9 contas:
- ativas: `cesar` (Gerência, individual) e `atendimento` (estação Delivery);
- aguardando ativação: `binho` e `cinthia` (Gerência, individuais), estações `bar`, `delivery`, `salao` e `sushi`;
- bloqueada: estação `gerencia`;
- nenhuma exceção por pessoa (`acesso_modulos` vazio) e nenhum evento em `acesso_eventos`.
Onde se administra: `/central/usuarios` (só o César). Estações touch e TVs continuam pelos próprios códigos.

**10. Prazos.** Em ordem de ação: primeiro pedido a atacar, minutos passados ou restantes, praças do pedido; blocos
Atrasados, Próximos 5 min, A conferir, No prazo; resolvidos separados e fechados. Previsão e real seguem distintos.

**11. Entregas pela Central.** O cartão é o resumo da nuvem e diz isso. O console completo só abre no caixa, pelo
lançador (Q-045). Nenhum serviço local foi exposto e nenhuma coordenada vai à nuvem.

**12. Kai.** A faixa de indicadores saiu do painel. **Parcial:** o redesenho mais fundo com a ORIGEM não foi feito.

**Publicação da x:** `revisao-0812-x/publicar.mjs`, mesmas travas da w, base = w.
- Ensaio sobre `1f61f7ad` às 23h54: `ENSAIO_VERIFICADO`, 36 baterias verdes, entre elas `impressao_praca` 11/11,
  `kai_leitura` 14/14, `tata_conversa_tela` 129/129, `central_v` 110/110 e `acessos_w` 86/86. Só os 4 arquivos de tela
  mudam sobre a w. Servidor, D1, segredos e ligações: os da w.
- O primeiro ensaio (sobre `fb7f9e91`) reprovou em Sacolas 13/18 porque recebeu a leitura de hoje no lugar da leitura
  fixa de 05/12 que esse teste usa. Ao corrigir isso apareceu o aviso falso da impressão (item 8, L63). O recibo
  reprovado foi guardado com outro nome, não apagado.
- Publicação às 00h01 de 09/12, loja fechada: `PUBLISHED`, versão `da6e0434-20ff-47b7-ac18-e509ee1c8f06`, volta
  `f8039bf2` (a w). No ar: cinco rotas originais iguais; TV com CSP e 5 telas; Gerência, ações, histórico e saúde do
  caixa fechados para anônimo e outro site; Central sem sessão 303; administração 303/403 com histórico 0 → 0; estação
  Salão 200 e Delivery 503 `SOURCE_UNAVAILABLE` (a 5298 fecha às 23h05).
- Volta: `wrangler versions deploy f8039bf2-6be6-492f-a3bf-fecf1e6dd4b3@100% --config wrangler.revisao-0812-w.json`.
- Não medido: a continuidade da leitura logo depois da troca (na w houve lacuna de 2min22). Com a loja fechada não há
  leitura para medir; fica para a primeira leitura de 09/12.

**Não comprovado:** a tela com sessão no ar (não entro com a senha de ninguém); a impressão real numa impressora de
praça (D136).

**Alternativas recusadas:** aumentar a tolerância da leitura; recarregar a página sozinha; esconder o atalho de
impressão em vez de explicar; reativar a bancada da boqueta sem homologação; inventar vínculo de comanda; levar o SAC
à nuvem sem decisão.

### D136 — Leituras do caixa depois do expediente: borderô, Gerencial, ponte e impressão (08/12/2026, 23h43–23h50 SP)

Leituras únicas, só leitura, em janela oculta, pelo canal do caixa (CAIXA_MOOCA), depois do fechamento da 5298.
Nenhum arquivo financeiro foi aberto para escrita, nenhuma configuração mudou e nada foi impresso.

**Borderô (estrutura, nenhum valor de célula):** 118 planilhas lidas (81 distintas por SHA-256), 45 distintas em
Downloads.
- Os mais recentes são `BORDERO ITAIM atualizado em 01.12.2026` (2 cópias, salvo em 02/12 às 16h01; ALMOÇO 96 fórmulas,
  JANTAR 94, VBA `5373ec7e`) e `BORDERO ITAIM atualizado em 02.12.2026` (1 cópia, salvo em 02/12 às 14h05; ALMOÇO 93,
  JANTAR 95, VBA `157a0aec`). Mesmas 6 abas e dimensão `B1:AG34`; fórmulas e macros diferentes.
- O modelo do laboratório de fechamento (etapas 11 a 22) não é nenhum dos dois.
- Qual é o oficial é decisão do César: **Q-047**, `PAUSE`. Nada foi promovido.

**Gerencial V17:** não existe arquivo com esse nome em Documentos, Downloads ou Área de Trabalho. O único "v17" é o
roteiro de teste `testar_interface_gerencial_qa_v17.cjs` (laboratório, 25/11). Nada inventado.

**RC2 e RC4:** o RC4 está "INSTALADO_E_RUNTIME_VERIFICADO" desde 14/11 com uso financeiro **não liberado**
(homologação apenas); a autorização do César de 14/11 manda avançar com produção bloqueada até os gates (comparação com
o borderô oficial, turno real, persistência, backup, aprovação humana). O RC2 tem só o pacote e o app.

**Ponte 18998 e 19009:** as duas respondem `ok:true`, versão `SYNC-PILOTO-R1`, 0 itens. Isso prova só que respondem.

**Impressão no caixa:**
- Impressora padrão do Windows: `CAIXA` (Epson TM-T 203 dpi, USB), fila vazia.
- As praças têm Epson próprias na rede: COZINHA, BAR, BALCAOSUSHI 1 e 2, DELIVERY SUSHI 1 e 2. Às 23h4x,
  BALCAOSUSHI2 e DELIVERY SUSHI 2 estavam fora de linha (loja fechada).
- As filas de BAR (263) e DELIVERY SUSHI 1 (119) têm só trabalhos já impressos, guardados pelo Windows como histórico;
  nada preso.
- O atalho `Copiloto Itaim - Agora` abre o Chrome em modo app, com perfil próprio, sem impressão silenciosa: toda
  impressão passa pelo diálogo, e a impressora oferecida é a padrão, `CAIXA`.
- Consequência: o bilhete de praça impresso no caixa sai na Epson do caixa, salvo escolha manual. Automatizar o destino
  muda configuração ou cria funcionalidade: **Q-048**, `PAUSE`.
- Não comprovado: uma impressão real numa impressora de praça. Isso pede um toque humano na estação, com papel.

### D137 — Q-044 e Q-045 executadas: a ponte lê a Central de Entregas com o GPS ligado (09/12/2026, 01h00 SP)

Autorização do César, mensagem de 09/12: "Conclua a comunicação entre a Central de Entregas e a Kai sem desligar o
GPS" (Q-044) e "Investigue uma forma segura de disponibilizar as funcionalidades correspondentes a cada perfil,
preservando o console local, GPS e permissões" (Q-045).

- **Exceção estreita no lançador** `abrir-entregas-itaim.cjs` (trava da P3). Só uma 5ª conta `ponte-nuvem`, com papel
  `operador_expedicao`, muda a checagem. Qualquer outra configuração se comporta como antes, e o desligamento do GPS
  recusa enquanto essa conta existir.
  - Instalada no caixa às 04h00Z, com SHA-256 conferido e cópias `.antes-q045`.
  - No caixa, o teste deu 67/67 antes e 69/69 depois; os mutantes foram 8/8 pegos.
  - Arquivos `ponte-q044/trava-ponte-q045.cjs` e `ponte-q044/teste-trava-q045.cjs`, commit `e3bc76ca`.
- **`executar-q044.cjs`:**
  - `--ensaio` deu PRONTO: 0 viagens abertas e conta inexistente.
  - `--executar`: conta da ponte emitida, com o código guardado só no caixa e nunca impresso.
  - A 5195 foi religada pelo lançador oficial, com GPS ligado. Depois: Central 200, kit-0013 ok, supervisor 8/8.
- **Não provado:** a volta prevista chegando à Kai numa viagem real. Às 01h00 não havia viagem aberta; a prova é da
  primeira viagem do expediente. Até lá, a Kai declara o limite.

### D138 — Q-046: resumo do SAC na nuvem, revisão 09/12-y publicada, `52fa1c27` (09/12/2026, 07h21 SP)

- **O que sobe:** um bloco opcional `atendimento`, de chaves fechadas, no pacote assinado da ponte, com:
  - conversas do dia aguardando resposta;
  - não lidas;
  - espera da mais antiga;
  - conversas de dias anteriores, contadas à parte;
  - um marcador de lista parcial;
  - os códigos iFood que o próprio Gestor vincula.

  Nenhum nome, telefone ou texto de conversa.
- **Validação:** na ingestão, o bloco é conferido contra a captura; na leitura, contra o relógio (180 s).
- **Acesso:** classificado só sob Delivery OS. A TV e as estações coletivas mantêm as próprias listas.
- **Cartão do SAC na nuvem:** diz "pelo menos" quando a lista é incompleta e separa os dias anteriores. Sem bloco,
  segue "—" (não lido, nunca zero).
- **Kai:** só levanta o SAC para conversa não lida ou cliente de pedido em andamento, nunca na produção ou no salão.
- **Troca:** 3 arquivos do servidor (receptor, modelo de visão e classificação de acesso), commit `266d8b16`.
- **Testes:** contrato 44/44, tela e Kai 22/22, mutantes 20/20 com nenhum cego.
- **Recibo** `RECIBO_REVISAO_0912_Y.json`: pacote `555d7b78`, rotas antes = depois. A estação Delivery deu 503
  SOURCE_UNAVAILABLE às 07h21, com a 5298 fechada (por desenho, não é queda). Volta: x `da6e0434`.
- **Ponte do caixa:** o pacote `caixa-atendimento-0912/` (commit `a7a019ae`, teste da fonte 21/21) **não foi instalado**,
  porque o caixa estava fora de alcance. Na próxima janela de loja fechada:
  1. `instalar-atendimento.cjs --ensaio`, `--instalar` e `--conferir`;
  2. conferir a ingestão 200 com o bloco, e desfazer se vier 403;
  3. rodar `teste-atendimento-fonte.mjs --vivo`.

### D139 — Q-047 e Gerencial V17: o borderô em uso é um modelo só, e o V17 existe (corrige D136) (09/12/2026, 00h50 SP)

Leitura só de estrutura no caixa, sem nenhum valor de célula. Os arquivos não saíram do caixa e nada foi aberto para
escrita. A impressão do modelo usa SHA-256 truncado de fórmulas, entradas, código das macros (módulo a módulo) e
estrutura:

| Arquivo | SHA | Modelo | Fórmulas digitadas por cima |
|---|---|---|---|
| `BORDERO ITAIM atualizado em 26.11.2026 (1)` | `53e050b8` | `f9fab62f` | 2 |
| `BORDERO ITAIM atualizado em 26.11.2026 atualizado (1)` | `310383c0` | `f9fab62f` | 2 |
| `BORDERO ITAIM atualizado em 01.12.2026 (1)` | `dc24612b` | `f9fab62f` | 7 |
| `BORDERO ITAIM atualizado em 02.12.2026` | `dfc6e693` | `f9fab62f` | 5 |
| `MODELO_OFICIAL_V2` (laboratório de fechamento) | `629ec201` | `f9fab62f` | 2 |
| `MODELO_ORIGINAL_25112026` | `16e07297` | `39c506ed` (fórmulas diferentes) | 2 |
| `BORDERO ITAIM Atualizado Novembro` | `5d480eb8` | `aad34c53` (modelo anterior) | 2 |

- **Resposta da Q-047, por fato medido:** os arquivos de 01/12 e 02/12 são preenchimentos do dia sobre o modelo de
  26/11. Esse modelo é o mesmo `MODELO_OFICIAL_V2` do laboratório.
  - D136 errou ao dizer "fórmulas e macros diferentes" e "nenhum dos dois é o modelo do laboratório". O hash do binário
    do VBA muda a cada salvamento, mas o código das macros é idêntico (`f2bd7caf`). A diferença na contagem de fórmulas
    vem de células em que se digitou um número por cima da fórmula.
- **Diferença objetiva para o César:**
  - em 01/12, 3 fórmulas do ALMOÇO e 2 do JANTAR foram substituídas por valores digitados;
  - em 02/12, 3 do JANTAR;
  - os rótulos da aba APP diferem (1 a 7 células).

  Se o preenchimento pode sobrescrever fórmulas é regra de preenchimento, e quem decide é o César. Nada foi corrigido
  em arquivo.
- **Continua valendo:** nenhum borderô foi promovido, e o TATÁ Caixa (RC4) segue em homologação. A produção financeira
  continua bloqueada até os portões de 14/11.
- **Gerencial V17:** o arquivo existe. D136 errou porque a busca não desceu às subpastas.
  - `TATA_GERENCIAL_V17_APRENDIZADO_LAB.xlsx` (SHA `cbdf50c8`, 25/11 14h19, 21 abas, de DIA e MÊS até PREVISÃO e
    RENTABILIDADE) está em `Documentos\TATA_CAIXA_GERENCIAL_QA_20261124\CP19_TRANSFER_…\pacote` e em
    `…\PONTE_V13_43137ab1\LAB\V17_QA`.
  - A linha de implementação pelos recibos dos checkpoints:
    - CP18 e CP19 (25/11);
    - CP58 Gerencial ativado (26/11, 02h26): `PILOT_DEPLOYED_VERIFIED`, escopo `PILOT_TREINO`, sem escrita
      financeira, 13 fotos, testes 11 de navegador e 12 de lógica;
    - CP67 Gerencial Inteligente V3: candidata pronta, não instalada;
    - CP69 fechamento por data: `PILOT_TREINO`, 60 checagens, e-mail não enviado;
    - CP73 fila SMTP em QA;
    - CP75 serviço de e-mail ativado (26/11, 14h57).
  - O V17 é de laboratório e treino, e nada dele foi promovido.

### D140 — Q-048 e entrada de Entregas: um toque imprime o bilhete pedido, e o menu abre o console, revisão 09/12-z, `5959a209` (09/12/2026, 07h51 SP)

**Q-048.** Defeito reproduzido antes de corrigir. Com os eventos reais de impressão do Chromium, o bilhete rápido da
praça imprimia o aviso "Leitura indisponível ou alterada. Gere uma nova prévia." nas 5 praças.
- **Causa:** o `beforeprint`, disparado dentro do `window.print()`, conferia o bilhete como se fosse a prévia da
  seleção. O teste antigo trocava `window.print` por um contador e nunca via isso.
- **Correção:**
  - o bilhete rápido não passa pela conferência da prévia;
  - a impressão da seleção consome a prévia: um clique gera um documento, e outra cópia pede nova prévia;
  - a tela diz "Enviado à impressão às HH:MM".
- **Mantido:** a impressora padrão do Windows (`CAIXA`), sem roteamento para as praças, e as 7 opções de relatórios.
- **Prova:** `qa/impressao-um-toque.cjs` com o print real do Chromium. Conta a chamada a `print()` e o `beforeprint`, e
  fotografa o papel no `afterprint`. Resultado: 20/20, contra 14/20 no arquivo anterior. Mutantes 4/4 pegos, incluindo
  o da praça mandando imprimir duas vezes. Também passaram praça 11/11 e médias 51/51.
- **Não provado:** papel saindo numa impressora real. Isso pede um toque humano na estação.

**Entrada de Entregas (Q-045).** O cartão Entregas da Central abre o console da 5195 no caixa
(`http://127.0.0.1:5195/console/`) em aba nova, sem Referer e sem nada no endereço.
- O console tem login próprio por código de perfil (operador de expedição, motoboy, gerente, líder): o cartão não dá
  acesso, e diz isso.
- No mesmo cartão ficam a Central de acompanhamento (`/central/`) e o resumo da nuvem, para qualquer aparelho.
- A regra antiga, "nenhum link local", virou lista fechada: só esses dois endereços, só no cartão Entregas e só para
  quem tem o módulo (dono, gerência e delivery, ou quem o César liberar).
- **Prova:** central-v 112/112, acessos-w 90/90, mutantes 30/30 e 37/37.
- O Chromium 149 com Local Network Access abre o link de página pública para o loopback e não manda Referer.
- **Limite:** num celular, o endereço local não abre. O cartão diz que ele abre só no computador do caixa e mantém o
  resumo da nuvem ao lado.

**Publicação.**
- O ensaio `ENSAIO_VERIFICADO` deu 40 baterias verdes e nenhuma pulada, pacote `0d8c936d`. O primeiro ensaio reprovou
  antes de qualquer teste, porque o marcador acentuado não é achado no pacote; o recibo foi guardado com o nome
  `ENSAIO_REVISAO_0912_Z.reprovado-1-marcador.json`.
- No ar: `PUBLISHED`, versão `5959a209`, às 07h51 SP (10h51Z); pacote `0d8c936d`, assets `10fc47a7`, manifesto `68e334ab`. Rotas antes = depois (200, 303, 401, 405, 403); TV com CSP nas 5 telas; portão: outra origem 403, `/usuarios` e ações 401; Central sem sessão: 303 para o login, arquivos 401. A estação Delivery deu 503 `SOURCE_UNAVAILABLE` às 07h51, com a 5298 ainda fechada (por desenho, como na y). Volta para a y `52fa1c27`.

### D141 — Comandas: os pedidos sem vínculo comprovado com a sequência Teknisa (09/12/2026)

Leitura de 05/12 (corpo fixo, observado em 06/12 às 00h06Z): 244 pedidos de entrega, 187 com sequência comprovada e
57 sem.
- **41 sem sufixo, com o complemento não lido pela Teknisa:** o contrato só deixa sair `native_suffix` com
  `correspondencia_comprovada` (`contrato-detalhado-embalagens-r2.candidate.mjs:85`).
- **16 sem contexto:** `gestor.classe` nulo e estado UNKNOWN.
- Nenhum código curto se repete no dia. O D135 mediu 59 (44 + 15) em outra leitura.
- **Recuperar pela fonte original:** a sequência é calculada no caixa, antes da pseudonimização, pelo produtor da 5397
  e da ponte, que não tem cópia neste repositório. Há dois caminhos, e os dois exigem o caixa:
  - ampliar a reobservação da consulta comercial para os 16;
  - provar a correspondência dos 41 na origem.

  Nenhuma correspondência foi inventada por nome, horário ou valor. Fica para a janela de loja fechada.

### D142 — TATÁ OS e H1: o atalho da Central continua no oficial (09/12/2026)

- **Produção:** `tata-os-p10-production` serve a release `d1ef5bc6`, com Last-Modified de 05/12 às 03h56 GMT.
- **H1:** a ponta remota (`claude/loving-johnson-im1dpw` = `5541cdbc6`, 08/12 09h58Z, "checkpoint de implantação depois
  do ensaio real de restore") não está publicada.
- O link da Central aponta para a publicação oficial, e por isso não há atalho desatualizado. Nada foi sobrescrito no
  trabalho paralelo.
- Quando a H1 for publicada, a homologação confere se o endereço oficial mudou; o link só muda se mudar.

### D143 — Kai: reformulação visual com ORIGEM, Visual Director e Motion Director, revisão 09/12-aa, `ea8f9d38` (09/12/2026, 08h16 SP)

Pedido do César em 09/12: "Quero uma experiência realmente refinada, intuitiva, dinâmica e contextual. Retirar uma faixa
de indicadores não é suficiente. Preserve integralmente as notificações aprovadas."

**ORIGEM.**
- **Mantido:** o motor (`tata-conversa.js`, byte a byte), os fatos, o vocabulário Agora, Estimativa, Previsão, Fazer e
  Limite, e a autoridade humana.
- **Descartado:** a forma do painel, que tinha uma prioridade só, texto permanente demais e movimento em laço.

**Visual.**
- No topo, uma atenção soberana e uma ação, como antes.
- Logo abaixo, os outros pontos de atenção do motor:
  - até três, na ordem de peso;
  - quietos, com um ponto âmbar ou coral;
  - cada um tocável (≥ 48 px). O toque abre o próprio ponto, com o que foi visto e o que fazer, no texto do motor.
- Os números da resposta usam fonte mono tabular (`--org-mono`), sem tocar no escape do HTML.
- As fontes e a legenda saíram da tela permanente para "Como a Tatá sabe". Nada some: cada abertura do painel começa
  recolhida.

**Movimento.**
- A Kai não tem mais laço de transform: o "respirar" de idle e observe e o "conferir" infinito saíram.
- O ambiente em laço é só de opacidade: o piscar em idle e o anel de atenção em observe.
- "Conferir" acontece duas vezes, na mudança de estado.
- A frase do topo que mudou com o painel aberto se acende uma vez.
- Durações e curvas são os tokens do Organismo (`--org-troca`, `--org-chegada`, `--org-resposta`, `--motion-*`), não
  literais.
- Com movimento reduzido, nada se anima. O anel novo foi incluído na regra.

**Preservado:** o balão `#tata-assistente`, o ciclo de vida das notificações, `ciclo-pedido.js`, `assistente-turno.js`
e o CSS delas. O diff de CSS só toca `.tata-kai`, `#tata-perguntar` e `#tata-conversa` (D129).

**Prova:** ensaio `ENSAIO_VERIFICADO` em `db604613` e publicação `PUBLISHED` às 08h16 SP (11h16Z), versão `ea8f9d38`, com 40 baterias verdes nos dois, entre elas `tata_conversa` 315/315, `tata_conversa_tela` 147/147, `mutantes_tata_conversa` 36/36, `tata_kai` 42/42, `kai_leitura` 14/14, `assistente_ciclo` 28/28, `atendimento_tela` 22/22 e `impressao_um_toque` 20/20. Servidor idêntico ao da z (pacote `0d8c936d`); assets `b31ec679`, só os dois arquivos travados mudaram. Rotas antes = depois (200, 303, 401, 405, 403); Central sem sessão 303; estação salão 200 e Delivery 503 `SOURCE_UNAVAILABLE` (5298 fechada às 08h16, por desenho). Os dois arquivos novos são servidos só com sessão (401 anônimo), então a igualdade servida = testada vem do manifesto do upload, não de uma leitura anônima. Sonda de estabilidade depois da publicação: OK às 08h17

**Testes reforçados, sem afrouxar:**
- "recolhido, a Kai respira" virou "a Kai está viva, com ambiente só de opacidade". Continua exigindo animação e agora
  também que nenhum laço anime outra propriedade.
- Novas checagens:
  - fila (contagem igual a "Mais N pontos", ordem, ≥ 48 px);
  - toque no ponto;
  - "Como a Tatá sabe" recolhido ao abrir e ao reabrir;
  - sem laço de transform com o painel aberto;
  - alvos e texto dentro de "Como a Tatá sabe";
  - mono sem quebrar entidades, na unidade, e pela fonte calculada na tela (`IBM Plex Mono`, `tabular-nums`).
- Unidade: 311 → 315, com 4 verificações novas (mono, fila, fila vazia, ponto aberto). A mensagem do commit `0d1d83aa`
  diz "3 new unit checks": são 4.
- A tela nova contra a Kai antiga dá 123/144 e reprova nos pontos esperados: fila, mono, "Como a Tatá sabe" e laço de
  transform. A nova dá 147/147.

**Não comprovado:** a preferência do César pela forma nova (checkpoint visual humano) e a Kai num aparelho real da
loja. Rollback: a z, `5959a209`.

### D144 — Pendências técnicas de 09/12: comandas, Reservas, TATÁ OS/H1, borderô V2 e Gerencial V17, leituras de dia (09/12/2026, 08h40–09h30 SP)

Pedido do César em 09/12: "Para o TATÁ Caixa, utilize o MODELO_OFICIAL_V2 como referência estrutural, preservando as
fórmulas e macros. [...] Não deixe investigações somente de leitura para a noite quando puder executá-las com segurança
durante o dia." Tudo abaixo foi leitura: nada mudou no caixa, na nuvem, no Teknisa, no SQL Express nem em arquivo
financeiro. No caixa, só scripts de leitura em `Documents\TATA_LEITURAS_0912`.

**Borderô: o MODELO_OFICIAL_V2 é a referência (decisão do César, resolve o resto da Q-047).**
- **Macros do V2:** só `Macro2` (Ctrl+Shift+B) e `Macro5` (Ctrl+Q), que selecionam faixas e dão `ClearContents`.
  Nenhuma envia, imprime, salva ou abre arquivo.
- **Homologação estática** (pela extração estrutural, sem valores):
  - as faixas das duas macros cobrem todas as células de entrada do ALMOÇO (341) e do JANTAR (344);
  - no JANTAR, nenhuma fórmula está nas faixas;
  - no ALMOÇO, a `Macro5` inclui `E2`, que é `=TODAY()`, numa aba protegida. O efeito real (erro 1004 ou data apagada)
    só se mede no Excel: vai para a rodada isolada da noite (D145). As macros não são alteradas.
- **Correção da D139:** em 01/12 e 02/12 nenhuma fórmula do V2 virou valor. É o inverso: células de **entrada**
  receberam somas digitadas (`=a+b`):
  - 01/12: 3 no ALMOÇO e 2 no JANTAR;
  - 02/12: 3 no JANTAR;
  - mais os rótulos da aba APP.

  Os valores dessas somas não foram registrados.
- **MODELO_ORIGINAL_25112026 x V2:** a diferença está na linha 24 (totais) das duas abas.
  - No V2, `E24` soma também `L5`, `N5`, `Q5` e `H5`.
  - No V2, `F24:Q24` não somam a linha 8.

  É a correção estrutural que o V2 carrega.

**Gerencial V17.**
- A bancada de 25/11 (`testar_interface_gerencial_qa_v17.cjs`) tem a última rodada PASS em todas as suítes. Entre elas
  está `BORDERO25_V2_QA2` (20/20), que usou este mesmo MODELO_OFICIAL_V2 (`LAB\BORDERO_25NOV_V2_QA`).
- O modelo do V17 (`cbdf50c8`) e o adaptador (`a95892b1`) seguem iguais. O app de treino que a bancada fixa
  (`96c28a28`) **mudou** em 26/11 às 17h54 (`613f5f86`), por isso o PASS de 25/11 não vale para o app atual.
- Rodar de novo se justifica, numa cópia isolada (`HOMOLOG_V17_0912`), com o hash atual e o V2 no lugar do
  "NOVO em branco". É navegador e Excel no caixa: fica para a noite (D145).

**Comandas (59 de 08/12 e 57 de 05/12): causas medidas, sem inventar correspondência.**
- **41 (`complemento_nao_lido_pela_teknisa`):** a identidade da comanda já é comprovada pela regra do produto
  (`src/platform/leitura/conciliacao-gestor-teknisa.ts`: mesmo código curto, abertura até 10 min do PLACED, origem iFood,
  candidato único). Os itens também conferem; só os complementos do iFood não aparecem como linha na Teknisa. O
  contrato retém a sequência de propósito. Liberar é regra de evidência: **Q-049** (`PAUSE`).
- **16 sem contexto:**
  - 14 são os pedidos **mais antigos** do dia (início do almoço, cerca de 9 h antes da leitura das 21h06). O Gestor do
    iFood já os tinha tirado do próprio armazenamento local ("cobertura pode variar"). Como o produtor refaz o contexto
    a cada leitura, o par se perde.
  - 2 estão no meio do dia, também sem contexto do Gestor.
  - Pela fonte original, o lado do Gestor de 05/12 não existe mais: recuperar esse dia é impossível sem inventar.
  - Daqui em diante, guardar no caixa o par já comprovado do dia é mudança no produtor e fica com a Q-049.

**Reservas:** a fonte foi achada pelo pacote público da página de login: o Supabase `tatasushi`, criado em 10/06/2026,
véspera do Dia dos Namorados. Hoje ele está **INACTIVE** (pausado), então não existe reserva viva para ler. Nada foi
reativado. Reativar ou tirar o cartão é decisão: **Q-050** (`PAUSE`).

**TATÁ OS e H1:** nada mudou desde a D142.
- Produção: release de 05/12 (`Last-Modified` 03h56 GMT).
- H1: `claude/loving-johnson-im1dpw` = `5541cdbc`.
- O checkpoint da H1 diz que o desenvolvimento acabou e que falta **uma mensagem do César autorizando a janela
  produtiva** (pausa da Vercel, troca de senha, travas, aplicação D1 47, rollback por LSN). A janela é conduzida pela
  sessão paralela.
- A Central continua no endereço oficial: não há atalho desatualizado a corrigir.

**SAC (Q-046):** a ponte do caixa é instalação, não leitura, e fica para fora do expediente (D145).

**Não comprovado:** o efeito da `Macro5` no ALMOÇO; a bancada do V17 com o app atual; a ponte do SAC instalada.

### D145 — Gestor atualizado sem incompatibilidade; reservas do Get In na nuvem e na Kai (ab); Q-049 na nuvem (ac); pacotes noturnos do caixa (09/12/2026, 10h–13h50 SP)

Pedidos do César em 09/12: verificar se a atualização visual do Gestor afetou leitores, integrações e automações; Q-049
("apresentar a sequência Teknisa quando a identidade da comanda estiver comprovada, sinalizando separadamente que os
complementos não foram conferidos. Preserve localmente os vínculos comprovados"); Q-050 ("não reative o banco antigo do
Dia dos Namorados. Investigue a verdadeira fonte das reservas"); e "Garanta que as reservas do Get In alimentem a
inteligência compartilhada e que a Kai utilize informações atualizadas. Reserve a janela noturna exclusivamente para
intervenções que realmente exijam a operação parada."

**Gestor: sem incompatibilidade (nada alterado no leitor).** Medido durante o almoço, pela leitura e não pelo HTTP 200:
14 pedidos do dia lidos com itens e claims (CONFIRMED, GOING_TO_ORIGIN, READY_TO_PICKUP, DISPATCHED), 11 correspondências
comprovadas e 3 `complemento_nao_lido_pela_teknisa`; `gestor_status` (fonte `LOCAL_5397_GESTOR_VM`) com 15 ativos,
coerente com os claims; `delivery_health` HEALTHY; Prontos com origem GESTOR. No DOM novo as lanes e o botão "Conversas
com clientes" seguem; o código aparece sem `#`. **Não observado:** cancelamento (nenhum no dia).

**SAC — defeito antigo achado na mesma investigação (8c1cae80).** O contexto de canais do Sendbird não tem `hasNext`;
o fim da lista está em `channelListQuery._hasNext`. Desde 06/12 a lista nunca se declarava completa. Corrigido no
repositório (26/26; o código antigo reprova 2 casos, inclusive a forma medida). A cópia viva na 5397 é a anterior
(sha `2357683d`): a troca exige reiniciar a 5397, então vai para a janela noturna (instalador `4dc5ffdb`, com backup e
desfazer; reinício pelo `instalar-sac-loja.cjs reiniciar` já homologado).

**Q-050 respondida — a fonte real das reservas é o Get In.** O caixa já coleta o Get In em leitura (tarefas TataGetinD1,
20h50 e 00h00) e arquiva o agregado do dia seguinte em `reservas-agregadas` (só contagens por turno, confirmadas e
pendentes). A nuvem não o recebia. O Supabase antigo **não** foi reativado.
- **Nuvem, revisão ab** (`8401628a`, no ar `a065b7b1`, volta `ea8f9d38`): a mesma ingestão assinada da previsão
  aceita o envelope `tata.reservas.signed.v1` (Ed25519 com a chave da ponte; contrato de chaves exatas, só contagens,
  `authority:false`, escopo `VISIBLE_RESERVATIONS_NOT_ATTENDANCE`; coleta imutável). Uma tabela aditiva no D1,
  `reservas_dia_r1`. A mesma leitura `/api/previsao-diaria`, com a mesma permissão de Previsões, devolve `reservas`
  (erro vira nulo, nunca zero). A Kai responde "quantas reservas temos?", põe a linha no panorama e diz o limite:
  reserva registrada não é comparecimento nem capacidade, e reserva feita depois da coleta não aparece.
- **Caixa:** `reservas-publisher-r1.mjs` (com o assinante e a chave DPAPI que a ponte já usa) enviou 09/12 (4
  reservas, 12 pessoas) e 10/12 (3 reservas, 19 pessoas): ACEITO; a repetição deu JA_ACEITO; o D1 tem as 2 linhas.
  Tarefa oculta `TATA Reservas Publicador R1` às 21h10 e 00h20 (depois do arquivador), rodada uma vez com resultado 0.
- Provas: `reservas-dia-r1` 60/60 com SQLite e Ed25519 reais, 16 mutantes zero cegos, Kai 315/315, bateria inteira
  verde no ensaio e na publicação; no ar, outra chave 403, campo pessoal 400, leitura anônima 401, nada gravado.
- A primeira tentativa de publicar da cópia limpa foi recusada pela própria trava (`NOT_PUBLISHED`): o Git guarda LF e
  o ar tem CRLF (o mesmo da D133). A cópia foi alinhada só no fim de linha, arquivo a arquivo com conteúdo idêntico.

**Q-049 respondida — nuvem publicada, caixa à noite.**
- **Nuvem, revisão ac** (`a91cade1`, no ar `cb9ab068`, volta `a065b7b1`): o contrato aceita o sufixo também para
  `complemento_nao_lido_pela_teknisa` e segue recusando toda outra classe e sufixo repetido; a identidade mostra a
  sequência com o aviso à parte "complementos não conferidos". Impressão, embalagens, SAC e ações continuam exigindo
  a correspondência comprovada. `q049` 17/17 (o contrato antigo reprova o caso novo). Uma tentativa ficou
  `NOT_PUBLISHED` porque a Cloudflare ainda não achava a versão recém-enviada; nada foi ativado e a ab seguiu 100%.
- **Caixa (pacote `cc495777`, 16/16):** o produtor vivo foi reconstruído byte a byte (sha `110b917b`) e muda numa
  linha. O capture descarta o `order_context` inteiro se o contrato local o recusar, então produtor e contrato do caixa
  trocam juntos. Os vínculos com sequência ficam num arquivo diário só do caixa (ref, revisão, código curto,
  sequência, classe), que só acrescenta e nunca sai dali. Instalador com SHA-256, backup e desfazer. Ponte e capture
  são processos curtos: valem no ciclo seguinte, sem reinício — mas é troca no caminho vivo da leitura, então vai para
  a janela noturna. Até lá a tela fica igual a antes.

**Janela noturna (tarefa `3fd8a341`, 23h41):** ponte do SAC (Q-046), Q-049 no caixa, correção do SAC na 5397,
borderô V2 e Gerencial V17 em cópias isoladas. Só o que exige a operação parada.

**Não comprovado:** a leitura autenticada da Kai no ar (não entro com senha de ninguém; provado na bancada e pela linha
no D1); reservas feitas depois da coleta da véspera; comparecimento; cancelamento no Gestor novo; a Q-049 e a correção
do SAC rodando no caixa.

### D146 — Reservas do Get In na Gestão, sem tocar no motor preditivo; cartão Reservas e /eventos no Get In (revisão ad) (09/12/2026, 14h–14h35 SP)

Pedido do César em 09/12: "Confirme se as reservas do Get In estão disponíveis também na Gestão e no motor preditivo
[...]. Não invente relações nem altere o motor preditivo homologado sem comprovar melhoria. Confira também se o cartão
Reservas da Central ainda aponta para o sistema antigo do Dia dos Namorados. Se estiver, substitua pela entrada correta
das reservas atuais, respeitando as permissões."

**O que estava (medido antes de mexer):**
- Gestão: a tela Previsões já lia `/api/previsao-diaria`, que traz as reservas desde a ab, mas não as mostrava. O
  bloco "Reservas visíveis" do painel por setor lê `setorial.contexto.reservations`, que nenhum produtor preenche.
- Motor preditivo: o estudo homologado no caixa grava `context.reservations: NOT_USED_UNCALIBRATED`, e a previsão
  de chegadas grava `external_context.reservations: null`. O motor não usa reservas.
- Base para calibrar: 16 dias de agregado (25/11 a 10/12), de 0 a 36 pessoas por dia, só a coleta da véspera.
  Isso dá cerca de 2 dias por dia da semana. Não há como comprovar melhoria; **o motor não foi alterado**.
- Capacidade: continua sem fonte (Q-009). O cruzamento reservas × previsões × capacidade fica declarado, sem estimativa.
- Cartão Reservas da Central: apontava para `tatasushireservas.vercel.app/login`, o app do Dia dos Namorados (Supabase
  pausado). O ensaio achou um segundo atalho: a página `/eventos` (Gestão › Configurações › Eventos e reservas, só
  gerência) abria o mesmo app.

**O que mudou (revisão ad, `40287363` + `87f09753`, no ar `999c6206`, volta `cb9ab068`):**
- Previsões: bloco "Reservas · Get In" ao lado da previsão, com hoje e amanhã, só contagens, a hora da coleta e os
  limites (véspera; não é comparecimento nem capacidade; a previsão não usa reservas). A tela reaproveita a mesma
  validação da Kai (`reservasDoDia`), sem regra nova. Ausência aparece como "sem leitura", nunca zero.
- Inteligência da Central: os motivos de "reservas × previsões × capacidade" e "clima × reservas" passaram a dizer o
  estado atual.
- Cartão Reservas e `/eventos` abrem `https://operacional.getin.app/` ("Get In - Manager"), o mesmo endereço que a
  coleta do caixa lê. Os perfis não mudaram (dono e gerência no cartão; `/eventos` depois do corte da gerência, 401
  sem sessão). O Get In decide o acesso com o próprio login; mostrar o cartão não concede nada.
- Provas: `reservas-gestao-ad` 23/23 (vermelho contra o código que estava no ar), Central 112/112, acessos 90/90,
  Kai 315/315, telas 147/147. Bateria inteira verde no ensaio e na publicação. O pacote é recusado se ainda citar o app
  antigo. Sonda OK com a ad.

**Não comprovado:** a tela de Previsões e o cartão com sessão no ar (não entro com senha de ninguém); o login no Get In.

### D147 — Horários do Delivery na Kai e na tela; supervisor acusa falha no expediente (revisão ae) (09/12/2026, 15h20–15h55 SP)

Pedido do César em 09/12: "Aplique os horários operacionais também à Kai e ao Delivery OS, diferenciando pausa
programada, falha de leitura e ausência real de pedidos. Reaproveite o supervisor existente para identificar falhas durante
o expediente em poucos minutos [...]. Confira automaticamente a retomada do Delivery às 18h. Não altere o leitor nem a ponte."

**Reproduzido antes:** às 15h18 a sonda viu o Delivery em 503 e acusou como se fosse falha. Lendo o caixa: a 5298 estava no
ar e a ponte passou a `SALON_ONLY` às 15h00m12, sem erro, como em 07/12 e 08/12 (15h00) e em 05/12 e 06/12 (16h30). As
janelas da ponte são 11h00–15h00 de segunda a sexta, 11h00–16h30 no sábado e no domingo, e 18h00–23h20. A tela do Delivery
já usava essas janelas, mas a Kai não: na pausa ela dizia "Leitura parcial", com as mesmas palavras de uma falha
(controle negativo do teste novo, 17/24 no código anterior).

**O que mudou (revisão ae, `da6ee0b2`, no ar `72b5cf67`, volta `999c6206`):**
- `surfaces/janela-delivery.js`: uma regra só, para a tela e a Kai, com as janelas que a tela já usava (iguais minuto a
  minuto numa semana inteira). Estados: pausa programada (não é falha e não diz se há pedidos); retomando (10 min depois
  de abrir); falha de leitura (no expediente, sem lista recente nem prova do leitor); leitor em dia (sem lista, mas com a
  saúde assinada provando leitura recente: não afirma zero); sem pedidos (lista lida há até 3 min, vazia); com pedidos.
- Tela do Delivery: o texto sem lista vem da regra, e a lista vazia diz o estado explícito.
- Kai: sem a lista de preparo, a síntese e cada resposta começam dizendo se é pausa, retomada ou falha. O visual não mudou.
- Supervisor do caixa (passa a cada 5 min): lê só a última linha do diário `health-r90` que a ponte já grava. No
  expediente, sem `BOTH` aceito por duas passadas (~10 min), abre falha crítica e aviso à Gerência, pelo caminho de avisos
  que já existe; nunca religa nada. Instalação na janela noturna, por `instalar-supervisor-ae.cjs` (SHA antes `ecca9f65`,
  conferido no caixa às 15h30; depois `419ff403`, backup e volta).
- Retomada: a sonda agora marca o 503 como pausa, retomando ou falha pela mesma janela, e confere a volta às 11h13 e
  18h13 (sessão).
- Provas: `janela-delivery-ae` 24/24 e `supervisor-delivery-ae` 18/18, ambos vermelhos contra o código anterior;
  supervisor antigo 65/65; bateria inteira verde no ensaio e na publicação; sonda OK com a ae (15h50, `[pausa programada]`).
- O leitor e a ponte não foram tocados. A estação (`/api/estacao-tata/operacional`) segue respondendo 503 sem motivo; quem
  classifica é a sonda.

**Não comprovado:** a tela e a Kai com sessão no ar; o supervisor novo no caixa (instala à noite); feriados e horários
especiais (a regra é a semanal da ponte).

### D148 — TATÁ Central em três territórios, sem o TATÁ Plus; Hoje na casa, Avisos e TATÁ Avaliação vivos (revisão af) (09/12/2026, 17h–18h48 SP)

**Pedido (César, 09/12, "Missão Opus — TATÁ Central"):** amadurecer a Central sem recomeçar; três direções no Figma e a
escolha; módulos por frequência, papel e permissão; independência do TATÁ Plus; cardápio do dia pelo TATÁ House; escalas
com planejado ≠ presença; avisos próprios, nunca confundidos com a Kai; Seleção, Pulso, TATÁ Avaliação, Previsões,
Relatórios e a navegação do Delivery OS investigados antes de mexer.

**Descoberto antes de mexer:**
- TATÁ Plus = Portal Líderes (`lideres.tatasushi.tech`); a Central tinha o cartão Equipe apontando para lá.
- Cardápio: o TATÁ House guarda a semana em `tata_estado` (Supabase dele), chave `semana.AAAA-Sss`; o próprio site do House
  entrega a qualquer visitante a chave pública de leitura. Leitura conferida (200, semana atual).
- Escala: `rh/escalas.html` do Portal Líderes, planilha importada para o Supabase do Portal — dado pessoal (Q-051).
- TATÁ Avaliação: `data/weeks.json` público; a última semana do Itaim é 15–21/11 (duas semanas sem publicar).
- TATÁ Seleção: app responde; o Supabase dela está pausado (Q-053). Pulso: nenhum endereço no patrimônio (Q-052); os
  termos do Toqan proíbem coleta automatizada.
- "Bolinhas": não há conceito aprovado de navegação inferior do Delivery OS no patrimônio (nos docs, "bolinhas" = faixa
  Sinais do turno). Proposta só no Figma (nó 9:2), nada implementado (Q-055).
- Relatórios: pausas, indisponibilidade de produto e abertura/fechamento da loja **não são persistidos na nuvem** (só os
  diários `health-r90` do caixa). Previsões: motor R86 diário no caixa; nada mudou no motor.

**Desenho:** Figma "TATÁ Central — direções 09/12" (`FoN2BLAmj1BNhJCiK9R0Rv`): A Recepção, B Território, C Comando,
celular e desktop (nós 1:2–6:2). Venceu a A, com a lista compacta da C na Gestão e os estados vivos da B nos discos. A B
tinha dock apertado para 9+ itens no celular e escondia a Gestão; a C parecia configurações. Implementada: nós 7:2 e 8:2.

**O que mudou (revisão af, `972ec9da` + `4f018483`):**
- Central em três territórios: Aplicativos (discos de 68 px; estado do Delivery = o da tela e da Kai), Hoje na casa
  (refeitório, avisos, equipe de hoje) e Gestão e inteligência (lista). Uma família de ícones.
- Nenhum link do Portal Líderes/TATÁ Plus em perfil nenhum. "Equipe" virou "Hoje na casa" (mesmo módulo editável
  `equipe`, agora no padrão de todos os perfis). TATÁ Seleção, Avisos e Usuários e acessos entram como itens próprios.
- `casa-af.mjs`: cardápio do House (só GET de dias, etapa e hora; versões guardadas só por acréscimo; mudanças entre
  versões; sem leitura → "não leu", nunca prato velho); avisos (`avisos_af`: escreve o dono ou a gerência com o módulo;
  telas escolhidas; prioridade; início e fim; retirar nunca apaga — gatilho; POST só da própria origem); TATÁ Avaliação
  só com números; escala declarada como não ligada.
- Estações touch: mural de avisos em papel creme abaixo do cabeçalho; não usa o balão nem a cor da Kai; sem som nem
  movimento. As notificações aprovadas da Kai não foram tocadas.
- Segredo novo `HOUSE_LEITURA` (a chave pública do House, nunca impressa); tabelas novas `avisos_af` e
  `cardapio_house_af`; nada existente no D1 muda (hash do resto do esquema conferido antes e depois).

**Provas:** `casa-af` 63/63 e mutantes 20/20; `central-v` 100/100 e mutantes 30/30 (com o corpo real); `acessos-w` 81/81 e
mutantes 37/37 — **o ensaio 1 reprovou** porque o sandbox dos mutantes dos acessos não copiava `icones-tata.mjs`: o
controle quebrava e os 37 "pegos" eram por quebra. Corrigido (`4f018483`): controle 90/90, mutantes 37/37 por asserção.
Ensaio 2 (`4f018483`): `ENSAIO_VERIFICADO`, 48 suítes verdes no publicador (casa-af 63/63, mutantes 20/20, central-v 114/114, acessos-w 90/90, mutantes 37/37 e 30/30, e as 43 da linhagem), laboratório devolvido.
Capturas antes/depois no celular 390×844, desktop 1366×900 e touch 1024×768 (`qa/capturas/`, fora do Git).

**Publicação (César, no chat, ~18h35: "Pode publicar")** — durante o serviço, por autorização expressa; sem ela o publicador só roda depois das 23h20 (`abb0066d`, `--autorizado-agora` registrado no recibo). No ar **`e255b744-45ec-442f-8066-69a16fa3617b`** desde 18h48 (recibo `RECIBO_REVISAO_0912_AF.json`); volta: `wrangler versions deploy 72b5cf67-251a-4e79-b801-0b22f5872644@100% --config wrangler.revisao-0912-ae.json` (as tabelas novas podem ficar: a ae não as lê). Conferido no ar: D1 com os 6 objetos novos e o resto do esquema idêntico (hash); segredo `HOUSE_LEITURA` como `secret_text`, ausente do pacote; cinco rotas originais iguais; TV, Gerência, saúde do caixa, reservas, portão, Central e administração como antes; Hoje na casa e Avisos sem sessão: páginas 303 para a entrada, APIs 401, POST anônimo não grava (0→0); estação salão e delivery 200 às 18h47; sonda OK às 18h48 com `e255b744`.

**Não comprovado:** a Central, Hoje na casa, Avisos e o mural com sessão real no ar (quem confere é o César); a leitura do
House depende da chave pública que o House publica (Q-054); escala, Pulso, Seleção com dados e a navegação em bolinhas
dependem do César (Q-051..Q-055); filtros novos de Relatórios e pausas persistidas não foram feitos (sem fonte na nuvem).

### D149 — Respostas do César às Q-051..Q-055; escala planejada pronta (revisão ag, só ensaio); Seleção reativada; mapa das Entregas diagnosticado (09/12/2026, 18h55–19h20 SP)

**O César respondeu no chat**, com 5 PDFs e um print do console de Entregas: "As escalas que eu tenho por enquanto são
essas" (Q-051) · "O pulso está no Toqan" (Q-052) · "Pode reativar" (Q-053) · "Sim está correto" (Q-054) · "Me manda para
eu ver mas tem que ser algo que converse com o app e a inteligência profissional além da identidade" (Q-055) · "Sobre o
app de entregas não está aparecendo o mapa e etc".

**Escala (Q-051, respondida).** Fonte própria fora do TATÁ Plus: os PDFs da gerência. `escalas/ler_escalas.py` lê
Delivery (grade sem bordas, por posição), Salão e Sushibar almoço/jantar (tabelas); **Serviços Gerais é recusado** porque o
próprio PDF diz "PROPOSTA • NÃO PUBLICAR" e o ciclo não tem data. Leitura: 0 problemas; as 49 células de 09/12 batem com
os PDFs, uma a uma (Delivery 11, Salão 11, almoço 9, jantar 18). Revisão **ag** (`bd549be1`): tabelas `escala_importacao_ag`
e `escala_ag` só de importar (gatilhos recusam UPDATE/DELETE); só quem trabalha no dia aparece pelo nome, folga vira
contagem, extras viram "previstos, sujeitos a confirmação", desligado/não admitido/não necessário não são importados;
"Escala PLANEJADA … Não é presença". A importação exige `--escala-aprovada-por` (CLAUDE.md §5) e a publicação só roda
depois das 23h20 — a autorização "Pode publicar" da af **não** vale para a ag. Provas: `casa-af` 75/75, mutantes 30/30;
ensaio do publicador `ENSAIO_VERIFICADO` (48 suítes, laboratório devolvido, importação conferida em SQLite em memória:
1.640 linhas em 4 áreas; hoje 28 na escala — Delivery 8, Salão 7, almoço 7, jantar 6 + 3 extras previstos).
**Não publicada:** falta a aprovação nomeada do relatório pelo César.

**Seleção (Q-053, respondida).** Restauração pedida pelo conector do Supabase (plano gratuito); `tata-selecao`
ACTIVE_HEALTHY ~19h10, 10 tabelas em `public` e 27 em `auth`; login do app 200. A Central segue só com o cartão.

**House (Q-054, respondida).** Leitura pública confirmada; nada muda.

**Pulso (Q-052, aberta).** Está no Toqan; falta o endereço exato. Só link ou exportação manual (termos do Toqan).

**Bolinhas (Q-055, aberta).** Proposta nova enviada (`design/gerar-bolinhas-ag.mjs`): 5 bolinhas com a Kai no centro,
três estados (calmo, a Kai aponta, Kai aberta); cada fala com FATO / INFERÊNCIA / SEM LEITURA, só leva aonde o perfil abre,
não mexe em pedido, viagem ou dinheiro. Nada mudou na tela do Delivery.

**Mapa das Entregas (só leitura, nada mudou).** O console não tem mapa por desenho (`features.map_poc=false`, texto "ainda
não está ligado"); o mapa vivo é a Central de acompanhamento (`127.0.0.1:5195/central/`, sublink do cartão Entregas).
No caixa: `gps_production=true`, fonte de localização `platform_event_log`, 8/8 componentes do supervisor ok. "Sem
posição nesta viagem" = nenhum ponto de GPS do celular daquele motoboy para aquela viagem. Defeito visto e **não
corrigido** (`src/entregas` é só leitura): o console mostra a referência crua `teknisa:…` duas vezes no lugar do endereço.

**Não comprovado:** escala no ar e com sessão real; por que o celular do motoboy não manda pontos (app, permissão, termo
ou pré-vínculo — não verificável daqui); Pulso; bolinhas.

### D150 — Escala planejada no ar (revisão ag, 5db7f475); Serviços Gerais aguarda a data de início; proposta Entregas simples (09/12/2026, 19h25–19h40 SP)

**César, no chat (~19h25):** "Pode publicar o do Serviços Gerais... Isso é só um erro mesmo. Pode colocar hoje na casa com
esses que estão. E pode publicar essa versão também." Sobre as bolinhas: "Acho que tá melhor, pode ser. A gente testa".
Sobre Entregas: "precisa ser algo mais simples... Só um mapa, viagem, tudo unificado para todo mundo... ele monta o trajeto
antes de sair", e "fora esse monte de escrita técnica, não precisa".

**Publicada** durante o serviço por essa autorização (`--autorizado-agora`, registrada no recibo): revisão **ag**
`5db7f475-7e58-4222-83b1-abb8eab4ba27` (recibo `RECIBO_REVISAO_0912_AG.json`, PUBLISHED, 27 conferências). D1: os 6 objetos
da escala criados, resto do esquema idêntico; importação aprovada das 4 áreas conferida por contagem (Delivery 531, Salão
429, almoço 259, jantar 421). Hoje na casa/Avisos sem sessão: 303 e 401; POST anônimo não grava. Volta:
`wrangler versions deploy e255b744-45ec-442f-8066-69a16fa3617b@100% --config wrangler.revisao-0912-af.json`.

**Serviços Gerais:** autorizado, mas o PDF não tem data ("Ciclo sem data de início definida"). O leitor (`e29cd66d`) lê as 6
semanas só com `--inicio-sg` (uma segunda); a tabela já aceita a área. Falta o César dizer em que segunda começa a semana 1.

**Entregas simples:** proposta enviada (`design/gerar-entregas-simples.mjs`): um mapa e a mesma viagem para operação e
motoboy; o motoboy ordena as paradas antes de sair; botão único para Waze/Google Maps; sem termo técnico. Defeitos vistos
pelo César no app do motoboy (só o primeiro pedido aparece; "copiar destino" não abre) estão com outro chat; esta sessão não
tocou no app. **Bolinhas:** aprovadas para teste; não implementadas.

**Não comprovado:** Hoje na casa com sessão real no ar (quem confere é o César); Serviços Gerais; Entregas e bolinhas.

### D151 — Serviços Gerais na escala (semana 1 = 30/11) e bolinhas do Delivery OS no ar (revisão ah, a26ef940) (09/12/2026, 19h45–20h30 SP)

**César, no chat:** "Sim" (semana 1 de Serviços Gerais começa 30/11, como o Salão) · "adorei a proposta do entregas" ·
"Pode colocar a bolinha".

**Serviços Gerais:** lido com `--inicio-sg 2026-11-30` (6 semanas, 7 pessoas, 0 problemas) e importado no D1 da ag por
`importar-sg.mjs` (mesmo gerador, temporário apagado): 294 linhas conferidas por contagem; 5 áreas com uma importação cada.

**Bolinhas (revisão ah):** `surfaces/bolinhas-delivery.js` + `operacao-real.html/.css`: 5 bolinhas (Produção → preparo,
Prazos → atrasos, Kai → Agora, Saída → rua, Mais → operação) que só levam às telas que já existem; a navegação de cima fica.
A Kai do centro espelha a Kai do topo (estado e tom, inclusive "sem leitura"). Sem números novos. Conferido no navegador
(375×812): 5 bolinhas, tela atual marcada, Kai com rosto e "ausente/sem leitura" igual à do topo.
**Duas tentativas reprovadas antes do ar (nada mudou na produção):** (1) a guarda do mural acusou `.tata-kai` no CSS
depois da marca do mural; o bloco das bolinhas foi para antes da marca (`bb0a274c`), teste intacto, 76/76; (2)
`kai-leitura-tela` 13/14 dentro do publicador, 14/14 duas vezes fora dele (tempo sob carga); a terceira passou inteira.
No ar **`a26ef940-d9ab-479c-8668-fc368ce814a4`** (recibo PUBLISHED, autorização "Pode colocar a bolinha"); volta:
`wrangler versions deploy 5db7f475-7e58-4222-83b1-abb8eab4ba27@100% --config wrangler.revisao-0912-ag.json`.

**Entregas simples:** proposta aprovada pelo César; implementação não começou (o app do motoboy está com outro chat;
`src/entregas` é só leitura nesta etapa).

**Não comprovado:** bolinhas e escala com sessão real no celular e na tela touch; leitura viva embaixo de cada bolinha.

### D152 — Trilho do turno no lugar das bolinhas e alta visibilidade na estação touch do Delivery (revisão ai, e0ddfc04) (09/12/2026, 22h20–22h45 SP)

**César, no chat (missão final):** não gostou das bolinhas no ar ("opções soltas e sem sofisticação"), liberdade para
redesenhar; integrar a alta visibilidade do touch/Bematech; aplicar o visual aprovado do Entregas; "teste; valide;
registre; publique; preserve rollback".

**Delivery OS — uma navegação só.** As abas de cima (Central · Agora · Operação) e as bolinhas davam o mesmo caminho por
dois lados. Agora o trilho do turno é a única navegação: lateral (92 px) no touch e no computador, onde a altura do 4:3 é
curta e a largura sobra; barra inferior no celular. Cinco destinos na ordem do pedido — Agora (a Kai, do tamanho dos
outros ícones, com o anel de estado da Kai do topo) · Produção · Prazos · Saída · Operação (o painel que já agrupa todo o
resto, com as permissões de sempre) — e Central no pé do trilho. Destino atual por cápsula atrás do ícone, sem botão
estufado. Mesmos endereços; nenhuma permissão, leitura ou número novo. As abas de cima continuam no HTML e só somem
enquanto o trilho está montado. **Alternativa recusada:** manter as bolinhas e só refinar (o problema era a duplicação,
não o acabamento).

**Touch Delivery — alta visibilidade.** O trabalho de laboratório citado não foi encontrado nesta máquina nem no caixa
(busca por nome e conteúdo); foi feito aqui. Tema claro gerado por `design/gerar-tema-touch-delivery.mjs` a partir das 18
folhas da estação: cada cor traduzida em OKLCH para papel creme e tinta verde-escura, matiz preservado (verde segue
verde, alerta segue quente) e elevação preservada (superfície mais alta fica mais clara). Só vale em
`body.ds[data-estacao=touch-delivery]`; Kai e balão aprovado das notificações ficam fora. Trilho claro desenhado à mão.
Contraste do texto principal ≥ 12:1 e do secundário ≥ 7:1 sobre o papel (testado).

**Testes:** `qa/trilho-touch-ai.test.mjs` 23/23 (5 mutantes pegos: abas escondidas sempre, fetch no trilho, Kai no tema,
menu em dois destinos, folha do tema fora); casa-af 76/76; todos os testes do publicador verdes. Navegador: celular
375×812, 1024×768 touch claro, 1280×800 escuro.

**No ar:** `e0ddfc04-39dd-4015-8898-ee9cc5c41c24` (recibo PUBLISHED; sonda 22:42 OK, salão e delivery 200). Volta:
`wrangler versions deploy a26ef940-d9ab-479c-8668-fc368ce814a4@100% --config wrangler.revisao-0912-ai.json`.

**Entregas — não aplicado nesta revisão, por fronteira real.** O app do motoboy e o mapa da operação vivem no caixa
(`dispatch-intake-candidate-20261203/src/entregas/ui`), na linhagem que o outro chat publicou hoje às 20h39 com
`publicar-continuidade.ps1` (manifesto por hash, servidor parado e religado, viagens reais conferidas). Publicar ali
reinicia o servidor das viagens com motoboy em rota, só depois das 23h05, e o visual do motoboy só se prova com sessão
real de aparelho, que não uso. Fica como próximo passo, sobre o pacote do outro chat, sem mexer na lógica.

**Não comprovado:** trilho e tema no aparelho touch real (Bematech) com sessão; os assets servidos não foram comparados
byte a byte depois do ar (a página exige sessão: 401 anônimo), só pelo pacote testado.


### D153 — Entregas no visual aprovado "Entregas simples": app do motoboy e mapa da operação (caixa, sem reinício) (09/12/2026, 22h50–23h00 SP)

**Pedido:** César, 09/12 à noite: "Pode fazer o entregas agora a gente não tá usando é uma ficou em aberto de teste quero
que finalize tudo aqui / Tudo funcionando". Isso autorizou o caixa durante o expediente. A viagem aberta era de teste.

**Decisão:** aplicar a composição aprovada (`design/gerar-entregas-simples.mjs`) **só na camada de apresentação**, sem redesenhar
e sem tocar na lógica. Ficam como estavam: montar a própria viagem, destinos avulsos, mapa individual, várias entregas e
confirmação do retorno pelo motoboy. São quatro arquivos em `dispatch-intake-candidate-20261203/src/entregas/ui`:
- `rider-mobile/rider.css`: o bloco foi anexado ao final e o original não mudou. O campo é verde-escuro, o texto creme, uma ação verde fixa ao polegar,
  os pedidos viram linhas tocáveis e a ordem vira lista numerada. O mapa fica no alto, com títulos em Spectral e números em Plex Mono.
  Hashes: 8d72f589… → bb710737… (v1) → 5a4ee641… (v2, ajuste visto no ar: rótulo da entrada e texto dos botões verdes).
- `central/central.css`: bloco anexado. Mapa escuro, viagens ao lado, "sem sinal" tracejado e nunca como parado. Hash 4c4b907d… → dd39084d….
- `central/central.js`: seis cores das linhas do mapa e nenhuma outra linha. Hash e5b62098… → 6915c8b5….
- `central/index.html`: o título do trilho passou de "Na rua agora" para "Viagens agora", o texto da composição. Hash fb701d51… → fb0685eb….

**Alternativa recusada:** publicar pelo padrão `publicar-continuidade.ps1`, que para e religa o servidor das viagens. Não foi
preciso, porque os quatro arquivos não estão entre os 18 que o lançador confere e o servidor lê os estáticos a cada pedido
(`no-store`). Assim nenhuma viagem, banco, configuração ou processo foi tocado.

**Como foi publicado:** pelo script `TATA_LEITURAS_0912/entregas-visual-0912/publicar-visual.cjs` no caixa, em sete passos:
1. confere os hashes de base e do candidato;
2. confere a saúde antes;
3. faz o backup;
4. troca os arquivos por rename atômico;
5. confere o hash instalado e o servido local; para o HTML compara o corpo, porque o servidor injeta o script de sessão no `<head>`;
6. confere o `rider.css` público pelo worker;
7. confere a saúde depois e registra a chave `entregas_visual_20261209` no release, sem tocar em `files`.

Na primeira tentativa a conferência do HTML acusou a diferença do script injetado e **voltou sozinha**. Os hashes originais foram
conferidos, a regra foi corrigida, e a segunda tentativa saiu DEPLOYED.

**Volta:** `node publicar-visual.cjs reverter "<backup>"`. Os backups estão em
`DeliveryOS-Ensaio/TATA_ENTREGAS_VISUAL_20261209/BACKUP_VISUAL_20261210_015814` (v1, 4 arquivos) e `..._015923` (v2, rider.css).
Recibos: `RECIBO_ENTREGAS_VISUAL_20261209.json` e `RECIBO_ENTREGAS_VISUAL_V2_20261209.json`.

**Testes:** numa bancada local com os arquivos reais baixados do ar e a API de TESTE, o motoboy foi visto em seis estados:
montar com seleção, ordem, nova parada, saída, a caminho, chegada e retorno. A largura foi 375 px e o console não teve erro.
A central foi testada no próprio caixa, numa bancada à parte (Edge headless, Leaflet real, dados de TESTE) em 1280 e 1024, com detalhe aberto.
No ar, sem sessão: `rider.css` público com hash 5a4ee641… e tela de entrada vista. Saúde "real postgres gps ok" antes e depois. A sonda das 22:59
deu OK: nuvem e0ddfc04 intacta, salão e delivery 200.

**Não comprovado:** o motoboy com sessão real no aparelho, porque não uso a credencial de ninguém; a central ao vivo com viagem real, porque é local
e exige sessão de gerência.

**Achado, não corrigido:** a faixa do topo aparece como "ENTREGAS ? UNIDADE TAT? Itaim". A causa está gravada na própria
configuração operacional do serviço (campos `banner` e `unit_name` com "?" no lugar de "·" e "Á"). Corrigir exige editar
o arquivo que guarda os acessos e religar o servidor. Fica para a janela das 23h05, com decisão do César.

### D154 — Cadastro de usuário na Central: o aviso de erro volta à tela e a vaga pendente aponta "Ativar" (revisão 09/12-aj, 23h33 SP)

**Pedido:** César, 09/12 ~23h, no chat: "E quanto tô colocando e-mail para cadastrar usuário não está indo".

**Reproduzido antes de corrigir:** a página Usuários e acessos (`servidor/acessos-w.mjs`) rodou numa bancada local, com o
mesmo código, SQLite com os gatilhos de produção, e-mails fictícios `.test` e tela de 375 px. Ao "Criar" com o nome
de uma vaga pendente (binho, cinthia, bar, delivery, salao e sushi estão assim no D1), o gatilho recusa como `nome`.
A volta, porém, ia para `#c-<nome>`: a página pulava para o cartão da conta, e o aviso ficava 4.102 px acima, fora da tela.
Para quem usa, o formulário "não ia". O mesmo salto escondia todo erro de "Ativar" no cartão. Outro achado: o `pattern` do
nome (`[a-z0-9-]`) é inválido no modo `v` do navegador. Por isso era ignorado: nem pegava acento ou espaço, nem barrava nada.
No D1, `acesso_eventos` tem 0 linhas, ou seja, nenhum cadastro pela página entrou até hoje. Tentativas recusadas não deixam
rastro (o gatilho aborta). Por isso a causa exata do caso do César não está provada. Foi provado o defeito que faz qualquer
recusa parecer silêncio.

**Decisão:** corrigir só a apresentação e a volta da página. Regras, gatilhos e D1 não mudam.
- Todo erro volta para `#aviso`. O sucesso continua indo ao cartão da conta.
- "Criar" com o nome de uma vaga pendente sem e-mail mostra "Esse nome já é uma vaga pendente… use Ativar com este e-mail
  no cartão dela", com um atalho para o cartão. A checagem é uma leitura; o atalho só aparece para conta pendente da lista.
- O `pattern` agora compila no modo `v` e aceita a maiúscula que o celular põe (o servidor já guarda em minúsculas).
- Os campos ficam sem maiúscula automática.

**Alternativa recusada:** transformar "Criar" sobre uma vaga pendente em ativação automática. Isso mudaria a semântica do evento
(e o perfil escolhido poderia divergir do da vaga), o que é decisão do César e não pode ser tomada por conveniência.

**Testes:**
- Em `qa/acessos-w.test.mjs`, 7 casos novos, e o teste completo dá 97/97 com o corpo real.
- Em `qa/mutantes-acessos-w.cjs`, 3 mutantes novos, e os mutantes dão 40/40 pegos.
- Sem o corpo real, os mutantes dão 35/37 (base) e 38/40 (corrigido). Os dois cegos, nos dois casos, são os mesmos da Kai,
  que dependem do corpo; não são deste código.
- O publicador `revisao-0912-aj/publicar.mjs` (gerado do da ai) troca só `acessos-w.mjs` (hash 62e01106… → 37c2b11c…).
  Assets: zero alterados.
- O ensaio deu ENSAIO_VERIFICADO com 49 suítes verdes. Um primeiro ensaio, com o arquivo de corpo errado, reprovou
  em sacolas (15/18) e devolveu o lab; o recibo foi guardado como `ENSAIO_REVISAO_0912_AJ.corpo-errado.json`.
- Na bancada, no navegador:
  - "Binho" leva ao aviso visível (topo a 139 px) com o atalho;
  - Ativar binho deixa o cartão Ativa;
  - Criar "Joao" deixa o cartão Ativa;
  - "Ana Paula" e "joão" são barrados pelo navegador.

**Publicado:** versão `c559699c-27e0-4743-a726-d868066947c7` a 100% (recibo `RECIBO_REVISAO_0912_AJ.json`, PUBLISHED).
Conferências depois da publicação:
- administração anônima: GET 303 para `/central`, POST 403, e nenhum evento novo;
- D1: `acesso_eventos` com 0 linhas e `accounts` com 9, ou seja, nada mudou;
- sonda 23:33: OK c559699c@100, salão 200; delivery 503 pela pausa programada das 23h05, que é por desenho.

**Volta:** `wrangler versions deploy e0ddfc04-39dd-4015-8898-ee9cc5c41c24@100% --config wrangler.revisao-0912-aj.json`.

**Não comprovado:** o cadastro no ar com a sessão do César. Não uso a sessão de ninguém nem crio usuário real; quem prova é o
próximo cadastro dele. Também não está provado qual nome ou e-mail ele usou; se o aviso aparecer agora, ele diz o motivo.

### D155 — Usuários do restaurante (usuário e senha, só em aparelho vinculado) e validade da leitura pela hora do servidor (revisão 09/12-ak, 00h43 SP de 10/12)

**Pedidos:**
- César, 09/12 ~23h40, no chat: "Quero que tenha opção sem e-mail, apenas um usuário e senha que eu crio, e-mail só para a
  parte de gestão que domina tudo ... que os usuários só funcionem local, fora do restaurante só por e-mail mesmo ... E um
  para usar no restaurante com o e-mail do atendimento ... Enquanto eu Cinthia e Binho tem acesso a tudo por email mesmo que
  seja remoto".
- Decisões dele na mesma conversa: aparelho vinculado; só a gestão cria; só ele administra (Cinthia e Binho veem tudo e não
  administram); senha provisória trocada no 1º acesso.
- César, 10/12 ~00h05, sobre o touch do delivery: "pelo celular tava funcionando e pelo touch não tava funcionando ... Precisa
  funcionar em tudo" (desde ~22h, antes da pausa programada, o que derrubou o diagnóstico anterior de "pausa").

**A. Usuários do restaurante** (`servidor/local-ak.mjs`, entrada `servidor/worker-revisao-0912-ak.mjs`, D1
`revisao-0912-ak/local-ak.sql`):
- **Camada:** uma camada na frente da af/aj. Gestão por e-mail, equipe, estações com código, TV e Caixa não passam por ela.
- **Interruptor `exigir`:** nasce DESLIGADO, e desligado o comportamento é o de antes. Ligado, a conta Atendimento sozinha não
  abre módulo. Cada pessoa entra em `/local/entrar` com o usuário e a senha criados pelo César em `/central/restaurante`, e só
  num aparelho vinculado por código de uso único (10 caracteres, 10 min, guardado como hash, mostrado uma vez, nunca em
  endereço).
- **Senha:** HMAC-SHA256 com o segredo `LOCAL_SENHA_PEPPER` (gerado uma vez no cofre DPAPI do Foxxy,
  `local-senhas.dpapi.json`; nunca trocar), seguido de PBKDF2-SHA256 com 20 000 voltas e sal de 16 B. A provisória é trocada
  no 1º acesso. Há limite de tentativas: 5 por usuário e aparelho e 20 por aparelho, em janelas de 15 min.
- **Sessões:** sessão do operador por 12 h, presa ao aparelho e à versão do usuário. Desativar, nova senha, revogar o aparelho
  ou trocar a senha derrubam a sessão na hora.
- **Módulos:** os do perfil (Delivery, Salão, Sushi, Bar) via `efetivos` da w, com mostrar/retirar por pessoa. Gestão,
  Relatórios e Caixa nunca entram (CHECK no D1). Nas rotas da operação, o corte é o mesmo `cortarOperacao` da conta de equipe.
- **D1:** os gatilhos exigem um evento de auditoria append-only para cada mudança. O ator administrativo tem de ser o e-mail
  da conta cesar.
- **Falha fechada:** sem leitura do interruptor, só o Atendimento recebe 503.

**B. Relógio do aparelho** (`assets/surfaces/relogio-leitura.js`, `operacao-real.js`, `central.js`,
`surfaces/tata-conversa-ui.js`):
- **Reproduzido antes de corrigir:** com o corpo real, as telas julgavam a validade da leitura pelo relógio do aparelho.
  - A tela de operação descartava a "lente" quando a captura estava mais de 10 s no futuro e depois exigia
    `latest_observed_at <= agora`.
  - A Central exigia `observed_at <= agora` e no máximo 46 s de idade.
  - Resultado: o aparelho atrasado 30 s ou mais mostra "Em preparo — sem leitura", "Sem leitura atual · não significa salão
    vazio" e "Sem leitura atual da operação" com a leitura em dia. Na Central, até o aparelho adiantado falha.
- **Descartado:**
  - o corte de acessos (o touch entra com a conta atendimento, que não é cortada; a conta "delivery" está
    pending_activation; `acesso_modulos` vazio);
  - o servidor (a sonda viu a estação delivery 200 com 1 min de idade das 18h31 às 22h59).
- **Correção:** cada leitura da própria origem mede a diferença pelo cabeçalho `Date` do servidor (com metade do tempo de ida e
  volta). A validade usa a hora corrigida. Diferenças de até 2 s são ignoradas, então o aparelho de relógio certo fica idêntico.
  Os intervalos entre consultas seguem no relógio do aparelho.
- **Achado no caminho e fechado:** a primeira versão misturava as duas horas no agendamento da Central, e o aparelho adiantado
  esperava 2 min pela leitura seguinte. O dia da previsão e das reservas continua no relógio do aparelho, porque
  `reservas-dia-r1` confere esse texto. Nenhum teste antigo foi alterado.

**Alternativas recusadas:**
- Para A: aceitar o usuário local fora do aparelho vinculado; deixar Cinthia e Binho administrarem (o César escolheu "só eu");
  ligar o interruptor na publicação.
- Para B: aumentar a tolerância da validade (encobre o defeito e vale só até certo desvio); pedir para acertar o relógio de cada
  aparelho como única medida.

**Testes:**
- `qa/local-ak.test.mjs` 70/70, com SQLite real e os gatilhos.
- `qa/mutantes-local-ak.cjs` 21/21 pegos, 0 cegos, e o controle verde.
- `qa/relogio-aparelho-al.cjs` no Chromium, com 92 amostras e 3 ciclos por cenário: 10/10 com a correção e 5/10 no código
  anterior. O controle sem o cabeçalho continua vermelho.
- Na bancada do navegador, em 375 px: criar usuário, gerar código, vincular, entrar com a provisória, ser levado à troca,
  ver a Central do perfil Salão e sair.
- Ensaio ENSAIO_VERIFICADO com 52 suítes. Dois ensaios reprovados foram guardados:
  - `ENSAIO_REVISAO_0912_AK.sem-relogio.json`, a versão sem o relógio;
  - `.reservas.json`, com reservas-dia-r1 59/60, causa acima.

**Publicado:** `a549adf9-0c10-4a82-8244-c503f3651c07` a 100% (recibo `RECIBO_REVISAO_0912_AK.json`, PUBLISHED, 30
conferências). Conferências:
- D1: os 25 objetos `local_*` foram criados e o resto do banco ficou idêntico; interruptor 0.
- Administração anônima: GET 303 para `/central`, POST 403.
- `/local/entrar` e `/local/vincular` anônimos: 403. Eventos 0→0.
- Cabeçalho `Date` da leitura a 138 ms do relógio local.
- Bindings: só `LOCAL_SENHA_PEPPER` novo, como secret_text.
- Sonda 00:43: OK a549adf9@100, salão 200; delivery 503 pela pausa programada.

**Volta:** `wrangler versions deploy c559699c-27e0-4743-a726-d868066947c7@100% --config wrangler.revisao-0912-ak.json`. As
tabelas `local_*` ficam sem uso; a aj não as lê.

**Não comprovado:**
- O relógio real do touch: não há acesso a ele daqui, então a causa provada é o mecanismo reproduzido, não a medida do aparelho.
- O touch só recebe a tela nova ao recarregar. Quem prova é o próximo expediente no touch.
- Usuário local no ar: nenhum foi criado; não crio usuário real nem uso a sessão de ninguém.
- O interruptor ligado em produção é decisão do César, depois de vincular os aparelhos e criar os usuários.

### D156 — Entregas: folha do dia e do mês, km pelas ruas, celulares do Marcelo e do Paulo (22 e 23/12/2026)

**Pedidos do César, no chat:**
- 22/12: motoboy não achava todos os pedidos do app; tem de conseguir mudar o trajeto; grande atraso sai primeiro; ler
  também o lançado pelo celular; ver em texto onde ele está e para onde vai; GPS ligando sozinho.
- 22/12: "no caixa o do dia precisa mostrar para ter controle de quem levou o que". "pode liberar o celular do Marcelo e
  Paulo por favor".
- 23/12: km de cada um, tempo de cada entrega e tempo previsto; "um relatório mensal bem inteligente"; "A km da para ter
  noção pela viagem que fizeram nao?".

**Decidido na execução:**
- **Folha, não painel.** Dia e mês são a mesma folha, sem nota, média ou comparação entre motoboys
  (`docs/entregas/ux/RELATORIO_DO_DIA.md`, `RELATORIO_DO_MES.md`).
- **Km pelas ruas, não estimativa por tempo.** Duas viagens de uns 43 minutos deram 6 km e 14 km. Ao encerrar a viagem o
  sistema calcula o caminho, guarda só os metros e apaga o endereço.
- **Km do GPS com nome fica travado** até um termo que avise (Q-057). Km pelas ruas vem do endereço do pedido, não da
  posição do motoboy.
- **Sem nome depois de 90 dias** nas folhas, pelo prazo do termo em uso. A limpeza do registro no banco segue aberta
  (Q-059).
- **Valores escolhidos pela execução, a confirmar com a operação:** pedido aberto há 60 minutos ou mais sai antes;
  pagamento on-line só passa na frente quando atrasa os outros em até 5 minutos.

**Recusado:** ranking, tempo típico por pessoa, estimar km antigo pelo tempo de rua, mapa pago ou endereço de cliente fora
da loja.

**Feito na loja, com autorização explícita:** cadastro do Marcelo e do Paulo na plataforma (22/12, 22h31, com recibo no
computador da loja). O vínculo do celular de cada um ainda falta: o código só sai do próprio aparelho.

**Publicação:** código e mapa, na D157. O termo novo segue sem publicar (Q-057).

### D157 — Publicar o Entregas na loja com volta automática (23/12/2026)

**Por quê:** a troca mexe em 70 arquivos, no mapa de ruas e na lista que o lançador confere antes de subir. Feita à mão,
uma queda de conexão no meio deixaria os motoboys sem app.

**Decidido** (`tools/entregas_publicar_itaim.cjs`; uso em
`labs/copiloto-itaim-nuvem/entregas-5195/publicacao-20261223/PUBLICAR.md`):
- Um pacote só, preso pela impressão digital. Ele diz o que a loja tem de ter antes, o que passa a ter e do que depende.
- Sem viagem aberta e, por padrão, só com a loja fechada. Guarda tudo com o piloto ainda no ar; depois para, troca, religa pelo caminho
  oficial da loja, prova e observa por 45 segundos. Qualquer falha devolve tudo, byte a byte, e religa a versão anterior.
- Banco, contas, termo, GPS, portão e serviço crítico ficam fora.

**A observação nasceu do ensaio:** uma versão que subia, passava nas provas e caía 2,5 segundos depois ficava registrada
como publicada. Os 45 segundos cobrem a primeira conta dos km, 30 segundos depois da subida.

**Recusado:** copiar arquivo por arquivo pela conexão remota; pasta nova com troca de caminho, que mexeria no lançador, no
vigia e no supervisor.

**Provado:**
- Numa cópia da pasta da loja, com o lançador e o religador de lá e pedidos inventados: publicou em 47 s com o app parado
  0,6 s; desfez em 0,8 s; os 1.286 arquivos voltaram iguais. Quatro versões quebradas de propósito (não sobe, demora
  demais, tela errada, cai depois) voltaram sozinhas em 2 a 8 s.
- No Windows da loja, numa pasta de mentira à parte (23/12, 15h05): publicou, desfez e voltou sozinho de duas versões
  quebradas, parado 1,2 s. O app de verdade seguiu no ar. O `conferir`, que só lê, achou a loja como esperado e recusou
  por estar aberta.
- `run-publicar-itaim-tests` 13/13 e 56 sabotagens, nenhuma despercebida. A ferramenta que conecta o celular ganhou a
  prova dela: `run-autorizar-celular-tests` 8/8 e 29 sabotagens, nenhuma despercebida.

**Autorizado pelo César** (23/12/2026, no chat). Pergunta: "Posso publicar hoje no computador da loja, depois das 23h05, e
enviar o código e o mapa novo para o repositório do Delivery OS no GitHub?". Resposta: "Por mim pode publicar agora".
- **Horário:** publicar na hora, à tarde, sem esperar a loja fechar. A trava de horário foi aberta só desta vez, pela
  configuração. As outras ficam, inclusive a de viagem aberta.
- **Antes de mexer:** o lançador oficial foi ensaiado na loja com a subida trocada por uma de mentira. Aceitou contas,
  cofres, termo e lista de arquivos, sem abrir nem parar nada.
- **Mapa no Git:** vai dentro do pacote. O repositório é público, como `STATE.json` já registra; o mapa só tem dado público.

**Resultado (23/12/2026, 15h31): `PUBLICADO`.** 70 arquivos, 26 provas, nenhum aviso, nenhuma viagem na rua.
- **App parado:** 12,6 s pela conta do publicador, que só fecha quando o religador oficial termina. O registro do app mostra
  a subida 3,5 s depois do início da troca. Nos ensaios, a mesma conta deu 0,6 a 1,2 s.
- **Em volta:** portão e serviço crítico não reiniciaram. O vigia e o religador da loja aprovaram a versão nova às 15h33 e
  15h37. A ponte da nuvem seguiu enviando sem erro.
- **Mapa novo:** achou os 7 pedidos do app de 22/12 que ainda tinham ficha; o antigo deixava 7 dos 8 de fora. Cinco das 7
  viagens daquele dia ganharam km pelas ruas. As outras duas não têm endereço guardado e ficaram sem medida.
- **Folhas:** dia 22/12, hoje e dezembro desenhadas com os dados reais, sem erro nem corte.
- **Celulares:** a plataforma aceita o do Marcelo e o do Paulo (plano conferido com o banco em só leitura). Até 15h39 nenhum
  dos dois tinha aberto o app, então nenhum está autorizado ainda.

Registro completo no computador da loja, em `itaim-dispatch-service-20261204/publicacoes/entregas-20261223/estado.json`. A
liberação de horário foi apagada de lá: a próxima publicação volta a exigir a loja fechada.

### D158 — O que a primeira noite mostrou, e os consertos (24/12/2026)

**O que a noite de 23/12 mostrou** (só leitura no banco e nos registros da loja):
- **Entregas marcadas de uma vez.** De 09 a 23/12, em 10 das 28 viagens o motoboy registrou tudo em segundos, na volta ou na
  última porta. A folha publicada dava "1 min" a uma entrega e a viagem inteira a outra.
- **"Registrar problema" não dizia qual.** Um motoboy tocou três vezes, a loja recebeu "(demo)" e ele não recebeu resposta.
- **O caixa não entra no Entregas.** Oito tentativas com código errado, no próprio computador da loja: o código tem 43
  letras. A última entrada pelo Atendimento foi em 09/12, então as folhas não estão sendo vistas.
- **A lista de celulares sumiu.** Vivia na memória, e o computador da loja foi desligado às 0h12. O celular que esperava
  autorização desde as 19h precisa se apresentar de novo.
- **O console tinha peça de demonstração no ar:** um botão que gravava ocorrência inventada no banco real, um rodapé que
  dizia "sem GPS de produção" e a linha do tempo três horas adiantada.
- **O botão principal do app ficava fora da tela.** Num celular de 360 × 740 com três paradas, "Confirmar saída" estava a 2.105
  pontos do topo e "Cheguei à loja" a 1.308: só rolando. Desde 20/07 uma regra de estilo anulava o painel preso no pé da tela.
  Medido na cópia exata do que está na loja. **Hipótese:** é por isso que ele marca tudo de uma vez, ou não marca.
- **Viagem esquecida aberta não desligava o GPS.** Um motoboy foi embora sem tocar em "Cheguei à loja". O celular pergunta de
  tempo em tempo se deve parar, e a loja respondia "continue" até alguém encerrar, também com ele em casa. Nessa noite nada
  foi captado, porque o celular dele ainda não estava autorizado. Reproduzido com o banco, o crítico e o portão da loja.
- Três pedidos ficaram sem motoboy registrado.
- A conferência que eu tinha marcado para as 18h10 rodou 6h27 depois. Trabalho com hora não pode depender de um só aviso.

**Decidido:**
- **Tempo só quando existe.** Dois registros a menos de 2 minutos são um momento só: a folha diz "marcado junto" ou "marcado só
  na volta", dá o tempo do conjunto, e o mês tira essas entregas do tempo de rua. Nas 34 entregas medidas, os registros
  juntos tinham de 5 a 46 segundos entre eles, e todos os outros mais de 7 minutos.
- **O motoboy diz qual é o problema:** endereço, pagamento, item, moto ou acidente, outro. O celular confirma o que o servidor
  recebeu e manda ligar se for urgente. Que alguém leu, o sistema não sabe e não diz. A folha, o console e a central leem do
  mesmo lugar (`rider-notices.ts`). As cinco opções são **hipótese**: as conversas estudadas só trazem item faltando.
- **O botão da vez fica preso no pé da tela** em todas as fases, com o endereço, o cliente e o pagamento à vista. O mapa desceu
  para junto da lista de paradas: em cima, empurrava o endereço para trás do botão.
- **Viagem em andamento tem prazo:** 3 horas desde o último registro do motoboy, ou 1 hora depois de avisar a volta, os
  números que a folha do dia já usava. Passou disso, ela *ficou aberta*. O celular recebe ordem de parar; o que ele guardou
  durante a viagem ainda sobe, e o de depois não entra, nem se alguém encerrar no dia seguinte. As telas dizem o último
  registro em vez de "voltando". Um registro novo a reabre, e quem encerra continua sendo gente. A regra mora num lugar só
  (`lastWord`, em `trip-reading.ts`).
- **Quem abriu o app fica na lista por 7 dias**, em disco (`console-data/celulares.json`), até uma pessoa autorizar.
- Demonstração não aparece na loja. Hora do console em São Paulo. "Não consegui ler a posição" deixou de ser "sem posição".
- Sem internet (modo ainda desligado na loja), o "Cheguei" depois da saída guardada volta a funcionar, e o mesmo aviso
  tocado de novo não vira dois.

**Recusado:** um programa vigiando a loja para autorizar os dois celulares sozinho. O modo automático barrou, e com a lista em
disco ele deixou de ser preciso: autorizar continua sendo um ato, um celular por vez.

**Provado:** 87 estragos feitos de propósito, um por vez, todos acusados. Telas do motoboy e do console 19/19, sem internet
10/10 (eram 8), ponte com o app 37/37, folha do dia 34/34, mês 19/19, rota 36/36, linha do tempo 33 (estava vermelha), ordem de
parar o GPS 18/18 na regra e 20/20 pelo servidor. A viagem esquecida também com PostgreSQL, crítico e portão, na versão nova e
na da loja. Três provas de estrago antigas já não achavam o trecho no código e foram religadas. Restam cinco programas de prova
vermelhos, os mesmos de antes desta mudança.

**Publicado em 24/12, às 9h40,** com o sim do César e a loja fechada: 35 arquivos, 26 provas verdes, nenhum aviso. O app ficou
parado 12,4 s, contra 0,9 s no ensaio: a cópia da loja não serve para prever esse tempo. Às 23h06 piloto, portão e crítico
respondiam 200, e nenhum celular tinha aberto o app: Marcelo e Paulo seguem sem autorização.

**Falta:** ver a folha de dezembro com os dados reais e saber se as cinco opções
servem para a rua. A hipótese do botão se prova contando: eram 10 de 28 viagens marcadas de uma vez; se não cair, a causa é
outra.

### D159 — O motoboy muda a rota de verdade, o termo do GPS se lê e a tela se atualiza sozinha (30 e 31/12/2026)

**Pedido do César, no chat, 30/12:** "Não estou conseguindo arrumar a questão do gps no celular dos Motoboys e eles editar a
rota deles ainda não está possível"; "uma análise profissional [...] desde os relatórios que eu pedi até a funcionalidade
layout e apk"; "tudo já atualiza sozinho no apk, qualquer att?".

**O que se achou** (só leitura na loja, mais ensaio com o mesmo código):
- **O GPS parava no termo.** Em 30/12 às 20h55 um celular já autorizado recebeu o termo, e nenhuma resposta chegou. A frase ao
  lado do quadrado saía escura no escuro (contraste 1,3; o mínimo é 4,5) e "Concordar" não respondia sem o quadrado marcado,
  sem dizer por quê. Tocar em "Não concordar / Voltar" só para voltar gravava recusa definitiva. Desde 19/12 nenhum aceite novo.
- **A rota não mudava quase nunca.** De 26 a 30/12, 14 das 16 viagens tinham uma parada só. Com uma parada a tela apagava tudo,
  e depois da saída não havia como incluir. Nenhuma edição foi registrada.
- **A gerência via "esperando" quem já estava autorizado**, até o motoboy reabrir o app.
- **A tela aberta ficava velha.** Quem deixa o app aberto seguia com a tela de antes da publicação.
- **O programa Android que está nos celulares (r54, 19/12) não tem código nem chave conhecidos**: nem no repositório, nem no
  computador da loja. Sem a mesma chave, o Android não aceita atualizar por cima (Q-063). *Corrigido no mesmo dia: a chave está
  guardada com o César; só o código daquela versão não foi achado (D160).*

**Decidido:**
- **O motoboy muda a própria rota em qualquer momento antes de avisar a volta:** inclui, tira, troca a ordem, informa endereço,
  pede a melhor ordem. Vale com uma parada só e na rua. Tudo ou nada: ou a rota inteira muda, ou nada muda. O mesmo toque
  repetido não vira dois, e se a loja mudou a viagem no meio, a tela avisa em vez de gravar por cima.
- **Entrou, saiu ou mudou de endereço, o previsto é refeito.** Sem endereço que o mapa conheça, não há previsto: não se inventa.
- **Extensões do contrato** (§11.1, §18.3), que continua sem edição: o motoboy **desfaz** a viagem que ainda não saiu; e ninguém
  tira da viagem um pedido **já entregue**. O §16.2 já previa incluir na rua com papel e motivo; o papel agora inclui o motoboy.
- **O motoboy nunca fica preso:** se a loja tira a última parada com ele na rua, ele avisa a volta e termina.
- **A gerência tira a parada que escolhe**, não a primeira da lista.
- **O termo toma a tela inteira**, a frase se lê, o motivo do botão apagado está escrito, e "não concordar / voltar" pergunta qual
  dos dois. "Ver depois" não grava nada. O quadrado continua nascendo desmarcado, e só o dedo do motoboy marca.
- **Um só aviso do GPS, no alto,** diz o próximo passo: aceitar, permitir a localização, ligar a localização, usar a precisa.
- **A tela aberta se renova sozinha** quando há versão nova, só com o motoboy parado: nunca digitando, mudando a rota, com aviso a
  enviar ou com o termo aberto.
- **Folha, linha do tempo e mapa contam a rota feita**, não a primeira montada, e a hora do "Cheguei" aparece na folha.
- **Toda tela passa por uma régua** de contraste, letra, corte e toque (`ui/leitura-da-tela.ts`).

**Recusado:** marcar o quadrado pelo motoboy, aceitar por ele ou reabrir uma recusa pela loja; botão "Autorizar" na tela da
gerência sem decisão, porque pede permissão nova no banco (Q-064); gerar um APK novo com outra chave, que obrigaria a apagar o
app dos celulares.

**Provado:** 124 estragos feitos de propósito, um por vez, todos acusados. Rota pelo servidor 14/14 e pela tela 24/24 em tamanho
de celular; ponte com o app 44/44 em tamanho de celular; Console 14/14; viagem real 19/19; sem internet 10/10; folha do dia 38/38;
mês 19/19; rota 37/37; aceite 45 cenários. O termo e a rota também com PostgreSQL, crítico e portão. Com uma parada, a tela de
mudar a rota caiu de 2.602 para 1.158 pontos de altura, e a de mudar na rua de 2.327 para 1.096. Seguem vermelhos quatro dos 37
programas de prova da cadeia do Entregas, os mesmos e com as mesmas contagens de antes.

**Publicado em 31/12, às 3h28,** com o sim do César ("Pode fazer o que precisa agora") e a loja fechada: 50 arquivos, 35 provas
verdes, nenhum aviso. O app ficou 12,4 segundos fora; o ensaio tinha previsto 0,4. O crítico, o portão e o banco não reiniciaram. O endereço do celular já
entrega as telas novas, iguais às do pacote. O ícone do computador da loja ficou entrado na conta do Atendimento (Q-060) e abre
sozinho o Console, a folha do dia, a do mês e o mapa.

**Falta:** cada motoboy aceitar o termo no próprio celular; ver a primeira rota mudada na rua. A hipótese do termo
se prova no primeiro aceite depois da publicação: se o celular abrir o termo novo e ainda assim não responder, a causa é outra.
O que muda por prioridade está em `docs/entregas/ANALISE_ENTREGAS_2026-12-31.md`.

### D160 — A chave do app está guardada, e a versão nova do programa Android se atualiza sozinha (31/12/2026)

**Pedido do César, no chat:** "tudo já atualiza sozinho no apk, qualquer att?" (30/12). Sobre de onde veio o app instalado em
19/12: "Sei lá foi aqui no claude mesmo" e "O foxxy não existe mais" (31/12).

**O que se achou:**
- **A chave não se perdeu.** Está guardada com o César desde 19/12, com um LEIA-ME que dá a impressão do certificado (SHA-256
  `253639eb…9460`) e manda assinar com ela toda versão nova. Só o LEIA-ME foi aberto. O lugar não se escreve aqui: este
  repositório é público. A chave de antes de 19/12 acabou junto com o Foxxy, o computador que montava o app; nenhum celular em
  uso depende dela.
- **O código da versão instalada (r54) não foi achado:** nem no GitHub, nem na nuvem, nem no computador da loja. Resta um
  arquivo de 114 MB que a ferramenta daqui não abre.
- **A versão de 3/12 (r51), da qual restou o arquivo de instalar, tinha funções que este repositório não tem:** encerrar a
  localização pela notificação, parar quando a loja deixa de confirmar a viagem e retirar a autorização pelo aplicativo.
- **O banco do celular tem a mesma estrutura** na r51 e na versão nova: a identidade autorizada e os pontos por enviar
  sobrevivem à troca. Da r54 não dá para afirmar; se for diferente, a versão nova aproveita o conteúdo em vez de travar.

**Decidido:**
- **A versão nova (r55) sai deste repositório,** com as funções da r51, e é assinada com a mesma chave: instala por cima. A
  chave e a senha nunca vão para o GitHub, que é público. Assinar pede o sim do César a cada versão.
- **Ela se atualiza sozinha.** Olha a loja a cada 6 horas e dois minutos depois de sair da tela. Só troca **sem viagem aberta e
  com o aplicativo fora da tela**, e só o arquivo que a loja descreveu, do mesmo aplicativo, com número maior e a mesma
  assinatura. O Android confere de novo e tem a última palavra.
- **Uma permissão, uma vez:** "Permitir desta fonte". Sem ela, no Android 11 ou anterior, ou se o Android recusar duas vezes, a
  versão nova espera um toque. Quem não tocar segue trabalhando com a que tem.
- **Um endereço só para instalar,** `/rider-mobile/app/`: um botão e três passos, vindos da loja pelo mesmo caminho das telas.
- **Oferecer uma versão é separado de publicar o servidor:** `tools/entregas_app_na_loja.cjs` confere, guarda a de antes, troca
  sem reiniciar nada e prova pelo portão. Voltar atrás só vale para quem ainda não instalou, porque o Android não aceita número
  menor.
- **A gerência vê em qual celular falta instalar,** e só enquanto houver versão a oferecer. Sai o aviso "app antigo: a posição
  não chega": era dedução nossa, e estava errada. A r51 já mandava tudo o que a plataforma exige.
- **Sem a loja confirmar a viagem por 30 minutos, a localização pausa** e volta sozinha quando a loja responde. Na r51 eram 15
  minutos, e ela não voltava.
- **"Encerrar localização" desliga o GPS daquela viagem,** com ou sem internet, sem encerrar a viagem na loja, e fica
  registrado. "Ligar a localização de novo", no aplicativo, desfaz; também fica registrado.
- **Retirar a autorização vale na hora,** no próprio celular, mesmo sem internet. Se dá para voltar atrás, é do César (Q-067).
- **Celular reiniciado com viagem aberta avisa** para abrir o aplicativo: o Android não deixa o GPS voltar sozinho.
- **Aberto sem internet, ou com a loja fora do ar, ele diz "Sem conexão com a loja" e volta sozinho:** tenta de novo em 5, 10, 20 e
  30 segundos, e na hora em que a internet volta. Antes ficava preso na página de erro do navegador, em inglês, até alguém fechar e
  abrir: sem página, ninguém liga o GPS. A r51 era assim; a instalada, sem o código, não dá para afirmar.
- **A rota abre no Google Maps e no Waze a partir do aplicativo.** Na r51 e no código daqui, tocar no mapa não fazia nada: o
  programa bloqueava todo endereço de fora. Só esses dois passam, e abrem fora do aplicativo.

**Recusado:** gerar chave nova; guardar a chave no GitHub para montar tudo por lá; trocar a versão com viagem aberta ou com o
motoboy usando o aplicativo; insistir com quem não quer instalar.

**Provado, com as ferramentas do Google e chave de ensaio:** os 365 testes do aplicativo passam. Dos 47 defeitos plantados nele, um
por vez, oito passavam na primeira rodada; ganharam prova, e os 47 são acusados. **Num Android 14 simulado**, sem a permissão o
aplicativo só avisa; com ela e fora da tela, **trocou de versão sozinho, sem nenhum toque**, e continuou sendo o mesmo aparelho para a
loja. O pacote montado como o de verdade instala, abre e é aceito pelo código da loja. A fila (13 provas) e o cofre das credenciais (6)
passam. Sem a loja, a tela nova aparece.

**Provado nos celulares simulados do GitHub** (31/12, execução 52992488101, código em `39041018`, chave descartável), com o navegador de
verdade de cada Android: instala e abre no 8 e no 17; troca de versão sozinho no 12, no 14 e no 16; no 10 e no 14, **a página do motoboy
aparece dentro do aplicativo** e a tela de "Sem conexão" sai da frente quando ela chega; no 14, fila, cofre e envio por HTTPS, pelo portão e
com a internet caindo no meio. Na primeira rodada quatro das onze provas reprovaram, **todas por defeito da prova, nenhuma do aplicativo:** três
esperavam que o celular simulado conhecesse os nomes da máquina de teste; a outra procurava no navegador antigo uma barra que saiu da página
em 31/12. Uma trava daqui agora acusa prova do aparelho que procure na tela o que a página não tem.

**Provado antes, no servidor e na ponte:** as 38 provas da cadeia do Entregas passam; duas reprovavam desde 23/12 porque ligavam o servidor de um jeito que não existe mais. O endereço da versão, a página e
a ferramenta da loja: 13 provas com servidor de verdade. Ponte com o app: 46 no navegador. Dos 21 defeitos plantados na ponte,
quatro não mediam nada, porque o servidor rodava sem o defeito; foram consertados e os 21 são acusados. O portão que está na
loja é byte a byte o deste código e já deixa passar o endereço novo.

**Autorizado pelo César em 31/12** ("Sim"): enviar o código até os testes de lá passarem; usar a chave só para assinar esta versão;
publicar a página de instalar com a loja fechada; pôr a versão nela, para um celular antes dos outros.

**Publicado em 31/12, às 14h20,** com o sim do César para não esperar a noite, porque a loja não abria naquele dia: 12 arquivos, 20 provas
verdes, nenhum aviso, 12,5 segundos fora do ar. Só a trava de horário foi aberta; as outras valeram, e o dia não tinha pedido nem viagem.
Às 14h21 a r55 entrou na página de instalar, sem reiniciar nada. Pelo endereço que o celular usa, a página abre e o arquivo chega idêntico
ao assinado. A gerência já vê que falta instalar nos dois celulares autorizados. Nenhum erro novo no registro.

**Falta:** **nada disso rodou em celular de verdade.** A chave é a mesma da versão instalada, mas o arquivo daquela versão não foi achado: que
a nova entra por cima dela só o primeiro celular prova.
