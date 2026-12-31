# TATÁ Entregas: o que funciona, o que trava e o que vem primeiro

Análise pedida pelo César em 30/12/2026. Fontes: banco e registros da loja (só leitura), folhas de dezembro, o código que está no
ar e o que está pronto para subir. Uso real olhado: 26 a 30/12, 16 viagens. **É pouco:** serve para achar o que trava, não para
dizer o que é típico.

## Em uma frase

As folhas estão boas e a rota passou a ser do motoboy. O que segura o produto hoje é **acesso**: o termo que não se lia no celular,
o caixa que não consegue entrar e um programa Android que ficou para trás e só se atualiza à mão.

*Atualizada no fim de 31/12: a chave do app dos celulares foi achada, guardada com o César. Nada precisa ser apagado.*

## 1. O que a operação mostrou

| Sinal | Medida | O que significa |
|---|---|---|
| Viagens com uma parada só | 14 de 16 | a tela antiga não deixava mudar nada com uma parada: por isso ninguém editou |
| Edições de rota | 0 | não era falta de vontade, era falta de caminho |
| Celulares mandando posição | 1 de 3 | os outros dois pararam antes: um no termo, um sem reabrir o app |
| Pontos por viagem, de quem está liberado | 62 a 360 | a captura funciona de ponta a ponta |
| Entregas confirmadas só na volta | em 3 dos 5 dias | o tempo de cada porta se perde; a folha diz "marcado só na volta" |
| Viagem esquecida aberta | 2, de 23 a 30/12 | o celular para de medir sozinho; encerrar ainda é de gente |
| Pedidos sem motoboy registrado | 3 em 23/12, 2 em 27/12, nenhum nos outros dias | o hábito pegou |
| Entrega contra o previsto | 24 min contra 19, em 13 entregas | o previsto conta só o caminho, não a porta |
| Última entrada do caixa nas folhas | 09/12 | as folhas existem e quase ninguém vê |
| Erros do servidor | 37 de 06 a 24/12; um depois, às 2h01 de 31/12 | são todos a mesma espera do banco; quase sumiu, não zerou |

## 2. O que foi consertado e está na loja desde 31/12, às 3h28

- **GPS:** o termo se lê, diz o que falta, e "voltar" não é recusar. Um aviso só no alto da tela leva ao próximo passo.
- **Rota:** incluir, tirar, trocar a ordem, informar endereço e pedir a melhor ordem, antes de sair e na rua, com uma parada ou cinco.
- **Gerência:** tira a parada que escolhe; vê quem já foi autorizado; nenhum pedido entregue volta para a lista.
- **Folhas e mapa:** contam a rota feita e mostram a hora do "Cheguei".
- **Tela aberta se renova sozinha**, com o motoboy parado.
- **Leitura:** quase todo rótulo de 9 a 11 pontos subiu para 11,5 ou mais, e o cinza fraco do Console e das folhas passou do mínimo de
  contraste. Uma prova mede isso em todas as telas, em computador e celular.

## 3. O que fazer primeiro, por ganho

| # | O quê | Ganho | Custo e risco | Depende de |
|---|---|---|---|---|
| 1 | Caixa entrar nas folhas com um clique (Q-060) | as folhas passam a ser vistas todo dia | quem usa aquele computador vê as entregas | **feito em 31/12** |
| 2 | Achar a chave do app dos celulares (Q-063) | sem ela nenhum conserto do programa Android chega | estava guardada com o César desde 19/12 | **achada em 31/12** |
| 3 | Somar o tempo da porta ao previsto (Q-066) | previsto que a operação reconhece | uma conta; muda todas as telas | sim do César |
| 4 | App que se atualiza sozinho (seção 5, D160) | acaba a instalação à mão | uma última instalação à mão por celular | **na página de instalar desde 31/12**; falta o primeiro celular de verdade |
| 5 | Folhas também fora da loja (Q-058) | ver o dia de qualquer lugar | leva dado de operação para a nuvem | sim do César |
| 6 | Avisar pedido novo no celular do motoboy | ninguém precisa abrir o app para saber | só no programa Android novo | item 4 |
| 7 | Perceber a volta pela posição | acaba a viagem esquecida aberta | a detecção existe, só em teste; começa calada, comparando com o toque | dois celulares medindo |
| 8 | Ligar a fila sem internet | "Cheguei" e "Entreguei" não se perdem no elevador | pronta e provada; falta a tela oferecer a volta sem sinal | terminar essa parte |
| 9 | Autorizar celular pela tela da gerência (Q-064) | não precisa ir ao computador da loja | permissão nova no banco | sim do César |
| 10 | Pagamento numa linha só (Q-062) | ficha mais curta na porta | mexe com cobrança | sim do César |

