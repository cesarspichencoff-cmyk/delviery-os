// Entrada da revisão 08/12-u: a q inteira + as fontes do Organismo na página da operação (Q-043, autorizada pelo César
// em 08/12). A CSP de /operacao-real não tinha font-src, então caía em default-src 'self' e recusava as fontes embutidas
// (data:) de tokens/organismo-fonts.css: no ar, todas as áreas usavam a fonte substituta. Aqui só a página da operação,
// e só quando a CSP é EXATAMENTE a de antes, ganha "font-src 'self' data:". Script, estilo, imagem, conexão, frame e
// formulário seguem iguais. Nenhum segredo, tabela, binding ou rota nova.
// A Q-042 (hora prevista de volta e motoboys cadastrados da Central) entra pelo contrato dispatch-overview-itaim.mjs,
// que a q já usa e passou a aceitar os dois formatos.
import q from './worker-revisao-0712-q.mjs';
import {fontesOrganismo} from './fontes-organismo-u.mjs';

export default fontesOrganismo(q);
