// Regra "loja vazia", sem rede, sem relogio e sem arquivo: recebe a hora e o evento, chama log() e aviso(). Por isso da para testar uma noite inteira.
// fechou: depois das 22:30, 20 min sem pessoa nem movimento interno; ou, depois das 00:45, 30 min sem PESSOA interna (se uma luz ou maquina ficar "mexendo").
// Vazia ate 05:30: pessoa em camera INTERNA = aviso. Um episodio = 1 aviso na hora + no maximo 1 a cada 2 min se aparecer em camera nova; acaba com 15 min de silencio.
// Cameras que veem rua ou vidro (FORA) so ficam no registro: quem entra de verdade passa por uma interna. Nada aqui diz furto: diz o que a camera viu.
module.exports=({nome,fora,log,aviso,agora})=>{
  const hm=t=>new Date(t).toTimeString().slice(0,5),min=t=>{const d=new Date(t);return d.getHours()*60+d.getMinutes()},noite=t=>min(t)>=1350||min(t)<330,madruga=t=>min(t)>=45&&min(t)<330;
  let ult=agora,ultP=agora,fechada=false,ep=null;const ativos=new Map(),foraLog={};
  const pessoaAtiva=()=>[...ativos.keys()].some(k=>k.endsWith('SmartMotionHuman'));
  return {
    get fechada(){return fechada},
    ev(t,d,c,cod,ac){const k=d+c,n=nome(d,c);if(!n||!/^(SmartMotionHuman|VideoMotion)$/.test(cod))return;const pessoa=cod==='SmartMotionHuman',interna=!fora.has(k);
      if(interna){if(ac==='Start')ativos.set(k+cod,t);else ativos.delete(k+cod);if(!fechada){ult=t;if(pessoa)ultP=t}}
      if(!pessoa||ac!=='Start'||!fechada)return;
      if(!noite(t)){if(interna){fechada=false;ep=null;ult=ultP=t;log(`abriu: primeira pessoa em ${n}`)}return}
      if(!interna){if(t-(foraLog[k]||0)>3e5){foraLog[k]=t;log(`pessoa vista em camera que mostra rua ou vidro (sem aviso): DVR-${d} canal ${c} ${n}`)}return}
      if(!ep||t-ep.ult>9e5){ep={ult:t,envio:t,cams:new Set([n]),pend:[]};log(`ALERTA pessoa com a loja vazia: DVR-${d} canal ${c} ${n}`);aviso(`${n}, ${hm(t)}`)}
      else{ep.ult=t;if(!ep.cams.has(n)){ep.cams.add(n);ep.pend.push(`${n} ${hm(t)}`);log(`ALERTA continua: DVR-${d} canal ${c} ${n}`)}}},
    caiu(d){for(const k of [...ativos.keys()])if(k[0]===d)ativos.delete(k)},
    tique(t,ligado){
      if(ep&&ep.pend.length&&t-ep.envio>=12e4){aviso(`também: ${ep.pend.join(', ')}`);ep.pend=[];ep.envio=t}
      if(!fechada){if(ativos.size)ult=t;if(pessoaAtiva())ultP=t;
        if(ligado&&noite(t)&&t-ult>12e5){fechada=true;log(`fechou: ultimo movimento interno as ${hm(ult)}`)}
        else if(ligado&&madruga(t)&&t-ultP>18e5){fechada=true;log(`fechou: ultima PESSOA interna as ${hm(ultP)} (ainda ha movimento sem pessoa: ${[...ativos.keys()].join(' ')})`)}}
      else if(!noite(t)&&min(t)>=660){fechada=false;ult=ultP=t}}
  };
};
