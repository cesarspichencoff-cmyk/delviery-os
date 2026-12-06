// Gera, no caixa, a cópia v2 do contrato a partir da v1 local (sha e0de4c47) e exige o sha da v2 do repositório.
// node gerar-contrato-v2.cjs <contrato-v1> <saida>
'use strict';const fs=require('fs'),{createHash}=require('crypto');const h=s=>createHash('sha256').update(s).digest('hex');
const [ent,sai]=process.argv.slice(2);let s=fs.readFileSync(ent,'utf8');if(h(s)!=='e0de4c4753a672395aeac6a70919eb750f668d8e27cce629333cdb0456881de7')throw Error('v1 desconhecida');
const um=(a,b)=>{if(s.split(a).length!==2)throw Error('ancora');s=s.replace(a,()=>b)};
um('||now-d.latest_observed_at>180000||!Array.isArray(d.orders)','||now-d.latest_observed_at>180000&&!releituraProvada(v,d,now)||!Array.isArray(d.orders)');
um('function validateDetailBase(v,now){',"// 06/12 (contrato v2): a lista vale pela última RELEITURA PROVADA, não só pela última MUDANÇA de pedido. A prova é a\n// delivery_health assinada do MESMO pacote, já validada acima por validHealth: recent_progress=true só existe com\n// HEALTHY e as duas idades inteiras <= 180 s. Vale o instante mais antigo entre o último sucesso e o checkpoint; precisa\n// estar a <= 180 s do relógio de quem valida e no mesmo dia da lista. Como a mudança já passou de 180 s, a releitura é\n// necessariamente posterior a ela. latest_observed_at continua sendo a última mudança; lista vazia continua inválida.\nconst releituraProvada=(v,d,now)=>{const h=v.delivery_health;if(h?.recent_progress!==true)return false;const reob=h.checked_at-1000*Math.max(h.last_success_s,h.checkpoint_s);return now-reob<=180000&&day(reob)===d.day};\n"+'function validateDetailBase(v,now){');
if(h(s)!=='eae6f4a24962c14622bd28a812b8c688dc39aabacc60c81061803759746b9bae')throw Error('v2 gerada difere: '+h(s));
fs.writeFileSync(sai,s);console.log('V2_OK',h(s));
