#!/usr/bin/env node
'use strict';
// Q-031 no CAIXA_MOOCA (autorizado pelo César em 06/12/2026). GERADO por gerar-instalador-q031.cjs: não editar.
// node instalar-q031-caixa.cjs preparar   → monta tudo em ./q031-stage e testa ponta a ponta (nada instalado)
// node instalar-q031-caixa.cjs instalar   → guarda os originais em ./q031-rollback (com SHA-256) e troca os 4 arquivos
// node instalar-q031-caixa.cjs reverter   → devolve os originais, conferindo SHA-256
// O motor novo é reconstruído AQUI a partir do motor instalado + os trechos alterados, e só segue se cada SHA-256
// bater com o que foi gerado e testado no Foxxy. Nenhum pedido real é lido ou alterado.
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto'), { spawnSync } = require('node:child_process');
const PARES = __PARES__;
const ESP = __ESPERADO__;
const PONTE = __PONTE__;
const MONTAR = __MONTAR__;
const sha = t => createHash('sha256').update(t).digest('hex');
// 07/12 (D117): a 5298 confere cada arquivo de copiloto/ contra instalacao.json ao ligar. Trocar o json ou o adaptador
// sem atualizar a linha dele deixou a 5298 sem subir no reinício de 07/12. Por isso os dois vão pelo manifesto de
// partida (grava, atualiza a linha, confere; devolve tudo se a conferência falhar). Sem o módulo no caixa: para.
const PARTIDA = process.env.Q031_TESTE_D ? null : require('C:/Users/Tata/DeliveryOS-Ensaio/claude-0612/supervisor/manifesto-partida.cjs');
const gravar = (destino, buf, origem) => PARTIDA ? PARTIDA.escrever(path.resolve(destino), buf, origem) : fs.writeFileSync(destino, buf);
const D = process.env.Q031_TESTE_D || 'C:/Users/Tata/DeliveryOS-ReaderV3-Preflight/Revisao-Copiloto-Relatorios-20261120/copiloto/dist'; // variável só para o teste no Foxxy
const LAB = process.env.Q031_TESTE_LAB || 'C:/Users/Tata/DeliveryOS-V124-Integracao-Lab';
const VIVO = { json: D + '/data/academia/embalagem-academia.json', adaptador: D + '/src/product/viewmodels/embalagem-academia.js', leitor: LAB + '/academia-sacolas-v124.mjs', ponte: LAB + '/ponte-nomes-academia-q031.mjs' };
const STAGE = path.join(__dirname, 'q031-stage'), BK = path.join(__dirname, 'q031-rollback');
const ST = { json: STAGE + '/dist/data/academia/embalagem-academia.json', adaptador: STAGE + '/dist/src/product/viewmodels/embalagem-academia.js', leitor: STAGE + '/academia-sacolas-v124.mjs', ponte: STAGE + '/ponte-nomes-academia-q031.mjs' };
const falha = m => { console.log(JSON.stringify({ ok: false, motivo: m })); process.exit(78); };
const m = { exports: {} }; new Function('module', 'exports', 'require', MONTAR)(m, m.exports, require); const { montar, ANTIGO } = m.exports;

