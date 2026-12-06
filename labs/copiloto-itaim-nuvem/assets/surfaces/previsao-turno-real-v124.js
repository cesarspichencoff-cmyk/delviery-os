import {agora as __agoraLeitura} from './relogio-leitura.js';
// Compare scope explicitly: historical forecast and current shadow snapshot, never subtract one from the other.
import {integrarHoras} from './previsao-intradiaria.js';
const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}),num=x=>Number.isFinite(x)&&x>=0;
export function forecastTurno(v,now=__agoraLeitura()){
 const f=v?.forecast,d=fmt.format(now),s=v?.salao,live=s?.status==='OBSERVED_SHADOW'&&Number.isFinite(s.observed_at)&&s.observed_at<=now&&now-s.observed_at<=180000&&Array.isArray(s.mesas)&&Array.isArray(s.linhas)&&s.linhas.every(x=>num(x.quantidade))?{mesas:s.mesas.length,units:s.linhas.reduce((a,b)=>a+b.quantidade,0),observed_at:s.observed_at}:null;
 const valid=f?.basis==='V134_FROZEN_EXPERIMENT'&&f.scope==='MES_PKR_LOG_OBSERVED'&&f.day===d&&f.official===false&&f.authority===false&&f.live_adjustment===false&&Number.isFinite(f.issued_at)&&f.issued_at<=now&&f.issued_at<Date.parse(d+'T10:45:00-03:00')&&f.history_cutoff===fmt.format(now-86400000)&&['fixed','calendar_analog','seasonal_trend'].every(k=>Array.isArray(f.models?.[k]?.hourly)&&f.models[k].hourly.length===24&&f.models[k].hourly.every(num)&&num(f.models[k].timed));
 if(!valid)return {forecast:null,live,adjustment:null,comparable:false};
 const start=(now-Date.parse(d+'T00:00:00-03:00'))/60000,at=Math.max(0,start),horizons=[15,30,60,120],rows=horizons.map(min=>({min,values:Object.fromEntries(['fixed','calendar_analog','seasonal_trend'].map(k=>[k,at<1440?integrarHoras(f.models[k].hourly,at,Math.min(1440,at+min)):null]))}));
 return {forecast:f,rows,live,adjustment:null,comparable:false};
}
