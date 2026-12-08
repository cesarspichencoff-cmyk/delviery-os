'use strict';
// Q-044 (D132) sem o caixa: node entregas-5195/ponte-q044/teste-q044.cjs
// Uma 5195 falsa (processo próprio chamado entregas_pilot_server.js, que lê a config SÓ na partida, como o piloto) é parada
// e aberta de verdade pelo caminho da D118 (abrir-entregas-itaim.cjs). Cobre: a ferramenta da conta (com 3 mutantes que a
// invariante tem de pegar), a troca de códigos com 4 e 5 perfis, o instalador da ponte v3 e o executor (ensaio, executar,
// rollback automático com falha injetada, recusa com viagem aberta e desfazer). Nenhum código pode aparecer em saída ou recibo.
// Controles (devem reprovar): Q044_TROCA=<troca da D118> e Q044_EXECUTOR=<executor sem rollback>.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto'), net = require('net');
const AQUI = __dirname, LABS = path.join(AQUI, '..', '..'), REPO = path.join(LABS, '..', '..');
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log('FALHA ' + nome + (extra !== undefined ? ' · ' + JSON.stringify(extra).slice(0, 600) : '')); };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const tok = () => crypto.randomBytes(32).toString('base64url');
const tmp = p => fs.mkdtempSync(path.join(os.tmpdir(), 'q044-' + p + '-'));
const ESPERADO = [['atendimento', 'operador_expedicao', 'Atendimento'], ['itaim-motoboy-filho', 'motoboy_interno', 'Filho'], ['gerente-itaim', 'gerente', 'Gerente'], ['lider-itaim', 'lider_delivery', 'Líder']];
function novaCfg(dir, extra = [], users) {
  const cfg = { unit_id: 'ITAIM', mode: 'pilot', bind: '127.0.0.1', port: 5195, source_mode: 'real',
    users: users || [...ESPERADO.map(([a, r, l]) => ({ actor_id: a, role: r, label: l, token: tok() })), ...extra] };
  const p = path.join(dir, 'console-operacional.json'); fs.writeFileSync(p, JSON.stringify(cfg, null, 2) + '\n'); return p;
}
const run = (arq, args, env = {}) => {
  const r = cp.spawnSync(process.execPath, [arq, ...args], { cwd: path.dirname(arq), env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true, timeout: 300000 });
  let j = null; try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { }
  return { codigo: r.status, out: (r.stdout || '') + (r.stderr || ''), j };
};
const lerJ = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const tokens = p => lerJ(p).users.map(u => u.token);
const limpo = (txt, toks) => toks.every(k => !txt.includes(k));
const git = (rev, arq) => cp.execFileSync('git', ['show', rev + ':' + arq], { cwd: REPO, maxBuffer: 1 << 24 });

