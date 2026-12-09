// Prévia local da TATÁ Central (laboratório; nada daqui vai ao Worker). node qa/preview-central.mjs [porta] [pasta-assets]
// Renderiza a página com o MESMO código do servidor no ar (acessos-w htmlCentralW, módulos padrão do perfil de ?perfil=,
// padrão dono) e serve "Hoje na casa" com a camada casa-af sobre um D1 em memória (node:sqlite). O cardápio é o REAL do
// TATÁ House (só leitura, pela chave pública que o próprio site do House usa, lida na hora e mantida só na memória) e a
// TATÁ Avaliação é a pública. A operação (/api/operacao-real, previsão) responde 503: a prévia nunca inventa leitura.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const porta = Number(process.argv[2] || 5310), A = path.resolve(process.argv[3] || path.join(raiz, 'assets'));
const S = f => import(pathToFileURL(path.join(raiz, 'servidor', f)).href);
const W = await S('acessos-w.mjs'), CA = await S('casa-af.mjs');
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
// chave pública do House: a do bundle publicado do próprio site (nunca escrita em disco nem impressa)
async function chaveHouse() {
  try {
    const idx = await (await fetch('https://tata-house.github.io/')).text();
    for (const c of [...new Set(idx.match(/\/_next\/static\/chunks\/[^"]+\.js/g) ?? [])]) {
      const js = await (await fetch('https://tata-house.github.io' + c)).text();
      if (js.includes('ijnjhxwzazqebogzsxjb')) return js.match(/eyJhbGciOi[A-Za-z0-9._-]+/)?.[0] ?? null;
    }
  } catch { } return null;
}
const db = new DatabaseSync(':memory:'); db.exec(CA.schemaCasa);
const st = (sql, args = []) => ({ bind: (...a) => st(sql, a), first: async () => db.prepare(sql).get(...args) ?? null, all: async () => ({ results: db.prepare(sql).all(...args).map(r => ({ ...r })) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) });
const env = { HOUSE_LEITURA: await chaveHouse(), ACCESS_DB: { prepare: s => st(s) } };
console.log('cardápio do House: ' + (env.HOUSE_LEITURA ? 'leitura disponível' : 'SEM leitura (prévia mostra a falha)'));
const perfilDe = req => new URL(req.url, 'http://x').searchParams.get('perfil') || req.headers.get('cookie')?.match(/previa_perfil=(\w+)/)?.[1] || 'dono';
const casa = CA.casaAF({ quem: async req => { const perfil = perfilDe(req); return { perfil, username: perfil === 'dono' ? 'cesar' : perfil, mods: W.padrao(perfil) }; }, fetch: async () => new Response('', { status: 404 }) });
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1:' + porta), p = decodeURIComponent(u.pathname);
  try {
    if (p === '/' || p === '/central') {
      const perfil = u.searchParams.get('perfil') || 'dono';
      const html = W.htmlCentralW(fs.readFileSync(path.join(A, 'central.html'), 'utf8'), perfil, W.padrao(perfil));
      res.writeHead(200, { 'Content-Type': tipos['.html'], 'Cache-Control': 'no-store', 'Set-Cookie': 'previa_perfil=' + perfil + '; Path=/' }); return res.end(html);
    }
    if (['/central/casa', '/api/central/casa', '/central/avisos', '/api/central/avisos'].includes(p)) {
      const corpo = req.method === 'POST' ? await new Promise(r => { let s = ''; req.on('data', d => s += d).on('end', () => r(s)); }) : undefined;
      const h = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') h.set(k, v);
      const r = await casa.fetch(new Request(u.href, { method: req.method, headers: h, body: corpo }), env, {});
      res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (p.startsWith('/api/')) { res.writeHead(503, { 'Content-Type': 'application/json' }); return res.end('{"error":"PREVIA_SEM_DADOS"}'); }
    const f = path.join(A, path.normalize(p).replace(/^([/\\])+/, ''));
    if (!f.startsWith(A) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500, { 'Content-Type': 'text/plain' }); res.end(String(e.stack)); }
}).listen(porta, '127.0.0.1', () => console.log('prévia da Central em http://127.0.0.1:' + porta + '/central?perfil=dono'));
