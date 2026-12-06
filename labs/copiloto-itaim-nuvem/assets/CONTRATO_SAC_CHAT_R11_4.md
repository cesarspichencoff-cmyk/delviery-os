# Contrato SAC × chat do Gestor — R11.4 (`deliveryos-sac-chat@1`)

28/11/2026 · candidata R11.4 (laboratório, não publicada). Documento de trabalho: **não faz parte do pacote publicado**
(excluir `*.md` da publicação). Escrito sobre os fatos da fonte real informados pelo orquestrador em 27/11:
o robô lê a gaveta "Conversas" do Gestor **só no nível da lista** e nunca abre conversa (abrir marca como lida).

## 1. O que a fonte real entrega (FACT, informado) e o que ela NÃO entrega

| Por conversa (lista) | Lista inteira |
|---|---|
| `codigo` (4 dígitos), `hora` da última mensagem (`HH:MM`), `antiga` (dia anterior), `autor` da ÚLTIMA mensagem (`loja` = ícone de recibo; senão `cliente`), `nao_lidas` (selo), `trecho` (90 caracteres da última linha — fica no servidor) | `nao_lidas` total do selo da gaveta, `completa` (rolou até o fim) |

**Não existe** histórico por mensagem com horário. Logo o caminho `cobertura:"leitura"` (`conversas[].mensagens[{autor,em,texto}]`)
de `pendenciasDeMensagens` **nunca** será satisfeito; o contrato abaixo é da família `"previa"`, ampliada.

## 2. Transporte (onde a tela lê)

| # | Caminho | Quem serve | Situação |
|---|---|---|---|
| T1 | `globalThis.__copilotoAcoes.mensagens` | instalação da loja (Mooca), como hoje | existente — R11.3 já lê |
| T2 | `GET /api/sac/chat?unit_id=ITAIM` → `200` com o MESMO objeto; `503` com `{"schema":"deliveryos-sac-chat@1","unit_id":"ITAIM","estado_leitura":"indisponivel"}` quando o robô não tem leitura | **servidor da loja (5397)**, mesma origem da página, `Cache-Control: no-store` | **novo** (necessário para a página `operacao-real.html` servida na loja, que não carrega a instalação) |

A R11.4 tenta T1 e depois T2. **O chat nunca vai para o Cloudflare**: lá não existe T2 (404) e a central mostra
"chat lido só no computador do delivery do Itaim" + as ocorrências que vêm dos pedidos (dados que a tela já tem).

## 3. Forma exata

```json
{
  "schema": "deliveryos-sac-chat@1",
  "unit_id": "ITAIM",
  "cobertura": "previa",
  "nivel": "lista",
  "estado_leitura": "ok",
  "motivo": null,
  "lido_em": 1795900000000,
  "integral": true,
  "proveniencia": { "unit_id": "ITAIM", "verificada_servidor": true, "vinculo": "chave+revisao" },
  "nao_lidas_lista": 2,
  "contagens": { "total": 4, "nao_lida": 1, "aguardando_resposta": 1, "respondida": 2, "recebida": 0,
                 "vinculadas": 3, "sem_vinculo": 1, "antigas": 0 },
  "previas": [
    { "codigo": "4821", "hora": "19:42", "antiga": false, "autor": "cliente", "nao_lidas": 2, "trecho": "",
      "estado": "nao_lida", "assunto": { "id": "falta", "rotulo": "Falta de item" }, "ultima_em": 1795899720000,
      "vinculo": "unico", "chave_gestor": "<64 hex>", "revisao_gestor": "<revisão do Gestor>",
      "ref": "<24 hex>", "revisao": "<64 hex>" }
  ]
}
```

### 3.1 Campos do topo

