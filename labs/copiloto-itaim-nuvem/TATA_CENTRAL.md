# TATÁ Central — mapa, manual, versões e limites (revisões 08/12-v, 08/12-w e 09/12-af)

Missão de consolidação do ecossistema TATÁ (César, 08/12/2026). Este arquivo é a entrega de referência: o que existe,
onde mora, quem é dono de cada dado, como entrar, como voltar atrás e o que **não** ficou provado.

Níveis usados aqui, sem misturar: **projeto** (código escrito) · **ensaio** (testes e ensaio de publicação verdes) ·
**publicado** (versão no ar) · **funcionando comprovado** (alguém usou com sessão real e a tela fez o que diz).

## 0. Revisão 09/12-af — experiência, inteligência e consolidação (D148)

- **Desenho:** três direções no Figma ("TATÁ Central — direções 09/12", nós 1:2–6:2), comparadas; venceu a **Recepção**
  (A), com a lista compacta da C na Gestão e os estados vivos da B nos discos. A implementada está nos nós 7:2 (celular)
  e 8:2 (desktop). Uma família de ícones (`icones-tata`, traço 1,75, `currentColor`).
- **Três territórios:** *Aplicativos* (discos de 68 px para toque; Delivery OS mostra o mesmo estado da tela e da Kai:
  pausa programada, retomando, sem leitura, sem pedidos, com pedidos), *Hoje na casa* (refeitório, avisos, equipe de hoje)
  e *Gestão e inteligência* (lista: Gestão, Previsões, Reservas, Relatórios, TATÁ Avaliação, TATÁ Seleção, Avisos,
  Usuários e acessos, Estações e Telas).
- **Independência do TATÁ Plus:** nenhum link, atalho ou endereço do Portal Líderes na Central, em perfil nenhum (gate
  em `central-v` e `casa-af`). O TATÁ Plus não foi tocado.
- **Cardápio do dia:** o TATÁ House é a fonte e a autoridade. A Central lê (só GET de `dias`, `etapa`, `atualizado_em`)
  a semana atual e a próxima, mostra hoje, a semana, a etapa do House, a hora da sincronização e **o que mudou** entre
  versões (guardadas só por acréscimo em `cardapio_house_af`). Sem leitura, diz que não leu — nunca um prato velho.
- **Avisos da gerência:** próprios da Central (`avisos_af`). Escreve o dono, ou a gerência com o módulo; escolhe as telas
  (Central, Estação Delivery, Salão, Sushi, Bar), prioridade, início agendado e fim; retirar encerra na hora e **nunca
  apaga** (gatilho). Nas estações aparecem como papel creme abaixo do cabeçalho — nunca o balão nem a cor da Kai.
- **Equipe de hoje:** a escala vive numa planilha importada no TATÁ Plus; a Central **não a lê** (dado pessoal, sem
  autorização e sem leitura própria — Q-051). Escala planejada ≠ presença.
- **TATÁ Avaliação** (nome correto): só números públicos da última semana publicada (total, canais, nota, semanas sem
  publicar); nenhum nome ou texto de cliente sai.
- **TATÁ Seleção:** cartão com o login da Seleção; o banco dela está pausado (Q-053). **Pulso:** endereço não encontrado
  (Q-052). **Navegação em bolinhas do Delivery OS:** conceito aprovado não encontrado; proposta só no Figma, nó 9:2 (Q-055).

---

## 1. Mapa da arquitetura

