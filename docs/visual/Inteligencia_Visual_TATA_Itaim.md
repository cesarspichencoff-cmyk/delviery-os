# Inteligência Visual — TATÁ Sushi Itaim

> Dossiê da missão, de 20 a 24/12/2026. Executado remotamente no Lucas-PC. **Estado atual: §0 e §12.**
> Tudo aqui é marcado com a classe de verdade: **[FATO]** medido/lido nesta sessão, com fonte ·
> **[INFERÊNCIA]** dedução a partir de fatos · **[HIPÓTESE]** ainda não testada · **[UNKNOWN]** não
> observado. Dado ausente não é preenchido. Matriz por canal: [`matriz_cameras.csv`](matriz_cameras.csv).
> Scripts reproduzíveis: [`tools/visual/`](../../tools/visual/). Evidências brutas ficam **no Lucas-PC**
> em `C:\TATA_Visual\evidencias` (não versionadas: contêm logs de operação).

---

## 0. Veredito em uma tela (24/12/2026)

1. **O sistema visual já trabalha sozinho, sem tela e sem ninguém olhando.** Ele lê os dois gravadores direto, por usuário comum que só vê. Continua
   funcionando com o monitor desligado e com o SIM Next fechado.
2. **O que está pronto e medido:** aviso no celular de pessoa com a loja vazia (zero alarme falso na noite inteira de 22 para 23/12, das 00:57 às 06:55; ainda
   sem nenhum caso real; em 24/12 01:51 tocou uma vez à toa, por um inseto na lente, e a regra foi corrigida, §4) · registro em vídeo de quem usa a porta da peixaria (§3.6) · vídeo de qualquer hora e lugar em segundos (§7.1) ·
   descontos e cortesias conferidos com a imagem: em 32 de 34 havia gente na mesa ([`Registro_Com_Prova.md`](Registro_Com_Prova.md)).
3. **As câmeras pararam de cair:** foram 9 quedas do DVR-B só em 20/12 e **nenhuma** desde as 21:04 daquele dia (65 h medidas, até 23/12 14:16). O que mudou foi fixar o
   mosaico na imagem leve; a causa provável, não provada, era o pedido da imagem pesada ao ampliar (§3.5.1).
   **Outro problema, achado e corrigido em 24/12:** o roteador trocou o endereço do DVR-A e as 6 câmeras dele ficaram quase 4 h fora do mosaico e do vigia (§9.1.9).
4. **O ponto fraco agora é a energia.** Os dois gravadores apagaram juntos 11 vezes desde setembro. Eles voltam sozinhos em ~1 min 30 s; o computador que vigia,
   não: em 22/12 ficou 3 h 46 min desligado (§9.1.6).
5. **Os relógios estão certos** desde 23/12 02:42. O do DVR-B andava 3 min 28 s adiantado: qualquer busca pela hora errava o momento.
6. **A direção que vale construir é uma só: registro com prova** ([`Registro_Com_Prova.md`](Registro_Com_Prova.md)). Desconto, cortesia, saída de pedido
   e reclamação chamam os seus ~20 segundos de vídeo antes de o gravador apagar. Ninguém assiste; só abre o que não fecha.
   **Terceiro problema, causado por mim e corrigido em 24/12 09:35:** a detecção de pessoa tirou gravação do DVR-B por ~36 h (§9.1.4).
7. **O que falta não é tecnologia.** A conferência dos descontos já é rotina (segunda e quinta, aprovada por César em 24/12). Para o conteúdo da sacola, falta uma câmera de cima da
   bancada. Para movimento estranho no sushi, falta uma câmera de **frente** para a linha: testei a de hoje e ela não serve (§9.1.7).
8. **Duas coisas físicas para resolver:** a câmera 6 (Salão 2) está perdendo a imagem, provável mau contato (§10.2), e a porta da peixaria, sala refrigerada, ficou
   ~31 min aberta em 23/12 (§3.6).
9. **O que este sistema não faz, por decisão:** reconhecer rosto, dar nota a pessoas, avisar o tempo todo, acusar.

*Veredito de 20/12, já superado, no histórico do Git (commit b14f9e8 e anteriores).*

---

## 1. Inventário técnico (o que foi realmente encontrado)

### 1.1 Lucas-PC — estação de monitoramento
| item | valor | fonte |
|---|---|---|
| SO | Windows 10 Pro 22H2 (build 19045), 64 bits | [FATO] WMI |
| CPU | Intel Core 2 Duo E7500 @ 2,93 GHz — 2 núcleos, sem SSE4.2 | [FATO] WMI |
| RAM | 4 GB; **~340 MB livres** em regime | [FATO] WMI, 14 amostras |
| GPU | NVIDIA GeForce GT 710 (GK208), 1 GB, driver 456.71; ociosa em P8 | [FATO] nvidia-smi |
| Decodificação de vídeo da GPU | H.264 sim; **H.265/HEVC não** (Kepler) | [FATO externo] tabela NVDEC |
| Rede | Atheros AR8132 **Fast Ethernet 100 Mbps**, IP 192.168.0.177/24, gw 192.168.0.1 | [FATO] Get-NetAdapter |
| Acesso remoto já instalado | TightVNC (serviço), AnyDesk, Desktop Commander | [FATO] processos |
| Co-inquilinos pesados | app Claude desktop (~293 MB), Chrome (~206 MB), Defender (~167 MB), Trusteer Rapport + scpbrad (módulos bancários), AdobeCollabSync | [FATO] perf 12:38 |

> O Lucas-PC é também uma máquina de **financeiro/banco** (usuário `Financeiro`, Rapport, scpbrad).
> Nada foi alterado fora do SIM Next.

### 1.2 SIM Next
| item | valor | fonte |
|---|---|---|
| Versão | 1.25.5.409 (binários de 09/04/2026; posterior à 1.25.4 do changelog público) | [FATO] errorLog |
| Base | SQL Server Compact 4.0, `C:\ProgramData\Intelbras\SIMNext\DatabaseContext.sdf` | [FATO] config |
| Dispositivos | 2 × "MHDX 3116-C", grupo "TATA SUSHI", porta SDK 37777 | [FATO] tabela Device |
| Mosaico | "TATÁ LAYOUT", grade 5×5, **21 tiles**, todos em **stream extra** (D1 704×480) | [FATO] LayoutChannelIndex |
| Janela de vídeo | ~1376×614 px → cada tile ~275×123 px | [FATO] medição local |
| Decodificação | **era `DECODE_SW` (1)** → agora `DECODE_HW` (2) | [FATO] SystemSettings + enum do assembly |
| Render | `RENDER_NOTSET` (o app carrega d3d9/d3d11) | [FATO] |
| Capacidade de rede declarada | `_100M` | [FATO] |
| Buffer de vídeo | ligado | [FATO] |
| Abrir última visualização ao iniciar | **desligado** → após reiniciar, abre na tela inicial sem mosaico | [FATO] observado às 12:44 |
| Desenho de regras/eventos IVS | ligado | [FATO] |
| Alarmes, ações, gravação local, LPR, faces | **nenhum configurado** (todas as tabelas vazias) | [FATO] |
| Usuários do SIM Next | `admin` e `caixa` | [FATO] (senhas não lidas) |

### 1.3 DVRs
> Leitura completa, feita em 22/12 com autorização: §9.1.3. Configuração atual: §9.1.5 e [`matriz_cameras.csv`](matriz_cameras.csv).

| | DVR-A | DVR-B |
|---|---|---|
| IP | 192.168.0.52, fixo desde 24/12 (§9.1.9) | 192.168.0.60, fixo desde 24/12 |
| MAC | 80:85:44:35:C5:C3 | 30:E1:F1:93:F5:5C |
| Modelo | MHDX 3116-C [FATO SIM Next: ProductName e Model] | MHDX 3116-C [FATO: ProductName] · Model "Unknown" no SIM Next |
| Portas abertas | 80 (HTTP), 554 (RTSP), 37777 (SDK) | 80, 554, 37777 |
| Usuário cadastrado no SIM Next | conta não-admin | conta **admin** |
| Canais no mosaico | 6 (canais 1,2,3,4,6,7) | 15 (todos exceto o 15) |
| Resolução principal reportada | 720p (canal 4 em 1080p) | 1080p em 11 canais, 720p em 4 |
| Estabilidade ao vivo | estável | **instável** (ver §3.1) |
| Firmware, HD, retenção, codec, bitrate, regras de IA ativas, nomes reais | **UNKNOWN** | **UNKNOWN** |

**Especificação oficial do MHDX 3116-C** (datasheet Intelbras, fev/2026 — baixado e lido no Lucas-PC):
- 16 BNC + 8 IP (ou 24 IP em modo NVR); HDCVI/AHD/HDTVI 5MP/4MP/1080p/720p; IP até 6 MP.
- **Gravação principal**: 16 canais 1080p a **15 FPS**, ou 720p a 30 FPS; ou 4 canais 1080p a 30 FPS + 12 canais a 7 FPS.
- **Stream extra**: D1/CIF a **15 FPS** (HDCVI/AHD/HDTVI).
- Bitrate máximo **4096 kbps por canal**; H.265+, H.265, H.264+, H.264H, H.264, H.264B.
- **IA**: Inteligência de Vídeo (linha virtual, cerca virtual) em **até 4 canais** HDCVI/AHD/HDTVI, 10 regras por canal (ou recebida de até 8 câmeras IP) · **Detecção Inteligente pessoa/veículo em 16 canais** (não recebe de IP) · **Busca inteligente de pessoas e veículos** na reprodução.
- **POS em 16 canais**, com "Pesquisa POS" na reprodução.
- Rede: throughput 128 Mbps, 128 conexões; HTTP/HTTPS, RTSP, ONVIF, RTMP, SNMP, FTP, Intelbras Cloud.
- 1 HD SATA; 2 USB 2.0.

> Não generalizado de outros modelos: tudo acima é do datasheet do **MHDX 3116-C**. O manual da linha
> antiga (3104/3108/3116, 2021) foi baixado mas não usado como fonte do "-C".

---

## 2. O que foi aplicado (com rollback)

| # | mudança | como | backup / rollback | estado |
|---|---|---|---|---|
| A1 | `SystemSettings.SelectedDecodeType` 1 (SW) → **2 (HW)** nas 2 linhas | SIM Next fechado pelo fluxo normal, campo alterado na base, app reaberto | `C:\TATA_Visual\backup_inicial\DatabaseContext_pre_decode2_20261220_124432.sdf` · rollback: `tools/visual/set_decode.ps1 -Valor 1` | **desfeito em 22/12 16:51** (voltou a 1=SW; nunca teve ganho medido) |
| A2 | Monitor de saúde, somente leitura (tiles vivos por DVR, CPU, RAM a cada 30 s) | PowerShell oculto, encerra sozinho em 24 h | apagar `C:\TATA_Visual` | ativo até 21/12 ~12:46 |
| A4 | `Device.CompatibilityMode` False → **True** **só no DVR-B** (Id 2, 192.168.0.60) + `SystemSettings.ExhibitLastView` False → **True** nas 2 linhas (o SIM Next reabre o último mosaico) | SIM Next fechado pelo fluxo normal (senha de saída + confirmação), alteração numa transação com contagem de linhas conferida (1 e 2), app reaberto, login feito (`tools/visual/set_compat.ps1`, `fechar_simnext.ps1`, `confirmar_saida.ps1`, `login_simnext.ps1`) | `C:\TATA_Visual\backup_inicial\DatabaseContext_pre_compat1_20261220_183550.sdf` (1.966.080 bytes) · rollback: `fechar_simnext.ps1` → `confirmar_saida.ps1` → `set_compat.ps1 -Compat 0 -ExibirUltima 0` → `login_simnext.ps1 -Usuario admin` (ou restaurar o backup com o SIM Next fechado) | **ativo desde 18:35:51**, em medição |
| A3 | Relógio do Lucas-PC: cliente NTP do Windows apontado para `a.ntp.br` + `time.windows.com` e sincronizado | `w32tm /config /manualpeerlist:... /syncfromflags:manual /update` + `/resync` (`tools/visual/ntp_config.ps1`) | `C:\TATA_Visual\backup_inicial\ntp_config_antes_20261220_131035.txt` · rollback: `w32tm /config /manualpeerlist:"time.windows.com,0x9" /syncfromflags:manual /update` | **ativo**: desvio +39,08 s → −0,0008 s (13:11) |
| A5 | Stream **fixado em extra** (`OpenChannelStream_StreamType=1`, `IsStreamPinned=True`) nas 30 células do DVR-B (canais 17–32) nas **2** composições de layout (1 = mosaico salvo; 4 = "última visualização", criada pelo `ExhibitLastView` de A4). DVR-A intocado (conferido no "depois"). **Achado:** na composição 4, alguém tinha deixado **Canal9 do DVR-B em stream PRINCIPAL e fixo** — e o Canal9 foi exatamente o gatilho da queda de 21:04 | SIM Next fechado a partir da tela de login (sem senha), transação com contagem conferida (15 × nº de composições; a 1ª tentativa abortou sozinha com n=30≠15 e fez rollback), app reaberto, login, aviso "Conta Intelbras" fechado pelo X (`tools/visual/set_pin.ps1`, `ciclo_do_login.ps1`) | `C:\TATA_Visual\backup_inicial\DatabaseContext_pre_pin1_20261220_212625.sdf` (1.966.080 bytes) · rollback: `set_pin.ps1 -Pin 0` pelo mesmo ciclo, ou restaurar o backup com o SIM Next fechado | **ativo desde 21:26:25**; mosaico 21/21 às 21:27:41 |
| A6 | **Nos dois DVRs, 22 a 24/12, com autorização de César:** detecção de pessoa em 18 câmeras, qualidade das três gravações, imagem do mosaico, nomes, relógio automático, usuário `visualiza`, endereço de rede fixo | `ajustar_dvr.js`, `pacote_madrugada.ps1`, `fixar_endereco_dvr.js` | `backup_inicial\volta_*.json` e `rede_*.json` | ativo; detalhes em §9.1.4, §9.1.5 e §9.1.9 |

Nunca foram alterados: gravações existentes, senhas, firmware, firewall e o CAIXA_MOOCA. No Windows,
a única mudança é a fonte de hora (A3); o serviço já estava ligado e automático.
Efeito colateral de A3: o `monitor_saude.csv` tem um salto de +39 s às 13:11 (correção de relógio, não evento). O backup integral da base original está em
`C:\TATA_Visual\backup_inicial\DatabaseContext_20261220_122833.sdf` (1.900.544 bytes) e o
`SIMNext.exe.config` original ao lado.

**Custo operacional das mudanças:** A1 deixou o visualizador **~3 min fora do ar** (12:43:58 → 12:47:23);
A4, **~3,5 min** (18:35:35 → 18:39:05); A5, **~1,3 min** (21:26:21 → 21:27:41). Em nenhuma das duas as gravações dos DVRs foram afetadas (o
SIM Next só visualiza). **Correção de uma conclusão anterior:** a "saída lenta, mais de 45 s" de 12:43
quase certamente não era lentidão — o SIM Next **pede senha para sair** ("Confirmação de Senha") e,
depois, uma segunda confirmação ("Tem certeza que deseja sair do SIM Next?"). Às 18:28 o mesmo script
esperou 150 s e abortou sem mudar nada; o diálogo de senha foi cancelado para não ficar sobre o
mosaico. Às 12:43 alguém (não identificado) respondeu ao diálogo. [FATO para 18:28; INFERÊNCIA para 12:43]

---

## 3. Evidências

### 3.1 DVR-B (192.168.0.60) — a causa número 1 de "câmera travada"
- **Erros no errorLog do SIM Next, últimos 7 dias:** DVR-B 1.640 · DVR-A 83. [FATO]
- **Por dia (aberturas de canal / falhas "RealPlayHandle not acquired"):** 17/12: 15 / 0 · 20/12 (até 12:30): 109 / **84**. [FATO]
  → o DVR-B **funciona** (17/12 abriu os 15 canais sem falha); a falha é intermitente.
- **Rede até o DVR-B:** 60 pings, 0% de perda, RTT médio 0,7 ms; 10 handshakes TCP em 37777/554/80, 0 falhas. [FATO] → **rede descartada**.
- **Código de erro:** 85 = `NET_ERROR_GETCFG_SESSION` (lido do próprio wrapper `NetSDKCS.dll` instalado). Junto aparecem
  "Protocol error it may result from network timeout", "Error occurs when verify returned data",
  "User parameter is illegal" e "The current SDK does not support this function" — sempre no DVR-B. [FATO]
- **Padrão observado ao vivo:** 12:27 → 1 conexão (0 tiles) · 12:39 → 16 conexões (15 tiles) · 12:42 → 2 conexões (1 tile). [FATO, monitor]
- **Nenhum outro programa no Lucas-PC conecta aos DVRs.** [FATO]
- **[INFERÊNCIA]** É a sessão SDK entre o SIM Next e o DVR-B que se degrada: o login completa, mas os
  pedidos de configuração/vídeo dentro da sessão falham. Diferenças concretas entre os DVRs que
  explicam melhor do que "rede": o DVR-B é cadastrado com a conta **admin** e nunca teve o modelo
  identificado ("Unknown", porta HTTP 0) — sinais de cadastro/sessão diferente do DVR-A.
- **[HIPÓTESES em ordem de probabilidade, cada uma com o teste que a derruba]**
  1. *Conta admin compartilhada com outros clientes (app iSIC/Guardian, Intelbras Cloud, monitor local do DVR) disputando sessões ou derrubando a do SIM Next.* → Teste: ver no log do próprio DVR-B (Info › Log) os logins/logouts no horário das quedas; ou criar um usuário só-visualização para o SIM Next e observar 24 h no monitor.
  2. *Firmware do DVR-B mais novo que o SDK embarcado no SIM Next (DLLs de 21/04/2023).* → Teste: ler a versão de firmware dos dois DVRs; se diferentes, testar "Modo de compatibilidade" do cadastro do DVR-B.
  3. *DVR-B sobrecarregado (11 canais 1080p + extras + clientes remotos).* → Teste: CPU/usuários online no DVR-B durante uma queda.
  - **[FATO, 23/12]** O registro do próprio DVR-B **não tem nenhum reinício em 20/12**: as 9 quedas daquele dia foram da conexão com o SIM Next, não do gravador (§9.1.6).
