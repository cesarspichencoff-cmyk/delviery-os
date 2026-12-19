# Central Itaim · voz, impressão, motoboy/expedição, menu e curso — regras (19/12)

Pedido do César (19/12 05:45). Divisão decidida por ele: **esta sessão desenha as regras e os testes de aceite; a sessão
do Foxxy, que tem o código vivo, implementa.** Nada aqui foi implementado ou medido no código vivo. Onde há número
padrão (minutos, limites), ele é ajustável e está marcado como **padrão proposto**.

Ponto de partida: atualização da outra sessão (`CHECKPOINT_AUDITORIA_1912_0543.md`): duas sacolas corrigido (15/15),
leitor estável, entregas saudáveis, salão de sexta de volta. Pendente lá: velocidade do Pronto, impressão física pelo
touch e entrada de pedidos elegíveis no expediente. As regras abaixo **não** desfazem nada disso.

---

## 1. Voz — falar pouco, falar certo, por usuário

### O problema
A voz fala várias coisas ao mesmo tempo e repete. Polui o ambiente e a equipe aprende a ignorar, o que anula o aviso
que importa.

### Princípios (valem para todo perfil)

1. **Cada perfil só ouve a sua lista.** O que não está na lista do perfil é silêncio, mesmo que apareça na tela.
2. **Uma voz por vez.** Fila única por aparelho, sem sobreposição. Entre duas falas, no mínimo **20 s** (padrão
   proposto). Se várias coisas do mesmo tipo vencem juntas, vira **uma frase**: "Comandas 58, 62 e 71: motoboy
   esperando." No máximo 3 números por frase; o resto fica na tela.
3. **Fala na mudança, não no estado.** Um item é falado quando **entra** na regra e quando **piora de degrau**
   (escala definida em cada regra). Nunca a cada leitura. Resolver é silencioso.
4. **Prioridade:** crítico > atenção > informação. Um crítico novo passa à frente da fila; uma informação vencida há
   mais de 2 min é descartada, não falada atrasada.
5. **Só fala o que foi observado agora.** Leitura com mais de 2 min ou em pausa programada = nenhuma fala sobre
   pedidos. Uma única frase "Leitura parada" quando a leitura para **em expediente** (só caixa), e silêncio depois.
