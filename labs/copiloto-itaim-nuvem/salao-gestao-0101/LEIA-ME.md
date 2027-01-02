# Salão · gestão (01/01/2027)

Camada do Salão no DeliveryOS Itaim: mesas e pessoas agora, praças, garçons, dia, movimento, descontos e cortesias,
premiação de bebidas, previsões feitas com os dias da própria casa e o filme do dia.

Este repositório é **público**. Aqui só há código e testes com nomes, mesas e valores inventados. Nomes da equipe, logins,
regra da premiação, vendas, prints e dias reais ficam fora (ver `.gitignore`).

## Peças

| Pasta | O que é |
|---|---|
| `caixa/` | Coletor que roda no computador do caixa, escondido, a cada 2 minutos. Só lê o Teknisa. Assina com a mesma chave da ponte e entrega à nuvem. |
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

O texto livre do motivo de desconto nunca sai do caixa: a consulta troca pelo código da lista oficial. Nome, CPF e telefone
de cliente não são lidos.

## Testar e montar

```
for t in salao-gestao-0101 coletor equipe-0101 previsao-casa previsao; do node testes/$t.test.mjs; done
node testes/mutantes.mjs                      # estraga o código de propósito e exige que os testes reclamem
ESBUILD=caminho/do/esbuild node montar.mjs --min
```

Em 01/01/2027: 76/76, 12/12, 87/87, 129/129, 6/6 e 122/122 estragos percebidos. O `--min` desta pasta gera os mesmos bytes que
estão no ar: tela `8c1731a8bdf77c0e4ec5a5408a571dc0b665d352a7f0dd252f450a9853946f30` e módulo
`425362a9af361c96be1f110458130763889385df1160d42c278e24e8dec325b3`.

## No ar

- Publicado em 01/01/2027, às 22h15, com a casa fechada e autorização do César: versão 151,
  `4602aa0d-8852-4129-8652-2905b33513e5`. Antes de virar, foi comparada com a 150 com 0% do público.
- Módulo principal: `salao-entrada-0101.js`. Os seis módulos que já existiam seguem iguais; o único acréscimo é uma linha no fim de
  `worker-revisao-1212-ba.js`, que torna visível a função que diz quem está logado:
  `export { worker_revisao_0812_w_default as __acessos0101 };`
- `salao-casa-0101.js` (nomes e regra da premiação) é gerado a partir de `local/casa.json` e não vem para cá.
- Tabelas no D1: `salao_gestao_dia_r1`, `salao_gestao_conf_r1`, `salao_gestao_tela_r1`.
- No caixa: tarefa `TATA-ITAIM-Salao-Gestao-R1`.

## Voltar atrás

| O que | Como |
|---|---|
| Tudo do Salão | Publicar a versão 150 (`75c358ac-f6a4-42d4-91cb-e0a46a12b6df`) a 100%. |
| Só a camada nova | Variável `SALAO_GESTAO=0`. |
| Parar a leitura | `caixa/desfazer-salao-gestao-r1.ps1`. Os dias entregues continuam. |
| Previsão | `node corrigir-previsao-r1.mjs --desfazer`. |

## Limites

- O banco do caixa apaga os dias em menos de uma semana. O que não foi lido a tempo não volta.
- Os dias de 24/11 a 26/12/2026 vieram do histórico: têm mesas, pessoas e produtos, mas não têm garçom nem desconto.
- O caixa não registra quem autorizou um desconto. Por isso a tela tem o campo para anotar.
- Caso para conferir é pergunta, não acusação. Comparação de garçom só aparece quando passa do que pode ser sorte.
