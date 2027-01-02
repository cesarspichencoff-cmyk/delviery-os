# Pausa por praça · 02/01/2027

> Pedido do César: "tem hora que eu não preciso pausar tudo, só uma praça em específico. Isso tem que estar inclusive
> na voz, no copiloto, enfim, em tudo." E sobre aprender com cada pausa: "eu preciso realmente aprender".
> **Estado: pronta e testada, FORA DO AR. Montada sobre a versão 154. Publicar depende do OK dele. Nunca pausa nada sozinha.**

## O que muda

| Onde | Antes | Agora |
|---|---|---|
| Voz do caixa | "Hora de pausar a loja… Praça no limite: Duplas." | "Hora de pausar só Duplas, 33 itens. As outras praças estão abaixo do limite." |
| Cartão do termômetro | "Hora de pausar a loja" | "Hora de pausar só Duplas", e se não baixar em 15 min, a loja |
| Tela Praças | o painel "Pausar por praça" só existia na página antiga | painel novo: itens e limite de cada praça, o que pesa mais, a que parece pausada, a que pode voltar |
| Tatá | não sabia responder sobre pausa | "Preciso pausar alguma praça?", "fecho a loja?", "já posso reabrir?" |
| Balão do copiloto | "É o gargalo agora" com 6 itens | só a partir de 75% do limite medido da praça |

**Uma conta só** (`alvo`, em `../voz-setor-0201/termometro/pracas.js`): com a loja no limite, 1 ou 2 praças a 90% ou mais do
limite delas → pausar só elas. Nenhuma, ou 3 ou mais → a loja. Quinze minutos depois sem baixar → a loja.

## Aprender com cada pausa

`episodios.mjs` percebe sozinho, só no jantar: uma praça encheu; ela parou de receber pedido (ou a loja parou); em quantos minutos
esvaziou. Ninguém anota nada. As vezes em que ninguém pausou também contam: são a comparação. A tela só compara com 3 casos
de cada lado. Episódio com leitura perdida no meio fica fora da conta.

No servidor, uma tabela nova (`tabela.sql`, `pausa_praca_r1`) e uma rota (`/api/pausas-praca`) que só abre para quem já lê a
operação. Guarda praça, horários e contagens. Nenhum pedido, cliente ou pessoa: campo a mais é jogado fora.

## O que sabemos, o que não

- **Sabemos:** os limites de cada praça e o acerto do aviso (26 jantares, `Termometro_Pausa_Por_Praca.md`).
- **Hipótese:** que pausar só a praça resolve. Ninguém mediu. É o que o registro vai dizer.
- **Hipótese:** "parece pausada". O iFood não informa a pausa: é dedução (12 min, 8 pedidos sem ela e menos de 2% de chance de acaso).
- **Hipótese:** a margem de 90% e o teto de 2 praças. Escolha de desenho, sem noite real que prove.
- **Não conferido:** com que frequência vai dizer "só a praça" em vez de "a loja". Só há uma noite com itens por praça guardada
  aqui (30/12), e foi calma: nenhum aviso, antes e depois da mudança.
- **Não conferido:** a cópia da tela usada no teste é de 11/12; a do ar é mais nova e só abre com login.

## A fila na ordem do motoboy já existe

A TV do sushi já ordena por atraso, prazo e motoboy na loja. Simulada em 3.534 pedidos de jantar de dezembro: esperas de 15 min ou
mais, 18,3% no real, 11,5% seguindo a TV, 10,7% na ordem que eu tinha proposto. Não vale duplicar: vale seguir a TV.

## Provas

```bash
node testes/regras.mjs                                             # 22
node montar.mjs --historico <pracas.json> --saida <pasta fora do Git>
node --no-warnings testes/servidor.mjs <pasta>/pausa-praca-0201.js     # 19
node testes/tela.cjs --assets <assets do copiloto> --montado <pasta>   # 9, na tela de verdade, leitura inventada
```

Mais: voz 56 regras, 7 de servidor e 34 no navegador; 12 provas antigas do termômetro. Antes de mexer, a remontagem do termômetro
deu byte a byte o módulo que está no ar (`58d73738…`).

## Publicar e voltar

1. Conferir que a 154 ainda é a do ar. Se mudou, montar de novo sobre a nova.
2. Criar a tabela (`tabela.sql`). 3. Subir `termometro-2312.js`, `voz-setor-0201.js` e `pausa-praca-0201.js` (principal, importa
   `voz-setor-0201.js`) com os outros módulos iguais, ligações herdadas e arquivos do site mantidos. 4. A 0%, conferir, e a 100%.

**Desligar:** `PAUSA_PRACA=0` tira painel, Tatá e registro. Voz e cartão voltam com a versão anterior a 100%.
A saída do `montar.mjs` leva o histórico da loja: nunca entra no Git.
