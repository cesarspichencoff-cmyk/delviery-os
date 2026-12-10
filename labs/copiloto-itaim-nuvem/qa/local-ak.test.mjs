// Revisão 09/12-ak — testes dos usuários do restaurante (servidor/local-ak.mjs + revisao-0912-ak/local-ak.sql).
// Os gatilhos rodam num SQLite de verdade (node:sqlite), com a tabela accounts de produção e o esquema novo por cima; o
// lote do D1 é uma transação (falhou um, desfaz todos). Identidades e base são dublês: nenhum e-mail ou senha real.
// Uso: node qa/local-ak.test.mjs [pasta-assets]   (env LOCAL_AK_SERVIDOR = pasta do servidor; LOCAL_AK_SQL = esquema)
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets"));
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 400) : "")); };
const servidor = process.env.LOCAL_AK_SERVIDOR || path.join(raiz, "servidor");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "local-ak-")); fs.mkdirSync(path.join(tmp, "s"));
for (const f of ["local-ak.mjs", "acessos-w.mjs", "central-v.mjs", "central-cartoes-v.mjs", "icones-tata.mjs"]) fs.copyFileSync(path.join(servidor, f), path.join(tmp, "s", f));
fs.writeFileSync(path.join(tmp, "s", "package.json"), '{"type":"module"}');
const L = await import(pathToFileURL(path.join(tmp, "s", "local-ak.mjs")).href);
const SQL = fs.readFileSync(process.env.LOCAL_AK_SQL || path.join(raiz, "revisao-0912-ak", "local-ak.sql"), "utf8");
const DONO = "dono@exemplo.test", ATEND = "atendimento@exemplo.test", PIMENTA = "p".repeat(16) + "-chave-de-teste-local-ak-0912";

