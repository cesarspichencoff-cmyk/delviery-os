import {agora as __agoraLeitura} from './relogio-leitura.js';
import {termometroQuentes} from './termometro-quentes-r11.js';
import {productionVM,validProduction} from './production-tv-contract.js';
import {referenceProductName} from './nomes-referencia-v73.js';
import {telaKdsSushi} from './kds-sushi-itaim.js';
import {telaBoquetaQuentes} from './boqueta-quentes-itaim.js';
const views={'sushi-combinados':'Sushi · Combinados + Duplas','sushi-enrolados':'Sushi · Enrolados','boqueta-quentes':'Boqueta Quentes'};
export const productionRoute=t=>Object.hasOwn(views,t);
export function productionLinks(){return '<nav class="real-production-links" aria-label="Telas de produção">'+Object.entries(views).map(([t,n])=>'<a href="#/copiloto?unidade=ITAIM&tela='+t+'">'+n+'</a>').join('')+'</nav>'}
export function restoredProduction(v,tela,modo,now=__agoraLeitura()){
 if(!productionRoute(tela))return '';
 const valid=v?.schema==='deliveryos-real-viewmodels@1'&&v.unit==='ITAIM'&&v.demonstracao===false&&v.somente_leitura===true&&v.operational_authority===false&&Number.isSafeInteger(v.observed_at)&&v.observed_at<=now&&now-v.observed_at<=46000&&validProduction(v.production_tv,v.observed_at,now);
 const x=valid?v.production_tv:null,o=x?productionVM(x,v.observed_at,now,referenceProductName):null;
 const reason={CONFERENCE_INACTIVE:'A conferência da fonte original está inativa.',SHARED_WINDOW_UNVERIFIED:'A janela compartilhada de comandas não está confirmada.',PROJECTION_INVALID:'A projeção original não passou nas verificações de integridade.'}[x?.reason]??'Leitura original indisponível ou vencida.';
 const hot=tela==='boqueta-quentes'?termometroQuentes(v?.salao,o,now):'';const links=productionLinks()+'<p><a href="#/copiloto?unidade=ITAIM&menu=pracas">Voltar às Praças e consultar os dados disponíveis</a></p>';
 if(!o)return '<section class="real-card" data-restored-production="blocked"><h2>'+views[tela]+'</h2><p role="status">'+reason+' Não há fila confirmada nesta tela. Confira no Gestor e na comanda física.</p>'+links+hot+'</section>';
 const html=tela==='boqueta-quentes'?telaBoquetaQuentes(o):telaKdsSushi(o,tela==='sushi-enrolados'?'enrolados':'combinados',null,{demonstracao:false,modo:modo==='fila'?'fila':'tv',agora:now});
 return '<section data-restored-production="observed">'+links+'<p class="real-notice">Confira as observações na comanda.</p>'+hot+html+'</section>';
}