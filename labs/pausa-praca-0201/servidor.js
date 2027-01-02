// Registro das pausas: guarda o episódio terminado e devolve os dos últimos 90 dias. Só para quem já entrou no sistema.
const ROTA = "/api/pausas-praca", DIAS = 90, ALVOS = ["loja", "combinados", "duplas", "enrolados", "cozinha_quentes", "enrolados_quentes"];
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" } });
const inteiro = (x, a, b) => Number.isSafeInteger(x) && x >= a && x <= b, ou = (x, a, b) => x === null || inteiro(x, a, b);
/** Aceita só os campos combinados, cada um na sua faixa. Nada de pedido, cliente ou pessoa entra aqui. */
function limpar(x, agora) {
  if (!x || typeof x !== "object" || !ALVOS.includes(x.alvo) || !/^20\d\d-\d\d-\d\d$/.test(x.dia) || !inteiro(x.em, agora - 3 * 864e5, agora + 6e4) || !ou(x.itens, 0, 999) || !inteiro(x.fila, 0, 500) || !inteiro(x.min, 0, 300) || !ou(x.calmou, 0, 90) || !ou(x.depois, 0, 300) || typeof x.aviso !== "boolean" || typeof x.buraco !== "boolean") return null;
  const p = x.pausa; if (p !== null && !(p && ["praca", "loja"].includes(p.quem) && inteiro(p.de, -60, 90) && ou(p.ate, -60, 120))) return null;
  return { dia: x.dia, alvo: x.alvo, em: x.em, aviso: x.aviso, itens: x.itens, fila: x.fila, min: x.min, pausa: p && { quem: p.quem, de: p.de, ate: p.ate }, calmou: x.calmou, depois: x.depois, buraco: x.buraco };
}
async function pausas(req, env, ctx, base) {
  const u = new URL(req.url); if (!["GET", "POST"].includes(req.method)) return json({ erro: "metodo" }, 405);
  if (req.method === "POST" && (req.headers.get("origin") !== u.origin || !/^application\/json/i.test(req.headers.get("content-type") || ""))) return json({ erro: "origem" }, 403);
  // a mesma porta da tela: quem não lê a operação não lê nem grava aqui
  const h = new Headers(req.headers); for (const k of ["content-length", "content-type", "origin", "range"]) h.delete(k);
  const porta = await base.fetch(new Request(u.origin + "/api/operacao-real?unit_id=ITAIM", { headers: h }), env, ctx); void porta.body?.cancel().catch(() => {});
  if (porta.status !== 200) return json({ erro: "acesso" }, porta.status === 403 ? 403 : 401);
  const db = env.ACCESS_DB, agora = Date.now();
  if (req.method === "GET") { const r = await db.prepare("SELECT body FROM pausa_praca_r1 WHERE em > ?1 ORDER BY em DESC LIMIT 600").bind(agora - DIAS * 864e5).all(); return json({ episodios: r.results.map(x => JSON.parse(x.body)) }); }
  const texto = await req.text(); if (texto.length > 12000) return json({ erro: "tamanho" }, 413);
  let v; try { v = JSON.parse(texto).episodios; } catch { return json({ erro: "formato" }, 400); }
  if (!Array.isArray(v) || !v.length || v.length > 20) return json({ erro: "formato" }, 400);
  let gravados = 0;
  for (const x of v.map(x => limpar(x, agora))) {
    if (!x) continue;
    // vários aparelhos veem o mesmo episódio: fica um só, e o que viu a noite inteira vale mais que o que perdeu leitura
    const igual = await db.prepare("SELECT id, body FROM pausa_praca_r1 WHERE dia = ?1 AND alvo = ?2 AND abs(em - ?3) <= 900000 ORDER BY abs(em - ?3) LIMIT 1").bind(x.dia, x.alvo, x.em).first();
    if (igual && !(JSON.parse(igual.body).buraco && !x.buraco)) continue;
    if (igual) await db.prepare("UPDATE pausa_praca_r1 SET em = ?2, body = ?3 WHERE id = ?1").bind(igual.id, x.em, JSON.stringify(x)).run();
    else await db.prepare("INSERT OR IGNORE INTO pausa_praca_r1 (id, dia, alvo, em, body) VALUES (?1, ?2, ?3, ?4, ?5)").bind(x.dia + ":" + x.alvo + ":" + Math.floor(x.em / 9e5), x.dia, x.alvo, x.em, JSON.stringify(x)).run();
    gravados++;
  }
  return json({ gravados });
}