// ---------- A. conta-ponte-5195.cjs ----------
const CONTA = path.join(AQUI, 'conta-ponte-5195.cjs'), REF = ['--decisao-cesar', 'Q-044 / D132 (teste)'];
{
  const d = tmp('conta'), cfg = novaCfg(d), b0 = fs.readFileSync(cfg);
  const sem = run(CONTA, ['emitir', '--config', cfg]);
  t('conta: emitir sem --decisao-cesar é recusado e não muda nada', sem.codigo === 2 && sha(fs.readFileSync(cfg)) === sha(b0), sem.out);
  const e = run(CONTA, ['emitir', '--config', cfg, ...REF]), j1 = lerJ(cfg), p = j1.users[4];
  t('conta: emitida no fim, papel operador_expedicao, rótulo de máquina, código de 43', e.j?.estado === 'EMITIDA' && j1.users.length === 5 && p.actor_id === 'ponte-nuvem'
    && p.role === 'operador_expedicao' && /máquina/.test(p.label) && /^[A-Za-z0-9_-]{43}$/.test(p.token), e.j);
  t('conta: os 4 perfis de antes byte a byte iguais e na mesma ordem', JSON.stringify(j1.users.slice(0, 4)) === JSON.stringify(JSON.parse(b0).users));
  const aud = fs.readFileSync(path.join(d, 'perfis-auditoria.jsonl'), 'utf8');
  t('conta: o código não sai na tela nem na auditoria (só 12 hex do SHA-256)', limpo(e.out + aud, [p.token]) && aud.includes(sha(p.token).slice(0, 12)) && /Q-044/.test(aud));
  t('conta: o primeiro operador de expedição continua o atendimento humano', j1.users.find(u => u.role === 'operador_expedicao').actor_id === 'atendimento');
  const e2 = run(CONTA, ['emitir', '--config', cfg, ...REF]);
  t('conta: emitir de novo não duplica (JA_EMITIDA)', e2.j?.estado === 'JA_EMITIDA' && lerJ(cfg).users.length === 5, e2.j);
  const c = run(CONTA, ['conferir', '--config', cfg]);
  t('conta: conferir mostra a conta no fim, sem o código', c.j?.ponte?.no_fim === true && c.j?.ponte?.token_len === 43 && limpo(c.out, tokens(cfg)), c.j);
  const r = run(CONTA, ['revogar', '--config', cfg, ...REF]);
  t('conta: revogar sem mudança no meio devolve os bytes exatos de antes da emissão', r.j?.estado === 'REVOGADA' && r.j?.bytes_de_antes_da_emissao === true && sha(fs.readFileSync(cfg)) === sha(b0), r.j);
  const r2 = run(CONTA, ['revogar', '--config', cfg, ...REF]);
  t('conta: revogar sem a conta não faz nada', r2.j?.estado === 'SEM_CONTA' && sha(fs.readFileSync(cfg)) === sha(b0), r2.j);
  run(CONTA, ['emitir', '--config', cfg, ...REF]);
  const j2 = lerJ(cfg), novoAt = tok(); j2.users[0].token = novoAt; fs.writeFileSync(cfg, JSON.stringify(j2, null, 2) + '\n');
  const r3 = run(CONTA, ['revogar', '--config', cfg, ...REF]), j3 = lerJ(cfg);
  t('conta: com a config mudada depois da emissão (troca de códigos), revogar só retira a conta e mantém o código novo',
    r3.j?.estado === 'REVOGADA' && r3.j?.bytes_de_antes_da_emissao === false && j3.users.length === 4 && j3.users[0].token === novoAt && j3.users.every(u => u.actor_id !== 'ponte-nuvem'), r3.j);
  const d2 = tmp('conta2'), cfg2 = novaCfg(d2, [{ actor_id: 'ponte-nuvem', role: 'gerente', label: 'x', token: tok() }]), b2 = fs.readFileSync(cfg2);
  const e3 = run(CONTA, ['emitir', '--config', cfg2, ...REF]);
  t('conta: ponte-nuvem já existente com outro papel é recusada sem mudar nada', e3.codigo === 2 && sha(fs.readFileSync(cfg2)) === sha(b2), e3.j);
  const d3 = tmp('conta3'), cfg3 = novaCfg(d3, [], ESPERADO.slice(1).map(([a, r, l]) => ({ actor_id: a, role: r, label: l, token: tok() }))), b3 = fs.readFileSync(cfg3);
  const e4 = run(CONTA, ['emitir', '--config', cfg3, ...REF]);
  t('conta: sem operador humano na config é recusado (a máquina não vira o primeiro operador)', e4.codigo === 2 && sha(fs.readFileSync(cfg3)) === sha(b3), e4.j);
  // Mutantes: a invariante tem de pegar a escrita errada e devolver a config do backup.
  const fonte = fs.readFileSync(CONTA, 'utf8'), alvo = 'users: [...antes.j.users, { actor_id: ID, role: PAPEL, label: ROTULO, token }]';
  if (!fonte.includes(alvo)) t('conta: ponto de mutação existe', false);
  for (const [nome, troca] of [['conta no começo', 'users: [{ actor_id: ID, role: PAPEL, label: ROTULO, token }, ...antes.j.users]'],
    ['rótulo de um perfil existente muda', "users: [...antes.j.users.map((u, i) => i ? u : { ...u, label: u.label + ' ' }), { actor_id: ID, role: PAPEL, label: ROTULO, token }]"],
    ['duas contas novas', "users: [...antes.j.users, { actor_id: ID, role: PAPEL, label: ROTULO, token }, { actor_id: 'outra', role: 'gerente', label: 'x', token: token + 'x' }]"]]) {
    const dm = tmp('mut'), m = path.join(dm, 'conta-mutante.cjs'); fs.writeFileSync(m, fonte.replace(alvo, troca));
    const cm = novaCfg(dm), bm = fs.readFileSync(cm), rm = run(m, ['emitir', '--config', cm, ...REF]);
    t('conta (mutante: ' + nome + '): recusado e a config volta do backup byte a byte', rm.codigo === 2 && /invariante/.test(rm.j?.motivo || '') && sha(fs.readFileSync(cm)) === sha(bm), rm.j);
  }
}

