// Manifesto SHA-256 da versão publicada f0c90e87: árvore de assets inteira + grafo do Worker (inclusive os módulos
// de dados históricos e .json privados, que ficam FORA do Git — só o hash entra).
'use strict';const fs=require('fs'),path=require('path'),crypto=require('crypto');
const lab=process.argv[2],h=b=>crypto.createHash('sha256').update(b).digest('hex');
const tree=d=>{const o={};for(const n of fs.readdirSync(d,{recursive:true}).sort()){const f=path.join(d,n);if(fs.statSync(f).isFile())o[n.split(path.sep).join('/')]=h(fs.readFileSync(f))}return o};
const assets=tree(path.join(lab,'revisao-cesar-0512-assets'));
const seen=new Set(),q=['worker-revisao-cesar-0512.mjs'],server={};
while(q.length){const f=q.pop();if(seen.has(f))continue;seen.add(f);const p=path.join(lab,f);if(!fs.existsSync(p)){server[f]='AUSENTE_NA_PASTA_DO_LAB';continue}const b=fs.readFileSync(p);server[f]=h(b);
 for(const m of b.toString('utf8').matchAll(/(?:import|export)[^'"]*?from\s*['"](\.\/[^'"]+)['"]|import\(\s*['"](\.\/[^'"]+)['"]\s*\)/g))q.push(path.posix.normalize(m[1]||m[2]))}
const digest=t=>h(Object.keys(t).sort().map(k=>k+' '+t[k]).join('\n'));
const m={versao_worker:'f0c90e87-9fa8-4e4a-85da-7de31dba188c',rollback:'aba3e65b-d896-4817-a31f-e56b7d4bed49',lab,assets_digest:digest(assets),assets,servidor:server,
 fora_do_git:Object.keys(server).filter(k=>/\.json$|-dados\.mjs$/.test(k)),nota:'Arquivos de dados (.json privados e *-dados.mjs) não entram no Git (Politica_Dados): ficam no lab, conferidos por hash.'};
fs.writeFileSync(process.argv[3],JSON.stringify(m,null,1)+'\n');console.log(Object.keys(assets).length,'assets',m.assets_digest.slice(0,12),Object.keys(server).length,'servidor',m.fora_do_git.length,'fora do git');
