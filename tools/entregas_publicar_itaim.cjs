"use strict";
/**
 * Publica uma versão do Entregas no caixa do Itaim, com volta automática.
 *
 *   empacotar <receita> <loja> <mapa> <pacote>   aqui: compila e junta num arquivo só o que muda em relação a <loja>, a cópia exata da pasta de lá
 *   conferir <pacote> <sha256>                   na loja, só lê: diz se pode publicar e, se não, o que impede
 *   publicar=SIM <pacote> <sha256>               na loja: guarda o que existe, troca tudo de uma vez, religa, prova e observa; falhou, volta sozinho
 *   voltar=SIM <id>                              na loja: desfaz a publicação <id>
 *
 * Mexe só no piloto (5195): código, mapa de ruas e o botão da mesa. Banco, contas, termo, GPS, portão e serviço crítico
 * ficam como estão. Nada se perde: o que saiu fica em `publicacoes/<id>/antes`.
 */
const fs = require("node:fs"), path = require("node:path"), net = require("node:net"), zlib = require("node:zlib");
const { createHash } = require("node:crypto"), { spawnSync } = require("node:child_process");

const RAIZ = "C:\\Users\\Tata\\DeliveryOS-Ensaio", SERVICO = RAIZ + "\\itaim-dispatch-service-20261204";
const LOJA = {
  app: RAIZ + "\\dispatch-intake-candidate-20261203",
  dados: SERVICO + "\\console-data",
  mesa: "C:\\Users\\Tata\\OneDrive\\Desktop",
  publicacoes: SERVICO + "\\publicacoes",
  contas: SERVICO + "\\console-operacional.json",
  manifesto: "RELEASE_COMBINED_RETENTION_20261204.json", // o lançador só sobe o piloto se estes arquivos baterem
  religar: SERVICO + "\\recuperar-entregas-itaim.cjs",
  viagens: "C:\\Users\\Tata\\AndroidBuild\\viagens-abertas.cjs",
  piloto: "http://127.0.0.1:5195", portao: "http://127.0.0.1:5196",
  fechada: ["23:05", "10:00"], soltar_ms: 15_000, observar_ms: 45_000,
  ...(process.env.ENTREGAS_LOJA ? JSON.parse(fs.readFileSync(process.env.ENTREGAS_LOJA, "utf8")) : {}),
};
const PILOTO = path.join(LOJA.app, "dist", "tools", "entregas_pilot_server.js"), MANIFESTO = path.join(LOJA.app, LOJA.manifesto);

const sha = b => createHash("sha256").update(b).digest("hex");
const shaDe = f => fs.existsSync(f) ? sha(fs.readFileSync(f)) : null;
const lerJson = f => JSON.parse(fs.readFileSync(f, "utf8"));
const esperar = ms => new Promise(r => setTimeout(r, ms));
const alvo = a => path.join(LOJA[a.onde], ...a.path.split("/"));
const copia = (pasta, quando, a) => path.join(pasta, quando, a.onde, ...a.path.split("/"));

/** Troca de uma vez: quem lê nunca vê arquivo pela metade. No Windows, o antivírus pode segurar o arquivo por um instante. */
async function trocar(de, para) {
  fs.mkdirSync(path.dirname(para), { recursive: true });
  for (let i = 0; ; i++) {
    try { return fs.renameSync(de, para); }
    catch (e) { if (i >= 50 || !["EPERM", "EACCES", "EBUSY"].includes(e.code)) throw e; await esperar(100); }
  }
}
async function gravar(file, conteudo) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fd = fs.openSync(file + ".novo", "w");
  try { fs.writeFileSync(fd, conteudo); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  await trocar(file + ".novo", file);
}

function abrirPacote(file, esperado) {
  const bytes = fs.readFileSync(file);
  if (sha(bytes) !== esperado) throw Error("O pacote não é o que foi conferido.");
  const p = JSON.parse(zlib.gunzipSync(bytes));
  if (p.v !== 1 || !/^[a-z0-9-]{8,40}$/.test(p.id) || !p.arquivos?.length || !p.apoio?.length || !p.provas?.length) throw Error("Pacote fora do formato.");
  for (const a of p.arquivos) {
    if (!["app", "dados", "mesa"].includes(a.onde) || /[\\:]/.test(a.path) || a.path.split("/").some(x => !x || x === "." || x === "..")) throw Error("Caminho fora da pasta: " + a.path);
    if (sha(a.conteudo) !== a.depois) throw Error("Conteúdo diferente do conferido: " + a.path);
  }
  return p;
}

