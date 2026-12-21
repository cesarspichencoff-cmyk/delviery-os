// Procura textos (ASCII e UTF-16) dentro dos binarios/recursos do SIM Next, com contexto. Somente leitura.
// Uso: node achar_texto.js "Pinned|Fixar|Maximiz" [pasta]
const fs=require('fs'),path=require('path');const re=new RegExp(process.argv[2]||'Pinned','i');
const dir=process.argv[3]||'C:\\Program Files\\Intelbras\\SIMNext\\SIM Next';const vistos=new Set();
function* arquivos(d,n=0){ if(n>2)return; for(const f of fs.readdirSync(d)){const p=path.join(d,f);let s;try{s=fs.statSync(p)}catch(e){continue}
  if(s.isDirectory())yield* arquivos(p,n+1); else if(/\.(dll|exe|xaml|xml|json|resx|config|resources)$/i.test(f)&&s.size<60e6)yield p;}}
for(const f of arquivos(dir)){const b=fs.readFileSync(f);
  for(const txt of [b.toString('latin1'),b.toString('utf16le'),b.slice(1).toString('utf16le')]){
    const ss=txt.match(/[\x20-\x7E\u00C0-\u00FF]{4,}/g)||[];
    for(const s of ss){ if(re.test(s)){const k=path.basename(f)+'|'+s.slice(0,120); if(!vistos.has(k)){vistos.add(k); console.log(path.basename(f).padEnd(34),s.slice(0,160));}} } } }
console.log('--- total',vistos.size);
