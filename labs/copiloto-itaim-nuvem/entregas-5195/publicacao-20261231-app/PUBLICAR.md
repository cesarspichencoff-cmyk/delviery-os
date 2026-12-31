# O endereço do aplicativo novo (31/12)

Só com autorização do César para **esta** publicação. O passo a passo é o de `../publicacao-20261223/PUBLICAR.md`, com o id
`entregas-20261231-app`.

**O que muda na loja:** 12 arquivos do app (2 novos). Passa a existir `/rider-mobile/app/`, a página de instalar o aplicativo do motoboy;
a gerência vê em qual celular falta instalar; a tela do motoboy ganha "Ligar a localização de novo". Mapa, banco, contas, termo, chave
do GPS, portão, serviço crítico e atalhos ficam como estão. O porquê está na D160.

**A ordem, com o sim do César em cada passo:**

1. Publicar este pacote. Enquanto não houver versão a oferecer, a página não existe e nada muda para o motoboy.
2. Montar e assinar o aplicativo (`docs/entregas/pilot/ANDROID_BUILD.md`).
3. Oferecer a versão com `tools/entregas_app_na_loja.cjs`, copiada para `publicacoes\`. Nada reinicia.
4. Instalar em **um** celular, conferir, e só então nos outros.

`pacote.gz`: `sha256 5de410685fe75c525cf3c5e4e738e1726d1ee370cbfb1d1ba1ef294e773381bf`, do código em `1e09b907`. A base é a loja como a
publicação de 31/12 (D159) a deixou.

Ensaiado numa cópia da loja, com os programas de religar de lá:

- publicou em 51 s com 20 provas e nenhum aviso; o app ficou fora 0,4 s **no ensaio** (na loja, a de 31/12 levou 12,4 s); o serviço que
  recebe o GPS não parou. Desfez em 0,6 s, com a pasta voltando byte a byte;
- quatro versões quebradas de propósito voltaram sozinhas, sem deixar diferença;
- com um arquivo sorteado no lugar do APK: a ferramenta recusou antes do servidor novo, ofereceu depois dele, a página e o arquivo
  chegaram inteiros pelo portão, `voltar` tirou a oferta, e o servidor antigo voltou a funcionar com a pasta da versão lá.

**O aplicativo**, em `app/`: a r55, assinada em 31/12 com a chave guardada (certificado `253639eb…9460`), do código que passou nas onze
provas do GitHub (`39041018`, execução 52992488101). `versao.json`: `sha256
9186d60fcc10a6fe7ba9d145dd11c781de3a5d935a48f0e3c53ef929c32a3be9`; o APK: `sha256
e0bb34f20fa576c61019d17dadc69975f135191b23572e8c19ea8f611da9870d`. Este arquivo mesmo foi instalado e aberto num Android 14 simulado, sem
internet, para nada chegar à loja: abriu, com a versão certa, e disse "Sem conexão com a loja". Não leva senha, e-mail nem dado de cliente.

**Publicado em 31/12, às 14h20,** com o sim do César: 12 arquivos, 20 provas, nenhum aviso, 12,5 segundos fora do ar. O aplicativo entrou na
página às 14h21 e chega pelo endereço do celular com a mesma impressão digital. Para desfazer: `voltar=SIM entregas-20261231-app` no
servidor; `voltar=SIM` na ferramenta do aplicativo.

**Falta:** o primeiro celular de verdade.
