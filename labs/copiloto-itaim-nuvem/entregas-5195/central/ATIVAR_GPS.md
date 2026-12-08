# Ligar o GPS de viagem na 5195 do Itaim: o que falta e em que ordem (D120)

Em 07/12 o César autorizou ativar o acompanhamento por GPS durante as viagens de trabalho, com até 24 h de retenção
das coordenadas detalhadas. A parte de código está pronta: a central já lê o GPS canônico quando ele existe e mostra:
- a trilha real;
- as lacunas de sinal, que nunca viram parada;
- as paradas observadas;
- a previsão pelas ruas e a volta à TATÁ.

**Ligar a coleta ainda depende de três atos humanos.** Enquanto eles não acontecem, a central declara "GPS de viagem
desligado" e prevê só pelo plano de saída.

> **Atualização de 08/12 (D125).** Os passos 2 e 3 abaixo estão feitos ou automatizados:
> - **Banco:** aplicado em 08/12 (D124).
> - **Retenção:** a limpeza de 24 h está viva.
> - **Senha do dono:** está no cofre DPAPI (`../cofre-dono/INSTRUCOES-COFRE-DONO.md`).
> - **Passos 1 e 3:** viraram um ato só, `gps-ativacao\Ligar GPS.cmd` (`gps-ativacao/INSTRUCOES.md`). Ele pede ao
>   César só as confirmações jurídicas do termo, ou seja, controlador, canal e prazo do histórico. Depois publica o
>   termo, liga a 5195 e prova o resultado, com reversão automática.
>
> Falta: **(a)** esse ato do César, **(b)** o aceite do motoboy e **(c)** a prova no aparelho físico. O histórico
> abaixo fica como registro do caminho.

## Ordem (histórico de 07/12)

1. **Termo**: preenchido em `docs/entregas/pilot/termo-localizacao-itaim-v1.json` com os dados de 07/12, mas não
   publicável (`approved=false`, `Q-040`). O César confirma três coisas (a vigência será a data efetiva de ativação):
   - matriz ou filial como controlador;
   - que a Gerência atende pelo (11) 3078-2006;
   - a política de retenção do histórico da operação (sem posição; preservado, sem exclusão automática prometida);

   Pelas regras do próprio produto (`term.ts`), confirmado ele vira publicável.
2. **Banco**: um ato e uma senha (`Q-041`). O César roda `retencao-0013\Ativar banco do GPS.cmd`, conforme
   `retencao-0013/INSTRUCOES.md`. O kit faz o backup, aplica a 0013 pelo executor oficial e dá as concessões do
   crítico, da limpeza e da outbox. Depois liga a limpeza automática de 24 h e prova o resultado.
   - **Achado de 07/12, medido como o próprio crítico:** o papel `deliveryos_itaim_critical` não tem `INSERT` nem
     `SELECT` em `platform.event_log`, nem na outbox. Só lê identidade e o ledger. Ou seja, o GPS canônico nunca teria
     gravado no Itaim, com ou sem 0013.
   - O kit dá ao crítico o bloco CRÍTICO de `deploy/sql/papeis_minimos.sql`, o mesmo provado na composição oficial, e
     prova, na mesma transação, que nada passou do mínimo.
   - **Limpeza parada ⇒ GPS não grava:** o crítico só grava ponto com a batida da limpeza de até 30 s. Isso está no
     código instalado (`pg-repositories.js`) e é reprovado no ensaio do kit (`teste-kit-0013.cjs`, portão fechado depois
     de 40 s sem limpeza).
3. **5195 com termo e coleta ligados**: na janela com a loja parada, com backup e reversão.
   - Hoje o lançador (`abrir-entregas-itaim.cjs`), a recuperação e o gateway **exigem** GPS desligado:
     `gps_production === false` e `gps-disabled.json`.
   - Ligar significa trocar esse contrato e o manifesto da release juntos, apontar `ENTREGAS_TERM_CONFIG` para o termo
     publicado e `gps_capture_enabled: true`.
   - Só depois de 1 e 2. Checklist: `docs/entregas/pilot/CHECKLIST_ATIVACAO.md` §A, §E e §G.
4. **Aceite do motoboy**, no app do Filho, conforme `docs/entregas/pilot/CONSENTIMENTO_GPS_PROCEDIMENTO.md`. Sem o
   aceite deste motoboy, neste aparelho e para este termo, nada é coletado (`capture-rule.js`).
5. **Prova no aparelho físico**, conforme `docs/entregas/pilot/PILOT_GPS_DEVICE_RUNBOOK.md`: cenário 5 (tela
   bloqueada) e 22 (a rede cai e volta). **Rastreamento contínuo, inclusive com a tela bloqueada, não está provado** e
   não será declarado sem esse registro. O caminho aparelho → crítico do Itaim **nunca carregou GPS em produção**.

## O que a central garante quando o GPS ligar (provado em teste, não em campo)

- **Acesso:** só `gerente`, `lider_delivery` e `operador_expedicao` (sem sessão: 401; motoboy: 403). A leitura é
  auditada, no máximo uma linha a cada 10 min por pessoa e viagem.
- **Sinal:**
  - ao vivo: até 90 s;
  - atrasado: até 300 s ("pode ser falta de internet");
  - perdido: mais de 300 s ("**não é parada**").

  Ponto gravado sem internet aparece como trecho que chegou depois.
- **Parada:** só com amostragem contínua (sem lacuna de mais de 90 s), a até 40 m, por 2 min ou mais.
- **Depois da viagem:** ficam só indicadores sem coordenada em `central-indicadores.jsonl`. A referência aprendida
  aparece só com 5 ou mais viagens no recorte. O ponto detalhado some em até 24 h.
- **Painel coletivo (TV):** não muda. Continua informativo, sem endereço nem trajeto.

**Testes:**
- `teste/teste-central.ts`: 44/44.
- `instalar-central-5195.cjs testar`: no caixa.
- `retencao-0013/teste-kit-0013.cjs`: cluster descartável na madrugada.