function novoBanco() {
  const db = new DatabaseSync(":memory:"); db.exec("PRAGMA foreign_keys=ON;");
  db.exec("CREATE TABLE accounts(username TEXT PRIMARY KEY,sector TEXT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL,email TEXT UNIQUE,session_version INTEGER NOT NULL DEFAULT 1)");
  const c = db.prepare("INSERT INTO accounts VALUES(?,?,?,?,?,1)");
  c.run("cesar", "gerencia", "individual", "active", DONO); c.run("atendimento", "delivery", "sector_station", "active", ATEND); c.run("binho", "gerencia", "individual", "active", "binho@exemplo.test");
  db.exec(SQL); return db;
}
function d1(db, ctl = {}) {
  const st = (sql, args = []) => ({ _sql: sql, _args: args, bind: (...a) => st(sql, a),
    first: async () => { if (ctl.falhar) throw Error("D1_ERROR"); const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    all: async () => { if (ctl.falhar) throw Error("D1_ERROR"); return { results: db.prepare(sql).all(...args).map(r => ({ ...r })) }; },
    run: async () => { if (ctl.falhar) throw Error("D1_ERROR"); const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; } });
  return { prepare: s => st(s), batch: async l => { if (ctl.falhar) throw Error("D1_ERROR"); db.exec("BEGIN");
    try { const out = l.map(s => /^\s*SELECT/i.test(s._sql) ? { results: db.prepare(s._sql).all(...s._args).map(r => ({ ...r })) } : (db.prepare(s._sql).run(...s._args), { results: [] })); db.exec("COMMIT"); return out; }
    catch (e) { db.exec("ROLLBACK"); throw e; } } };
}
const ORIG = "https://tata.test";
function cenario({ banco = novoBanco(), pimenta = PIMENTA } = {}) {
  const vistos = [], ctl = {};
  const base = { fetch: async (req) => { vistos.push(req); const p = new URL(req.url).pathname;
    if (p === "/api/operacao-real") return new Response(JSON.stringify({ schema: 1, unit: "ITAIM", dispatch_overview: { x: 1 }, salao: { y: 1 }, delivery_health: { z: 1 }, chave_nova: 1 }), { status: 200, headers: { "Content-Type": "application/json", ETag: '"e"' } });
    if (p === "/central/usuarios") return new Response("<h1>Usuários e acessos</h1><p>corpo</p>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Length": "40" } });
    return new Response("base " + p, { status: 200, headers: { "Content-Type": "text/plain" } }); } };
  const quemDe = req => req.headers.get("X-Teste-Quem");
  const deps = { perfilDaSessao: async (req) => ({ dono: "dono", atendimento: "atendimento", gerencia: "gerencia" })[quemDe(req)] ?? null,
    dono: async (req) => quemDe(req) === "dono", idDono: async (req) => quemDe(req) === "dono" ? { email: DONO } : quemDe(req) === "atendimento" ? { email: ATEND } : null };
  const env = { ACCESS_DB: d1(banco, ctl), LOCAL_SENHA_PEPPER: pimenta, ASSETS: { fetch: async (r) => { const f = path.join(ativos, new URL(r.url).pathname); return fs.existsSync(f) ? new Response(fs.readFileSync(f, "utf8"), { status: 200 }) : new Response(null, { status: 404 }); } } };
  const w = L.localAK(base, deps);
  const jar = { aparelho: null, operador: null };
  const ir = (p, { quem = null, method = "GET", campos = null, headers = {}, cookies = jar } = {}) => {
    const ck = ["__Host-tataos_firebase=tok"]; if (cookies.aparelho) ck.push("__Host-tata_aparelho=" + cookies.aparelho); if (cookies.operador) ck.push("__Host-tata_operador=" + cookies.operador);
    const h = { Cookie: quem ? ck.join("; ") : (cookies.aparelho ? "__Host-tata_aparelho=" + cookies.aparelho : ""), ...(quem ? { "X-Teste-Quem": quem } : {}), ...(campos ? { Origin: ORIG, "Content-Type": "application/x-www-form-urlencoded" } : {}), ...headers };
    return w.fetch(new Request(ORIG + p, { method: campos ? "POST" : method, headers: h, body: campos ? new URLSearchParams(campos).toString() : undefined }), env, {});
  };
  const guardar = (r, j = jar) => { for (const c of r.headers.getSetCookie?.() ?? []) { const m = c.match(/^__Host-tata_(aparelho|operador)=([^;]*);.*Max-Age=(\d+)/); if (m) j[m[1]] = m[3] === "0" ? null : m[2]; } return r; };
  return { w, banco, vistos, ctl, env, jar, ir, guardar };
}
const todoTexto = db => db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().flatMap(({ name }) => db.prepare("SELECT * FROM " + name).all().flatMap(r => Object.values(r).map(String))).join("\n");
const codigoDe = async r => { const h = await r.text(), m = h.match(/class="codigo">([A-Z2-9]{5}) ([A-Z2-9]{5})</); return m ? m[1] + m[2] : null; };