/** Os programas em Node que estão no ar, com a linha de comando de cada um. */
function processos() {
  if (process.platform !== "win32") return fs.readdirSync("/proc").filter(x => /^\d+$/.test(x))
    .flatMap(x => { try { return [[Number(x), fs.readFileSync(`/proc/${x}/cmdline`, "utf8").replaceAll("\0", " ")]]; } catch { return []; } });
  for (let i = 0; ; i++) {
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Filter 'Name=''node.exe''' | Select-Object ProcessId,CommandLine)"], { windowsHide: true, encoding: "utf8", timeout: 20_000 });
    try { return JSON.parse(r.stdout).map(p => [p.ProcessId, p.CommandLine ?? ""]); }
    catch { if (i === 2) throw Error("Não deu para ver os programas no ar."); }
  }
}
/** Os pilotos desta pasta. */
const pilotos = () => processos().filter(([, linha]) => linha.toLowerCase().includes(PILOTO.toLowerCase())).map(([pid]) => pid);
const portaOcupada = porta => new Promise(ok => {
  const s = net.connect({ host: "127.0.0.1", port: porta }, () => { s.destroy(); ok(true); });
  s.on("error", () => ok(false)).setTimeout(1500, () => { s.destroy(); ok(true); });
});
async function parar() {
  for (const pid of pilotos()) process.kill(pid);
  for (const ate = Date.now() + LOJA.soltar_ms; Date.now() < ate;) { if (!await portaOcupada(Number(new URL(LOJA.piloto).port))) return; await esperar(100); }
  throw Error("A porta do piloto não soltou.");
}

const pedir = (url, conta) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: conta ? { Authorization: "Bearer " + conta } : {} });
/** O mesmo que o lançador exige para dizer que o piloto está bom. */
async function saude() {
  const r = await pedir(LOJA.piloto + "/api/health"), h = await r.json();
  const falta = Object.entries({ source_mode: "real", storage_backend: "postgres", gps_production: true, term_publishable: true, dispatch_location_read_configured: true, lan: false })
    .filter(([k, v]) => h[k] !== v).map(([k]) => k);
  if (!h.native_inbound_receipts?.available) falta.push("native_inbound_receipts");
  if (!r.ok || falta.length) throw Error("Saúde do piloto: " + (falta.join(", ") || r.status));
}
async function religar() {
  const r = spawnSync(process.execPath, [LOJA.religar], { windowsHide: true, encoding: "utf8", timeout: 90_000 });
  if (r.status !== 0) throw Error("O piloto não subiu: " + (r.stdout || "").trim().slice(-200));
  await saude();
}

/**
 * O que a versão nova precisa responder para ficar; cada pacote traz as suas provas. A que `so_avisa` não derruba a
 * versão: volta na lista de avisos. O código da conta nunca sai daqui.
 */
async function provar(provas) {
  const contas = lerJson(LOJA.contas).users, avisos = [];
  for (const p of provas) try {
    const conta = p.conta && contas.find(u => u.actor_id === p.conta)?.token;
    if (p.conta && !conta) throw Error("conta de conferência ausente");
    const r = await pedir(LOJA[p.porta] + p.rota, conta), corpo = Buffer.from(await r.arrayBuffer());
    if (r.status !== p.status) throw Error("respondeu " + r.status);
    if (p.sha256 && sha(corpo) !== p.sha256 || p.contem && !corpo.includes(p.contem)) throw Error("conteúdo diferente do esperado");
  } catch (e) {
    const falha = `${p.porta} ${p.rota}: ${e.message}`;
    if (!p.so_avisa) throw Error(falha);
    avisos.push(falha);
  }
  return avisos;
}

/** Subir e responder não basta: fica olhando o mesmo processo até passar a primeira conta dos km (30 s depois da subida). */
async function observar() {
  const [pid] = pilotos(), caiu = () => { if (!pilotos().includes(pid)) throw Error("O piloto caiu logo depois de subir."); };
  for (const ate = Date.now() + LOJA.observar_ms; Date.now() < ate;) {
    await esperar(LOJA.observar_ms / 9);
    await saude().catch(e => { caiu(); throw e; });
  }
  caiu(); // o vigia da loja pode ter religado no meio: responde, mas é outro processo
}