```
                 tata-delivery-os (Cloudflare Worker, linhagem única q → u → v → w)
  login de sempre (Firebase, porta da u) ──► "/" de quem já entrou ──► /central?inicio=1   [v]
                                                                          │
              aparelho em modo estação touch (salvo no navegador) ◄───────┤ segue direto para a estação do setor
                                                                          ▼
  ┌──────────────────────────── TATÁ Central (/central) ─────────────────────────────┐
  │ Inteligência TATÁ (Kai): lê /api/operacao-real a cada 30 s e, só com o módulo     │
  │ Previsões, /api/previsao-diaria a cada 10 min. Não escreve em nada.  [w: módulos] │
  │                                                                                   │
  │ Operação                               Gestão e inteligência (dono e gerência)    │
  │  Delivery OS  → /operacao-real (Agora) │  Gestão     → menu=gestao                │
  │  Entregas     → console caixa + nuvem  │  Previsões  → menu=previsao              │
  │  Salão        → menu=salao             │  Reservas   → Get In (sessão própria)    │
  │  TATÁ OS      → app próprio (Vercel)   │  Relatórios → menu=relatorios, histórico │
  │  TATÁ Caixa   → SEM LINK (só no caixa) │  TATÁ Avaliação → Pages (números vivos)  │
  │  Academia     → app próprio (Vercel)   │  Seleção, Avisos, Usuários e acessos     │
  │                                        │  Estações e Telas → menu=tvs (só dono)   │
  └───────────────────────────────────────────────────────────────────────────────────┘
  Computador do caixa (127.0.0.1, nunca exposto): Entregas 5195 + Central de acompanhamento,
  Copiloto 5397, SAC, leitura do Gestor 5298, TATÁ Caixa (R15 18998 / app de teste 19009).
  Ponte assinada caixa → nuvem: só contagens e horários (nenhuma coordenada).
  /central/usuarios  [w]: administração de usuários e acessos, só o dono. Cada mudança é um evento em
  acesso_eventos (D1, só acrescenta) aplicado por gatilho na mesma transação.
```

### Sistemas e autoridade

| Sistema | Onde mora | É dono de | Entrada | Na Central |
|---|---|---|---|---|
| Delivery OS (operação real) | Worker `tata-delivery-os` | leitura da operação, ações do dia, previsões publicadas, histórico | sessão da Central (mesma) | cartão Delivery OS, Gestão, Previsões, Relatórios, Estações |
| Entregas (resumo) | Worker, `/operacao-real#/entregas` | nada: mostra o que a ponte do caixa publica | mesma sessão | cartão Entregas |
| Entregas (console completo, mapa, GPS) | caixa, 127.0.0.1:5195 | viagens, motoboys, GPS | código próprio no caixa, por perfil | cartão Entregas (z, D140): abre `/console/` e `/central/` em aba nova, sem Referer, **só no computador do caixa**; o cartão não dá acesso, o console pede o código do perfil; nada sai do caixa |
| Salão | Worker, `menu=salao` | leitura do Salão (comandas, mesas) | mesma sessão | cartão Salão |
| TATÁ OS | `tata-os-p10-production.vercel.app` | estoque, custódia, validade, etiquetas | **login próprio** | cartão (abre na origem) |
| TATÁ Caixa | só no computador do caixa | fechamento, borderô, Gerencial | local | cartão **sem link**, com o aviso |
| TATÁ Academia (Kai) | `tata-academia-jogo.vercel.app` | treino, perguntas, ranking | **login próprio** (apelido + PIN) | cartão (abre na origem) |
| Reservas | Get In (`operacional.getin.app`) | reservas | **sessão própria do Get In** | cartão (gestão); contagens do dia em Previsões (ad) |
| TATÁ Avaliação | `tata-avaliacoes.pages.dev` | avaliações semanais (iFood e salão) | público; `/admin` atrás do Cloudflare Access | linha na Gestão com os números públicos da última semana (af) + SAC do delivery |
| TATÁ Seleção | `tata-selecao.workers.dev/gestao/login` | recrutamento | **login próprio**; Supabase pausado (Q-053) | linha na Gestão (af) |
| Avisos da gerência | Worker, D1 `avisos_af` | avisos | mesma sessão; escrita só dono/gerência com o módulo | Hoje na casa + mural das estações (af) |
| Portal Líderes / TATÁ Plus (escalas, comunicados) | `lideres.tatasushi.tech` | escalas, comunicados | **login próprio** | **fora da Central desde a af** (independência; o TATÁ Plus segue igual) |
| TATÁ House | `tata-house.github.io` | refeitório (cardápio) | **PIN por função** | Hoje na casa lê o cardápio (af, Q-054); sublink abre o House |
| Motor preditivo | dentro do Delivery OS | previsão diária por canal e produto | — | Previsões; linha de previsão na Kai (gestão) |

Nenhum dado de um sistema é copiado para outro. A Central só leva a pessoa ao endereço que já existia.

### Acessos por pessoa (w): três camadas, sem cartão fixo por perfil

O perfil principal dá o **padrão**; o César mostra ou retira módulos **por pessoa** em `/central/usuarios`. O banco guarda
só a diferença (`acesso_modulos`: mostrar/retirar); "voltar ao padrão" apaga a diferença.

