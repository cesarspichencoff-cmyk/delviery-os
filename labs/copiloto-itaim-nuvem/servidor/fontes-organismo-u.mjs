// Fontes do Organismo na página da operação (Q-043). Módulo à parte para a entrada do Worker exportar só o default.
export const CSP_PAGINA = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
export const CSP_PAGINA_U = CSP_PAGINA + "; font-src 'self' data:";
const PAGINAS = new Set(['/operacao-real', '/operacao-real.html']);

export function fontesOrganismo(base) {
 return {async fetch(req, env, ctx) {
  const r = await base.fetch(req, env, ctx);
  let p; try { p = new URL(req.url).pathname } catch { return r }
  if (!PAGINAS.has(p) || r.headers.get('Content-Security-Policy') !== CSP_PAGINA) return r;
  const h = new Headers(r.headers); h.set('Content-Security-Policy', CSP_PAGINA_U);
  return new Response(r.body, {status: r.status, statusText: r.statusText, headers: h});
 }};
}
