// Revisão 08/12-w — testes da gestão de usuários e acessos (servidor/acessos-w.mjs + revisao-0812-w/acessos-w.sql).
// Os gatilhos rodam num SQLite de verdade (node:sqlite) com o esquema do D1 de produção copiado de sqlite_master em 08/12
// (accounts, requests, audit e os quatro gatilhos, firebase_identities, firebase_sessions), e a migração nova por cima.
// Uso: node qa/acessos-w.test.mjs [pasta-assets] [api-body-real.json]   (env ACESSOS_W_SERVIDOR = pasta do servidor)
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets")), corpo = process.argv[3] || null;
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 600) : "")); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "w-acessos-"));
const servidor = process.env.ACESSOS_W_SERVIDOR || path.join(raiz, "servidor");
fs.mkdirSync(path.join(tmp, "servidor")); for (const f of ["central-v.mjs", "central-cartoes-v.mjs", "acessos-w.mjs", "icones-tata.mjs"]) fs.copyFileSync(path.join(servidor, f), path.join(tmp, "servidor", f));
fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true });
for (const d of ["servidor", "assets"]) fs.writeFileSync(path.join(tmp, d, "package.json"), '{"type":"module"}');
const S = f => import(pathToFileURL(path.join(tmp, "servidor", f)).href), A = f => import(pathToFileURL(path.join(tmp, "assets", f)).href);
const W = await S("acessos-w.mjs"), K = await S("central-cartoes-v.mjs");
const SQL = fs.readFileSync(process.env.ACESSOS_W_SQL || path.join(raiz, "revisao-0812-w", "acessos-w.sql"), "utf8");