// ---------- B. 5195 falsa ----------
const SERVIDOR = `const http=require('http'),fs=require('fs'),path=require('path');
const cfg=JSON.parse(fs.readFileSync(path.join(__dirname,'console-operacional.json'),'utf8'));
const est=()=>JSON.parse(fs.readFileSync(path.join(__dirname,'estado-falso.json'),'utf8'));
http.createServer((q,r)=>{const j=(s,b)=>{r.writeHead(s,{'content-type':'application/json'});r.end(JSON.stringify(b));};
 const e=est(),k=(q.headers.authorization||'').replace(/^Bearer /,''),u=cfg.users.find(x=>x.token===k&&!(e.recusar||[]).includes(x.actor_id));
 if(q.url==='/api/health')return j(200,{ok:true,gps_production:e.gps});
 // Como tools/entregas_pilot_server.ts: GET /api/session responde 200 sempre, com actor nulo para código desconhecido.
 if(q.url==='/api/session')return j(200,{actor:u?{actor_id:u.actor_id,role:u.role}:null});
 if(!u)return j(401,{ok:false});
 if(q.url==='/api/snapshot')return j(200,{unit_id:'ITAIM',internal_riders:[],trips:e.trips});
 if(q.url==='/api/central/mapa'){if(!['gerente','lider_delivery','operador_expedicao'].includes(u.role))return j(403,{ok:false});
  fs.appendFileSync(path.join(__dirname,'auditoria-rota-falsa.jsonl'),JSON.stringify({actor_id:u.actor_id})+'\\n');
  return j(200,{ok:true,now:new Date().toISOString(),gps_active:e.gps,trips:[]});}
 j(404,{ok:false});}).listen(Number(process.env.PORTA_FALSA),'127.0.0.1');
`;
const ABRIR = `const cp=require('child_process'),path=require('path');
cp.spawn(process.execPath,[path.join(__dirname,'entregas_pilot_server.js')],{detached:true,stdio:'ignore',windowsHide:true,env:process.env}).unref();
`;
const portaLivre = () => new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const esperar = ms => new Promise(r => setTimeout(r, ms));
function pidPorta(p) {
  const o = cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-NetTCPConnection -LocalPort ' + p + ' -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess'], { encoding: 'utf8', windowsHide: true });
  return Number((o.stdout || '').trim()) || null;
}
async function pedir(url, rota, token) {
  try { const r = await fetch(url + rota, { headers: token ? { Authorization: 'Bearer ' + token } : {}, signal: AbortSignal.timeout(3000) }); return { status: r.status, body: await r.json().catch(() => null) }; }
  catch { return { status: 0 }; }
}

