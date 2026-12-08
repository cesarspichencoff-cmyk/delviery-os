# Cofre do dono do banco 55436 do Itaim (D125)

Em 08/12 a senha do `deliveryos_owner` do cluster 55436 saiu do disco em claro. É a mesma senha gerada pela
preparação do laboratório em 26/10, e **nenhuma senha foi trocada**. Ela agora fica cifrada por DPAPI do usuário
Windows `Tata`, que roda os serviços, em `C:\Users\Tata\DeliveryOS-Ensaio\cofre-dono\dono-55436.dpapi`, com ACL
restrita. Ninguém precisa digitá-la.

## O que mudou no caixa

- `private-local.json` (raiz do laboratório):
  - o campo do dono saiu do arquivo;
  - os demais campos (crítico, assíncrono, piloto, aparelho, leitura, usuários) ficaram intactos;
  - a ACL agora é restrita.
- `pg-password.txt` (o pwfile do `initdb`) foi apagado. O valor está no cofre e na cópia de recuperação.
- Nenhum serviço em execução lê o campo do dono. Só as ferramentas de manutenção e de laboratório o leem.

## Manutenção do banco: como fica

Toda ferramenta que lia o campo do dono passa a rodar por `com-dono.cjs`. Ela roda igual a antes: o campo é posto
**em memória** na leitura de `private-local.json`, e nada é escrito.

```
node C:\Users\Tata\DeliveryOS-Ensaio\cofre-dono\com-dono.cjs <ferramenta.cjs> [argumentos de sempre]
```

- Prova de que a manutenção continua possível (só leitura, só booleanos):
  `node com-dono.cjs prova-manutencao.cjs`.
  - Sem `com-dono`: `campo_dono_visivel:false`.
  - Com `com-dono`: `dono_entra:true`.
- Conferir o cofre: `node cofre-dono.cjs conferir`. Ele abre o cofre, entra como dono e confirma que não há valor em
  claro e que as duas ACLs estão restritas.
- Banco do GPS (`retencao-0013\*.cmd`): `kit-com-dono-do-lab.cjs` já busca a senha no cofre. Se o cofre existir e não
  abrir, recusa; não procura a senha em outro lugar.

## Recuperação, do mais simples ao último recurso

1. **Cópia de recuperação no Foxxy** (cofre local do César, DPAPI do usuário dele), feita em 08/12 por envelope RSA
   de uso único. A chave privada e o envelope foram apagados.
   - Conferir: `node recuperacao-foxxy.cjs conferir`. Deve dar o mesmo sha16 do caixa (`f666d16aad60489a`).
   - Quando usar: se o cofre do caixa ficar ilegível, por perfil do Windows perdido ou senha do usuário redefinida por
     administrador.
   - Como usar: levar a cópia de volta ao caixa exige um envelope no sentido inverso, do Foxxy para o caixa.
     **Isso não está automatizado**; fazer com o César presente.
2. **Último recurso, só com autorização do César:** procedimento controlado no próprio cluster, com `pg_hba` em
   `trust` só para a conta local, por poucos minutos, e um `ALTER ROLE` para uma senha nova selada direto no cofre.
   - Isso **troca** a senha, por isso exige decisão humana explícita.
   - Não foi feito nem preparado como automático.

## Testes

- `teste-cofre-dono.cjs`: selar, conferir, envelope, retirar-claro e recusas, sem banco (`--sem-banco`).
- `retencao-0013/teste-kit-com-dono-do-lab.cjs`: o kit recebe a senha do cofre sem imprimi-la, e recusa quando o
  cofre não abre.