| Perfil (padrão inicial = os cartões da v) | Módulos |
|---|---|
| Dono (César) | todos os 13, sempre — não editável, inclusive Estações e Telas e "Usuários e acessos" |
| Gerência individual (Binho, Cinthia) | os 12 editáveis |
| Estação Delivery | Delivery OS, Entregas, TATÁ OS, Academia |
| Estação Salão | Delivery OS, Salão, TATÁ OS, Academia |
| Estações Sushi e Bar | Delivery OS, TATÁ OS, Academia |
| Atendimento | nenhum: a conta Atendimento só tem a tela própria; na administração só se pode desativar, reativar ou encerrar as sessões dela |
| Sem sessão | nenhum: volta para o login |

Gestão, Relatórios e TATÁ Caixa só podem ser mostrados para gerência individual (a guarda do D1 recusa para estação
coletiva). Mudar uma conta de gerência para estação apaga esses três da diferença.

| Camada | Onde é decidida | Para os módulos desta nuvem | Para apps de login próprio |
|---|---|---|---|
| 1. Visibilidade no menu | Central (`/central`), no servidor | o cartão só sai se o módulo está na lista efetiva | idem |
| 2. Autorização efetiva | **no servidor, inclusive pelo endereço direto** | `/operacao-real` e `/api/operacao-real` exigem um módulo de operação; `/api/previsao-diaria` exige Previsões; `/historico` exige Relatórios; `/api/historico/desempenho` exige Gestão ou Relatórios; `/api/acoes/hoje` exige Gestão (ou Delivery OS na estação Delivery). Recusa = 403 | **não**: esconder o cartão não tira o acesso — a página diz isso e dá o caminho de administração |
| 3. Permissões internas | dentro de cada app | leitura, sem autoridade operacional (Pronto, avisos, TVs e ingestão seguem só do dono) | as do próprio app |

Os dados da operação (`/api/operacao-real`) saem **cortados por lista branca** para conta de equipe: metadado sempre;
`dispatch_overview` só com Entregas; `salao` só com Salão; o resto do Delivery OS só com Delivery OS; chave nova e não
classificada fica fora até alguém classificá-la. `ETag`, `Last-Modified` e `Content-Length` saem da resposta cortada.
A Kai e a página usam a mesma lista de módulos (`data-modulos`), então a Kai não fala de módulo que a pessoa não tem.

**Onde administrar o que não é desta nuvem** (investigado em 08/12; nenhum tem integração segura comprovada):

| App | Como a autorização funciona hoje | Caminho de administração |
|---|---|---|
| TATÁ OS | papéis (Admin, RT, Operador) no banco do próprio TATÁ OS; não há tela de usuários publicada | no TATÁ OS (H1 em espera em outra sessão) |
| Academia | apelido + PIN | `tata-academia-jogo.vercel.app/gerencia.html` |
| Reservas | login único da equipe no app | `tatasushireservas.vercel.app/login` |
| Avaliações | página pública; `/admin` pelo Cloudflare Access | Zero Trust › Access › Applications |
| Portal Líderes | portão próprio | `lideres.tatasushi.tech` (a raiz responde 404; as páginas internas abrem) |
| TATÁ House | PIN por função | no próprio House |
| TATÁ Caixa | exclusivo do computador do caixa | no caixa — nada abre pela internet, com ou sem o cartão |

**Administração (`/central/usuarios`, só o dono; outra pessoa é mandada à Central, e POST de outra pessoa é 403):**
criar e aprovar usuário (nome curto + perfil + e-mail; a pessoa entra com o login de sempre e o Firebase confirma o
e-mail — nenhuma senha passa por aqui), aprovar ou recusar pedido pendente, ativar conta pendente com e-mail, mudar o
perfil principal, mostrar/retirar módulo, voltar ao padrão, desativar e reativar, encerrar as sessões, e o histórico
(eventos de acesso + auditoria de pedidos). Desativar, mudar perfil e encerrar sessões sobem a `session_version` e
apagam as sessões da conta — o mesmo mecanismo que a n e a o já respeitam. Estações touch coletivas, aparelhos
vinculados, acesso dos motoboys e códigos das TVs não passam por aqui e não mudaram.

## 2. Identidade: o que é único e o que não é

- **Uma sessão só** (a mesma de antes, Firebase + sessões no D1): Central, Delivery OS, Entregas na nuvem, Salão,
  Gestão, Previsões, Relatórios, Estações e Telas.
