# Rota do motoboy, termo do GPS e leitura das telas (31/12)

Só com autorização do César para **esta** publicação. O passo a passo é o de `../publicacao-20261223/PUBLICAR.md`, com o id
`entregas-20261231`.

`pacote.gz`: `sha256 e24e927d6ac6653e9ce79eb7392d049fd2ca6d51a521499191171e526f402e14`. São 50 arquivos do app (7 novos), do código em
`afd10453`. Mapa de ruas, banco, contas, termo, chave do GPS, portão, serviço crítico e o atalho de autorizar ficam como estão. O
porquê está na D159.

Conferido na loja em 31/12, só leitura: os 308 arquivos do pacote de 24/12 estão lá, iguais. A base deste pacote é essa.

Ensaiado numa cópia da loja, com os programas de religar de lá:

- publicou em 51 s com 35 provas e nenhum aviso; desfez em 0,5 s, com a pasta voltando byte a byte; o serviço que recebe o GPS não
  parou. O app ficou fora 0,4 s **no ensaio**; em 24/12 o ensaio deu 0,9 s e a loja levou 12,4 s;
- quatro versões quebradas de propósito voltaram sozinhas, sem deixar diferença;
- depois de rotas mudadas e viagens desfeitas pela versão nova, a versão antiga volta e lê tudo: Console, mapa, folha do dia, folha
  do mês e as 28 linhas do tempo. Dá para desfazer mesmo depois de usada.

Depois de publicar: cada motoboy abre o app uma vez no próprio celular. Quem já está autorizado recebe o termo legível; ninguém
aceita por ele.
