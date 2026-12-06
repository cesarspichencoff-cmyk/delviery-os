import {friendlyName} from './tata-cadastro-28nov.js';
import {referenceProductName} from './nomes-referencia-v73.js';
export function salonProduct(i){const name=(typeof i?.produto==='string'?i.produto:'').replace(/\s*·\s*ref\.\s*V73\s*$/i,'').trim(),code=i?.sku??(/^SKU\s+([0-9.]+)$/i.exec(name)?.[1]??null),catalog=friendlyName(code)??referenceProductName(code);return catalog??(name&&!/^SKU\s/i.test(name)?name:'Produto a conferir');}
