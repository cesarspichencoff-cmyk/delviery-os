# Voz da Tatá por perfil (19/12)

No ar desde 19/12 06:44 BRT: Cloudflare `tata-delivery-os`, versão `91b8e061-73a8-486c-b4bb-dfd0a8d01b85`
(base `abd873fa-6fce-4aa0-9764-4f27c8381395`, que segue guardada). Reverter: publicar `abd873fa` a 100%.

Como funciona: uma camada (`voz-perfil-1912.js`) importa o worker `worker-revisao-1212-ba.js` sem alterá-lo e só
acrescenta `bloco.min.js` (sha256 `10bc555f…ef14`) ao `/operacao-real.js` servido. O bloco:
- intercepta `speechSynthesis.speak` da voz original (`assistente-turno.js`, 13/12-be) nos perfis Touch e Caixa;
- lê a mesma resposta `/api/...` que a tela já recebe (nenhum pedido novo ao servidor) e usa `modeloExpedicao`;
- fala no máximo uma frase por vez pelas regras de `regras.mjs`;
- falha aberta: sem leitura, ou com leitura acima de 46 s, a voz original continua falando;
- botão no menu Conta: "Voz fala para: Touch do delivery / Caixa / Tudo (gerência)". O padrão é Touch quando o modo
  estação touch-delivery está ligado e Caixa nos outros aparelhos.

Provas: `node teste-regras.mjs` → 21/21; `python3 teste-navegador.py` → 12/12 (bloco legível e compacto).
No ar: a página carrega e o botão aparece (06:44). Não provado: falas reais em turno (a leitura estava pausada).
