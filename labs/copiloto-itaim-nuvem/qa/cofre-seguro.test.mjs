// Cofre seguro (D118). Controle vermelho: o resumo ad hoc de 07/12 (esconder por NOME da chave) imprime os códigos
// quando o objeto vem embrulhado num formato não previsto. O resumo do cofre não imprime em nenhum formato.
// Uso: node qa/cofre-seguro.test.mjs   (COFRE_MODULO=<caminho> troca o módulo, para as mutações)
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
const require = createRequire(import.meta.url);
const C = require(process.env.COFRE_MODULO || '../cofre/cofre-seguro.cjs');
let ok = 0; const falhas = [];
const t = (nome, f) => { let r = false; try { r = f(); } catch { r = false; } if (r) ok++; else falhas.push(nome); };

const cod = n => crypto.randomBytes(48).toString('base64url').slice(0, n);
const users = [
  { actor_id: 'atendimento', role: 'operador_expedicao', label: 'Atendimento Itaim', token: cod(43) },
  { actor_id: 'itaim-motoboy-filho', role: 'motoboy_interno', label: 'Filho', token: cod(14) },
  { actor_id: 'gerente-itaim', role: 'gerente', label: 'Gerente Itaim', token: cod(43) },
  { actor_id: 'lider-itaim', role: 'lider_delivery', label: 'Lider Itaim', token: cod(43) },
];
const tokens = users.map(u => u.token);
const formatos = {
  plano: { users },
  embrulhado: [Object.values({ users })],          // o formato que vazou em 07/12
  porIndice: Object.fromEntries(users.map((u, i) => [String(i), u])),
  aninhado: { a: { b: [{ c: { users } }] } },
  chaveNeutra: users.map(u => ({ nome: u.label, valor: u.token })),
  stringSolta: [tokens[0], { x: tokens[1] }],
  emPermitida: { actor_id: tokens[2], label: tokens[3] }, // segredo numa chave permitida também não sai
};
const vaza = txt => tokens.some(s => txt.includes(s));

// Controle: o resumo de 07/12.
const resumoAntigo = obj => { const lista = Array.isArray(obj) ? obj : (obj.estacoes || obj.contas || Object.values(obj)); return JSON.stringify((Array.isArray(lista) ? lista : []).map(x => Object.fromEntries(Object.entries(x).map(([a, v]) => [a, /token|codigo|segredo/i.test(a) ? 'len' + String(v).length : (typeof v === 'string' && v.length > 40 ? 'len' + v.length : v)])))); };
t('C0 controle: o resumo de 07/12 vaza no formato embrulhado', () => vaza(resumoAntigo(formatos.embrulhado)));

for (const [nome, obj] of Object.entries(formatos)) t('R ' + nome + ': resumo sem segredo', () => !vaza(JSON.stringify(C.resumir(obj))));
t('R papéis e atores continuam legíveis', () => { const s = JSON.stringify(C.resumir({ users })); return s.includes('motoboy_interno') && s.includes('lider-itaim') && s.includes('len43') && s.includes('len14'); });

t('S segredosDe pega os quatro em qualquer formato', () => Object.values(formatos).slice(0, 4).every(f => tokens.every(k => C.segredosDe(f).includes(k))));
t('D dizer recusa texto com segredo', () => { let saiu = ''; try { C.dizer('x ' + tokens[1], C.segredosDe({ users }), s => { saiu = s; }); } catch (e) { return e.message === 'COFRE_RECUSA_IMPRIMIR_SEGREDO' && saiu === ''; } return false; });
t('D dizer deixa passar texto limpo', () => { let saiu = ''; C.dizer('ok 4 perfis', C.segredosDe({ users }), s => { saiu = s; }); return saiu === 'ok 4 perfis'; });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cofre-'));
t('E envelope ida e volta, envelope e chave apagados, resumo limpo', () => {
  const { publicKey, privateKey } = C.parDeTransporte();
  const env = path.join(dir, 'env.json'), ch = path.join(dir, 'chave.pem'), dest = path.join(dir, 'claro.json');
  fs.writeFileSync(env, JSON.stringify(C.selar({ users }, publicKey))); fs.writeFileSync(ch, privateKey);
  const env1 = fs.readFileSync(env, 'utf8');
  const r = C.abrirParaCofre({ envelopeArq: env, chaveArq: ch, destino: dest });
  return !vaza(env1) && !fs.existsSync(env) && !fs.existsSync(ch) && JSON.parse(fs.readFileSync(dest, 'utf8')).users[1].token === tokens[1] && !vaza(JSON.stringify(r.resumo)) && r.segredos.length === 4;
});
t('E envelope adulterado recusa', () => { const { publicKey, privateKey } = C.parDeTransporte(); const e = C.selar({ users }, publicKey); e.dados = Buffer.from(Buffer.from(e.dados, 'base64').map((b, i) => i === 0 ? b ^ 1 : b)).toString('base64'); try { C.abrir(e, privateKey); return false; } catch { return true; } });
t('K código novo: mesmo tamanho, diferente dos anteriores', () => { const a = C.codigoNovo(43, tokens), b = C.codigoNovo(14, tokens); return a.length === 43 && b.length === 14 && !tokens.includes(a) && /^[A-Za-z0-9_-]+$/.test(a + b) && a !== C.codigoNovo(43); });
fs.rmSync(dir, { recursive: true, force: true });

console.log(JSON.stringify({ ok, falhas }));
process.exit(falhas.length ? 1 : 0);
