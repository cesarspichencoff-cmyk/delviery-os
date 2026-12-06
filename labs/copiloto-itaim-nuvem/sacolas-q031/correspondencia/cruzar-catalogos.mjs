// Q-036 (06/12): correspondência Teknisa ↔ cardápio/iFood ↔ TATÁ Academia, por CÓDIGO primeiro e nome depois.
// Só leitura. Saída: códigos e nomes de PRODUTO; nunca cliente, endereço ou código de pedido.
//
// Camadas, da mais forte para a mais fraca. Só as três primeiras entram sozinhas; o resto vai para aprovação humana.
//   EXATO   o nome Teknisa do código (cadastro de 28/11, identidade pelo PAR código de árvore + código interno) é o
//           nome de um produto da Academia, sem acento nem caixa.
//   CODIGO  a cópia do cardápio liga o código Teknisa a um nome de cardápio (origem REFERENCIA_E_HISTORICO) e esse nome
//           é o de um produto da Academia.
//   FORMA   mesmas palavras depois de regras fixas e auditáveis (abreviações do Teknisa, grafias de uma mesma palavra
//           japonesa, preposições, sufixo de unidade, ordem), com UM só produto da Academia na mesma forma.
//           Bebida nunca entra por FORMA: embalagem e volume são o que decide sacola (Q-031, ponte só por evidência).
//   DUVIDOSO palavras quase iguais (uma ou duas a mais ou a menos), ou mais de um candidato: aprovação humana.
//   SEM      a Academia não tem o produto: é cadastro de verdade.
// node cruzar-catalogos.mjs <copiloto-itaim-nuvem> <academia-checkout> <api-body.json> [saida.json]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [rep, acad, pacote, saida] = process.argv.slice(2);
const mod = f => import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(f, 'utf8')).toString('base64'));
const cad = await mod(path.join(rep, 'assets/surfaces/tata-cadastro-28nov.js'));
const { catalogoPracasItaim } = await mod(path.join(rep, 'assets/surfaces/pausa-catalogo-itaim.js'));
const { referenceProductName } = await import(pathToFileURL(path.join(rep, 'servidor/nomes-referencia-v73.mjs')).href);
const fresh = src => { const prev = globalThis.TATAPackaging; new Function(src).call(globalThis); const api = globalThis.TATAPackaging; globalThis.TATAPackaging = prev; return api; };
const motor = fresh(fs.readFileSync(path.join(acad, 'lib', 'packaging-current.js'), 'utf8'));
const produtos = motor.patchAppData(JSON.parse(fs.readFileSync(path.join(acad, 'data', 'app-data.json'), 'utf8'))).products;
const NM = p => p.nome ?? p.name, FA = p => p.family ?? p.classification?.family;

