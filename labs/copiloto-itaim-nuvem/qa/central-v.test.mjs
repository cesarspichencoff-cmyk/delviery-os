// Revisão 08/12-v — TATÁ Central. node qa/central-v.test.mjs [assets] [corpo-real-api-operacao.json]
// Prova: (1) cada perfil vê só os seus cartões, cortados no servidor; o caixa nunca tem link; nenhum link leva código,
// token ou serviço local; (2) /central sem sessão manda ao login, com falha responde 503 sem tocar na u; / só troca o
// destino do 303 de quem já entrou, preservando cookies; o resto passa intacto; (3) o perfil sai das peças de acesso
// que já existem; (4) a inteligência reaproveita o Assistente, classifica cada afirmação, recusa leitura velha, fora de
// ordem, repetida, de demonstração ou com relógio adiantado, e nunca diz "tudo certo" sem leitura; (5) o Delivery OS
// perde as entradas que foram para a Central, mas os endereços antigos continuam abrindo o mesmo conteúdo.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ativos = path.resolve(process.argv[2] || path.join(raiz, "assets")), corpo = process.argv[3] || null;
let ok = 0, n = 0; const t = (nome, c, extra) => { n++; if (c) ok++; else console.log("FALHA " + nome + (extra !== undefined ? " · " + JSON.stringify(extra).slice(0, 600) : "")); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "v-central-"));
const servidor = process.env.CENTRAL_V_SERVIDOR || path.join(raiz, "servidor");
fs.mkdirSync(path.join(tmp, "servidor")); for (const f of ["central-v.mjs", "central-cartoes-v.mjs"]) fs.copyFileSync(path.join(servidor, f), path.join(tmp, "servidor", f));
fs.cpSync(ativos, path.join(tmp, "assets"), { recursive: true });
for (const d of ["servidor", "assets"]) fs.writeFileSync(path.join(tmp, d, "package.json"), '{"type":"module"}');
const S = f => import(pathToFileURL(path.join(tmp, "servidor", f)).href), A = f => import(pathToFileURL(path.join(tmp, "assets", f)).href);
const K = await S("central-cartoes-v.mjs"), C = await S("central-v.mjs");

// 1. Cartões por perfil (o servidor é a única fonte).
// 09/12-af (missão Central): Equipe virou "Hoje na casa" (cardápio do House, avisos, escalas) e vale para todos; entram
// TATÁ Seleção, Avisos (escrita) e Usuários e acessos como itens próprios; nenhum link do TATÁ Plus.
const esperado = { dono: "delivery-os entregas salao tata-os caixa academia gestao previsoes reservas relatorios avaliacoes selecao avisos usuarios equipe estacoes",
  gerencia: "delivery-os entregas salao tata-os caixa academia gestao previsoes reservas relatorios avaliacoes selecao avisos equipe",
  delivery: "delivery-os entregas tata-os academia equipe",
  salao: "delivery-os salao tata-os academia equipe", sushi: "delivery-os tata-os academia equipe", bar: "delivery-os tata-os academia equipe" };