| Campo | Obrigatório | Regra |
|---|---|---|
| `schema` | **sim (novo)** | exatamente `deliveryos-sac-chat@1` |
| `unit_id` | **sim (novo)** | `ITAIM`; qualquer outro valor → a tela descarta tudo |
| `cobertura` | sim (R11.3) | sempre `"previa"` (nível de lista) |
| `nivel` | **sim (novo)** | `"lista"` — declara que nenhuma conversa foi aberta |
| `estado_leitura` | **sim (novo)** | `ok` · `parcial` · `indisponivel` |
| `motivo` | não | texto curto sem dado de cliente (`aba_duplicada`, `gestor_fechado`, `robo_parado`, `erro_leitura`…) |
| `lido_em` | sim (R11.3) | epoch **ms** do fim da leitura da lista |
| `integral` | sim (R11.3) | `= completa` (a lista foi rolada até o fim) |
| `proveniencia` | sim (trava R11) | exatamente `{unit_id:'ITAIM', verificada_servidor:true, vinculo:'chave+revisao'}`, só quando o servidor conferiu a loja |
| `nao_lidas_lista` | **sim (novo)** | selo total da gaveta (conferência cruzada com a soma por conversa) |
| `contagens` | **sim (novo)** | partição: `nao_lida + aguardando_resposta + respondida + recebida = total`; `vinculadas + sem_vinculo = total` |
| `previas` | sim (R11.3) | uma entrada por conversa da lista |

### 3.2 Campos por conversa (`previas[i]`)

| Campo | Obrigatório | Regra |
|---|---|---|
| `codigo` | sim (R11.3) | `^[0-9]{4}$` |
| `hora` | sim (R11.3) | `HH:MM` da última mensagem, ou `null` |
| `antiga` | **sim (novo uso)** | `true` = mensagem de outro dia |
| `autor` | sim (R11.3) | `cliente` · `loja` · `ifood` · `desconhecido` (hoje a fonte só distingue `loja`/`cliente`) |
| `nao_lidas` | sim (R11.3) | inteiro ≥ 0 (selo da conversa) |
| `trecho` | sim (R11.3) | **sempre `""`** na tela (privacidade). A R11.4 nunca exibe nem classifica texto |
| `estado` | **sim (novo)** | ver 4.1 — exatamente um estado por conversa |
| `assunto` | **sim (novo, chave presente)** | `{id, rotulo}` calculado no servidor sobre a última linha **quando `autor = cliente`**; `null` nos demais. `id` ∈ `restricao` · `alteracao` · `endereco` · `falta` · `tempo` · `outro` (mesmas regras de `assuntoDaMensagem`) |
| `ultima_em` | **sim (novo, chave presente)** | epoch ms de `hora` no dia de `lido_em` (America/Sao_Paulo); `null` se `antiga` ou sem `hora` |
| `vinculo` | **sim (novo)** | `unico` (exatamente um pedido ativo do Itaim casa) · `sem_pedido` · `ambiguo` |
| `chave_gestor`, `revisao_gestor` | sim (R11.3) | preenchidos **só** com `vinculo = unico`; senão `null` |
| `ref`, `revisao` | não (novo) | chaves do MESMO pedido em `/api/operacao-real` (`delivery.orders[].ref` 24 hex, `.revisao` 64 hex). Sem elas, a página `operacao-real` conta a conversa, mas não cruza com produtos/praças |

## 4. Regras de derivação (servidor) — conferidas de novo na tela

### 4.1 Estado (partição)
```
estado = nao_lidas > 0      → "nao_lida"             (há mensagem do cliente que ninguém abriu)
       : autor == "cliente" → "aguardando_resposta"  (lida, última mensagem é do cliente)
       : autor == "loja"    → "respondida"           (última mensagem é da loja)
       :                      "recebida"             (na lista, autoria não comprovada: ifood/desconhecido)
```
"Recebida" na tela = **todas** as conversas da lista (o total); os quatro estados acima são a partição desse total.
Se o `estado` enviado divergir da regra, a tela usa `recebida` e marca "estado a conferir" — nunca inventa pressão.