export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
// Regras de FORMA: cada uma é uma igualdade de escrita, não de produto. Lista fechada; cada uso fica registrado.
export const REGRAS = Object.freeze([
  ['sufixo de unidade', /\s*-\s*UN$|\sUN$/g, ''],
  ['COMB = COMBINADO', /\bCOMB\b/g, 'COMBINADO'],
  ['ESP = ESPECIAL', /\bESP\b/g, 'ESPECIAL'],
  ['TRAD = TRADICIONAL', /\bTRAD\b/g, 'TRADICIONAL'],
  ['1 P = 1 PESSOA', /\b(\d+)\s*P\b/g, '$1 PESSOA'],
  ['PESSOAS = PESSOA', /\bPESSOAS\b/g, 'PESSOA'],
  ['C/ = COM', /\bC\//g, 'COM '],
  ['S/ = SEM', /\bS\//g, 'SEM '],
  ['hífen entre palavras', /(\w)-(\w)/g, '$1 $2'],
  ['N ML = NML', /\b(\d+)\s+ML\b/g, '$1ML'],
  ['ALUMINIUM = ALUMINUM', /\bALUMINIUM\b/g, 'ALUMINUM'],
  ['YAKISOBA = YAKISSOBA', /\bYAKISOBA\b/g, 'YAKISSOBA'],
  ['SHISSO = SHISO', /\bSHISSO\b/g, 'SHISO'],
]);
// Bebida só atravessa por FORMA quando as regras usadas são de escrita pura: nenhuma palavra sai nem entra, porque
// marca, volume e embalagem são o que decide sacola (Q-031: ponte de bebida só por evidência).
export const SO_ESCRITA = new Set(['sufixo de unidade', 'hífen entre palavras', 'N ML = NML', 'ALUMINIUM = ALUMINUM']);
const VAZIAS = new Set(['DE', 'DA', 'DO', 'COM', 'E', '+', '-', '/']);
export function forma(nome) {
  let s = norm(nome); const usadas = [];
  for (const [rotulo, re, por] of REGRAS) { const t = s.replace(re, por); if (t !== s) usadas.push(rotulo); s = t; }
  const palavras = s.replace(/[+/]/g, ' ').split(' ').filter(w => w && !VAZIAS.has(w)).sort();
  return { chave: palavras.join(' '), palavras, usadas };
}
const porNome = new Map(produtos.map(p => [norm(NM(p)), p]));
const porForma = new Map(); for (const p of produtos) { const k = forma(NM(p)).chave; porForma.set(k, [...(porForma.get(k) ?? []), p]); }
// Pares lidos do Gestor no caixa: o externalCode do item no iFood é o código de árvore da Teknisa (medido em 15/11).
const paresIfood = JSON.parse(fs.readFileSync(new URL('./pares-ifood-teknisa-20261206.json', import.meta.url), 'utf8')).pares;
const ifoodPorCodigo = new Map(paresIfood.map(p => [p.codigo, p.nome_ifood]));
const menuPorCodigo = new Map(catalogoPracasItaim.filter(x => x.codigo && x.origem === 'REFERENCIA_E_HISTORICO').map(x => [x.codigo, x.nome]));
const linhasTeknisa = JSON.parse(fs.readFileSync(path.join(rep, 'assets/surfaces/tata-cadastro-28nov.js'), 'utf8').match(/\nconst catalog=(\[.*\]);\n/)[1]);
const teknisaPorForma = new Map(); for (const r of linhasTeknisa) { const k = forma(r[2]).chave; teknisaPorForma.set(k, [...(teknisaPorForma.get(k) ?? []), r[1]]); }
// Árvore Teknisa: 8.00 refrigerante/água/chá, 8.05 cerveja, 8.10 vinho, 8.15 saquê, 8.21 destilado, 2.00 bar. 8.20 é doce.
const ehBebida = codigo => /^(800|805|810|815|821|200)/.test(codigo ?? '');

export function corresponder(codigo, interno) {
  const r = corresponder0(codigo, interno), ifood = ifoodPorCodigo.get(codigo);
  if (!ifood) return r;
  if (r.camada === 'CODIGO_IFOOD') { // o que só o nome teria dito: mede se as camadas por nome acertam
    const pn = corresponder0(codigo, interno, false), palpite = pn.academia ?? pn.candidatos?.[0]?.academia ?? null;
    return { ...r, so_pelo_nome: { camada: pn.camada, academia: palpite, acertaria: palpite ? norm(palpite) === norm(ifood) : null } };
  }
  // Conferência: onde há nome do iFood para o código, a camada por nome tem de dar o MESMO produto.
  const confere = r.academia ? norm(r.academia) === norm(ifood) : null;
  return { ...r, conferencia_ifood: { nome_ifood: ifood, concorda: confere } };
}
function corresponder0(codigo, interno, usarIfood = true) {
  const nomeTeknisa = cad.friendlyName(codigo, interno);
  const base = { codigo, interno, nome_teknisa: nomeTeknisa, nome_v73: referenceProductName(codigo) ?? null };
  if (!nomeTeknisa) return { ...base, camada: 'SEM_NOME_TEKNISA' };
  const ex = porNome.get(norm(nomeTeknisa)); if (ex) return { ...base, camada: 'EXATO', academia: NM(ex), familia: FA(ex) };
  const ifood = usarIfood ? ifoodPorCodigo.get(codigo) : null, viaIfood = ifood && porNome.get(norm(ifood));
  if (viaIfood) return { ...base, camada: 'CODIGO_IFOOD', academia: NM(viaIfood), familia: FA(viaIfood), evidencia: 'Gestor: externalCode ' + codigo + ' = "' + ifood + '"' };
  const menu = menuPorCodigo.get(codigo), viaMenu = menu && porNome.get(norm(menu));
  if (viaMenu) return { ...base, camada: 'CODIGO', academia: NM(viaMenu), familia: FA(viaMenu), evidencia: 'cardapio: ' + menu };
  const f = forma(nomeTeknisa), alvo = porForma.get(f.chave) ?? [];
  const bebida = ehBebida(codigo) || alvo.some(p => FA(p) === 'bebida');
  if (alvo.length === 1 && (!bebida || f.usadas.every(u => SO_ESCRITA.has(u)))) return { ...base, camada: 'FORMA', academia: NM(alvo[0]), familia: FA(alvo[0]), regras: f.usadas };
  // Candidatos para revisão humana: diferença de até duas palavras, ou forma igual com mais de um produto, ou bebida.
  const cand = produtos.map(p => { const g = forma(NM(p)); const a = new Set(f.palavras), b = new Set(g.palavras);
    const so_teknisa = [...a].filter(w => !b.has(w)), so_academia = [...b].filter(w => !a.has(w)), comuns = [...a].filter(w => b.has(w)).length;
    return { p, so_teknisa, so_academia, comuns, dif: so_teknisa.length + so_academia.length }; })
    .filter(c => (c.comuns >= 1 && c.dif <= 2) || (c.comuns >= 2 && c.dif <= 5)).sort((x, y) => x.dif - y.dif || y.comuns - x.comuns).slice(0, 3);
  if (!cand.length) return { ...base, camada: 'SEM', regras: f.usadas };
  return { ...base, camada: 'DUVIDOSO', regras: f.usadas, candidatos: cand.map(c => ({ academia: NM(c.p), familia: FA(c.p),
    so_no_teknisa: c.so_teknisa, so_na_academia: c.so_academia,
    alerta: (teknisaPorForma.get(forma(NM(c.p)).chave) ?? []).some(x => x !== codigo)
      ? 'o Teknisa tem outro código com o nome deste candidato: ' + teknisaPorForma.get(forma(NM(c.p)).chave).filter(x => x !== codigo).join(', ') : null })) };
}

if (pacote) {
  const v = JSON.parse(fs.readFileSync(pacote, 'utf8')), pedidos = v.delivery.orders;
  const linhas = new Map();
  for (const o of pedidos) for (const i of o.itens) { const k = i.codigo_arvore + '|' + i.sku; const x = linhas.get(k) ?? { linhas: 0, unidades: 0, pedidos: new Set(), sku_sem_nome: 0 };
    x.linhas++; x.unidades += i.quantidade ?? 0; x.pedidos.add(o.ref ?? o.codigo_curto); if (/^SKU /.test(i.produto)) x.sku_sem_nome++; linhas.set(k, x); }
  const tabela = [...linhas].map(([k, x]) => { const [c, s] = k.split('|'); return { ...corresponder(c, s), linhas: x.linhas, pedidos: x.pedidos.size, chegou_so_sku: x.sku_sem_nome }; })
    .sort((a, b) => b.linhas - a.linhas);
  const porCodigo = new Map(tabela.map(t => [t.codigo + '|' + t.interno, t]));
  const automatico = new Set(['EXATO', 'CODIGO_IFOOD', 'CODIGO', 'FORMA']);
  const cobertura = aceitar => pedidos.filter(o => o.itens.length && o.itens.every(i => aceitar(porCodigo.get(i.codigo_arvore + '|' + i.sku)))).length;
  const camadas = {}; for (const t of tabela) { camadas[t.camada] = camadas[t.camada] ?? { codigos: 0, linhas: 0 }; camadas[t.camada].codigos++; camadas[t.camada].linhas += t.linhas; }
  const r = { schema: 'deliveryos-correspondencia-catalogos@1', pacote_observado: new Date(v.observed_at).toISOString(), pedidos: pedidos.length,
    fontes: { teknisa: 'assets/surfaces/tata-cadastro-28nov.js (554 linhas, planilha TATA_CADASTRO_PRODUTOS_E_PRACAS_REVISADO)', cardapio: 'assets/surfaces/pausa-catalogo-itaim.js', academia: 'data/app-data.json (' + produtos.length + ' produtos)' },
    linhas_so_sku: tabela.reduce((s, t) => s + t.chegou_so_sku, 0), linhas_so_sku_nomeadas_pelo_teknisa: tabela.filter(t => t.nome_teknisa).reduce((s, t) => s + t.chegou_so_sku, 0),
    camadas, pedidos_inteiros_no_catalogo: { automatico: cobertura(t => t && automatico.has(t.camada)), se_aprovar_duvidosos_1o_candidato: cobertura(t => t && (automatico.has(t.camada) || t.camada === 'DUVIDOSO')) },
    regras_de_forma: REGRAS.map(r => r[0]), tabela };
  const txt = JSON.stringify(r, null, 1) + '\n'; if (saida) fs.writeFileSync(saida, txt); else process.stdout.write(txt);
}
