// Fotografa cada .tela de uma composição HTML local (laboratório). node qa/shot-telas.mjs <html> <prefixo-saida>
import { chromium } from 'playwright';
const [src, out] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 900 } });
await p.goto('file:///' + src.replace(/\\/g, '/')); await p.waitForTimeout(500);
const els = await p.$$('.tela'); let i = 0;
for (const e of els) await e.screenshot({ path: out + '-' + (++i) + '.png' });
await b.close(); console.log(i);
