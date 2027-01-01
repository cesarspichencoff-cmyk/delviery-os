// Regra "loja vazia", sem rede, sem relogio e sem arquivo: recebe a hora e o evento, chama log() e aviso(). Por isso da para testar uma noite inteira.
// fechou: depois das 22:30, 20 min sem pessoa nem movimento interno; ou, depois das 00:45, 30 min sem PESSOA interna (se uma luz ou maquina ficar "mexendo").
// Vazia ate 05:30: pessoa em camera INTERNA, CONFIRMADA = aviso. Confirma: o sinal dura 15 s (o DVR segura uns 10 s depois do ultimo instante) ou vem outro sinal interno em ate 3 min.
// Um sinal so, curto e sozinho fica no registro, sem aviso: em 24/12, 01:51, foi um inseto voando na frente da lente do estoque. Quem entra de verdade aparece de novo em segundos.
// Um episodio = 1 aviso + no maximo 1 a cada 2 min se aparecer em camera nova; acaba com 15 min de silencio.
// abriu (05:30 as 11:00): pessoa em DUAS cameras internas diferentes em ate 15 min. Uma so nao abre: a camera pode ver "pessoa" em caixas paradas.
// Passou das 11:00 e ninguem abriu = dia fechado: a mesma confirmacao em duas cameras da 1 aviso e so depois conta como aberta.
// Cameras que veem rua ou vidro (FORA) so ficam no registro: quem entra de verdade passa por uma interna. Nada aqui diz furto: diz o que a camera viu.
module.exports=({nome,fora,log,aviso,agora,jaFechada})=>{
  const hm=t=>new Date(t).toTimeString().slice(0,5),min=t=>{const d=new Date(t);return d.getHours()*60+d.getMinutes()},noite=t=>min(t)>=1350||min(t)<330,madruga=t=>min(t)>=45&&min(t)<330;
  let ult=agora,ultP=agora,fechada=!!jaFechada,ep=null,ab=null;const ativos=new Map(),foraLog={};
  const confirma=(t,d,c,n)=>{ep.ok=true;ep.envio=t;log(`ALERTA pessoa com a loja vazia: DVR-${d} canal ${c} ${n}`);aviso(`${ep.n}, ${hm(ep.ini)}${n===ep.n?'':`; ${n}, ${hm(t)}`}`)};
  const durou=t=>{if(ep&&!ep.ok&&ativos.has(ep.k+'SmartMotionHuman')&&t-ep.ini>=15e3)confirma(t,ep.k[0],ep.k.slice(1),ep.n)};
  const pessoaAtiva=()=>[...ativos.keys()].some(k=>k.endsWith('SmartMotionHuman'));
  return {
    get fechada(){return fechada},
    ev(t,d,c,cod,ac){const k=d+c,n=nome(d,c);if(!n||!/^(SmartMotionHuman|VideoMotion)$/.test(cod))return;const pessoa=cod==='SmartMotionHuman',interna=!fora.has(k);
      if(pessoa&&ac!=='Start'&&ep&&k===ep.k)durou(t);
      if(interna){if(ac==='Start')ativos.set(k+cod,t);else ativos.delete(k+cod);if(!fechada){ult=t;if(pessoa)ultP=t}}
      if(!pessoa||ac!=='Start'||!fechada)return;
      if(!noite(t)){if(!interna)return;
        if(!ab||t-ab.t>9e5){ab={t,k,n};log(`pessoa vista em uma camera so, ainda nao conta como aberta: ${n}`);return}
        if(ab.k===k){ab.t=t;return}
        if(min(t)>=660){log(`ALERTA pessoa com a loja vazia (dia fechado): ${ab.n}; ${n}`);aviso(`${ab.n}, ${hm(ab.t)}; ${n}, ${hm(t)}`)}
        fechada=false;ep=null;ult=ultP=t;log(`abriu: pessoa em ${ab.n} e ${n}`);ab=null;return}
      if(!interna){if(t-(foraLog[k]||0)>3e5){foraLog[k]=t;log(`pessoa vista em camera que mostra rua ou vidro (sem aviso): DVR-${d} canal ${c} ${n}`)}return}
      if(!ep||t-ep.ult>(ep.ok?9e5:18e4)){ep={ok:false,ini:t,ult:t,envio:t,k,n,cams:new Set([n]),pend:[]};log(`pessoa vista uma vez com a loja vazia, espero confirmar: DVR-${d} canal ${c} ${n}`)}
      else if(!ep.ok){ep.ult=t;ep.cams.add(n);confirma(t,d,c,n)}
      else{ep.ult=t;if(!ep.cams.has(n)){ep.cams.add(n);ep.pend.push(`${n} ${hm(t)}`);log(`ALERTA continua: DVR-${d} canal ${c} ${n}`)}}},
    caiu(d){for(const k of [...ativos.keys()])if(k[0]===d)ativos.delete(k)},
    tique(t,ligado){
      durou(t);if(ep&&!ep.ok&&t-ep.ult>18e4){log(`nao confirmou, sem aviso: ${ep.n} ${hm(ep.ini)}`);ep=null}
      if(ep&&ep.pend.length&&t-ep.envio>=12e4){aviso(`também: ${ep.pend.join(', ')}`);ep.pend=[];ep.envio=t}
      if(!fechada){if(ativos.size)ult=t;if(pessoaAtiva())ultP=t;
        if(ligado&&noite(t)&&t-ult>12e5){fechada=true;log(`fechou: ultimo movimento interno as ${hm(ult)}`)}
        else if(ligado&&madruga(t)&&t-ultP>18e5){fechada=true;log(`fechou: ultima PESSOA interna as ${hm(ultP)} (ainda ha movimento sem pessoa: ${[...ativos.keys()].join(' ')})`)}}}
  };
};