- **Login próprio, fronteira declarada** (não há SSO e nada finge haver): TATÁ OS, Academia, Reservas, Portal Líderes,
  TATÁ House, área administrativa das Avaliações. O cartão diz “Abre no sistema de origem, com o seu próprio acesso”.
- **Local, sem rede**: TATÁ Caixa e o console completo de Entregas. Nenhuma operação financeira sai do caixa.
- Nenhum token, código ou senha em endereço. Links externos abrem em nova aba, sem `Referer`.
- A Central não cria conta, sessão, cookie, segredo, tabela, binding nem rota de dados.

**Achado e correção (08/12):** na cadeia que está no ar, os arquivos `.js` e `.css` só eram entregues a César e
Atendimento. Uma conta de equipe ativa abriria a operação e a Central sem estilo e sem código. Desde a revisão o
(Q-039) era assim. Hoje não aparece, porque nenhuma conta de equipe está ativa. A v entrega esses arquivos só depois
de a u recusar (401), e só a quem tem conta de equipe **ativa**, pela mesma regra da camada de setores. Fica fora:
`.html`, `/api`, robô e dados.

## 3. Inteligência TATÁ (camada lógica)

Contrato `tata.inteligencia.central@1` (`assets/inteligencia-tata.js`). A camada não é dona de nada e não calcula de
novo o que já existe: a leitura é a do Assistente Tatá, aprovada em 08/12, e a Kai é a da Academia.

- **Vocabulário:** unidade, canal, turno, produto, setor, pedido, reserva, indicador, período, estado operacional,
  origem, atualização, confiabilidade.
- **Classes**, uma por afirmação: observado, derivado, estimativa, previsão, hipótese, sugestão.
- **Antes de usar uma leitura**, recusa:
  - outra unidade, demonstração e formato estranho;
  - relógio adiantado em mais de 60 s;
  - leitura fora de ordem ou repetida;
  - leitura com mais de 46 s, que vira “Sem leitura atual”.
- **Ausência não é prova:** sem leitura, a Kai fica ausente e nada é afirmado. Uma lista de produção não lida não
  vira “0 em preparo”.
- **Cruzamentos feitos agora**, só com as duas pontas observadas, lado a lado e sem causa:
  - Delivery × Entregas: entregadores esperando × próxima volta prevista;
  - Salão × produção compartilhada;
  - pedidos do dia × previsão do dia (unidades diferentes: os números não se comparam).
- **Cruzamentos sem fonte** (mostrados à gestão, com o motivo, em vez de estimativa sem base):
  - reservas × capacidade;
  - previsão × estoque;
  - consumo × CMV;
  - Academia × desempenho (dado de funcionário: decisão do César);
  - escalas × demanda;
  - caixa × canais;
  - clima × demanda;
  - histórico × mudanças.
- **Corte por módulo (w):** a Kai recebe a lista efetiva de módulos da pessoa. Sem Entregas, Salão, Delivery OS ou
  Previsões, não há item, link nem previsão desses módulos — e o servidor também não entrega esses dados.
- **Nunca escreve em nada.** Se falhar, só a Kai fica ausente: a operação não para.

## 4. Manual curto

- **Entrar:** abrir `https://tata-delivery-os.tata-selecao.workers.dev`, fazer o login de sempre e cair na Central.
  Tocar o cartão do que vai usar.
- **Estações touch:** se o aparelho está em modo estação, ele segue direto para a estação do setor, como antes.
  Links, QR Codes e atalhos antigos continuam abrindo o mesmo lugar, porque nenhum endereço foi removido.
- **Delivery OS:** o menu de cima agora é **Central · Agora · Operação**. Gestão, TVs e Etiquetas saíram do menu de
  cima e da Estação TATÁ, e entram pela Central. Os endereços antigos (`menu=gestao`, `menu=tvs`, `menu=etiquetas`)
  continuam funcionando.
- **Usuários e acessos (só o César):** Central › Gestão › Usuários e acessos (`/central/usuarios`). Cada conta mostra
  estado, perfil, e-mail, sessões ativas e a tabela de módulos (no menu / acesso / dentro do app). Cada botão grava um
  evento; nada é apagado do histórico.
- **TATÁ Caixa:** só no computador do caixa. A Central só avisa onde ele fica.
- **Se a Central falhar:** ela responde “Central indisponível agora” com o link da operação. O login e a operação não
  dependem dela.

## 5. Versões, provas e volta

