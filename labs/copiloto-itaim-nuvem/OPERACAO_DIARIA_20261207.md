# DeliveryOS Itaim — uso diário (a partir de 07/12/2026)

Folha da equipe. Nenhum token, senha ou código de TV está aqui: os acessos são entregues pelo César, em pessoa.

## Endereços

| Para quem | Onde | Como entra |
|---|---|---|
| Equipe, Gerência e TVs | https://tata-delivery-os.tata-selecao.workers.dev | Login do próprio perfil (Salão, Delivery, Gerência). TV: `/tv` com o código da TV, gerado na Gerência. |
| Motoboy | https://tata-entregas-itaim.tata-selecao.workers.dev/rider-mobile/ | Aparelho já vinculado. |
| Caixa — Entregas | atalho **Entregas** no caixa (console local) | Perfil Operador. **Líder** e **Gerente** usam o próprio perfil para encerrar viagem. |
| Caixa — Copiloto e SAC | `http://127.0.0.1:5397/` e `/sac` no caixa | Só no caixa. |

## O que a equipe faz (e o que não precisa mais fazer)

1. **Pronto.** Marque Pronto no Gestor, como sempre. O DeliveryOS lê esse clique. Não marque de novo em outra tela.
2. **Aviso de sacolas.** Quando quiser avisar (antes, durante ou depois da expedição), use o gesto de um toque. A
   quantidade vem preenchida como **prevista**. Confira e envie.
   - **Prevista** não é **conferida**, e **aviso enviado** é outra coisa: a tela mostra os três separados.
   - Nada sai sozinho.
3. **SAC.** Cada conversa do dia mostra a situação do pedido no Gestor: estado, horários, previsão e número de itens.
   - **"Pedido não identificado"**: a conversa não tem pedido único no Gestor. Confira no próprio Gestor.
   - **"Leitura parcial"**: a lista do Gestor não foi lida até o fim. Role a lista no Gestor.
4. **Entregas.** A viagem termina no fluxo normal do motoboy.
   - O encerramento administrativo só aparece para **Líder** e **Gerente**, sempre com motivo.
   - O nome de quem encerrou fica gravado na linha do tempo.
5. **Impressões.** As sete opções e os ícones de bolha no Agora continuam iguais.
6. **Assistente e Foco.** O histórico cresce sozinho pela ponte do caixa, sem nenhuma tela aberta. As médias são reais.
   Sem dado, a tela diz que não há dado.
7. **Etiquetas.** O atalho abre o TATÁ OS oficial. A impressão física depende do agente do TATÁ OS, que está
   desligado.

## Hoje, uma vez: regularizar a viagem antiga (Líder)

1. No caixa, abra **Entregas** e entre com o perfil **Líder**.
2. Abra a viagem antiga que ficou aberta.
   - Só encerre se ela de fato terminou.
   - Na dúvida, pergunte ao motoboy antes.
3. Toque **Encerrar**, escreva o motivo (ex.: "viagem antiga não fechada no app") e confirme.
4. Na madrugada seguinte, a ficha de Entregas se instala sozinha, se não houver nenhuma viagem ativa. Se houver, tenta
   de novo na outra madrugada. Ninguém precisa fazer nada.

## Se algo parar

- **Entregas e o acesso HTTPS do motoboy** se recuperam sozinhos, pelas tarefas do caixa. O NetBird não é mais
  necessário.
- **Leitor do Delivery:** se parar, o supervisor do leitor reinicia sozinho. O rollback desta madrugada está guardado no
  caixa.
- **Nada de laboratório no caixa durante o expediente.**
