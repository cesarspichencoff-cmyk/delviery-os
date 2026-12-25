// Baixa um trecho de gravacao DIRETO do DVR, pela hora REAL (a do PC): sem SIM Next, sem tela, sem monitor. So leitura; o arquivo fica so no Lucas-PC.
// Uso: node clipe_dvr.js <A|B> <canal> "2026-12-22 21:55:00" <segundos> <saida.dav> [menor|principal]     (ligado pelo clipe_dvr.ps1, que poe o usuario comum do cofre no ambiente)
// Sem gravacao na imagem principal, busca sozinho a imagem menor (704x480), que em 11 cameras do gravador B roda 24 h desde 24/12 09:31. A resposta diz "imagem":"menor" quando foi ela.
// No fim: "menor" pede direto a menor; "principal" nunca troca (para quem mede em ponto fixo da imagem, como o vigia da porta).
// Mede o relogio do DVR na hora e corrige sozinho: o do .60 estava 3 min 28 s adiantado em 22/12, e sem corrigir o trecho sai errado.
// Gravacao de ANTES do acerto do relogio (23/12) continua com o carimbo antigo: relogio_dvr.json diz, por DVR, ate que hora real valia cada diferenca.
// Um login recusado = para na hora (5 erros bloqueiam o DVR por 30 min).
const http=require('http'),crypto=require('crypto'),fs=require('fs'),X=process.env,[,,d,canal,quando,seg,saida,qual]=process.argv,MAX=80e6;
const D={ip:X[`G_${d}_IP`]||{A:'192.168.0.52',B:'192.168.0.60'}[d],u:X[`G_${d}_U`],p:X[`G_${d}_P`]},porta=+X.G_PORTA||80;
if(!D.ip||!(canal>=1&&canal<=16)||!saida||!(seg>0&&seg<=900)||isNaN(new Date(quando))){console.log('uso: clipe_dvr.js <A|B> <canal 1-16> "AAAA-MM-DD hh:mm:ss" <segundos ate 900> <saida.dav> [menor|principal]');process.exit(1)}
if(!D.u){console.log('sem usuario comum no ambiente');process.exit(1)}
// {"B":[{"ate":"2026-12-23 02:43:00","desvio":208}]}: pedido que comeca antes de "ate" usa essa diferenca; depois da ultima, vale a medida agora
const antigo=(()=>{try{return(JSON.parse(fs.readFileSync(X.G_RELOGIO||__dirname+'/relogio_dvr.json','utf8'))[d]||[]).find(x=>new Date(quando)<new Date(x.ate))}catch(e){if(e.code!=='ENOENT')throw e}})();
const md5=s=>crypto.createHash('md5').update(s).digest('hex'),g=(w,k)=>(w.match(new RegExp(k+'="?([^",]*)'))||[])[1];
const loc=t=>{const e=new Date(t);return new Date(e-e.getTimezoneOffset()*6e4).toISOString().slice(0,19).replace('T',' ')};
const pede=(path,h,ok)=>new Promise((f,x)=>{const r=http.get({host:D.ip,port:porta,path,headers:h},s=>f(ok(s)));r.setTimeout(25e3,()=>r.destroy(Error('sem resposta')));r.on('error',x)});
const texto=s=>new Promise(f=>{let b='';s.setEncoding('latin1');s.on('data',x=>b+=x);s.on('end',()=>f({c:s.statusCode,b,w:s.headers['www-authenticate']}))});
async function com(path,ok){const a=await pede(path,{},texto);if(!a.w)throw Error('resposta '+a.c+' sem pedido de login');const re=g(a.w,'realm'),no=g(a.w,'nonce'),cn=crypto.randomBytes(8).toString('hex');
  const resp=md5(`${md5(`${D.u}:${re}:${D.p}`)}:${no}:00000001:${cn}:auth:${md5('GET:'+path)}`);
  return pede(path,{Authorization:`Digest username="${D.u}", realm="${re}", nonce="${no}", uri="${path}", response="${resp}", qop=auth, nc=00000001, cnonce="${cn}"`},ok)}
// carimbo de cada quadro DHAV: s | min<<6 | h<<12 | dia<<17 | mes<<22 | (ano-2000)<<26
const hora=t=>`${2000+(t>>>26)}-${[(t>>22)&15,(t>>17)&31].map(n=>String(n).padStart(2,'0')).join('-')} ${[(t>>12)&31,(t>>6)&63,t&63].map(n=>String(n).padStart(2,'0')).join(':')}`;
function resumo(b){let o=0,n=0,i=0,pri='',ult='',dentro=0;while(o+24<b.length){if(b.readUInt32LE(o)!==0x56414844){o++;continue}const L=b.readUInt32LE(o+12);if(L<32||o+L>b.length){o++;continue}
    if(b[o+4]===0xfd||b[o+4]===0xfc){n++;if(b[o+4]===0xfd)i++;ult=hora(b.readUInt32LE(o+16));pri=pri||ult}dentro+=L;o+=L}return{quadros:n,chave:i,pri,ult,aproveitado:b.length?Math.round(100*dentro/b.length):0}}
(async()=>{const t0=Date.now(),h=await com('/cgi-bin/global.cgi?action=getCurrentTime',texto),t1=Date.now();if(h.c!==200)throw Error('hora do DVR: resposta '+h.c);
  const agora=Math.round((new Date(h.b.split('=')[1].trim())-(t0+t1)/2)/1e3),desvio=antigo?antigo.desvio:agora,ini=+new Date(quando)+desvio*1e3,q=t=>encodeURIComponent(loc(t)),t2=Date.now();
  const baixa=tipo=>com(`/cgi-bin/loadfile.cgi?action=startLoad&channel=${canal}&startTime=${q(ini)}&endTime=${q(ini+seg*1e3)}&subtype=${tipo}`,s=>new Promise((f,x)=>{const P=[];let n=0;s.on('data',c=>{P.push(c);if((n+=c.length)>MAX)s.destroy(Error('passou de 80 MB'))});s.on('end',()=>f({c:s.statusCode,b:Buffer.concat(P)}));s.on('error',x)}).then(v=>v,e=>({c:0,b:Buffer.alloc(0),e:e.message})));
  let tipo=qual==='menor'?1:0,r=await baixa(tipo);if(!qual&&(r.c===400||(r.c===200&&!resumo(r.b).quadros))){const m=await baixa(1);if(m.c===200&&resumo(m.b).quadros){r=m;tipo=1}}
  if(r.c!==200)throw Error(`gravacao: resposta ${r.c} ${r.e||r.b.toString('latin1').slice(0,120).replace(/\s+/g,' ')}`);
  const m=resumo(r.b);if(!m.quadros)throw Error(`sem video nesse horario (${r.b.length} bytes: ${r.b.toString('latin1').slice(0,80).replace(/[^\x20-\x7e]+/g,' ')})`);
  fs.writeFileSync(saida,r.b);console.log(JSON.stringify({dvr:d,canal:+canal,...(tipo?{imagem:'menor'}:{}),relogio_do_dvr:`${desvio>=0?'+':''}${desvio} s`,...(antigo?{relogio_antigo:true}:{}),pedido_no_relogio_do_dvr:`${loc(ini)} +${seg} s`,veio:`${m.pri} a ${m.ult}`,quadros:m.quadros,kbps:Math.round(r.b.length*8/1e3/seg),MB:+(r.b.length/1e6).toFixed(1),levou_s:+((Date.now()-t2)/1e3).toFixed(1),aproveitado_pct:m.aproveitado}))
})().catch(e=>{console.log('ERRO',e.message);process.exit(2)});