Menores, sem urgência: desfazer um "Cheguei" tocado errado; voltar a um cliente que não foi encontrado; manter o banco sempre
conectado (hoje o app solta a conexão depois de 10 s parado, e abrir outra, que leva 30 ms, às vezes passa de 5 s no computador
da loja e vira erro). Desde 19/12 nenhum celular recebeu esse erro; ele apareceu só dentro do computador da loja.

Com prazo: a limpeza dos registros de 90 dias começa a valer em 04/03/2027 (Q-059). E o repositório do código é **público**;
a recomendação segue sendo fechar.

## 4. Os relatórios

**Dia.** Responde o que foi pedido: quem levou o quê, km, tempo de cada entrega contra o previsto, quem ficou sem motoboy. O maior
limite não é a folha, é o registro: quando o motoboy marca tudo na volta, não há tempo por porta para mostrar, e a folha diz isso
em vez de inventar.

**Mês.** Faz quatro perguntas e se cala quando não há prova. Em dezembro, até o dia 29: o pedido típico esperou 34 min na loja e levou
27 na rua; 15 esperaram o motoboy voltar. Só 44 dos 113 pedidos do mês têm motoboy registrado; nos seis dias olhados de 23 a 30/12
ficaram cinco sem. Janeiro deve ser o primeiro mês que se lê inteiro. **Leitura, não conclusão:** com três motoboys e viagens de uma
parada, levar junto o que já espera encurta a fila. É o que a rota nova permite.

**O que não entra, de propósito:** nota, ranking ou comparação entre motoboys. Km do GPS com nome só com termo que avise (Q-057).

## 5. O app no celular: o que se atualiza sozinho

| Parte | Atualiza sozinha? | Como |
|---|---|---|
| Telas, textos, regras, folhas, mapa | **sim** | vêm da loja a cada abertura; depois desta publicação, também com o app já aberto |
| Programa Android: GPS, notificação, permissões | **não** na versão de 19/12; **sim** na nova (r55) | a nova confere a loja e troca sozinha, sem viagem aberta |

**Caminho para o programa Android:**
1. A chave da versão instalada em 19/12 está guardada com o César, e é ela que deixa instalar por cima sem apagar nada. O código
   daquela versão não foi achado: a nova sai do repositório, com as funções que a de 3/12 tinha a mais.
2. Gerar uma versão que sabe se atualizar e instalar à mão, uma última vez, em cada celular. Um endereço só, da própria loja, traz o
   botão de baixar e os três passos.
3. A versão nova também resolve o app aberto sem internet: em vez do erro do navegador, em inglês, ela diz "Sem conexão com a loja" e
   volta sozinha.
4. Dali em diante ela confere a loja quando não há viagem, baixa, confere a assinatura e instala. O Android permite sem toque para
   quem já se instalou dessa forma, se o app mirar uma versão recente do sistema
   ([PackageInstaller.SessionParams](https://developer.android.com/reference/android/content/pm/PackageInstaller.SessionParams)); quando não
   permitir, pede um toque.

**A chave é única.** Perdida, cada celular teria de desinstalar, instalar, ser autorizado e aceitar o termo de novo. Ela fica fora do
GitHub, que é público, e a pasta onde ela está não se compartilha.

**Regra do Google, com prazo em 2027 (Q-068).** Relida em 31/12, antes de gerar a versão. A
[página de perguntas](https://developer.android.com/developer-verification/guides/faq) diz que, no Brasil, instalação direta ainda está
fora: hoje nada bloqueia. O [guia geral](https://developer.android.com/developer-verification/guides) estende a regra a todos os apps
"em 2027", sem dia marcado. Quando valer, app sem cadastro **não se instala nem se atualiza**, a não ser que cada celular ligue um modo
avançado que leva um dia de espera. O cadastro resolve: o
[gratuito](https://developer.android.com/developer-verification/guides/limited-distribution) cobre até 50 celulares e é descrito para uso
sem fim comercial, então o caso da loja precisa ser confirmado; o completo custa US$ 25 e pede identidade. É do César, com a conta dele.

## 6. O que sabemos, o que é hipótese, o que falta

- **Sabemos:** a captura funciona no celular liberado; o termo saía ilegível; a rota não tinha caminho com uma parada nem na rua; o
  programa Android não se atualiza.
- **Hipótese:** o termo ilegível é a causa de o segundo celular não medir. Prova: o primeiro aceite depois da publicação.
- **Hipótese:** com o botão da vez no pé da tela, menos entregas serão marcadas todas na volta. Eram 10 de 28 viagens até 23/12.
- **Falta validar:** a rota nova com um motoboy de verdade, na rua, com pressa.
- **Risco:** a chave do app existe num lugar só. Uma segunda cópia, também fora do GitHub, resolve.
- **Próxima ação mais segura:** reabrir o app nos dois celulares, de casa mesmo, e ver o termo aceito.
- **Não fazer agora:** APK com chave nova, ranking de motoboy, mapa pago, aviso sonoro para a gerência a cada atraso.
