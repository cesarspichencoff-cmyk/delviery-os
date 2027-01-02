# Salão · gestão (01/01/2027)

Camada do Salão no DeliveryOS Itaim: mesas e pessoas agora, praças, garçons, dia, movimento, descontos e cortesias,
premiação de bebidas, previsões feitas com os dias da própria casa, o filme do dia, a memória dos meses, os combinados da equipe e o
aviso de pedido que a impressora não imprimiu.

Este repositório é **público**. Aqui só há código e testes com nomes, mesas e valores inventados. Nomes da equipe, logins,
regra da premiação, vendas, prints e dias reais ficam fora (ver `.gitignore`).

## Peças

| Pasta | O que é |
|---|---|
| `caixa/` | Coletor que roda no computador do caixa, escondido, a cada 2 minutos. Só lê o Teknisa. Assina com a mesma chave da ponte e entrega à nuvem. |
| `caixa/importar-ano-r1.mjs` | Roda uma vez, com a casa fechada: lê o registro das maquininhas e monta a memória dos meses (`ano.json`). Com `--ensaio`, não grava. |
| `caixa/entrega-unica/` | Envio único da tela e dos dias antigos. Para na primeira letra diferente. |
| `caixa/previsao/` | Correção da previsão diária: dia em que a casa não abriu deixa de travar os seguintes. Guarda cópia e sabe desfazer. |
| `nuvem/` | Rotas `/api/salao-gestao/*`, tabelas e a troca da tela. Passa adiante tudo o que não é do Salão. |
| `tela/` | A tela, em partes. `montar.mjs` junta num arquivo só. |
| `entrada/` | O módulo de entrada publicado. |
| `local/casa.exemplo.json` | Formato da configuração da casa, com valores inventados. |

## Como funciona

1. O coletor lê as contas do salão e o login de quem lançou cada item, monta o dia e envia assinado (Ed25519).
2. A nuvem confere a assinatura, o relógio, o formato de cada campo e grava um dia por linha no D1. Um dia fechado nunca
   volta a ficar aberto, e um dia que encolheu não troca o que já estava guardado.
3. O texto da tela também fica no D1, pelo SHA-256. O módulo publicado só aceita o texto exato que ele espera; enquanto ele
   não chega, continua a tela anterior, que segue guardada em `/surfaces/salao-reader-v120.js?antigo=1`.
4. Valores em dinheiro, descontos e premiação só vão para dono e gerência. A estação do salão vê mesas, pessoas e praças.
5. Descontos e cortesias aparecem só na Gestão: um quadro em `menu=gestao`, que abre a página. Quem não tem o módulo Gestão não
   recebe nada da nuvem. O quadro entra no próprio arquivo da Gestão (`/surfaces/management-hub-r19.js`); se esse arquivo não for
   como se espera, ele sai sem mudança e só falta o quadro.

6. Comanda que a impressora não imprimiu: o serviço de impressão tenta por 10 minutos, apaga e não avisa quem lançou. O coletor lê o
   registro dele, liga a hora ao pedido no banco e diz a mesa e os pratos (`caixa/salao-comandas-r1.mjs`). Vale para o que é lançado na
   maquininha; o terminal do salão imprime por outro caminho. Se a outra impressora do prato imprimiu, ele não se perdeu.
7. Memória dos meses: o registro das maquininhas guarda cada conta paga. `importar-ano-r1.mjs` lê tudo uma vez; depois, cada dia fechado
   é somado e entregue uma vez (`tata.salao.ano.v1`). A nuvem guarda uma linha só, que nunca encolhe. A parte com R$ só vai para a gerência.
8. Combinados: a casa escolhe o que melhorar, com prazo. A nuvem mede antes e depois nas mesas pagas, a casa toda, nunca uma pessoa. Só
   diz que mudou quando passa do que a casa já oscila sozinha.

O texto livre do motivo de desconto nunca sai do caixa: a consulta troca pelo código da lista oficial. Nome, CPF e telefone
de cliente não são lidos.

## Testar e montar

```
for t in salao-gestao-0101 coletor equipe-0101 previsao-casa previsao ano-0201 comandas-0201 telas-0201; do node testes/$t.test.mjs; done
node testes/mutantes.mjs                      # estraga o código de propósito e exige que os testes reclamem
ESBUILD=caminho/do/esbuild node montar.mjs --min
```

