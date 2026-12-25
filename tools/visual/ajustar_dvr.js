// Muda configuracao de UM DVR com guarda: so tabelas da lista, le o valor atual de cada chave, grava a volta, aplica, rele e confere.
// Usuario e senha SO por DVR_U/DVR_P. Uso:
//   node ajustar_dvr.js <ip> ler <Tabela> [filtro regex]          (so leitura)
//   node ajustar_dvr.js <ip> aplicar <arquivo.json> <motivo>       ({"Encode[0].MainFormat[0].Video.FPS":"15",...})
//   node ajustar_dvr.js <ip> desfazer <arquivo de volta.json>
const http=require('http'),crypto=require('crypto'),fs=require('fs');const[,,ip,modo,a1,a2]=process.argv;const{DVR_U:u,DVR_P:p}=process.env;const B='C:/TATA_Visual/backup_inicial/';
const OK=/^(ChannelTitle|Encode|SmartEncode|SmartMotionDetect|MotionDetect|NTP|VideoColor|VideoInOptions|VideoInSharpness|VideoInDenoise|Record|RecordMode|BlindDetect)[\[.]/;
const md5=s=>crypto.createHash('md5').update(s).digest('hex'),g=(w,k)=>(w.match(new RegExp(k+'="?([^",]*)'))||[])[1],ag=new http.Agent({keepAlive:false});
const cru=(path,h)=>new Promise(ok=>{const r=http.get({host:ip,path,headers:h||{},agent:ag,timeout:15000},x=>{const d=[];x.on('data',y=>d.push(y));x.on('end',()=>ok({c:x.statusCode,b:Buffer.concat(d).toString('utf8'),w:x.headers['www-authenticate']}))});r.on('timeout',()=>r.destroy());r.on('error',e=>ok({c:0,b:String(e.code)}))});
async function ped(path){let r=await cru(path);if(!r.w)return r;const re=g(r.w,'realm'),no=g(r.w,'nonce'),cn=crypto.randomBytes(8).toString('hex'),resp=md5(`${md5(`${u}:${re}:${p}`)}:${no}:00000001:${cn}:auth:${md5('GET:'+path)}`);
  r=await cru(path,{Authorization:`Digest username="${u}", realm="${re}", nonce="${no}", uri="${path}", response="${resp}", qop=auth, nc=00000001, cnonce="${cn}"`});if(r.c===401||r.c===0){console.log('RECUSADO/ERRO',r.c,'parei');process.exit(1)}return r}
const tab=async n=>{const r=await ped('/cgi-bin/configManager.cgi?action=getConfig&name='+n);if(r.c!==200)return null;const o={};for(const l of r.b.split(/\r?\n/)){const x=l.replace(/^table\./,''),i=x.indexOf('=');if(i>0)o[x.slice(0,i)]=x.slice(i+1)}return o};
const ler=async ks=>{const o={};for(const t of new Set(ks.map(k=>k.split(/[\[.]/)[0])))Object.assign(o,await tab(t));return Object.fromEntries(ks.map(k=>[k,o[k]]))};
async function por(novo,motivo){const ks=Object.keys(novo);const ruim=ks.filter(k=>!OK.test(k));if(ruim.length){console.log('chave fora da lista',ruim[0]);process.exit(1)}
  const antes=await ler(ks),falta=ks.filter(k=>antes[k]===undefined);if(falta.length){console.log('chave inexistente, nada feito:',falta.slice(0,3).join(' '));process.exit(1)}
  const mud=ks.filter(k=>antes[k]!==String(novo[k]));if(!mud.length){console.log('ja estava assim');return}
  const f=`${B}volta_${ip.split('.').pop()}_${new Date().toISOString().replace(/[-:]/g,'').slice(0,15)}.json`;fs.writeFileSync(f,JSON.stringify(Object.fromEntries(mud.map(k=>[k,antes[k]])),null,1));
  // no maximo 12 chaves por pedido e uma tabela so em cada um: o DVR responde OK e ignora a segunda tabela do mesmo pedido (visto em 24/12)
  const lotes=[];for(const k of mud){const t=k.split(/[\[.]/)[0],l=lotes[lotes.length-1];if(l&&l.t===t&&l.k.length<12)l.k.push(k);else lotes.push({t,k:[k]})}
  for(const{k:l}of lotes){const q=l.map(k=>k.replace(/\[/g,'%5B').replace(/\]/g,'%5D')+'='+encodeURIComponent(novo[k])).join('&');const r=await ped('/cgi-bin/configManager.cgi?action=setConfig&'+q);if(!/^OK/.test(r.b)){console.log('RECUSOU',r.c,r.b.trim().slice(0,150),'em',l[0],'| volta:',f);break}}
  const dep=await ler(mud);const nao=mud.filter(k=>dep[k]!==String(novo[k]));for(const k of mud.slice(0,40))console.log(`${k}: ${antes[k]} -> ${dep[k]}`);console.log(`${mud.length-nao.length}/${mud.length} conferidas | volta: ${f}`,nao.length?'NAO FICARAM: '+nao.join(' '):'');
  fs.appendFileSync('C:/TATA_Visual/evidencias/mudancas.log',`${new Date().toLocaleString('sv')} DVR ${ip} ${motivo||''}: ${mud.length-nao.length}/${mud.length} chaves, volta ${f}\r\n`,'utf16le')}
(async()=>{if(modo==='ler'){for(const t of a1.split(',')){const o=await tab(t);const k=o?Object.entries(o).filter(([x])=>!a2||new RegExp(a2).test(x)):[];console.log(`[${t}]`,o?k.map(([x,v])=>x.replace(t,'')+'='+v).join(' '):'nao existe')}}
 else if(modo==='caps'){const r=await ped('/cgi-bin/'+a1);console.log(r.c,r.b.split(/\r?\n/).filter(l=>!a2||new RegExp(a2).test(l)).join(' ').slice(0,6000))}
 else if(modo==='aplicar')await por(JSON.parse(fs.readFileSync(a1,'utf8')),a2);else if(modo==='desfazer')await por(JSON.parse(fs.readFileSync(a1,'utf8')),'desfazer');process.exit(0)})();