function leitorNovo(orig, adaptadorPath) {
  const imp = "motor=require('C:/Users/Tata/DeliveryOS-ReaderV3-Preflight/Revisao-Copiloto-Relatorios-20261120/copiloto/dist/src/product/viewmodels/embalagem-academia.js');";
  const chamada = "let v;try{v=engine.vereditoDeSacolas(g.itens.map(i=>({produto:i.nome,quantidade:i.quantidade,opcoes:[]})))}catch{continue}";
  const valida = "if(v?.estado!=='avaliado'||!Number.isSafeInteger(v.minimo)||v.minimo<1||v.minimo>9||!Array.isArray(v.motivos))continue;";
  for (const a of [imp, chamada, valida]) if (orig.split(a).length !== 2) falha('âncora do leitor: ' + a.slice(0, 50));
  return "import {nomeParaAcademia,guardaQ031,PONTE_EVIDENCIADA} from './ponte-nomes-academia-q031.mjs'; // Q-031 (06/12)\n"
    + orig.replace(imp, () => "motor=require(" + JSON.stringify(adaptadorPath) + ");")
      .replace(chamada, () => "let v,nomes;try{const prod=typeof engine.produtoDaAcademia==='function'?engine.produtoDaAcademia:()=>null,mc=typeof engine.motorClassificaBebidas==='function'&&engine.motorClassificaBebidas()===true;nomes=g.itens.map(i=>nomeParaAcademia(i.nome,prod,PONTE_EVIDENCIADA,{motorClassificaBebidas:mc}));v=engine.vereditoDeSacolas(g.itens.map((i,j)=>({produto:nomes[j],quantidade:i.quantidade,opcoes:[]})))}catch{continue}")
      .replace(valida, () => valida + "\n if(typeof engine.produtoDaAcademia==='function'&&guardaQ031(g.itens.map((i,j)=>({produto:engine.produtoDaAcademia(nomes[j]),quantidade:i.quantidade})),v.motivos))continue;");
}
// Pedidos SINTÉTICOS pelo leitor inteiro (os mesmos filtros de pedido real). Nenhum pedido real.
const SMOKE = `import {academiaPorRevisao} from ${JSON.stringify('__LEITOR__')};
const now=Date.now(),loc=new Date(now-3*3600e3-60e3).toISOString().slice(0,19);
const C={sprite6:[['SPRITE 350ML - UN',6],['Combinado Kids',1]],coca6:[['COCA COLA ZERO 350ML - UN',6],['Combinado Kids',1]],kizakura:[['Kizakura karakuchi seco 720ml',1],['Combinado Kids',1]],vinho750:[['Vinho Tinto Chileno Leyda Carmenere 750ml',1],['Combinado Kids',1]],agua6:[['Água Mineral Sem Gás 350ml',6],['Combinado Kids',1]],kids2:[['Combinado Kids',2]]};
const out={};let n=0;for(const [k,itens] of Object.entries(C)){n++;const r=academiaPorRevisao([{classe:'correspondencia_comprovada',gestor:{id_interno:'s'+n,codigo_curto:'9'+n,criado_em:new Date(now-60e3).toISOString(),teste:false,itens_alterados:0,itens_cancelados:0,itens:itens.map(([nome,quantidade])=>({nome,quantidade,opcoes:[],observacao:null}))},teknisa:{origem:'DLV_IFO',dia:'D',retido:false,chave:'0001|01|S'+n,revisao:'a'.repeat(64),codigo_curto:'9'+n,aberto_em_local:loc}}],now,'D');const v=[...r.values()][0]??null;out[k]=v&&{minimum:v.minimum,exact:v.exact,cans:v.cans,bottles:v.bottles}}
console.log(JSON.stringify(out));`;
function smoke(leitor) {
  const f = path.join(STAGE, 'smoke-' + path.basename(path.dirname(leitor)) + '.mjs');
  fs.writeFileSync(f, SMOKE.replace('__LEITOR__', 'file:///' + leitor.replace(/\\/g, '/')));
  const r = spawnSync(process.execPath, [f], { encoding: 'utf8', timeout: 20000 });
  try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch { return { erro: (r.stderr || r.stdout).slice(0, 300) }; }
}
const ESPERA = { sprite6: { minimum: 2, exact: null, cans: true, bottles: false }, coca6: { minimum: 2, exact: null, cans: true, bottles: false }, kizakura: { minimum: 2, exact: 2, cans: false, bottles: true }, vinho750: null, agua6: null, kids2: { minimum: 1, exact: 1, cans: false, bottles: false } };
const confere = r => Object.keys(ESPERA).filter(k => JSON.stringify(r[k] ?? null) !== JSON.stringify(ESPERA[k]));