function lojaFechada([de, ate], agora = new Date()) {
  const h = [agora.getHours(), agora.getMinutes()].map(n => String(n).padStart(2, "0")).join(":");
  return de > ate ? h >= de || h < ate : h >= de && h < ate;
}
function viagensAbertas() {
  const saida = spawnSync(process.execPath, [LOJA.viagens], { windowsHide: true, encoding: "utf8", timeout: 30_000 }).stdout.trim();
  return /^\d+$/.test(saida) ? Number(saida) : null;
}

/** Só lê. Devolve o que impede publicar agora. */
async function conferir(p) {
  if (p.arquivos.every(a => shaDe(alvo(a)) === a.depois)) return ["Esta versão já está na loja."];
  const impede = [], pasta = path.join(LOJA.publicacoes, p.id), noAr = pilotos(), abertas = viagensAbertas();
  for (const a of p.arquivos) { const h = shaDe(alvo(a)); if (h !== a.antes) impede.push(`Diferente do esperado: ${a.onde} ${a.path} (${h ? h.slice(0, 16) : "não existe"})`); }
  for (const f of p.apoio) if (shaDe(path.join(LOJA.app, f.path)) !== f.sha256) impede.push("A versão nova depende de um arquivo que na loja falta ou é outro: " + f.path);
  for (const f of lerJson(MANIFESTO).files) if (shaDe(path.join(LOJA.app, f.name)) !== f.sha256) impede.push("Fora do manifesto da loja: " + f.name);
  if (fs.existsSync(pasta)) impede.push(`A publicação ${p.id} já foi tentada: ${lerJson(path.join(pasta, "estado.json")).estado}.`);
  if (noAr.length !== 1) impede.push(`Há ${noAr.length} pilotos no ar.`);
  for (const pid of noAr) try { process.kill(pid, 0); } catch (e) { impede.push("Sem permissão para parar o piloto: " + e.code); } // sinal 0 só pergunta
  await saude().catch(e => impede.push(e.message));
  if (abertas !== 0) impede.push(abertas === null ? "Não deu para contar as viagens abertas." : `Há ${abertas} viagem(ns) aberta(s).`);
  if (!lojaFechada(LOJA.fechada)) impede.push(`Loja aberta: só entre ${LOJA.fechada.join(" e ")}.`);
  return impede;
}

async function publicar(p) {
  const impede = await conferir(p);
  if (impede.length) return { estado: "NADA_MUDOU", impede };
  const pasta = path.join(LOJA.publicacoes, p.id);
  const registro = { id: p.id, commit: p.commit, arquivos: p.arquivos.map(({ onde, path, antes, depois }) => ({ onde, path, antes, depois })) };
  const anotar = (estado, mais) => gravar(path.join(pasta, "estado.json"), JSON.stringify(Object.assign(registro, { estado, em: new Date().toISOString() }, mais), null, 1));
  try { // tudo o que pode faltar (disco, permissão) falta aqui, com o piloto ainda no ar
    await anotar("GUARDANDO");
    for (const a of p.arquivos) {
      if (a.antes) await gravar(copia(pasta, "antes", a), fs.readFileSync(alvo(a)));
      await gravar(copia(pasta, "depois", a), a.conteudo);
    }
    await gravar(path.join(pasta, "antes", LOJA.manifesto), fs.readFileSync(MANIFESTO));
    if (p.arquivos.some(a => shaDe(copia(pasta, "antes", a)) !== a.antes || shaDe(copia(pasta, "depois", a)) !== a.depois)
      || shaDe(path.join(pasta, "antes", LOJA.manifesto)) !== shaDe(MANIFESTO)) throw Error("a cópia saiu diferente");
  } catch (e) { return { estado: "NADA_MUDOU", impede: ["Não deu para guardar a versão atual: " + e.message] }; }

  const inicio = Date.now();
  try {
    await anotar("TROCANDO");
    await parar();
    for (const a of p.arquivos) await trocar(copia(pasta, "depois", a), alvo(a));
    const m = lerJson(MANIFESTO), novo = new Map(p.arquivos.filter(a => a.onde === "app").map(a => [a.path, a.depois]));
    for (const f of m.files) f.sha256 = novo.get(f.name) ?? f.sha256;
    m["publicacao_" + p.id.replaceAll("-", "_")] = { at: new Date().toISOString(), commit: p.commit, arquivos: p.arquivos.length, volta: "voltar=SIM " + p.id };
    await gravar(MANIFESTO, JSON.stringify(m, null, 2) + "\n");
    await religar();
    const parado_ms = Date.now() - inicio, avisos = await provar(p.provas), fim = { parado_ms, provas: p.provas.length, avisos };
    await observar();
    await anotar("PUBLICADO", fim);
    return { estado: "PUBLICADO", arquivos: p.arquivos.length, ...fim };
  } catch (e) {
    const fim = { motivo: e.message };
    try { await voltar(registro, pasta); } catch (v) { fim.volta = v.message; }
    const estado = fim.volta ? "VOLTA_FALHOU" : "VOLTOU_SOZINHO";
    await anotar(estado, fim);
    return { estado, ...fim };
  }
}

