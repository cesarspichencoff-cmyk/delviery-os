# Voz por setor (02/01/2027)

> **02/01, depois:** a 154 (salão) entrou no ar com esta voz dentro. O código desta pasta já é o da próxima: manda pausar **só a praça** quando
> uma ou duas estão cheias. Ainda fora do ar; ver `../pausa-praca-0201/LEIA-ME.md`.

**Estado: no ar no Itaim desde 02/01/2027, 04h19, versão 153, por decisão do César, sem ensaio.** Ainda não foi ouvida num
turno de verdade. Volta: versão 152 a 100%.

Troca a voz de 19/12 por duas listas curtas, uma para o caixa e uma para o delivery. Cada setor ouve só o que é trabalho
dele. A voz fala quando algo muda, não enquanto dura, e só diz o que dá para conferir olhando.

Ninguém configura nada: cada aparelho ouve o setor que já tinha no botão "Voz fala para" (Touch do delivery → delivery,
Caixa → caixa, Tudo (gerência) → as duas listas, uma frase de cada vez). Tela aberta antes da publicação só troca de voz
depois de recarregar a página.

## O que cada setor ouve

### Caixa

| Frase | Quando |
|---|---|
| "Hora de pausar a loja. Pedido novo leva uns 42 minutos." | O Termômetro de Pausa entra em "pausar". Se uma praça está no limite, a frase termina com "Praça no limite: Enrolados." |
| "A cozinha continua cheia, com 44 pedidos. Hora de pausar a loja." | Um lembrete só, 15 min depois, se ainda entra pedido e a leitura não está descendo. |
| "Ainda não é hora de reabrir. São 62 pedidos na cozinha." | A entrada volta com mais de 32 pedidos na cozinha. |
| "Pode reabrir a loja." | O Termômetro entra em "voltar" e a loja parece mesmo pausada. |
| "Praça Enrolados encheu: 45 itens. Conferir se precisa pausar." | A regra de praça do Termômetro: itens no limite **e** cozinha com 36 min ou mais, os dois por 3 min. |
| "Praça Enrolados esvaziou. Se está pausada, pode voltar." | A praça avisada esvaziou, e 8 pedidos seguidos entraram sem nada dela em 12 min ou mais. |
| "iFood 83, 12: motoboy na loja, pedido pronto. Entregar." | Pedido pronto e motoboy na loja, os dois juntos, há 8 min. Lembra uma vez aos 15. |
| "Parei de ver os pedidos. Olhar o iFood." | 3 min sem leitura no expediente. Uma vez por queda. |

### Delivery

| Frase | Quando |
|---|---|
| "Comanda 60 ficou para trás: motoboy na loja há 15 minutos. Conferir Combinados." | Tudo ao mesmo tempo: motoboy há 15 min na loja, pedido com 30 min ou mais de cozinha, fora do prazo, e pelo menos 3 pedidos mais novos já saíram (ou 1 a cada 10 da fila, se for mais). No máximo um a cada 20 min. |
| "Comanda 62 cancelada. Pode parar." | O cancelamento chega com o pedido ainda na cozinha. |
| "Comanda 47 tem alergia. Ler a observação." | **Ainda não funciona.** A leitura da loja só diz que existe observação, não o que ela diz. |

### Sai da voz e continua na tela

Praça "sobrecarregada", atraso crítico, 60 e 70 em preparo, pronto sem motoboy, e cada motoboy que espera.

Motivo da praça: a regra de 19/12 conta em quantos pedidos no limite do prazo cada praça aparece. Quem vende mais sempre
aparece mais, mesmo sem estar cheia.

## Limites que valem para todas as frases

- No máximo uma frase a cada 20 segundos, e nunca a mesma duas vezes.
- Cada setor tem o seu toque: caixa, duas notas que sobem; delivery, três batidas curtas.
- Nenhuma frase diz de quem é a culpa, e nenhuma manda no iFood. Quem pausa é a pessoa.

## Como funciona

| Arquivo | O que é |
|---|---|
| `regras.mjs` | As regras, puras. Recebem a leitura e devolvem no máximo uma frase. |
| `cola.js` | A parte do navegador: setor do aparelho, som, diário e menu. Usa a leitura que a tela já recebe, sem pedido novo ao servidor. |
| `termometro/` | `motor.js`: cópia exata do que está no ar desde 23/12. `pracas.js`: ganhou a função `alvo` (só a praça ou a loja). A montagem para se alguém mexer. |
| `montar.mjs` | Junta tudo em `bloco.min.js` e, com o nome do módulo principal, gera a camada do Worker. |
| `testes/` | As quatro provas abaixo. |

