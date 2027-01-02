import base from './termometro-2312.js';
import { __acessos0101 } from './worker-revisao-1212-ba.js';
import { comSalaoGestao } from './salao-gestao-0101.js';
import { CASA } from './salao-casa-0101.js';
// Salão 01/01/2027: leituras corrigidas, praças, garçons, previsões da casa, descontos e cortesias com conferência.
// Reverter: versão 75c358ac-f6a4-42d4-91cb-e0a46a12b6df a 100%, ou só a variável SALAO_GESTAO=0.
export default comSalaoGestao(base, { quem: (req, env, ctx) => __acessos0101.quem(req, env, ctx), telaSha: '8c1731a8bdf77c0e4ec5a5408a571dc0b665d352a7f0dd252f450a9853946f30', casa: CASA });
