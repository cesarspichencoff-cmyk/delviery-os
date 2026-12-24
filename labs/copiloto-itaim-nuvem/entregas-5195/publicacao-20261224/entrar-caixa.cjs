"use strict";
/**
 * Deixa o ícone "TATA Entregas Itaim" do computador da loja já entrado na conta do Atendimento.
 *
 *   conferir     não muda nada: diz se o ícone abre entrado
 *   entrar=SIM   entra pela própria tela, fecha, abre de novo e confere
 *   sair=SIM     desfaz: o ícone volta a pedir o código
 *
 * O código vai do cadastro da loja direto para o navegador do ícone, na mesma máquina. Nunca é impresso.
 */
const { spawn, spawnSync } = require("node:child_process"), fs = require("node:fs"), path = require("node:path");

const SERVICO = "C:\\Users\\Tata\\DeliveryOS-Ensaio\\itaim-dispatch-service-20261204";
const CAIXA = {
  perfil: SERVICO + "\\perfil-edge-expedicao", contas: SERVICO + "\\console-operacional.json", conta: "atendimento",
  tela: "http://127.0.0.1:5195/console/", navegador: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", mais: [],
  ...(process.env.ENTREGAS_CAIXA ? JSON.parse(fs.readFileSync(process.env.ENTREGAS_CAIXA, "utf8")) : {}),
};
const esperar = ms => new Promise(r => setTimeout(r, ms));
async function ate(oque, ms, erro) {
  for (const fim = Date.now() + ms; Date.now() < fim; await esperar(100)) { const v = await oque(); if (v) return v; }
  throw Error(erro);
}

/** A janela do ícone usa o mesmo perfil: com ela aberta, o navegador não deixa entrar por fora. */
function janelaAberta() {
  const linhas = process.platform === "win32"
    ? spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_Process -Filter 'Name=''msedge.exe''').CommandLine"], { windowsHide: true, encoding: "utf8", timeout: 20_000 })
    : spawnSync("ps", ["-eo", "args"], { encoding: "utf8" });
  if (linhas.status !== 0) throw Error("não deu para ver se a janela está aberta");
  return linhas.stdout.toLowerCase().includes(("--user-data-dir=" + CAIXA.perfil).toLowerCase());
}

/** Abre o navegador do ícone sem janela, mostra a tela a `fazer` e fecha direito, para o que mudou ficar guardado. */
async function naTela(fazer) {
  const porta = path.join(CAIXA.perfil, "DevToolsActivePort");
  fs.rmSync(porta, { force: true });
  const programa = spawn(CAIXA.navegador, ["--headless=new", "--user-data-dir=" + CAIXA.perfil, "--remote-debugging-port=0", "--no-first-run", ...CAIXA.mais, "about:blank"], { stdio: "ignore", windowsHide: true });
  const fechou = new Promise(r => programa.once("exit", r).once("error", r));
  let ws;
  try {
    const [n, caminho] = await ate(() => { try { const l = fs.readFileSync(porta, "utf8").split("\n"); return l.length > 1 && l; } catch { return null; } }, 15_000, "o navegador do ícone não abriu");
    ws = new WebSocket(`ws://127.0.0.1:${n}${caminho}`);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(Error("o navegador do ícone não respondeu")); });
    const falta = new Map();
    let id = 0;
    ws.onmessage = e => { const m = JSON.parse(e.data), p = falta.get(m.id); if (p) { falta.delete(m.id); m.error ? p.no(Error("o navegador recusou")) : p.ok(m.result); } };
    const pedir = (method, params = {}, sessionId) => new Promise((ok, no) => { falta.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
    const { targetId } = await pedir("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await pedir("Target.attachToTarget", { targetId, flatten: true });
    const js = async expression => {
      const r = await pedir("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw Error("a tela recusou");
      return r.result.value;
    };
    /** A tela diz sozinha: com "Sair", está entrado; com o formulário, não. */
    const abrir = async () => {
      await pedir("Page.navigate", { url: CAIXA.tela }, sessionId);
      return await ate(() => js(`location.href===${JSON.stringify(CAIXA.tela)}&&(document.getElementById("accessLogout")?"entrado":document.getElementById("accessGate")?"pede o código":"")`).catch(() => ""), 20_000, "a tela do Entregas não abriu");
    };
    const resposta = await fazer({ js, abrir });
    pedir("Browser.close").catch(() => {});
    return resposta;
  } finally {
    if (await Promise.race([fechou.then(() => false), esperar(10_000).then(() => true)])) programa.kill();
    ws?.close();
  }
}

async function rodar(acao) {
  if (!["conferir", "entrar=SIM", "sair=SIM"].includes(acao)) throw Error("Uso: conferir | entrar=SIM | sair=SIM");
  if (janelaAberta()) return { estado: "NADA_MUDOU", motivo: "A janela do Entregas está aberta no caixa. Feche e rode de novo." };
  const antes = await naTela(t => t.abrir());
  if (acao === "conferir") return { estado: antes };
  const alvo = acao === "sair=SIM" ? "pede o código" : "entrado";
  if (antes === alvo) return { estado: alvo, motivo: "Já estava assim." };
  const codigo = JSON.parse(fs.readFileSync(CAIXA.contas, "utf8")).users.find(u => u.actor_id === CAIXA.conta)?.token;
  if (!codigo) throw Error("a conta do Atendimento não está no cadastro");
  await naTela(async t => {
    await t.abrir();
    if (acao === "sair=SIM") return t.js(`localStorage.removeItem("entregas_pilot_token")`);
    if (!await t.js(`entregasPilotLogin(${JSON.stringify(codigo)}).then(r=>r.ok===true)`)) throw Error("a loja não reconheceu o código da conta");
  });
  const depois = await naTela(t => t.abrir());
  if (depois !== alvo) throw Error("a entrada não ficou guardada");
  return { estado: depois };
}
rodar(process.argv[2]).then(r => { console.log(JSON.stringify(r)); if (r.estado === "NADA_MUDOU") process.exitCode = 1; },
  e => { console.log(JSON.stringify({ estado: "ERRO", motivo: e.message })); process.exitCode = 2; });