const modo = process.argv[2];
if (modo === 'preparar') {
  const atualTexto = fs.readFileSync(VIVO.json, 'utf8'), atual = JSON.parse(atualTexto);
  if (sha(atual.motor_codigo) !== ANTIGO) falha('motor instalado não é o 1e4cf247 (já trocado?)');
  let motor = atual.motor_codigo;
  for (const [de, para] of PARES) { if (motor.split(de).length !== 2) falha('trecho do motor não encontrado ou ambíguo'); motor = motor.replace(de, () => para); }
  if (sha(motor) !== ESP.motor) falha('motor reconstruído ' + sha(motor) + ' != ' + ESP.motor);
  const r = montar({ motor, commit: ESP.commit, blob: ESP.blob, atualTexto, adaptadorTexto: fs.readFileSync(VIVO.adaptador, 'utf8') });
  if (r.json_sha256 !== ESP.json || r.adaptador_sha256 !== ESP.adaptador) falha('pacote ou adaptador diferente do testado no Foxxy');
  if (sha(PONTE) !== ESP.ponte) falha('ponte diferente');
  fs.rmSync(STAGE, { recursive: true, force: true });
  for (const k of ['json', 'adaptador']) fs.mkdirSync(path.dirname(ST[k]), { recursive: true });
  fs.writeFileSync(ST.json, r.json); fs.writeFileSync(ST.adaptador, r.adaptador); fs.writeFileSync(ST.ponte, PONTE);
  fs.writeFileSync(ST.leitor, leitorNovo(fs.readFileSync(VIVO.leitor, 'utf8'), ST.adaptador.replace(/\\/g, '/')));
  fs.writeFileSync(path.join(STAGE, 'leitor-para-instalar.mjs'), leitorNovo(fs.readFileSync(VIVO.leitor, 'utf8'), VIVO.adaptador));
  const antes = smoke(VIVO.leitor), depois = smoke(ST.leitor);
  const erros = confere(depois);
  console.log(JSON.stringify({ ok: erros.length === 0, modo, antes, depois, divergencias: erros, sha: { json: r.json_sha256, adaptador: r.adaptador_sha256, leitor: sha(fs.readFileSync(path.join(STAGE, 'leitor-para-instalar.mjs'))) } }));
  process.exit(erros.length ? 1 : 0);
} else if (modo === 'instalar') {
  if (!fs.existsSync(ST.json)) falha('rode preparar antes');
  if (sha(fs.readFileSync(ST.json, 'utf8')) !== ESP.json || sha(fs.readFileSync(ST.adaptador, 'utf8')) !== ESP.adaptador) falha('stage alterado');
  if (fs.existsSync(BK)) falha('já existe q031-rollback: reverter antes de instalar de novo');
  fs.mkdirSync(BK, { recursive: true });
  const manifesto = {};
  for (const k of ['json', 'adaptador', 'leitor']) { const t = fs.readFileSync(VIVO[k]); manifesto[k] = { caminho: VIVO[k], sha256: sha(t) }; fs.writeFileSync(path.join(BK, k), t); }
  manifesto.ponte = { caminho: VIVO.ponte, existia: fs.existsSync(VIVO.ponte) };
  fs.writeFileSync(path.join(BK, 'manifesto.json'), JSON.stringify({ em: new Date().toISOString(), ...manifesto }, null, 1));
  fs.copyFileSync(ST.ponte, VIVO.ponte); gravar(VIVO.json, fs.readFileSync(ST.json), 'q031 instalar'); gravar(VIVO.adaptador, fs.readFileSync(ST.adaptador), 'q031 instalar');
  fs.copyFileSync(path.join(STAGE, 'leitor-para-instalar.mjs'), VIVO.leitor);
  const depois = smoke(VIVO.leitor), erros = confere(depois);
  console.log(JSON.stringify({ ok: erros.length === 0, modo, depois, divergencias: erros, backup: BK }));
  process.exit(erros.length ? 1 : 0);
} else if (modo === 'reverter') {
  const man = JSON.parse(fs.readFileSync(path.join(BK, 'manifesto.json'), 'utf8'));
  for (const k of ['json', 'adaptador', 'leitor']) { const t = fs.readFileSync(path.join(BK, k)); if (sha(t) !== man[k].sha256) falha('backup corrompido: ' + k); gravar(man[k].caminho, t, 'q031 reverter'); if (sha(fs.readFileSync(man[k].caminho)) !== man[k].sha256) falha('restauração não confere: ' + k); }
  if (!man.ponte.existia && fs.existsSync(VIVO.ponte)) fs.rmSync(VIVO.ponte);
  fs.renameSync(BK, BK + '-revertido-' + Date.now());
  console.log(JSON.stringify({ ok: true, modo, restaurados: ['json', 'adaptador', 'leitor'] }));
} else { console.log('uso: preparar | instalar | reverter'); process.exit(64); }