| Item | Valor |
|---|---|
| Base no ar antes | u `2a29dff9-2f70-463c-bb4e-4ad171d8908b` |
| Revisão v (Central) | **no ar desde 08/12, 20h34**, `fb69b398-6867-4618-8bc3-041ca5ac9c47` (D133; recibo `RECIBO_REVISAO_0812_V.json` do lab) |
| Volta da v | `wrangler versions deploy 2a29dff9-2f70-463c-bb4e-4ad171d8908b@100% --config wrangler.revisao-0812-u.json` |
| Migração da w | **aplicada em 08/12, 20h35**: `MIGRATED`, 6 objetos, esquema existente idêntico (30 objetos, mesmo hash), tabelas novas vazias (recibo `MIGRACAO_ACESSOS_W.json`) |
| Revisão w (acessos) | **no ar desde 08/12, 20h40**, `f8039bf2-6be6-492f-a3bf-fecf1e6dd4b3` (D134; recibo `RECIBO_REVISAO_0812_W.json`) |
| Volta da w | `wrangler versions deploy fb69b398-6867-4618-8bc3-041ca5ac9c47@100% --config wrangler.revisao-0812-v.json` (as tabelas novas podem ficar: a v não as lê) |
| Revisão x (homologação real) | **no ar desde 09/12, 00h01**, `da6e0434-20ff-47b7-ac18-e509ee1c8f06` (D135; recibo `RECIBO_REVISAO_0812_X.json`). Só 4 arquivos de tela sobre a w: leitura que não morre, Central pela validade, aviso da impressão, Prazos em ordem de ação, navegação sem Salão/bancada/cópia, Kai sem faixa de indicadores. Ensaio com 36 baterias verdes |
| Volta da x | `wrangler versions deploy f8039bf2-6be6-492f-a3bf-fecf1e6dd4b3@100% --config wrangler.revisao-0812-w.json` |
| Revisão y (SAC) | **no ar desde 09/12, 07h21**, `52fa1c27-1a2c-4942-bd31-2d178e7a0a45` (D138; recibo `RECIBO_REVISAO_0912_Y.json`): resumo do SAC na nuvem, só contagens, esperas e comandas comprovadas |
| Volta da y | `wrangler versions deploy da6e0434-20ff-47b7-ac18-e509ee1c8f06@100% --config wrangler.revisao-0812-x.json` |
| Revisão z (impressão e Entregas) | **no ar desde 09/12, 07h51**, `5959a209-e05d-42de-b0fc-35171313b6bb` (D140; recibo `RECIBO_REVISAO_0912_Z.json`): um toque imprime um bilhete; o cartão Entregas abre o console do caixa |
| Volta da z | `wrangler versions deploy 52fa1c27-1a2c-4942-bd31-2d178e7a0a45@100% --config wrangler.revisao-0912-y.json` |
| Revisão aa (Kai) | **no ar desde 09/12, 08h16**, `ea8f9d38-4791-4f05-b335-c198557ed910` (D143; recibo `RECIBO_REVISAO_0912_AA.json`): só 2 arquivos de tela sobre a z, o painel da Kai e o CSS dela; servidor idêntico ao da z |
| Volta da aa | `wrangler versions deploy 5959a209-e05d-42de-b0fc-35171313b6bb@100% --config wrangler.revisao-0912-z.json` |
| Revisão ab (reservas do Get In) | **no ar desde 09/12, 13h18**, `a065b7b1-a167-4c5d-84b0-78c2d16f78f8` (D145; recibo `RECIBO_REVISAO_0912_AB.json`): o agregado assinado do Get In entra pela ingestão da previsão (tabela `reservas_dia_r1`) e a Kai o lê pela mesma permissão de Previsões |
| Volta da ab | `wrangler versions deploy ea8f9d38-4791-4f05-b335-c198557ed910@100% --config wrangler.revisao-0912-aa.json` (a tabela pode ficar: a aa não a lê) |
| Revisão ac (Q-049) | **no ar desde 09/12, 13h45**, `cb9ab068-98e6-4f4c-9aea-de1f195b82a2` (D145; recibo `RECIBO_REVISAO_0912_AC.json`): sequência Teknisa com o aviso “complementos não conferidos”; contrato aceita só essa classe a mais |
| Volta da ac | `wrangler versions deploy a065b7b1-a167-4c5d-84b0-78c2d16f78f8@100% --config wrangler.revisao-0912-ab.json` |
| Revisão ad (reservas na Gestão) | **no ar desde 09/12, 14h30**, `999c6206-e1da-4574-bad6-598e0a274112` (D146; recibo `RECIBO_REVISAO_0912_AD.json`): reservas do Get In em Previsões, ao lado da previsão; cartão Reservas e `/eventos` no Get In |
| Volta da ad | `wrangler versions deploy cb9ab068-98e6-4f4c-9aea-de1f195b82a2@100% --config wrangler.revisao-0912-ac.json` |
| Revisão ae (horários do Delivery) | **no ar desde 09/12, 15h50**, `72b5cf67-251a-4e79-b801-0b22f5872644` (D147; recibo `RECIBO_REVISAO_0912_AE.json`): tela do Delivery e Kai distinguem pausa programada, retomada, falha de leitura, leitor em dia e ausência real de pedidos |
| Volta da ae | `wrangler versions deploy 999c6206-e1da-4574-bad6-598e0a274112@100% --config wrangler.revisao-0912-ad.json` |
| Revisão af (Central em três territórios) | **no ar desde 09/12, 18h48**, `e255b744-45ec-442f-8066-69a16fa3617b` (D148; recibo `RECIBO_REVISAO_0912_AF.json`; publicada no serviço por autorização expressa do César): Aplicativos, Hoje na casa (cardápio do House, avisos, escala não ligada) e Gestão; sem TATÁ Plus; Avisos com mural nas estações; tabelas `avisos_af` e `cardapio_house_af`; segredo `HOUSE_LEITURA` |
| Volta da af | `wrangler versions deploy 72b5cf67-251a-4e79-b801-0b22f5872644@100% --config wrangler.revisao-0912-ae.json` (as tabelas novas podem ficar: a ae não as lê) |
| Cópia isolada para publicar | tirada do Git e **montada sobre os arquivos de tela que estão no ar**: o Git guarda LF, e o ar tem CRLF (D133). A trava compara byte a byte |
| Testes da Central | `qa/central-v.test.mjs` 110/110 com o corpo real; `qa/mutantes-central-v.cjs` 25/25 mutantes pegos |
| Bateria da linhagem | os 30 testes da u + os 2 da Central, dentro de `revisao-0812-v/publicar.mjs` |
| Testes dos acessos | `qa/acessos-w.test.mjs` 86/86 (DDL real de produção, gatilhos em SQLite, camada do Worker, Central, administração, Kai); `qa/mutantes-acessos-w.cjs` 35/35 |
| Ensaio da migração | numa cópia local do esquema real: MIGRATED, esquema existente idêntico (13 objetos, mesmo hash), segunda execução ALREADY_PRESENT, estado parcial recusado |
| Tela | bancada local `qa/central-v-tela.mjs` em 1024×768 e celular, com 7 perfis e o encaminhamento da estação |

