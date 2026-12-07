# Ligar o GPS de viagem na 5195 do Itaim — o que falta e em que ordem (D120)

O César autorizou, em 07/12, implementar e **ativar** o acompanhamento por GPS durante as viagens de trabalho. A parte
que dependia de código está pronta: a central já lê o GPS canônico quando ele existe. Desde que esteja instalada, ela
mostra trilha real, lacunas de sinal (que nunca viram parada), paradas observadas, previsão pelas ruas e volta à TATÁ.
**Ligar a coleta ainda depende de atos que não são de código.** Hoje a instalação declara "GPS de viagem desligado" e
prevê só pelo plano de saída.

## Travas, na ordem

1. **Termo de ciência publicável** — `Q-040` (PAUSE). A minuta (`docs/entregas/pilot/termo-localizacao-minuta.json`) tem
   `[[PENDENTE]]` em razão social, CNPJ, canal e responsável de contato, vigência e versão. O termo de 01/11, citado na
   LIBERACAO_V1, não foi achado no caixa nem neste computador. No caixa só há termos sintéticos de laboratório ("SEM
   VALOR LEGAL"), e o piloto se recusa a subir com eles fora do modo laboratório. Nada é inventado.
2. **Retenção de 24 h no banco** — `Q-041` (PAUSE). A migration 0013 do candidato precisa do papel dono, que eu não uso
   nem procuro. Sem ela, ligar o GPS guardaria o trajeto detalhado além do combinado.
3. **Configuração da 5195** (só depois de 1 e 2). Hoje o lançador oficial (`abrir-entregas-itaim.cjs`) e a recuperação
   **exigem** GPS desligado: `gps_production === false` na saúde e `gps-disabled.json` com `gps_capture_enabled: false`.
   Ligar significa mudar esse contrato, e a release 18/18 junto, na janela com a loja parada, com backup e reversão.
   Segue o checklist `docs/entregas/pilot/CHECKLIST_ATIVACAO.md` §A, §E e §G.
4. **Aceite do motoboy**, no app do Filho: procedimento em `docs/entregas/pilot/CONSENTIMENTO_GPS_PROCEDIMENTO.md`.
5. **Prova no aparelho físico**, por `docs/entregas/pilot/PILOT_GPS_DEVICE_RUNBOOK.md`: cenário 5 (tela bloqueada) e
   cenário 22 (rede cai e volta). **Rastreamento contínuo, inclusive com a tela bloqueada, não está provado** e não
   será declarado sem esse registro.

## O que a central garante quando o GPS ligar (provado em teste, não em campo)

- Acesso: só `gerente`, `lider_delivery` e `operador_expedicao` (401 sem sessão; motoboy 403). Leitura auditada no
  `route-access-audit`, no máximo uma linha a cada 10 min por pessoa e viagem.
- Sinal: ao vivo ≤ 90 s; atrasado ≤ 300 s ("pode ser falta de internet"); perdido > 300 s ("**não é parada**").
  Ponto gravado sem internet (`captured_offline`) aparece como trecho que chegou depois.
- Parada só com amostragem contínua (sem lacuna > 90 s) a até 40 m, por 2 min ou mais.
- Encerrada a viagem, ficam só indicadores em `central-indicadores.jsonl`: tempo, distância, desempenho, faixa de
  distância e octante. Sem coordenada, endereço, cliente ou nome. Referência aprendida só com 5 ou mais viagens no recorte.
- O painel coletivo dos motoboys (TV) não muda: continua informativo, sem endereço nem trajeto.

Teste: `teste/teste-central.ts` (44/44, rede sintética, paridade de custo com o `LocalRoadNetwork`). No caixa:
`instalar-central-5195.cjs testar`, com paridade no mapa real e o motor instalado.
