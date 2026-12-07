// Gera ACESSOS_PRIVADOS_TATA_ITAIM.pdf no cofre local do César (%LOCALAPPDATA%\TATA\EstacaoTataR6: DPAPI, fora do Git e do
// OneDrive), organizado POR SETOR: link, usuário, como entrar e o que pode. Este arquivo não contém segredo; ele lê o cofre
// e NUNCA imprime um valor. Entrada em claro dos códigos do Entregas é cifrada (DPAPI) e apagada; contas-d1.privado.json é apagada
// no fim. Uso: node gerar-acessos-privados.mjs
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';import {pathToFileURL,fileURLToPath} from 'node:url';
const aqui=path.dirname(fileURLToPath(import.meta.url));
const C=(await import('node:module')).createRequire(import.meta.url)('../cofre/cofre-seguro.cjs');
const cofre=path.join(process.env.LOCALAPPDATA,'TATA','EstacaoTataR6');
const qrTmp=path.join(os.tmpdir(),'qr-acessos-'+process.pid+'.mjs');fs.copyFileSync(path.join(aqui,'..','assets','qr-local.js'),qrTmp);
const {qrMatriz}=await import(pathToFileURL(qrTmp).href);fs.rmSync(qrTmp,{force:true});
const STATUS=JSON.parse(fs.readFileSync(path.join(aqui,'status.json'),'utf8'));
const ps=(script,input)=>{const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command',script],{input,windowsHide:true,encoding:'utf8',timeout:20000});if(r.status!==0||!r.stdout.trim())throw Error('DPAPI indisponível');return r.stdout.trim()};
const dpapi=t=>ps('$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}',t);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const qr=(txt,px=140)=>{const m=qrMatriz(txt),n=m.size+8;let r='';for(let y=0;y<m.size;y++)for(let x=0;x<m.size;x++)if(m.dark(y,x))r+=`M${x+4} ${y+4}h1v1h-1z`;return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${r}" fill="#000"/></svg>`};
const APP='https://tata-delivery-os.tata-selecao.workers.dev',OP=APP+'/operacao-real#/copiloto?unidade=ITAIM&menu=',RIDER='https://tata-entregas-itaim.tata-selecao.workers.dev/rider-mobile/',E5195='http://127.0.0.1:5195/console/';
const c=s=>`<code>${esc(s)}</code>`;
const TROCA_5195=STATUS.codigos_trocados_em;

// TVs (links já validados contra /api/tv/quadro).
const links=fs.readFileSync(path.join(cofre,'LINKS_TVS_ITAIM.txt'),'utf8');
const tvs=[];{const L=links.split(/\r?\n/);for(let i=0;i<L.length;i++){const m=L[i].match(/(https:\/\/\S+\/tv#t=\S+)/);if(m)tvs.push({nome:L[i-1].trim(),url:m[1]})}}
if(tvs.length!==5)throw Error('esperava 5 TVs, achei '+tvs.length);
const tv=re=>tvs.filter(t=>re.test(t.nome));
// Entregas 5195 e contas da nuvem (lidas do cofre; apagadas no fim).
// D118: os códigos do Entregas ficam no cofre cifrados por DPAPI (entregas-5195.dpapi.json), como os tokens das estações.
// Uma entrada em claro (acessos-5195.privado.json, vinda do envelope da troca) é cifrada e apagada aqui, antes de qualquer uso.
const dpapiSelar=t=>ps('$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()) -AsPlainText -Force; ConvertFrom-SecureString $s',t);
const arq5195=path.join(cofre,'entregas-5195.dpapi.json'),claro5195=path.join(cofre,'acessos-5195.privado.json');
if(fs.existsSync(claro5195)){const t=fs.readFileSync(claro5195,'utf8');JSON.parse(t);fs.writeFileSync(arq5195+'.tmp',JSON.stringify({trocados_em:TROCA_5195,cifrado:dpapiSelar(t)}));fs.renameSync(arq5195+'.tmp',arq5195);fs.rmSync(claro5195);}
const e5195=JSON.parse(dpapi(JSON.parse(fs.readFileSync(arq5195,'utf8')).cifrado)).users;
const perfil5195=r=>e5195.find(u=>u.role===r);if(['operador_expedicao','motoboy_interno','gerente','lider_delivery'].some(r=>!perfil5195(r)))throw Error('perfil do Entregas ausente');
const contas=JSON.parse(fs.readFileSync(path.join(cofre,'contas-d1.privado.json'),'utf8'));
const conta=u=>contas.find(x=>x.username===u)??null;
const v=JSON.parse(fs.readFileSync(path.join(cofre,'station-tokens.dpapi.json'),'utf8'));const est={salao:dpapi(v.salao),delivery:dpapi(v.delivery)};

const css=`@page{size:A4;margin:13mm}body{font:10.5pt/1.4 "Segoe UI",system-ui,Arial;color:#111}h1{font-size:18pt;margin:0 0 4px}h2{font-size:13.5pt;margin:18px 0 6px;border-bottom:2px solid #111;padding-bottom:2px;page-break-after:avoid}h3{font-size:11pt;margin:10px 0 4px;page-break-after:avoid}.aviso{border:2px solid #b00;padding:8px;color:#b00;font-weight:600}table{border-collapse:collapse;width:100%;margin:4px 0 8px}td,th{border:1px solid #999;padding:4px 6px;vertical-align:top;text-align:left}th{background:#eee;width:22%}tr{page-break-inside:avoid}code{font:9.5pt Consolas,monospace;word-break:break-all;background:#f3f3f3;padding:1px 3px}.tv{display:inline-block;width:46%;margin:6px 1%;border:1px solid #999;padding:8px;page-break-inside:avoid;vertical-align:top}.tv b{display:block;margin-bottom:4px}.ok{color:#075;font-weight:600}.pend{color:#a40;font-weight:600}.setor{page-break-inside:avoid}small{color:#444}`;
const situacao=u=>{const a=conta(u);if(!a)return '<span class=pend>sem conta</span>';if(a.status==='active')return '<span class=ok>ativa</span> · usuário '+c(a.email);if(a.status==='pending_activation')return '<span class=pend>esperando a pessoa pedir acesso</span>';return '<span class=pend>'+esc(a.status)+'</span>'};
const ficha=(linhas)=>'<table>'+linhas.map(([k,v])=>`<tr><th>${k}</th><td>${v}</td></tr>`).join('')+'</table>';
const pedir=(rotulo)=>`<ol><li>Abra ${c(APP)} e toque <b>Primeiro acesso</b>. Use o e-mail da pessoa (ou o e-mail do setor, para a estação coletiva) e uma senha de 12 ou mais caracteres.</li><li>Abra o e-mail de confirmação que chega nessa caixa e confirme.</li><li>Volte a ${c(APP)}, entre com o e-mail e a senha, escolha <b>${esc(rotulo)}</b> e toque <b>Solicitar acesso</b>.</li><li><b>César</b> abre ${c(APP+'/usuarios')} e toca <b>Aprovar</b>. A pessoa sai e entra de novo.</li></ol>`;
const naoPode='Aprovar acessos, ver os links das TVs, disparar Pronto ou aviso pelo canal de ações, mexer na bancada, Pronto por voz. Tudo isso é só do César.';
// 07/12-p: Delivery e gerência individual enviam o aviso de sacolas pelo canal; o Pronto continua no Gestor.
const AVISO='<b>Aviso de sacolas pelo canal</b> (desde 07/12-p): na ficha do pedido, <b>Conferi N sacolas</b> (2 a 9) manda o aviso ao cliente pelo chat do iFood, com a frase de confirmação da contagem; o caixa revalida o pedido e não repete aviso já enviado. O Pronto é dado <b>no Gestor</b>: a ficha não oferece o botão e diz isso.';
const naoPodeEquipe='Aprovar acessos, ver os links das TVs, dar Pronto pelo canal (o Pronto é no Gestor), mexer na bancada, Pronto por voz. Tudo isso é só do César.';

let h=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Acessos privados TATÁ Itaim</title><style>${css}</style><body>
<h1>TATÁ Itaim — acessos por setor (privado)</h1><small>Gerado em ${esc(STATUS.data)} no computador do César. Arquivo local, fora do GitHub e do OneDrive. Versão do app na nuvem: ${esc(STATUS.versao_nuvem??'—')}.</small>
<p class="aviso">PRIVADO. Não imprimir em área comum, não mandar por WhatsApp ou e-mail aberto, não fotografar. Quem tem um código abaixo age com aquele perfil. Código vazado: avise para trocar.</p>
<h2>Como entrar — vale para todos</h2>
<p><b>DeliveryOS na nuvem:</b> ${c(APP)}. Login com e-mail e senha da própria pessoa; <b>nenhuma senha está guardada aqui nem no DeliveryOS</b>. Esqueceu: ${c(APP+'/recuperar-senha')}. Cada perfil tem <b>um</b> e-mail. Quem ainda não tem conta faz o primeiro acesso e pede o perfil; <b>só o César aprova</b>, em ${c(APP+'/usuarios')}. A conta ativa abre direto no menu do seu setor, em leitura: ninguém além do César dispara ação, vê os links das TVs ou aprova acessos. Contas de setor e da gerência ficam conectadas por até 7 dias no mesmo aparelho.</p>
<p><b>No caixa</b> (só abrem no próprio caixa): Copiloto ${c('http://127.0.0.1:5397/')} · SAC ${c('http://127.0.0.1:5397/sac')} · Entregas ${c(E5195)} (cada perfil com o seu código) · Central de acompanhamento ${c('http://127.0.0.1:5195/central/')} (Operador, Líder e Gerente, com o mesmo código; motoboy não).</p>`;

const sec=(titulo,corpo)=>`<div class="setor"><h2>${titulo}</h2>${corpo}</div>`;
h+=sec('1. Gerência',`<h3>César (dono)</h3>${ficha([['Link',c(APP)],['Usuário',situacao('cesar')],['Como entra','E-mail e senha pessoais.'],['Pode','Tudo: operação, Salão, Delivery, Gestão, SAC, Etiquetas, Motoboys, Entregas em rota; <b>aprova acessos</b> em '+c(APP+'/usuarios')+'; mostra os <b>links e QR das TVs</b> (Gestão → TVs).'],['Entregas (caixa)','Perfil <b>Gerente</b>: usuário '+c(perfil5195('gerente').actor_id)+' · código '+c(perfil5195('gerente').token)+'. Encerra viagem com motivo.']])}
<h3>Binho e Cinthia (gerência individual)</h3>${ficha([['Link',c(OP+'gestao')],['Usuário','Binho: '+situacao('binho')+'<br>Cinthia: '+situacao('cinthia')],['Como entra','Conta pessoal. Primeiro acesso: '+pedir('Binho · Gerência / Cinthia · Gerência')],['Pode','Operação real completa em leitura, com Gestão: histórico de desempenho e ações do dia. '+AVISO],['Não pode',naoPodeEquipe]])}
<small>Não existe conta coletiva de Gerência: é bloqueada por desenho, para ninguém dar poder de gerência a um monitor compartilhado.</small>`);
h+=sec('2. Delivery',`${ficha([['Link',c(OP+'delivery')],['Conta Atendimento (existente)',situacao('atendimento')+'. Abre a tela <b>Atendimento</b> (comanda ↔ código iFood), como hoje.'],['Conta Delivery (estação coletiva)',situacao('delivery')+'. Primeiro acesso: '+pedir('Delivery')],['Pode (conta Delivery)','Operação real em leitura, abrindo em Delivery; vê as ações do dia (sacolas avisadas). '+AVISO],['Não pode',naoPodeEquipe]])}
<h3>Entregas no caixa</h3><table><tr><th>Perfil</th><th>Usuário</th><th>Código</th><th>Pode</th></tr>
<tr><td>Operador (expedição / atendimento)</td><td>${c(perfil5195('operador_expedicao').actor_id)}</td><td>${c(perfil5195('operador_expedicao').token)}</td><td>Despachar e acompanhar. Não encerra viagem.</td></tr>
<tr><td>Líder do Delivery</td><td>${c(perfil5195('lider_delivery').actor_id)}</td><td>${c(perfil5195('lider_delivery').token)}</td><td>Tudo do operador + encerrar viagem com motivo.</td></tr>
<tr><td>Motoboy interno (filho)</td><td>${c(perfil5195('motoboy_interno').actor_id)}</td><td>${c(perfil5195('motoboy_interno').token)}</td><td>O Filho entra com ele no app dos motoboys (e no console, se precisar).</td></tr></table>
<p class="aviso"><b>Códigos trocados em ${TROCA_5195}.</b> Os anteriores não valem mais. Quem estava com o Entregas aberto vê “Código não reconhecido” ou precisa clicar <b>Sair</b> e entrar de novo com o código desta tabela. O Filho digita o código novo no app dos motoboys. O arquivo de códigos que existia no caixa foi esvaziado: os códigos agora só estão aqui.</p>
<p>Como entra: no caixa, atalho <b>Entregas</b> (${c(E5195)}), cole o código do perfil e confirme.</p>`);
h+=sec('3. Salão',`${ficha([['Link',c(OP+'salao')+' (hub do Salão; a entrada '+c(APP)+' abre em Agora)'],['Conta Salão (estação coletiva)',situacao('salao')+'. Primeiro acesso: '+pedir('Salão')],['Monitor touch','Entre com a conta Salão no monitor, abra o link acima e deixe aberto: fica conectado até 7 dias. <b>Nunca</b> a conta do César num monitor coletivo.'],['Pode','Operação real em leitura, abrindo em Agora.'],['Não pode',naoPode+' Sem Gestão.']])}`);
h+=sec('4. Sushi',`${ficha([['Link',c(OP+'agora')],['Conta Sushi (estação coletiva)',situacao('sushi')+'. Primeiro acesso: '+pedir('Sushi')],['Pode','Operação real em leitura, abrindo em Agora.'],['Não pode',naoPode+' Sem Gestão.']])}<h3>TVs do Sushi</h3>`+tv(/^Sushi/).map(t=>`<div class="tv"><b>${esc(t.nome)}</b>${qr(t.url)}<br>${c(t.url)}</div>`).join(''));
h+=sec('5. Bar',`${ficha([['Link',c(OP+'agora')],['Conta Bar (estação coletiva)',situacao('bar')+'. Primeiro acesso: '+pedir('Bar')],['Pode','Operação real em leitura, abrindo em Agora.'],['Não pode',naoPode+' Sem Gestão.']])}`);
h+=sec('6. Cozinha e motoboys',`<p>As TVs abrem <b>uma vez</b> pelo link (digitado ou lido no QR com o celular e aberto na TV). O código fica guardado na TV; não há login.</p>`+tv(/^Cozinha|motoboy/i).map(t=>`<div class="tv"><b>${esc(t.nome)}</b>${qr(t.url)}<br>${c(t.url)}</div>`).join('')+`<h3>App dos motoboys</h3>${ficha([['Link',c(RIDER)],['Como entra','Aparelho vinculado, sem senha. Aparelho novo: o app mostra “ID deste aparelho” e “Código de vínculo”; mande os dois ao César.'],['Pode','Saída, entrega, retorno; GPS só em viagem.']])}<div class="tv"><b>App dos motoboys</b>${qr(RIDER)}</div>`);
h+=sec('7. Códigos da Estação TATÁ (servidor ↔ servidor, custódia)',`<p><b>Não são para pessoas nem para telas.</b> Servem só ao cliente da Estação TATÁ que lê ${c(APP+'/api/estacao-tata/operacional')}.</p><table><tr><th>Estação</th><th>Código</th></tr><tr><td>Salão</td><td>${c(est.salao)}</td></tr><tr><td>Delivery</td><td>${c(est.delivery)}</td></tr></table>`);
h+=sec('8. O que não existe (para ninguém inventar)',`<ul><li>Senha “mestra” ou senha do DeliveryOS: login é sempre do e-mail de cada pessoa ou setor.</li><li>Conta coletiva da Gerência.</li><li>Senha do dono do banco do Entregas (permissão da outbox): é digitada pelo César na hora, nunca escrita.</li></ul>`);
h+='</body></html>';

const html=path.join(cofre,'acessos.tmp.html'),pdf=path.join(cofre,'ACESSOS_PRIVADOS_TATA_ITAIM.pdf'),novo=pdf+'.novo';
fs.writeFileSync(html,h);
const perfil=path.join(os.tmpdir(),'acessos-nav-'+process.pid);
const r=spawnSync(process.env.NAV||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--disable-extensions','--no-pdf-header-footer','--user-data-dir='+perfil,'--print-to-pdf='+novo,pathToFileURL(html).href],{windowsHide:true,timeout:90000});
fs.rmSync(html,{force:true});try{fs.rmSync(perfil,{recursive:true,force:true,maxRetries:5,retryDelay:500})}catch{}
const ok=fs.existsSync(novo)&&fs.statSync(novo).size>20000;
if(ok)fs.renameSync(novo,pdf);else fs.rmSync(novo,{force:true});
fs.rmSync(path.join(cofre,'contas-d1.privado.json'),{force:true});
const at=u=>conta(u)?.status??'sem';
const segredosSaida=[...e5195.map(u=>u.token),est.salao,est.delivery,...contas.map(x=>x.email).filter(Boolean)];
C.dizer(['nav',r.status,ok?'pdf '+fs.statSync(pdf).size+' bytes':'SEM PDF (o anterior foi mantido)','tvs',tvs.length,'perfis5195',e5195.length,'contas',JSON.stringify(Object.fromEntries(['cesar','atendimento','salao','sushi','bar','delivery','binho','cinthia','gerencia'].map(u=>[u,at(u)])))].join(' '),segredosSaida);
