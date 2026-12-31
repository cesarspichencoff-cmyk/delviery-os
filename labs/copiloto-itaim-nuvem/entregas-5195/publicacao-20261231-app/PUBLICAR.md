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

**Falta:** o APK assinado com a chave guardada e o primeiro celular de verdade. Com chave de ensaio, ele instala, abre e se atualiza
sozinho num Android 14 simulado (D160).