### 4.2 Espera
Só para `nao_lida` e `aguardando_resposta`, com `ultima_em` finito: `floor((agora − ultima_em)/60000)` minutos
(precisão da lista: minuto). `antiga = true` → "desde outro dia". Respondida/recebida não têm espera.

## 5. Trava de validade na tela (tudo obrigatório)
1. `schema`, `unit_id = ITAIM`, `proveniencia` exata; `previas` é lista; `lido_em` finito, `lido_em ≤ agora + 60 s`.
2. **Atual:** `agora − lido_em ≤ 120 000 ms`. Fora disso a tela não mostra conversas nem contagens: "Última leitura do
   chat às HH:MM — antiga; confira no Gestor".
3. Vínculo usado só se `vinculo = unico` **e** a tela acha exatamente um pedido ativo com a mesma chave **e** a mesma
   revisão (`chave_gestor+revisao_gestor` nos dados da loja; `ref+revisao` em `operacao-real`) **e** o mesmo código.
   Qualquer divergência → a conversa aparece como "pedido não vinculado com segurança".
4. Conversa com `codigo` inválido ou repetido na lista → a leitura inteira vira "a conferir" (sem contagem).

## 6. Sinais de ausência (nunca viram zero)
| Situação | Como chega | O que a tela diz |
|---|---|---|
| Indisponível | T1/T2 ausentes, `503`, ou `estado_leitura = indisponivel` | "Chat sem leitura agora. Isso não quer dizer que ninguém está aguardando." |
| Velha | `agora − lido_em > 120 s` | "Última leitura do chat às HH:MM (antiga)." Sem números |
| Parcial | `integral = false` ou `estado_leitura = parcial` | números como "pelo menos N" + "lista do chat incompleta" |
| Vazia | `ok`, `integral = true`, `previas = []` | "Nenhuma conversa na lista do Gestor às HH:MM" (zero legítimo, F16) |
| Proveniência ausente | `proveniencia` diferente da exata | "Chat sem vínculo comprovado com o Itaim" — nada por conversa |

## 7. Cruzamento (feito na tela, com dados que ela já tem; nenhum campo novo)
- Pedido vinculado → etapa/prazo, cancelamento registrado, retenção do leitor, **produtos** (`itens[].produto × quantidade`),
  **praças** dos itens (`praca_referencia` / `previa_por_praca`), **observações** (`order_context.notes`, `observacao(oes)`,
  opções). As praças vêm dos dados (nenhuma lista fixa na tela).
- Encaminhamento exibido: `falta`/`alteracao`/`restricao` com pedido vinculado → "praças do pedido: …" como **contexto**
  (a categoria não identifica o item; não é responsabilidade de praça). Sem pedido vinculado → fica no SAC.
- Reclamação ≠ categoria do chat: a tela não chama nada de "reclamação" sem a categoria do servidor.

## 8. Privacidade
Nunca trafega para a tela: nome, telefone, endereço, texto da mensagem, id de cliente do iFood. `trecho` = `""`.
Nada do chat vai ao Cloudflare. A tela não grava nada do chat (sem localStorage/IndexedDB). Código de 4 dígitos,
hora, estado, categoria e contagens são os únicos dados por conversa.

## 9. Compatibilidade com a R11.3 (volta)
A R11.3 lê `cobertura:"previa"`, `proveniencia`, `lido_em` e `previas[]` com `codigo`, `chave_gestor`, `revisao_gestor`,
`trecho` (string), `autor`, `nao_lidas`, `hora`. Todos continuam presentes com o mesmo significado; os campos novos são
aditivos. `trecho:""` na R11.3 → assunto "Mensagem do cliente" (ela não inventa categoria).

## 10. O que as suítes da R11.4 conferem deste contrato (laboratório, fixtures)
Estados em partição e contagens coerentes; espera só para não lida/aguardando; velha/parcial/indisponível/vazia/sem
proveniência com os textos acima; vínculo só com chave+revisão+código; nenhum texto de cliente na tela; nenhum pedido
ao Cloudflare com dado de chat.