Com a camada viva, a voz de 19/12 cala. Se a camada falhar, ela volta sozinha em 30 s. Ligar, desligar e silenciar continuam
no botão de sempre; aviso que não saiu por estar desligada não é gasto.

"O que a voz disse hoje", no mesmo menu, mostra o diário: as frases com a hora, e quanto tempo cada pedido avisado ainda
ficou na cozinha. O diário fica no aparelho por 14 dias. Guarda comanda e minutos, nunca pessoa.

## Provas

Resultado de 02/01/2027, com os comandos para repetir:

```bash
node testes/regras.mjs                                  # 48 de 48
node montar.mjs && node testes/navegador.mjs --copiloto <labs/copiloto-itaim-nuvem do que está no ar>   # 34 de 34
node testes/camada.mjs                                  # 7 de 7
node testes/noites.mjs --copiloto <idem> [--csv 2026-12-30=<arquivo fora do Git>] [--suposicoes]
```

- **Regras:** na versão candidata, 20 erros foram postos de propósito no código, um por vez, e os testes pegaram os 20. Não
  foi repetido depois da mudança para oficial.
- **Navegador:** a noite de 12/06 inteira tocada no Chromium nos três tipos de aparelho, recarregando a página três vezes, mais
  leitura cega, falha da camada, página escondida e pedido cancelado. As frases saem iguais às do cálculo, com até 25 s de
  diferença, que vem de recarregar a página.
- **26 jantares de dezembro (03 a 30/12), com a chegada e a saída reais de cada motoboy**, do relatório de Logística do iFood
  (fica fora do Git): a voz de 19/12 falaria em média 175 vezes por noite, somando os dois setores; a nova, 15 (caixa 10,
  delivery 5). O prazo de preparo é real só em 30/12; nos outros dias é suposto igual à leitura do Termômetro.
- **Noites reais, das 18h às 23h.** A hora em que o motoboy chega é suposta, então a conta foi feita com seis suposições:

| Noite | O que foi suposto | Voz de hoje | Voz nova |
|---|---|---|---|
| 30/12 | motoboy chega na hora prometida | 105 | 4 |
| 30/12 | 5 min antes, que dá a média medida em 06/12 | 144 | 5 |
| 30/12 | 8 min antes | 171 | 5 |
| 12/06 | prazo igual ao que o Termômetro lia na hora | 263 | 12 |
| 12/06 | prazo atrasado 30 min em relação ao Termômetro | 369 | 15 |
| 12/06 | prazo fixo de 27 min | 515 | 15 |

A voz de hoje muda muito com a suposição. A nova quase não muda.

`bloco.min.js`, sem a quebra de linha do fim: sha256 `8929b162eb76ac7f46eeac35ef34bfb0f87614105e779aa7cdc3867b494f53bf`.
Camada publicada (`voz-setor-0201.js`): sha256 `dce8bc3c0a26540942ff20eac69f9b0a69f0dbd5c161c1ce520bf4bb1fb54cc1`.

## O que ainda não está provado

1. **Um turno de verdade.** Tudo acima é simulação. O primeiro almoço e o primeiro jantar é que dizem se as frases ajudam.
2. **Os 15 minutos do motoboy.** O aviso sai tarde: nos 26 jantares, metade dos pedidos avisados ficou pronta em até 5 min
   depois. Baixar o limite para 12, 10 ou 8 min aumenta as frases e não adianta o aviso. Ganhar tempo de verdade é olhar quem
   está **a caminho** (`delivery.orders[].prazo.claim` = `GOING_TO_ORIGIN`) ou acertar o prazo que o iFood recebe.
3. **A regra da praça.** Ela não disparou em nenhuma das duas noites: 30/12 não encheu praça, e 12/06 não tem praça gravada.
4. **Pausar só a praça resolve?** Nunca foi medido. Por isso a frase é "conferir se precisa pausar", e não "pausar".
5. **O som na loja**, com coifa, rádio e iFood apitando.

## Publicar e desligar

Só com autorização do César para aquela publicação.

1. Ver qual módulo principal está no ar e rodar `node montar.mjs <principal.js>` (em 02/01 era `salao-entrada-0101.js`). Sai
   `voz-setor-0201.js`, que importa o principal sem alterar.
2. Publicar os módulos que já estão no ar mais esse, com 0% do público primeiro. Nunca subir o site a partir do Git.
3. Com login, conferir o cabeçalho `x-tata-voz-setor: 1` em `/operacao-real.js`.

Desligar: variável `VOZ_SETOR=0`, ou voltar a versão anterior a 100%.