/** Põe de volta, byte a byte, o que foi guardado, e religa. Os arquivos voltam mesmo se o piloto não parar: quem o religar depois sobe a versão antiga. */
async function voltar(registro, pasta) {
  const parou = await parar().then(() => null, e => e);
  for (const a of registro.arquivos) {
    if (a.antes) await gravar(alvo(a), fs.readFileSync(copia(pasta, "antes", a)));
    else {
      if (fs.existsSync(alvo(a))) fs.rmSync(alvo(a));
      try { fs.rmdirSync(path.dirname(alvo(a))); } catch { /* pasta com mais coisa fica */ }
    }
  }
  await gravar(MANIFESTO, fs.readFileSync(path.join(pasta, "antes", LOJA.manifesto)));
  const errado = registro.arquivos.find(a => shaDe(alvo(a)) !== a.antes);
  if (errado) throw Error("A volta não ficou igual: " + errado.path);
  if (parou) throw parou;
  await religar();
}
async function desfazer(id) {
  if (!/^[a-z0-9-]{8,40}$/.test(id ?? "")) throw Error("Diga qual publicação desfazer.");
  const pasta = path.join(LOJA.publicacoes, id), registro = lerJson(path.join(pasta, "estado.json"));
  // Interrompida no meio (faltou luz), cada arquivo está de um jeito ou do outro. Um terceiro jeito é mudança de outra pessoa.
  const outros = registro.arquivos.filter(a => ![a.antes, a.depois].includes(shaDe(alvo(a))));
  if (outros.length) return { estado: "NADA_MUDOU", impede: outros.map(a => "Mudou depois da publicação: " + a.path) };
  if (registro.arquivos.every(a => shaDe(alvo(a)) === a.antes)) return { estado: "NADA_MUDOU", impede: ["A loja já está como antes desta publicação."] };
  await voltar(registro, pasta);
  await gravar(path.join(pasta, "estado.json"), JSON.stringify({ ...registro, estado: "DESFEITA", em: new Date().toISOString() }, null, 1));
  return { estado: "DESFEITA", arquivos: registro.arquivos.length };
}

/** Tudo o que estes programas carregam, direto ou por outro arquivo. Falta um: erro aqui, e não na loja. */
function carregados(programas) {
  const vistos = new Set(), fila = programas.map(f => path.resolve(f));
  for (let f; (f = fila.pop());) {
    if (vistos.has(f)) continue;
    vistos.add(f);
    if (/\.c?js$/.test(f)) for (const [, nome] of fs.readFileSync(f, "utf8").matchAll(/\brequire\(\s*["'](\.[^"']+)["']\s*\)/g)) fila.push(require.resolve(path.resolve(path.dirname(f), nome)));
  }
  return [...vistos];
}

