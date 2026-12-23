# Mapa de ruas das entregas

Na loja desde 23/12/2026, 15h31, com a aprovação do César, que vale também para o Git (Q-056, D157). O arquivo vai dentro
do pacote da publicação, `labs/copiloto-itaim-nuvem/entregas-5195/publicacao-20261223/pacote.gz`. O gerador é
`tools/mapa_de_ruas.py` e o leitor, `src/entregas/foundation/dispatch-local-roads.ts`.

## Por que trocar

A previsão, o caminho no mapa e os km pelas ruas dependem de achar o endereço do pedido no mapa. O mapa que está na
loja tem 1.513 endereços e cobre o miolo do bairro. Dos 8 pedidos do app de 22/12, 7 ficaram fora dele, e por isso as
viagens quase não têm previsão gravada.

## 1. O que sabemos

| | Mapa de hoje | Mapa proposto |
|---|---|---|
| Alcance | miolo do bairro | 9,5 km em volta da loja |
| Endereços | 1.513 | 16.645 ruas, com 250.448 números guardados de 655.295 lidos |
| Tamanho | 1,6 MB | 7,4 MB |

Medido no mapa proposto com endereços do próprio cadastro que o arquivo não guardou:

| Distância da loja | Achou o endereço | Erro no meio | 9 em cada 10 até |
|---|---|---|---|
| até 3 km | 97,1% | 8 m | 21 m |
| 3 a 6 km | 96,7% | 7 m | 22 m |
| 6 a 13 km | 94,1% | 7 m | 20 m |

- Carrega em 0,8 s e ocupa 73 MB de memória. Uma viagem de seis paradas é calculada em menos de 0,6 s.
- Na única viagem com rota gravada na loja, a conta nova deu 14,1 km e a gravada tinha 14,05 km.
- Não usa pedido, cliente nem endereço da loja: só fonte pública. A mesma entrada gera sempre o mesmo arquivo.
- SHA-256 do arquivo proposto: `1e989f8f0212aa580401e8f5da7fff19df78db6df9c47c123d0e78da6561a33b`.

## Fontes e licença

| Dado | Origem | Licença |
|---|---|---|
| Ruas, mãos, conversões e semáforos | OpenStreetMap (05/12/2026) e TomTom, publicados pela Overture Maps, versão `2026-12-16.0` | ODbL: uso livre com crédito |
| Endereços | IBGE, Cadastro Nacional de Endereços, Censo 2022, publicados pela Overture Maps | dado público, **sem licença escrita do IBGE** |

O próprio mapa carrega o texto do crédito e as duas telas com mapa o mostram: "Ruas © OpenStreetMap e TomTom, via
Overture Maps (ODbL) · Endereços: IBGE, Censo 2022".

Sobre os endereços: a Overture os publica a partir da leitura do Decreto 8.777/2016 (dados abertos do governo federal);
o arquivo do IBGE não vem com licença anexada. Referências: https://docs.overturemaps.org/attribution ·
https://github.com/OvertureMaps/overture-providers/issues/50 ·
https://github.com/OvertureMaps/overture-providers/pull/52

## 2. O que é hipótese

- O tempo previsto usa velocidade fixa por tipo de rua, semáforo e 3 minutos por entrega. Não conhece trânsito, chuva
  nem portaria. Quem vai dizer se ele acerta é a folha do mês, comparando previsto e real.

## 3. O que falta validar

- Quantos pedidos reais são localizados antes e depois. A comparação roda na loja, no dia da instalação, e grava só a
  contagem.
- Ruas com o mesmo nome em bairros diferentes: o sistema recusa o endereço em vez de escolher.

## 4. Risco

- O código que está na loja hoje não lê este formato. Mapa e código novos entram juntos e, se algo falhar, voltam
  juntos.
- Licença dos endereços: baixo, por ser dado público, mas é decisão do César. **Sem os endereços**, o arquivo cai para
  cerca de 2,5 MB e só o endereço digitado à mão fora dos 1.513 antigos fica sem previsão: o pedido do app traz o ponto
  marcado pelo cliente e continua funcionando.

## 5. Próxima ação mais segura

Aprovar o mapa com os endereços do IBGE e instalar junto com a versão nova, com a loja fechada e volta automática.

## 6. O que não fazer agora

- Não ligar serviço de mapa pago nem mandar endereço de cliente para fora da loja.
- Não atualizar o mapa sozinho. Uma versão nova passa de novo pela comparação antes e depois.

## Como gerar de novo

```
python -I tools/mapa_de_ruas.py baixar <pasta>
python -I tools/mapa_de_ruas.py gerar <pasta> <saida.json>
```

Provas: `run-mapa-de-ruas-tests` (12), que compara o caminho com uma segunda conta escrita de outro jeito, confere que o
mapa antigo e o novo dão o mesmo trajeto e que gerador e sistema escrevem o nome da rua do mesmo jeito.