- **Depois da reinicialização das 12:44 o DVR-B voltou a cair às 12:58:21** (0 de 15 tiles; 15 de volta às
  13:02:57 — ~4,5 min sem as câmeras dele). Confirmado no monitor e no errorLog. [FATO] A troca de
  decodificação não muda isso (nem deveria: a queda é na sessão de rede/SDK, antes de qualquer decodificação).

#### 3.1.1 Anatomia de uma queda (12:58, errorLog)
1. 12:58:21 — **um** canal (Canal12) falha ao pedir vídeo, erro 85.
2. No mesmo segundo o SIM Next **desconecta o DVR inteiro** ("disconnect by realPlayHandler invalid") —
   os outros 14 tiles caem junto, mesmo estando bons.
3. 12:58:36 → 13:01:13 — tentativas de reconexão com "Protocol error … network timeout" em pedidos de
   configuração (`GetDeviceConfigJson`, `SetChannelsResolution`, `IsFisheye` canal a canal, 2 s cada).
4. 13:01:13 — reconecta; 13:01:17 → 13:02:57 reabre os 15 canais.

**[FATO] Amplificação:** uma falha de um canal custa os 15. **[FATO] Não há canal culpado:** nas 16
quedas "frias" do DVR-B em 15 dias (sessão estável há ≥5 min), o canal que disparou se espalha por 8
canais diferentes (Canal5 ×4; Canal1, Canal2, CAIXA, Canal11, Canal12 ×2; Canal7, Canal16 ×1). Hipótese
"câmera com defeito" **descartada**. **[FATO] Hoje piorou:** 6 quedas frias só em 20/12 (10:52, 11:30,
11:52, 11:58, 12:41, 12:58) contra 10 nos 14 dias anteriores. **[HIPÓTESE]** algo mudou no DVR-B ou no
uso dele hoje (domingo, almoço): mais clientes remotos na mesma conta admin é a explicação que melhor
casa com "pior no pico" e "qualquer canal" — continua a hipótese 1 acima, agora mais forte.
Script: `tools/visual/gatilho_quedas.js`.

#### 3.1.2 Tarde de 20/12 (13:15 → 18:08, monitor a cada 30 s)
- **[FATO]** Uma queda só: 15:59 (log) / 16:00:04 (monitor), 0 de 15 tiles, 15 de volta às 16:02:09.
  Gatilho: Canal16. O log ficou **mudo** nos 4,5 min anteriores — a sessão cai de repente, sem aviso.
- **[FATO]** Fora do pico (16h) a queda aconteceu; por volta de 18:00, quando os 16 canais do DVR-B
  foram abertos no app do celular (prints enviados por César, OSD 18:01–18:04), **não houve queda**
  nem erro no log.
- **[REVISÃO DAS HIPÓTESES]** "Outro cliente na mesma conta derruba o SIM Next" e "sobrecarga no pico"
  **enfraqueceram** (uma observação contra cada, não prova). Sobe a hipótese 2 — incompatibilidade
  entre o SDK do SIM Next (2023) e o firmware do DVR-B: queda súbita, de sessão, em qualquer canal, a
  qualquer hora. Teste barato e reversível: ligar "Modo de compatibilidade" **só no cadastro do DVR-B**
  num horário sem operação (exige reiniciar o SIM Next, ~3 min de mosaico fora) e comparar quedas/dia
  no monitor. O mosaico preto do DVR-B Canal1 (sem vídeo) também sai do layout no mesmo momento.

#### 3.1.3 Teste de compatibilidade aplicado (18:35, A4)
- **[FATO]** Aplicado às 18:35:51; SIM Next reaberto às 18:35:57, login às 18:38:01, os dois DVRs conectados
  às 18:38:34 (errorLog: "Connected to device name 192.168.0.60 and ID 2"), 21/21 tiles às 18:39:05.
- **[FATO]** Entre 18:35:50 e 18:38:38, o errorLog tem 1 exceção de tarefa não observada (18:36:18) e um
  aviso de "Access Control" sem servidor, ambos **antes do login**; nenhum erro 85 e nenhuma falha de canal.
- **[FATO]** Quedas do DVR-B em 20/12, para comparar: 10:52, 11:30, 11:52, 11:58, 12:41, 12:58, 15:59 (7).
- **Não feito, de propósito:** tirar o DVR-B Canal1 do mosaico. A medição de vivacidade das 18:27 mostrou
  essa célula **parada, mas clara** (luminância 159), enquanto o print do celular a mostrava **preta**. Com
  evidências em conflito, não foi mexido. **Resolvido às 19:00 (§3.5):** `tile_liveness.ps1` dividia a janela
  inteira em 5×5, mas o mosaico começa depois de um painel lateral de 221 px — a "célula 0,0" era quase toda
  painel. Medida na grade certa, a célula do DVR-B Canal1 tem luminância **16** (preta). O print estava certo.
  **Correção retroativa:** a contagem de "regiões vivas" de `tile_liveness.ps1` (§3.2) usava a grade errada;
  vale como contagem grosseira, não por célula.
- **[FATO] Efeito colateral de 19 min:** depois do login, o SIM Next abriu uma janela "Conta Intelbras"
  (566×400 px, no meio da tela, sobre o mosaico): *"Você possui dispositivos que contêm o método de conexão
  Intelbras Cloud ativo. Este método de conexão requer vínculo com a Conta Intelbras."* Único botão: "Vincular".
  Ficou aberta de ~18:38 a 18:57:13, quando foi fechada pelo X (`fechar_aviso.ps1`). **"Vincular" não foi
  clicado.** Ao reiniciar o SIM Next, conferir sempre se esse aviso voltou.
- **[FATO] Achado:** pelo menos um dispositivo cadastrado tem o método de conexão **Intelbras Cloud** ligado —
  é provavelmente por ele que o app do celular vê as câmeras de fora. Não é exposição criada por esta missão,
  mas existe: é um caminho da internet até os DVRs, via nuvem da Intelbras. Registrado, não alterado.
