// Linha do tempo resumida dos eventos-chave do .60 (e .52 para controle) a partir de uma hora
// Uso: node timeline60.js <copia do errorLog> "2026-12-20 12:00:00" "2026-12-20 13:00:00"
const fs=require('fs');const [,,file,desde,ate]=process.argv;
const keys=/ConnectDeviceSync|Login|login|DisconnectDevice|RealPlayHandle|disconnect by|StartChannel for|SetChannelsResolution|not online|Reconnect|reconnect|ExitApplication|P2P|GetDeviceConfigJson|Error code|Offline|offline/;
let last='',rep=0;
for(const l of fs.readFileSync(file,'utf8').split(/\r?\n/)){
 const ts=l.slice(0,19); if(!/^\d{4}-/.test(ts)||ts<desde||ts>ate)continue; if(!keys.test(l))continue;
 const p=l.split('|'); const fn=p[4]; let msg=(p.slice(5).join('|')).replace(/Full stack:.*/,'').replace(/displayHandle \d+/,'').replace(/channel (no\.|id) \d+/g,'ch#').replace(/channel name [^.]+/,'').replace(/Canal\d+|CAM \d+|ch \d+/g,'CH').slice(0,150);
 const k=fn+'|'+msg; if(k===last){rep++;continue} if(rep)console.log('      (x'+(rep+1)+')'); rep=0; last=k; console.log(ts.slice(11),p[2].padEnd(5),fn,'::',msg);
}
if(rep)console.log('      (x'+(rep+1)+')');
