// Copia o errorLog do SIM Next (aberto pelo app) para evidencias, sem bloquear o arquivo.
const fs=require('fs');
fs.copyFileSync('C:\\ProgramData\\Intelbras\\SIMNext\\errorLog.txt','C:\\TATA_Visual\\evidencias\\errorLog_copia.txt');
console.log('copiado',fs.statSync('C:\\TATA_Visual\\evidencias\\errorLog_copia.txt').size,'bytes');
