// A camada do servidor só acrescenta o bloco ao fim do /operacao-real.js. Todo o resto passa intacto.   node testes/camada.mjs
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { bloco, camada } from '../montar.mjs';
let ok = 0, n = 0; const t = (nome, certo) => { n++; if (certo) ok++; else { console.log('FALHA', nome); process.exitCode = 1; } };
const pasta = mkdtempSync(join(tmpdir(), 'voz-setor-')), B = bloco();
writeFileSync(join(pasta, 'package.json'), '{"type":"module"}'); writeFileSync(join(pasta, 'principal.js'), `export default { scheduled() { return 'agenda' }, fetch(q) { const u = new URL(q.url).pathname; if (u === '/quebra') throw new Error('x'); return new Response(u === '/operacao-real.js' ? 'original()' : 'outra', { status: u === '/404' ? 404 : 200, headers: { 'content-type': u.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html', etag: 'abc', 'content-length': '10' } }) } };`);
writeFileSync(join(pasta, 'voz.js'), camada('principal.js', B)); const w = (await import(pathToFileURL(join(pasta, 'voz.js')).href)).default, pede = (u, o, env = {}) => w.fetch(new Request('https://x' + u, o), env, {});
let r = await pede('/operacao-real.js'), x = await r.text();
t('acrescenta o bloco e mantém o original inteiro na frente', x === 'original()\n;' + B + '\n'); t('tira os cabeçalhos que ficaram errados', !r.headers.get('etag') && !r.headers.get('content-length') && r.headers.get('cache-control') === 'private, no-store' && r.headers.get('x-tata-voz-setor') === '1');
t('VOZ_SETOR=0 desliga', await (await pede('/operacao-real.js', {}, { VOZ_SETOR: '0' })).text() === 'original()');
t('outro arquivo passa intacto', await (await pede('/app.js')).text() === 'outra' && (await pede('/app.js')).headers.get('etag') === 'abc');
t('POST, erro e pedido parcial passam intactos', await (await pede('/operacao-real.js', { method: 'POST' })).text() === 'original()' && (await pede('/404')).status === 404 && await (await pede('/operacao-real.js', { headers: { range: 'bytes=0-3' } })).text() === 'original()');
t('as outras funções do principal continuam lá', w.scheduled() === 'agenda'); t('o bloco é só ASCII e não quebra a página', /^[\x00-\x7f]+$/.test(B) && !/<\/script/i.test(B));
rmSync(pasta, { recursive: true }); console.log(ok + '/' + n + ' na camada do servidor');