Em 02/01/2027: 91/91, 28/28, 87/87, 145/145, 6/6, 50/50, 37/37, 65/65 e 205/205 estragos percebidos. O `--min` desta pasta gera os
mesmos bytes que estão no ar: tela `dfc7afef25b1d2d4f88381619ca7f169f877f7f1407e2cd5bae58391dca0049f` e módulo
`071b2cb96d661309994661d18ca3ceb25910770a143b72148a60a26ee4d7ca94`.

## No ar

- Publicado em 01/01/2027, às 22h15, com a casa fechada e autorização do César: versão 151,
  `4602aa0d-8852-4129-8652-2905b33513e5`. Antes de virar, foi comparada com a 150 com 0% do público.
- Em 02/01/2027, às 2h57, também com autorização: versão 152, `e3462a04-0a6a-4c72-baf3-1057f626b073`. Descontos e cortesias saíram
  do Salão e ficaram só na Gestão.
- Em 02/01/2027, às 10h53, também com autorização: versão 154, `75aad207-a0f5-47ed-b7cc-d92a38e29dc6`. Aviso de comanda que a
  impressora não imprimiu, memória dos meses, próximas datas, o que mudou em um ano, descontos mês a mês e combinados. Foi comparada
  com a 153 com 0% do público: só mudaram as duas rotas novas. No caixa, tudo entrou antes do almoço, com a importação em 9 segundos.
- Desde a 153 (voz por setor, outra frente, pasta `labs/voz-setor-0201/`), o módulo principal é `voz-setor-0201.js`, que chama
  `salao-entrada-0101.js`. Quem publicar de novo parte do que está no ar naquela hora, e troca só os seus módulos.
- Entrada do Salão: `salao-entrada-0101.js`. Os seis módulos que já existiam seguem iguais; o único acréscimo é uma linha no fim de
  `worker-revisao-1212-ba.js`, que torna visível a função que diz quem está logado:
  `export { worker_revisao_0812_w_default as __acessos0101 };`
- `salao-casa-0101.js` (nomes e regra da premiação) é gerado a partir de `local/casa.json` e não vem para cá.
- Tabelas no D1: `salao_gestao_dia_r1`, `salao_gestao_conf_r1`, `salao_gestao_tela_r1`, `salao_gestao_ano_r1` (uma linha só) e
  `salao_gestao_comb_r1`.
- No caixa: tarefa `TATA-ITAIM-Salao-Gestao-R1`. Os arquivos de antes da 154 estão na subpasta `antes-0201`.

## Voltar atrás

| O que | Como |
|---|---|
| O que entrou na 154 | Publicar a versão 153 (`215e8be3-f9a3-4bff-9edc-cac23935b8b6`) a 100%. O coletor novo pode ficar: quando a nuvem recusa a parte das comandas, ele manda o dia sem ela. |
| O coletor da 154 | Copiar de volta os arquivos de `antes-0201` e tirar `ano.json` da pasta do coletor. |
| Descontos só na Gestão | Publicar a versão 151 (`4602aa0d-8852-4129-8652-2905b33513e5`) a 100%. Tira junto a voz por setor. |
| Tudo do Salão | Publicar a versão 150 (`75c358ac-f6a4-42d4-91cb-e0a46a12b6df`) a 100%. Tira junto a voz por setor. |
| Só a camada nova | Variável `SALAO_GESTAO=0`. |
| Parar a leitura | `caixa/desfazer-salao-gestao-r1.ps1`. Os dias entregues continuam. |
| Previsão | `node corrigir-previsao-r1.mjs --desfazer`. |

## Limites

- O banco do caixa apaga os dias em menos de uma semana. O que não foi lido a tempo não volta.
- Os dias de 24/11 a 26/12/2026 vieram do histórico: têm mesas, pessoas e produtos, mas não têm garçom nem desconto.
- O caixa não registra quem autorizou um desconto. Por isso a tela tem o campo para anotar.
- Caso para conferir é pergunta, não acusação. Comparação de garçom só aparece quando passa do que pode ser sorte.
- A memória dos meses vem das maquininhas. Conta fechada no computador do caixa fica fora, então o desconto de cada mês é maior do que
  a tela mostra; ela diz quanto. O motivo do desconto só existe a partir do primeiro dia que o coletor leu no banco.
- O aviso de comanda que não imprimiu não pega o que é lançado no terminal do salão, que imprime por outro caminho e sem registro.