/** Leva a pasta do Entregas inteira e, do resto, só o que os programas carregam; `apoio` é o que já está igual na loja e precisa continuar. */
function empacotar(receita, loja, mapa, saida) {
  const r = lerJson(receita), aqui = path.resolve(__dirname, "..");
  const fazer = (programa, ...args) => {
    const x = spawnSync(programa, args, { cwd: aqui, encoding: "utf8" });
    if (x.status !== 0) throw Error(`${programa} ${args.join(" ")}: ${x.stdout}${x.stderr}`);
    return x.stdout.trim();
  };
  if (fazer("git", "status", "--porcelain")) throw Error("Há mudança fora de commit: o pacote não seria o que o commit diz.");
  const commit = fazer("git", "rev-parse", "HEAD");
  fazer("npm", "run", "build");
  const relativo = f => path.relative(aqui, f).replaceAll("\\", "/"), existe = f => fs.existsSync(path.join(aqui, f));
  const pasta = ["src/entregas", "dist/src/entregas"].flatMap(d => fs.readdirSync(path.join(aqui, d), { recursive: true, withFileTypes: true })
    .filter(e => e.isFile()).map(e => relativo(path.join(e.parentPath, e.name)))).filter(f => !/(^|\/)run-[^/]*tests?(-[^/]*)?\.[a-z]+$/.test(f));
  const usados = carregados(r.programas.map(f => path.join(aqui, f))).map(relativo), fontes = usados.map(f => f.replace(/^dist\/(.*)\.js$/, "$1.ts")).filter(existe);
  const codigo = [...new Set([...pasta, ...usados, ...fontes])].sort().map(f => ({ onde: "app", path: f, antes: shaDe(path.join(loja, f)), de: path.join(aqui, f) }));
  const extras = r.extras.map(x => ({ onde: x.onde, path: x.path, antes: x.antes, de: x.de === "<mapa>" ? mapa : path.join(aqui, x.de) }));
  const todos = [...codigo, ...extras].map(a => ({ ...a, depois: shaDe(a.de) })), arquivos = todos.filter(a => a.antes !== a.depois);
  const apoio = todos.filter(a => a.antes === a.depois && a.onde === "app").map(a => ({ path: a.path, sha256: a.depois }));
  const telas = arquivos.filter(a => a.path.startsWith("src/entregas/ui/") && /\.(js|css)$/.test(a.path)).map(a => ({ rota: a.path.slice("src/entregas/ui".length), status: 200, sha256: a.depois }));
  const provas = [...telas.map(t => ({ porta: "piloto", ...t })), ...telas.filter(t => /^\/(rider-mobile\/|shared\/client\.js)/.test(t.rota)).map(t => ({ porta: "portao", ...t })), ...r.provas];
  const bytes = zlib.gzipSync(JSON.stringify({ v: 1, id: r.id, commit, provas, apoio, arquivos: arquivos.map(({ de, ...a }) => {
    const conteudo = fs.readFileSync(de, "utf8");
    if (sha(conteudo) !== a.depois) throw Error("Não é texto UTF-8: " + a.path);
    return { ...a, conteudo };
  }) }), { level: 9 });
  fs.writeFileSync(saida, bytes);
  return { id: r.id, commit, arquivos: arquivos.length, novos: arquivos.filter(a => !a.antes).length, apoio: apoio.length, provas: provas.length, bytes: bytes.length, sha256: sha(bytes),
    lista: arquivos.map(a => `${a.antes ? "muda" : "novo"} ${a.onde} ${a.path}`) };
}

const NAO_FEZ = ["NAO_PODE_AGORA", "NADA_MUDOU", "VOLTOU_SOZINHO", "VOLTA_FALHOU"];
async function rodar([acao, a, b, ...mais]) {
  if (acao === "empacotar") return empacotar(a, b, ...mais);
  if (acao === "conferir") { const impede = await conferir(abrirPacote(a, b)); return { estado: impede.length ? "NAO_PODE_AGORA" : "PODE_PUBLICAR", impede }; }
  if (acao === "publicar=SIM") return publicar(abrirPacote(a, b));
  if (acao === "voltar=SIM") return desfazer(a);
  throw Error("Uso: empacotar | conferir | publicar=SIM | voltar=SIM");
}
module.exports = { lojaFechada, carregados, conferir };
if (require.main === module) rodar(process.argv.slice(2)).then(r => { console.log(JSON.stringify(r, null, 1)); if (NAO_FEZ.includes(r.estado)) process.exitCode = 1; },
  e => { console.log(JSON.stringify({ estado: "ERRO", motivo: e.message })); process.exitCode = 2; });