// ── 1. Interruptor desligado (padrão): nada muda ──
{
  const c = cenario();
  t("padrão: interruptor nasce desligado", c.banco.prepare("SELECT valor FROM local_config").get().valor === 0);
  for (const p of ["/", "/api/operacao-real", "/operacao-real", "/central"]) { const r = await c.ir(p, { quem: "atendimento" }); t("desligado: Atendimento em " + p + " vai à base igual", c.vistos.at(-1)?.url === ORIG + p && (await r.text()).length > 0); }
  const r = await c.ir("/api/operacao-real", { quem: "atendimento" }); t("desligado: dados inteiros (nada cortado)", "dispatch_overview" in (await r.json()));
  const a = await c.ir("/x"); t("anônimo segue para a base", c.vistos.at(-1)?.url === ORIG + "/x" && a.status === 200);
}
// ── 2. Administração só do dono ──
{
  const c = cenario();
  let r = await c.ir("/central/restaurante", { quem: "atendimento" }); t("administração: Atendimento é mandado à Central", r.status === 303);
  r = await c.ir("/central/restaurante", { quem: "gerencia", campos: { acao: "ligar" } }); t("administração: POST de quem não é dono = 403, nada liga", r.status === 403 && c.banco.prepare("SELECT valor FROM local_config").get().valor === 0);
  r = await c.ir("/central/restaurante", { quem: "dono" }); const h = await r.text();
  t("administração: dono abre, sem script, com CSP fechada", r.status === 200 && /DESLIGADO/.test(h) && !/<script/i.test(h) && /default-src 'none'/.test(r.headers.get("Content-Security-Policy")));
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "ligar" }, headers: { Origin: "https://outro.test" } }); t("administração: outra origem recusada", /erro=formulario/.test(r.headers.get("Location")) && c.banco.prepare("SELECT valor FROM local_config").get().valor === 0);
  r = await c.ir("/central/usuarios", { quem: "dono" }); const hu = await r.text();
  t("atalho na administração por e-mail, sem Content-Length velho", hu.includes('href="/central/restaurante"') && r.headers.get("Content-Length") === null);
}
// ── 3. Criar usuário, senha nunca em texto ──
{
  const c = cenario(), S = "Prov1sor1a!";
  let r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "criar", alvo: "Joao", perfil: "salao", senha: S } });
  const u = c.banco.prepare("SELECT * FROM local_usuarios WHERE username='joao'").get();
  t("criar: conta ativa, provisória, versão 1, perfil salão", /ok=criar/.test(r.headers.get("Location")) && u?.status === "ativo" && u.provisoria === 1 && u.versao === 1 && u.perfil === "salao");
  t("criar: senha guardada só como hash de 64 com sal de 32 e 20 000 voltas", u && /^[0-9a-f]{64}$/.test(u.senha_hash) && /^[0-9a-f]{32}$/.test(u.senha_sal) && u.senha_iter === 20000);
  t("senha não aparece em nenhuma tabela", !todoTexto(c.banco).includes(S) && !todoTexto(c.banco).includes(S.toLowerCase()));
  t("hash depende da chave do servidor", u && (await L.hashSenha(S, u.senha_sal, 20000, PIMENTA)) === u.senha_hash && (await L.hashSenha(S, u.senha_sal, 20000, PIMENTA + "x")) !== u.senha_hash);
  t("evento de criar gravado com o César como ator", c.banco.prepare("SELECT ator FROM local_eventos WHERE acao='criar'").get()?.ator === DONO);
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "criar", alvo: "gerente", perfil: "gerencia", senha: S } }); t("criar: perfil de gerência recusado", /erro=perfil/.test(r.headers.get("Location")) && !c.banco.prepare("SELECT 1 FROM local_usuarios WHERE username='gerente'").get());
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "criar", alvo: "joao", perfil: "bar", senha: S } }); t("criar: nome repetido recusado", /erro=existe/.test(r.headers.get("Location")));
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "criar", alvo: "ana", perfil: "bar", senha: "12345" } }); t("criar: provisória curta recusada", /erro=senha/.test(r.headers.get("Location")));
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "criar", alvo: "jo ão", perfil: "bar", senha: S } }); t("criar: nome inválido recusado", /erro=nome/.test(r.headers.get("Location")));
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "mostrar", alvo: "joao", modulo: "gestao" } }); t("módulo de gerência nunca para usuário local", /erro=modulo/.test(r.headers.get("Location")));
  const c2 = cenario({ pimenta: null });
  r = await c2.ir("/central/restaurante", { quem: "dono", campos: { acao: "criar", alvo: "ana", perfil: "bar", senha: S } }); t("sem a chave do servidor: criar recusado (falha fechada)", /erro=chave/.test(r.headers.get("Location")) && !c2.banco.prepare("SELECT 1 FROM local_usuarios").get());
}
// ── 4. Gatilhos do D1 (defesa em profundidade) ──
{
  const db = novoBanco(), falha = (sql, re) => { try { db.exec(sql); return false; } catch (e) { return re.test(String(e.message)); } };
  t("D1: interruptor não muda sem evento", falha("UPDATE local_config SET valor=1", /evento/));
  t("D1: evento de administração com outro ator recusado", falha("INSERT INTO local_eventos(ator,acao,em) VALUES('binho@exemplo.test','ligar',1)", /ator/));
  t("D1: usuário não nasce sem evento", falha("INSERT INTO local_usuarios VALUES('xx','bar','ativo','" + "a".repeat(64) + "','" + "b".repeat(32) + "',20000,1,1,1)", /evento/));
  t("D1: perfil de gerência fora do CHECK", falha("INSERT INTO local_eventos(ator,acao,alvo,em) VALUES('" + DONO + "','criar','gg',1); INSERT INTO local_usuarios VALUES('gg','gerencia','ativo','" + "a".repeat(64) + "','" + "b".repeat(32) + "',20000,1,1,1)", /CHECK/));
  db.exec("INSERT INTO local_eventos(ator,acao,alvo,em) VALUES('" + DONO + "','criar','xx',1); INSERT INTO local_usuarios VALUES('xx','bar','ativo','" + "a".repeat(64) + "','" + "b".repeat(32) + "',20000,1,1,1)");
  t("D1: Gestão/Relatórios/Caixa fora dos módulos locais", falha("INSERT INTO local_eventos(ator,acao,alvo,detalhe,em) VALUES('" + DONO + "','mostrar','xx','gestao',1); INSERT INTO local_modulos VALUES('xx','gestao','mostrar')", /CHECK/));
  t("D1: troca de senha por outro operador recusada", falha("INSERT INTO local_eventos(ator,acao,alvo,em) VALUES('local:yy','trocar','xx',1); UPDATE local_usuarios SET provisoria=0,versao=2 WHERE username='xx'", /evento/));
  t("D1: perfil não muda", falha("INSERT INTO local_eventos(ator,acao,alvo,em) VALUES('" + DONO + "','encerrar','xx',1); UPDATE local_usuarios SET perfil='salao',versao=2 WHERE username='xx'", /campos/));
  t("D1: auditoria só acrescenta (alterar)", falha("UPDATE local_eventos SET ator='z'", /append-only/));
  t("D1: auditoria só acrescenta (apagar)", falha("DELETE FROM local_eventos", /append-only/));
  t("D1: sessão não nasce sem login", falha("INSERT INTO local_sessoes VALUES('" + "c".repeat(64) + "','xx','" + "d".repeat(64) + "',1,9999999999,1)", /evento/));
  t("D1: aparelho não nasce sem código usado", falha("INSERT INTO local_eventos(ator,acao,alvo,detalhe,em) VALUES('local:aparelho','vincular','i','touch',1); INSERT INTO local_aparelhos VALUES('" + "e".repeat(64) + "','touch','ativo',1)", /evento/));
}
// ── 5. Vínculo do aparelho, login, troca de senha, interruptor ligado ──
{
  const c = cenario(), S = "Prov1sor1a!", N = "Minha-senha-9";
  await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "criar", alvo: "joao", perfil: "salao", senha: S } });
  let r = await c.ir("/local/entrar", { quem: "gerencia" }); t("telas do restaurante só com a conta Atendimento", r.status === 403);
  r = await c.ir("/local/entrar", { quem: "atendimento" }); t("sem aparelho vinculado: pede o código", r.status === 403 && /Vincular este aparelho/.test(await r.text()));
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "codigo", nome: "touch delivery" } }); const cod = await codigoDe(r);
  t("código: aparece uma vez na resposta, nunca em endereço; D1 guarda só o hash", r.status === 200 && /^[A-Z2-9]{10}$/.test(cod ?? "") && !r.headers.get("Location") && !todoTexto(c.banco).includes(cod));
  r = await c.ir("/local/vincular", { quem: "atendimento", campos: { codigo: "AAAAAAAAAA" } }); t("código errado recusado", /Código inválido/.test(await r.text()) && !c.jar.aparelho);
  r = c.guardar(await c.ir("/local/vincular", { quem: "atendimento", campos: { codigo: cod.slice(0, 5) + " " + cod.slice(5).toLowerCase() } }));
  t("código certo: aparelho vinculado com cookie HttpOnly/Secure/Strict", r.status === 303 && !!c.jar.aparelho && (r.headers.getSetCookie()[0] ?? "").includes("HttpOnly; Secure; SameSite=Strict") && c.banco.prepare("SELECT nome FROM local_aparelhos").get()?.nome === "touch delivery");
  const outro = {}; r = await c.ir("/local/vincular", { quem: "atendimento", campos: { codigo: cod }, cookies: outro }); t("código não serve duas vezes", /Código inválido/.test(await r.text()));
  r = await c.ir("/local/entrar", { quem: "atendimento" }); t("aparelho vinculado: pede usuário e senha (e avisa que está desligado)", r.status === 200 && /Quem está usando/.test(await r.text()));
  r = await c.ir("/local/entrar", { quem: "atendimento", campos: { usuario: "joao", senha: "errada1" } }); t("senha errada: 401", r.status === 401 && !c.jar.operador);
  r = c.guardar(await c.ir("/local/entrar", { quem: "atendimento", campos: { usuario: "Joao", senha: S } })); t("senha certa: sessão do operador", r.status === 303 && !!c.jar.operador);
  t("sessão guardada só como hash", !todoTexto(c.banco).includes(c.jar.operador));
  // liga o interruptor
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "ligar" } }); t("dono liga o interruptor", /ok=ligar/.test(r.headers.get("Location")) && c.banco.prepare("SELECT valor FROM local_config").get().valor === 1);
  r = await c.ir("/central", { quem: "atendimento" }); t("ligado + provisória: tudo leva à troca de senha", r.status === 303 && r.headers.get("Location") === "/local/trocar");
  r = await c.ir("/api/operacao-real", { quem: "atendimento" }); t("ligado + provisória: API recusa", r.status === 401);
  r = await c.ir("/local/trocar", { quem: "atendimento", campos: { atual: "errada1", nova: N, nova2: N } }); t("troca com senha atual errada recusada", /não conferem/.test(await r.text()));
  r = await c.ir("/local/trocar", { quem: "atendimento", campos: { atual: S, nova: N, nova2: N + "x" } }); t("troca com confirmação diferente recusada", /igual nas duas/.test(await r.text()));
  r = await c.ir("/local/trocar", { quem: "atendimento", campos: { atual: S, nova: S, nova2: S } }); t("troca pela mesma senha recusada", /não pode ser igual/.test(await r.text()));
  const velho = c.jar.operador; r = c.guardar(await c.ir("/local/trocar", { quem: "atendimento", campos: { atual: S, nova: N, nova2: N } }));
  const u = c.banco.prepare("SELECT provisoria,versao FROM local_usuarios WHERE username='joao'").get();
  t("troca certa: senha própria, versão sobe, sessão nova", r.status === 303 && u.provisoria === 0 && u.versao === 2 && c.jar.operador && c.jar.operador !== velho);
  r = await c.ir("/central", { quem: "atendimento", cookies: { aparelho: c.jar.aparelho, operador: velho } }); t("sessão da senha provisória morreu", r.status === 303 && r.headers.get("Location") === "/local/entrar");
  // operador ativo
  r = await c.ir("/central", { quem: "atendimento" }); const hc = await r.text();
  t("ligado + operador: Central do perfil dele, com nome e Sair", r.status === 200 && /data-perfil="salao"/.test(hc) && /joao · Estação Salão/.test(hc) && /action="\/local\/sair"/.test(hc));
  r = await c.ir("/api/operacao-real", { quem: "atendimento" }); const j = await r.json();
  t("ligado + operador: dados cortados pelos módulos do perfil Salão (salão e Delivery OS sim; Entregas e chave nova não)", "salao" in j && "delivery_health" in j && !("dispatch_overview" in j) && !("chave_nova" in j) && j.unit === "ITAIM");
  r = await c.ir("/historico", { quem: "atendimento" }); t("ligado + operador: Relatórios recusado (403)", r.status === 403);
  r = await c.ir("/central.css", { quem: "atendimento" }); t("arquivos estáticos seguem", c.vistos.at(-1)?.url === ORIG + "/central.css");
  r = await c.ir("/central", { quem: "atendimento", cookies: { aparelho: null, operador: c.jar.operador } }); t("sessão sem o aparelho dela não vale", r.status === 303 && r.headers.get("Location") === "/local/entrar");
  { const cod2 = await codigoDe(await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "codigo", nome: "tablet salao" } })), j2 = {};
    c.guardar(await c.ir("/local/vincular", { quem: "atendimento", campos: { codigo: cod2 }, cookies: j2 }), j2);
    r = await c.ir("/central", { quem: "atendimento", cookies: { aparelho: j2.aparelho, operador: c.jar.operador } });
    t("sessão de um aparelho não vale em outro aparelho vinculado", !!j2.aparelho && r.status === 303 && r.headers.get("Location") === "/local/entrar"); }
  r = await c.ir("/central", { quem: "dono" }); t("ligado: o César segue para a base, sem corte", c.vistos.at(-1)?.url === ORIG + "/central" && r.status === 200);
  r = await c.ir("/api/operacao-real", { quem: "gerencia" }); t("ligado: gestão por e-mail segue inteira", "dispatch_overview" in (await r.json()));
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "mostrar", alvo: "joao", modulo: "entregas" } });
  r = await c.ir("/api/operacao-real", { quem: "atendimento" }); t("mostrar Entregas: a seção aparece na hora", "dispatch_overview" in (await r.json()));
  r = await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "desativar", alvo: "joao" } });
  r = await c.ir("/central", { quem: "atendimento" }); t("desativar derruba a sessão na hora", r.status === 303 && r.headers.get("Location") === "/local/entrar");
  r = await c.ir("/local/entrar", { quem: "atendimento", campos: { usuario: "joao", senha: N } }); t("desativado não entra", r.status === 401);
  await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "reativar", alvo: "joao" } });
  r = c.guardar(await c.ir("/local/entrar", { quem: "atendimento", campos: { usuario: "joao", senha: N } })); t("reativado entra com a senha dele", r.status === 303 && !!c.jar.operador);
  const id = c.banco.prepare("SELECT id FROM local_aparelhos WHERE nome='touch delivery'").get().id;
  await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "revogar", aparelho: id } });
  r = await c.ir("/central", { quem: "atendimento" }); t("revogar o aparelho derruba as sessões dele", r.status === 303 && c.banco.prepare("SELECT count(*) n FROM local_sessoes WHERE aparelho=?").get(id).n === 0);
  r = await c.ir("/local/entrar", { quem: "atendimento" }); t("aparelho revogado volta a pedir código", r.status === 403);
  t("auditoria: entrar, trocar, sair... nunca com senha", !todoTexto(c.banco).includes(N) && !todoTexto(c.banco).includes(S));
}
// ── 6. Limite de tentativas e falha fechada ──
{
  const c = cenario(), S = "Prov1sor1a!";
  await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "criar", alvo: "ana", perfil: "bar", senha: S } });
  const cod = await codigoDe(await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "codigo", nome: "caixa 2" } }));
  c.guardar(await c.ir("/local/vincular", { quem: "atendimento", campos: { codigo: cod } }));
  for (let i = 0; i < 5; i++) await c.ir("/local/entrar", { quem: "atendimento", campos: { usuario: "ana", senha: "errada" + i } });
  let r = await c.ir("/local/entrar", { quem: "atendimento", campos: { usuario: "ana", senha: S } }); t("5 erros: até a senha certa espera 15 min", /Muitas tentativas/.test(await r.text()) && !c.jar.operador);
  await c.ir("/central/restaurante", { quem: "dono", campos: { acao: "ligar" } });
  c.ctl.falhar = true;
  r = await c.ir("/central", { quem: "atendimento" }); t("D1 fora com o Atendimento: 503 (nunca abre sem checar)", r.status === 503);
  r = await c.ir("/central", { quem: "dono" }); t("D1 fora com o César: segue para a base", c.vistos.at(-1)?.url === ORIG + "/central");
}
console.log((ok === n ? "APROVADO " : "REPROVADO ") + ok + "/" + n);
process.exitCode = ok === n ? 0 : 1;
