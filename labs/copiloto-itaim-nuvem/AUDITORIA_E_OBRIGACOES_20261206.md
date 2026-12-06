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
| Estação R7 | Salão e Delivery no ar; Academia, escalas, comunicados e refeitório presos à Q-004 | `ESTACAO_R7_ESCOPO_20261206.md` |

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

### 5.1 Relógio, Q-035 (checkpoint 09h12Z; recibo ainda não escrito)

- Configurado às 07:59Z: fontes a.st1.ntp.br e time.cloudflare.com, consulta a cada 1 h, correção gradual até 10 s.
  O serviço já estava em Automático (atrasado), então volta sozinho depois de reiniciar a máquina.
- **Recuperação automática provada:** às 08:59:01Z houve sincronização sem intervenção (camada 2, a.st1.ntp.br).
- **Achado:** a correção de fase era lenta demais (`UpdateInterval` 360000). O desvio cresceu ~0,1 s/h entre duas
  sincronizações, de −0,20 s para −0,30 s. Às 09:11Z, `UpdateInterval` foi para 100 (correção ainda gradual) e o
  rollback passou a devolver o 360000.
- **Teste de persistência:** reinício do serviço às 09:11:42Z (`q035-persistencia.log`). O resultado do reinício e a
  convergência depois do ajuste **ainda precisam ser lidos**.
- R84 ficou CONNECTED o tempo todo. A tolerância de 15 s não mudou. **O reinício da máquina não foi feito:** é o
  PDV em operação. A persistência se apoia no tipo de inicialização Automático e no reinício do serviço.
- Para retomar: ler `q035-persistencia.log` e `q035-medidas.jsonl` (o vigia mede até ~14h Z), escrever
  `r84-0612/RECIBO_Q035_HORA.json` e marcar a Q-035 como respondida, com `autorizado_por` cesar.
