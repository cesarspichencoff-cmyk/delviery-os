# Banco do GPS de viagem (Itaim): um ato, uma senha (D120)

**Quem:** o César, no caixa, com a senha do dono do banco (`deliveryos_owner`). Ninguém mais tem essa senha, e o
Claude não a procura.

**Quando:** depois das 23h10 ou antes das 10h30, com o núcleo sem pedido. Fora disso, o kit recusa sem mexer em nada.
A janela do Salão (05h15–05h40) também é recusada.

**Onde:** `C:\Users\Tata\DeliveryOS-Ensaio\claude-0612\central\retencao-0013\`

## Ativar

Dê dois cliques em **`Ativar banco do GPS.cmd`** e digite a senha uma vez (ela não aparece na tela). O kit faz, em
ordem, e para no primeiro problema:

1. **Confere** se o banco está exatamente onde deveria: 0001 a 0012 aplicadas com os mesmos checksums, a 0013 é o
   arquivo conferido (`6e089691399c0b92`) e nenhum evento de GPS tem posição gravada.
2. **Faz o backup** com `pg_dump` em `DeliveryOS-Ensaio\backup-pre-0013-<data>\`, numa pasta só sua. Lê o backup de
   volta antes de seguir.
3. **Aplica a 0013** pelo executor oficial (`migrate.js`). A migration roda numa transação: se falhar, nada fica.
4. **Concede ao crítico** o bloco CRÍTICO de `deploy/sql/papeis_minimos.sql`, o mesmo provado na composição oficial.
   Isso já inclui a contagem da outbox que o `/ready` pede desde 04/12; o `.cmd` separado da outbox deixa de ser
   necessário. Também concede gravar o ponto detalhado e ler só pela visão de 24 h. Na mesma transação, o kit **prova**
   que o crítico não altera fato, não apaga ponto e não lê o detalhe cru. Se algo sair do mínimo, nada fica.
5. **Cria o papel da limpeza** (`deliveryos_itaim_gps_retencao`), que só apaga ponto vencido e marca a saúde. A senha
   dele é gerada pelo kit, fica num arquivo só do usuário do Windows e nunca é mostrada.
6. **Liga a limpeza automática** (tarefa oculta `DeliveryOS-Itaim-GPS-Retencao`). A cada 5 s ela apaga o que passou
   de 24 h, com o mesmo código do runtime assíncrono instalado. Se cair, a tarefa a religa em até 5 min.
7. **Prova:** limpeza viva, crítico com o mínimo, outbox contável.

No fim deve aparecer **PRONTO**. Isso **não liga o GPS** da 5195.

## Segurança que fica

O crítico só grava GPS se a limpeza tiver rodado nos últimos 30 s. Se a limpeza parar, a gravação para sozinha:
- o aparelho guarda os pontos e reenvia quando ela volta;
- um ponto que já tem mais de 24 h nunca entra no detalhe;
- o evento no `event_log` nunca guarda posição (trava da 0013).

## Conferir e desfazer

- **`Conferir banco do GPS.cmd`**: não pede senha.
- **`Desfazer banco do GPS.cmd`** (pede a senha): para a limpeza, retira as concessões e desfaz a 0013.
  - Recusa se o GPS da 5195 estiver ligado.
  - Recusa se ainda houver ponto guardado, a menos que rode `node kit-0013.cjs reverter --apagar-pontos`.
  - A leitura mínima da outbox fica, porque é o conserto do `/ready`.
- **Restauração total:** use o backup do passo 2 com `pg_restore`, se um dia for preciso.

## Depois disto

Para ligar o GPS faltam:
- a confirmação do termo (`docs/entregas/pilot/termo-localizacao-itaim-v1.json`, `_confirmar_antes_de_publicar`);
- o religamento da 5195 com o termo e a coleta ligados, na janela com a loja parada (`../ATIVAR_GPS.md`);
- o aceite do motoboy no app;
- a prova numa viagem real.
