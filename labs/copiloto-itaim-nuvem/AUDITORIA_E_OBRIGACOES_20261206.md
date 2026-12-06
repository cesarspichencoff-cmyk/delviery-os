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

## 3. Próxima ação mais segura, em ordem
1. Reautorizar o Desktop Commander (`/mcp`), depois duas leituras no caixa: relógio contra o `Date` do Cloudflare
   e log do runtime R84. Ler também `aguardar-ficha.log`.
2. Depois do turno: ler a sonda; se o Salão e a lista ficarem estáveis, publicar a revisão i (piso de toque) pela
   linhagem, com a h de rollback.
3. Decisões do César: Q-004, Q-031, Q-032, Q-033 e a viagem presa de Entregas, que é operacional.