// ── Esquema de produção (sqlite_master do D1 delivery-os-itaim-access, 08/12/2026) ──
const PROD = `
CREATE TABLE accounts(username TEXT PRIMARY KEY,sector TEXT NOT NULL CHECK(sector IN ('gerencia','delivery','salao','bar','sushi')),kind TEXT NOT NULL CHECK(kind IN ('individual','sector_station')),status TEXT NOT NULL CHECK(status IN ('active','pending_activation','blocked')),email TEXT UNIQUE,session_version INTEGER NOT NULL DEFAULT 1 CHECK(session_version>0),CHECK(status!='active' OR email IS NOT NULL),CHECK(sector!='gerencia' OR kind='individual' OR status='blocked'));
CREATE TABLE requests(id TEXT PRIMARY KEY,email TEXT NOT NULL,target TEXT NOT NULL REFERENCES accounts(username),status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,reviewed_at TEXT,reviewer TEXT,CHECK((status='pending' AND reviewed_at IS NULL AND reviewer IS NULL) OR (status!='pending' AND reviewed_at IS NOT NULL AND reviewer IS NOT NULL)));
CREATE UNIQUE INDEX requests_pending_email ON requests(email) WHERE status='pending';
CREATE UNIQUE INDEX requests_pending_target ON requests(target) WHERE status='pending';
CREATE TABLE audit(id INTEGER PRIMARY KEY AUTOINCREMENT,event TEXT NOT NULL,actor TEXT NOT NULL,target TEXT NOT NULL,request_id TEXT,at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TRIGGER request_guard BEFORE INSERT ON requests BEGIN
 SELECT CASE WHEN NEW.status!='pending' OR NEW.target='cesar' OR NOT EXISTS(SELECT 1 FROM accounts WHERE username=NEW.target AND status='pending_activation' AND email IS NULL) OR EXISTS(SELECT 1 FROM accounts WHERE email=NEW.email) THEN RAISE(ABORT,'request denied') END;
END;
CREATE TRIGGER request_review_guard BEFORE UPDATE ON requests BEGIN
 SELECT CASE WHEN OLD.status!='pending' OR NEW.status NOT IN ('approved','rejected') OR NEW.id!=OLD.id OR NEW.email!=OLD.email OR NEW.target!=OLD.target OR NEW.created_at!=OLD.created_at OR NOT EXISTS(SELECT 1 FROM accounts WHERE username='cesar' AND sector='gerencia' AND kind='individual' AND status='active' AND email=NEW.reviewer) THEN RAISE(ABORT,'review denied') END;
 SELECT CASE WHEN NEW.status='approved' AND (NOT EXISTS(SELECT 1 FROM accounts WHERE username=NEW.target AND status='pending_activation' AND email IS NULL) OR EXISTS(SELECT 1 FROM accounts WHERE email=NEW.email)) THEN RAISE(ABORT,'account unavailable') END;
END;
CREATE TRIGGER request_review_apply AFTER UPDATE ON requests BEGIN
 UPDATE accounts SET status='active',email=NEW.email,session_version=session_version+1 WHERE username=NEW.target AND NEW.status='approved';
 INSERT INTO audit(event,actor,target,request_id) VALUES(NEW.status,NEW.reviewer,NEW.target,NEW.id);
END;
CREATE TRIGGER request_log AFTER INSERT ON requests BEGIN INSERT INTO audit(event,actor,target,request_id) VALUES('requested',NEW.email,NEW.target,NEW.id); END;
CREATE TABLE firebase_identities(email TEXT PRIMARY KEY,subject TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL);
CREATE TABLE firebase_sessions(session_hash TEXT PRIMARY KEY,token_hash TEXT NOT NULL,email TEXT NOT NULL REFERENCES firebase_identities(email),subject TEXT NOT NULL,account_version INTEGER,expires_at INTEGER NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX firebase_sessions_expiry ON firebase_sessions(expires_at);
CREATE INDEX firebase_sessions_email ON firebase_sessions(email);`;
// Vagas como estão no D1 (sem e-mails reais: os de teste são fictícios, domínio reservado .test).
const DONO = "dono@exemplo.test", ATEND = "atendimento@exemplo.test";
function novoBanco() {
  const db = new DatabaseSync(":memory:"); db.exec("PRAGMA foreign_keys=ON;" + PROD);
  const c = db.prepare("INSERT INTO accounts(username,sector,kind,status,email,session_version) VALUES(?,?,?,?,?,?)");
  for (const r of [["atendimento", "delivery", "sector_station", "active", ATEND, 2], ["bar", "bar", "sector_station", "pending_activation", null, 1], ["binho", "gerencia", "individual", "pending_activation", null, 1], ["cesar", "gerencia", "individual", "active", DONO, 1], ["cinthia", "gerencia", "individual", "pending_activation", null, 1], ["delivery", "delivery", "sector_station", "pending_activation", null, 1], ["gerencia", "gerencia", "sector_station", "blocked", null, 2], ["salao", "salao", "sector_station", "pending_activation", null, 1], ["sushi", "sushi", "sector_station", "pending_activation", null, 1]]) c.run(...r);
  db.exec(SQL); return db;
}
// Adaptador D1 mínimo sobre node:sqlite (prepare/bind/first/all/run/batch).
function d1(db, { falhar = false } = {}) {
  const st = (sql, args = []) => ({ _sql: sql, _args: args, bind: (...a) => st(sql, a),
    first: async () => { if (falhar) throw Error("D1_ERROR"); const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    all: async () => { if (falhar) throw Error("D1_ERROR"); return { results: db.prepare(sql).all(...args).map(r => ({ ...r })) }; },
    run: async () => { if (falhar) throw Error("D1_ERROR"); const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; } });
  return { prepare: s => st(s), batch: async l => { if (falhar) throw Error("D1_ERROR"); return l.map(s => ({ results: db.prepare(s._sql).all(...s._args).map(r => ({ ...r })) })); } };
}
const ev = (db, o) => { try { db.prepare("INSERT INTO acesso_eventos(ator,alvo,acao,setor,tipo,email,modulo) VALUES(?,?,?,?,?,?,?)").run(o.ator ?? DONO, o.alvo, o.acao, o.setor ?? null, o.tipo ?? null, o.email ?? null, o.modulo ?? null); return "ok"; } catch (e) { return String(e.message); } };
const conta = (db, u) => db.prepare("SELECT username,sector,kind,status,email,session_version FROM accounts WHERE username=?").get(u);

// ── 1. Gatilhos (o D1 é quem garante, não a página) ──
{
  const db = novoBanco();
  t("só o César (e-mail do dono ativo) registra evento", /ator/.test(ev(db, { ator: ATEND, alvo: "salao", acao: "desativar" })) && /ator/.test(ev(db, { ator: "x@y.test", alvo: "salao", acao: "desativar" })));
  t("a conta do dono não é alvo de nada", ["desativar", "revogar", "perfil", "mostrar"].every(a => /dono/.test(ev(db, { alvo: "cesar", acao: a, setor: "salao", tipo: "sector_station", modulo: "salao" }))));
  t("criar: conta nova já ativa, com e-mail e perfil", ev(db, { alvo: "salao2", acao: "criar", setor: "salao", tipo: "sector_station", email: "salao2@exemplo.test" }) === "ok" && JSON.stringify(conta(db, "salao2")) === JSON.stringify({ username: "salao2", sector: "salao", kind: "sector_station", status: "active", email: "salao2@exemplo.test", session_version: 1 }));
  t("criar: nome repetido, nome inválido e e-mail repetido recusados", /nome/.test(ev(db, { alvo: "salao2", acao: "criar", setor: "salao", tipo: "sector_station", email: "z@exemplo.test" })) && ["A", "2x", "a b", "ç", "x".repeat(25), "a_b"].every(a => /nome/.test(ev(db, { alvo: a, acao: "criar", setor: "salao", tipo: "sector_station", email: "q" + a.length + "@exemplo.test" }))) && (m => /email/.test(m) && !/UNIQUE/.test(m))(ev(db, { alvo: "outro", acao: "criar", setor: "salao", tipo: "sector_station", email: "salao2@exemplo.test" })));
  t("criar: e-mail ausente, maiúsculo ou malformado recusado", [null, "Zz@exemplo.test", "sem-arroba", "a@b", "a b@exemplo.test"].every(e => /email/.test(ev(db, { alvo: "novo", acao: "criar", setor: "bar", tipo: "sector_station", email: e }))));
  t("criar: perfil fora das combinações de equipe recusado (gerência coletiva, estação individual)", /perfil/.test(ev(db, { alvo: "g2", acao: "criar", setor: "gerencia", tipo: "sector_station", email: "g2@exemplo.test" })) && /perfil/.test(ev(db, { alvo: "s2", acao: "criar", setor: "salao", tipo: "individual", email: "s2@exemplo.test" })));
  t("ativar: vaga pendente sem e-mail vira ativa com o e-mail dado", ev(db, { alvo: "binho", acao: "ativar", email: "binho@exemplo.test" }) === "ok" && conta(db, "binho").status === "active" && conta(db, "binho").session_version === 2);
  t("ativar: conta já ativa recusada", /ativar/.test(ev(db, { alvo: "binho", acao: "ativar", email: "b2@exemplo.test" })));
  t("ativar com e-mail de outra conta: a guarda recusa antes de tocar o cadastro", (m => /email/.test(m) && !/UNIQUE/.test(m))(ev(db, { alvo: "delivery", acao: "ativar", email: "binho@exemplo.test" })) && conta(db, "delivery").status === "pending_activation");
  t("pedido para vaga já ativada pelo César é recusado pelo gatilho antigo", (() => { try { db.prepare("INSERT INTO requests(id,email,target) VALUES('00000000-0000-4000-8000-000000000001','p@exemplo.test','binho')").run(); return false; } catch { return true; } })());
  db.prepare("INSERT INTO firebase_identities VALUES(?,?,1)").run("binho@exemplo.test", "uid-b"); db.prepare("INSERT INTO firebase_sessions VALUES('h1','t1','binho@exemplo.test','uid-b',2,9999999999,1)").run();
  db.prepare("INSERT INTO firebase_identities VALUES(?,?,1)").run(DONO, "uid-d"); db.prepare("INSERT INTO firebase_sessions VALUES('h2','t2',?,'uid-d',1,9999999999,1)").run(DONO);
  t("revogar: apaga as sessões da conta e sobe a versão (a n e a o deixam de aceitar as antigas)", ev(db, { alvo: "binho", acao: "revogar" }) === "ok" && db.prepare("SELECT count(*) n FROM firebase_sessions WHERE email='binho@exemplo.test'").get().n === 0 && conta(db, "binho").session_version === 3);
  t("revogar não toca a sessão do dono", db.prepare("SELECT count(*) n FROM firebase_sessions WHERE email=?").get(DONO).n === 1);
  t("perfil: muda setor/tipo e sobe a versão", ev(db, { alvo: "binho", acao: "perfil", setor: "delivery", tipo: "sector_station" }) === "ok" && conta(db, "binho").sector === "delivery" && conta(db, "binho").session_version === 4);
  t("perfil igual ao atual recusado", /perfil/.test(ev(db, { alvo: "binho", acao: "perfil", setor: "delivery", tipo: "sector_station" })));
  t("Gestão, Relatórios e Caixa só para gerência individual", ["gestao", "relatorios", "caixa"].every(m => /gestao/.test(ev(db, { alvo: "binho", acao: "mostrar", modulo: m }))) && ev(db, { alvo: "cinthia", acao: "mostrar", modulo: "gestao" }) === "ok");
  t("mostrar/retirar/padrão gravam só a diferença", ev(db, { alvo: "binho", acao: "mostrar", modulo: "salao" }) === "ok" && ev(db, { alvo: "binho", acao: "retirar", modulo: "tata-os" }) === "ok" && ev(db, { alvo: "binho", acao: "retirar", modulo: "salao" }) === "ok"
    && JSON.stringify(db.prepare("SELECT modulo,estado FROM acesso_modulos WHERE username='binho' ORDER BY modulo").all().map(r => ({ ...r }))) === JSON.stringify([{ modulo: "salao", estado: "retirar" }, { modulo: "tata-os", estado: "retirar" }])
    && ev(db, { alvo: "binho", acao: "padrao", modulo: "salao" }) === "ok" && ev(db, { alvo: "binho", acao: "padrao" }) === "ok" && db.prepare("SELECT count(*) n FROM acesso_modulos WHERE username='binho'").get().n === 0);
  t("módulo desconhecido, estações e usuários recusados", ["estacoes", "usuarios", "x", null].every(m => /modulo/.test(ev(db, { alvo: "binho", acao: "mostrar", modulo: m }))));
  ev(db, { alvo: "cinthia", acao: "ativar", email: "cinthia@exemplo.test" });
  t("perfil de gerência para estação apaga os módulos de gestão dados antes", db.prepare("SELECT count(*) n FROM acesso_modulos WHERE username='cinthia' AND modulo='gestao'").get().n === 1 && ev(db, { alvo: "cinthia", acao: "perfil", setor: "salao", tipo: "sector_station" }) === "ok" && db.prepare("SELECT count(*) n FROM acesso_modulos WHERE username='cinthia'").get().n === 0);
  t("desativar: bloqueia e sobe a versão; reativar volta a ativa", (v0 => ev(db, { alvo: "binho", acao: "desativar" }) === "ok" && conta(db, "binho").session_version === v0 + 1)(conta(db, "binho").session_version) && conta(db, "binho").status === "blocked" && /desativar/.test(ev(db, { alvo: "binho", acao: "desativar" })) && ev(db, { alvo: "binho", acao: "reativar" }) === "ok" && conta(db, "binho").status === "active");
  t("vaga sem e-mail desativada volta a pendente ao reativar (nunca ativa sem e-mail)", ev(db, { alvo: "bar", acao: "desativar" }) === "ok" && ev(db, { alvo: "bar", acao: "reativar" }) === "ok" && conta(db, "bar").status === "pending_activation");
  t("gerência coletiva continua bloqueada (não reativa)", /reativar/.test(ev(db, { alvo: "gerencia", acao: "reativar" })) && conta(db, "gerencia").status === "blocked");
  t("Atendimento: só desativar, reativar e encerrar sessões", /atendimento/.test(ev(db, { alvo: "atendimento", acao: "perfil", setor: "salao", tipo: "sector_station" })) && /atendimento/.test(ev(db, { alvo: "atendimento", acao: "mostrar", modulo: "salao" })) && /atendimento/.test(ev(db, { alvo: "atendimento", acao: "padrao" })) && ev(db, { alvo: "atendimento", acao: "ativar", email: "n@exemplo.test" }) !== "ok" && ev(db, { alvo: "atendimento", acao: "revogar" }) === "ok");
  t("campo que não é da ação recusado (e-mail em desativar, módulo em revogar)", /campos/.test(ev(db, { alvo: "binho", acao: "desativar", email: "x@exemplo.test" })) && /campos/.test(ev(db, { alvo: "binho", acao: "revogar", modulo: "salao" })));
  t("conta inexistente recusada", /alvo/.test(ev(db, { alvo: "ninguem", acao: "desativar" })));
  const antes = db.prepare("SELECT count(*) n FROM acesso_eventos").get().n;
  let upd = false, del = false; try { db.prepare("UPDATE acesso_eventos SET alvo='x'").run(); } catch { upd = true; } try { db.prepare("DELETE FROM acesso_eventos").run(); } catch { del = true; }
  t("histórico só acrescenta: UPDATE e DELETE recusados", upd && del && db.prepare("SELECT count(*) n FROM acesso_eventos").get().n === antes);
  t("evento recusado não deixa rastro nem mudança (mesma transação)", (() => { const a = db.prepare("SELECT count(*) n FROM acesso_eventos").get().n; ev(db, { alvo: "outro", acao: "criar", setor: "salao", tipo: "sector_station", email: "salao2@exemplo.test" }); return db.prepare("SELECT count(*) n FROM acesso_eventos").get().n === a && !conta(db, "outro"); })());
  t("aprovação antiga (requests) continua funcionando e só pelo César", (() => { db.prepare("INSERT INTO requests(id,email,target) VALUES('00000000-0000-4000-8000-000000000002','sushi@exemplo.test','sushi')").run(); try { db.prepare("UPDATE requests SET status='approved',reviewer=?,reviewed_at=CURRENT_TIMESTAMP WHERE id='00000000-0000-4000-8000-000000000002'").run(ATEND); return false; } catch { } db.prepare("UPDATE requests SET status='approved',reviewer=?,reviewed_at=CURRENT_TIMESTAMP WHERE id='00000000-0000-4000-8000-000000000002'").run(DONO); return conta(db, "sushi").status === "active"; })());
}

// ── 2. Regras puras ──
t("padrão = cartões da v por perfil", K.PERFIS.every(p => [...W.padrao(p)].join(" ") === K.cartoesDoPerfil(p).map(c => c.id).join(" ")));
t("perfil desconhecido: nenhum módulo", ["", "atendimento", null, "Dono"].every(p => W.efetivos(p, [{ modulo: "salao", estado: "mostrar" }]).size === 0));
t("dono: tudo, sem exceção", [...W.efetivos("dono", [{ modulo: "salao", estado: "retirar" }])].join(" ") === K.cartoesDoPerfil("dono").map(c => c.id).join(" "));
t("efetivos: mostrar soma, retirar tira", (() => { const s = W.efetivos("salao", [{ modulo: "entregas", estado: "mostrar" }, { modulo: "academia", estado: "retirar" }]); return s.has("entregas") && !s.has("academia") && s.has("salao"); })());
t("efetivos: gestão para estação ignorada mesmo se estiver na tabela", ["gestao", "relatorios", "caixa"].every(m => !W.efetivos("delivery", [{ modulo: m, estado: "mostrar" }]).has(m)) && W.efetivos("gerencia", [{ modulo: "gestao", estado: "retirar" }]).has("gestao") === false);
t("efetivos: estações e módulo desconhecido nunca entram", ["estacoes", "usuarios", "x"].every(m => !W.efetivos("gerencia", [{ modulo: m, estado: "mostrar" }]).has(m)));
const M = (...x) => new Set(x);
t("rota: página e dados da operação com qualquer módulo da operação", ["/operacao-real", "/operacao-real.html", "/api/operacao-real"].every(p => W.rotaPermitida(p, "salao", M("salao")) && !W.rotaPermitida(p, "salao", M("tata-os", "academia"))));
t("rota: previsão só com Previsões", W.rotaPermitida("/api/previsao-diaria", "delivery", M("delivery-os")) === false && W.rotaPermitida("/api/previsao-diaria", "delivery", M("previsoes")) === true);
t("rota: histórico só com Relatórios; desempenho com Gestão ou Relatórios", !W.rotaPermitida("/historico", "gerencia", M("gestao")) && W.rotaPermitida("/historico", "gerencia", M("relatorios")) && W.rotaPermitida("/api/historico/desempenho", "gerencia", M("gestao")) && !W.rotaPermitida("/api/historico/desempenho", "gerencia", M("delivery-os")));
t("rota: ações do dia com Gestão, ou Delivery com o Delivery OS", W.rotaPermitida("/api/acoes/hoje", "delivery", M("delivery-os")) && !W.rotaPermitida("/api/acoes/hoje", "salao", M("delivery-os")) && W.rotaPermitida("/api/acoes/hoje", "gerencia", M("gestao")));
t("rota fora da gestão de módulos: null", W.rotaPermitida("/central", "salao", M()) === null && W.rotaPermitida("/api/x", "salao", M()) === null);
const real = corpo ? JSON.parse(fs.readFileSync(corpo, "utf8")) : null;
if (real) {
  t("corpo real: toda chave está classificada", Object.keys(real).every(k => W.META.includes(k) || k in W.SECAO || W.DELIVERY.includes(k)), Object.keys(real).filter(k => !(W.META.includes(k) || k in W.SECAO || W.DELIVERY.includes(k))));
  const s = W.cortarOperacao(real, W.padrao("salao"));
  t("corpo real, Salão: sem viagens, com Salão e Delivery OS", !("dispatch_overview" in s) && "salao" in s && "delivery" in s && "observed_at" in s);
  const d = W.cortarOperacao(real, W.padrao("delivery"));
  t("corpo real, Delivery: com viagens, sem Salão", "dispatch_overview" in d && !("salao" in d));
  const so = W.cortarOperacao(real, M("salao"));
  t("corpo real, só Salão (Delivery OS retirado): só Salão e metadado", Object.keys(so).every(k => W.META.includes(k) || k === "salao") && "salao" in so);
  t("corpo real, dono intacto (não passa pelo corte)", JSON.stringify(W.cortarOperacao(real, W.padrao("gerencia"))) === JSON.stringify(real));
}
t("chave nova não classificada fica fora para a equipe", !("segredo_novo" in W.cortarOperacao({ schema: 1, segredo_novo: 1, salao: {} }, W.padrao("gerencia"))));

// ── 3. A camada no Worker ──
const ORIG = "https://tata.test";
const corpoBase = real ?? { schema: "x", unit: "ITAIM", observed_at: 1, dispatch_overview: { trips: [] }, salao: { mesas: 2 }, delivery: { orders: [] }, novo: 1 };
function cenario({ banco = novoBanco(), quem = null, renovado = false, falhar = false } = {}) {
  // quem: {tipo:'equipe'|'dono'|'atendimento', username, email}
  const vistos = [];
  const base = { fetch: async (req) => { vistos.push(req); const p = new URL(req.url).pathname;
    if (p === "/api/operacao-real") return new Response(JSON.stringify(corpoBase), { status: 200, headers: { "Content-Type": "application/json", ETag: '"abc"', "Content-Length": "9" } });
    return new Response("base " + p, { status: 200, headers: { "Content-Type": "text/plain" } }); } };
  const id = quem && { email: quem.email, subject: "uid" };
  const deps = {
    renovar: async (req) => renovado && quem?.tipo === "equipe" ? { state: "renewed", req: new Request(req, { headers: { ...Object.fromEntries(req.headers), cookie: "novo=1" } }), cookies: ["tok=novo; HttpOnly"] } : null,
    equipe: async () => (quem?.tipo === "equipe" || quem?.tipo === "atendimento") ? id : null,
    admitido: async (i) => quem?.tipo === "atendimento" || quem?.tipo === "dono",
    conta: async () => { const c = banco.prepare("SELECT username,sector,kind,status,email,session_version FROM accounts WHERE email=?").get(quem.email); return c && c.status === "active" ? { ...c } : null; },
    dono: async () => quem?.tipo === "dono", idDono: async () => quem?.tipo === "dono" ? { email: DONO } : null };
  const env = { ACCESS_DB: d1(banco, { falhar }), ASSETS: { fetch: async (r) => { const p = new URL(r.url).pathname; const f = path.join(tmp, "assets", p); return fs.existsSync(f) ? new Response(fs.readFileSync(f, "utf8"), { status: 200 }) : new Response(null, { status: 404 }); } } };
  const w = W.acessosW(base, deps);
  return { w, banco, vistos, ir: (p, o = {}) => w.fetch(new Request(ORIG + p, o), env, {}) };
}
{
  const banco = novoBanco(); ev(banco, { alvo: "salao", acao: "ativar", email: "salao@exemplo.test" });
  const c = cenario({ banco, quem: { tipo: "equipe", email: "salao@exemplo.test" } });
  const r = await c.ir("/api/operacao-real?unit_id=ITAIM"), j = await r.json();
  t("Salão pelo endereço direto: sem viagens, com Salão", r.status === 200 && !("dispatch_overview" in j) && "salao" in j, Object.keys(j));
  t("resposta cortada sem ETag nem tamanho antigos, sem cache", r.headers.get("ETag") === null && r.headers.get("Content-Length") === null && r.headers.get("Cache-Control") === "private, no-store");
  ev(banco, { alvo: "salao", acao: "mostrar", modulo: "entregas" });
  const j2 = await (await c.ir("/api/operacao-real")).json();
  t("Entregas dada pelo César ao Salão: viagens passam", "dispatch_overview" in j2);
  ev(banco, { alvo: "salao", acao: "retirar", modulo: "delivery-os" });
  const j3 = await (await c.ir("/api/operacao-real")).json();
  t("Delivery OS retirado: só as seções dadas e o metadado", !("delivery" in j3) && "salao" in j3 && "dispatch_overview" in j3);
  for (const m of ["salao", "entregas"]) ev(banco, { alvo: "salao", acao: "retirar", modulo: m });
  t("sem nenhum módulo da operação: página e dados recusados (403), inclusive pelo endereço direto", (await c.ir("/api/operacao-real")).status === 403 && (await c.ir("/operacao-real")).status === 403 && (await (await c.ir("/api/operacao-real")).json()).error === "MODULO");
  t("previsão recusada sem o módulo", (await c.ir("/api/previsao-diaria")).status === 403);
  ev(banco, { alvo: "salao", acao: "mostrar", modulo: "previsoes" });
  t("previsão liberada com o módulo (segue para a o, que decide depois)", (await c.ir("/api/previsao-diaria")).status === 200 && new URL(c.vistos.at(-1).url).pathname === "/api/previsao-diaria");
  t("histórico de estação recusado (Relatórios não é dado a estação)", (await c.ir("/historico")).status === 403);
  t("rota fora da gestão de módulos segue intacta", await (await c.ir("/fontes-reais")).text() === "base /fontes-reais");
}
{
  const c = cenario({ quem: { tipo: "dono", email: DONO } });
  const r = await c.ir("/api/operacao-real");
  t("dono: dados inteiros, pedido original, ETag preservado", JSON.stringify(await r.json()) === JSON.stringify(corpoBase) && r.headers.get("ETag") === '"abc"');
  const a = cenario({ quem: { tipo: "atendimento", email: ATEND } }); const req = new Request(ORIG + "/api/operacao-real");
  await a.w.fetch(req, { ACCESS_DB: d1(a.banco) }, {});
  t("Atendimento e anônimo: pedido original, sem corte (a base decide)", a.vistos[0] === req);
  const anon = cenario(); const r2 = await anon.ir("/api/operacao-real");
  t("anônimo: segue para a base", r2.status === 200 && anon.vistos.length === 1);
}
{
  const banco = novoBanco(); ev(banco, { alvo: "delivery", acao: "ativar", email: "delivery@exemplo.test" });
  const c = cenario({ banco, quem: { tipo: "equipe", email: "delivery@exemplo.test" }, renovado: true });
  const r = await c.ir("/api/operacao-real");
  t("renovação da equipe feita aqui: cookie novo na resposta e pedido renovado para dentro", r.headers.get("Set-Cookie") === "tok=novo; HttpOnly" && c.vistos.at(-1).headers.get("cookie") === "novo=1");
  t("recusa também leva o cookie renovado", (await c.ir("/historico")).status === 403);
  const f = cenario({ banco, quem: { tipo: "equipe", email: "delivery@exemplo.test" }, falhar: true });
  const rf = await f.ir("/api/operacao-real");
  t("D1 fora: dados recusados (503), nunca inteiros", rf.status === 503 && (await rf.json()).error === "ACCESS_CHECK_UNAVAILABLE" && f.vistos.length === 0);
  ev(banco, { alvo: "delivery", acao: "desativar" });
  const d = cenario({ banco, quem: { tipo: "equipe", email: "delivery@exemplo.test" } }); await d.ir("/api/operacao-real");
  t("conta desativada: a o responde (pedido original, nenhum dado cortado aqui)", d.vistos.length === 1);
}
// Central
{
  const banco = novoBanco(); ev(banco, { alvo: "salao", acao: "ativar", email: "salao@exemplo.test" }); ev(banco, { alvo: "salao", acao: "mostrar", modulo: "entregas" }); ev(banco, { alvo: "salao", acao: "retirar", modulo: "academia" });
  const c = cenario({ banco, quem: { tipo: "equipe", email: "salao@exemplo.test" } });
  const h = await (await c.ir("/central")).text();
  const ids = [...h.matchAll(/data-cartao="([^"]+)"/g)].map(m => m[1]);
  // 09/12-af: "Hoje na casa" (equipe) vale para todos os perfis; a ordem é a dos territórios (Aplicativos, Casa, Gestão).
  t("Central da pessoa: cartões pelos módulos efetivos", ids.join(" ") === "delivery-os entregas salao tata-os equipe", ids);
  t("Central leva a lista para a Kai (data-modulos)", /data-perfil="salao" data-modulos="delivery-os entregas equipe salao tata-os"/.test(h));
  const dono = cenario({ quem: { tipo: "dono", email: DONO } }); const hd = await (await dono.ir("/central")).text();
  t("dono: todos os cartões e Usuários e acessos na administração nova", [...hd.matchAll(/data-cartao="/g)].length === 16 && hd.includes('href="/central/usuarios"') && !hd.includes('href="/usuarios"'));
  // Q-045 (09/12): na Central que está no ar (w), o console do caixa sai só no cartão Entregas, só com o módulo, em aba
  // nova sem Referer; tirar o módulo tira o link. O cartão não dá acesso: o console pede o código do perfil.
  // 09/12-af: o "cartão" Entregas é o disco (a[data-cartao=entregas]) + a linha de atalhos dele (span[data-atalhos=entregas]).
  const art = x => (x.match(/<a [^>]*data-cartao="entregas"[\s\S]*?<\/a>/)?.[0] ?? "") + (x.match(/<span data-atalhos="entregas">[\s\S]*?<\/span><\/span>/)?.[0] ?? "");
  const locais = x => [...x.matchAll(/href="(http:\/\/127\.0\.0\.1[^"]*)"/g)].map(m => m[1]);
  t("w: console e Central da 5195 só no cartão Entregas (dono), em aba nova sem Referer", locais(hd).join() === "http://127.0.0.1:5195/console/,http://127.0.0.1:5195/central/" && locais(art(hd)).length === 2 && [...art(hd).matchAll(/<a [^>]*href="http:\/\/127[^"]*"[^>]*>/g)].every(m => /target="_blank" rel="noopener noreferrer"/.test(m[0])) && /Abre só no computador do caixa e pede o código do seu perfil\./.test(art(hd)));
  t("w: Salão com Entregas mostrado pelo César vê o console (o console pede o código do perfil)", locais(h).length === 2 && locais(art(h)).length === 2);
  { const b3 = novoBanco(); ev(b3, { alvo: "delivery", acao: "ativar", email: "delivery@exemplo.test" }); ev(b3, { alvo: "delivery", acao: "retirar", modulo: "entregas" });
    const h3 = await (await cenario({ banco: b3, quem: { tipo: "equipe", email: "delivery@exemplo.test" } }).ir("/central")).text();
    t("w: Delivery sem Entregas (retirado pelo César): nenhum link local", /data-perfil="delivery"/.test(h3) && !/data-cartao="entregas"/.test(h3) && locais(h3).length === 0, locais(h3));
    const b4 = novoBanco(); ev(b4, { alvo: "salao", acao: "ativar", email: "salao@exemplo.test" });
    const h4 = await (await cenario({ banco: b4, quem: { tipo: "equipe", email: "salao@exemplo.test" } }).ir("/central")).text();
    t("w: Salão no padrão (sem Entregas): nenhum link local", /data-perfil="salao"/.test(h4) && locais(h4).length === 0, locais(h4)); }
  const anon = cenario(); await anon.ir("/central");
  t("sem sessão: a v decide (303 para o login)", anon.vistos.length === 1 && new URL(anon.vistos[0].url).pathname === "/central");
  const f = cenario({ banco, quem: { tipo: "equipe", email: "salao@exemplo.test" }, falhar: true });
  t("D1 fora: Central indisponível, sem cartão", (await f.ir("/central")).status === 503);
}
// Administração
{
  const banco = novoBanco(); const c = cenario({ banco, quem: { tipo: "dono", email: DONO } });
  const post = (campos, o = {}) => c.ir("/central/usuarios", { method: "POST", headers: { Origin: ORIG, "Content-Type": "application/x-www-form-urlencoded", ...o }, body: new URLSearchParams(campos).toString() });
  const g = await c.ir("/central/usuarios"), hg = await g.text();
  t("dono abre a administração", g.status === 200 && /Usuários e acessos/.test(hg) && /Como funciona/.test(hg) && /Criar usuário/.test(hg) && /Histórico das mudanças de acesso/.test(hg));
  t("administração com CSP sem script e sem moldura", /script-src/.test(g.headers.get("Content-Security-Policy")) === false && /frame-ancestors 'none'/.test(g.headers.get("Content-Security-Policy")) && !/<script/i.test(hg));
  t("dono não tem botão de edição", (() => { const a = hg.slice(hg.indexOf('id="c-cesar"')); return /Não é editado aqui/.test(a.slice(0, a.indexOf("</article>"))) && !/name="alvo" value="cesar"/.test(hg); })());
  t("apps de login próprio dizem que esconder não tira o acesso, com o caminho", /Administrado na Academia/.test(hg) && hg.includes("gerencia.html") && /Cloudflare Access/.test(hg));
  let r = await post({ acao: "criar", alvo: "salao2", perfil: "salao", email: "Salao2@Exemplo.test" });
  t("criar pela página: evento do César, conta ativa", r.status === 303 && /ok=criar/.test(r.headers.get("Location")) && conta(banco, "salao2")?.status === "active" && conta(banco, "salao2").email === "salao2@exemplo.test" && banco.prepare("SELECT ator FROM acesso_eventos WHERE alvo='salao2'").get().ator === DONO);
  r = await post({ acao: "criar", alvo: "salao3", perfil: "salao", email: "salao2@exemplo.test" });
  t("erro do gatilho vira mensagem (e-mail repetido)", /erro=email/.test(r.headers.get("Location")) && /já usado/.test(await (await c.ir("/central/usuarios?erro=email")).text()));
  // Revisão aj (09/12, "cadastrar usuário com e-mail não está indo"): o erro voltava com #c-<alvo> e a página pulava para o
  // cartão da conta, deixando o aviso fora da tela. Erro agora volta para #aviso; sucesso segue indo ao cartão.
  t("aj: erro volta para o aviso, não para o cartão", /#aviso$/.test(r.headers.get("Location")) && !/#c-/.test(r.headers.get("Location")) && /id="aviso"[^>]*role="alert"/.test(await (await c.ir("/central/usuarios?erro=email")).text()));
  {
    const antes = JSON.stringify(conta(banco, "binho")), ne = banco.prepare("SELECT count(*) n FROM acesso_eventos").get().n;
    const rv = await post({ acao: "criar", alvo: "Binho", perfil: "gerencia", email: "binho@exemplo.test" }), loc = rv.headers.get("Location") || "";
    const hv = await (await c.ir(loc.replace(/#.*$/, ""))).text();
    t("aj: criar com o nome de uma vaga pendente explica o caminho (Ativar no cartão), nada muda", /erro=vaga&conta=binho#aviso$/.test(loc) && /vaga pendente/.test(hv) && hv.includes('href="#c-binho"') && JSON.stringify(conta(banco, "binho")) === antes && banco.prepare("SELECT count(*) n FROM acesso_eventos").get().n === ne);
    const hx = await (await c.ir("/central/usuarios?erro=vaga&conta=%22%3E%3Cb%3E")).text();
    t("aj: atalho da vaga só para conta pendente da lista (nada do endereço entra cru)", /vaga pendente/.test(hx) && !/Ir para o cartão/.test(hx) && !hx.includes("<b>"));
    const rn = await post({ acao: "criar", alvo: "salao2", perfil: "salao", email: "outro@exemplo.test" });
    t("aj: nome de conta ativa continua sendo erro de nome", /erro=nome#aviso$/.test(rn.headers.get("Location")));
  }
  {
    const m = hg.match(/<input name="alvo"[^>]*pattern="([^"]+)"[^>]*>/), pat = m && m[1].replace(/&quot;/g, '"');
    let re = null; try { re = new RegExp("^(?:" + pat + ")$", "v"); } catch { re = null; }
    t("aj: o pattern do nome compila no modo v do navegador (antes era ignorado)", !!re);
    t("aj: o pattern aceita maiúscula do celular e recusa acento e espaço", !!re && re.test("Binho") && re.test("salao2") && re.test("bar-2") && !re.test("joão") && !re.test("a b") && !re.test("2x") && !re.test("a"));
    t("aj: campos de nome e e-mail sem maiúscula automática", /<input name="alvo"[^>]*autocapitalize="none"/.test(hg) && (hg.match(/<input name="email" type="email"[^>]*autocapitalize="none"/g) || []).length >= 2);
  }
  r = await post({ acao: "mostrar", alvo: "salao2", modulo: "gestao" });
  t("gestão para estação recusada pela página", /erro=gestao/.test(r.headers.get("Location")));
  r = await post({ acao: "mostrar", alvo: "salao2", modulo: "entregas" });
  t("mostrar módulo pela página", /ok=mostrar/.test(r.headers.get("Location")) && banco.prepare("SELECT estado FROM acesso_modulos WHERE username='salao2' AND modulo='entregas'").get()?.estado === "mostrar");
  r = await post({ acao: "criar", alvo: "x9", perfil: "bar", email: "x9@exemplo.test" }, { Origin: "https://outro.test" });
  t("sem a origem do site: recusado, nada gravado", /erro=formulario/.test(r.headers.get("Location")) && !conta(banco, "x9"));
  r = await c.ir("/central/usuarios", { method: "POST", headers: { Origin: ORIG, "Content-Type": "application/x-www-form-urlencoded" }, body: "acao=criar&acao=desativar&alvo=x" });
  t("campo repetido recusado", /erro=formulario/.test(r.headers.get("Location")));
  banco.prepare("INSERT INTO requests(id,email,target) VALUES('00000000-0000-4000-8000-0000000000aa','bar@exemplo.test','bar')").run();
  r = await post({ acao: "aprovar", id: "00000000-0000-4000-8000-0000000000aa" });
  t("aprovar pedido pela página (gatilho antigo ativa a vaga)", /ok=aprovar/.test(r.headers.get("Location")) && conta(banco, "bar").status === "active");
  r = await post({ acao: "aprovar", id: "00000000-0000-4000-8000-0000000000aa" });
  t("pedido já revisado: erro, nada muda", /erro=pedido/.test(r.headers.get("Location")));
  const hist = await (await c.ir("/central/usuarios")).text();
  t("histórico mostra o que o César fez e o pedido aprovado", /César criou <strong>salao2<\/strong>/.test(hist) && /César mostrou Entregas para <strong>salao2<\/strong>/.test(hist) && /César aprovou a vaga <strong>bar<\/strong>/.test(hist));
  const eq = cenario({ banco, quem: { tipo: "equipe", email: "salao2@exemplo.test" } });
  t("equipe não abre a administração (GET → Central)", (await eq.ir("/central/usuarios")).headers.get("Location") === "/central");
  const rp = await eq.ir("/central/usuarios", { method: "POST", headers: { Origin: ORIG, "Content-Type": "application/x-www-form-urlencoded" }, body: "acao=desativar&alvo=bar" });
  t("equipe não muda acesso (POST → 403, nada gravado)", rp.status === 403 && conta(banco, "bar").status === "active");
  const an = cenario({ banco }); t("anônimo não abre a administração", (await an.ir("/central/usuarios")).status === 303);
  // 11/12: a tela antiga de pedidos (/usuarios) abre a nova
  const ru = await c.ir("/usuarios"); t("/usuarios abre a tela nova de usuários", ru.status === 302 && ru.headers.get("Location") === "/central/usuarios");
  t("anônimo em /usuarios segue para a tela nova, que pede login", (await an.ir("/usuarios")).headers.get("Location") === "/central/usuarios" && (await an.ir("/central/usuarios")).status === 303);
  t("o envio antigo (/usuarios/revisar) não é redirecionado", (await c.ir("/usuarios/revisar", { method: "POST", headers: { Origin: ORIG, "Content-Type": "application/x-www-form-urlencoded" }, body: "" })).headers.get("Location") !== "/central/usuarios");
}
// Kai: a leitura respeita os módulos
{
  const I = await A("inteligencia-tata.js");
  if (real) {
    const agora = real.observed_at ?? Date.now();
    const semE = I.leituraCentral(real, agora, { perfil: "salao", modulos: M("delivery-os", "salao") });
    const comE = I.leituraCentral(real, agora, { perfil: "salao", modulos: M("delivery-os", "salao", "entregas") });
    const tudo = [...semE.itens, ...semE.cruzamentos];
    t("Kai sem Entregas não fala de Entregas nem aponta para lá", tudo.every(i => !/Entregas/.test(i.modulo ?? i.origem ?? "") && !/entregas/.test(i.destino ?? "")), tudo.map(i => i.id));
    const idsE = x => [...x.itens, ...x.cruzamentos].map(i => i.id).filter(i => /^(entregas-|delivery-entregas)/.test(i)).join();
    t("Kai com Entregas dada: os mesmos itens de Entregas que o perfil Delivery teria", idsE(comE) === idsE(I.leituraCentral(real, agora, { perfil: "delivery" })) && idsE(semE) === "", [idsE(comE), idsE(I.leituraCentral(real, agora, { perfil: "delivery" }))]);
    t("Kai sem lista de módulos: igual à v (corte por perfil)", JSON.stringify(I.leituraCentral(real, agora, { perfil: "gerencia" })) === JSON.stringify(I.leituraCentral(real, agora, { perfil: "gerencia", modulos: null })));
    const semDel = I.leituraCentral(real, agora, { perfil: "salao", modulos: M("salao") });
    t("Kai sem Delivery OS não lista problema nem ação do Delivery OS", [...semDel.itens].every(i => !/^(op-|acao-|expedicao-)/.test(i.id)));
  }
  const cj = fs.readFileSync(path.join(tmp, "assets", "central.js"), "utf8");
  t("página lê a previsão só com o módulo Previsões", /comPrevisao=modulos\?modulos\.has\('previsoes'\):gestao/.test(cj) && /if\(!comPrevisao\|\|/.test(cj));
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log((ok === n ? "APROVADO " : "REPROVADO ") + ok + "/" + n); if (ok !== n) process.exitCode = 1;
