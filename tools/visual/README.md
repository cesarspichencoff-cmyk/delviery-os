# tools/visual — scripts da auditoria de CFTV (TATÁ Itaim)

Cópia fiel dos scripts rodados no Lucas-PC em `C:\TATA_Visual\scripts\` em 20/12/2026.
Dossiê: `docs/visual/Inteligencia_Visual_TATA_Itaim.md`.

Regras: nenhum script loga no DVR, guarda senha, salva imagem ou envia dado para fora da máquina.
Os que **alteram** algo são `set_decode.ps1`, `resync_relogio.ps1` e `ntp_config.ps1` (todos com registro e rollback).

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
