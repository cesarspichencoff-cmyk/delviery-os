# Publicar o Entregas na loja

Só com autorização do César para **esta** publicação. Entre 23h05 e 10h, sem viagem aberta.

`pacote.gz` é o desta publicação: `sha256 3f7beea90e31a8bf1ccc9847e35fac7d223b27a7e0453ea6650404d5edb4bce1`. Leva o mapa de
ruas, feito com OpenStreetMap e TomTom, publicados pela Overture Maps (ODbL 1.0), e com endereços do IBGE (Censo 2022).
Fontes e créditos em `docs/entregas/MAPA_DE_RUAS.md`.

## Aqui

```bash
node tools/entregas_publicar_itaim.cjs empacotar <receita.json> <cópia da pasta da loja> <mapa> pacote.gz
```

Precisa da árvore limpa. Devolve a impressão digital do pacote (`sha256`), que é o que se autoriza e se confere lá.

## No computador da loja

Leve `pacote.gz` e `tools/entregas_publicar_itaim.cjs`, confira a impressão dos dois e rode com o Node de lá:

| Comando | O que faz |
|---|---|
| `conferir pacote.gz <sha256>` | Só lê. `PODE_PUBLICAR` ou a lista do que impede. |
| `publicar=SIM pacote.gz <sha256>` | Guarda, troca, religa, prova e observa 45 segundos. |
| `voltar=SIM entregas-20261223` | Desfaz. Não confere horário nem viagem aberta: o app para por poucos segundos e as viagens continuam. |

Rode o `publicar` solto da conexão remota, com a saída num arquivo. Se a conexão cair, ele termina sozinho.

## O que ele responde

| Resposta | Situação da loja |
|---|---|
| `PUBLICADO` | Versão nova no ar, provada e observada. |
| `NADA_MUDOU` | Recusou antes de mexer. O motivo vem junto. |
| `VOLTOU_SOZINHO` | A nova falhou; a anterior está no ar, byte a byte. |
| `VOLTA_FALHOU` | A volta não terminou; o motivo vem em `volta`. Se só faltou o piloto subir, rodar `recuperar-entregas-itaim.cjs`. |

Para publicar com a loja aberta, quando o César mandar: `ENTREGAS_LOJA` aponta para um arquivo com
`{"fechada":["00:00","24:00"]}`. As outras travas continuam.

O registro fica em `publicacoes/<id>/estado.json`, e o que saiu em `publicacoes/<id>/antes`. Uma tentativa usada não se
repete: para tentar de novo, troque o `id` da receita.

## O que ele não toca

Banco, contas e códigos de acesso, termo de localização, GPS, portão (5196) e serviço crítico (8185).