## 6. Limitações reais (não escondidas)

1. **Q-045 continua aberta** (exceção na trava de perfis do lançador da 5195 para a conta de máquina da ponte; a
   tentativa da Q-044 se desfez sozinha, D132). Nada foi feito por cima dela. Até lá, com o GPS ligado, a volta
   prevista fica só na Central de acompanhamento do caixa. Medido em 08/12, às 18h52: o resumo das viagens chegou
   à nuvem a cada leitura (26 s de idade), no formato antigo, sem hora de volta. A Kai mostra as viagens em rota
   observadas e, sem a hora, diz “Volta prevista indisponível”; o cruzamento Delivery × Entregas não aparece.
2. **A Central com sessão não foi aberta por mim no ar**, porque não entro com senha de ninguém. O que está provado no
   ar é sem sessão: login, modelo nunca cru e arquivos 401. A tela com sessão está provada na bancada, com o corpo
   real da operação.
3. **Contas de equipe** (Salão, Sushi, Bar, Delivery, Binho, Cinthia) seguem `pending_activation`. A correção dos
   arquivos para equipe e o corte por módulo estão prontos e testados, mas só se provam no ar quando o César ativar a
   primeira conta pela administração.
3b. **Acessos por pessoa só valem nesta nuvem.** Nos apps de login próprio, esconder o cartão não tira o acesso, e a
   página diz isso. Integrar a autorização deles exige integração segura e comprovada em cada um — não existe hoje.
