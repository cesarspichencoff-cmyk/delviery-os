// Entrada da revisão 09/12-af (missão Central, César, 09/12): a w inteira + "Hoje na casa" (casa-af.mjs): cardápio do dia
// do TATÁ House (só leitura), avisos próprios da gerência e o estado honesto das escalas. Identidade, sessão, cookies e
// módulos são os MESMOS da w (base.quem usa a mesma regra da Central). Tabelas novas: avisos_af e cardapio_house_af
// (casa-af.mjs, schemaCasa), no mesmo D1. Segredo novo: HOUSE_LEITURA (a chave pública que o próprio site do House usa).
import w from './worker-revisao-0812-w.mjs';
import {casaAF} from './casa-af.mjs';
export default casaAF(w);
