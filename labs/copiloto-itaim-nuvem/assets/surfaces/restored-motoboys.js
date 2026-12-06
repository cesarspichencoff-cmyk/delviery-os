import {agora as __agoraLeitura} from './relogio-leitura.js';
import {painelDosMotoboys} from './painel-motoboys.js';
import {toMotoboysVM} from './motoboys-tv-contract.js';
export function restoredMotoboys(v,now=__agoraLeitura(),tv=false){
 const valid=v?.schema==='deliveryos-real-viewmodels@1'&&v.unit==='ITAIM'&&v.demonstracao===false&&v.somente_leitura===true&&v.operational_authority===false&&Number.isSafeInteger(v.observed_at)&&v.observed_at<=now&&now-v.observed_at<=46000;
 const o=valid?toMotoboysVM(v.motoboys_tv,v.observed_at,now):null;
 const html=painelDosMotoboys(o,now).replace('Nenhum entregador esperando agora.','Nenhum entregador em espera identificado nesta leitura.').replace('Quando o iFood registrar sua chegada, seu pedido aparece aqui.','A cobertura é parcial; confira o Gestor se houver alguém aguardando.');
 return '<section data-restored-motoboys>'+(!tv?'<p><a href="#/copiloto?unidade=ITAIM&menu=motoboys&tela=motoboys" target="_blank" rel="noopener">Abrir painel para entregadores (TV)</a> · <a href="#/copiloto?unidade=ITAIM&menu=rua">Expedição</a></p>':'<a class="pm-voltar" href="#/copiloto?unidade=ITAIM&menu=motoboys">Voltar ao Copiloto</a>')+html+'<p class="pm-limite">Chegadas registradas no iFood.</p></section>';
}
