# tools/visual — scripts da auditoria de CFTV (TATÁ Itaim)

Cópia fiel dos scripts rodados no Lucas-PC em `C:\TATA_Visual\scripts\` em 20/12/2026.
Dossiê: `docs/visual/Inteligencia_Visual_TATA_Itaim.md`.

> **O que está vivo hoje (24/12):** a **Rodada 11**, no fim deste arquivo. As rodadas 4 a 9, que liam a tela do SIM Next, foram
> **aposentadas**: leem célula fixa do mosaico e, quando alguém troca as câmeras de lugar, medem a câmera errada (aconteceu em 22/12).

Regras: nenhum script guarda senha nem manda imagem para fora da máquina. Acesso aos DVRs só pelo usuário comum `visualiza`, lido do cofre cifrado do
Windows; administrador, só na sessão em que César autoriza e nunca em arquivo. A única coisa que sai da loja é o **texto** do aviso "pessoa com a loja vazia".
Os que **alteram** algo são `set_decode.ps1`, `resync_relogio.ps1`, `ntp_config.ps1`, `set_compat.ps1`, `set_pin.ps1`, `ajustar_dvr.js`, `pacote_madrugada.ps1` e
`fixar_endereco_dvr.js` (todos com registro e rollback). No caixa, só **leitura**: `ler_descontos_caixa.ps1`, `ler_cancelados_caixa.ps1`, `ler_delivery_caixa.ps1`, `ler_contas_caixa.ps1` e `conferir_salao.js` rodam lá sem deixar arquivo.
`fechar_simnext.ps1` e `login_simnext.ps1` digitam a senha do SIM Next, que vem **só** da variável de ambiente `SIMNEXT_SAIDA` do processo,
e só depois de confirmar que o foco está no campo de senha do próprio SIM Next. Ela nunca é escrita em arquivo ou log.

| script | faz | escreve |
|---|---|---|
| `monitor_saude.ps1` | streams ativos por DVR + CPU/RAM a cada N s, encerra sozinho | `evidencias\monitor_saude.csv` |
| `set_decode.ps1` | troca decodificação do SIM Next (1=SW, 2=HW, 3=HW_FAST, 5=D3D11) | base do SIM Next (com backup), `mudancas.log` |
| `tile_liveness.ps1` | conta regiões do mosaico com vídeo em movimento, sem guardar imagem | só saída de console |
| `net_quality.ps1` | perda/latência ICMP e handshake TCP até os DVRs | `evidencias\net_quality_*.txt` |
| `perf_baseline.ps1` | CPU/RAM por processo via WMI | `evidencias\perf_*.txt` |
| `dump_simnext_db.ps1` | despeja uma **cópia** da base do SIM Next mascarando colunas sensíveis | console |
| `simnext_settings.ps1` | configurações de exibição + log interno (cópia da base) | console |
| `simnext_enums.ps1` | enums do SIM Next por reflexão + cópia do errorLog | `evidencias\errorLog_copia.txt` |
| `sdk_errcode.ps1` | significado de códigos de erro do NetSDK | console |
| `errorlog_stats.js` / `daily60.js` / `timeline60.js` | estatística do errorLog por dia, DVR, canal, hora | console |
| `portscan.js` | portas TCP abertas nos DVRs (LAN) | console |
| `ui_find.ps1` | acha/aciona elementos de UI do SIM Next (reabrir o mosaico) | console |

### Segunda rodada (20/12/2026, 13:00–13:15)

| script | faz | escreve |
|---|---|---|
| `status_monitor.js` | resume o `monitor_saude.csv`: CPU média, mudanças de estado dos tiles por DVR | console |
| `probe_sem_login.js` | relógio dos DVRs via ONVIF `GetSystemDateAndTime` (sem credencial; nenhum login tentado) + RTSP OPTIONS | console |
| `copiar_errorlog.js` | copia o errorLog aberto pelo SIM Next | `evidencias\errorLog_copia.txt` |
| `janela_log.js` | errorLog numa janela de tempo | console |
| `gatilho_quedas.js` | para cada queda do DVR, qual canal disparou; separa quedas "frias" de cascata | console |
| `relogio_pc.js` | desvio do relógio do PC pelo cabeçalho `Date` de sites públicos (~1 s) | console |
| `relogio_estado.ps1` | estado do serviço de hora e do `SyncTime` do SIM Next | console |
| `resync_relogio.ps1` | **altera**: força resync com a config existente (falhou: config não aplicada) | `mudancas.log` |
| `ntp_config.ps1` | **altera**: aponta o NTP do Windows para `a.ntp.br` e sincroniza, com backup | `mudancas.log`, `backup_inicial\ntp_config_antes_*.txt` |

A função que usa os desvios medidos está em `src/visual/custodia.ts` (prova: `demo/custodia_demo.ts`).

### Terceira rodada (20/12/2026, 18:28–18:41) — "Modo de compatibilidade" no DVR-B

| script | faz | escreve |
|---|---|---|
| `ver_dump.js` | mostra tabelas do `db_dump.txt` já mascarado (UTF-16 ou UTF-8) | console |
| `set_compat.ps1` | **altera**: `CompatibilityMode` só do DVR-B + `ExhibitLastView`, com backup, transação e contagem de linhas | base do SIM Next, `mudancas.log`, `backup_inicial\DatabaseContext_pre_compat*.sdf` |
| `fechar_simnext.ps1` | fecha o SIM Next respondendo à "Confirmação de Senha" (cancela se o foco não estiver no campo) | `mudancas.log` |
| `confirmar_saida.ps1` | clica "Confirmar" só no diálogo "Tem certeza que deseja sair do SIM Next?" | `mudancas.log` |
| `ui_dialogo.ps1` | lista o texto de diálogos do SIM Next (somente leitura) | console |
| `login_simnext.ps1` | `-SoLer`: mostra os campos de login; sem ele, faz login com foco conferido | `mudancas.log` |

Ordem para ligar/desligar: `fechar_simnext` → `confirmar_saida` → `set_compat` → `login_simnext`.

### Quarta rodada (20/12/2026, 18:45–19:05) — sentido do mosaico

| script | faz | escreve |
|---|---|---|
| `sentido.ps1` | `-Calibrar`: acha as bordas reais da grade (colunas/linhas paradas em 15 quadros). Sem ele: mede movimento, "algo novo" e luminância das 21 células, 1×/s, só números | `evidencias\sentido_*.csv` (+ `.meta.txt`) |
| `ver_sentido.js` | resume o CSV por célula, opcionalmente numa janela de tempo | console |
| `janelas_simnext.ps1` | lista as janelas de topo do SIM Next com posição e estado | console |
| `ler_janela.ps1` | lista o texto e os botões de uma janela do SIM Next | console |
| `fechar_aviso.ps1` | **altera a tela**: fecha pelo X o aviso "Conta Intelbras" sem clicar em "Vincular" | `mudancas.log` |
| `cpu_pid.ps1` | CPU/RAM de um processo em N segundos | console |

v2: grava `layout_mudou` se as bordas da grade (`-BX`/`-BY`, medidas) deixarem de ser as linhas cinza — câmera ampliada não vira dado falso.
`folha_celulas.ps1` junta células numa folha PNG **temporária** para identificar uma câmera; apagar logo depois de ver.

Coleta: `sentido.ps1 -X0 221 -Y0 70 -GW 1134 -GH 654 -Ate <fim>` (valores medidos com `-Calibrar` em 20/12; refazer se a resolução da tela ou o layout mudar).


### Quinta rodada (20/12/2026, 21:15–21:40) — "trava quando amplio" e porta da peixaria

| script | faz | escreve |
|---|---|---|
| `diag_amplia.ps1` | pausa o sensor (só se o PID for o `sentido.ps1`), mostra RAM/GPU/CPU, maiores consumidores e o monitor | `mudancas.log` |
| `ampliacoes.js` | procura no errorLog (cópia) pedidos de stream e quedas, e conta os tipos de linha | console |
| `achar_texto.js` | busca um texto em binários/DLLs do SIM Next (UTF-8 e UTF-16) | console |
| `set_pin.ps1` | **altera**: `StreamType`/`IsStreamPinned` das células do DVR-B em **todas** as composições; aborta com o SIM Next aberto; backup + transação + contagem (15 × composições) | base do SIM Next, `mudancas.log`, `backup_inicial\DatabaseContext_pre_pin*.sdf` |
| `ciclo_simnext.ps1` | fecha (senha+confirmação) → muda → login → fecha aviso | `mudancas.log` |
| `ciclo_do_login.ps1` | o mesmo, partindo da tela de login (fechar dali não pede senha) | `mudancas.log` |
| `recorte_celula.ps1` | captura **uma** célula ampliada com grade de 10 px, para localizar uma ROI. Temporária: apagar depois de ver | `tmp\*.png`, `mudancas.log` |
| `iniciar_sentido_zonas.ps1` | sensor com 6 células e mapa 6×4 em A01/B16 (candidatas à porta da peixaria) | `evidencias\sentido_*.csv` |
| `ver_ultimo_sentido.ps1` | últimas linhas do CSV do sensor + CPU/RAM dele + monitor | console |
| `mapa_zonas.js` | soma, por zona, os segundos com movimento: mostra onde as pessoas passam | console |

`sentido.ps1` v2.2: célula `'nome:l,c:6x4'` acrescenta as colunas `zonas_mot` (% médio de movimento por zona) e
`zonas_ativas` (segundos com ≥5% de movimento), separadas por `|`, linha 0 = topo da imagem. Sem zonas, as
colunas ficam vazias e o formato antigo continua legível (`ver_sentido.js`).

### Sexta rodada (21/12/2026, 12:40–12:50) — japona da peixaria

| script | faz | escreve |
|---|---|---|
| `sentido.ps1` v2.3 | recorte `'nome:l,c@x,y,w,h'` (px da célula, mesma grade de `recorte_celula.ps1`), lido ponto a ponto, com coluna `azul` = média(B−R) | `evidencias\sentido_*.csv` |
| `eventos_japona.js` | `--calibrar`: série e histograma do recorte; com limites: eventos "japona saiu/voltou" e duração | console |
| `peixaria_ao_vivo.ps1` | roda o detector a cada 60 s | `evidencias\peixaria_eventos.txt`, `peixaria_historico.txt` |

Limites em uso (provisórios, 21/12): `--lumMin=50 --lumMax=90 --azulMin=14 --foraMin=95`.
| `aberturas_porta.js` | agrupa os movimentos da porta em episódios e mostra a japona antes/durante/depois (L/F/?) | console |
| `serie_peixaria.js` | série de 5 s da japona e da porta | console |
| `rotulo_escuro.ps1` | quando o visor fica escuro 20 s, captura a B16 **uma vez** (máx. 2) para rotular o estado; temporária | `tmp\rotulo_escuro_*.png`, `mudancas.log` |

`eventos_japona.js`: a marcação "porta aberta com a japona sem sair" (21/12 tarde) foi **refutada** em 21/12 23:35 — era luz baixa —
e saiu; o detector registra só japona fora/volta, com o minuto para ver no DVR-B (relógio do DVR +206 s, `--relogioDvr`).

### Rodada 7 — teste da porta da peixaria (21/12 23:51)
`teste_porta.ps1`: 2ª instância do sensor (v2.4, sha256 `c3656662…`, nova coluna `zonas_novo` = % diferente do
fundo lento por zona), 1 leitura/s no recorte 70×130 px da B16 em volta da porta, 7×13 zonas. Só números.
Custo medido: 1% CPU, 85 MB; RAM livre 399 MB. Roteiro em `docs/visual/Teste_Porta_Peixaria.md`;
análise `analisar_teste.js` (testado com CSV **sintético** antes de ir para o PC). Formato de célula com recorte e
zonas: `nome:l,c:7x13@x,y,w,h` (zonas antes do `@`).

### Rodada 8 — rastro da pessoa na B16 (22/12 01:08)
`rastro_b16.ps1` (4 leituras/s, 22×13 zonas, só números) + `rastro_eventos.js` (ENTROU/SAIU pela trajetória, cruzado
com a japona). Regra do César: some à esquerda depois da prateleira preta = entrou. Base: nos dados de 21/12
(12:41–23:36, janelas de 5 s) 17 de 378 episódios de movimento terminam nas zonas da esquerda; 5 s é grosso demais
para decidir, daí as 4 leituras/s. Substitui `teste_porta.ps1`. **HIPÓTESE** até o teste rotulado.
22/12 07h: entrada = retângulo A (César). Existe mais de uma japona, então o rastro grava também azul e luminância
dos pontos em movimento (`zona:%:azul:lum`), para medir a roupa da pessoa. Limite de cor: só depois do teste.

22/12 07h02: a luz do corredor acende com a pessoa e apaga ~90 s depois (dois estados estáveis nas zonas: ~113 e ~190
zonas diferentes do fundo da madrugada); é o "escuro" de 21/12. O rastro guarda um fundo por estado de luz. Corrigido também
um erro: `[math]::Min(2,x)` em PowerShell arredondava o tempo entre leituras para 0 e congelava o fundo. Primeira
leitura com gente real (22/12 06:05–06:55): 4 ENTROU e 4 SAIU, **sem rótulo ainda**; conferir no DVR-B.

22/12 manhã (07:02–10:46, rastro + sentido, **sem rótulo**): 72 ENTROU detectadas, 30 delas sem saída pareada. Japona da
porta: 15 não saiu, 1 saiu, 50 "não dá para dizer" (luz), 6 sem leitura. A cor da pessoa ficou quase toda perto de 0 e não
mostra dois grupos: **sem trecho de vídeo não dá para saber quem estava de japona.** O PC caiu às 10:46 e voltou às 14:32
(Kernel-Power 41); lacuna desde 10:46 (os sensores religados às 16:21 não mediram nada válido: ver Rodada 9).

### Rodada 9 — trechos de vídeo da peixaria (22/12 16:20–17:00)
- **Trechos antigos: dá para recuperar [FATO].** SIM Next → Nova Aba → Reprodução → Nova pesquisa (DVR-B, Canal16, Stream Principal) →
  Fazer backup de mídia. Três arquivos `.dav` 1920×1080 em `C:\ProgramData\Intelbras\SIMNext\Recording\2026\12\22`: 06:20:00–06:21:00,
  06:29:30–06:33:30, 06:53:50–06:56:10 (relógio do DVR). **Duas das 4 entradas vistas em vídeo; falta o rótulo do César.**
  De madrugada/cedo e à tarde o DVR grava por movimento (faixa amarela); das 10h às 15h, contínuo (verde).
- `clipes_peixaria.ps1`: autorizado por César em 22/12. 4 min em memória; a cada ~40 s roda `rastro_eventos.js` na cauda do rastro e só o
  trecho de um ENTROU (−10 s a +10 s) vira `clipes\peixaria_*.avi` (226×130, só no Lucas-PC, apaga em 7 dias). Teste: 46 quadros em 12 s.
  Nenhum trecho real gravado ainda.
- **Mosaico cinza (16:22 em diante) [FATO]:** conexões 6/6 e 15/15, mas nenhum quadro desenhado, inclusive na Reprodução. O Windows não
  lista monitor ativo (WmiMonitor vazio, PnP "Unknown"). **[INFERÊNCIA]** monitor desligado ou cabo solto. Confirma quando religarem.
  Consequência: **sem monitor ligado, sensores e clipes ficam cegos** — tudo que lê a tela depende dele.
- Tentado sem efeito: recarregar o favorito, reabrir o SIM Next (2×), decodificação HW → SW (**A1 desfeito às 16:51**, valor original;
  backup `DatabaseContext_pre_decode1_20261222_165149.sdf`), reinício do driver de vídeo. HW não era a causa.
- Erro meu: sensores religados às 16:21 com a tela errada tomaram o menu como referência; reiniciados às 16:30. Sem dado útil 10:46–monitor religado.
- `quadros_dav.ps1`: lê o `.dav` exportado (H.265) com o decodificador que já vem no SIM Next (`dhplay.dll`), **sem tela, sem rede e sem instalar
  nada**; gera folhas JPEG de quadros 640×360. ~1 min por trecho no Lucas-PC. Funciona com o monitor desligado.
- **O que os vídeos mostram [FATO]:** 06:31:50 e 06:53:56 (DVR): uma pessoa de camiseta preta empurra a porta à esquerda e some por ela; a japona
  azul do gancho não sai do lugar. Às 06:31:54 a porta da peixaria aparece balançando no corredor. A regra "esquerda depois da prateleira = entrou"
  vale nesses 2 casos. **[UNKNOWN]** se a pessoa vestiu outra japona lá dentro (não há câmera).
- Não recuperadas: a de 06:26:58 (PC) aconteceu antes do início do recorte (a porta já balançava às 06:29:29 DVR); a de 06:16:56 (PC) também ficou
  provavelmente fora do recorte. Dá para exportar de novo começando 1 min antes.
- **Horário previsto no DVR sai adiantado:** a luz acende no rastro às 06:29:02 e 06:50:51 (PC) e na gravação às 06:31:50 e 06:53:55, diferença de
  ~168 s e ~184 s, não os 206 s medidos em 20/12. **[HIPÓTESE]** o "ao vivo" do SIM Next chega à tela ~20–40 s atrasado e o atraso varia (combina com
  "está travando"). Testar comparando o relógio da imagem com o do PC. Até lá, exportar de 60 s antes a 15 s depois do horário previsto.

### Rodada 10 — leitura direta dos DVRs (22/12 17:15)
- `guardar_usuario_dvr.ps1` e `sondar_dvr.ps1` prontos, à espera do usuário de visualização (ver dossiê §9.1.1).
- `loja_vazia.js`: a partir dos `sentido_*.csv`, mostra quando as câmeras internas param e voltam a mexer (2 noites: 00:23→05:46 e 00:27→06:04).
  Desde 20/12 21:34 o sensor cobre só 5 câmeras internas; salão, caixa e estoque ficaram sem medição.
- `testar_rtsp.js`: testa um endereço RTSP só para leitura (login, 5 s de vídeo, quadros/s). O endereço vem da variável `RTSP_URL` e nunca é impresso.
  Conferido com servidor falso (senha certa 200, errada 401). No DVR-B canal 11, 22/12, com o usuário `caixa`: H.264, 7 quadros/s, 148 kbps.
- `ler_dvr.js`: lê a configuração de um DVR (só leitura, corta segredos, para na 1ª recusa); modo `retencao <canais>` mostra a gravação mais antiga.
  `resumo_dvr2.js` resume. `ouvir_dvr.js`: ouve por alguns segundos os eventos que o DVR gera. Usuário e senha só por `DVR_U`/`DVR_P`.
- `ajustar_dvr.js`: muda configuração do DVR com lista fechada de tabelas, volta gravada e releitura; `desfazer <arquivo>` reverte.
  `pacote_madrugada.ps1`: qualidade, nomes e relógio, com a loja vazia. `criar_visualiza.ps1`: usuário comum com senha aleatória no cofre DPAPI.
  `guarda_dvr.js`/`.ps1`: vigia por eventos do DVR, sem tela nem imagem; saída em `evidencias\guarda_*.csv` e `guarda_alertas.txt`.

### Rodada 11 — vídeo direto do gravador, pela hora e pelo lugar (22/12 21:00 → 23/12)
Nada aqui usa tela, SIM Next ou monitor ligado. Tudo é leitura, com o usuário comum do cofre. Vídeo e imagem ficam só no Lucas-PC.

| script | faz | escreve |
|---|---|---|
| `clipe_dvr.js` / `.ps1` | baixa um trecho pela **hora real**: mede o relógio do DVR na hora e corrige; para em 1 login recusado. 75 s em 1080p = 19,5 MB em 2,1 s. Sem imagem boa naquela hora, traz a menor e avisa (`menor` ou `principal` no fim escolhe) | o `.dav` pedido |
| `acesso_remoto.ps1` | se o acesso remoto que já era usado no computador fechar, abre de novo, escondido. Não encerra nada e não guarda senha. `-Instala` cria a tarefa (a cada 5 min); `-Desliga` apaga. Precisa do usuário do Windows aberto | `evidencias\acesso_remoto.log` |
| `ocorrencias.ps1` / `.js` | toda noite, sozinho: pasta do mês com as fotos e um resumo de uma linha por ocorrência. Antes disso faz as folhas do sushi e das mesas de ontem (e as que faltaram em até 3 dias), para o boletim da manhã já achar tudo pronto. `-Instala` cria a tarefa do Windows. Instalado em 30/12 | `ocorrencias\AAAA-MM\` (3 meses fechados + o atual) |
| `fotos_fechamento.ps1` / `.js` | das 23:00 à 01:00, pede foto pronta ao gravador B (sem vídeo) e monta folhas do corredor, portão, sushi e cozinha. `-Instala` cria a tarefa do Windows | `clipes\fechamento\FECH_*.jpg` (7 dias) e `evidencias\fechamento.log` |
| `gravacoes_dvr.js` | quantos minutos e GB cada câmera gravou entre duas horas, na imagem boa e na menor. Rodar **antes e depois** de qualquer mudança em gravador | console |
| `quem_entrou.ps1` / `.js` | folha do dia da peixaria: só quem **entrou** de verdade (a pessoa vem pelo corredor e some pela porta) e **sem japona**, 3 momentos por pessoa. Precisa da pasta `C:\TATA_Visual\ia` (modelo de pessoa, fora do Git) | `clipes\peixaria\SEM_JAPONA_*.jpg` (7 dias), `evidencias\peixaria_sem_japona.csv` |
| `momentos_suspeitos.ps1` / `.js` | separa até 24 momentos por câmera (A4, A6) para uma pessoa olhar: mão na boca repetida, mão da prateleira ao quadril. Não acusa e não envia nada | `clipes\suspeitas\OLHAR_*.jpg` (7 dias), `evidencias\momentos_suspeitos.csv` |
| `relogio_dvr.json` | até que hora real cada DVR gravou com o relógio errado (acerto em 23/12 02:42:17). O `clipe_dvr.js` escolhe sozinho | — |
| `folha_dav.ps1` | tira de conferência de um ou mais `.dav`, com a hora real escrita. Sozinho usa os quadros-chave (1 a cada 2 s); com `-Em '6,7,8.5'` pega o quadro no segundo exato | `.jpg` pedido |
| `quadros_dav.ps1` | o mesmo com quadros maiores; `-Ini`/`-Fim` no relógio do DVR | `.jpg` |
| `mesas_cameras.json` | mesa → câmera e recorte (36 mesas). Conferido em 23/12 com a hora de abertura e pagamento de 435 contas; 60, 62 e 64 seguem só pela planta. A câmera 6 grava espelhada | — |
| `prova_mesa.ps1` | de um registro (hora + mesa) monta a mesa em 4 momentos + o caixa na hora, no formato do celular, em 9 a 28 s. Aceita lista; cada linha é `pagamento;mesa;motivo e valor;abertura;fechamento` e então os 4 momentos saem da vida da conta | `provas\*.jpg` (somem em 30 dias; subpastas não) |
| `ler_descontos_caixa.ps1` | descontos e cortesias em mesa entre duas datas, direto do banco do caixa, na forma que o `prova_mesa.ps1` lê. Só consulta, 81 ms; motivo por categoria, sem nome | console |
| `ler_delivery_caixa.ps1` | erros do delivery de um dia: cancelado com a comida pronta, parado depois de pronto, diferença entre o pedido e a venda no caixa, mesmo endereço pedindo de novo. Junta o diário por minuto do DeliveryOS com o banco do caixa. Só consulta, sem cliente nem funcionário | console |
| `ler_contas_caixa.ps1` | contas de mesa de um dia, com pessoas e itens, para achar item sem lançar. Marca a conta a preço cheio sem taxa de serviço e o dinheiro lançado muito depois do primeiro pagamento e o cartão digitado à mão ou deixado a receber. Marca não é prova |
| `mesas_do_dia.ps1` | folhas de todas as mesas a cada 15 minutos, para comparar com essas contas: mesa ocupada sem conta, bebida na mesa e fora da conta. É amostra |
| `sushi_do_dia.ps1` | folhas do balcão do sushi (câmera 5) no fim do almoço e no fechamento, um quadro a cada 5 s, com o corredor até o chão para mostrar quem se abaixa, e a volta de perto de um momento (`-Zoom`, `-Em`). Não decide nada | `clipes\sushi\SUSHI_*.jpg` (7 dias) |
| `ler_cancelados_caixa.ps1` | itens cancelados e tirados da conta entre duas datas, e contas de mesa com pedido que nunca foram cobradas; mostra só os que vale olhar e o porquê. Colado na janela do caixa, só consulta, 282 ms | console |
| `conferir_salao.js` | compara o que o leitor do salão viu com o que foi vendido: item que sumiu, desistência, cancelado. Entra pelo teclado (`node -`), não deixa arquivo no caixa | console |
| `fixar_endereco_dvr.js` | **altera**: tira o DVR do endereço automático e fixa o número; guarda o estado de antes, para se o endereço já tiver dono, relê no fim | `backup_inicial\rede_*.json` |
| `porta_dav.ps1` | mede a porta da peixaria em cada quadro-chave (só números) e decide a letra: `E` fresta escura (empurrou para dentro) · `F` folha toda aberta no corredor · `S` folha um pouco para fora · `M` mexeu · `L` luz trocando, não decide | console |
| `peixaria_porta.ps1` | vigia da porta: lê a gravação da câmera 16 em blocos de 2 min e guarda o vídeo só de quem usa a porta; monta a página do dia, 5 momentos por passagem. `-Medidas x.txt -Dia d -SoLista` testa a regra em medidas já feitas, sem baixar nada | `clipes\peixaria\` (7 dias), `evidencias\peixaria_aberturas.csv` |
| `regra_vazia.js` | a regra "loja vazia" sem rede nem arquivo; à noite só avisa com sinal de 15 s ou confirmação em 3 min; só conta a loja como aberta com pessoa em duas câmeras internas (uma câmera sozinha pode errar), e dia fechado continua protegido; `regra_vazia_teste.js` prova com noites **sintéticas** | — |
| `regra_camera.js` | a regra "câmera parada": sem imagem ou escura por 10 min, disco com problema, gravador mudo por 15 min; escura só vale com a loja funcionando; 1 aviso por câmera por dia. `regra_camera_teste.js` prova com casos **sintéticos** e, com uma pasta, repassa os registros reais | — |
| `guarda_dvr.js` / `.ps1` | vigia geral por eventos do DVR, com as duas regras acima e o aviso de texto no celular (ntfy). Liga também o da porta | `evidencias\guarda_*` |
| `teste_regra_porta.js` | cópia da regra da porta para testar em segundos: compara com a lista de referência e simula os blocos de 2 min ao vivo. Amostras (só números) em `provas\amostras_porta`: manhã, almoço e noite de 22/12, dia 23/12 | console |
| `registro_dvr.js` | lê o registro interno do DVR (reinícios, energia, disco, perda de sinal por câmera: `Event Perda`) entre duas horas, só leitura, por `DVR_U`/`DVR_P`; precisa de administrador e não imprime usuário, endereço nem senha | console |
| `limpa_testes.ps1` | apaga só os arquivos de teste de `tmp\` e separa os clipes antigos da porta errada | — |
| `criar_aviso.ps1` | cria o código do aviso (cifrado, mostrado uma vez) e a tarefa do Windows que religa os vigias a cada 10 min | `segredo\aviso.xml` |
| `pacote_madrugada.ps1` | qualidade, nomes e relógio dos DVRs, com a loja vazia; `-Passo plano` mostra tudo sem gravar | `backup_inicial\volta_*.json` |

**Cada vigia tem uma trava** (porta local 47811 geral, 47812 peixaria): a segunda cópia sai sozinha. Os dois sobem pela tarefa "TATA Visual vigia".

**Lições**
- Cada PowerShell novo custa segundos neste PC (antivírus e módulo bancário inspecionam tudo). Chame script de dentro do mesmo processo (`& x.ps1`).
- Tabela `[ordered]` indexada por número devolve pela **posição**, não pela chave. Trocou valores entre câmeras em 23/12; use tabela comum.
- "resposta 400" do DVR ao pedir vídeo = não há gravação = ninguém se mexeu. É normal de madrugada e à tarde.
- Limite fixo de brilho para a porta erra quando a luz muda. A porta é comparada com ela mesma nos minutos anteriores, uma referência para cada luz.
- No instante em que a lâmpada acende, a cor da parede fica fora das faixas normais e uma passagem falsa aparece (07:45:07 de 23/12). Nesse quadro só vale sinal forte (`E` ou `F`).
- Mudança na regra da porta se prova assim: medir uma vez, rodar `-SoLista` antes e depois, comparar as listas, e só então conferir por sorteio na imagem.
- Porta segurada aberta não pode virar "o novo normal" em 1 min: em 23/12 às 08:11 ela ficou 7 min aberta e estragou os quatro registros seguintes (um a mais, três com o lado errado). Aberta de verdade (`E` ou `F`) agora precisa de 10 min.
- Com o computador cheio, o decodificador entrega quadros devagar: desistir em 6 s guardava 6 de 60 quadros como se fosse o bloco inteiro. Agora confere a contagem e repete.
- A referência da porta é por luz, e uma luz pouco usada **envelhece**: em 23/12 a da lâmpada da frente, aprendida de manhã, deu 8 passagens falsas à tarde. Quando a luz troca com a
  porta fechada e nada se mexe em 3 quadros, ele aprende de novo. Resta um caso: a luz trocar nos 2 últimos quadros do bloco de 2 min. Medido com as medidas de 23/12 em 60 começos de
  bloco diferentes, sobram 4 falsas no total (uma a cada ~15 dias). Tentei fechar e a emenda perdia entradas de verdade; ficou assim de propósito.
- Sorteio limpo não prova zero erro. Olhe também os registros estranhos: longos, no escuro, com sinal fraco (`M` e `S` sem `E` nem `F`).
- Para testar regra em segundos neste PC: `teste_regra_porta.js` deu a mesma lista do vigia ao vivo (236 de 236 em 23/12). Mexa nele, compare nas quatro amostras, e só então passe para o C#.
- Refazer um período passado com `-De/-Ate` usa a referência de luz de **agora**: a hora de início pode mudar 1 s e nascer um registro repetido. Confira os vizinhos e apague o repetido.
- PowerShell não separa vírgulas de lista com `-File`; use `powershell -Command "& 'x.ps1' -Horas a,b"`.
- O registro do DVR marca `0x01` quando a energia caiu e `0x00` no reinício programado (os dois reiniciam quinta às 02:00). Fim de gravação às 15:00 e 23:00 é horário, não queda.
- **O endereço do gravador pode mudar.** Em 23/12 às 20:47 o roteador deu outro número ao DVR-A e o vigia ficou quase 4 h sem ele. Fixo desde 24/12. Se um gravador sumir: procurar quem responde na porta 37777 e comparar o MAC.
- À tarde (15:01 a 18:01) e fora de hora o DVR-B só grava com movimento. Porta aberta e parada não gera gravação: some do registro do vigia e **parece fechada**. Junte os pedaços que terminam e recomeçam em `F`.
- Mapa de mesa só se confere com a casa quase vazia. Com ela cheia, qualquer mesa "tem gente" e o mapa errado passa.
- O registro do DVR escreve `dia-mês-ano`: ordenar como texto embaralha os meses.
- O gravador tem **três** qualidades por câmera: `MainFormat[0]` contínua, `[1]` por movimento, `[2]` por alarme. Trocar só a primeira deixa a madrugada com a imagem antiga.
