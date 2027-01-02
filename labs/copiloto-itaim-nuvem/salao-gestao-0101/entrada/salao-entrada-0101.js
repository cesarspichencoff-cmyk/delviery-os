import base from './termometro-2312.js';
import { __acessos0101 } from './worker-revisao-1212-ba.js';
import { comSalaoGestao } from './salao-gestao-0101.js';
import { CASA } from './salao-casa-0101.js';
// Salão 01/01/2027: leituras corrigidas, praças, garçons, previsões da casa. 02/01: descontos e cortesias só na Gestão.
// Reverter: versão 4602aa0d-8852-4129-8652-2905b33513e5 a 100% (com desconto no Salão), 75c358ac-f6a4-42d4-91cb-e0a46a12b6df (antes de tudo),
// ou só a variável SALAO_GESTAO=0.
export default comSalaoGestao(base, { quem: (req, env, ctx) => __acessos0101.quem(req, env, ctx), telaSha: '4085b35a9c8de090235baa6e40e79557bb3c784ba952e95881b2225d805fe797', casa: CASA });
