// Nomes de produto na nuvem: o candidato da revisão j nomeia pelo cadastro Teknisa de 28/11 o que o V73 não cobre,
// sem trocar NENHUM nome que já existia. node qa/nomes-teknisa.test.mjs [pacote-real.json]
// O pacote real (resposta da API com 244 pedidos de 05/12) fica fora do Git; sem ele, o bloco real é PULADO em voz alta.
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const R = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), S = path.join(R, 'servidor');
const imp = f => import(pathToFileURL(path.join(S, f)).href);
const { nomeTeknisa, ORIGEM_SHA256 } = await imp('nomes-teknisa-28nov.mjs');
const antigo = await imp('adaptadores-reais-v124.mjs'), novo = await imp('adaptadores-reais-v125-nomes.candidate.mjs');
let ok = 0, pulados = 0; const t = (n, f) => { f(); ok++; console.log('ok', n); };

t('módulo gerado vem do cadastro das telas (SHA da origem)', () => {
  const origem = fs.readFileSync(path.join(R, 'assets', 'surfaces', 'tata-cadastro-28nov.js'));
  assert.equal(createHash('sha256').update(origem).digest('hex'), ORIGEM_SHA256);
});
t('par (árvore, interno) dá o nome; interno de outro produto não dá', () => {
  assert.equal(nomeTeknisa('9650006000', '0000001669'), 'YAKISOBA DE FRANGO · ref. Teknisa 28/11');
  assert.equal(nomeTeknisa('9650006000'), 'YAKISOBA DE FRANGO · ref. Teknisa 28/11');
  assert.equal(nomeTeknisa('9650006000', '0000001675'), null);
  assert.equal(nomeTeknisa('0000000000'), null);
  assert.equal(nomeTeknisa(null), null);
  assert.equal(nomeTeknisa('9.65.00.060.00'), 'YAKISOBA DE FRANGO · ref. Teknisa 28/11');
});
const pacote = process.argv[2] ?? process.env.PACOTE_REAL;
if (!pacote || !fs.existsSync(pacote)) { pulados++; console.log('PULADO bloco real: pacote ausente'); }
else {
  const v = JSON.parse(fs.readFileSync(pacote, 'utf8')); const agora = v.delivery.latest_observed_at;
  const a = antigo.deliveryObserved(v, agora), b = novo.deliveryObserved(v, agora);
  const la = a.orders.flatMap(o => o.itens), lb = b.orders.flatMap(o => o.itens);
  t('pacote real: mesmas linhas, mesma ordem', () => { assert.equal(a.status, 'OBSERVED_PARTIAL'); assert.equal(la.length, lb.length); });
  const so = la.filter(i => /^SKU /.test(i.produto)).length, soDepois = lb.filter(i => /^SKU /.test(i.produto)).length;
  t('pacote real: as linhas que chegavam só como SKU passam a ter nome (' + so + ' → ' + soDepois + ')', () => { assert.ok(so > 0); assert.equal(soDepois, 0); });
  t('pacote real: nenhum nome que já existia muda', () => la.forEach((x, k) => { if (!/^SKU /.test(x.produto)) assert.equal(lb[k].produto, x.produto); }));
  t('pacote real: fora o nome, a resposta é idêntica', () => {
    const tira = r => JSON.stringify({ ...r, orders: r.orders.map(o => ({ ...o, itens: o.itens.map(({ produto, ...i }) => i) })) });
    assert.equal(tira(b), tira(a));
  });
}
console.log(JSON.stringify({ ok, pulados }));