(async () => {
  const PORTA = await portaLivre(), URL = 'http://127.0.0.1:' + PORTA, svc = tmp('svc');
  const env = { SVC_5195: svc, URL_5195: URL, PORTA_FALSA: String(PORTA), CHAVES_APP_5195: path.join(svc, 'nao-existe.json'), TXT_CODIGOS_5195: path.join(svc, 'nao-existe.txt'),
    COFRE_SEGURO: path.join(LABS, 'cofre', 'cofre-seguro.cjs') };
  fs.writeFileSync(path.join(svc, 'entregas_pilot_server.js'), SERVIDOR); fs.writeFileSync(path.join(svc, 'abrir-entregas-itaim.cjs'), ABRIR);
  const estado = e => fs.writeFileSync(path.join(svc, 'estado-falso.json'), JSON.stringify(e));
  const cfg = novaCfg(svc);
  estado({ gps: true, trips: [{ trip_id: 'v1', state: 'encerrada' }] });
  const subir = async () => { cp.spawnSync(process.execPath, [path.join(svc, 'abrir-entregas-itaim.cjs')], { env: { ...process.env, ...env }, windowsHide: true }); for (let i = 0; i < 40 && (await pedir(URL, '/api/health')).status !== 200; i++) await esperar(250); };
  try {
    await subir();
    t('5195 falsa no ar', (await pedir(URL, '/api/health')).status === 200);

    // Pacote do executor: as peças ao lado dele, como no caixa; o instalador com os originais falsos do lab de teste.
    const pkg = tmp('pkg'), lab = tmp('lab');
    for (const [de, para] of [[process.env.Q044_EXECUTOR || path.join(AQUI, 'executar-q044.cjs'), 'executar-q044.cjs'], [CONTA, 'conta-ponte-5195.cjs'], [process.env.Q044_TROCA || path.join(AQUI, '..', 'trocar-codigos-5195.cjs'), 'trocar-codigos-5195.cjs'],
      [path.join(LABS, 'caixa-central-0812', 'dispatch-overview-source-itaim.mjs'), 'dispatch-overview-source-itaim.mjs'], [path.join(LABS, 'servidor', 'dispatch-overview-itaim.mjs'), 'dispatch-overview-itaim.mjs']]) fs.copyFileSync(de, path.join(pkg, para));
    const origC = Buffer.from('// contrato original falso do teste\nexport const x = 1;\n'), origF = Buffer.from('// fonte original falsa do teste\nexport const y = 1;\n');
    const inst = fs.readFileSync(path.join(LABS, 'caixa-central-0812', 'instalar-central-volta.cjs'), 'utf8')
      .replace('965ddccfe982ed2c6b75769b54b5c13bcb73d4f1a7b8bc9302a1f704ce8d10ce', sha(origC)).replace('0c2c0632b475365f87fc9fcbc0fb64a65a9c54de1bda1a3cd30a0519937be553', sha(origF));
    fs.writeFileSync(path.join(pkg, 'instalar-central-volta.cjs'), inst);
    // Lab com a ponte v2 instalada (estado do caixa desde 16h10 de 08/12) e as cópias dos originais.
    fs.writeFileSync(path.join(lab, 'dispatch-overview-itaim.mjs'), fs.readFileSync(path.join(LABS, 'servidor', 'dispatch-overview-itaim.mjs')));
    fs.writeFileSync(path.join(lab, 'dispatch-overview-source-itaim.mjs'), git('f5110784', 'labs/copiloto-itaim-nuvem/caixa-central-0812/dispatch-overview-source-itaim.mjs'));
    fs.writeFileSync(path.join(lab, 'dispatch-overview-itaim.mjs.antes-central-volta-0812'), origC); fs.writeFileSync(path.join(lab, 'dispatch-overview-source-itaim.mjs.antes-central-volta-0812'), origF);
    fs.writeFileSync(path.join(lab, 'package.json'), '{"type":"module"}');
    const troca = path.join(svc, 'trocar-codigos-caixa.cjs'); fs.writeFileSync(troca, git('7c1ffba1', 'labs/copiloto-itaim-nuvem/entregas-5195/trocar-codigos-5195.cjs'));
    const kit = path.join(svc, 'kit-falso.cjs'); fs.writeFileSync(kit, 'console.log(JSON.stringify({ok:true}))');
    const sup = path.join(svc, 'estado-supervisor.json'); fs.writeFileSync(sup, JSON.stringify({ componentes: { a: { ok: true }, b: { ok: true } }, alertas: [] }));
    const envX = { ...env, LAB_PONTE: lab, TROCA_5195: troca, KIT_0013: kit, SUPERVISOR_ESTADO: sup };
    const X = path.join(pkg, 'executar-q044.cjs'), D = ['--decisao-cesar', 'Q-044 / D132 (teste)'];
    const fonteLab = () => sha(fs.readFileSync(path.join(lab, 'dispatch-overview-source-itaim.mjs')));
    const v2 = fonteLab(), v3 = sha(fs.readFileSync(path.join(pkg, 'dispatch-overview-source-itaim.mjs')));
    t('troca de códigos do caixa simulada é a da D118 (ed45a25b…)', sha(fs.readFileSync(troca)) === 'ed45a25bb5b58ee237f086f6d01a57cce8629322f631c4b6da93f916a58a2dc9');

    // B1. Ensaio e recusa com viagem aberta.
    estado({ gps: true, trips: [{ trip_id: 'v1', state: 'em_rota' }] });
    const b0 = fs.readFileSync(cfg);
    const e1 = run(X, ['--ensaio'], envX);
    t('executor --ensaio com viagem aberta: IMPEDIDO, sem mudar nada', e1.j?.estado === 'IMPEDIDO' && e1.j.impedimentos.some(m => /viagem/.test(m)) && sha(fs.readFileSync(cfg)) === sha(b0) && fonteLab() === v2, e1.j);
    const x0 = run(X, ['--executar', ...D], envX);
    t('executor --executar com viagem aberta: NAO_INICIADO, config e ponte iguais', x0.j?.estado === 'NAO_INICIADO' && sha(fs.readFileSync(cfg)) === sha(b0) && fonteLab() === v2 && !fs.existsSync(troca + '.antes-q044'), x0.j);
    estado({ gps: true, trips: [{ trip_id: 'v1', state: 'encerrada' }] });
    const e2 = run(X, ['--ensaio'], envX);
    t('executor --ensaio sem viagem aberta: PRONTO (ponte v3 ensaiada numa cópia, conta ainda não existe)', e2.j?.estado === 'PRONTO' && e2.j.passos[0].conta === 'NAO_EXISTE' && fonteLab() === v2, e2.j);

    // B2. Falha injetada depois de emitir: a 5195 recusa a conta da ponte → rollback automático.
    estado({ gps: true, trips: [], recusar: ['ponte-nuvem'] });
    const pid0 = pidPorta(PORTA), xf = run(X, ['--executar', ...D], envX), rb = xf.j?.passos?.find(p => p.nome === 'rollback_revogar');
    t('executor com falha na prova: REVERTIDO, config byte a byte igual à de antes, atendimento provado',
      xf.j?.estado === 'REVERTIDO' && xf.codigo === 1 && rb?.exato === true && rb?.config_igual_a_antes === true && sha(fs.readFileSync(cfg)) === sha(b0)
      && xf.j.passos.find(p => p.nome === 'rollback_prova')?.atendimento === true, xf.j);
    t('executor com falha: a 5195 foi religada de verdade (outro processo)', pidPorta(PORTA) && pidPorta(PORTA) !== pid0);
    t('executor com falha: a ponte v3 fica (sem a conta ela é a v2)', fonteLab() === v3);

    // B3. Executar de verdade.
    estado({ gps: true, trips: [] });
    fs.rmSync(path.join(svc, 'auditoria-rota-falsa.jsonl'), { force: true });
    const pid1 = pidPorta(PORTA), x1 = run(X, ['--executar', ...D], envX), prova = x1.j?.passos?.find(p => p.nome === 'prova');
    const cfgDepois = lerJ(cfg), maq = cfgDepois.users.find(u => u.actor_id === 'ponte-nuvem');
    t('executor --executar: EXECUTADO', x1.j?.estado === 'EXECUTADO' && x1.codigo === 0, x1.j);
    t('executor: prova com saúde 200, atendimento, sessão da ponte e Central 200 com GPS ligado', prova?.saude === 200 && prova?.atendimento === true && prova?.ponte_sessao === true && prova?.central_status === 200 && prova?.central_gps_active === true, prova);
    t('executor: a 5195 foi religada (outro processo) e só ela', pidPorta(PORTA) !== pid1);
    t('executor: a leitura da Central entrou na auditoria de rota como ponte-nuvem', fs.readFileSync(path.join(svc, 'auditoria-rota-falsa.jsonl'), 'utf8').trim().split('\n').every(l => JSON.parse(l).actor_id === 'ponte-nuvem'));
    t('executor: conta no fim, 4 perfis de antes iguais', cfgDepois.users.length === 5 && cfgDepois.users[4] === maq && JSON.stringify(cfgDepois.users.slice(0, 4)) === JSON.stringify(JSON.parse(b0).users));
    t('executor: troca de códigos do caixa passou para a versão D132, com cópia da D118', sha(fs.readFileSync(troca)) === sha(fs.readFileSync(path.join(pkg, 'trocar-codigos-5195.cjs'))) && sha(fs.readFileSync(troca + '.antes-q044')) === 'ed45a25bb5b58ee237f086f6d01a57cce8629322f631c4b6da93f916a58a2dc9');
    const reciboX = fs.readFileSync(path.join(svc, 'RECIBO_Q044_PONTE.json'), 'utf8');
    t('executor: nenhum código na saída nem no recibo', limpo(x1.out + reciboX + xf.out + e1.out + e2.out, tokens(cfg)));
    t('executor: kit e supervisor resumidos', x1.j?.verificacoes?.kit_0013?.ok === true && x1.j?.verificacoes?.supervisor?.ok === 2 && x1.j?.verificacoes?.supervisor?.total === 2, x1.j?.verificacoes);

    // B4. Troca de códigos (versão D132) com a 5ª conta: troca as 5, o envelope do César leva só as 4 pessoas.
    const par = crypto.generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    const pub = path.join(svc, 'pub.pem'), envl = path.join(svc, 'envelope.json'); fs.writeFileSync(pub, par.publicKey);
    const antes5 = tokens(cfg), tr = run(troca, [pub, envl], env), depois5 = tokens(cfg);
    t('troca de códigos com a conta da ponte: TROCADO e as 5 provadas', /TROCADO/.test(tr.out) && depois5.length === 5 && depois5.every((k, i) => k !== antes5[i]), tr.out.slice(0, 400));
    const C = require(path.join(LABS, 'cofre', 'cofre-seguro.cjs')), aberto = C.abrir(lerJ(envl), par.privateKey);
    t('troca de códigos: o envelope do César leva só as 4 pessoas', aberto.users.length === 4 && aberto.users.every(u => u.actor_id !== 'ponte-nuvem'));
    const sm = await pedir(URL, '/api/session', depois5[4]);
    t('troca de códigos: a ponte segue entrando com o código novo (lido da config a cada janela)', sm.status === 200 && sm.body?.actor?.actor_id === 'ponte-nuvem');
    t('troca de códigos: nenhum código na saída', limpo(tr.out, [...antes5, ...depois5]));

    // B5. Desfazer: revoga (a config mudou com a troca: só retira a conta), religa e prova o atendimento.
    const dz = run(X, ['--desfazer', ...D], envX), cfgDz = lerJ(cfg);
    t('executor --desfazer: DESFEITO, conta fora, códigos das pessoas mantidos', dz.j?.estado === 'DESFEITO' && cfgDz.users.length === 4 && JSON.stringify(cfgDz.users.map(u => u.token)) === JSON.stringify(depois5.slice(0, 4)), dz.j);
    const sx = await pedir(URL, '/api/session', depois5[4]);
    t('executor --desfazer: a 5195 não reconhece mais a conta da ponte', sx.status === 200 && sx.body?.actor === null, sx);

    // B6. Troca de códigos com 4 perfis (regressão da D118) e com uma 5ª conta estranha (recusa sem mexer).
    const tr4 = run(troca, [pub, envl], env);
    t('troca de códigos com 4 perfis: TROCADO (como na D118)', /TROCADO/.test(tr4.out) && tokens(cfg).length === 4, tr4.out.slice(0, 300));
    const j5 = lerJ(cfg); j5.users.push({ actor_id: 'estranho', role: 'operador_expedicao', label: 'x', token: tok() }); fs.writeFileSync(cfg, JSON.stringify(j5, null, 2) + '\n');
    const b5 = fs.readFileSync(cfg), tr5 = run(troca, [pub, envl], env);
    t('troca de códigos com uma 5ª conta que não é a da ponte: recusa sem mexer', /PERFIS_DIFERENTES_DO_ESPERADO/.test(tr5.out) && sha(fs.readFileSync(cfg)) === sha(b5), tr5.out.slice(0, 300));
  } finally {
    const p = pidPorta(PORTA); if (p) try { process.kill(p); } catch { }
  }

  // ---------- C. Instalador da ponte v3 numa pasta falsa ----------
  {
    const pkg = tmp('ipkg'); const origC = Buffer.from('// c\n'), origF = Buffer.from('// f\n');
    fs.writeFileSync(path.join(pkg, 'instalar-central-volta.cjs'), fs.readFileSync(path.join(LABS, 'caixa-central-0812', 'instalar-central-volta.cjs'), 'utf8')
      .replace('965ddccfe982ed2c6b75769b54b5c13bcb73d4f1a7b8bc9302a1f704ce8d10ce', sha(origC)).replace('0c2c0632b475365f87fc9fcbc0fb64a65a9c54de1bda1a3cd30a0519937be553', sha(origF)));
    fs.copyFileSync(path.join(LABS, 'caixa-central-0812', 'dispatch-overview-source-itaim.mjs'), path.join(pkg, 'dispatch-overview-source-itaim.mjs'));
    fs.copyFileSync(path.join(LABS, 'servidor', 'dispatch-overview-itaim.mjs'), path.join(pkg, 'dispatch-overview-itaim.mjs'));
    const I = path.join(pkg, 'instalar-central-volta.cjs');
    for (const [nome, fonte, aceita] of [['v1 (D130, fe25dc8b…)', git('f5110784^', 'labs/copiloto-itaim-nuvem/caixa-central-0812/dispatch-overview-source-itaim.mjs'), true],
      ['v2 (D131, a43c8de0…)', git('f5110784', 'labs/copiloto-itaim-nuvem/caixa-central-0812/dispatch-overview-source-itaim.mjs'), true], ['desconhecida', Buffer.from('// outra\n'), false]]) {
      const lab = tmp('ilab'); fs.writeFileSync(path.join(lab, 'package.json'), '{"type":"module"}');
      fs.copyFileSync(path.join(LABS, 'servidor', 'dispatch-overview-itaim.mjs'), path.join(lab, 'dispatch-overview-itaim.mjs'));
      fs.writeFileSync(path.join(lab, 'dispatch-overview-source-itaim.mjs'), fonte);
      fs.writeFileSync(path.join(lab, 'dispatch-overview-itaim.mjs.antes-central-volta-0812'), origC); fs.writeFileSync(path.join(lab, 'dispatch-overview-source-itaim.mjs.antes-central-volta-0812'), origF);
      const r = run(I, [lab, '--instalar']), h = sha(fs.readFileSync(path.join(lab, 'dispatch-overview-source-itaim.mjs')));
      if (aceita) {
        t('instalador: de ' + nome + ' para a v3', r.j?.estado === 'INSTALADO' && r.j.antes['dispatch-overview-source-itaim.mjs'] === 'ANTERIOR' && h === sha(fs.readFileSync(path.join(pkg, 'dispatch-overview-source-itaim.mjs'))), r.j);
        const r2 = run(I, [lab, '--instalar']);
        t('instalador: instalar de novo não muda nada (' + nome + ')', r2.j?.estado === 'INSTALADO' && r2.j.antes['dispatch-overview-source-itaim.mjs'] === 'NOVO', r2.j);
        const r3 = run(I, [lab, '--desfazer']);
        t('instalador: desfazer devolve os originais (' + nome + ')', r3.j?.estado === 'DESFEITO' && sha(fs.readFileSync(path.join(lab, 'dispatch-overview-source-itaim.mjs'))) === sha(origF), r3.j);
      } else t('instalador: fonte desconhecida é recusada sem mexer', r.j?.estado === 'FALHOU' && h === sha(fonte), r.j);
    }
  }
  console.log((ok === n ? 'APROVADO ' : 'REPROVADO ') + ok + '/' + n);
  process.exitCode = ok === n ? 0 : 1;
})().catch(e => { console.log('ERRO ' + e.stack); process.exitCode = 1; });