6. **Frase curta e fixa.** Número primeiro, até ~8 palavras, sempre o mesmo molde por regra (o ouvido aprende o
   molde e para de precisar prestar atenção ao resto). Número iFood de 4 dígitos é lido em pares ("treze, trinta e
   nove"); número Teknisa é lido como número ("comanda cinquenta e oito").
7. **Silenciar por toque.** Tocar no aviso na tela cala aquele item até ele piorar de degrau. Botão "Silenciar 10 min"
   por aparelho. Nada de som fora do expediente.
8. **Som antes da voz só no crítico** (um toque curto). Atenção e informação: só voz, volume menor.

### Perfil Touch do delivery (montagem/expedição)

| # | Quando | Identifica por | Frase (molde) | Repete quando |
|---|---|---|---|---|
| T1 | Motoboy **na loja há 15 min** e o pedido ainda não saiu | **Comanda Teknisa**, na ordem da sequência Teknisa (menor primeiro) | "Comanda 58: motoboy esperando há 15 minutos." | 25 e 35 min (degraus), depois só na tela |
| T2 | Praça **sobrecarregada**: carga da praça ≥ 1,5× a média dela na mesma faixa de horário e dia da semana, por 2 leituras seguidas | Nome da praça | "Enrolados sobrecarregado: 34 itens, o dobro do normal." | No máximo 1 vez a cada 15 min por praça; de novo só se passar de 2× |
| T3 | **60 pedidos em preparo** | — | "60 pedidos em preparo." | Rearma só abaixo de 55 |
| T4 | **70 pedidos em preparo** | — | "70 em preparo. Ver se fecha o iFood. 6 atrasados, Enrolados sobrecarregado." | A cada +5 acima de 70, ou a cada 10 min enquanto ≥ 70; rearma abaixo de 65 |

Fora da lista do touch (silêncio): pronto parado, mensagens, sacolas, previsões, salão.

### Perfil Caixa

| # | Quando | Identifica por | Frase (molde) | Repete quando |
|---|---|---|---|---|
| C1 | Pedido **pronto há 10 min** (padrão proposto) sem motoboy alocado | **Número iFood** | "iFood 13 39 pronto há 10 minutos." | 20 min, depois só na tela |
| C2 | Motoboy **alocado**, pedido **pronto** e **não retirado** há 8 min (padrão proposto) | **Número iFood** | "iFood 83 12: motoboy alocado, pedido não retirado." | 15 min, depois só na tela |
| C3 | **Atraso crítico**: 15 min além do prazo prometido ao cliente (padrão proposto; usar a classe "crítico" do sistema se já existir) | **Comanda Teknisa** | "Atraso crítico: comanda 62." | A cada +10 min, até 2 vezes |
| C4 | 60 e 70 em preparo (mesma regra T3/T4) | — | mesma frase | mesma regra |
| C5 | Leitura parou em expediente | — | "Leitura parada." | Uma vez; volta a falar só quando a leitura voltar e parar de novo |

### Perfil Gerência (celular)
Sem voz por padrão. Toque curto apenas para T4/C4 (70+) e C5. Pode ligar a voz do caixa se quiser.

### Testes de aceite da voz

- **A1** 3 pedidos cruzam T1 na mesma leitura (comandas 71, 58, 62) → uma fala: "Comandas 58, 62 e 71: motoboy
  esperando." (ordenado pela sequência Teknisa).
- **A2** Um pedido em T1 por 14 leituras seguidas sem piorar → falado **uma** vez.
- **A3** No touch, um pedido pronto parado há 30 min → **silêncio** (não é do touch).
- **A4** No caixa, C1 e C3 vencem juntos → C3 (crítico) fala primeiro, depois de 20 s fala C1.
- **A5** Leitura com 3 min → nenhuma fala de pedido; no caixa, uma única "Leitura parada".
- **A6** Em preparo oscila 69→71→69→71 → "70 em preparo…" falado **uma** vez (histerese).
- **A7** Tocar no aviso de T1 da comanda 58 → silêncio até o degrau de 25 min.
- **A8** Pausa programada / fora do expediente → zero falas em 30 min de teste.
- **A9** Medida de campo: em 1 h de almoço, contar falas por perfil. Meta: touch ≤ 12/h, caixa ≤ 15/h, nenhuma
  sobreposição. Registrar a contagem real.

---

## 2. Impressão — em lista, rápida, com a opção dos pratos rápidos

### P1 · Em lista, sem cortar papel por papel

- Uma ação de imprimir = **um trabalho de impressão**, com **um corte só no fim**.
- Pedidos em sequência, separados por uma linha tracejada com o cabeçalho: `Comanda 058 · iFood 1339 · 14 min`.
- Ordem: sequência Teknisa (mais antigo primeiro).
- "Um por papel" continua existindo como opção, **desligada por padrão**.
- Vale para toda impressora (bancada, touch, caixa).

### P2 · Opção nova: "Pratos rápidos"
Uma opção só (decisão do César: não precisa separar em três). O pedido entra se:

1. tem **pelo menos um** item rápido: **Baterá de Salmão, Baterá de Spicy Tuna, Carpaccio de Polvo Espanhol,
   Carpaccio de Salmão Trufado, Combinado Kids** (lista por produto, não por praça: no cardápio, batera está em
   enrolados, carpaccio em duplas e kids em combinados — `data/cardapio_knowledge_seed.json`); e
2. **todos** os outros itens de produção são **quentes** (praças `cozinha_quentes`/`enrolados_quentes`) ou
   **enrolados** (praça `enrolados`). Bebidas não contam (não bloqueiam).
- Cobre os três casos citados: só os rápidos; quentes + rápidos; enrolados + rápidos.
- **Para confirmar com o César:** pedido com quentes **e** enrolados **e** um rápido entra? A regra acima diz que sim.
  Sobremesa bloqueia ou não? A regra acima diz que **bloqueia** (fica fora até ele decidir).
- Lista de produtos rápidos editável num lugar só (não espalhada pelo código).

### P3 · Velocidade
Metas (medidas do toque até o resultado):

| Ação | Tela confirma | Resultado real | Como medir |
|---|---|---|---|
| Pronto no iFood | ≤ 1 s (estado "enviando") | registro no Gestor ≤ 3 s em 95% | carimbo em cada etapa: toque → nuvem aceitou → agente pegou → Gestor confirmou |
| Duas sacolas | ≤ 1 s | aviso enviado ≤ 3 s em 95% | idem |
| Imprimir | ≤ 1 s | papel saindo ≤ 3 s em 95% | toque → nuvem → agente pegou → spool da impressora |

- Se o agente do computador busca trabalho **por intervalo** (polling), esse intervalo é o atraso mínimo. Trocar por
  aviso imediato (conexão aberta / long-poll) ou chamar o agente direto pela rede local quando o touch está na loja.
- Prioridade na fila: Pronto e duas sacolas passam na frente de qualquer impressão e de qualquer leitura.

### Testes de aceite da impressão

- **B1** Imprimir 6 pedidos → 1 trabalho no spool, 1 corte, 6 blocos na ordem Teknisa.
- **B2** Pratos rápidos com: (a) só Combinado Kids → entra; (b) Hot roll + Baterá de Salmão → entra; (c) Uramaki +
  Carpaccio → entra; (d) Carpaccio + Temaki da praça de duplas → **não** entra; (e) só quentes → **não** entra;
  (f) Carpaccio + refrigerante → entra.
- **B3** 20 impressões seguidas no almoço → registrar p50 e p95 do toque ao papel. Meta p95 ≤ 3 s.
- **B4** 20 "Pronto" seguidos → p95 ≤ 3 s até a confirmação no Gestor, com os carimbos registrados.

---

## 3. Motoboy (APK) e expedição

### M1 · "Abrir rota" não faz nada
Causa mais provável (hipótese, não reproduzida): dentro do WebView do app, link de mapa (`https://maps…`, `geo:`,
`waze://`) não abre outro app sem tratamento no Kotlin (mesma família do `confirm()` que o WebView cancelava em
silêncio — D92).

- Interceptar esses links no `shouldOverrideUrlLoading` e abrir com `Intent.ACTION_VIEW` (Google Maps; Waze se
  instalado; navegador como último recurso).
- **Prova obrigatória em aparelho físico:** tocar "Abrir rota" abre o mapa com o destino certo. Emulador não basta.

### M2 · Versão e atualização do APK

- O app mostra a própria versão na tela e, se estiver mais velho que o mínimo aceito pela nuvem, mostra "Atualize o
  app" com o link do APK novo, em vez de funcionar pela metade.
- Um APK novo só vai para os motoboys depois de passar o roteiro físico (`docs/etapa-4-8/FIELD-GATE-ANDROID.md`).

### M3 · Acompanhar

- Durante a viagem do motoboy da casa: posição no "Mapa ao vivo", última posição com horário, e alerta na Central
  se a posição ficar velha (> 3 min) com a viagem em rota.
- Motoboy do iFood: não temos GPS dele; mostrar só os estados que o Gestor informa (alocado, chegou, retirou).

### M4 · Expedição: casa e iFood são coisas diferentes
Mesma tela, duas faixas, nunca misturadas numa lista:

- **Entregadores da casa:** um cartão por motoboy, com as paradas em ordem, saída, posição e previsão de volta.
- **Entregadores iFood:** um cartão por pedido, com o estado do entregador (alocado → chegou → retirou) e há quanto tempo.
- No topo: "Casa 3 em rota · iFood 5 aguardando retirada". Filtro "Casa | iFood | Todos" (padrão: Todos, em duas faixas).

### Testes de aceite

- **D1** Aparelho físico, viagem real ou de teste: "Abrir rota" abre o mapa no destino em ≤ 2 s.
- **D2** APK velho → tela "Atualize o app"; APK novo → entra normal.
- **D3** Expedição com 2 viagens da casa e 4 pedidos iFood → duas faixas separadas, contagens certas, nenhum pedido
  iFood dentro do cartão de motoboy da casa.

---

## 4. Menu — abrir no que o perfil usa, sem repetição

Observado nas aulas (17/12): "Entregas" aparece em pelo menos três lugares (aplicativos, atalho de texto e
navegação lateral); "Mapa ao vivo", "Central de acompanhamento" e "Console" ficam todos visíveis na abertura.
Regras:

1. A Central abre **direto na tela do perfil** (touch → montagem/expedição; caixa → pedidos/pronto; gerência →
   Agora). Sem tela de escolha no meio.
2. Cada destino aparece **uma vez** no menu. Atalho duplicado sai.
3. No máximo **5 itens** visíveis por perfil; o resto em "Mais".
4. Itens de laboratório/gerência (console, treinamento de etiquetas, rastreabilidade) só no perfil gerência.
- **E1** Contar destinos por perfil antes/depois e listar os duplicados removidos (contagem exata, não "parece mais limpo").

---

## 5. Curso em vídeo — refazer com o leitor ligado

Revisão das 16 aulas (`TATA_Central_Completo.zip`, gravadas 17/12):

| Aula | O que aparece | Precisa refazer |
|---|---|---|
| 01 Acesso | login, vínculo | não |
| 02 A fila está vazia? | 07:53, "pausa programada", tudo 0 | **sim** |
| 03 O que falta na montagem? | praças "sem leitura" | **sim** |
| 04 O que priorizar? (Kai) | Kai "sem a lista de preparo" | **sim** |
| 05 Comanda e iFood | comanda impressa de 21:13 (caso real) | não |
| 06 Pronto | 0000 / caso de recusa | parcial (mostrar um Pronto aceito) |
| 07 Duas sacolas | "pausa programada" | **sim** |
| 08 Atendimento | leitura parcial, nenhuma conversa | **sim** |
| 09 Sinais do turno | todos os sinais "—" | **sim** |
| 10 Impressão | "indisponível nesta leitura", 0 pedidos | **sim** (e já com lista + pratos rápidos) |
| 11 Entregas | "Nenhuma viagem ativa", mapa só com a loja | **sim** (e já com casa × iFood) |
| 12 Som | ajuste de tons | **sim**, depois da voz nova |
| 13–16 Previsão/relatórios | com dados | não |

Roteiro de gravação: gravar a tela **durante o almoço de sábado ou domingo (12h–14h)**, com o leitor ligado, uma
gravação contínua de 2–3 min por aula, mostrando o caso de verdade (fila cheia, praça sobrecarregada, motoboy
esperando, impressão saindo). Privacidade: borrar nome e telefone de cliente antes de editar. Cada aula termina
com a pergunta e a resposta na tela ("Quantos pedidos estão atrasados? → 4, o mais antigo é a comanda 58").
Aulas 10, 11 e 12 só depois que P1/P2, M4 e a voz nova estiverem no ar, senão o curso nasce velho.

---

## Ordem sugerida para a sessão do Foxxy

1. Voz (seção 1) — maior irritação diária, risco baixo (só filtra e agrupa o que já existe).
2. Impressão em lista + pratos rápidos + medição de velocidade (seção 2) — junto com a pendência de velocidade do
   Pronto que ela já tem.
3. Expedição em duas faixas e menu (seções 3-M4 e 4).
4. APK: abrir rota + versão mínima, com prova em aparelho físico (seção 3-M1/M2).
5. Regravar aulas 02–04 e 07–09 já; 10–12 depois das mudanças.

Cada item: reproduzir antes, corrigir, testes de aceite acima com contagem real, backup/rollback, sem custo novo.
