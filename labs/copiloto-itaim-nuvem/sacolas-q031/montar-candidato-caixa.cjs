#!/usr/bin/env node
'use strict';
// Q-031 (César, 06/12/2026): monta o CANDIDATO do motor de sacolas para o caixa, sem instalar nada.
// Faz o que tools/vendorizar-embalagem-academia.cjs faz, mas com o novo motor da Academia (classificação do catálogo):
//  - o pacote data/academia/embalagem-academia.json: mesmo formato e mesmo catálogo, só o motor e a fonte mudam;
//  - o adaptador compilado do caixa (src/product/viewmodels/embalagem-academia.js) com o SHA novo fixado e a divisão de
//    sacolas da equipe usando motor.drinkPackaging (a MESMA classificação do motor), em vez de repetir a expressão
//    antiga por nome; e duas leituras para a ponte de nomes (produtoDaAcademia, motorClassificaBebidas).
// `montar()` é pura: o instalador do caixa usa a MESMA função, e os SHA-256 do resultado têm de bater com os daqui.
// CLI: node montar-candidato-caixa.cjs <checkout-academia> <revisao> <dist-atual> <saida>
const { createHash } = require('node:crypto');
const ESPERADO = 'e496ea2b1c4cc1d93ee65d6ccf6dc58002ac25fa7bd41d0655179c2218b78ce6';
const ANTIGO = '1e4cf2475edb586d5dae88388d2adc7cf02013b00ec93c0371e3edb80f81342e';
const sha = t => createHash('sha256').update(t, 'utf8').digest('hex');
const recusa = m => { throw Object.assign(new Error('RECUSADO: ' + m), { recusado: true }); };

function montar({ motor, commit, blob, atualTexto, adaptadorTexto }) {
  if (sha(motor) !== ESPERADO) recusa('motor ' + sha(motor) + ' != esperado ' + ESPERADO);
  const atual = JSON.parse(atualTexto);
  if (atual.fonte?.motor?.sha256 !== ANTIGO || sha(atual.motor_codigo) !== ANTIGO) recusa('o pacote atual não é o motor 1e4cf247');
  const pacote = { ...atual, motor_codigo: motor, fonte: { ...atual.fonte, commit, motor: { caminho: 'lib/packaging-current.js', blob_git: blob, sha256: ESPERADO },
    mesmo_motor_do_caixa: 'Q-031 (César, 06/12/2026): motor novo, lata e garrafa pela classificação do catálogo; regras de 05/10 inalteradas. Antes: ' + ANTIGO } };
  const json = JSON.stringify(pacote, null, 1) + '\n';
  let ad = adaptadorTexto;
  const ancora = '"' + ANTIGO + '"';
  if (ad.split(ancora).length !== 2) recusa('SHA antigo no adaptador não aparece exatamente uma vez');
  ad = ad.replace(ancora, '"' + ESPERADO + '"');
  const linhas = ad.split('\n');
  const troca = (prefixo, novo) => {
    const i = linhas.map((l, j) => l.trimStart().startsWith(prefixo) ? j : -1).filter(j => j >= 0);
    if (i.length !== 1) recusa('linha ' + prefixo + ' aparece ' + i.length + ' vezes');
    const ind = linhas[i[0]].match(/^\s*/)[0]; linhas[i[0]] = novo.map(n => ind + n).join('\n');
  };
  troca('// Divisão para a equipe:', ['// Divisão para a equipe: a MESMA classificação que o motor usa em bagVerdict (Q-031: motor.drinkPackaging).']);
  troca('const latas = bebidas.filter(', ['const pk = (p) => (typeof base.motor.drinkPackaging === "function" ? base.motor.drinkPackaging(p) : null);', 'const latas = bebidas.filter(p => pk(p)?.can === "certa");']);
  troca('const grandes = bebidas.filter(', ['const grandes = bebidas.filter(p => pk(p)?.large720 === true);']);
  ad = linhas.join('\n');
  // Leitura para a ponte de nomes do leitor: o produto do catálogo da Academia por nome, e se o motor carregado já
  // classifica bebidas pela identidade. Nenhuma regra nova: só expõe o que o adaptador já carrega.
  ad += "\nexports.produtoDaAcademia = (nome) => { const b = carregar(); if (!b || typeof nome !== \"string\") return null; const p = b.catalogo.get(b.motor.normalize(nome)); return p ? { nome: p.nome, family: p.classification.family, subfamily: p.classification.subfamily } : null; };\nexports.motorClassificaBebidas = () => { const b = carregar(); return !!b && typeof b.motor.drinkPackaging === \"function\"; };\n";
  return { json, adaptador: ad, json_sha256: sha(json), adaptador_sha256: sha(ad), produtos: atual.produtos.length };
}
module.exports = { montar, ESPERADO, ANTIGO };

if (require.main === module) {
  const { execFileSync } = require('node:child_process');
  const fs = require('node:fs'), path = require('node:path');
  const [academia, revisao, dist, saida] = process.argv.slice(2);
  if (!academia || !revisao || !dist || !saida) { console.error('uso: <checkout-academia> <revisao> <dist-atual> <saida>'); process.exit(64); }
  const git = (...a) => execFileSync('git', ['-C', academia, ...a], { maxBuffer: 64 << 20 }).toString('utf8');
  try {
    const commit = git('rev-parse', revisao + '^{commit}').trim();
    const atualTexto = fs.readFileSync(path.join(dist, 'data', 'academia', 'embalagem-academia.json'), 'utf8');
    const app = JSON.parse(git('show', commit + ':data/app-data.json'));
    const produtos = app.products.map(p => ({ nome: String(p.nome), family: p.classification?.family ?? null, subfamily: p.classification?.subfamily ?? null, station: p.classification?.station ?? null }))
      .sort((a, b) => (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0));
    if (JSON.stringify(produtos) !== JSON.stringify(JSON.parse(atualTexto).produtos)) recusa('o catálogo mudou além do motor');
    const r = montar({ motor: git('show', commit + ':lib/packaging-current.js'), commit, blob: git('rev-parse', commit + ':lib/packaging-current.js').trim(), atualTexto,
      adaptadorTexto: fs.readFileSync(path.join(dist, 'src', 'product', 'viewmodels', 'embalagem-academia.js'), 'utf8') });
    const dj = path.join(saida, 'data', 'academia', 'embalagem-academia.json'), da = path.join(saida, 'src', 'product', 'viewmodels', 'embalagem-academia.js');
    fs.mkdirSync(path.dirname(dj), { recursive: true }); fs.writeFileSync(dj, r.json);
    fs.mkdirSync(path.dirname(da), { recursive: true }); fs.writeFileSync(da, r.adaptador);
    console.log(JSON.stringify({ commit, motor_sha256: ESPERADO, json_sha256: r.json_sha256, adaptador_sha256: r.adaptador_sha256, produtos: r.produtos }));
  } catch (e) { console.error(e.message); process.exit(e.recusado ? 78 : 1); }
}