4. **TATÁ Caixa** (leituras no caixa em 08/12, 23h43–23h50, só leitura, D136):
   - **Borderô novo:** os mais recentes no caixa são `BORDERO ITAIM atualizado em 01.12.2026` (salvo em 02/12, 16h01)
     e `… atualizado em 02.12.2026` (salvo em 02/12, 14h05). Têm as mesmas abas, mas fórmulas e macros diferentes, e
     nenhum é o modelo do laboratório de fechamento. Qual é o oficial: **Q-047** (`PAUSE`). Nada foi promovido.
   - **Gerencial V17:** existe (`cbdf50c8`, 25/11), de laboratório e treino, nunca promovido (D139). A bancada de 25/11
     passou com o MODELO_OFICIAL_V2; o app de treino mudou em 26/11 e a nova rodada isolada está no D145.
   - **RC4:** instalado e verificado desde 14/11, uso financeiro **não liberado**; a autorização do César de 14/11
     mantém a produção bloqueada até os gates (borderô oficial, turno real, persistência, backup, aprovação humana).
   - O Gerencial do laboratório tem 8 campos. Os 13 campos são a conferência por foto.
   - Nenhuma homologação financeira existe.
   - **18998 e 19009:** respondem `ok:true` (`SYNC-PILOTO-R1`, 0 itens). Isso prova só que respondem.
   - Nenhum arquivo financeiro foi aberto para escrita e nenhuma configuração mudou.
4b. **Impressão da praça:** um toque gera um bilhete só (z, D140). No caixa, a impressora oferecida é a `CAIXA` (padrão
   do Windows, preservada pela Q-048); para sair na praça, quem imprime escolhe a impressora dela. Papel numa impressora
   real ainda não foi comprovado.
5. **Apps de login próprio:** nenhum login foi testado por mim. Em 08/12, às 18h52, uma leitura de cada atalho
   (sem login) conferiu o título da página, não só o 200:
   - TATÁ OS: “TATÁ OS · Operação”, sem mudança desde 05/12. Em 08/12 provei a identidade: o endereço da Central
     serve, byte a byte, a branch `feature/gagent-v4-bootstrap-gated-20261109` (6 de 6 arquivos por SHA-256). A
     atualização paralela (H1: branch `claude/loving-johnson-im1dpw`, commit local `436115fd`, pacote R19) **não está
     publicada** e segue em espera; a Central aponta para o ambiente oficial que existe e nada foi sobrescrito.
   - Academia: a release de outubro falhou. A página da gerência (“TATÁ Academia · Gerência”) foi republicada hoje,
     às 18h30, fora desta missão; abre, mas o login não foi testado.
   - Avaliações: abre; o deploy de 27/10 segue “não verificado”.
   - Reservas: `/login` abre (“TATÁ Sushi — Operação Dia dos Namorados”); a fonte do app publicado é desconhecida.
   - Portal Líderes: os painéis abrem (republicados hoje, às 16h01); a raiz responde 404 e o código não está neste
     computador.
   - TATÁ House: abre, sem mudança desde 07/10.
6. **Reservas (Q-050 respondida, D145):** a fonte real é o Get In, coletado no caixa às 20h50 e 00h00 e publicado
   às 21h10 e 00h20 (só contagens). A nuvem e a Kai mostram a coleta mais recente de hoje e de amanhã, com a hora da
   coleta. Reserva feita depois da coleta não aparece; reserva não é comparecimento nem capacidade. O app antigo do Dia
   dos Namorados (Supabase pausado) não foi reativado.
   Na Gestão, as contagens aparecem em Previsões (ad); o cartão Reservas e `/eventos` abrem o Get In. O motor
   preditivo não usa reservas (`NOT_USED_UNCALIBRATED`): 16 dias de base não comprovam melhoria; capacidade segue sem
   fonte (Q-009).
6b. **Q-049 (D145):** a nuvem já mostra a sequência com o aviso “complementos não conferidos”; o produtor do caixa e a
   memória diária dos vínculos entram na janela noturna. Até lá, a tela fica como antes.
7. **Cruzamentos sem fonte:** os 8 da §3 ficam declarados, sem estimativa.
8. **Previsão:** é diária e nunca vira previsão por hora.
9. **SAC na nuvem (Q-046, y):** o resumo sem dados do cliente está publicado; a ponte do caixa que o envia é instalada
   fora do expediente (D138). Até ela rodar, a nuvem mostra “—” (não lido, nunca zero).
10. **Kai:** reformulada na revisão aa (D143). Falta o checkpoint visual do César com sessão.
