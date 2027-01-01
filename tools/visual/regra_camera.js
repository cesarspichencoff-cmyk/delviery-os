// Quando avisar que uma camera parou. Sem rede e sem relogio proprio: recebe a hora, para poder ser testada com gravacao antiga.
// Avisa: camera sem sinal, ou tampada/escura, por 10 min SEGUIDOS | falha de HD na hora | gravador sem responder por 15 min. Um aviso por camera a cada 24 h; piscada curta nao avisa.
// Tampada/escura so vale com a loja funcionando: das 11h as 23h e com gente em 2 outras cameras nos ultimos 10 min. Sem isso, apitava toda noite quando apagavam a luz.
// "semEscuro" = cameras que ficam escuras todo dia por causa da luz da rua: nelas so vale "sem sinal".
module.exports=({nome,aviso,log=()=>{},semEscuro=new Set(),min=10,minDvr=15})=>{const ab={},dito={},fora={},gente={};
  const aberta=(t,k)=>{const h=new Date(t).getHours();return h>=11&&h<23&&Object.keys(gente).filter(x=>x!==k&&t-gente[x]<6e5).length>=2};
  const diz=(k,t,txt)=>{if(dito[k]&&t-dito[k]<864e5)return;dito[k]=t;log('aviso de camera: '+txt);aviso(txt,'Câmera com defeito')};
  return {
    ev(t,d,c,cod,ac){const n=nome(d,c);if(cod==='SmartMotionHuman'){if(n&&!semEscuro.has(d+c))gente[d+c]=t;return}if(/StorageFailure|StorageNotExist/.test(cod)){if(ac==='Start')diz(d+'hd',t,`O gravador ${d} acusou problema no disco. Pode parar de gravar.`);return}
      if(!n||!/^Video(Loss|Blind)$/.test(cod)||(cod==='VideoBlind'&&semEscuro.has(d+c)))return;const k=`${d}|${c}|${cod}`;if(ac==='Start')ab[k]=ab[k]||t;else if(ac==='Stop')delete ab[k]},
    dvr(t,d,ligado){if(ligado)delete fora[d];else{fora[d]=fora[d]||t;for(const k in ab)if(k[0]===d)delete ab[k]}},   // gravador caiu: o fim do defeito nao chegaria
    tique(t){for(const k in ab)if(t-ab[k]>=min*6e4){const [d,c,cod]=k.split('|');if(cod==='VideoBlind'&&!aberta(t,d+c))continue;diz(d+c,t,`A câmera ${nome(d,+c)} (gravador ${d}, número ${c}) está ${cod==='VideoLoss'?'sem imagem':'tampada ou no escuro'} há ${Math.round((t-ab[k])/6e4)} minutos.`)}
      const f=Object.keys(fora).filter(d=>t-fora[d]>=minDvr*6e4);if(f.length)diz('dvr'+f.join(''),t,f.length>1?'Os dois gravadores pararam de responder ao computador. Pode ser rede ou energia.':`O gravador ${f[0]} parou de responder. Pode ser rede ou energia.`)}}};
