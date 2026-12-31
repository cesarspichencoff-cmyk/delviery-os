# Android: montar, assinar e entregar o aplicativo do motoboy

Atualizado em 31/12/2026 (D160). O [gate de campo](GATE_CAMPO_ANDROID_COPILOTO_2026-10-20.md) governa instalação e ensaio físico. O app
exige Android 8.0 (API 26) ou superior.

## Variantes

| Variante | Para quê | Limite |
|---|---|---|
| `debug` | bancada de emulador, com assinatura de desenvolvimento e endereços do emulador | não distribuir a motoboys: aceita certificado de usuário e depuração do WebView |
| `pilot` | a que vai para os celulares: pacote `br.com.tata.entregas.pilot` e TLS estrito | exige endereços HTTPS e a chave de campo |
| `release` | publicação futura | fora desta preparação |

## A chave

Uma chave só assina tudo o que vai para os celulares. Está guardada com o César; o lugar não se escreve aqui, porque o repositório é
público. Certificado SHA-256: `253639ebeab1a3f01bfda3a8309c4dfba33c34506ba1f2d59d1c2a27e4939460`.

- **Com ela**, a versão nova instala por cima: identidade do celular, autorização, aceite do termo e fila continuam.
- **Sem ela**, cada celular teria de desinstalar, instalar, ser autorizado e aceitar o termo de novo.
- Nunca entra no GitHub, em mensagem ou em registro. Cada uso pede o sim do César.

## Montar e conferir uma versão

```bash
export BASE=https://tata-entregas-itaim.tata-selecao.workers.dev PLAT="$BASE"
export VERSION_CODE=2026123101 VERSION_NAME=1.0.0-20261231-r55
# KS (chave em base64), KSP, KA e KP vêm de quem assina, só no ambiente deste comando
bash tools/android_compilar_assinar_piloto.sh /caminho/absoluto/da/saida
```

- `VERSION_CODE` só sobe: o Android recusa um número menor por cima. O nome ganha `-pilot` sozinho.
- Os dois endereços são o mesmo: a loja separa o que é tela e o que é plataforma (D101).
- O Gradle não recebe a chave. O roteiro alinha em 16 KB, assina e reprova se o pacote, a versão, o Android mínimo, o TLS, os endereços
  ou o certificado não forem os esperados.
- Sai uma pasta com `tata-entregas-<versão>.apk` e `versao.json`, tirado do próprio APK.

## Oferecer a versão na loja

No computador da loja, com o sim do César para **esta** versão:

| Comando | O que faz |
|---|---|
| `node entregas_app_na_loja.cjs conferir <pasta> <sha256 do versao.json>` | Só lê. Baixa, confere e diz se pode. |
| `node entregas_app_na_loja.cjs publicar=SIM <pasta> <sha256 do versao.json>` | Guarda a de antes, põe a nova e prova pelo portão. Nada reinicia. |
| `node entregas_app_na_loja.cjs voltar=SIM` | Volta a oferecer a de antes, ou nenhuma. |

`voltar` só alcança quem ainda não instalou. Para consertar um celular já atualizado, publica-se um número maior.

## Chegar aos celulares

- **Uma última vez à mão**, no Chrome do celular: `https://tata-entregas-itaim.tata-selecao.workers.dev/rider-mobile/app/`. Dentro do
  aplicativo antigo não funciona: ele não baixa arquivo.
- **Depois, sozinho:** olha a loja a cada 6 horas e dois minutos depois de sair da tela; troca só sem viagem aberta e com o aplicativo
  fora da tela. Pede uma vez "Permitir desta fonte". Sem essa permissão, ou no Android 11 e anteriores, pede um toque.
- Para a troca sem toque, o Android exige que o app mire uma versão recente do sistema: o `targetSdk` 34 de hoje serve até o Android 16. O
  Android 17 pede 35.

## Provas

| Onde | O quê |
|---|---|
| `npm run test:entregas:android` | regras do código, sem compilar |
| `npm run test:entregas:app-release` | o endereço da versão, a página de instalar e a ferramenta da loja, com servidor de verdade |
| `cd android && bash ./gradlew :app:testDebugUnitTest` | banco, fila, retirada, prazo da viagem e atualização, em JVM com Robolectric |
| GitHub Actions, **Entregas Android** | os testes acima e dez provas em celular simulado, do Android 8 ao 17, com chave descartável |

As provas em celular simulado: a versão nova entra sozinha por cima da antiga e a identidade do aparelho não muda; o pacote assinado
instala e abre; fila e cofre de credenciais; a tela do motoboy, e a de "sem conexão" quando a loja não responde; HTTPS direto, pelo
portão da loja e com queda de internet no meio.

O download do SDK depende de `dl.google.com`. Onde ele é bloqueado, só a primeira e a segunda linha da tabela rodam.

**Sem GitHub, numa máquina sem aceleração** (não existe `/dev/kvm`): o emulador liga com `ANDROID_I_WANT_MY_TCG=yes` e `-accel off`.
Abrir o aplicativo leva de 13 a 25 segundos. Dá para provar instalação, atualização, fila e cofre; a página não, porque o navegador
do Android quebra ali. Sem internet de fora, a rede só vale para as tarefas do aplicativo depois de
`adb shell settings put global captive_portal_mode 0`.

## O que nenhuma dessas provas alcança

Bateria, GPS em segundo plano no aparelho de verdade, marca que mata aplicativo em segundo plano e a mão do motoboy. Um teste em
emulador é evidência de emulador.

## Endereços de campo

`pilot` e `release` analisam a URI inteira: exigem HTTPS e host válido; recusam credencial, query, fragmento, porta inválida, loopback e
endereço do emulador. O erro não repete o endereço informado. `:app:verifyFieldEndpointPolicy` cobre 19 recusas e três aceites, sem consultar
DNS nem certificado. IP privado com HTTPS continua permitido.

## Pacote de bancada

O workflow **DeliveryOS Android event receipt** publica o artefato **android-bancada-nao-instalar-em-campo** (14 dias): dois APKs de
`debug`, `manifest.json` com `field_ready=false` e `LEIA-ME.txt`. Não leva chave privada, credencial nem configuração da loja.

O histórico da linha de novembro, com os ensaios de Android 8 e 17 aprovados em 19/11, está em
[APK](https://github.com/cesarspichencoff-cmyk/delviery-os/actions/runs/44468716336) e
[HTTPS](https://github.com/cesarspichencoff-cmyk/delviery-os/actions/runs/44468716321).
