// Gera servidor/tv-ativos-k.mjs: o fecho de imports estáticos de assets/tv-quadro.js + as duas folhas de estilo da TV.
// A rota /tv/a/ só serve esta lista. Import dinâmico, URL absoluta ou caminho fora de assets/ reprovam a geração.
// Uso: node revisao-0712-k/fecho-tv.mjs [--conferir]   (--conferir: falha se o arquivo gerado estiver desatualizado)
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const raiz=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),assets=path.join(raiz,'assets');
const TIPOS={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const visto=new Set(),fila=['tv-quadro.js'];
while(fila.length){const rel=fila.shift();if(visto.has(rel))continue;visto.add(rel);
 const f=path.join(assets,rel);if(!fs.existsSync(f))throw Error('ausente: '+rel);const s=fs.readFileSync(f,'utf8');
 if(/\bimport\s*\(/.test(s))throw Error('import dinâmico em '+rel);
 for(const m of s.matchAll(/(?:^|[;\n}])\s*(?:import|export)\s*(?:[\w*{}\s,$]*?\s*from\s*)?["']([^"']+)["']/g)){const alvo=m[1];
  if(!alvo.startsWith('.'))throw Error('import não relativo em '+rel+': '+alvo);
  const n=path.posix.normalize(path.posix.join(path.posix.dirname(rel),alvo));if(n.startsWith('..'))throw Error('fora de assets: '+n);fila.push(n)}}
for(const css of ['surfaces/refino-20261201/estilo.css','tv-quadro.css']){if(!fs.existsSync(path.join(assets,css)))throw Error('ausente: '+css);visto.add(css)}
const lista=Object.fromEntries([...visto].sort().map(r=>[r,TIPOS[path.extname(r)]]));
const texto='// GERADO por revisao-0712-k/fecho-tv.mjs — não editar à mão. Fecho de imports de assets/tv-quadro.js + estilos da TV.\nexport const ARQUIVOS_TV=Object.freeze('+JSON.stringify(lista,null,1)+');\n';
const destino=path.join(raiz,'servidor','tv-ativos-k.mjs');
if(process.argv.includes('--conferir')){const atual=fs.existsSync(destino)?fs.readFileSync(destino,'utf8'):'';if(atual!==texto){console.error('tv-ativos-k.mjs desatualizado');process.exit(1)}console.log('FECHO_OK '+Object.keys(lista).length)}
else{fs.writeFileSync(destino,texto);console.log('FECHO_GERADO '+Object.keys(lista).length)}
