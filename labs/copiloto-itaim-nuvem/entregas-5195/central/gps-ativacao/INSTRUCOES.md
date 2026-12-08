# Ligar o GPS de viagem da 5195 do Itaim (D125)

Tudo o que é técnico está pronto e conferido no caixa em 08/12:
- banco 0013 aplicado;
- limpeza automática viva, com retenção máxima de **24 h** do ponto detalhado garantida por `CHECK` no próprio banco;
- crítico com privilégio mínimo;
- cofre do dono.

O que **não** pode ser decidido por código fica para o ato do César e, depois, para o motoboy.

## O ato do César: `Ligar GPS.cmd`

Com a loja fechada (23h10 às 10h30, fora da janela do Salão das 05h15 às 05h40) e o núcleo sem pedido aberto, a
ferramenta pede na tela, nesta ordem:

1. **Controlador**: CNPJ (matriz ou filial; o dígito é conferido) e razão social.
2. **Canal do titular**: o canal de contato e quem atende. É preciso digitar `SIM` para confirmar que o canal é
   atendido e que a pessoa foi orientada.
3. **Prazo do histórico da operação** (eventos sem coordenada), em dias.
   - `0` recusa, porque o produto exige prazo (`term.ts`).
   - **Atenção (`Q-015`):** hoje nada apaga eventos por data, e o event log é append-only. Quem informa o prazo
     assume essa obrigação.
4. `LIGAR GPS`.

Depois disso, ela:
- monta o termo, com vigência na data de SP e versão `itaim-<data>-v3`, e o confere com as regras instaladas
  (`isPublishable`);
- troca só o lançador e a recuperação da 5195, a partir dos originais com hash fixado;
- gera e sela por DPAPI o segredo de leitura entre a central e o crítico;
- reinicia a 5195 e o crítico;
- prova o resultado: `gps_production`, termo publicável e não sintético, leitura configurada, crítico pronto e
  limpeza viva.

**Qualquer falha desfaz sozinha.** O `gps-disabled.json` compartilhado (gateways, recuperação, laboratório)
**nunca** muda.

- `Conferir ativacao do GPS.cmd`: só leitura. Mostra o que está pronto e o que falta.
- `Desligar GPS.cmd`: devolve lançador e recuperação byte a byte e tira flags, cofre e leitor. O termo publicado
  fica guardado e renomeado, porque o aceite aponta para o hash dele.

## Depois de ligado

- **Aceite do motoboy**, no app, neste aparelho e para este termo (`CONSENTIMENTO_GPS_PROCEDIMENTO.md`). Sem ele,
  nada é coletado (`capture-rule.js`).
- **Prova no aparelho físico** (`PILOT_GPS_DEVICE_RUNBOOK.md`, cenários 5 e 22). Rastreamento com a tela bloqueada
  **não está provado**.

## Provas

- `teste-ativacao-gps.cjs` no caixa: **22/22**, com cópias dos originais reais, DPAPI real e as regras de termo
  instaladas. O caminho vivo não é tocado. O teste cobre:
  - recusa fora da janela, sem prazo, com CNPJ inválido, sem `LIGAR GPS`, com lançador alterado e com resto de
    ativação;
  - ligar, desligar e ligar de novo;
  - segredo nunca impresso.
- `conferir` real em 08/12:
  - `DESLIGADO`;
  - os dois originais intactos;
  - as versões ligadas passam em `node --check`;
  - `banco_0013`, `limpeza_24h_viva` e `critico_minimo` verdadeiros.
- **Não provado:** o reinício real com o GPS ligado. Ele só acontece no ato e tem reversão automática.
