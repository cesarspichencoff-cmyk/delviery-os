// Modo estação touch (08/12, Gerência · Estações e Telas). Só apresentação, NESTE aparelho: botões e navegação maiores
// para monitores 4:3 (1024 × 768), tela sempre acesa. Não muda conta, sessão, menu, permissão nem dado: quem entra continua
// sendo a conta coletiva do setor, pelo login de sempre; o servidor segue decidindo o que cada perfil vê.
// Liga pelo link da estação (…&estacao=touch-salao|touch-delivery) ou por Conta → Ligar modo estação touch. O login
// descarta o fim do link, por isso a escolha fica guardada no aparelho até alguém desligar.
export const CHAVE='tata.itaim.estacao-touch';
export const ESTACOES_TOUCH=Object.freeze(['touch-salao','touch-delivery']);
export function criarEstacaoTouch({doc=document,store=globalThis.localStorage,params}={}){
 const ler=()=>{try{const v=store?.getItem(CHAVE);return ESTACOES_TOUCH.includes(v)?v:null}catch{return null}};
 const gravar=v=>{try{v?store?.setItem(CHAVE,v):store?.removeItem(CHAVE)}catch{}};
 const ativo=()=>ler()!==null;
 const aplicar=()=>{const v=ler();doc.body?.classList.toggle('estacao-touch',!!v);if(v)doc.body?.setAttribute('data-estacao',v);else doc.body?.removeAttribute('data-estacao');
  const b=doc.getElementById?.('estacao-touch-alternar');if(b){b.textContent=v?'Desligar modo estação touch':'Ligar modo estação touch';b.setAttribute('aria-pressed',String(!!v))}
  const s=doc.getElementById?.('estacao-touch-status');if(s){s.hidden=!v;s.textContent=v?'Estação touch ligada':''}};
 const doLink=()=>{const e=params?.()?.get?.('estacao');if(ESTACOES_TOUCH.includes(e))gravar(e);aplicar()};
 doc.addEventListener('click',ev=>{if(!ev.target.closest?.('#estacao-touch-alternar'))return;ev.preventDefault();gravar(ativo()?null:(params?.()?.get?.('menu')==='salao'?'touch-salao':'touch-delivery'));aplicar()});
 globalThis.addEventListener?.('hashchange',doLink);
 doLink();
 return {ativo,aplicar};
}
