import {lensAt} from './receiver-lente-20261205.mjs';
const c=1_800_000_000_000,eq=(a,b,n)=>{if(a!==b){console.log('FAIL',n,a,b);process.exitCode=1}else console.log('PASS',n)};
eq(lensAt({captured_at:c},c+40000),c+5000,'40 s: lente = captura+5 s');
eq(lensAt({captured_at:c},c+2000),c+2000,'2 s: relógio real');
eq(lensAt({captured_at:c},c+91000),c+91000,'91 s: volta ao relógio real (degrada)');
eq(lensAt({captured_at:c+10},c),c,'captura no futuro: relógio real');
eq(lensAt(null,c),c,'sem pacote');
