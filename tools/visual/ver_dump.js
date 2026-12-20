// Mostra do db_dump.txt (ja mascarado) as tabelas pedidas, com cabecalho e linhas. Uso: node ver_dump.js Device Layout Tile
const fs=require('fs');const pats=process.argv.slice(2).map(x=>new RegExp(x,'i'));
const b=fs.readFileSync('C:\\TATA_Visual\\evidencias\\db_dump.txt');
const txt=(b[0]===0xFF&&b[1]===0xFE)?b.toString('utf16le'):b.toString('utf8');
const L=txt.replace(/^\uFEFF/,'').split(/\r?\n/);
let on=false;const tabs=[];
for(const l of L){ if(l.startsWith('### ')){tabs.push(l);on=pats.some(p=>p.test(l));} if(on)console.log(l.length>400?l.slice(0,400)+' ...':l); }
console.log('--- todas as tabelas:');console.log(tabs.join(' ; '));
