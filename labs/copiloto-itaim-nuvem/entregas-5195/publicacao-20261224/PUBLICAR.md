# Consertos de 24/12

Só com autorização do César para **esta** publicação. O passo a passo é o de `../publicacao-20261223/PUBLICAR.md`, com o id
`entregas-20261224`.

`pacote.gz`: `sha256 9055148632600a657078ca3eb8b1a9bb4ccf578ca1af0f7e5afda4e5dcb77931`. São 35 arquivos do app (2 novos), do
código em `0a214010`. O mapa, o banco, as contas e o atalho de autorizar celular ficam como estão. O porquê de cada
conserto está na D158.

Ensaiado numa cópia da loja, com os programas de religar de lá:

- publicou e desfez, com a pasta voltando byte a byte; o app para por menos de um segundo e o serviço que recebe o GPS não para;
- quatro versões quebradas de propósito voltaram sozinhas, sem deixar diferença;
- o celular que espera autorização continua na lista depois de religar e depois de morto à força.

## O ícone do caixa

Outro ato, com autorização própria (Q-060). `entrar-caixa.cjs` deixa o ícone "TATA Entregas Itaim" entrado na conta do
Atendimento, pela própria tela de entrada: `conferir` só lê, `entrar=SIM` entra, `sair=SIM` desfaz. O código vai do cadastro da
loja direto para o navegador do ícone, na mesma máquina, e não aparece em lugar nenhum. Com a janela do ícone aberta, ele não
mexe. Ensaiado numa cópia da loja: entrar, conferir, repetir, sair, código antigo guardado, código errado e janela aberta.