for (const [p, ids] of Object.entries(esperado)) t("cartões do perfil " + p, K.cartoesDoPerfil(p).map(c => c.id).join(" ") === ids, K.cartoesDoPerfil(p).map(c => c.id));
t("perfil desconhecido (e a conta Atendimento) não vê nada", ["", "gerente", "admin", null, undefined, "Dono", "atendimento"].every(p => K.cartoesDoPerfil(p).length === 0));
t("grupo Gestão e inteligência só para dono e gerência", K.PERFIS.every(p => K.cartoesDoPerfil(p).some(c => c.grupo === "gestao") === ["dono", "gerencia"].includes(p)));
t("Usuários e acessos só para o dono", K.PERFIS.every(p => K.cartoesDoPerfil(p).some(c => c.id === "usuarios" && c.destino === "/usuarios") === (p === "dono") && !K.cartoesDoPerfil(p).flatMap(c => c.subs).some(([, u]) => u === "/usuarios")));
t("Avisos (escrita) e TATÁ Seleção só para dono e gerência", K.PERFIS.every(p => ["avisos", "selecao"].every(id => K.cartoesDoPerfil(p).some(c => c.id === id) === ["dono", "gerencia"].includes(p))));
t("Estações e Telas só para o dono (links das TVs saem da porta do dono)", K.PERFIS.every(p => K.cartoesDoPerfil(p).some(c => c.id === "estacoes") === (p === "dono")));
const caixa = K.cartoesDoPerfil("dono").find(c => c.id === "caixa");
t("TATÁ Caixa: sem link, só o aviso de que é exclusivo do computador do caixa", caixa && caixa.destino === null && caixa.subs.length === 0 && /Exclusivo do computador do caixa/.test(caixa.texto));
t("Delivery OS abre onde o perfil já trabalhava (delivery no menu delivery, demais no Agora)", K.PERFIS.every(p => K.cartoesDoPerfil(p)[0].destino === "/operacao-real#/copiloto?unidade=ITAIM&menu=" + (p === "delivery" ? "delivery" : "agora")));
const todos = K.PERFIS.flatMap(p => K.grupoHTML(p));
const hrefs = [...new Set(todos.flatMap(h => [...h.matchAll(/href="([^"]*)"/g)].map(m => m[1].replaceAll("&amp;", "&"))))];
t("nenhum link com código, token, sessão ou segredo", hrefs.every(u => !/token|codigo|código|bearer|session|sessao|key=|senha|password|[?&](c|t|k)=/i.test(u)), hrefs);
// Q-045 (César, 09/12): Entregas pelo menu principal abre o console do caixa. A regra antiga ("nenhum link local") virou
// uma lista fechada: só o console e a Central de acompanhamento da 5195, exatos, só no cartão Entregas e só para quem
// tem Entregas; nada de 5397, TATÁ Caixa (18998/19009), localhost, IPv6 local ou rede interna; nada de código no endereço.
const LOCAIS = ["http://127.0.0.1:5195/console/", "http://127.0.0.1:5195/central/"];
t("serviço local: só o console e a Central da 5195, exatos (nada de 5397, Caixa, localhost ou rede interna)", hrefs.every(u => LOCAIS.includes(u) || !/127\.|localhost|\[::1\]|:5195|:5397|:18998|:19009|192\.168\.|\.local\b|10\.0\.|172\.(1[6-9]|2\d|3[01])\./i.test(u)) && LOCAIS.every(u => hrefs.includes(u)) && K.LOCAIS.join() === LOCAIS.join(), hrefs);
const artigos = p => K.grupoHTML(p).match(/<article [^>]*data-cartao="[^"]+"[\s\S]*?<\/article>/g) ?? [];
t("link local só dentro do cartão Entregas, e só para dono, gerência e Delivery", K.PERFIS.every(p => artigos(p).every(a => !/127\.0\.0\.1/.test(a) || /data-cartao="entregas"/.test(a)) && artigos(p).some(a => /127\.0\.0\.1:5195\/console\//.test(a)) === ["dono", "gerencia", "delivery"].includes(p)));
t("links que saem da Central (https e console do caixa) abrem em aba nova, com noopener noreferrer", todos.every(h => [...h.matchAll(/<a [^>]*href="(https:[^"]*|http:\/\/127\.0\.0\.1:5195\/[^"]*)"[^>]*>/g)].every(m => /target="_blank" rel="noopener noreferrer"/.test(m[0]))) && hrefs.every(u => u.startsWith("/") || u.startsWith("https://") || LOCAIS.includes(u)));
const entregas = K.cartoesDoPerfil("gerencia").find(c => c.id === "entregas"), hEnt = artigos("gerencia").find(a => /data-cartao="entregas"/.test(a)) ?? "";
t("Entregas: o cartão abre o console; o resumo da nuvem segue no mesmo cartão; o aviso diz onde e como entra", entregas?.destino === LOCAIS[0] && entregas.subs.some(([, u]) => u === "/operacao-real#/entregas?unidade=ITAIM") && entregas.subs.some(([, u]) => u === LOCAIS[1]) && /Abre só no computador do caixa e pede o código do seu perfil\./.test(hEnt) && !/Abre no sistema de origem/.test(hEnt));
t("endereços internos são os que já existiam (operação, Entregas, histórico, usuários)", hrefs.filter(u => u.startsWith("/")).every(u => /^\/operacao-real#\/(copiloto\?unidade=ITAIM&menu=(agora|delivery|salao|gestao|previsao|relatorios|tvs|atendimento)(&salao_view=resultados)?|entregas\?unidade=ITAIM)$|^\/historico\?refino=periodo$|^\/usuarios$|^\/central\/(casa|avisos)$/.test(u)), hrefs.filter(u => u.startsWith("/")));
t("TATÁ OS, Academia, Reservas, TATÁ Avaliação, TATÁ Seleção e TATÁ House nos endereços publicados", ["https://tata-os-p10-production.vercel.app/", "https://tata-academia-jogo.vercel.app/", "https://operacional.getin.app/", "https://tata-avaliacoes.pages.dev/", "https://www.tata-selecao.workers.dev/gestao/login", "https://tata-house.github.io/"].every(u => hrefs.includes(u)));
t("independência do TATÁ Plus: nenhum link, atalho ou endereço do Portal Líderes em perfil nenhum", hrefs.every(u => !/lideres\.tatasushi|tata ?plus/i.test(u)) && !/lideres\.tatasushi/i.test(JSON.stringify(K.CARTOES)), hrefs.filter(u => /lideres/.test(u)));
const modelo = fs.readFileSync(path.join(ativos, "central.html"), "utf8");
let erro = null; try { K.htmlCentral(modelo, "admin") } catch (e) { erro = e.message }
t("modelo com perfil fora da lista é recusado", erro === "PERFIL");
erro = null; try { K.htmlCentral(modelo + "<!--CARTOES-->", "dono") } catch (e) { erro = e.message }
t("modelo com marcador repetido é recusado", erro === "MODELO");
t("modelo: um marcador, data-perfil vazio, script de módulo próprio, nenhum script embutido", modelo.split("<!--CARTOES-->").length === 2 && modelo.split('data-perfil=""').length === 2 && /<script type="module" src="\/central.js"><\/script>/.test(modelo) && (modelo.match(/<script/g) || []).length === 1);
t("folhas do modelo existem nos assets", [...modelo.matchAll(/href="(\/[^"]+\.css)"/g)].every(m => fs.existsSync(path.join(ativos, m[1].slice(1)))));

// 2. A camada da Central na frente da u.
const ASSETS = { fetch: async r => { const p = new URL(r.url).pathname; const f = path.join(ativos, p.slice(1)); return fs.existsSync(f) ? new Response(fs.readFileSync(f), { status: 200 }) : new Response("x", { status: 404 }) } };
let chamadas = []; const respostaBase = { v: () => new Response("base", { status: 200 }) };
const base = { fetch: async (req) => { chamadas.push(new URL(req.url).pathname + ":" + req.method); return respostaBase.v(req) } };
const camada = (perfil, assets = ASSETS) => ({ h: C.centralTata(base, { perfil }), env: { ASSETS: assets } });
const pedir = async (c, p, m = "GET") => { chamadas = []; return c.h.fetch(new Request("https://x.test" + p, { method: m }), c.env, {}) };
let c = camada(async () => null), r = await pedir(c, "/central");
t("/central sem sessão → 303 para / (login de sempre), sem servir a página", r.status === 303 && r.headers.get("Location") === "/" && chamadas.length === 0);
c = camada(async () => "delivery"); r = await pedir(c, "/central"); let h = await r.text();
t("/central com Delivery → 200 com os cartões do Delivery e o perfil na página", r.status === 200 && h.includes('data-perfil="delivery"') && h.includes('data-cartao="entregas"') && !h.includes('data-cartao="gestao"') && !h.includes('data-cartao="caixa"') && !h.includes("<!--CARTOES-->"));
t("/central: CSP própria (script só do site, fonte embutida, sem frame) e sem cache", r.headers.get("Content-Security-Policy") === C.CSP_CENTRAL && /script-src 'self';/.test(C.CSP_CENTRAL) && /frame-ancestors 'none'/.test(C.CSP_CENTRAL) && !/unsafe-eval|script-src[^;]*unsafe-inline/.test(C.CSP_CENTRAL) && r.headers.get("Cache-Control") === "private, no-store" && r.headers.get("X-Frame-Options") === "DENY");
c = camada(async () => "dono"); r = await pedir(c, "/central"); h = await r.text();
t("/central com o dono → todos os 16 cartões", (h.match(/data-cartao="/g) || []).length === 16 && h.includes('href="/usuarios"'));
c = camada(async () => { throw new Error("D1") }); r = await pedir(c, "/central");
t("/central com falha ao decidir o perfil → 503, sem chamar a u", r.status === 503 && chamadas.length === 0 && /seguem funcionando/.test(await r.text()));
c = camada(async () => "atendimento"); r = await pedir(c, "/central");
t("/central com a conta Atendimento → 303 para a tela própria dela (a / da u), sem servir a página", r.status === 303 && r.headers.get("Location") === "/" && chamadas.length === 0);
c = camada(async () => "hacker"); r = await pedir(c, "/central");
t("/central com perfil fora da lista → 503", r.status === 503);
c = camada(async () => "dono", { fetch: async () => new Response("x", { status: 404 }) }); r = await pedir(c, "/central");
t("/central sem o modelo nos assets → 503", r.status === 503);
c = camada(async () => "gerencia"); r = await pedir(c, "/central", "HEAD");
t("HEAD /central → 200 sem corpo", r.status === 200 && (await r.text()) === "");
r = await pedir(c, "/central", "POST");
t("POST /central passa para a u (nenhum método novo)", chamadas.join() === "/central:POST" && (await r.text()) === "base");
for (const [loc, nome] of [["/operacao-real#/copiloto?unidade=ITAIM&menu=delivery", "equipe"], ["/operacao-real", "dono"]]) {
  respostaBase.v = () => { const x = new Headers({ Location: loc, "Cache-Control": "private, no-store" }); x.append("Set-Cookie", "a=1; Path=/; HttpOnly; Secure"); x.append("Set-Cookie", "b=2; Path=/; HttpOnly; Secure"); return new Response(null, { status: 303, headers: x }) };
  r = await pedir(camada(async () => { throw new Error("não deve ser chamado") }), "/");
  t("/ de quem já entrou (" + nome + ") → 303 para a Central, com os cookies de renovação da u", r.status === 303 && r.headers.get("Location") === "/central?inicio=1" && r.headers.getSetCookie().length === 2 && chamadas.join() === "/:GET");
}
for (const [st, loc, nome] of [[200, null, "página de login"], [303, "/login", "303 para o login"], [303, "/acesso", "acesso pendente"], [303, "https://evil.test/operacao-real", "303 para fora"], [503, null, "erro da u"]]) {
  respostaBase.v = () => new Response(st === 200 ? "login" : null, { status: st, headers: loc ? { Location: loc } : {} });
  r = await pedir(camada(async () => "dono"), "/");
  t("/ com " + nome + " sai exatamente como a u respondeu", r.status === st && r.headers.get("Location") === loc);
}
respostaBase.v = () => new Response("op", { status: 200 });
for (const p of ["/operacao-real", "/api/operacao-real?unit_id=ITAIM", "/tv", "/api/tv/quadro", "/api/gerencia/tvs", "/usuarios", "/historico", "/api/reader-detail/ingest", "/api/estacao-tata/operacional?sector=delivery", "/eventos", "/login", "/centralx", "/central/x"]) {
  r = await pedir(camada(async () => { throw new Error("não deve ser chamado") }), p);
  t("rota de antes passa intacta: " + p, (await r.text()) === "op" && chamadas.length === 1);
}

// 2b. Arquivos .js/.css da conta de equipe ativa: só quando a u recusou (401), só código e estilo, nada de html/api/robô.
let chamouEquipe = 0; const recusa = () => new Response("Acesso necessário.", { status: 401 });
const camadaE = (equipe, assets = ASSETS) => ({ h: C.centralTata(base, { perfil: async () => { throw new Error("não deve ser chamado") }, equipe: async () => { chamouEquipe++; return equipe() } }), env: { ASSETS: assets } });
const pedirE = async (c, p, m = "GET") => { chamouEquipe = 0; return pedir(c, p, m) };
respostaBase.v = recusa;
r = await pedirE(camadaE(() => "delivery"), "/central.js"); h = await r.text();
t("equipe ativa: .js recusado pela u sai dos assets, com tipo, nosniff e sem cache", r.status === 200 && h === fs.readFileSync(path.join(ativos, "central.js"), "utf8") && r.headers.get("Content-Type") === "text/javascript; charset=utf-8" && r.headers.get("X-Content-Type-Options") === "nosniff" && r.headers.get("Cache-Control") === "private, no-store" && chamadas.join() === "/central.js:GET", { status: r.status, ct: r.headers.get("Content-Type"), chamadas });
r = await pedirE(camadaE(() => "salao"), "/tokens/organismo-tokens.css"); await r.text();
t("equipe ativa: .css em subpasta com text/css", r.status === 200 && r.headers.get("Content-Type") === "text/css; charset=utf-8");
r = await pedirE(camadaE(() => "bar"), "/surfaces/kai/arte-neutro.js", "HEAD");
t("equipe ativa: HEAD → 200 sem corpo", r.status === 200 && (await r.text()) === "");
for (const [nome, eq] of [["sem sessão", () => null], ["conta pendente/sem perfil", () => null], ["perfil que não é de equipe (dono)", () => "dono"], ["falha ao decidir", () => { throw new Error("D1") }]]) {
  r = await pedirE(camadaE(eq), "/central.js");
  t("arquivo: " + nome + " → a recusa da u, intacta", r.status === 401 && (await r.text()) === "Acesso necessário.");
}
for (const st of [200, 503, 404, 403]) {
  respostaBase.v = () => new Response("u" + st, { status: st });
  r = await pedirE(camadaE(() => "delivery"), "/central.css");
  t("arquivo: resposta " + st + " da u sai intacta, sem consultar a equipe", r.status === st && (await r.text()) === "u" + st && chamouEquipe === 0);
}
respostaBase.v = recusa;
for (const p of ["/operacao-real.html", "/index.html", "/historico.html", "/api/operacao-real.js", "/robo/x.js", "/robo-pronto-tela.js", "/manual/MANUAL.pdf", "/dados.json", "/x.mjs", "/central.js.map"]) {
  r = await pedirE(camadaE(() => "delivery"), p);
  t("fora da passagem (" + p + "): a u decide sozinha", chamouEquipe === 0 && chamadas.length === 1 && (await r.text()) !== fs.readFileSync(path.join(ativos, "central.js"), "utf8"));
}
r = await pedirE(camadaE(() => "delivery"), "/nao-existe.js");
t("arquivo inexistente nos assets: a recusa da u, intacta", r.status === 401 && (await r.text()) === "Acesso necessário.");
r = await pedirE(camadaE(() => "delivery"), "/central.js", "POST");
t("POST de arquivo passa para a u (nenhum método novo)", r.status === 401 && chamouEquipe === 0);
t("padrão: .js/.css do site; nada de .., /api, robô ou html", C.ARQUIVO.test("/central.js") && C.ARQUIVO.test("/surfaces/production-tv-contract.js") && !C.ARQUIVO.test("/a/..x/../b.js") && !C.ARQUIVO.test("/api/x.js") && !C.ARQUIVO.test("/robo/a.js") && !C.ARQUIVO.test("/central.html") && !C.ARQUIVO.test("/a.js?x") && C.EQUIPE.join() === "gerencia,delivery,salao,sushi,bar");

// 3. Perfil pelas peças de acesso que já existem.
const deps = (o) => ({ equipe: async () => o.equipe ?? null, admitido: async id => id === o.admitido, conta: async () => o.conta ?? null, dono: async () => !!o.dono, idDono: async () => o.idDono ?? null });
const P = o => C.perfilDaSessao(new Request("https://x.test/central"), {}, {}, deps(o));
const ativa = (sector, kind = "collective") => ({ status: "active", sector, kind });
t("equipe ativa: delivery, salão, sushi, bar", (await Promise.all(["delivery", "salao", "sushi", "bar"].map(s => P({ equipe: "e", conta: ativa(s) })))).join() === "delivery,salao,sushi,bar");
t("gerência individual → gerencia; gerência coletiva → nada", (await P({ equipe: "e", conta: ativa("gerencia", "individual") })) === "gerencia" && (await P({ equipe: "e", conta: ativa("gerencia") })) === null);
t("conta pendente, bloqueada ou de setor desconhecido → nada (e não cai no dono)", (await P({ equipe: "e", conta: { status: "pending", sector: "delivery" }, dono: true })) === null && (await P({ equipe: "e", conta: ativa("caixa"), dono: true })) === null && (await P({ equipe: "e", conta: null, dono: true })) === null);
t("porta do dono → dono", (await P({ dono: true })) === "dono");
t("admitido que não é o dono (Atendimento) → atendimento", (await P({ idDono: "at", admitido: "at" })) === "atendimento");
t("identidade da equipe que está na lista de admitidos segue para o dono/atendimento", (await P({ equipe: "at", admitido: "at", idDono: "at" })) === "atendimento");
t("sessão do dono sem estar na lista → nada", (await P({ idDono: "x", admitido: "y" })) === null);
t("ninguém → nada", (await P({})) === null);
const PE = o => C.perfilEquipe(new Request("https://x.test/central.js"), {}, deps(o));
t("perfilEquipe: só a conta de equipe ativa; dono, Atendimento e pendente → nada", (await PE({ equipe: "e", conta: ativa("salao") })) === "salao" && (await PE({ equipe: "e", conta: ativa("gerencia", "individual") })) === "gerencia" && (await PE({ dono: true })) === null && (await PE({ equipe: "at", admitido: "at", idDono: "at" })) === null && (await PE({ equipe: "e", conta: { status: "pending", sector: "bar" } })) === null && (await PE({ equipe: "e", conta: ativa("gerencia") })) === null);

// 4. Inteligência TATÁ.
const I = await A("inteligencia-tata.js");
const T0 = Date.parse("2026-12-08T22:00:00Z");
const semLeitura = I.leituraCentral(null, T0, { perfil: "dono" });
t("sem leitura: Kai ausente, nenhuma afirmação sobre a operação, nunca 'tudo certo'", semLeitura.estado === "sem_leitura" && semLeitura.kai === "ausente" && semLeitura.itens.length === 0 && semLeitura.cruzamentos.length === 0 && !/tudo certo|tudo bem|normal|calm|tranquil|sem problema|ok/i.test(semLeitura.titulo + semLeitura.detalhe));
t("sem fonte: os cruzamentos pedidos sem fonte aparecem para a gestão, com motivo; não para a equipe", semLeitura.sem_fonte.length === I.SEM_FONTE.length && I.SEM_FONTE.length >= 8 && I.leituraCentral(null, T0, { perfil: "delivery" }).sem_fonte.length === 0 && semLeitura.sem_fonte.every(x => x.motivo.length > 20));
t("dado de funcionário: cruzamentos com pessoa ficam como decisão do César", I.SEM_FONTE.filter(([id]) => /academia|escalas/.test(id)).every(([, , m]) => /funcionário/.test(m)));
const real = corpo && fs.existsSync(corpo) ? JSON.parse(fs.readFileSync(corpo, "utf8")) : null;
const demo = { schema: "deliveryos-real-viewmodels@1", unit: "ITAIM", demonstracao: true, observed_at: T0 - 1000 };
t("aceitar: demonstração, outra unidade e formato estranho são recusados", I.aceitar(null, demo, T0).motivo === "formato" && I.aceitar(null, { ...demo, demonstracao: false, unit: "MOOCA" }, T0).motivo === "formato" && I.aceitar(null, { observed_at: T0 }, T0).motivo === "formato" && I.aceitar(null, null, T0).motivo === "formato");
const v0 = { ...demo, demonstracao: false };
t("aceitar: relógio adiantado > 60 s recusado", I.aceitar(null, { ...v0, observed_at: T0 + 61000 }, T0).motivo === "relogio_adiante" && I.aceitar(null, { ...v0, observed_at: T0 + 59000 }, T0).aceita);
t("aceitar: fora de ordem e repetida recusadas; mais nova aceita", I.aceitar({ observed_at: T0 }, { ...v0, observed_at: T0 - 1 }, T0).motivo === "fora_de_ordem" && I.aceitar({ observed_at: T0 }, { ...v0, observed_at: T0 }, T0).motivo === "repetida" && I.aceitar({ observed_at: T0 - 5 }, { ...v0, observed_at: T0 }, T0).aceita);
if (!real) console.log("PULADO: inteligência sobre a leitura real (passe o corpo real da API como 2º argumento)");
else {
  const now = real.observed_at + 5000, r1 = I.leituraCentral(real, now, { perfil: "dono" }), todosI = [...r1.itens, ...r1.cruzamentos];
  t("real: leitura com estado do Assistente e Kai correspondente", ["calmo", "parcial", "atencao", "critico"].includes(r1.estado) && r1.kai !== "ausente" && r1.observado_em === real.observed_at, { estado: r1.estado, kai: r1.kai });
  t("real: toda afirmação com classe do vocabulário, módulo, origem, atualização e confiabilidade", todosI.length > 0 && todosI.every(i => I.CLASSES.includes(i.classe) && i.modulo && i.origem && Number.isSafeInteger(i.atualizado_em) && i.confiabilidade));
  t("real: sugestões são as do Assistente, com destino interno na operação", todosI.filter(i => i.classe === "recomendacao").every(i => typeof i.destino === "string" && i.destino.startsWith("/operacao-real#")));
  const p = (await A("surfaces/tata-conversa.js")), s = p.sintese(p.panorama(real, now));
  t("real: mesma síntese do Assistente (nenhum cálculo paralelo)", r1.titulo === s.titulo && r1.estado === s.estado);
  t("real: nenhuma coordenada, telefone ou endereço na saída", !/lat|lng|latitude|longitude|\(\d{2}\)\s?\d{4,5}|rua |avenida /i.test(JSON.stringify(r1)));
  t("real: cruzamentos só com as duas pontas e com limite declarado (sem causa)", r1.cruzamentos.every(x => x.limites?.length && x.limites.some(l => /causa|efeito|estimativa/i.test(l))));
  const semProducao = { ...real, production_tv: { ...real.production_tv, status: "UNAVAILABLE" } }, r4 = I.leituraCentral(semProducao, now, { perfil: "dono" });
  t("real: lista de produção não lida não vira '0 em preparo' (ausência de dado não é prova)", !JSON.stringify(r4).includes("0 pedidos em preparo") && !r4.cruzamentos.some(x => x.id === "salao-producao"));
  const velho = I.leituraCentral(real, real.observed_at + 47000, { perfil: "dono" });
  t("real: 47 s depois a mesma leitura vira 'sem leitura' (nada de afirmar com dado velho)", velho.estado === "sem_leitura" && velho.itens.every(i => i.modulo === "Previsões"));
  const r2 = I.leituraCentral(real, now, { perfil: "delivery" });
  const temCartao = (p, id) => K.cartoesDoPerfil(p).some(c => c.id === id), porPerfil = Object.fromEntries(K.PERFIS.map(p => { const r = I.leituraCentral(real, now, { perfil: p }); return [p, [...r.itens, ...r.cruzamentos]]; }));
  t("real: Entregas na leitura só para quem tem o cartão de Entregas", r1.itens.some(i => i.modulo === "Entregas") && K.PERFIS.every(p => porPerfil[p].some(i => /Entregas/.test(i.modulo)) === temCartao(p, "entregas")), Object.fromEntries(K.PERFIS.map(p => [p, porPerfil[p].map(i => i.id)])));
  t("real: nenhum link da leitura leva a módulo que o perfil não tem no menu", K.PERFIS.every(p => porPerfil[p].every(i => !i.destino || (!/\/entregas/.test(i.destino) || temCartao(p, "entregas")) && (!/menu=salao/.test(i.destino) || temCartao(p, "salao")) && (!/menu=previsao/.test(i.destino) || temCartao(p, "previsoes")))), Object.fromEntries(K.PERFIS.map(p => [p, porPerfil[p].map(i => i.destino).filter(Boolean)])));
  t("real: equipe do delivery não recebe pedidos do dia nem lista de cruzamentos sem fonte", !r2.itens.some(i => i.id === "pedidos-dia") && r2.sem_fonte.length === 0);
  // Pronto lido não volta por dado velho: depois de aceitar a leitura mais nova, a anterior é recusada e a leitura sai da nova.
  const nova = { ...real, observed_at: real.observed_at + 10000 };
  t("Pronto não reaparece: leitura anterior chegando depois é recusada como fora de ordem", I.aceitar(nova, real, nova.observed_at + 1000).motivo === "fora_de_ordem");
  const zPrev = { forecast: { schema: "tata.forecast.app.v1", unit: "ITAIM", target: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now), authority: false, issued: now - 3600000, model: "R92", rows: [{ channel: "delivery", family: "Sushi", qty: 10 }], channels: { delivery: { total: 120.4, count: 1 }, salon: { total: 80, count: 1 } } } };
  const r3 = I.leituraCentral(real, now, { perfil: "gerencia", z: zPrev }), pv = r3.itens.find(i => i.id === "previsao-dia");
  t("previsão: do motor, classe previsão, diária (não vira por hora) e não comparada com pedidos", pv && pv.classe === "previsao" && /R92/.test(pv.origem) && pv.limites.some(l => /não vira previsão por hora/.test(l)) && (r3.itens.find(i => i.id === "pedidos-dia")?.limites ?? ["itens"]).some(l => /não se comparam/.test(l)));
  t("previsão: equipe não busca nem recebe a previsão", !I.leituraCentral(real, now, { perfil: "delivery", z: zPrev }).itens.some(i => i.id === "previsao-dia"));
}

// 5. Delivery OS sem as entradas que foram para a Central; endereços antigos intactos.
const op = fs.readFileSync(path.join(ativos, "operacao-real.html"), "utf8"), nav = op.match(/<nav class="real-nav"[^>]*>(.*?)<\/nav>/)?.[1] ?? "";
t("Delivery OS: menu de cima = Central, Agora, Operação", [...nav.matchAll(/>([^<]+)<\/a>/g)].map(m => m[1]).join() === "Central,Agora,Operação" && /href="\/central"/.test(nav));
const H = await A("surfaces/management-hub-r19.js");
const hOp = H.managementHub(null, "operacao");
// 08/12 (homologação, item 6 do César): a bancada da Boqueta (bloqueada até homologar, vazia na nuvem) saiu da navegação;
// a Montagem leva a menu=sacolas. O endereço antigo menu=boqueta segue aberto (casa-tata.test.mjs).
t("Operação do Delivery OS: sem Casa Tatá, sem Gerência/TVs/Etiquetas; com a passagem para a Central", !/https:\/\//.test(hOp) && !/menu=gestao|menu=tvs|menu=etiquetas/.test(hOp) && /href="\/central"/.test(hOp) && /menu=agora/.test(hOp) && /menu=pracas/.test(hOp) && !/menu=boqueta/.test(hOp) && /Montagem · sacolas e avisos<\/strong>/.test(hOp) && /menu=imprimir/.test(hOp) && /menu=sacolas/.test(hOp) && /menu=atendimento/.test(hOp) && /#\/entregas/.test(hOp));
t("endereços antigos: Gestão, Etiquetas (TATÁ OS) e TVs continuam abrindo o mesmo conteúdo", /Central de gestão/.test(H.managementHub(null, "gestao")) && /tata-os-p10-production/.test(H.managementHub(null, "etiquetas")) && /Telas por praça/.test(H.managementHub(null, "tvs")) && /tata-academia-jogo/.test(H.managementHub(null, "gestao")));
const js = fs.readFileSync(path.join(ativos, "operacao-real.js"), "utf8");
t("operação: a página continua tratando os menus antigos (gestao, tvs, etiquetas)", /menu==='gestao'/.test(js) && /managementHub\(v,menu\)/.test(js));
const cj = fs.readFileSync(path.join(ativos, "central.js"), "utf8");
t("central.js: só lê (GET de /api/operacao-real, /api/previsao-diaria e /api/central/casa), sem POST, cookie, storage de escrita ou token", !/method\s*:|POST|document\.cookie|setItem|Authorization|Bearer/.test(cj) && (cj.match(/fetch\(/g) || []).length === 3 && [...cj.matchAll(/fetch\('([^']+)'/g)].map(m => m[1].split('?')[0]).sort().join() === "/api/central/casa,/api/operacao-real,/api/previsao-diaria");
t("central.js: estação touch só segue com ?inicio e só para estação cujo cartão o perfil tem", /q\.has\('inicio'\)/.test(cj) && /document\.querySelector\('\[data-cartao="'\+alvo\[0\]\+'"\]'\)/.test(cj));

console.log((ok === n ? "APROVADO " : "REPROVADO ") + ok + "/" + n);
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(ok === n ? 0 : 1);
