/*
 * iFood Widget: integra oficialmente o chat e as notificacoes ao Copiloto
 * SEM criar menu, SEM acessar token e SEM recursos externos sem aprovacao.
 * Desligado por padrao ate haver widget registrado e restaurante autorizado.
 * Fonte: https://developer.ifood.com.br/en-US/docs/food/guides/solutions/widget
 */
(function(){
'use strict';
const state={state:'AGUARDANDO_CONFIG_AUTORIZADA',loaded:false,unit:'ITAIM'};
const uid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const validate=c=>{
 if(!c||c.unidade!=='ITAIM'||c.authorized!==true||!uid(c.widgetId)||
  !Array.isArray(c.merchantIds)||c.merchantIds.length!==1||
  !c.merchantIds.every(uid)||typeof c.authorizationReference!=='string'||c.authorizationReference.length<6||
  typeof c.authorizedAt!=='string'||!Number.isFinite(Date.parse(c.authorizedAt)))
  return {valid:false,reason:'configuracao_ou_autorizacao_ausente'};
 return {valid:true};
};
function boot(config){
 const check=validate(config);
 if(!check.valid){state.state='AGUARDANDO_CONFIG_AUTORIZADA';state.reason=check.reason;return false}
 if(state.loaded||typeof document==='undefined')return false;
 const script=document.createElement('script');
 script.src='https://widgets.ifood.com.br/widget.js';script.async=true;
 script.onload=()=>{
  if(!window.iFoodWidget||typeof window.iFoodWidget.init!=='function'){state.state='BIBLIOTECA_INVALIDA';return}
  try{window.iFoodWidget.init({widgetId:config.widgetId,merchantIds:[config.merchantIds[0]]});
   state.state='INICIALIZADO_AGUARDANDO_AUTENTICACAO';}
  catch{state.state='FALHA_INICIALIZACAO'}
 };
 script.onerror=()=>{state.state='SCRIPT_INDISPONIVEL'};
 document.head.appendChild(script);
 state.state='CARREGANDO_WIDGET_OFICIAL';
 state.loaded=true;
 return true;
}
if(typeof module!=='undefined'&&module.exports)module.exports={validate,boot,state};
if(typeof window==='undefined')return;
Object.defineProperty(window,'__copilotoIfoodWidgetEstado',{value:state,configurable:false,writable:false});
boot(window.__DELIVERY_OS_WIDGET_IFOOD_AUTORIZADO__);
})();