- **[FATO] Efeito colateral descoberto:** ao reabrir, o SIM Next exige **login** (usuário/senha, "Lembrar
  senha" desligado). Depois de qualquer reinício do Lucas-PC ou do app, o mosaico fica numa tela de login
  até alguém digitar a senha. Não foi alterado (é decisão de segurança, não de técnica).
- **[FATO] Achado de segurança:** a senha do SIM Next é fraca (fácil de adivinhar). Ela protege a saída do
  app e o login, e quem a sabe vê todas as câmeras pelo SIM Next. Recomendação: trocá-la (César), guardar no
  Gerenciador de Credenciais do Windows, e não reutilizá-la nos DVRs. A senha não está escrita em nenhum
  arquivo, log ou no repositório — os scripts a leem de uma variável de ambiente do processo.

### 3.2 Decodificação SW → HW
| medida | antes (SW) | depois (HW) | nota |
|---|---|---|---|
| CPU do SIM Next, 21 tiles | 42,3% (1 amostra limpa, 12:41) | **41,6%** média (39,4–44,1; 10 amostras 12:50–12:55) | % da máquina (2 núcleos) |
| CPU do SIM Next, 7 tiles | 32,7–33,8% | — | DVR-B caído |
| Regiões do mosaico com vídeo em movimento (de 25) | **9** | **20, 16, 23** | medição local, sem imagem salva |
| Regiões pretas paradas | 0 | 0 | |
| Erros de decodificação no log | — | **0** desde 12:44 | |

- **[FATO]** Custo marginal por tile em software ≈ 0,7% de CPU; custo fixo ≈ 28%. Ou seja, decodificar
  21 streams D1 não é o gargalo; interface WPF + renderização + painel de eventos ao vivo são.
- **[INFERÊNCIA]** A melhora de fluidez (mais regiões vivas) é coerente com a CPU saindo de 100% de
  saturação nos picos; mas há **uma só amostra "antes"** e as cenas mudam com o movimento real do
  restaurante. Classificação honesta: **melhora provável, não provada**.
- **[UNKNOWN]** Codec dos streams extra. Se forem H.265, a GT 710 não decodifica e o dhplay cai em
  software silenciosamente — o que também explicaria o ganho pequeno de CPU.

#### 3.2.1 Medição limpa depois
Fonte: `C:\TATA_Visual\evidencias\monitor_saude.csv` (amostra a cada 30 s, sem nenhum outro script de
medição rodando), 21 tiles (6 do DVR-A + 15 do DVR-B), SIM Next pid 3424:

| ts | CPU SIM Next | CPU máquina | RAM livre MB |
|---|---|---|---|
| 12:50:18 | 39,9 | 70 | 496 |
| 12:50:49 | 43,4 | 67 | 521 |
| 12:51:21 | 39,4 | 65 | 456 |
| 12:51:54 | 39,9 | 100 | 498 |
| 12:52:26 | 42,5 | 100 | 702 |
| 12:52:57 | 40,4 | 57 | 669 |
| 12:53:29 | 42,2 | 53 | 682 |
| 12:54:01 | 42,5 | 67 | 662 |
| 12:54:32 | 41,5 | 63 | 700 |
| 12:55:17 | 44,1 | 97 | 622 |

- **[FATO]** CPU do SIM Next com HW: média 41,6% contra 42,3% antes. **Ganho de CPU: nenhum
  mensurável** (diferença dentro do ruído de uma amostra só).
- **[FATO]** Memória privada do SIM Next 530 MB depois contra 614 MB antes — mas o "antes" era um
  processo com horas de uso; isto é efeito de reinício, não da decodificação. Não reivindicar.
- **[FATO]** Zero erros de decodificação e zero falhas de RealPlay desde a mudança.
- **[FATO]** A CPU da máquina continua batendo 100% em picos. O Lucas-PC segue no limite; o
  restante do consumo é Chrome/Edge/Claude desktop/antifraude bancário, não vídeo.
- **Decisão:** manter HW (funciona, não piora, libera a CPU de picos de decodificação se o mosaico
  crescer). Não testar HW_FAST agora: custaria mais ~3 min de mosaico fora do ar para ganho esperado
  marginal, já que o custo dominante é a interface, não o decodificador.

### 3.3 Relógios (segunda rodada, 13:06–13:11)
Leitura **sem credencial** pelo ONVIF `GetSystemDateAndTime` (a norma ONVIF permite sem autenticação;
os demais pedidos responderam 401 como esperado — nenhum login foi tentado). O monitor confirma que
a leitura não afetou o vídeo (15 tiles estáveis antes, durante e depois).

| relógio | antes da correção do PC | contra hora real (a.ntp.br) | modo |
|---|---|---|---|
| Lucas-PC | — | **−39,1 s** → corrigido para −0,0008 s | Windows nunca tinha sincronizado ("Free-running System Clock") |
| DVR-A 192.168.0.52 | +47,6 s vs PC | **+9,2 s** | Manual, GMT−03:00, sem horário de verão |
| DVR-B 192.168.0.60 | +245,5 s vs PC | **+207,1 s (3 min 27 s)** | Manual, GMT−03:00, sem horário de verão |

- **[FATO]** O SIM Next não sincroniza os DVRs (`SyncTime=False`), e mesmo se sincronizasse teria
  empurrado a hora errada do PC até agora.
- **[CONSEQUÊNCIA]** Um gerente que procure no DVR-B "o pedido pronto às 12:30" vê 12:26:33 da vida
  real — 3,5 min antes do fato. Numa custódia de saco no balcão isso é a diferença entre achar e não achar.
- **[NÃO FEITO, de propósito]** Acertar o relógio dos DVRs exige credencial e mexe na linha do tempo da
  gravação (o DVR-B voltaria 3,5 min — trecho com horário duplicado). Fazer de madrugada, com NTP
  `a.ntp.br` no próprio DVR. Até lá, o desvio medido é aplicado por software (`src/visual/custodia.ts`).
- **[FATO] Deriva desprezível:** segunda medição 18:08 (PC a −0,18 s do a.ntp.br): DVR-A +9,2 s (igual),
  DVR-B +206,1 s (−1 s em 5 h, dentro da resolução de 1 s do relógio do DVR). O erro é de **acerto
  inicial**, não de relógio ruim: o desvio medido continua válido por dias, e a correção por software
  em `src/visual/custodia.ts` é confiável. Reconfirmar 1×/semana até o NTP dos DVRs estar ligado.

### 3.4 Medição sem expor pessoas
A homologação visual foi feita **sem enviar nenhuma imagem para fora do Lucas-PC**: o script captura a
janela duas vezes, calcula só diferença e luminância por região e descarta os quadros. É a mesma régua
que a inteligência futura deve usar sempre que um número basta.

---

### 3.5 Sentido do mosaico — primeiro sensor operacional (20/12 19:01)
Mede **localmente**, 1 vez por segundo, em cada uma das 21 células do mosaico: movimento (`mot`, % de pontos
que mudaram em 1 s), "algo novo que ficou" (`novo`, % de pontos diferentes de um fundo que se adapta em ~30
min) e luminância. Grava só números a cada 5 s em `C:\TATA_Visual\evidencias\sentido_*.csv`. **Nenhuma
imagem é salva ou enviada; nada identifica pessoas.** Roda oculto até 22/12 00:30 (`tools/visual/sentido.ps1`;
resumo: `ver_sentido.js`).
- **Grade medida, não suposta** [FATO]: com 15 quadros seguidos, as colunas e linhas que nunca mudam são as
  bordas. Mosaico começa em x=221, y=70 da janela; células de 226×131 px; bordas em x=446/673/901/1128 e
  y=199/330/461/592.
- **Honestidade embutida:** se a janela muda de tamanho, é minimizada, some, ou se outra janela cobre uma
  célula, a linha sai como `janela_mudou` / `minimizada` / `sem_janela` / `coberta` — nunca com número.
- **Primeira leitura (domingo 19:01–19:02, 3 janelas de 5 s — amostra mínima):** balcão de cima (B14) 20% de
  pontos mudando por segundo, a maior de todas; cozinha (B13) e lavagem (A02) 15%; preparo (A03) 11%; salão
  1–4%; DVR-B Canal1 preto (lum 16). [FATO da medida; que "movimento no B14" = "sacola/expedição" é HIPÓTESE
  até ser comparado com horários de pedido]
- **Limite conhecido:** mede o que está **na tela**. Se alguém amplia uma câmera, as outras saem do quadro e a
  janela muda → o sensor marca e para de contar. A versão robusta lê o stream extra direto do DVR (precisa de
  usuário só-visualização).
- **Custo medido** [FATO, 30 s, 19:03]: 2,3% de CPU da máquina e 84 MB de RAM (processo PID 11896).
- **v2 (19:13): guarda de layout.** Se alguém amplia uma câmera, a janela não muda de tamanho — a v1 continuaria
  gravando números "ok" de outra imagem. A v2 confere a cada segundo a luminância das 8 bordas internas da
  grade (medidas: x=447/674/902/1129, y=200/331/462/593) contra a referência; se mudarem, grava
  `layout_mudou` e descarta a comparação de quadros através do buraco. Primeira tentativa (19:13) saiu toda
  `sem_tela` por um erro meu (no PowerShell `$bx` e `$BX` são a mesma variável) — o sensor recusou-se a
  inventar número, como deveria; corrigido na v2.1 (19:14, PID 14776). Referência medida: as 8 bordas valem
  exatamente 128 (linhas cinza da grade) — vídeo no lugar delas dispara `layout_mudou`. [FATO]

### 3.5.1 "Trava tudo quando amplio" (20/12 21:15, relato de César)
- **[FATO]** Com o modo de compatibilidade ligado (A4), o DVR-B caiu **2 vezes**: 19:53:23 (gatilho Canal5)
  e 21:04:14 (gatilho Canal9), de volta em ~1,5 min. **A4 não resolveu** (antes: 7 quedas até 16h).
- **[FATO]** Nas duas, a primeira linha é `StartVisualizationSync ... RealPlayHandle not acquired ... Error
  code: 85` — um **pedido novo** de vídeo para um canal **que já estava aberto** no mosaico. Em seguida o SIM
  Next derruba as 15 câmeras do DVR-B ("disconnect by realPlayHandler invalid").
- **[INFERÊNCIA]** O que faz o SIM Next pedir de novo um canal já aberto é, entre outras coisas, **ampliar a
  câmera**: no layout as células estão em stream extra com `IsStreamPinned=False`, e no próprio SIM Next o
  serviço lê `isMainStream` junto de `get_IsStreamPinned` (`SIMNext.Service.dll`) — sem stream fixo, ampliar
  pede o stream principal (1080p no DVR-B). O DVR-B recusa às vezes, e a recusa de **um** canal derruba **15**.
  Isso casa com "qualquer canal", "pior no pico" (mais gente ampliando) e com o relato de travar ao ampliar.
  O log não registra ampliações bem-sucedidas, então a ligação ampliação→queda é **inferida, não provada**.
- **[FATO] Máquina:** Windows 10 Pro, Core 2 Duo E7500, **GeForce GT 710** (1 GB; decodifica H.264 por
  hardware, **não** H.265), 4 GB RAM, ~700 MB livres. CPU total frequentemente a 100% no monitor. Maiores
  consumidores: SIM Next 336 MB, app Claude 280+100 MB, Chrome 220+103 MB, Windows Defender 211 MB com
  4.525 s de CPU acumulada.
- **[UNKNOWN]** Codec do stream principal dos DVRs (sem credencial). Se for H.265, ampliar também pesa na
  máquina — a GT 710 não decodifica H.265 e o Core 2 Duo não dá conta de 1080p H.265 por software.
- **Ação A5 (21:21):** sensor pausado (isolar variável) e stream **fixado** nas 15 células do DVR-B
  (`set_pin.ps1`, via `ciclo_simnext.ps1`). Efeito esperado: ampliar uma câmera do DVR-B mostra o stream
  extra (704×480, menos detalhe) e não faz pedido novo ao DVR. Critério: zero quedas do DVR-B ao ampliar.
- **[FATO] A5 aplicada 21:26:25**, mosaico de volta 21/21 às 21:27:41 (monitor: DVR-A 6/6 tiles, DVR-B
  15/15). SIM Next a ~46% de CPU, RAM livre 470–570 MB. **[A VALIDAR]** se as quedas acabaram: precisa de
  um dia de operação com gente ampliando câmera. Teste direto: ampliar uma câmera do DVR-B e ver se as
  outras 14 continuam vivas.
- **[FATO, contradição resolvida]** A composição 4 tinha Canal9 do DVR-B em stream principal fixo (alguém
  escolheu "principal" numa câmera). O gatilho da queda de 21:04 foi o Canal9. Isso reforça a inferência
  acima (pedido de stream principal ao DVR-B → erro 85 → 15 câmeras caem), mas **não prova**: a queda de
  19:53 foi no Canal5, que estava em extra sem fixar.
- **[FATO, 21/12 12:42] Primeira noite e manhã com A5: zero quedas.** Monitor: 1.665 amostras desde
  21:28 com DVR-B 15/15 o tempo todo (uma única mudança de estado, a própria volta às 21:28:13). errorLog:
  última queda "fria" do DVR-B continua sendo 20/12 21:04 (Canal9). Antes de A5: 19 quedas frias do DVR-B
  no errorLog (7 só em 20/12). **[A VALIDAR]** noite tem pouco uso; o critério fecha após um almoço e um jantar
  de pico sem queda.
- **[FATO, 21/12 23:35] Critério de A5 atingido para um dia:** 2.850 amostras desde 21:28 de 20/12 (≈26 h,
  incluindo almoço e jantar de 21/12) com o DVR-B 15/15 sem nenhuma queda; errorLog sem queda após 20/12 21:04.
- **[FATO, 23/12 03:18] Segundo dia, mesmo resultado:** errorLog com 19 quedas frias do DVR-B desde 08/12, **9 delas em 20/12** e nenhuma depois das 21:04
  (54 h, dois almoços e dois jantares). As mudanças de estado de 22/12 entre 16:33 e 19:22 foram reinícios do SIM Next feitos por mim (mosaico cinza),
  não queda do DVR.
- **[FATO, 23/12 14:16] Terceiro dia:** 65 h desde a última queda, 5.407 medidas do monitor; as únicas com câmera faltando são as dos meus reinícios.
- **Custo assumido:** câmera do DVR-B ampliada no Lucas-PC mostra 704×480. Para ver detalhe, usar a
  reprodução do DVR ou o app no celular — o Lucas-PC não aguenta 1080p de 15 câmeras de qualquer jeito.

### 3.6 Peixaria — quem usa a porta (refeito em 23/12)

**Pedido de César (20 a 22/12):** ver quem entra na peixaria, ter isso guardado, e poder conferir quem entra sem a japona. Não há câmera lá dentro.

**Qual porta [FATO, César, 23/12]:** a da **esquerda, ao lado da japona**, na câmera 16 do DVR-B (`B16 Peixaria`). A folha abre para dentro e para fora.

**O que existe [FATO]:** `peixaria_porta.ps1` lê a gravação dessa câmera em blocos de 2 min e, uns 3 min depois de a porta ser usada, guarda o vídeo da passagem
(7 dias, só no Lucas-PC) e põe uma linha na página do dia: hora, palpite de entrada ou saída e 5 momentos no segundo certo. Não usa tela, SIM Next nem monitor
ligado. Se o PC ficar desligado, retoma de onde parou (até 24 h, enquanto o gravador ainda tiver a imagem).

**Como decide [FATO]:** em cada quadro-chave (1 a cada 2 s) mede quatro faixas em pé na borda da porta, divididas pelo brilho da parede ao lado, e compara com a
própria porta parada nos últimos 5 min. Há uma referência para cada luz (duas lâmpadas, só a da frente, infravermelho), porque a luz acende e apaga com quem passa.
Fresta escura = a folha foi empurrada para dentro (**entrou**; se foi vista em um quadro só, **entrou?**). Folha toda aberta no corredor = **saiu?**. Quando a gravação já começa
com a porta se mexendo, escreve "usou a porta, lado incerto". Quando só há sinal fraco, escreve "perto da porta, sem certeza". Se a luz do corredor troca com a porta fechada e
nada se mexe nos 3 quadros seguintes, reaprende como é a porta fechada naquela luz.

**Homologação [FATO]**

| período | passagens | conferidas no olho | falsas | perdidas |
|---|---|---|---|---|
| 22/12 manhã, 05:30–07:50 | 13 | 13 | 0 | — |
| 22/12 almoço, 10:01–15:00, **teste cego** (a regra não foi ajustada nele) | 208 | 24, por sorteio | **0** | **0** em 3 janelas sorteadas de 3 min (3 usos da porta, 3 registrados) |
| 22/12 noite, 19:00–00:30 | 24 | 24 | 0 | — |
| 23/12, 07:08–08:48, **ao vivo** | 49 | 49 | **0** com a regra final. A primeira versão errou 2 casos aqui (lâmpada acendendo; porta segurada aberta) e foi corrigida neles, então este não é teste cego | 1 (08:43:45): bloco lido pela metade com o computador cheio. Recuperada; causa corrigida |
| 23/12, 09:10–14:00, **ao vivo**, sozinho, com o computador em uso | 236 | 88: as 24 de um sorteio e todas as suspeitas | no sorteio, 0 de 24. **No total, 16**: 8 da lâmpada do fundo apagando (corrigido) e 8 de gente parada na frente da porta (7 delas agora saem como "sem certeza") | nenhum bloco incompleto; não conferi imagem corrida neste período |

- **Buracos nas medidas da noite de 22/12:** dois, de ~1 min (22:56:31 e 22:58:45). Não faltou leitura: às 23:00 do relógio antigo do DVR (22:56:32 na hora certa) acaba a gravação
  contínua, e dali em diante ele só grava com movimento.
- **Lição do sorteio:** 24 certas em 24 não quer dizer zero erro. O sorteio de 23/12 não pegou nenhuma das 16 falsas; elas apareceram porque olhei os registros **estranhos**
  (longos, no escuro, com sinal fraco). Daqui para a frente a conferência é sorteio **mais** os estranhos.
- **O lado:** no sorteio de 23/12, certo em 22 de 24. Entrada vista em um quadro só: 11 certas em 14, por isso ganhou a interrogação.
- **Entrada** (porta empurrada para dentro), almoço de 22/12: certa em 10 de 10 do sorteio. **"saiu?"** (porta abrindo para o corredor): 16 no sorteio, das quais **4 eram gente puxando a
  porta para entrar**. Por isso o rótulo leva interrogação. Tentei separar as duas pela imagem de um segundo antes; não separou com segurança, então não finjo.
- Com 24 acertos em 24, o que dá para afirmar é acerto real acima de ~88%, não "100%". Medido em 23/12, contando como certas as 148 que não olhei uma a uma: 220 de 236 (93%)
  antes da correção da luz; com ela, 220 de 228 (96%).

**Limites, para ninguém ler demais**
- Não diz **quem** é. Com ou sem japona, a folha do dia separa pela cor (abaixo); quem olha e decide é uma pessoa.
- Entrada ou saída é palpite pelo movimento da folha. Quem puxa a porta para fora para entrar aparece como "saiu?" (visto em 23/12 07:57:10). A tira mostra a verdade.
- Quem está **dentro** e puxa a porta faz o mesmo movimento de quem entra. Em 23/12 às 14:18 a porta ficou entreaberta 46 s, ninguém passou e a legenda disse "entrou".
- Uma saída com a folha um pouco menos clara que o limite pode sair como "entrou?" (23/12 14:20: a folha estava 1% abaixo). O registro e a tira existem; só a legenda erra.
- **Porta segurada aberta** vira um registro só, com o tempo ("porta aberta por 7 min", 23/12 08:11). Quem passa por ela enquanto está aberta não ganha registro próprio;
  o vídeo guardado vai até 4 min. Acima de 10 min aberta, a regra passa a achar que aquilo é o normal e volta a acertar uns minutos depois de ela fechar.
- Duas pessoas que passam juntas contam uma vez. Passagem de menos de 2 s entre dois quadros pode escapar.
- Até 22/12 21:30, sem gravação fora do horário contínuo = nenhum movimento. De 22/12 21:30 a 24/12 09:34 = nenhuma pessoa **reconhecida**: pode faltar entrada. Desde 24/12 09:34 a câmera 16 grava 24 h.
- Gente parada bem na frente da porta ainda pode virar registro; quase sempre com a legenda "perto da porta, sem certeza".
- 208 passagens em um almoço não é lista para ler. Serve para **responder**: "quem entrou às 15h?", "entrou alguém com a loja fechando?".

**Observação sobre a japona [FATO da amostra, não é acusação]:** entradas em que dá para ver a roupa, com a japona azul: almoço de 22/12, 0 de 13; noite de 22/12, 2 de 13;
23/12 das 07:08 às 08:33, 3 de 27; sorteio de 23/12 depois das 09:10, 1 de 14 (outras duas foram de jaleco branco). Somando, **6 de 67**.
Eu tinha escrito a hipótese "quem vai demorar veste". **Enfraqueceu:** a permanência mais longa da noite (23:22:28 a 23:24:57) foi sem ela. Em 61 das 67 entradas vistas a
regra não foi seguida, por pessoas diferentes. Quando é assim, o problema é a **regra** ou o combinado, não quem apareceu primeiro na câmera: vale decidir quando ela é obrigatória,
combinar com todos e só depois conferir.

**Porta aberta tempo demais (24/12):** César confirmou em 23/12 que **a sala é refrigerada** e que a porta não deve ficar aberta. O tempo de porta aberta vale mais do que
saber quem passou: fala do frio, não da pessoa.

**[FATO] Quarta, 23/12, da abertura ao fechamento** (`peixaria_aberturas.csv`, sem contar duas vezes os registros repetidos): **672 registros, 2 h 17 min** de porta aberta ou mexendo.
Quase tudo é passagem curta: fora o episódio da tarde, só 10 passaram de 1 min. **Três episódios passaram de 3 min:**

| início | quanto | o que a imagem mostra |
|---|---|---|
| 08:11:28 | 7 min 27 s | abastecimento e limpeza do corredor |
| 15:20:29 | 3 min 16 s | caixas e uma lixeira passando |
| **16:08:39** | **~31 min** | até ~16:19 alguém mexe no freezer; depois a folha fica aberta **sozinha**, sem ninguém segurando |

- **Como sei dos 31 min:** nas 28 imagens que olhei entre 16:08:50 e 16:38:30 a folha está aberta em **todas**; às 16:40:20 já está fechada. O vigia anotou 16 pedaços, porque à tarde o gravador só
  grava com movimento. Nos buracos (8 min no total) não há imagem. **[CORREÇÃO, 24/12]** Eu tinha concluído que "nada se mexeu"; nesse dia o gravador só gravava pessoa reconhecida (§9.1.4), então nos buracos a porta pode ter mexido.
- Em 22/12, nas 208 passagens do almoço medidas para teste, a mais longa durou 48 s. O problema é a hora do abastecimento, não o uso normal.
- **[HIPÓTESE]** Porta vaivém costuma ter mola que **trava aberta em 90°**. Se esta for assim, basta empurrar até o fim para ela ficar aberta sozinha. Confere-se com a mão em 10 segundos.

**Conserto, em ordem:** (1) ver se a mola trava em 90° e tirar a trava; (2) **cortina de PVC em tiras** para câmara fria, que segura o frio com a porta aberta no abastecimento (um fabricante fala em
[~30% de economia](https://www.aecweb.com.br/produto/cortina-pvc-polar-dracma/42228): alegação dele, não medida aqui); (3) **aviso no celular** quando passar de 3 min aberta. Em 23/12 teria tocado **2 vezes**
(08:11 e 16:08): ele chega com 4 a 6 min de porta aberta, e a de 15:20 já teria fechado. **Largado em 24/12:** César disse que o objetivo é quem entra sem japona ou sem autorização, não o tempo de porta.
A vigilância de São Paulo pede pescado até +2 °C e porta de câmara vedada nos seus [roteiros de inspeção](https://www.prefeitura.sp.gov.br/cidade/secretarias/upload/chamadas/roteiro_acougue_peixaria_v02_1365535117.pdf)
(li o resumo da busca, não o documento: **[A CONFERIR]**). A câmera não mede temperatura; um termômetro com registro responde o que ela não responde.

**Quem entra com e sem japona (24/12).** Pedido de César: "monitorar quem entra sem japona ou sem autorização". `quem_entrou.ps1` lê as passagens que o vigia já guardou, acha a pessoa na
porta e olha a cor do tronco. Sai uma folha por dia com um recorte e a hora de cada entrada: página 1 com japona e outras roupas, 2 camiseta preta, 3 as que o programa não leu.

| 23/12, rodado na nuvem desta sessão [FATO] | entradas |
|---|---|
| com japona | **8**, as 8 conferidas no olho |
| sem japona, camiseta preta | 232 |
| sem japona, outra roupa (clara 33, azul viva listrada 25, vermelha 5, outra 1) | 64 |
| o programa não leu | 80; muitas são saídas com a legenda trocada, algumas são entrada de verdade |

- **O que isso vale:** 8 de ~304 lidas. Quase ninguém usa a japona, então o problema é a regra, não uma pessoa. A regra de cor foi **ajustada neste mesmo dia**: falta confirmar em outro dia aberto.
- **Autorização [HIPÓTESE]:** a imagem não sabe quem pode. "Outra roupa" é o primeiro filtro; a lista de quem pode entrar tem de vir de César.
- **No Lucas-PC [FATO]:** terminou em 24/12 10:06. Achou 383 entradas: 7 com japona, 326 sem (69 com outra roupa), 50 não lidas. Perdeu uma japona das 8 (20:54:33), e pelo menos 2 das 69 são só a japona pendurada (10:18:36 e 18:17:17). A página 3 e a rotina da noite foram instaladas em 30/12; a primeira folha automática sai na madrugada de 31/12.

**Só quem ENTROU, e sem japona (30/12).** César: "só preciso saber quem entrou sem japona e ter certeza que a pessoa entrou, vi foto das pessoas paradas". O erro era meu: a folha provava que a **porta** mexeu, não que a **pessoa** passou por ela.
Regra nova em `quem_entrou.js`: a pessoa é seguida quadro a quadro (um a cada 0,5 s), vem do corredor para a esquerda, chega à porta e **some por ela**. Quem para, passa, lava a mão ou sai não conta. Cada linha da folha mostra 3 momentos da mesma pessoa: antes, na porta, já fora da vista.
- **Só sai "sem japona"** quando nenhum quadro do caminho parece japona e pelo menos 2 foram lidos. Na dúvida, fica fora e vai para a contagem "não confirmada". Autorização saiu do escopo.
- **Prova [FATO], 31/12, no Lucas-PC:** 52 trechos sorteados de 29 e 30/12, fora do ajuste, todos conferidos no olho.
  - O que ele afirma: **26 entradas, as 26 verdadeiras**. 24 "sem japona", as 24 certas; 1 com japona, certa; 1 na dúvida (era camiseta preta).
  - O que ele perde: pelo menos **5 entradas** nos 28 trechos em que disse "ninguém" (09:11 duas, 09:49, 19:06 e 30/12 14:17) e 3 em que nem no olho dá para ter certeza. Ou seja, pega 26 de pelo menos 31. Perde quando a folha abre para o corredor e tampa a pessoa, ou quando duas passam juntas.
  - Só há **uma** pessoa de japona na amostra: que ela não seja acusada por engano está pouco testado. A conferência de cada manhã cobre isso.
  - Tempo: 66 min para 52 trechos com o SIM Next aberto e prioridade baixa. Um dia tem ~385: por isso roda de madrugada, em prioridade normal. [A CONFERIR na primeira noite]
- **O preço da certeza:** entrada escondida por outra pessoa, ou com a porta já aberta, pode ficar de fora. A folha diz quem com certeza entrou, não o total.
- **Vigia da porta corrigido em 30/12:** ficou cego desde 19:58 (porta encostada entreaberta e a lâmpada zerando a referência). Agora guarda uma referência por luz. Refeito em 29/12 17:00–20:59: 66 passagens antes, as mesmas 66 depois.

**O que foi tentado e abandonado (para ninguém repetir)**
| tentativa | por que caiu |
|---|---|
| Ler a japona e a porta na tela do mosaico (21/12) | 226×130 px; "escuro" era a luz do fundo do corredor, não entrada sem japona. Os 6 episódios daquele almoço **não valem** para advertir ninguém |
| Contar quem chega ao **fim** do corredor (22/12) | porta errada: de 38 clipes, 32 eram gente andando no corredor, 4 eram de outra câmera, 2 eram entrada de verdade |
| Limite fixo de brilho | erra quando a lâmpada acende bem na hora em que alguém abre a porta |
| Sensor magnético na porta | dispensado por enquanto: a gravação já mostra a porta abrindo |
| Reconhecimento facial | recusado: imagem de cima, biometria é dado sensível, risco de acusar a pessoa errada |

**[UNKNOWN] resolvido:** 21/12 05:46 **não** foi a peixaria. A câmera 16 não gravou nada entre 05:40 e 05:56 (o pedido desse trecho volta vazio) e gravou normalmente às 07:08
do mesmo dia: naquele horário ninguém passou por esse corredor.

---

## 4. IA nativa disponível (e o que de fato está homologado)

Estado em 23/12/2026, lido nos dois DVRs.

| função (MHDX 3116-C) | capacidade oficial | ativa hoje? | homologada? |
|---|---|---|---|
| **Detecção de pessoa (SMD)** | 16 canais analógicos HD | **sim, em 18 câmeras** (A 1,2,3,4,6,7; B 3–6, 8–14, 16) | **por amostra, só na B16** (abaixo) |
| Detecção de movimento comum | todos os canais | sim, em todos | não serve de alarme: dispara sozinha a noite toda |
| Câmera tampada, sem sinal, falha de HD | todos | sim, só no registro | "tampada" **reprovada** para aviso: com a luz apagada, a varanda B3 marcou 41 vezes na noite |
| Linha virtual / cerca virtual | **4 canais**, 10 regras cada | não: os 6 canais consultados só declaram `SmartMotion` | não disponível nessas câmeras [FATO parcial, §9.1.4] |
| Busca de pessoa na gravação | sim | sim (índice próprio do DVR) | não medida |
| POS/PDV (texto do caixa sobre o vídeo) | 16 canais | não | não; o registro com prova faz o mesmo cruzamento sem tocar no caixa |

**Homologação da detecção de pessoa [FATO, 22→23/12]** (`regra_vazia.js` usa só ela):
- **Acerto:** na porta da peixaria, das 14 passagens vistas no vídeo entre 21:31 e 23:25, a detecção marcou "pessoa" em **13** (margem de 6 s).
  Num instante qualquer do mesmo período ela estaria marcada 49% do tempo, então o acerto é real. Amostra pequena: com 13 em 14 só se garante ~66%.
- **Falso alarme:** com a loja vazia, das 00:57 às 03:11, **zero** "pessoa" nas 18 câmeras. No mesmo intervalo o movimento comum disparou **~1.870 vezes**.
  Na noite inteira (até a abertura, 06:55:50): **zero aviso**. A B3, que mostra a rua pelo vidro, marcou pessoa 6 vezes entre 04:12 e 05:25 e a regra ignorou, como devia.
  É a razão de o aviso usar pessoa e nunca movimento.
- **Não medido:** acerto nas outras 17 câmeras; noite com faxina, entrega cedo ou gente parada.

**A combinação pensada em 20/12 (o primeiro item foi aplicado; os outros dois não):**
- **SMD pessoa em todos os canais úteis** — é o "índice de presença" gratuito: o DVR marca quando há
  gente em cada câmera, sem custar nada ao Lucas-PC.
- **Os 4 slots de IVS por DVR** gastos só onde uma **passagem** significa um evento de processo:
  porta de retirada dos motoboys (linha), porta de recebimento/estoque (linha), balcão de expedição
  (cerca), área do caixa (cerca). Nunca em cozinha/linha de montagem (gente passando o tempo todo = ruído).
- **POS no canal que enxerga o caixa** — ver §9: cruzar texto do caixa com vídeo é o único "foco" de
  vídeo que o sistema poderia gerar sozinho com confiança.

---

## 5. Matriz de capacidade visual por câmera

A matriz completa foi refeita em 23/12 com o que foi lido e visto (20 câmeras em uso) e está em [`matriz_cameras.csv`](matriz_cameras.csv). O que se pode afirmar
com responsabilidade hoje, por classe de câmera, sem ter visto o conteúdo:

| capacidade | tile do mosaico (275×123) | stream extra D1 | stream principal 720p | principal 1080p |
|---|---|---|---|---|
| Presença de pessoa / movimento | comprovada (tiles vivos) | **comprovada** | comprovada | comprovada |
| Contagem de pessoas numa área | limitada | limitada | dependente de validação | dependente de validação |
| Fluxo (entrar/sair por uma porta) | limitada | dependente de validação | dependente de validação | dependente de validação |
| Sacola/volume na mão de alguém | inviável | limitada | dependente de validação | dependente de validação |
| Identificar o pedido / ler etiqueta | inviável | inviável | **inviável atualmente** (informado pelo César) | inviável atualmente |
| Identificar produto dentro da sacola | inviável | inviável | inviável atualmente | inviável atualmente |
| Reconhecer pessoa (rosto) | fora de escopo — não fazer | | | |

Regra de ouro adotada: **capacidade = densidade de pixels no alvo**, não resolução do sensor. Pela
IEC 62676-4 (DORI): detecção 25 px/m · observação 63 px/m · reconhecimento 125 px/m · identificação
250 px/m (calibrado em rosto humano). Para **ler uma etiqueta de pedido** ou **contar peças numa
bandeja**, a régua equivalente é muito acima de 250 px/m no plano da bancada — é por isso que nenhuma
câmera atual (1080p em ângulo aberto) chega lá, e por isso nada da Geração 2 deve ser construído sobre elas.

**Diagnóstico de limitação (por tipo), 23/12:**
- *Hardware:* imagem do mosaico limitada a 704×480; 1080p com 16 canais limitado a 15 quadros/s; HD de 2 TB no DVR-B guarda ~9 dias (§9.1.5).
- *Instalação/ângulo:* é o que mais limita. B2 só vê planta; B3 e B8 olham através ou perto de vidro; B6 grava espelhada e em preto e branco; não há
  câmera dentro da peixaria nem de cima da bancada de fechamento; nenhuma vê os próprios DVRs.
- *Configuração:* resolvida em 22–23/12 (detecção de pessoa, qualidade, nomes, relógio). Não há mais ganho grande escondido em menu.
- *Iluminação:* B3 e B4 ficam escuras à noite; o corredor da peixaria (B16) acende por presença e passa por três luzes diferentes.

---

## 6. Pesquisa de fronteira (síntese crítica)

| abordagem | maturidade / licença | compute | o que entrega ao TATÁ | veredito |
|---|---|---|---|---|
| **Nativo do DVR** (SMD, IVS, busca inteligente, POS) | maduro, já pago | zero no PC | índice de presença/passagem por câmera, busca por pessoa | **base da Geração 1** |
| Frigate NVR 0.17/0.18 (MIT) | maduro; 0.15+ busca semântica (CLIP), 0.17 resumo por GenAI de itens de revisão, gatilhos semânticos | precisa iGPU Intel/Coral; inviável no Lucas-PC | detecção própria + revisão + busca semântica sobre RTSP extra | **Geração 2**, em mini-PC dedicado |
| go2rtc (MIT) | maduro | baixo | reemissão de streams; evita abrir N sessões no DVR | junto com Frigate |
| OpenCV + Supervision (Apache/MIT) | maduro | baixo-médio | zonas, contagem, linhas, sobre detecções próprias | ferramenta de experimento |
| Intel Order Accuracy (intel-retail, Apache) | referência 2026, Qwen2.5-VL via OpenVINO Model Server | pesado (GPU/NPU Intel) | conferência de prato/sacola contra pedido | **Geração 2/3**, só com câmera de bancada dedicada |
| Video-RAG / CCTV-RAG (VLM + índice vetorial + BM25) | experimental | pesado | "pergunte ao vídeo" | **não agora** — sem índice de eventos confiável é alucinação cara (Lei 11) |
| VLMs pequenos (SmolVLM, Qwen3.5 0.8–2B, LFM2-VL) em CPU/OpenVINO | jovem | médio por quadro | descrever um quadro sob demanda | só **sob demanda, por evento**, nunca contínuo |
| Anomalib (Apache) | maduro p/ inspeção industrial | médio | "isso está diferente do normal" | baixa utilidade aqui: cozinha é anomalia contínua |
| PM4Py / OCEL 2.0 | maduro | baixo | mineração de processo objeto-cêntrica (pedido × praça × sacola) | **o elo certo**: eventos visuais viram mais uma fonte de eventos do DeliveryOS |
| Bibliotecas Dahua/Intelbras (DahuaSharp, python-amcrest, CGI `eventManager`, `cam/playback`) | comunitário | mínimo | assinatura de eventos, snapshot, playback por horário | **é a cola da Geração 1** |

**O que devs independentes estão de fato fazendo com DVR comum:** assinar o fluxo de eventos do DVR
(`SmartMotionHuman`, `CrossLineDetection`) via HTTP, puxar snapshot/clipe sob demanda e indexar —
o DVR vira o sensor e o arquivo, o PC só guarda o índice. É exatamente a arquitetura que cabe aqui.

**Descartado com motivo:** rodar detecção contínua no Lucas-PC (sem SSE4.2, 2 núcleos, 340 MB livres);
mandar quadros para API de nuvem (privacidade de equipe e clientes, e custo recorrente); reconhecimento
facial (Lei 4); placar de produtividade por câmera (Lei 4, cortado no próprio red team das Leis).

---

## 7. Arquitetura recomendada — "o DVR é o sensor; o DeliveryOS é a memória"

```
 DVR-A / DVR-B (gravam, detectam pessoa, linha/cerca, POS)   ← já existe, já pago
        │ eventos (HTTP attach)      │ playback/snapshot por horário (RTSP/HTTP), sob demanda
        ▼                            ▼
 ┌────────────────── coletor leve (Node, ~30 MB) ──────────────────┐
 │ 1. assina eventos dos 2 DVRs → grava (ts, dvr, canal, tipo)     │  Geração 1: nada de vídeo
 │ 2. nunca processa vídeo continuamente                           │  passa pelo PC
 │ 3. sob pedido: monta "marcadores" (dvr, canal, início, fim)     │
 └─────────────────────────────────────────────────────────────────┘
        │ eventos visuais = mais uma fonte de sinais (adaptador descartável, Lei 10)
        ▼
 DeliveryOS: pedido 4821 saiu às 13:42 →  "custódia": 3 marcadores prontos
   [retirada 13:39–13:43] [expedição 13:30–13:42] [montagem 13:18–13:31]
```

- **Geração 1 (agora, infraestrutura atual):** coletor de eventos nativos + marcadores por pedido +
  busca por horário. Valor: investigação de "cadê/quem fechou/saiu com tudo?" cai de varrer vídeo para
  abrir 3 trechos. **Não acusa ninguém**: entrega o trecho, o humano olha (Leis 4 e 6).
- **Geração 2 (câmeras melhores):** mesma tubulação; os marcadores ganham um passo opcional de visão
  **sob demanda** num mini-PC dedicado (Frigate/OpenVINO; VLM pequeno só no quadro do "lacre da sacola").
  A matriz de capacidade muda de "inviável" para "dependente de validação" por câmera — sem reconstruir nada.
- **Geração 3:** agente de investigação que formula hipóteses ("as omissões de molho se concentram
  quando a praça X está sem ninguém às 20h?"), cruzando sinais do DeliveryOS com o índice visual,
  sempre como **proposta → evidência → aprovação humana → regra** (CLAUDE.md §4).

**Centralizado × distribuído × híbrido:** centralizado na nuvem perde por privacidade e custo; distribuído
(IA em cada câmera) exige trocar todas as câmeras; **híbrido** vence: DVR detecta (grátis), coletor local
indexa (leve), visão pesada só sob demanda num único mini-PC quando a Geração 2 chegar.

---

### 7.1 Primeira peça de G1 já escrita: janela de custódia
`src/visual/custodia.ts` — função pura: transições de um pedido (`pronto_expedicao` → `saiu_entrega`)
+ relógio medido de cada DVR + mapa de câmeras ⇒ janelas de busca **no relógio de cada DVR**, no
formato de busca dos DVRs (`YYYY_MM_DD_HH_MM_SS`), com margem e avisos explícitos:
sem "pronto" ⇒ nenhuma janela; carimbo inferido ⇒ margem ×3; sem saída ⇒ janela aberta com teto de
20 min; relógio nunca medido ⇒ +5 min; medição com mais de 24 h ⇒ +1 min; mapa ausente ⇒ canais vazios
e aviso (não inventa canal); fuso do playback ainda não validado ⇒ aviso sempre presente.
Prova: `demo/custodia_demo.ts` (pedidos **sintéticos**, desvios **reais**), 12 verificações, por exemplo
"pronto 12:30:00 real → DVR-B busca a partir de 12:32:27". Não está ligada a nada: não acessa DVR, não
guarda credencial, não vê imagem. Ligar exige o mapa de câmeras e aprovação.

**[FATO, 22→23/12] A parte que faltava existe:** `clipe_dvr.js` busca o trecho no DVR pela hora real, com o usuário comum. 75 s em 1080p = 19,5 MB em 2,1 s.
Prova com pedidos de verdade, portão B11, noite de 22/12 (sem código, nome ou telefone aqui): 11 registros de saída = 10 pedidos. Sacola clara em **8**,
provável em 1, não vista em 1. O 11º registro era repetido, e foi o vídeo que mostrou. Num pedido 35 min atrasado, a demora foi antes do portão.
Mesas: o mapa foi refeito em 23/12 com a hora de abertura e pagamento de 435 contas (as "9 de 9" de 22/12 não provavam nada, §10.1). `prova_mesa.ps1` monta a tira de um registro em 9 a 28 s.

## 8. Recomendações para substituição de câmeras (Geração 2)

Princípio: **comprar pixel no alvo, não megapixel.** Cada câmera nova tem uma pergunta operacional.
| posição | pergunta que deve responder | recomendação |
|---|---|---|
| Bancada de montagem / fechamento de sacola | "a sacola saiu completa?" | câmera **dedicada, de cima (top-down)**, a ~1–1,5 m, lente fixa estreita, 4–5 MP, luz difusa sobre a bancada; enquadrar só a bancada |
| Retirada dos motoboys | "quem retirou, quando, quantos volumes?" | 1080p em ângulo de porta, altura de ombro-cabeça, contra-luz controlado (WDR real); linha IVS na soleira |
| Caixa / expedição | "o que o caixa registrou bate com o que saiu?" | canal com **POS** do DVR ligado |
| Recebimento | "chegou o que foi pedido, a que horas?" | 1080p cobrindo a doca/porta + linha IVS |

Como as câmeras novas serão HDCVI no mesmo DVR, os limites do §1.3 continuam valendo (4 IVS por DVR,
15 FPS em 1080p com 16 canais). Se a bancada exigir detalhe fino, uma **câmera IP** no modo híbrido
(até 8 IP por DVR, até 6 MP) é o caminho — com IA própria da câmera somando aos 4 slots do DVR.

---

## 9. Ideias que os outros sistemas não entregam (filtradas pelas Leis)

Sobreviveram:
1. **Custódia por pedido** (G1) — já descrita. A mais valiosa e a mais barata.
2. **Ritmo físico da operação** (G1): densidade de presença por câmera ao longo do turno, como *clima*
   (Mapa de Sinais), nunca como foco. Ex.: "retirada parada há 12 min com pedidos prontos" é sinal; quem
   estava lá não é.
3. **Abertura e fechamento** (G1): primeiro e último movimento por área, contra o horário esperado —
   sinal de ambiente, sem nome de pessoa.
4. **POS × vídeo** (G1, se o DVR aceitar a integração do caixa): busca "mostre o vídeo do cupom 1234".
5. **Exemplos de treino autorizados** (G2): trechos escolhidos por um humano como "assim se fecha uma
   sacola" — memória de padrão, nunca de flagrante.

Cortadas: ranking de velocidade por pessoa, alerta automático de "ociosidade", reconhecimento facial,
alerta de "acúmulo de pessoas" na cozinha, qualquer tela de mosaico nova (isso é dashboard).

---

### 9.1 Antirroubo (pedido de César, 22/12) — pesquisa; o que foi ligado está em §9.1.4 e §12

**Com confiança (documento oficial):**
- O MHDX 3116-C classifica pessoa em 16 canais e tem linha/cerca virtual em até 4 canais; as ações de evento
  listadas são gravação, push, e-mail, foto, buzzer, pop-up e alarme sonoro (datasheet Intelbras, fev/2026, pág. 3).
  O datasheet não lista entrada nem saída física de alarme.
- O MHDX 3116-C está no guia de compatibilidade das centrais AMT 8000 LITE, AMT 8000 PRO, AMT 1000 Smart e
  AMT 2018 E Smart: linha/cerca virtual do **próprio gravador** pode acionar a central (guia Intelbras 03.26, pág. 6).
  Funcionamento depende de versão de firmware e configuração.

**Hipótese:** as câmeras atuais bastam para a cerca virtual com a loja vazia e escura. Não testado.

**Falta validar:** firmware dos DVRs e regra por horário (exige acesso ao gravador); quais câmeras mostram portas,
estoque, caixa e o próprio gravador (mapa de câmeras); horário real de fechamento e de limpeza.

**Risco:** (1) alarme que grita à toa é desligado pela equipe; (2) o Lucas-PC não pode ser peça da proteção: em
22/12 ele caiu às 10:46 e só voltou às 14:32 (Kernel-Power 41; causa medida em 23/12: **falta de energia**, §9.1.6);
(3) quem leva o gravador leva a prova.

**Ordem proposta:** A) aviso de pessoa no celular, fora do horário, em até 4 câmeras de acesso por gravador;
B) central AMT 8000 PRO com sensor nas portas, sirene e nobreak, ligada ao gravador; C) perda interna por
**processo** (contagem de itens caros e janela de vídeo do evento), nunca por câmera que "acusa" alguém.

**Não fazer:** IA que "detecta furto" pelo gesto e reconhecimento facial — imagem insuficiente, falso positivo
sobre a própria equipe, e a Lei contra vigilância/punição. *(23/12: César pediu o gesto na área do sushi. Testado com vídeo real; o resultado confirma. §9.1.7.)*

#### 9.1.1 Autorizado por César em 22/12: usuário nos dois DVRs + antirroubo + "tudo que for relevante"
Pedido dele: ter **noção** do que acontece; nem tudo vira advertência.

| sinal | de onde vem | para quê | estado |
|---|---|---|---|
| Pessoa com a loja vazia | IA do próprio DVR (linha/cerca), aviso no celular | antirroubo | falta mapa de câmeras + horário vazio |
| Câmera tapada, sem sinal, HD com falha | evento do próprio DVR | a proteção parou e ninguém viu | falta ler o que o firmware oferece |
| Entrada na peixaria (com o vídeo) | B16 lida direto do DVR | higiene, conferência humana | 2 casos conferidos; sem leitura direta ainda |
| Acesso a estoque/caixa por horário | DVR, contagem por faixa de hora | clima, não acusação | falta saber quais câmeras mostram |
| Saco parado no balcão | mosaico hoje, DVR depois | custódia do pedido | gêmeo G1 existente |

- **Fora do horário** pode chamar no celular (raro, acionável). **No horário** é registro consultável, por local e hora, **nunca por nome**.
- **[FATO]** portas 80, 554 e 37777 abertas nos dois DVRs na rede interna; `snapshot.cgi` e `magicBox.cgi` respondem 401 Digest, ou seja, existe
  leitura por HTTP com usuário. **[UNKNOWN]** permissões, taxa de fotos e lista de eventos com usuário comum.
- `guardar_usuario_dvr.ps1`: senha digitada numa janela do Windows, cifrada (DPAPI), 1 tentativa por DVR, recusa admin.
  `sondar_dvr.ps1`: só leitura; mede firmware, relógio, tempo de foto por canal e regras de IA existentes; descarta as imagens.
  Nenhum dos dois rodou com usuário real ainda.
- Tira a dependência do monitor e do SIM Next, **não** a do Lucas-PC. O alerta de roubo fica no DVR, que grava sem o PC.

#### 9.1.2 Mapa de câmeras e "loja vazia" (22/12 17:40)
**Mapa lido nas imagens [FATO do que aparece; o nome do lugar é INFERÊNCIA até César corrigir].** Imagens usadas: mosaico das 16:30 e 2 fotos do app
enviadas por César em 20/12; cópias temporárias apagadas.

| DVR-A (.52) | mostra | DVR-B (.60) | mostra |
|---|---|---|---|
| 1 | corredor dos armários, mochilas de entrega | 1 | **preta** |
| 2 | lavagem | 2 | **só planta/fachada: câmera mal aproveitada** |
| 3 | preparo | 3 | salão da frente, porta de vidro |
| 4 | estoque de caixas, portão metálico escuro | 4 | salão |
| 5 | **preta** | 5 | sushibar |
| 6 | corredor com bancada | 6 | salão |
| 7 | cozinha quente | 7 | calçada |
| 8, 9 | **pretas** | 8 | área externa/pátio com vidro |
| 10–16 | não vistas (2ª página do app) | 9 | bar |
| | | 10 | caixa |
| | | 11 | grade/portão; **câmera dos motoboys [FATO, César 22/12]**, usada no caixa por RTSP |
| | | 12, 14 | balcões de montagem/expedição |
| | | 13 | cozinha |
| | | 15 | **preta** |
| | | 16 | corredor da peixaria |

Nenhuma imagem vista mostra os próprios DVRs. **Escolha para antirroubo (até 4 por DVR):** A: 4, 1, 7, 6. B: 11, 3, 10, 8. Calçada (B7) fica fora:
pedestre dispararia a noite toda. B3 e B8 têm vidro: reflexo e farol são risco de alarme falso, testar.

**Loja vazia [FATO medido, `loja_vazia.js`, 5 câmeras internas: A1, A2, A6, B14, B16; salão e caixa NÃO medidos]:**

| noite | último movimento | primeiro movimento |
|---|---|---|
| 20→21/12 | 00:23 | 05:46 (10 s no corredor A1, depois 80 min parado); contínuo desde 07:07 |
| 21→22/12 | 00:27 | 06:04 |

Movimento entre os extremos: zero minutos ativos. Bate com César ("fecha 23h–00:40, abre 06–08h, varia"). São só 2 noites.
**[UNKNOWN]** o que foi 05:46:52 de 21/12 (A1, até 21,6% da imagem, claridade subiu de 91 para 113): pessoa, luz ou outra coisa. Ver na gravação.

**Regra em duas camadas:**
1. **DVR sozinho (funciona sem o Lucas-PC):** pessoa nas câmeras escolhidas entre **01:00 e 05:30**, todo dia → push no aplicativo.
2. **Lucas-PC (acompanha o último a sair):** 20 min sem movimento interno depois das 22:30 = "fechou às HH:MM"; primeiro movimento depois das 05:30 =
   "abriu às HH:MM", informativo. Falta escolher o canal de envio; ainda não construído.
Limite: entre 05:30 e 08:00 o sistema não distingue quem abre de quem invade.

**Decisões de César (22/12):** avisos só para ele; sem sirene. O número dele não fica no repositório. O push do DVR vai para o aplicativo, não para um número.
Criar a regra no DVR exige administrador; o usuário `visualiza` não configura.

#### 9.1.3 Leitura direta dos dois DVRs (22/12 19:10–19:25) — só leitura, nada alterado
Contas de administrador fornecidas por César só para esta leitura; **não** ficam em arquivo nem em integração.

| Item | DVR-A (.52) | DVR-B (.60) |
|---|---|---|
| Firmware (build) | 2023-01-30 | 2025-12-25 |
| Relógio contra o Lucas-PC | +8 s | **+3 min 27 s** |
| Acerto automático de hora (NTP) | **desligado** | **desligado** |
| HD | 2 TB, estado normal | 2 TB, estado normal |
| **Gravação mais antiga** | 13/11 (**39 dias**) | 13/12 21:30 (**9 dias**) |
| Contínua | 07:31–23:00 | 10:01–15:00 e 18:01–23:00 (canais 1 e 7: 24 h) |
| Fora disso | só movimento | só movimento |
| **Detecção de pessoa (SMD)** | **existe, desligada em 16/16** | **existe, desligada em 16/16** |
| Regras de linha/cerca | 0 ligadas | 0 ligadas |
| Câmera tampada, sem sinal, falha de HD | detecta e só registra no log | idem |
| E-mail de alerta | desligado | desligado |
| Nuvem Intelbras (P2P, usada pelo app) | ligada | ligada |
| UPnP, DDNS, SSH | desligados | desligados |
| Reinício automático | 1x por semana, 02:00 | 1x por semana, 02:00 |

- **[FATO] Eventos ao vivo:** `eventManager attach` respondeu nos dois; em 18 s, 5 eventos de movimento no A e 2 no B. O Lucas-PC pode reagir ao DVR
  **sem tela, sem monitor e sem processar vídeo**. Com SMD ligado, a mesma via traria `SmartMotionHuman` [A VALIDAR].
- **[FATO]** O canal 2 do B (planta) disparou movimento e parou no intervalo. **[HIPÓTESE]** vento nas folhas gasta gravação.
- **[FATO] Stream extra** 704x480 a 160 kbps (baixo para essa resolução); B10 (caixa) está a **2048 kbps**, 12x os outros. **[HIPÓTESE]** pesa no mosaico.
- **[INFERÊNCIA] 9 dias no B:** soma dos limites de bitrate 24,6 Mbps contra 9,2 Mbps no A, com o mesmo HD. Cortar só as câmeras inúteis ganha pouco;
  o que resolve é HD maior ou menos bitrate (perde detalhe).
- **[FATO] Segurança:** o Lucas-PC entra nos dois DVRs com conta do grupo administrador. O usuário `caixa` está correto: vê 1 câmera, não revê gravação.
- **[FATO] Mosaico:** voltou às 21 câmeras às 19:22, com 1 monitor ativo. Reforça que o cinza da tarde era o monitor desligado; uma ocorrência só.
- **[ERRO MEU]** A 1ª versão do leitor reaproveitou a autorização e levou ~18 recusas por DVR; o limite deles é 5 (bloqueio de 30 min). Não houve
  bloqueio: a leitura seguinte entrou. Agora pede autorização nova a cada leitura e para na 1ª recusa.
- **[UNKNOWN]** se o aviso no celular está configurado (nome da configuração não aceito); se linha/cerca funciona junto com SMD; se um usuário
  comum recebe eventos.

#### 9.1.4 Ajustes nos DVRs, com autorização de César (22/12 21:14–21:30)
Pedido: "deixe as configurações da melhor forma possível, inclusive das câmeras". Cada mudança grava a volta (`backup_inicial/volta_*.json`) e é relida.

| Mudança | Situação |
|---|---|
| **Detecção de pessoa** em 18 câmeras internas (A: 1,2,3,4,6,7; B: 3–6,8–14,16) | **aplicada** e conferida (12/12 e 24 chaves + canal 2 desligado) |
| Usuário comum `visualiza` no DVR-B: vê, revê, **recusado ao tentar mudar** (403) | **criado**; senha aleatória só no cofre cifrado do Lucas-PC |
| Usuário `visualiza` no DVR-A | **criado** às 21:35 na sessão que César abriu no navegador; vê e revê 16 canais, nenhum outro direito, 403 ao tentar mudar |
| Vigia `guarda_dvr.js` (A e B, com `visualiza`): registra pessoa, câmera tampada/sem sinal, falha de HD, fechou/abriu | **rodando**; desde 22/12 22:01 avisa no celular só um caso, pessoa com a loja vazia, em texto (§4). O resto fica só no registro |
| Qualidade, nomes das câmeras e relógio (`pacote_madrugada.ps1`) | **aplicado** em 23/12, 02:39–02:57, loja vazia: ver §9.1.5 |

- **[FATO]** No B, `SmartMotionHuman` chegou de 8 câmeras em ~5 min (4, 6, 10, 11, 12, 13, 14, 16); o **aviso** de movimento comum continua chegando com a detecção ligada (canais 2, 11, 13, 14, 16). A **gravação** não: ver logo abaixo.
- **[CORREÇÃO]** Registrei antes que o A não apontava pessoas e supus reinício ou firmware. **Errado:** às 21:37 ele apontou pessoa em A1 e A4; antes, o
  intervalo escutado era curto. `visualiza` e a conta de administrador receberam eventos idênticos na mesma janela de 45 s.
- **[FATO]** No B o `visualiza` ainda tem `AuthManuCtr` (Controlar DVR): o DVR respondeu OK à retirada, mas a releitura mostra que não saiu.
- **[FATO]** O vigia cobre os dois DVRs desde 21:38. Em 16 min de pico (A só no último minuto): 126 inícios de "pessoa". Aviso no celular sem filtro de horário é inviável.
- **[FATO]** Nos 6 canais consultados (A1, A4, A7, B3, B10, B11) o DVR só declara `SmartMotion`: sem linha nem cerca virtual. As chaves de `SmartMotionDetect`
  não têm horário. Logo, o aviso só de madrugada tem de sair do vigia, não do aplicativo Guardian.
- **[UNKNOWN]** Se o Guardian permite escolher canal ou horário: o manual não pôde ser lido e a busca não mostrou essa opção.
- **[ERRO MEU, 22/12 ~21:30 → 24/12 09:35] A detecção de pessoa tirou gravação do DVR-B.** Fora do horário contínuo, o B passou a gravar só quando **reconhece** pessoa. Escrevi que o movimento comum
  continuava, sem conferir a gravação. No DVR-A nada mudou. A imagem perdida nessas ~36 h não volta.

  | minutos gravados das 06:00 às 10:00 (de 240) | 22/12, antes | 23/12, depois |
  |---|---|---|
  | B12 balcão · B14 sacolas · B8 varanda · B4 salão | 113 · 181 · 178 · 126 | **3 · 13 · 11 · 14** |
  | B3 · B5 · B6 · B9 | 218 · 193 · 108 · 119 | 90 · 108 · 33 · 44 |
  | B10 caixa · B11 motoboys · B13 cozinha · B16 peixaria | 64 · 66 · 215 · 159 | 36 · 28 · 88 · 123 |

  Parte da diferença pode ser do dia. A prova mais forte é a madrugada, com a loja vazia: B8 fazia 230 a 340 gravações por noite e passou a zero.
- **E o gravador não reconhece todo mundo [FATO]:** em 42 imagens de 23/12 (18:01–23:00) com movimento e nenhuma pessoa apontada por ele, vi gente em **pelo menos 18** (bar, caixa, portão, salão).
- **Conserto (24/12 09:28–09:35), sem desligar a detecção, que o aviso de loja vazia usa:** B3, 4, 5, 6, 8, 9, 11, 12, 13 e 14 gravam também a **imagem menor** (704×480, 7 quadros/s, ~193 kbps) 24 h; **B10 caixa** e
  **B16 peixaria** gravam a imagem boa 24 h. Conferido em gravação nova: 7 de 7 minutos nas 12 câmeras, e o vídeo menor baixa e abre.
- **Espaço [ESTIMATIVA]:** ~178 GB por dia no B, contra 205 a 211 GB em 18 e 20/12: guarda ~11 dias, em vez de 9,5. Medir por volta de 06/01. **30/12, 00:00–06:00: 360 de 360 min nas 12 câmeras** [FATO].
- **Câmera 5 (sushi), 01/01/2027:** passou a gravar a imagem boa 24 h, como a 10 e a 16. Antes, fora do horário contínuo só gravava pessoa reconhecida, e o fechamento ficava com buracos na imagem boa. 42 de 42 valores relidos. Volta: `volta_60_20270101T171717.json`.
- **Volta:** `volta_60_20261224T122809`, `T123055`, `T123131`, `T123450` e `T123553.json`. Desligar a imagem menor de novo foi testado na B16. O DVR ignora a segunda tabela do mesmo pedido, então `ajustar_dvr.js` agora manda uma por vez.
- **Para ver essas horas no SIM Next ou no aplicativo:** escolher o stream **extra** na reprodução [A CONFERIR na tela]. O `clipe_dvr.js` já troca sozinho e avisa. `gravacoes_dvr.js` mostra quantos minutos cada câmera gravou.
- **[FATO, 24/12]** O vigia geral caiu das 09:07 às 09:15, com a loja fechada, porque eu li o arquivo dele travando a escrita. Agora a linha espera na memória; testado com o arquivo travado por 21 s, nada se perdeu.
- **[FATO]** Testados e **desfeitos** no canal 2: taxa variável (1867 → 2053 kbps) e compressão inteligente (2034 kbps): nenhum ganho nessa cena.
- **[FATO]** Canais sem câmera ligada: A 5, 8–16; B 1, 15 (sinal UNKNOWN). Não é defeito.
- **[FATO]** A7 (cozinha quente) é câmera 1080p gravando em 720p.
- **Plano de qualidade:** B de 15 para 12 quadros/s com 25% menos taxa (mesmos bits por quadro), caixa intacto (15 qps, 2048 kbps), planta a 512 kbps;
  A com 50% mais taxa e A7 em 1080p. O plano do mosaico (10 qps, 384 kbps) foi testado e **reprovado**: ver §9.1.5.

#### 9.1.5 Pacote da madrugada: qualidade, nomes e relógio (23/12 02:37–02:57, loja vazia)
Cada valor foi relido depois de gravado e tem arquivo de volta em `backup_inicial\`. Desfazer: `node ajustar_dvr.js <ip> desfazer <volta.json>`.

| Gravação | Antes | Agora |
|---|---|---|
| A 1 · 2 · 3 · 6 | 720p, 30 ou 12 quadros/s, 1024 ou 512 kbps | 720p, **15 quadros/s, 768 kbps** |
| A 4 (estoque) | 1080p, 15 quadros/s, 1024 kbps | 1080p, 15 quadros/s, **1536 kbps** |
| A 7 (cozinha quente) | 720p, 12 quadros/s, 512 kbps | **1080p, 15 quadros/s, 1536 kbps** |
| B 6, 7, 8, 9, 11, 13, 14, 16 | 1080p, 15 quadros/s, 2048 kbps | 1080p, 12 quadros/s, 1536 kbps (mesma nitidez por quadro) |
| B 5, 12 | 1080p, 15 quadros/s, 1024 kbps | 1080p, 12 quadros/s, 1024 kbps (mais nitidez por quadro) |
| B 3, 4 (escuras) | 720p, 15 quadros/s, 512 kbps | 720p, 12 quadros/s, 512 kbps |
| B 2 (planta) | 1080p, 15 quadros/s, 2048 kbps | 1080p, 7 quadros/s, 512 kbps |
| **B 10 (caixa)** | 1080p, 15 quadros/s, 2048 kbps | **não mexido** |

- **Dias guardados [ESTIMATIVA pela taxa]:** B de 9 para ~12; A de 39 para ~26. Medir de novo em ~2 semanas.
- **Imagem do mosaico [FATO]:** quanto o SIM Next pesa no Lucas-PC, em % da máquina: antes 38,5 · 10 quadros/s com 384 kbps **52** · 10 com 160 kbps 45 ·
  **7 com 192 kbps 37,6**. Ficou a última: mesma carga de antes, com 20% mais dados por segundo. Mosaico inteiro depois da troca (6/6 e 15/15).
- **Nomes [FATO]:** as 19 câmeras em uso ganharam nome de lugar (Armarios, Lavagem, Peixaria, Motoboys…); a do caixa ficou com o que tinha.
- **Relógio [FATO]:** acerto automático pela internet (`a.ntp.br`, a cada 60 min) nos dois, ligado às **02:42:17**. Antes: A +6,9 s, B **+207,8 s**.
  Depois: os dois a −1 a −2 s do PC. O que foi gravado antes desse minuto continua com a hora errada; `relogio_dvr.json` guarda o desvio antigo e o
  corte de vídeo escolhe sozinho qual usar.
- **[ERRO MEU, 02:37:51, desfeito em ~1 min]** Uma tabela indexada por número devolvia pela posição, e os valores foram parar em câmeras trocadas.
  Percebido na releitura, revertido (29 de 29 no A, conferido contra o backup de 22/12 nos dois), corrigido e agora existe `-Passo plano`, que mostra
  tudo antes de gravar.
- **Conferido em gravação nova [FATO, 23/12 08:05]:** A1, A2 e A3 a 15 quadros/s e ~795 kbps; A7 em 15 quadros/s e 1.583 kbps. Relógio: 1 a 2 s do PC nos dois.
- **[ERRO MEU, achado em 23/12 08:30 conferindo gravação nova]** O gravador tem **três** ajustes por câmera: contínua, por movimento e por alarme. O pacote trocou só
  o da contínua. A gravação por movimento (B fora de 10:01–15:00 e 18:01–23:00; A das 23:00 às 07:31), que é justamente a da **loja vazia**, ficou com os valores
  antigos até 24/12: A2, A3 e A6 em 720p com 30 quadros/s e só 512 kbps; A7 em 720p com 512 kbps; B em 15 quadros/s e 2048 kbps. `pacote_madrugada.ps1` já trata os três.
- **Consertado em 24/12 00:54, com a loja vazia desde 00:42 [FATO]:** 30 de 30 ajustes conferidos no DVR-A e 70 de 70 no DVR-B; volta em `volta_52_20261224T035409.json` e `volta_60_20261224T035413.json`.

  | gravação por movimento | antes | depois |
  |---|---|---|
  | A4 estoque | 1.162 kbps (00:53:48) | **1.758 kbps**, 15 quadros/s (00:54:28) |
  | A2, A3 | 30 quadros/s em só 573 kbps (00:10) | ajustadas para 15 quadros/s e 768 kbps. A3 provada em 24/12 05:28 e 05:31 (886 e 911 kbps); A2 ainda sem movimento para provar |
  | B2 planta | 15 quadros/s, 2.114 kbps (00:52:48) | **7 quadros/s, 518 kbps** (00:54:48) |
  | B16 peixaria | 15 quadros/s, 2.252 kbps (00:24:28) | 12 quadros/s, 1.581 kbps (24/12 09:36), já gravando 24 h |

  Gravação contínua conferida em 23/12 12:30: B9, B14 e B16 a 12 quadros/s e ~1.640 kbps. SIM Next igual (7 e 16 conexões, 37%).

#### 9.1.6 Energia: o que derruba os gravadores e apaga o vigia (medido em 23/12, só leitura)
Fonte: registro interno dos dois DVRs (`registro_dvr.js`), registro do Windows e a própria gravação.

- **[FATO] 22/12 10:46:** os dois gravadores e o Lucas-PC caíram **no mesmo instante**. Quatro câmeras dos dois DVRs ficam sem gravação de 10:46:30 a 10:47:30. Os
  gravadores voltaram em ~1 min 30 s; o computador só às 14:32, **3 h 46 min depois**: ele não liga sozinho quando a luz volta.
- **[FATO] Não foi a única.** Desde 01/09 os dois DVRs têm **11 desligamentos anormais nos mesmos instantes**: 01/09 10:38 · 04/09 17:32 · 13/09 17:52 · 22/09 03:44 ·
  16/10 11:08 · 23/10 05:58 e 06:02 · 05/11 14:34 · 25/11 05:20 · 13/12 14:47 · 22/12 10:46. O A tem mais dois em agosto (07 e 12), antes de o registro do B começar.
  Prova de que são os mesmos instantes: a diferença entre os dois relógios cresce sem saltos (37, 42, 58, 71, 109, 119, 119, 136, 164, 189, 200 s), como só faz um relógio que atrasa aos poucos.
- **[FATO] Duração:** em 8 das 11 a luz voltou em segundos (os gravadores levaram só o tempo de ligar); nas outras 3, ~1 a ~2 min. **Quatro** foram de madrugada, com a loja fechada.
- **[INFERÊNCIA]** Dois gravadores e um computador apagando juntos é falta ou piscada de energia no ponto que os alimenta. **[UNKNOWN]** se vem da rua, do disjuntor ou da tomada.
- **[FATO] O que acontece com a proteção:** com o PC apagado, ninguém vigia a loja vazia nem a porta. Ligado, ele entra sozinho no Windows em 14 a 28 s e os dois vigias voltam em até
  10 min. O que falta é ele **ligar sozinho** quando a luz volta.
- **Conserto, em ordem:** (1) **de graça:** ligar na BIOS da placa a opção de religar quando a energia volta; passo a passo logo abaixo. (2) **Nobreak pequeno** para os dois gravadores, a fonte das câmeras, o
  roteador e o PC: teria coberto **as 11** quedas. O tamanho sai da etiqueta das fontes.
- **Passo a passo da BIOS** (placa MSI G41M-S01, BIOS AMI V26.6 [FATO, lido no Windows]; precisa de uma pessoa no computador, ~5 min, dos quais ~3 sem mosaico):
  1. Reiniciar o Windows e, na primeira tela preta, ir apertando a tecla **Delete** até abrir uma tela azul ou cinza de texto.
  2. Entrar em **Power Management Setup**.
  3. Achar a linha **Restore On AC Power Loss** (pode aparecer como "After Power Loss" ou "AC Power Recovery").
  4. Trocar **Off** por **On**.
  5. Apertar **F10** e confirmar. Quando o Windows abrir, alguém abre o SIM Next e entra; os vigias voltam sozinhos.
  O nome da linha vem do manual de uma placa irmã, a [G41M da mesma marca, pág. 51](https://www.manualsdir.com/manuals/125258/microstar-g41m.html?page=51), que lista Off, On e Last State; a
  [MSI indica o mesmo menu](https://us.msi.com/faq/11250). Li o resumo da busca, não as páginas: **[A CONFERIR]** na tela. Se a linha não aparecer, sair sem salvar (Esc) e me mandar uma foto.
- **[FATO] Reinícios programados:** os **dois** DVRs reiniciam sozinhos toda quinta às 02:00. Não é queda.
- **[FATO] Firmware do DVR-B** foi atualizado em 25/10 às 16:17 (não por mim).
- **Significado dos códigos:** `0x00` normal, `0x01` anormal (energia ou travamento), `0x02` a `0x04` reinício de proteção. Vêm de fontes da Dahua e revendas
  ([Amcrest](https://support.amcrest.com/hc/en-us/articles/360001066531-Reboot-Error-Codes-Explained), [learncctv](https://learncctv.com/?p=6251)), não da Intelbras; a coincidência dos dois
  gravadores com o Kernel-Power do Windows não depende dessa leitura.

#### 9.1.7 Movimentos estranhos na área do sushi (pedido de César, 23/12) — testado com vídeo real
Pedido: perceber quando alguém põe comida no bolso, come escondido ou fica comendo, "principalmente na área do sushi".

**Teste [FATO].** Câmera B5, 7 trechos de 22/12 (15:06, 15:12, 15:30, 17:40, 22:55, 23:02) e 21/12 (22:50), 4,6 min. Um modelo aberto marca 17 pontos do corpo em 4 quadros por segundo e a regra mede a
distância entre o punho e a boca. Rodou só na nuvem desta sessão; nada foi instalado na loja e nenhuma imagem foi para outro serviço.

| regra | alertas em 4,6 min | quantos eram gente comendo |
|---|---|---|
| larga (mão perto do rosto) | 109, ou 24 por minuto | não conferi um a um |
| média (mais perto, 0,25 s) | 22 | **0** (olhei os 22) |
| dura (colada, 0,5 s) | 5 | **0** (olhei os 5) |

- **O que ela confundiu:** a mão do colega do lado passando na frente do rosto, o próprio braço esticado, um dedo levantado, limpar o rosto no punho e até peças na bancada tomadas por gente.
- **E ela perde o que deveria pegar:** nos clientes do balcão, os 2 gestos claros de mão na boca que eu vi só apareceram na regra larga. As duas mais exigentes perderam os dois.
- **Causa:** a câmera olha a linha **pela ponta**. As pessoas ficam uma atrás da outra e a mão de uma cai no rosto da outra. Não é falta de nitidez, é ângulo: com 1 pessoa só na linha dá para ver tudo, do boné ao sapato.
- **Só que quase nunca há 1 pessoa só:** em 48 amostras de 22/12, das 08:00 à meia-noite, isso aconteceu em **1** (e em 1 dos 7 trechos, às 17:40).
- **Custo:** ~0,7 s por quadro em 4 núcleos da nuvem, 2,5 a 3 vezes mais lento que o tempo real. O Lucas-PC não faz.
- Um caso me pareceu verdadeiro à primeira vista (22/12 23:02) e **não era**: era a mão do colega limpando a faca. Com alerta ligado, alguém teria sido chamado por isso.

**O que se sabe fora daqui (li resumos, não os estudos inteiros):** as pesquisas são de loja de varejo e avisam que gestos parecidos geram alarme falso ([RetailS](https://arxiv.org/abs/2603.04723),
[PoseLift](https://arxiv.org/html/2501.06591v1), [gestos parecidos](https://pmc.ncbi.nlm.nih.gov/articles/PMC11864366)). O "mais de 85% relevante" de um fornecedor é
[alegação dele](https://www.aol.com/ai-security-tech-alerts-store-095601029.html). Não achei prova publicada em cozinha de restaurante.

**Veredito:** **não ligar** alarme de gesto com a câmera de hoje. No pico ele apontaria a mão do vizinho várias vezes por minuto, e a pessoa errada pagaria por isso.

**O caminho que funciona, em ordem:**
1. **Medir antes de vigiar.** Pesar 2 ou 3 peixes caros na abertura e no fechamento por 7 dias e comparar com o que foi vendido (o caixa já tem as quantidades; falta a cozinha dizer os gramas por peça).
   Diz **se** falta e **quanto**, sem apontar ninguém. A diferença [pede investigação, não prova furto](https://umbrex.com/resources/frameworks/restaurant-frameworks/actual-versus-theoretical-food-cost-analysis/): pode ser porção maior, perda ou recebimento.
2. **Regra clara para a equipe:** o que pode provar, quando e onde comer. Provar faz parte do trabalho do sushi; a câmera vê "mão na boca", nunca "permissão".
3. **Se a conta mostrar falta:** uma câmera de frente para a linha, do lado do cliente e no alto (há entradas livres no DVR-A: 5 e 8 a 16). Testar 1 dia com câmera emprestada **antes** de comprar.
4. **Só então** decidir sobre IA, para separar momentos que uma pessoa olha depois, em um mini-PC (§7). Nunca aviso na hora.

**Limites que não mudam:** sem nome, sem nota por pessoa, sem acusação automática, equipe avisada, só em área de trabalho, prazo curto para apagar. É ferramenta de segurança da loja e fica **fora** do DeliveryOS (Lei 4).

#### 9.1.8 Câmera 1 do DVR-A, no corredor dos armários — decisão para tomar logo
Se alguém **troca de roupa** ali, a câmera é um risco real. O TST já condenou empresa por câmera em vestiário, mesmo apontada para os armários, a [R$ 15 mil](https://www.correio24horas.com.br/brasil/operador-sera-indenizado-em-r-15-mil-apos-empresa-instalar-cameras-em-vestiario-0526);
em copa ou sala de descanso, [aceitou](https://www.conjur.com.br/?p=894793). Li resumos, não os processos: **vale perguntar a quem cuida do trabalhista.** Se for só passagem, seguir e avisar a equipe. Se for troca de roupa,
virar a câmera para a porta. **[FATO]** Em várias amostras a vista dela está parcialmente tapada por caixas empilhadas, e a da lavagem (A2) por um objeto redondo.

#### 9.1.9 O roteador trocou o endereço do DVR-A e ninguém ficou sabendo (23/12 20:47 → 24/12 00:45)
- **[FATO]** Às 20:47:55 o DVR-A parou de responder em 192.168.0.52. Ele não desligou nem parou de gravar (900 quadros em 60 s nesse minuto; nenhum reinício no registro interno). Estava em **192.168.0.54**, com o
  mesmo MAC anotado em 20/12.
- **[FATO] Causa:** os **dois** gravadores estavam com endereço automático. O roteador deu outro número ao DVR-A. O mosaico e o vigia procuram pelo número antigo.
- **Efeito:** quase 4 h sem ver armários, lavagem, preparo, estoque, corredor e cozinha quente no monitor, e o aviso de loja vazia valendo só pelo DVR-B. O vigia **anotou** a queda e não contou a ninguém, porque
  só tem autorização para um tipo de aviso.
- **Conserto (24/12 00:45, `fixar_endereco_dvr.js`):** endereço fixo nos dois, .52 e .60. O DVR-A voltou em 13 s; mosaico (6 câmeras) e vigia reconectaram sozinhos. Volta: `backup_inicial\rede_54_*.json` e `rede_60_*.json`, ou o modo `automatico`.
- **O que ainda pode dar errado:** o roteador não sabe que os números estão ocupados e pode oferecê-los a um celular. O certo é também **reservar os dois no roteador** (5 min, precisa da senha dele). Se trocarem o
  roteador por um de outra faixa, é preciso voltar para automático antes.
- **Proposta:** segundo tipo de aviso no celular, "câmeras paradas há mais de 10 min". Este caso teria chegado às 20:58. **Falta o ok de César.**

#### 9.1.10 Pequenos furtos e gente comendo escondido (pedido de César, 24/12)
**Onde a câmera serve para ver mão e boca [FATO, por imagem]:** A4 estoque, A6 bancada das sacolas (de lado) e B16 corredor da peixaria. A7 em parte; B9 vê pessoas e bebidas. Não servem: A2, A3, B12 e B14 (vistas de cima), B5 e B13.

| teste | resultado |
|---|---|
| B16, 23/12 inteiro: mão repetida perto da boca | 21 momentos, **nenhum** era alguém comendo escondido; em um, às 18:08, a pessoa bebia algo, à vista |
| A6, 23/12 15:00–18:00 e 22:00–00:20 | 3.776 leituras de mão e rosto, 36 momentos repetidos, todos olhados: trabalho, mão no rosto e gente bebendo à vista. **Nenhum** era alguém comendo escondido. O mais longo (15:21, 1 min) era uma pessoa esperando com a mão no queixo |
| Estoque, 23/12 até 20:47 | 203 visitas, 39 acima de 3 min; nada que sustente suspeita |

- **Limite:** não tenho nenhum caso verdadeiro para medir. "Zero achados" não prova que não acontece, nem que o programa pegaria. Falta um **teste combinado**: uma pessoa come de propósito 5 vezes diante de A4, A6 e B16.
- **Minhas suspeitas rápidas erraram todas** (capacete, mochila com roupa, gesto no balcão). Por isso nada vira aviso sem uma pessoa olhar.
- **Processo:** havia mochila guardada na prateleira do estoque. Bolsa só no armário tira a dúvida sem câmera.
- **O caminho forte é da conta para a câmera [HIPÓTESE até a primeira contagem]:** contar 5 itens de unidade com a loja fechada, duas vezes por semana. O que tinha + o que chegou − o que vendeu = o que devia ter. Só quando faltar, contar todo
  dia para apertar o período e abrir a câmera daquele intervalo. Vendas por dia, 19 a 23/12: Coca Zero lata 63 a 89 · água com gás 38 a 56 · Heineken 0 a 31 · Tatá Chocolate 5 a 13 · sakê 300 ml 0 a 4. Conferir antes os combos com bebida e todos os
  lugares de guarda; quem conta não deve ser do bar. Peixe, por peso, depois.
- **Itens cancelados desde 19/12 [FATO, caixa, só leitura]:** 48 linhas, R$ 2.344. 11 foram nos 10 min antes de pagar (R$ 342), 5 delas sem supervisor, de R$ 10 a R$ 42.
- **A perguntar:** em duas contas que parecem internas, cervejas foram retiradas antes do pagamento: conta 103 em 22/12 (6, R$ 114) e conta 100 de 22 para 23/12 (8, R$ 150). Quase uma de cada marca: pode ser teste ou engano.
  É observação, não acusação.

**Cancelados e tirados da conta, a fundo (pedido de César, 30/12: "investigar a fundo os cancelamentos e descontos").** [`ler_cancelados_caixa.ps1`](../../tools/visual/ler_cancelados_caixa.ps1) lê no caixa, só leitura (282 ms), e mostra só o que vale olhar, com o porquê. Período: 26 a 30/12.

| o que | quantos | leitura |
|---|---|---|
| item **cancelado** (tem hora e motivo) | 22, R$ 936 | 13 marcados: 10 até 10 min antes de pagar, 8 sem supervisor. O maior sem supervisor é de R$ 144; os dos últimos 10 min vão de R$ 10 a R$ 84 |
| item **tirado** da conta (sem hora, sem motivo, sem supervisor) | 76, R$ 6.954 | quase tudo é combo trocado por outro. **É o ponto cego do sistema:** ninguém precisa explicar |

- **Os 13 marcados, um por um (conta de 7 e câmera de 8, 30/12):** nenhum sinal de furto.
  - **5 fecham:** mesa 21, 29/12 (R$ 144: trocaram "1 letra" por "1 letra + 1 número", que está na conta) · mesa 9, 29/12 (hot roll em dobro; um ficou na conta) · mesa 64, 26/12 (mesa recém-sentada, ainda com o cardápio, sem prato) · contas 176 e 170, 26/12 (fecharam no mesmo valor do item cancelado: relançado [INFERÊNCIA]).
  - **8 não dá para provar, R$ 302:** a imagem não lê qual prato é. Cinco têm supervisor (mesas 6, 2, 60, 17 e 51, R$ 252); três não têm (mesa 45 refrigerante R$ 10, mesa 8 doce R$ 30 e café R$ 10).
- **29/12, conta 103 (R$ 26):** um rolo de R$ 52 lançado em dobro, um ficou na conta pela metade do preço; o outro rolo, de R$ 72, saiu [HIPÓTESE: mudou de ideia].
- **28/12, conta 101, 20:56 a 21:00:** sete saquês lançados e tirados (R$ 2.198); a conta fechou em R$ 7. Olhei o caixa e o bar, uma imagem a cada 14 s, nos 5 minutos: trabalho normal, **nenhuma garrafa saindo**. [HIPÓTESE] consulta de preço. Entre uma imagem e outra algo pode escapar. Confere-se contando as garrafas.
- **29/12, mesa 51:** saquê de R$ 170 tirado. Em 4 momentos da mesa só há cerveja, que está na conta. **Fechou.**
- **26/12, mesa 21:** garrafa de R$ 480 e taça tiradas; na mesma conta entrou outra garrafa, de R$ 270. [HIPÓTESE] escolha errada, corrigida.
- **Pedido ao fornecedor do caixa [A CONFERIR]:** exigir motivo e senha para tirar item de R$ 100 ou mais. Vale mais do que câmera.

**Pedido lançado e nunca cobrado (31/12, loja fechada, só leitura).** `conferir_salao.js` comparou 418 contas e 2.763 itens que o leitor do salão viu de 26 a 30/12 com o que foi vendido (em 26/12 o leitor só viu parte do dia). Tudo bate, menos 9 linhas:

| conta | quando | o que | situação às 00:37 de 31/12 |
|---|---|---|---|
| 100 | aberta 28/12 19:48, pedido 20:11 | 3 combinados tradicionais de 2 pessoas, 3 de 1 pessoa e 1 temaki, **R$ 1.020** | **aberta, sem cobrança** |
| 102 | 30/12 21:12 | lamen e Coca, R$ 68 | aberta, sem cobrança |
| 200 | 30/12 18:51 | temaki, R$ 30 | aberta, sem cobrança |
| mesa 8 | 29/12 13:17 | café, R$ 10 | a conta sumiu sem venda [HIPÓTESE: é o café cancelado sem supervisor da lista acima] |

- **[FATO]** São as únicas contas de mesa do banco com item e sem venda. Contas 100 para cima não têm mesa física. A conta 100 não foi cobrada em outra: nenhuma venda depois das 19:45 de 28/12 tem esses itens nessa quantidade; a mais parecida, mesa 60 (R$ 1.110), tem outros pratos e outros horários.
- **[NÃO SEI]** Se a comida saiu. No caixa, às 20:11, havia uma pessoa da equipe com papéis no balcão; a imagem não mostra o que foi digitado. Na bancada das sacolas (20:30 a 20:34) há muitos pedidos juntos e não dá para dizer qual é qual.
- **[RESPOSTA DE CÉSAR, 31/12]** Conta 100: **encomenda**, aberta porque falta lançar a bebida. Contas 102 e 200: **funcionário**. Nenhuma suspeita. Falta só fechar as três no caixa; enquanto abertas, continuam na lista.
- **Lição:** conta aberta sem cobrança tem explicação normal (encomenda, funcionário). A lista serve para não esquecer de cobrar, não para apontar culpado.
- **Virou regra:** `ler_cancelados_caixa.ps1` agora lista como `SEM COBRAR` toda conta de mesa com item, aberta há mais de 3 h e sem venda (consulta testada no caixa: 183 ms, as 3 contas acima). Entra na conferência de segunda e quinta.

**Item levado à mesa sem lançar.** Testei comparar o que está na mesa com a conta em 4 contas do balcão do sushi, 29/12: nas 2 mais perto da câmera (51 e 52) as bebidas bateram com a conta; nas outras 2 (mesa 55, no fundo) **não dá para contar copo**.
Serve para conferir um caso, não para vigiar o salão. Quem aponta o caso é a contagem das unidades.

**Método completo (01/01/2027).** `ler_contas_caixa.ps1` lista as contas do dia e `mesas_do_dia.ps1` mostra todas as mesas a cada 15 minutos. Procura-se mesa ocupada sem conta, bebida na mesa e fora da conta, e pagamento lançado de um jeito fora do comum. Limites: é amostra; prato servido e retirado entre duas fotos não aparece; comida não dá para contar com segurança. O resultado de cada dia fica só no boletim particular.

**O que já foi testado lá fora, e o que muda aqui (31/12).** Busca própria e uma segunda pesquisa trazida por César, conferidas uma contra a outra.

| achado | conferido? | o que quer dizer para a loja |
|---|---|---|
| IA de postura corporal em furto real: AUC-ROC 63 (RetailS), 67,5 e 69,2 (PoseLift); encenado, 88 [arXiv 2603.04723, 2501.06591, 2504.19970] | sim, por trechos dos estudos (não li os textos inteiros) | acerta no teatro e perde na vida real. Postura sozinha não serve de prova |
| `ennap3a/retail-theft-detection`: 365 vídeos, acha 81%, alarme falso em 35% dos normais; todos os direitos reservados | sim, lido no projeto | não copiar |
| Programa que cruza dados do caixa em 392 restaurantes: furto identificável −22%, receita +7% [Pierce, Snow e McAfee, 2015] | sim | é dado de **caixa**, não câmera: é a linha das conferências de segunda e quinta |
| Farmácia: conferir **toda** unidade reduz 93% a 96% do erro-alvo; conferir só parte, cerca de 60% [Poon, 2006] | sim | contagem pela metade vale pouco: poucos itens, sempre todos |

- **Teste às cegas, 8 vídeos públicos feitos por computador, 1 quadro a cada 3 s:** leitura de cena (sem cálculo de postura) acertou 8 de 8. Vídeos fáceis: mostra que poucos quadros bastam para ler a cena, não que o método pega furto real.
- **Mesma leitura no estoque, 30/12 08:23, 2,5 min numa imagem:** dá para ver quem entra e volume grande carregado (era recebimento de mercadoria). **Não** dá para ver objeto pequeno indo ao bolso nesse tamanho.
- **Contar prato saindo pela câmera, 29/12 20:30, 2 min:** B12 mostra uma bancada quase vazia e B13 o preparo. **Nenhuma mostra a passagem para o salão.** O volume seria contável: 124 linhas de item lançadas das 19:55 às 20:50.
- **Conclusão [INFERÊNCIA]:** o furo sem lançamento está no que sai **sem comanda impressa**. Se cozinha e sushi só produzem com comanda, sobra bebida, saquê e sobremesa. **Resposta de César, 31/12:** a comanda sempre existe, mas **sobremesa pode sair só de boca**.
- **Sobremesa vendida, 26 a 30/12 [FATO, caixa, só leitura]:** em mesa, 80 unidades em 371 contas; por dia 24, 10, 20, 18 e 8. Mochi: 39 em mesa e 20 sem mesa (entrega ou balcão, sem sabor no nome). Tatá Chocolate: 29 em mesa (7, 7, 9, 5 e 1) e 4 sem mesa. Sorvete: 12 em mesa. Cookie: 6 sem mesa.
  A variação entre dias **não** é indício de nada sozinha: só a contagem física diz se falta.
- **Primeira contagem:** mochi (todos os sabores somados) e Tatá Chocolate. O que tinha + o que chegou − o que vendeu = o que devia ter. Separar o que foi comido pela equipe com autorização, quebrou ou foi cortesia.
- **Não fazer agora:** registrar à mão cada prato no passe (pede trabalho no pico) e comprar computador antes do teste combinado.
- **Próximo passo:** trocar o cálculo pesado de A4 e A6 por folhas de cena, sem cálculo no computador da loja, para cobrir mais minutos por noite. Medir antes de instalar.

**Peixe, sushi e fechamento (31/12), pedido de César no lugar da sobremesa.** Regra dita por ele: **sobra vai para o lixo**; a equipe sai pelo corredor; a planilha de sobras existe, mas não há acesso a ela aqui.
- **Folha de cena** (1 quadro a cada 20 s, 16 min por imagem, sem cálculo de postura), sushi em 30/12: 23:48–23:52, peças de peixe arrumadas em caixa de metal com tampa; 23:56, caixas de metal levadas pelo lado do salão: visto de novo com 1 quadro a cada 4 s, a que mostra o fundo está **vazia** e a pessoa as empilha com as tampas. **Parece louça da limpeza [INFERÊNCIA]; nada suspeito.** Corredor da peixaria, 23:42–23:57: ninguém com recipiente ou sacola nos quadros vistos, mas a passagem dura ~5 s e a folha tinha 1 quadro a cada 20 s, então não prova ausência.
- **O que ensina:** folha rala acha onde olhar; a conclusão só sai na segunda olhada, com quadros próximos. Sem ela, isto teria virado suspeita falsa.
- **Peso no Lucas-PC [FATO, amostra de 6 s às 06:05]:** programa das câmeras 45% do processador, proteção de banco 28% (não mexer), 268 MB livres.
- **Peneira em `quem_entrou.js`: rende pouco [FATO].** Na noite de 30/12 (16.050 quadros, 168 entradas), o corte de 6% com folga 10/6 ainda calcula 90% dos quadros; o melhor que não põe nenhuma entrada em risco (12%, folga 8/4) calcula 76%. Acima disso perde entrada (20%: 6 de 168). Supus que a maioria dos quadros era sem ninguém na porta: **errado**. Segue desligada; a medida é de movimento, não uma segunda conta completa.
- **Sem o Lucas-PC:** os gravadores têm e-mail com anexo e chave por câmera, hoje desligados [FATO, configuração lida em 22/12]. César autorizou em 31/12, das 23:00 à 01:00. **Não foi ligado:** nesse gravador o e-mail não tem horário próprio, usa o mesmo `TimeSection` do evento de movimento, que também comanda a gravação e o aviso de pessoa. Limitar o e-mail cortaria gravação; ligar 24 h mandaria fotos fora do autorizado. Nada foi mudado nos gravadores.
- **O caminho leve que funciona: foto pronta (`snapshot.cgi`) [FATO].** No gravador B, com o usuário comum: 1 s e 26 a 58 KB por foto, ~50 ms de processador. No A o usuário comum não tem essa permissão (403). `fotos_fechamento.js/.ps1` fotografa corredor da peixaria (B16), portão (B11), sushi (B5) e cozinha (B13), e monta as folhas. Ainda usa o Lucas-PC como ponte, mas sem baixar nem abrir vídeo.
- **Saída, 31/12, visto a cada 6 s:** no portão, entre 00:24 e 00:28, três pessoas, duas com bolsa ou sacola de tamanho comum. **A câmera não mostra o que há dentro**: isso não se resolve com câmera. No sushi, das 23:58 às 00:28, só limpeza.
- **Teste das fotos leves (31/12, 3 min, loja vazia):** 108 fotos, 0 falhas, 812 ms por foto, 1,5 s de processador na coleta. Corredor: 44 fotos viraram 1 na folha. Tarefa `TATA fechamento` criada, primeira noite 31/12. **Ainda não provado com a loja cheia.**
- **Primeira noite automática da peixaria (30/12):** 420 passagens, 168 entradas: 149 marcadas sem japona, 4 com, 15 sem ver a roupa. Conferidas a olho: **139 de 149 valem (93%)**; 10 saíram (8 em que a entrada não fica provada, 2 pela roupa, uma delas com casaco azul de capuz, provável japona). Por isso a folha continua sendo conferida antes de ir ao Drive. A conta levou até 07:01 e os momentos suspeitos ficaram sem vez: agora eles rodam primeiro.

**Momentos suspeitos, toda noite (30/12).** `momentos_suspeitos.ps1` lê, com a loja fechada, uma **amostra** das horas em que o gravador viu gente em A4 (estoque) e A6 (bancada das sacolas), em pedaços de 4 min espalhados pelo dia (o computador não dá conta de ver tudo até a abertura; quanto foi visto fica no registro), e separa até 24 momentos por câmera: mão repetida na boca e mão que sai da prateleira e vai ao quadril.
A folha **não** vai sozinha para a pasta nem para o Drive: é conferida de manhã, e só entra o que se sustenta na imagem. Sem nome e sem acusação. No teste de 23/12, 36 momentos assim eram todos trabalho normal: o programa encurta o que olhar, não descobre culpado.

#### 9.1.11 Pasta de ocorrências do mês (pedido de César, 24/12)
Pedido: fotos de qualquer ocorrência guardadas sozinhas. Ofereci uma página privada na internet; César preferiu **mais simples: por mês, no próprio computador**.
- **Onde:** `C:\TATA_Visual\ocorrencias\2026-12\`, com as fotos e `RESUMO_2026-12.txt`. Guarda 3 meses fechados mais o atual.
- **Entra:** pessoa com a loja vazia (6 momentos da gravação), folha de quem entrou **sem japona** na peixaria (só entrada provada, §3.6), câmera sem sinal, HD, gravador fora por 10 min, vigia parado por 30 min, e o desconto que não fechou, posto na conferência de segunda e quinta.
- **Não entra sozinho:** comer escondido e furto (§9.1.10); só o que uma pessoa conferiu.
- **Estado:** instalada em 30/12 (tarefa 'TATA ocorrencias', todo dia 01:10 desde 30/12; roda ao ligar se o computador estava desligado). Provada com imagem real: a foto de 24/12 01:51 saiu da gravação e mostra o inseto. Câmera que cai várias vezes vira uma linha só, e linha corrigida por pessoa não é desfeita.
- **Cópia no Google Drive (pedido de César, 30/12: ver sem depender do computador):** pasta privada `TATÁ Câmeras - ocorrências (não compartilhar)`, uma subpasta por mês, só o dono tem acesso [FATO, permissões lidas]. Tarefa agendada "Copiar ocorrências para o Drive", todo dia 08:13: leva o que for novo e confere cada foto por hash na vinda e por tamanho no Drive.
  Nada foi instalado na loja e a conta de César **não** fica aberta lá. Para parar: desligar a tarefa agendada.
- **Limite:** o que já está no Drive abre com a loja desligada. Foto nova só sobe com o Lucas-PC ligado e o Desktop Commander aberto; se falhar um dia, sobe no seguinte.
- **Do que a rotina diária ainda depende (01/01/2027):** as folhas do sushi e das mesas passaram a sair sozinhas na madrugada, dentro da tarefa 'TATA ocorrencias'. Continua precisando de: (1) o Lucas-PC ligado e com o usuário do Windows aberto, porque as tarefas rodam na sessão dele; (2) o Desktop Commander aberto: desde 01/01 a tarefa 'TATA acesso remoto' o reabre, autorizada por César [FATO: aberto pela tarefa, entrou no ar sozinho em cerca de 20 s, escondido e sem login; abriu em duplicata porque a janela original foi aberta como administrador e a tarefa comum não lê o nome dela, corrigido em 02/01. **Ainda não provado** depois de reiniciar o computador]; (3) a leitura das imagens de manhã, feita fora da loja. Falhou um dia, recupera no seguinte enquanto houver gravação.
- **Prazo no Drive:** não há apagamento automático. São fotos de equipe e de cliente: César decide por quanto tempo guardar.

## 10. Experimentos

### 10.1 Tabela

| experimento | resultado | classe |
|---|---|---|
| Rede até os DVRs | perfeita nos dois | provado |
| Causa das quedas do DVR-B | 9 quedas em 20/12, **zero** nas 65 h depois de fixar o mosaico na imagem leve | provado o efeito; a causa segue inferência |
| Decodificação pela placa de vídeo no SIM Next | sem ganho de processamento; desfeita em 22/12 | encerrado |
| Quanto a imagem do mosaico pesa no Lucas-PC | 38,5% → 52% com 10 quadros/s e 384 kbps; 45% com 160 kbps; **37,6%** com 7 e 192 kbps | provado; ficou a última |
| Ler a tela para detectar gente (rodadas 4 a 9) | medida errada quando alguém troca a ordem das câmeras | **reprovado e aposentado** |
| Detecção de pessoa do próprio DVR | 13 de 14 passagens na B16; 1 falso alarme, por inseto, em 24/12 01:51. Perde gente no salão, no bar e no caixa: em 42 imagens sem aviso, havia gente em pelo menos 18 | serve para a loja vazia; **não serve** para decidir o que gravar (§9.1.4) |
| "Câmera tampada" do DVR como alarme | 41 disparos na noite com a luz apagada | **reprovado**; só registro |
| Vídeo pela hora e pelo lugar, sem tela | 75 s em 2,1 s; o momento certo em 8 de 10 saídas, provável em 1 | provado (§7.1) |
| Mesa aberta no sistema × gente na imagem | as "9 de 9" de 22/12 **não provavam nada**: casa cheia, e o mapa da câmera 6 estava trocado. Refeito em 23/12 com a hora de abertura e pagamento de 435 contas | provado (`Registro_Com_Prova.md` §2.2) |
| Porta da peixaria pela gravação | teste cego no almoço de 22/12: 208 usos, 24 sorteados, **24 verdadeiros**; 3 de 3 em 9 min de imagem corrida | provado (§3.6); o lado "saiu?" é palpite |
| Referência da porta quando só a lâmpada da frente fica acesa | a guardada de manhã envelheceu: 8 registros falsos em 23/12 depois do meio-dia. Reaprender quando a luz troca com a porta parada tirou os 8 e não mudou nada em 4 amostras (307→299, 208=208, 24=24, 13=13) | provado; em uso |
| Registro interno dos DVRs × Windows | 11 quedas de energia nos dois gravadores desde 01/09 | provado (§9.1.6) |
| Saber se quem abre a porta para fora está saindo ou puxando para entrar | medida da imagem 1 s antes não separa os dois casos | **reprovado**; o rótulo leva interrogação |
| Medir todas as saídas de um jantar depois do fechamento | possível: o DeliveryOS guarda um diário por minuto de cada pedido (antes eu tinha olhado só a tela, onde a hora some) | `ler_delivery_caixa.ps1`; a câmera confirma |
| Taxa variável e compressão inteligente na gravação | nenhum ganho nessas cenas | desfeito |
| Desconto e cortesia × câmera | 34 linhas em mesa física, 18 a 23/12, R$ 3.540,33: gente na mesa em **32**; 2 foram só lançamento (R$ 58,98) | provado (`Registro_Com_Prova.md` §2.1) |
| Item do leitor do salão × vendido | 525 contas, 3.567 itens, **zero** sumidos; não vê o que nunca foi digitado | provado |
| Gesto de comer na área do sushi | 22 alertas da regra média e 5 da dura em 4,6 min, **nenhum** era comida; os 2 gestos reais de cliente escaparam delas | **reprovado** com a câmera de hoje (§9.1.7) |
| Com ou sem japona, pela cor | 8 de 8 com japona certas em 23/12; 80 de 384 não lidas | provado em **um** dia, o mesmo do ajuste (§3.6) |
| Mão na boca no corredor da peixaria e na bancada das sacolas | 21 e 36 momentos, nenhum confirmado | sem caso real para medir (§9.1.10) |
| Tempo de porta aberta da peixaria | 672 usos em 23/12, 3 acima de 3 min, um de ~31 min | provado (§3.6) |

### 10.2 Câmera 6 (Salão 2) perdendo a imagem
- **[FATO]** Em **9 de 64** amostras de 15 a 22/12 a imagem veio cinza e deslocada (4 em 16/12, 4 em 18/12, 1 em 22/12). As outras 19 câmeras: 6 de 6 boas cada uma.
- **[FATO]** O próprio gravador registrou perda de sinal só nela em 18/12 11:47:49 (7 s) e 23/12 11:03:45 (5 s). O vigia viu a segunda no mesmo segundo.
- **[HIPÓTESE]** Mau contato no cabo ou no conector daquela câmera. **Conserto:** o técnico refaz o conector nas duas pontas e troca o adaptador (balun). Barato, e é a câmera que vê 11 mesas, 4 delas só ela (20 a 23).

**O registro também conta a história das outras [FATO]:** perdas de sinal de uma câmera só, fora dos reinícios (DVR-B desde 01/11, DVR-A desde 01/10, até 23/12).

| câmera | perdas | o que aconteceu |
|---|---|---|
| **B1** | 25, de 18/11 a 09/12 | apagou de vez em **09/12 às 14:36** e nunca voltou. Na mesma tarde a B2 ficou 17 min fora e teve a imagem reconfigurada, e a B13 e o DVR-A também piscaram: parece visita de técnico [INFERÊNCIA]. **Pergunta para César: era para tirar?** |
| **A4 Estoque** | 15, de 09/12 a 16/12 03:13 | nenhuma depois. Ficar de olho: é a do portão |
| A1 Armários | 12, de 20/10 a 11/12 | nenhuma depois |
| A6 Bancada | 2 | 6 h 25 min fora em 03/11 |
| A7 Cozinha quente | 5, em novembro | nenhuma depois |
| B11 e B13 | 1 e 2 | 26 s em 11/12; 51 s e 131 s em 09/12, na tarde da visita |

A **B3** aparece no registro como "sem sinal" de 15/12 04:33 a 22/12, mas é falha do registro: começou numa queda de energia (o DVR-B religou às 04:37) e o fim nunca foi anotado. **[FATO]** Pedi 4 s de gravação dela em
16, 19 e 21/12 e vieram 60 quadros inteiros em cada um.

### 10.3 Erros meus, registrados para não repetir
- **PowerShell não separa maiúscula de minúscula:** `$T` apagava `$t` em `quem_entrou.ps1` (e `$S`/`$s` em um teste de 30/12). Nome de variável novo tem de ser diferente também em minúscula.
- **Detecção de pessoa ligada sem conferir a gravação:** o DVR-B ficou ~36 h sem gravar movimento de quem ele não reconhecia (§9.1.4). Daqui em diante, mudança em gravador só fecha depois de comparar **minutos gravados** antes e depois.
- **Derrubei o vigia geral por 8 min** ao ler o arquivo dele (24/12 09:07). E o aviso de 01:51 foi um inseto: um sinal isolado não basta.
- **Mapa da câmera 6 trocado:** 8 a 11 no lugar de 20 a 24. O exemplo mandado a César em 23/12 cedo mostrava as mesas 11 e 10, não a 24. Só apareceu com a casa vazia, comparando com a hora do pagamento.
- **"Pode ser de verdade" dito cedo demais** sobre um gesto no sushi (22/12 23:02). Quadro a quadro, era a mão do colega. Corrigido na mesma conversa.
- **"O vigia cobre os dois gravadores" sem conferir se ele estava ouvindo os dois:** o DVR-A ficou quase 4 h mudo e eu só vi ao ler o registro no fim (§9.1.9).
- **Porta errada da peixaria:** a regra antiga contava quem chegava ao **fim** do corredor. De 38 clipes automáticos, 32 eram gente andando no corredor, 4 eram
  de outra câmera e só 2 eram entrada de verdade. César corrigiu; a porta é a da esquerda, ao lado da japona. Os 2 vídeos enviados a ele em 22/12 estavam certos.
- **Valores trocados entre câmeras** ao aplicar a qualidade (23/12 02:37), desfeito em ~1 min (§9.1.5).
- **Qualidade aplicada só na gravação contínua**; a de movimento, que cobre a loja vazia, ficou para trás. Só apareceu ao conferir uma gravação nova (§9.1.5).
- **Bloco lido pela metade, calado:** com o computador cheio (meus próprios testes mais alguém trabalhando nele, 23/12 08:33), o leitor da porta desistia depois de
  6 s sem quadro novo e guardava 6 de 60 quadros como se fosse o bloco inteiro. Achei comparando os buracos das medidas com a gravação. Agora confere a contagem,
  repete até vir inteiro e, se não vier, escreve no registro que ficou incompleto.
- **"Zero falsas" dito cedo demais:** o sorteio dava 24 de 24 e eu já tratava a porta como pronta. Olhando os registros estranhos de 23/12 achei 16 falsos em 236 (7%): 8 da lâmpada do
  fundo apagada, 8 de gente parada na frente. O primeiro grupo está corrigido e provado nas 4 amostras; o segundo sai com a legenda "sem certeza".
- **Mosaico mais pesado** por alguns minutos (10 quadros/s): o Lucas-PC passou de 38% para 52% no SIM Next até eu medir e baixar.
- **"Saiu" escrito com certeza demais** na porta da peixaria: 4 de 16 no sorteio eram gente puxando a porta para entrar. Agora é "saiu?".
- **Hora do vídeo:** antes de 23/12, pedir pela hora do pedido trazia o minuto errado no DVR-B. Corrigido na origem (relógio) e no corte (gravação antiga).

---

## 11. Plano evolutivo priorizado

| ordem | ação | quem | custo | depende de |
|---|---|---|---|---|
| 1 | ~~Lista de descontos de um dia~~ **feito em 23/12:** lida direto do caixa, só leitura, 6 dias | — | — | — |
| 2 | ~~Conferir com a câmera~~ **feito:** 25 de 27 com gente na mesa | — | — | — |
| 2a | Conferência dos descontos **segunda e quinta** de manhã, César recebe só o que não fecha: **aprovada e em uso desde 24/12** | Claude | minutos | — |
| 2b | **Porta da peixaria:** conferir se a mola trava aberta em 90°; cortina de PVC em tiras | equipe · César | 1 min · compra | — |
| 2c | ~~Aviso no celular: câmeras paradas há mais de 10 min~~ **feito:** `regra_camera.js` | — | — | — |
| 2d | **Contar 5 itens de unidade** com a loja fechada, 2 vezes por semana, e comparar com o vendido (§9.1.10) | alguém fora do bar | 10 min por vez | nada |
| 2h | **Teste combinado:** comer de propósito diante de A4, A6 e B16, para medir se o programa pega | equipe avisada | 10 min | — |
| 2i | Dizer **quais funções podem entrar na peixaria** e combinar a regra da japona com todos | César | 5 min | — |
| 2j | Depois: **pesar 2 ou 3 peixes** na abertura e no fechamento por 7 dias e comparar com o vendido | cozinha | 5 min por dia | gramas por peça |
| 2e | Refazer o conector da **câmera 6** (Salão 2); dizer se a B1 era para sair (apagou em 09/12) | técnico · César | visita | — |
| 2f | **Reservar .52 e .60 no roteador** para os dois gravadores | quem tem a senha do roteador | 5 min | — |
| 2g | Câmera A1 (armários): alguém troca de roupa ali? Se sim, virar para a porta | César | hoje | — |
| 3 | Instalar o aplicativo ntfy com o código do aviso | César | 2 min | — |
| 4 | Manter o Lucas-PC **ligado à noite**: é ele que vigia a loja vazia e a porta | equipe | zero | — |
| 4a | Ligar na BIOS do Lucas-PC a opção de **religar sozinho** quando a energia volta | quem estiver no computador, comigo orientando | 10 min | — |
| 4b | **Nobreak pequeno** para os dois gravadores, a fonte das câmeras, o roteador e o PC: cobriria as 11 quedas desde 01/09 | César | compra | foto das etiquetas das fontes |
| 5 | Dizer o que são as contas 100 a 130, 170 e 180 (parecem equipe, casa e acertos) | César | 2 min | — |
| 6 | Trocar as senhas de administrador dos dois DVRs e a senha fraca do SIM Next | César | 10 min | avisar para eu conferir que nada parou |
| 7 | Rodar as saídas de um jantar inteiro (60+) para medir o acerto do corte com folga, usando a hora de saída do diário do DeliveryOS | Claude | 1 noite | — |
| 9 | Reclamação de "faltou item" puxa sozinha o vídeo da sacola | Claude | 1 a 2 dias | 7 |
| 10 | HD maior no DVR-B (hoje guarda ~9 dias; reclamação e conferência semanal pedem mais) | César | compra | 2 ou 9 provado útil |
| 11 | Câmera de cima na bancada de fechamento: única forma de ver **o que** vai na sacola | César | compra | 9 provado útil |
| 12 | Mudar a câmera B2, que só vê planta, para um lugar útil | técnico | visita | mapa confirmado |

**O que não fazer agora:** alarme de gesto no sushi com a câmera de hoje; IA pesada no Lucas-PC; atualizar firmware dos DVRs; painel ou tela nova; reconhecimento facial; aviso em tempo real de desconto;
comprar câmera antes de a prova mostrar que falta imagem.

---

## 12. Checkpoint para continuidade (24/12/2026, 01:00)

**Vivo no Lucas-PC**
| o quê | como confere | como para |
|---|---|---|
| Vigia geral `guarda_dvr.js` (pessoa com a loja vazia, fechou, abriu, falha de HD) | porta local 47811; `evidencias\guarda_alertas.txt` | tarefa do Windows "TATA Visual vigia" → desativar; depois encerrar o processo |
| Vigia da porta `peixaria_porta.ps1` | porta local 47812; `evidencias\peixaria_porta.log`; página do dia em `clipes\peixaria\` | idem |
| Tarefa "TATA Visual vigia", a cada 10 min, religa os dois depois de queda ou reinício | Agendador do Windows | `Unregister-ScheduledTask 'TATA Visual vigia'` |
| Monitor de saúde `monitor_saude.ps1`, religado em 24/12 00:46 por 14 h | `evidencias\monitor_saude.csv` | encerra sozinho |

**Mudado nos DVRs** (§9.1.4, §9.1.5 e §9.1.9): detecção de pessoa, qualidade da gravação, imagem do mosaico, nomes, relógio automático, usuário `visualiza`, endereço de rede fixo.
Volta de cada item em `C:\TATA_Visual\backup_inicial\volta_*.json`; a configuração inteira de antes está em `dvr_A_20261222` e `dvr_B_20261222`.
**Mudado no Windows:** fonte de hora (20/12). **No SIM Next:** modo de compatibilidade no DVR-B, abrir a última visualização, imagem leve fixa no DVR-B.

**Nada foi alterado em:** CAIXA_MOOCA e sistema do caixa (só consultas de leitura, nenhum arquivo deixado lá), leitor do DeliveryOS, gravações existentes, senhas, firmware, roteador.
**Os vigias não mandam nada para fora da loja**, a não ser o texto do aviso "pessoa com a loja vazia" (sem imagem e sem nome). Desde 30/12, por pedido de César, a pasta de ocorrências é copiada para o Google Drive dele (§9.1.11). Durante a montagem, tiras de conferência passaram pela
conexão remota desta sessão, para eu olhar, e algumas foram enviadas só a César na conversa.

**Segredos:** usuário `visualiza` e código do aviso só no cofre cifrado do Windows (`segredo\`). Senhas de administrador nunca foram gravadas em arquivo.

**A conferir na primeira oportunidade**
0. **Lucas-PC parado de 24/12 15:52 a 29/12 20:53 [FATO, registro do Windows: desligamento sem aviso].** Os gravadores B10, B16, A4 e A7 gravaram todos esses dias sem buraco: a energia faltou **só no computador**, não na loja [INFERÊNCIA:
   tomada, fonte ou botão]. Os vigias voltaram sozinhos às 21:07 de 29/12. Nesses 5 dias não houve aviso de loja vazia. Reforça a BIOS (4a) e o nobreak (§9.1.6).
   **Falta:** ver a primeira noite da tarefa 'TATA ocorrencias' com a regra nova da peixaria. O caixa voltou ao alcance em 30/12 e nenhum desconto se perdeu (`Registro_Com_Prova.md` §2.1).
   **Câmera A4 (estoque):** ficou sem sinal parte de 29/12 e 10 vezes em 30/12, a mais longa das 13:36 às 13:58, enquanto mexiam na prateleira e na mesa. Sem queda desde 15:16; às 18:40 a imagem estava boa, com enquadramento novo [HIPÓTESE: cabo ou conector tocado, depois arrumado].
   **Vigia da porta:** de 16:13 a 18:49 de 30/12 pulou blocos: o vídeo chegava, a resposta do programa vinha vazia [causa não conhecida]. Agora ele reinicia sem pular. Religado às 18:51, releu desde 16:11 e alcançou a hora certa antes das 20:46.
1. Qualidade da gravação **por movimento**: provada em A3, A4, B2 e B16 (§9.1.5). Falta A2.
2. O reinício semanal dos **dois** DVRs, quinta 24/12 às 02:00: **conferido**, reconectados às 02:02:00 e 02:02:08 nos mesmos endereços.
3. Dias guardados em cada DVR, por volta de 06/01.
4. O Windows ainda abre o SIM Plus antigo ao ligar; o SIM Next precisa de uma pessoa para abrir e entrar. Depois de uma queda de luz o mosaico não volta sozinho (os vigias voltam).
5. `visualiza` ainda tem "Controlar DVR" no .60: o DVR aceitou a retirada e não aplicou. Tirar pelo menu, com o administrador.

**Lições registradas**
- Medir antes de apagar a versão antiga: foi assim que apareceram a porta errada, a câmera trocada e o mosaico pesado.
- A hora do DVR faz parte do dado. Sem corrigir, todo cruzamento erra e parece que "a câmera não pegou".
- Fechar o SIM Next por script exige responder a dois diálogos, conferindo o foco antes de digitar.
- Medir processamento com scripts de medição rodando contamina o número; só a série do monitor é limpa.
- Contador de desempenho por nome em inglês não funciona em Windows em português; use WMI.

---

## 13. Auditoria final (24/12/2026, 01:00)

**As 13 entregas pedidas**

| entrega | onde | estado honesto |
|---|---|---|
| 1 Inventário | §1 | completo para PC, SIM Next e DVRs |
| 2 Configurações aplicadas | §2, §9.1.4, §9.1.5, §9.1.9 | completo, tudo com arquivo de volta |
| 3 Evidências | §3, §10 | completo; travamento, qualidade, porta e descontos com antes e depois |
| 4 IA nativa homologada | §4 | **parcial:** acerto de pessoa medido só na B16 (13 de 14); nas outras 17, só a ausência de alarme falso em uma noite |
| 5 Matriz por câmera | [`matriz_cameras.csv`](matriz_cameras.csv) | completa para as 20 em uso |
| 6 Limitações | §5 | completo |
| 7 Pesquisa | §6, §9.1.7 | feita; várias fontes lidas só pelo resumo, e está dito onde |
| 8 Troca de câmeras | §8 | recomendação; **nenhuma câmera nova foi testada** |
| 9 Arquitetura | §7 | Geração 1 em uso; **Gerações 2 e 3 são projeto** |
| 10 Experimentos | §10 | completo, com os reprovados e os meus erros |
| 11 Plano · 12 Checkpoint | §11, §12 | em dia |

**Regressões procuradas depois das mudanças desta madrugada [FATO, 00:57]:** com o endereço fixo, a saída para a internet, o DNS e o acesso do aplicativo continuam configurados iguais; relógios a no máximo 2 s
do PC; nenhum reinício e nenhuma perda de sinal nos dois gravadores; mosaico com 7 e 16 conexões e a mesma carga (35 a 37%). **Não testado:** abrir o aplicativo do celular de fora da loja.

**Esquecido ou sem teste**
- **Recebimento de mercadoria, desperdício e retrabalho:** citados no pedido, nunca testados. Pelo mapa, nenhuma câmera aponta para o lixo, a pesagem ou a conferência da entrega [INFERÊNCIA].
- **Treino com exemplos:** não feito. Precisa de trechos escolhidos por uma pessoa e da autorização de quem aparece.
- **Abertura e fechamento:** o vigia já anota sozinho (23/12: última pessoa às 00:27, abriu às 06:55:50), mas ninguém recebe isso ainda.
- **Aviso de loja vazia:** nunca tocou por um caso real. Tocou uma vez à toa (24/12 01:51, inseto); agora exige confirmação de 15 s ou de um segundo sinal em 3 min (17 de 17 testes sintéticos). Falta provar com uma pessoa andando na loja fechada.
- **Pergunte ao vídeo** ("mostre quando..."): a busca é por hora e lugar. Por conteúdo, só com um computador dedicado (§7).

**Alternativas melhores do que a câmera (recomendação, não testadas)**
- **Porta da peixaria:** um sensor de porta com bipe, ou um termômetro com registro, avisa na hora e não depende deste computador. A câmera serve para contar e provar.
- **Peixe:** pesar na abertura e no fechamento responde melhor do que vigiar gesto (§9.1.7).
- **Roubo com a loja fechada:** central de alarme com sensor nas portas e nobreak funciona sem o Lucas-PC (§9.1). O aviso de hoje depende dele ligado, com luz e internet.

**Veredito:** a Geração 1 está em uso e provada em quatro coisas: vídeo de qualquer hora, porta da peixaria, descontos com imagem e vigia da loja vazia sem alarme falso. Ainda **não é excelência**: falta uma semana
rodando sem conserto meu, um caso real de loja vazia, e alguém da operação usando no dia a dia. O maior risco hoje não é inteligência, é **energia e um computador só**.
