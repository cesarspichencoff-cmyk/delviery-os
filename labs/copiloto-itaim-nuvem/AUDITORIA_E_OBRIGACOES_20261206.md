# Auditoria adversarial e obrigações da missão (06/12, ~03h30)

Tudo medido de fora (curl, wrangler só leitura) ou no Foxxy. O caixa não foi lido nesta rodada: o Desktop Commander
perdeu a autenticação.

## 1. Auditoria
| Eixo | Medição | Veredito |
|---|---|---|
| Segurança, borda | 19 rotas sem sessão: tudo 401/405, exceto o login (200). `POST /api/actions/prepare` → 403. `.env`, `wrangler.json`, recibos, JS e `../` → 401. | fechado |
| Segurança, cabeçalhos | Login: CSP `default-src 'self'` com `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `no-store`, `nosniff`. Entregas: o mesmo contra moldura. | bom |
| Integração | No ar d7559efb@100 = cabeça da `publicacao_linhagem` (commit 11ce3c7c); trava livre. | coerente |
| Estabilidade | Sonda passiva viva (pid 29304); fora do turno, Salão em dente de serra 12–81 s por aliasing (feed ~60 s × sonda 62 s). | prova do turno pendente |
| Desempenho | Borda: 49–78 ms (5 amostras, caminho 401). | sem alerta; carga do turno não medida |
| Usabilidade de toque | 170–172 alvos < 48 px → **0** nas três telas; texto < 14 px em ~45% (`toque-0612/RECIBO_TOQUE_48.json`). | alvos fechados; tipografia aberta |
| Privacidade, SAC | Montador nunca envia o trecho; sem atestado não sai nem código (27/27, mutantes 11/11). | travado pela Q-032 |
| R84 | Runtime do caixa chama a ponte ~6 s; 16/16 com 400 antes do nonce (`r84-0612/`). | **achado aberto** |

## 2. Obrigações da missão original
| Obrigação | Estado | Prova ou motivo |
|---|---|---|
| Regra dos 180 s, última leitura ≠ última mudança | FECHADA nas duas pontas; prova no turno pendente | contrato v2, revisão h, caixa 17/17 |
| 15 min só como contingência | no ar desde a f | doc da revisão f |
| Evidência de comanda, Salão | no ar; instabilidade do Salão a medir no turno | sonda |
| Linhagem e QA | trava + linhagem no D1; suítes e mutantes por frente | §1 |
| SAC 5397 | montador pronto, **não instalado**; Q-032 PAUSE | `sac-5397/` |
| R84: batimento e recusas | diagnosticado (400 antes do nonce), causa não provada; Q-033 PAUSE | `r84-0612/` |
| Pronto automático, duas sacolas | **nunca preparado** (tabela vazia); só em ensaio supervisionado | idem |
| Ficha de Entregas | **adiada**: 1 viagem `em_rota` aberta; instalador oficial aguarda ocioso até 09h45. URL pública ainda sem a ficha. | `aguardar-ficha.cjs` no caixa |
| Tatá, Prazos, Expedição | no ar; qa-tata 20/20; regras candidatas da Expedição com o César | — |
| Homologação e monitoramento passivo | sonda até 07/12 02h20Z | `sonda-turno-20261206.jsonl` |
| Toque (1024×768, tablet, celular, 48×48) | **feito no código, não publicado** | `toque-0612/` |
| Auditoria de segurança do servidor | feita de fora, sem achado | §1 |
| Controle de publicação | trava + linhagem conferidas | §1 |
| Estação R7 | Salão e Delivery no ar; Academia, escalas, comunicados e refeitório integrados como passagem pela Q-034 (revisão i); Q-004 só para módulos novos | `ESTACAO_R7_ESCOPO_20261206.md` |

## 3. Atualização das ~04h50 SP (07h50Z): o que mudou desde as 03h30

O Desktop Commander voltou. O caixa foi lido, e escrito só onde a missão autoriza. As §1 e §2 acima ficam como
estavam às 03h30; onde divergirem, vale esta seção.

| Obrigação | Agora | Prova |
|---|---|---|
| R84 | **Causa provada e corrigida.** O relógio do caixa estava 16,8 s adiantado e a ponte recusa acima de 15 s. Ressincronizado sob a Q-033: de −16842 para +36 ms. CONNECTED/IDLE desde 07:14:05Z. A tolerância não foi mexida. **O problema volta em ~2,2 dias sem uma fonte de hora persistente (Q-035, PAUSE).** | `r84-0612/RECIBO_Q033_RELOGIO.json` |
| SAC 5397, Q-032 | **Identidade verificável.** `restaurantIds` e o registro da loja vêm da sessão do Gestor, na mesma passada. Leitura ao vivo às 07:48:54Z: 1 loja, 53069, Rua João Cachoeira 278, CEP 04535000 → ok. Multiloja, outra loja ou registro ausente bloqueiam, mesmo com atestado. O robô candidato foi gerado e passou no `node --check`, mas **não está instalado**: a troca exige reiniciar a 5397 em janela segura. | `q032-0612/RECIBO_Q032_IDENTIDADE.json`; 43/43; mutantes 19/19 |
| Sacolas, Q-031 | Resolvido o que tem evidência: 1500 e pares (decisões de 26/11), ponte da Coca Zero, guarda de garrafa e latas. A correção do motor da Academia e cinco perguntas de regra **seguem com o César**. Ponte e guarda ainda não estão ligadas ao leitor do caixa. | `sacolas-q031/`; 22/22; mutantes 9/9; real 18/18 |
| Estação R7, Q-034 | Academia, Escalas, Comunicados e Refeitório entram como passagem no hub Operação (Salão e Delivery) e na Gestão. O cliente da estação não está no repositório. | `ESTACAO_R7_ESCOPO_20261206.md`; casa-tata 11/11 |
| Toque e leitura, revisão i | Piso de 14 px. Seletor de mesas por praça com alvos de 48 px. Alvo de toque na planta. Hubs: 347 alvos, nenhum abaixo de 48 px. Pacote real: sacolas 18/18, mutantes 7/7, QA temporal em 26 rodadas com 0 erros e 0 escritas. **Não publicada.** | `toque-0612/RECIBO_REVISAO_I.json` |
| Ficha de Entregas | Segue **adiada**. O vigia (pid 32708) só instala com zero viagens ativas, até 09h45 SP. Nenhuma viagem foi encerrada. | `aguardar-ficha.log`, no caixa |
| Sonda do turno | Viva no Foxxy (pid 29304) até 07/12 02h20Z | `sonda-turno-20261206.jsonl` |
| Surface Truth, Visual Director, Motion Director | **Contratos não encontrados** neste repositório; o caixa não foi vasculhado. O equilíbrio seguiu as fontes visuais canônicas (`docs/design/`) e foi medido pela QA de toque. Nenhuma animação foi acrescentada. | — |

## 4. Próxima ação mais segura, em ordem
1. Depois do turno, ler a sonda. Se o Salão e a lista ficarem estáveis, publicar a revisão i pela linhagem, com a h de
   rollback. Na mesma janela segura, homologando cada peça antes da seguinte:
   - instalar o robô candidato e a rota do SAC na 5397;
   - ligar a ponte e a guarda da Q-031 ao leitor do caixa.
2. A ficha de Entregas fica com o vigia.
3. Decisões do César:
   - Q-031: escolher a alternativa do motor e responder as cinco perguntas;
   - Q-035: fonte de hora, **antes de ~08/12 à noite**;
   - Q-032: confirmar a evidência.

## 5. Atualização das ~05h40 SP (08h40Z), depois das respostas do César na rodada c

Janela segura: loja fechada, 05h20 a 05h35 SP. Cada peça foi homologada antes da seguinte. As seções 3 e 4 ficam como
estavam; onde divergirem, vale esta.

| Obrigação | Agora | Prova |
|---|---|---|
| Sacolas, Q-031 | **Instalado no caixa.** O motor da Academia passou a decidir lata e garrafa pela classificação do catálogo (branch local, motor `e496ea2b`). As regras de 05/10 não mudaram. O instalador reconstrói o motor no caixa e confere o SHA-256 de tudo. Leitor real com pedidos sintéticos: Kizakura 720 + Kids saiu de "1 exata" (errado) para "2 exatas"; vinho 750 e 6 águas saíram de "1 exata" para "a conferir". Rollback com SHA. **Nenhum pedido real passou ainda.** As cinco dúvidas que restam viraram a **Q-036**. | `sacolas-q031/RECIBO_Q031_INSTALACAO_CAIXA.json`, `Q031_DECISAO_20261206.md` §3 |
| SAC, Q-032 | **Robô com identidade instalado.** Ao reiniciar a 5397, o vigia a reabriu em 29 s. `/robo/mensagens` traz a loja lida do Gestor; o pino confere, e o controle com CEP errado é recusado. Leitura real pela `sac-chat-r115` no caixa: `ok`, `sessao_gestor` 53069, 4 conversas, nenhum trecho exposto. **A rota da 5397 e o trecho até a nuvem vão com a revisão i.** | `q032-0612/RECIBO_Q032_IDENTIDADE.json` |
| R84 e automações iFood | Transporte **CONNECTED/IDLE** antes (pid 30048) e depois (pid 25772) do reinício. O robô de ações R83 (Pronto e aviso) ficou intacto: a diferença no caixa são 3 linhas a mais e 2 a menos, só identidade e campo `loja`. **Isso é transporte, não automação homologada.** Nenhum Pronto nem aviso foi acionado, as automáticas seguem desligadas, e a próxima prova real continua sendo um pedido vigente com confirmação física do usuário pelo app (checkpoint R84 de 02/12). | `R84_TRANSPORT_HEALTH.json` no caixa |
| Relógio, Q-035 | ver §5.1 | `r84-0612/RECIBO_Q035_HORA.json` |
| Surface Truth (VÉRTICE `vertice-active`) | Contratos lidos na fonte canônica. Aplicados: o alvo de toque visível tem de ser o alvo real. **Achado e corrigido na revisão i:** 8 pares de alvos vizinhos se sobrepunham (bar 41–45 e banquetas 51–55), e o recibo dizia "sem sobreposição". Guarda nova, que reprova o mapa antigo. `AUTOMATED_PASS`; aceitação humana no aparelho não feita. | `qa/alvos-planta.test.mjs`, `toque-0612/RECIBO_REVISAO_I.json` |
| Estação R7 | **Pacote original não encontrado.** `ESTACAO_TATA_R7_INSTALACAO_LOCAL.zip` não está no Foxxy, em nenhuma pasta do C:\ do caixa, no Drive nem no Gmail. A `CP62_ESTACAO` do caixa é a estação de conferência do fechamento, não a R7. Sem os originais, nenhuma tela da R7 foi imitada, e nada de portal de links. | `claude-0612/busca-r7.txt` no caixa |
| Entregas | Viagem ativa preservada (`active: 1`). A ficha segue adiada pelo vigia. | `aguardar-ficha.log` |
| Revisão i | Ainda não publicada. A h segue no ar até a sonda do turno (07/12 02h20Z). | — |

### 5.1 Relógio, Q-035 — respondida (fechada às 13h10Z)

- Configurado às 07:59Z: fontes a.st1.ntp.br e time.cloudflare.com, consulta a cada 1 h, correção gradual até 10 s.
  Às 09:11Z, `UpdateInterval` 360000 → 100: com 360000 o desvio crescia ~0,1 s/h e a correção não alcançava.
- **Recuperação automática:** sincronizações de hora em hora sem intervenção (04:59, 05:59, 06:58, 07:58, 08:58, 09:58
  locais; camada 2).
- **Reinício do serviço:** voltou como Automático, ficou ~46 min em "Local CMOS Clock" e retornou **sozinho** ao NTP.
- **UpdateInterval 100 é adequado:** depois de cada sincronização a correção é gradual (maior passo 0,077 s em 5 min,
  nunca perto dos 250 ms que fazem os leitores recalibrarem). Em regime, o desvio fica entre −0,05 e −0,20 s; o pior
  de 61 medidas em processos novos foi −0,45 s. A tolerância da R84 (15 s) não foi mexida; R84 CONNECTED/IDLE.
- **Não provado:** reinício da máquina, não feito por instrução (PDV em operação). A persistência depois do reboot é
  inferida do registro e do serviço Automático. Rollback pronto e não executado.
- Recibo: `r84-0612/RECIBO_Q035_HORA.json`.

## 6. Atualização das ~10h45 SP (13h45Z): retomada da missão definitiva

Loja aberta para o almoço de domingo: nada foi instalado nem reiniciado no caixa nesta rodada. Tudo abaixo é leitura,
teste no Foxxy ou preparação com SHA.

| Frente | Agora | Prova |
|---|---|---|
| Q-035, relógio | **Fechada** (§5.1). Commits e STATE enviados; remoto = local = `64091daf` antes desta rodada. | `r84-0612/RECIBO_Q035_HORA.json` |
| Sonda do turno | Viva (pid 29304, até 07/12 02h20Z). 506 amostras: Salão 494 OBSERVED, 12 UNKNOWN; idade do Salão quando observado p50 46 s, p90 69 s, máx. 83 s; leitura máx. 38 s; nenhuma lacuna da sonda. | `sonda-turno-20261206.jsonl` |
| **Salão UNKNOWN intermitente: causa achada** | O histórico da ponte no caixa (`health-r90-2026-12-06.jsonl`, 1.587 ciclos) tem 37 ciclos com Salão UNKNOWN. **35 deles caem na mesma fase do minuto** (sequência em :01,1–:01,2 s): 35 de 190 ciclos dessa fase, contra 2 de ~1.390 nas outras. É o instante em que o produtor do Salão publica o recibo novo (`latest.json`) antes do feed (`latest-feed.json`). A leitura cai entre os dois, a conferência de alinhamento recusa, e o modelo agrupa o motivo como `SOURCE_UNAVAILABLE` (diagnóstico capturado às 13h37Z). **Não é envelhecimento nem queda do leitor:** a idade nunca passou de 83 s e o ciclo seguinte, ~23 s depois, volta a OBSERVED. É UNKNOWN honesto, não um número falso. | `claude-0612/salao-fase.cjs`, `salao-unknown-diag.jsonl` no caixa |
| Correção do Salão | **Não aplicada.** Candidata: na ponte, uma releitura do Salão ~1,5 s depois quando o motivo for de alinhamento, no mesmo ciclo; ou tirar a fase da ponte de :01. Exige teste fora do ar e janela segura, porque a ponte é o publicador vivo. | — |
| SAC T2 | **Preparado no caixa, não instalado.** 12/12 arquivos com SHA conferido; gancho ensaiado em memória contra a 5397 atual; Foxxy 35/35 e mutantes 9/9. A leitura real abre a gaveta de conversas do Gestor por clique, então a instalação e o reinício ficam para a janela de loja fechada. | `sac-5397/RECIBO_SAC_LOJA_T2.json` |
| Sacolas com pedidos reais | Replay no Foxxy de 244 pedidos de 05/12: motor antigo = caixa em 43/43; motor novo = antigo em 61/61 mapeados. Dúvidas 1, 2 e 4 da Q-036 sem caso real; 3 sem mudar número; **5 domina: 183/244 pedidos com linha fora do catálogo, 103 linhas só "SKU"**. | `sacolas-q031/Q031_DECISAO_20261206.md` §3.6, `sacolas-q031/evidencias-reais/` |
| R84 e automações iFood | CONNECTED/IDLE às 13h33Z e 13h36Z (pid 25772). Nenhum Pronto ou aviso acionado; automáticas seguem desligadas. Homologação real continua exigindo pedido vigente com confirmação física do usuário. | `R84_TRANSPORT_HEALTH.json` |
| Ficha de Entregas | Viagem ainda ativa (`active: 1`) às 13h37Z pelo instalador oficial em modo conferência. O vigia parou às 09h45 SP por desenho, sem instalar. Nenhuma viagem encerrada. Quem fecha é a operação. | `aguardar-ficha.log` |
| Revisões h e i | h no ar. i pronta e não publicada; guarda de alvos da planta verde (32 mesas). Publicação depois da sonda, pela linhagem, com h de rollback. | `toque-0612/RECIBO_REVISAO_I.json` |
| Estação R7 | Sem o ZIP original, nada da R7 foi refeito. Etiquetas seguem como atalho de leitura da impressão do caixa, com impressão humana. Academia, escalas, comunicados e refeitório **não** estão presos à Q-004 (correção de 06/12 ~12h SP: o relato anterior errou): a Q-034 autorizou integrar o que já existe, e as quatro passagens estão nos hubs da revisão i; só a tela da própria estação depende do ZIP. | `ESTACAO_R7_ESCOPO_20261206.md` |
| Gerência | Sem superfície própria; o acesso de teste venceu em 02/12. Acesso novo é permissão do César. | idem |
| Toque e tablet | Feito no código da revisão i (alvos 48 px, planta sem sobreposição); aceitação humana no aparelho não feita. | `toque-0612/` |

**Na próxima janela segura (loja fechada, R84 IDLE):** instalar e reiniciar o SAC (comandos no recibo), ler
`/api/sac/chat` uma vez e abrir `/sac`. Depois da sonda: publicar a revisão i pela linhagem.

## 7. Atualização das ~12h30 SP (15h30Z): rodada b da missão

Loja aberta (almoço). Nada foi instalado nem reiniciado no caixa. Onde divergir da §6, vale esta.

| Frente | Agora | Prova |
|---|---|---|
| Salão, corrida recibo × feed | **Reproduzido em laboratório no caixa** (raiz própria, coletor e materializador reais, 40 gerações): original 28 leituras rasgadas, releitura limitada 2. Intervalo latest→feed medido 1,58–1,66 s. Escolhida a releitura limitada (250/600/1000 ms, prazo de 6 s porque a captura com delivery já leva até 7,1 s e a ponte mata em 8 s); publicação atômica dos dois arquivos recusada (muda produtor e leitores). Módulo 19/19, mutantes 8/8. Instalador ensaiado no caixa (âncoras e sintaxe ok). **Não instalado:** falta a rodada com o módulo final (marcada para 23h40 SP, só laboratório), e a instalação automática na janela foi bloqueada pela política de execução: decisão humana. | `salao-corrida/SALAO_CORRIDA_20261206.md`, `RECIBO_SALAO_CORRIDA.json` |
| Incidente do almoço | 11h59 e 12h09–12h15 SP: coletor do Salão adiou por `DELIVERY_NOT_HEALTHY`, um ERROR às 12h12 e cooldown; normal às 12h16:03. A 1ª ocorrência foi antes do laboratório; o laboratório (12h07–12h15) foi parado. Regra nova: nenhum laboratório no caixa no expediente. | idem §3 |
| Sacolas, Q-036 | Característica física recuperada (Fanta 350 lata pelo cardápio; Heineken, Heineken Zero e Blue Moon long neck pelo Teknisa; Kurabitono 900 é Kurapack; saquê em lata preservado). Correspondência por código (Teknisa = `externalCode` do iFood): **158/244 pedidos inteiros automáticos**; 24 pares duvidosos para aprovação (20 com candidato, 4 sem). As 103 linhas "SKU" nomeadas pelo candidato da revisão j (103 → 0, nada mais muda). Q-036 segue aberta. | `sacolas-q031/Q031_DECISAO_20261206.md` §3.7 |
| Entregas | A viagem que trava a ficha está aberta **desde antes de 02h34 SP** (primeira checagem do vigia): 1 viagem `em_rota` com 1 entrega `em_rota`, sem ocorrência e sem repasse, motoboy em `em_rota`, 0 pendências de sincronização. É resto do turno de ontem, não entrega em andamento. Nenhuma viagem foi encerrada. Quem fecha é o motoboy no app ou o operador na console; o vigia instala sozinho quando zerar, antes das 09h45. | `viagem-ativa.cjs` (só leitura) no caixa |
| SAC T2 | Conferido às 15h22Z: a 5397 segue no SHA de origem do instalador (`d680400f…`), pasta não instalada, R84 CONNECTED/IDLE. Continua preparado. Instalar exige gente presente: a leitura do chat abre a gaveta de conversas do Gestor. | `sac-5397/RECIBO_SAC_LOJA_T2.json` |
| Revisões h, i, j | h no ar; i pronta, publica depois da sonda (02h20Z). O nome das linhas "SKU" vai na j, para não alargar a i. | — |

## 8. Atualização das ~13h40 SP (16h40Z): rodada c (autorização condicional do Salão)

| Frente | Estado | Evidência |
|---|---|---|
| Salão, instalação condicional | **Vigia v2 no caixa, modo completo**, oculto, pid 25328, iniciado às 13h24 SP pelo Desktop Commander (aceito). O v1 só-laboratório foi encerrado antes. 23h40: laboratório com o módulo final. 07/12 05h20–05h35: instala só se todos os portões da autorização passarem. Depois mede aceitação na nuvem, Delivery, Salão e duração, e desfaz sozinho se piorar. Diagnóstico só de leitura às 13h22: base ok, Delivery, Salão e ponte saudáveis, 5298 aberta (loja aberta, esperado). | `salao-corrida/RECIBO_SALAO_CORRIDA.json` (`vigia_v2`), `janela-salao-0712.cjs` |
| Regra permanente | Sem laboratório pesado no caixa no expediente. Nesta rodada, só leituras únicas. | memória do Claude |
| Entregas | **Não é entrega em andamento: é pendência esquecida.** Saída em 04/12 23h41Z, sem nenhum evento ou ponto de GPS depois. A data diverge 1 dia do leitor Teknisa (hipótese: relógio do aparelho; não provado). Regularização: o motoboy confirma no app, se entregou; senão, líder ou gerente fecha manualmente com motivo. | `entregas-0612/VIAGEM_ABERTA_20261206.md` |
| Sacolas, 4 pratos | Os 4 têm produto na Academia: Fish Katsu, Sashimi de Vieira Canadense Trufada, Tempurá de Legumes e Yakissoba de Vegetais. **Nenhum cadastro manual é necessário**; entram na tabela de aprovação. Nenhuma regra física mudou. | `sacolas-q031/Q031_DECISAO_20261206.md` §3.8 |
| Revisão i+j | **Uma publicação só**, sobre a h. Assets da i (7 arquivos sobre os da g/h) + adaptador v125 da j + `nomes-teknisa-28nov.mjs`. Ensaio completo sem envio: `ENSAIO_VERIFICADO`, pacote `19072d57…`, 11 suítes verdes, lab devolvido à h (v124 conferido por SHA). O publicador recusa rodar antes do fim da sonda (07/12 02h20Z). Rollback para a h embutido e manual. | `revisao-0612-i/publicar.mjs`, `revisao-0612-i/ENSAIO_REVISAO_0612_I.json` |
| SAC e automações | Roteiro de homologação supervisionada: o que o César faz, o que o Claude faz e a evidência de cada passo. SAC proposto para 08/12, 05h20, fora da janela do Salão. | `HOMOLOGACAO_SUPERVISIONADA_SAC_AUTOMACOES_20261206.md` |
| Leitor do Delivery no almoço | A ponte teve WATCHER_FAILED na maioria dos ciclos a partir de 11h55. Nas últimas 2 h: Delivery observado em 79,3 % dos ciclos, 1 SOURCE_TIMEOUT, 1 LOCAL_FAILURE, captura com p95 de 6,8 s e máximo de 10 s (o limite é 8 s). **A investigação fica para a noite**, pela regra permanente. | `health-r90-2026-12-06.jsonl` no caixa |
| Estação R7 | Sem mudança nesta rodada. Continua dependente do ZIP original para o que não é passagem pela Q-034. | §7 |

**Não provado nesta rodada:**

- o laboratório e a instalação do Salão, que rodam esta noite;
- a publicação da i+j;
- a homologação humana do SAC e das automações;
- a causa da diferença de data da viagem.

## 9. Atualização da noite de 06/12: rodada d (estabilidade, sacolas, Entregas, SAC)

| Frente | Estado | Evidência |
|---|---|---|
| **Estabilidade do Delivery** | **NÃO resolvida.** Os 79 % misturavam três coisas: 10h fora do horário do Delivery, 11h com 3 falhas e 12h com 54 `WATCHER_FAILED`. Causa isolada com medida: a consulta do leitor custa 17 ms, mas **pede 15,5 MB de memória e usa 0,84 MB**. Por isso entra na fila de memória do SQL (`RESOURCE_SEMAPHORE`, média de 4,75 s) junto com os PDVs, e no pico estoura o corte de 5 s do cliente. Uma consulta que falha derruba o lote de 60 s. Captura acima de 8 s não é o gargalo: `durationMs` é o ciclo inteiro, e houve 1 `SOURCE_TIMEOUT` em 3 h. Não há sobreposição de ciclos. Aumentar o timeout foi **recusado**. | `leitor-delivery-0612/ESTABILIDADE_DELIVERY_20261206.md` |
| Laboratório do leitor | V0 (atual, extraída byte a byte), V1 (`MAX_GRANT_PERCENT`) e V2 (TOP estreito), 5 vezes cada, às 23h15, só com a 5298 fechada. Gatilho oculto no caixa, pid 31688. Aceite de uma variante: resultado idêntico a V0 por hash e pedido de memória abaixo de 5 MB. | `leitor-delivery-0612/lab-consulta-leitor.ps1` (sha `e28b4c04…`) |
| Sacolas, 24 pares | Validados como candidatos. **Reexecução dos 244 pedidos reais:** 158 → **244** inteiros no catálogo; **239 com sacola automática**; **5 a conferir**, todos pelo FISHKATSU KIDS, o único dos 24 cuja sacola muda com a alternativa (Combinado Kids, 4 de 5 pedidos). Códigos duplicados (9150007000/7001, 9150006000/6001) e nomes duplicados na Academia (Especial Sushi 2 P, mesma composição) não mudam sacola. A composição do COMB TRADICIONAL 2 P difere da alternativa, mas a sacola não muda (0/6). Identidade dos outros 22: **provável**, não confirmada. Nenhuma regra nova. | `sacolas-q031/Q031_DECISAO_20261206.md` §3.9, `correspondencia/PARES_24_VALIDACAO_20261206.json` |
| Entregas | Caminho exato, pelo código: console `127.0.0.1:5195/console/` → **Entrar** com o código pessoal do líder → "Viagens da casa" → viagem em foco → **"Encerrar viagem"**. Não há tela de confirmação, e o motivo gravado é fixo ("Encerramento pelo console"). A entrega fica no último estado. A ficha pode prosseguir quando a conferência do instalador ler `active: 0`. Isso **não foi verificado**: o caixa ficou inacessível. | `entregas-0612/VIAGEM_ABERTA_20261206.md` §6–7 |
| SAC | Autorizado para 08/12, com 6 portões: Salão resolvido antes, saúde, base igual, rollback, A3/A4 e depois A5 com o César. Leitura sem gaveta: **E1 recomendada** (o selo de não lidas primeiro; a gaveta só abre quando ele muda). E2 é investigação; E3 e E4 foram recusadas. Nada implementado nem instalado. | `HOMOLOGACAO_…` §D–E |
| Automações iFood | Proteções intactas. Humano só no Pronto e no aviso, que acontecem no uso normal. A conferência no Gestor e o recibo passam a ser leitura automática noturna contra o portão do R55. **Proposto**, não colocado no caixa. | `HOMOLOGACAO_…` §F |
| **Canal para o caixa** | Durante esta rodada, o Desktop Commander passou a pedir nova autorização em `/mcp`. O caixa ficou **inacessível**. Nenhum bloqueio foi contornado. O vigia do Salão (pid 25328) e o laboratório do leitor (pid 31688) já estavam no caixa e seguem sozinhos. Os scripts de diagnóstico do caixa (`analisar-ciclos.cjs`, `falhas-leitor.cjs`, `sql-*.ps1`, `noite-leitor-0612.cjs`) ainda **não** foram copiados para o repositório. | — |
| Revisão i+j | Sem mudança: ensaio verificado, publicação depois de 07/12 02h20Z, linhagem e rollback para a h preservados. A publicação não depende do caixa. | §8 |
| Estação R7 | Pendência independente: falta o ZIP original. Não trava nenhuma outra frente. | §7 |

**Não provado nesta rodada:**

- qualquer correção do leitor, porque o laboratório é esta noite;
- a estabilidade num almoço inteiro;
- a identidade dos 22 pares prováveis e do FISHKATSU KIDS;
- a tela da console no caixa, byte a byte;
- se o instalador da ficha conta viagens ou entregas;
- o SAC, o E1 e o recibo noturno das automações.

## 10. Rodada e (06/12, ~15h20 SP): obrigações da MISSÃO DEFINITIVA, uma a uma

Legenda: **D** desenvolvido · **T** testado · **I** integrado · **P** publicado · **Ins** instalado · **R** provado em operação real.

| # | Obrigação | Estado | Evidência |
|---|---|---|---|
| 1 | FISHKATSU KIDS confirmado e fonte oficial atualizada | **D T** | D105; `CORRESPONDENCIAS_OFICIAIS_Q036.json`; validador @2 |
| 1 | 244 pedidos reexecutados; 5 pendentes automáticos? | **T** (simulação) | 244/244 catálogo; 244 previsão (149 exatas, 95 mínimo); 0 conferência; **0 físico** |
| 1 | Cobertura em outros dias | **não medido** | extração noturna agendada 07/12 01h30 (pid 29612) |
| 1 | Integrar ao leitor e à nuvem com rollback | **não feito** | depende de homologação; nada integrado |
| 2 | Monitoramento passivo da fila de memória no atendimento | **D Ins** (diagnóstico) | `sql-fila-monitor.ps1` + `memoria-contadores.ps1` até 23h; nada global mudado |
| 2 | Causa do `WATCHER_FAILED` | **medida em 1 falha** | 14:57:31: espaço de concessões ~0 por ~5 s; Teknisa e leitor na fila; hipótese de pressão de memória do Windows em teste |
| 2 | V1/V2 no laboratório noturno; proteção contra perda do lote (v3) | **D T** (geração) | lab 23h15; prova v3 00h40; instalador v3 com portões e auto-reversão — **não instalado** |
| 3 | Salão: instalação condicional preservada | **aguardando janela** | vigia pid 25328: lab 23h40, janela 07/12 05h20 |
| 4 | Regra exata de viagem ativa da ficha | **verificada** | `state !== "encerrada"` no snapshot de `users[0]` (operador) + `pending_sync === 0`; hoje: 1 `em_rota` |
| 4 | Encerramento seguro no console | **D T** | 12/12 Chromium + piloto real; controle vermelho no console antigo; suítes existentes verdes — **não instalado** na 5195 |
| 4 | Regularização pela equipe | **bloqueada por configuração** | a 5195 não tem usuário líder/gerente: ninguém lá encerra administrativamente; criar credencial é do César |
| 5 | SAC sem gaveta | **investigado e medido** | E2: `allChannels` na memória com gaveta fechada (11 canais, 1 ms); amostrador até 23h; selo≠memória já observado |
| 5 | Robô ↔ 5397 ↔ nuvem ↔ UI; janela 08/12 | **não instalado** | portões da §D mantidos |
| 6 | Automações | **estado medido** | desligadas nos 3 portões; 0/3 Prontos e 0/1 aviso de evidência; caminho supervisionado descrito em §G.2 |
| 7 | Estação TATÁ: Q-004 não bloqueia Academia/escalas/comunicados/refeitório/etiquetas | **registrado** | D105 §2; Q-004 segue aberta para a pergunta dela. Interface (Surface Truth, Visual/Motion Director, toque) **não avançou nesta rodada** |
| 8 | Linhagem h/i/j, publicação, rollback | **sem mudança** | nenhuma publicação nesta rodada; nada sobrescrito |

Nenhuma viagem encerrada, nenhuma mensagem enviada, nenhum pedido alterado, nenhuma configuração do SQL ou do Teknisa
mudada, nenhum custo. Processos passivos novos no caixa (todos ocultos, terminam sozinhos às 23h): amostrador do SAC
(pid 32620) e contadores de memória (pid 33136).
