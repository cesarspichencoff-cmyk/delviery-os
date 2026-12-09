// Q-049 (César, 09/12): "Preserve localmente os vínculos comprovados para evitar perdê-los quando o Gestor remover pedidos
// antigos." Roda NO CAIXA, chamado pelo capture depois que o order_context passou no contrato local.
// Guarda, só no caixa, um arquivo por dia (JSONL, só acrescenta) com o vínculo comprovado: ref e revisão do pedido, código
// curto do iFood, sequência Teknisa e a classe (correspondência comprovada ou complemento não lido). Nada de nome,
// telefone, endereço, item ou texto. Nunca sai do caixa; nunca altera o order_context; erro aqui nunca derruba o capture.
import fs from 'node:fs';import path from 'node:path';
export const DIR_PADRAO='C:/ProgramData/TataComandaReader/vinculos-comprovados';
const CLASSES=new Set(['correspondencia_comprovada','complemento_nao_lido_pela_teknisa']);
const diaSP=n=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(n);
const vistos=new Map(); // dia → Set(ref|revisão|sequência), carregado do arquivo na primeira vez
export function guardarVinculos(oc,delivery,agora=Date.now(),dir=DIR_PADRAO){
 if(!Array.isArray(oc)||!Array.isArray(delivery?.orders))return 0;
 const dia=diaSP(agora),arq=path.join(dir,dia+'.jsonl');
 if(!vistos.has(dia)){const s=new Set();try{for(const l of fs.readFileSync(arq,'utf8').split('\n'))if(l.trim()){const x=JSON.parse(l);s.add(x.ref+'|'+x.revision+'|'+x.sequence)}}catch{}vistos.clear();vistos.set(dia,s)}
 const s=vistos.get(dia),cod=new Map(delivery.orders.map(o=>[o.ref+'|'+o.revisao,o.codigo_curto])),novas=[];
 for(const c of oc){if(!CLASSES.has(c?.match)||typeof c.native_suffix!=='string'||!/^\d{3}$/.test(c.native_suffix)||!/^[a-f0-9]{24}$/.test(c.ref??'')||!/^[a-f0-9]{64}$/.test(c.revision??''))continue;
  const k=c.ref+'|'+c.revision+'|'+c.native_suffix;if(s.has(k))continue;const cc=cod.get(c.ref+'|'+c.revision);
  novas.push({dia,ref:c.ref,revision:c.revision,codigo_curto:typeof cc==='string'&&/^[A-Za-z0-9]{1,12}$/.test(cc)?cc:null,sequence:c.native_suffix,match:c.match,primeiro_visto:new Date(agora).toISOString()});s.add(k)}
 if(novas.length){fs.mkdirSync(dir,{recursive:true});fs.appendFileSync(arq,novas.map(x=>JSON.stringify(x)).join('\n')+'\n')}
 return novas.length;
}
