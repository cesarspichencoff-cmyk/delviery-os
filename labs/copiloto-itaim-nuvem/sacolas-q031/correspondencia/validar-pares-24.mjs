// Q-036 (06/12, rodada d): os 24 pares autorizados pelo César como correspondências CANDIDATAS, validados antes da
// aprovação definitiva. Duas perguntas separadas, como pedido:
//   IDENTIDADE  o código Teknisa é mesmo aquele produto? Provas: par do iFood (externalCode = código), cardápio, exclusão
//               entre irmãos, e as dúvidas: outro código Teknisa com o nome do candidato, produtos parecidos na Academia,
//               composição (descrição) diferente entre as alternativas.
//   EMBALAGEM   a sacola muda conforme a resposta da identidade? O motor da Academia (o mesmo do caixa) é rodado em cada
//               pedido real com o candidato e com cada alternativa. Se nada muda, a embalagem não depende da dúvida.
// Nenhuma regra de montagem nova: o motor e a guarda pós-motor são os que já existem (Q-031). Só leitura, no Foxxy.
// Saída: códigos e nomes de PRODUTO, contagens. Nunca cliente, endereço ou código de pedido.
// node validar-pares-24.mjs <copiloto-itaim-nuvem> <academia-checkout> <api-body.json | HISTORICO_ITENS.json> [saida.json]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [rep, acad, pacote, saida] = process.argv.slice(2);
if (!rep || !acad || !pacote) throw Error('uso: node validar-pares-24.mjs <copiloto> <academia> <api-body.json> [saida]');
// cruzar-catalogos lê argv ao ser importado; sem pacote ele não escreve nada.
process.argv = [process.argv[0], 'cruzar-catalogos.mjs', rep, acad];
const C = await import(pathToFileURL(path.join(rep, 'sacolas-q031/correspondencia/cruzar-catalogos.mjs')).href);
const { guardaQ031 } = await import(pathToFileURL(path.join(rep, 'sacolas-q031/ponte-nomes-academia.mjs')).href);
const fresh = src => { const prev = globalThis.TATAPackaging; new Function(src).call(globalThis); const api = globalThis.TATAPackaging; globalThis.TATAPackaging = prev; return api; };
const motor = fresh(fs.readFileSync(path.join(acad, 'lib', 'packaging-current.js'), 'utf8'));
const produtos = motor.patchAppData(JSON.parse(fs.readFileSync(path.join(acad, 'data', 'app-data.json'), 'utf8'))).products;
const NM = p => p.nome ?? p.name, FA = p => p.family ?? p.classification?.family, SF = p => p.subfamily ?? p.classification?.subfamily, DS = p => C.norm(p.descricao ?? p.description ?? '');
const porNome = new Map(produtos.map(p => [C.norm(NM(p)), p])), P = n => { const p = porNome.get(C.norm(n)); if (!p) throw Error('não está na Academia: ' + n); return p; };
const pares = JSON.parse(fs.readFileSync(path.join(rep, 'sacolas-q031/correspondencia/pares-ifood-teknisa-20261206.json'), 'utf8')).pares;
const ifood = new Map(pares.map(p => [p.codigo, p.nome_ifood]));

// Os 24, com a prova de identidade que já se tem (rodadas b e c). Alternativas: as do cruzador + as listadas aqui.
const CANDIDATOS = [
  ['9100500000', 'Carpaccio de Salmão Trufado', 'nome abreviado: o Teknisa não diz "trufado"'],
  ['9150001000', 'Combinado Especial Sushi 2 pessoas', 'a Academia tem dois nomes; ver composição', ['Combinado Sushi Especial 2 pessoas']],
  ['9200001000', 'Sushi de Barriga de Salmão', 'nome abreviado'],
  ['9400000000', 'Sushi de Salmão Maçaricado Trufado', '"maçaricado" só no candidato'],
  ['9150005000', 'Combinado Tradicional Sashimi + Sushi 2 pessoas', 'regra provada do 1 P (código→iFood); alternativa com outro conteúdo', ['Combinado Tradicional Sushi 2 pessoas']],
  ['8200006100', 'Mochi', '"individual" só no Teknisa'],
  ['9500013000', 'Uramaki de Salmão Skin', 'nome abreviado'],
  ['8000501000', 'Coca Cola Zero Lata 350ml', '"lata" não vem do Teknisa; ponte já aprovada (§1)'],
  ['9150007000', 'Combinado Salmão/Atum 2 pessoas', 'o Teknisa tem outro código com esse nome'],
  ['9400001000', 'Sushi de Atum Maçaricado Trufado', '"maçaricado" só no candidato'],
  ['8000500000', 'Coca-Cola Lata 350ml', '"lata" inferida'],
  ['9990000700', 'Tatá chocolate com sorvete de caramelo salgado', 'nome abreviado'],
  ['9600005000', 'Temaki de Salmão Skin', 'nome abreviado'],
  ['9400006000', 'Sashimi de Salmão Trufado', 'apresentação "na pedra de sal"'],
  ['9450007000', 'Sashimi de Vieira Canadense', '"canadense" só no candidato'],
  ['8000001000', 'Água Mineral Com Gás 350ml', 'o volume vem só da Academia'],
  ['8000000000', 'Água Mineral Sem Gás 350ml', 'o volume vem só da Academia'],
  ['9150006000', 'Combinado Salmão/Atum 1 pessoa', 'o Teknisa tem outro código com esse nome'],
  ['9300004000', 'Sushi de Hamachi - Yellowtail', '"japonês" só no Teknisa'],
  ['8050002000', 'Cerveja Blue Moon 355ml', 'o volume vem só da Academia'],
  ['9800000000', 'Fish Katsu', 'grafia; o cardápio põe em Menu kids'],
  ['9400007000', 'Sashimi de Vieira Canadense Trufada', 'apresentação e gênero'],
  ['9650015000', 'Tempurá de Legumes', 'sinônimo; único par por exclusão entre os tempurás', ['Tempurá Misto']],
  ['9650008000', 'Yakissoba de Vegetais', 'sinônimo; único par por exclusão entre os yakisobas', ['Yakissoba Misto']],
];

// Pacote: o corpo da API (delivery.orders, um dia) ou o histórico do leitor (historico-itens-noite.cjs, vários dias).
const bruto = JSON.parse(fs.readFileSync(pacote, 'utf8').replace(/^﻿/, ''));
const HIST = bruto.schema === 'deliveryos-historico-itens@1';
const pedidos = HIST ? Object.entries(bruto.dias).flatMap(([dia, ps]) => ps.map(p => ({ dia, itens: p.itens.map(([a, s, q]) => ({ codigo_arvore: a, sku: s, quantidade: Number(String(q).replace(',', '.')) })) })))
  : bruto.delivery.orders;
const v = HIST ? { observed_at: Date.parse(bruto.gerado_em) } : bruto;
// Fonte oficial das correspondências (Q-036): quem o César confirmou não depende mais da prova de embalagem.
const oficial = JSON.parse(fs.readFileSync(path.join(rep, 'sacolas-q031/correspondencia/CORRESPONDENCIAS_OFICIAIS_Q036.json'), 'utf8'));
const confirmados = new Map(oficial.pares.filter(x => x.estado === 'CONFIRMADO_HUMANO_DEFINITIVO').map(x => [x.codigo_teknisa, x.produto_academia]));
const internoDe = new Map(); for (const o of pedidos) for (const i of o.itens) if (!internoDe.has(i.codigo_arvore)) internoDe.set(i.codigo_arvore, i.sku);
const AUTO = new Set(['EXATO', 'CODIGO_IFOOD', 'CODIGO', 'FORMA']);
const cacheCorr = new Map(), corr = (c, s) => { const k = c + '|' + s; if (!cacheCorr.has(k)) cacheCorr.set(k, C.corresponder(c, s)); return cacheCorr.get(k); };
// Códigos Teknisa que JÁ caem sozinhos num produto da Academia (para achar códigos duplicados apontando para o mesmo produto).
const autoPorProduto = new Map(); for (const [c, s] of internoDe) { const r = corr(c, s); if (AUTO.has(r.camada)) autoPorProduto.set(C.norm(r.academia), [...(autoPorProduto.get(C.norm(r.academia)) ?? []), c]); }
const candidatoDe = new Map(CANDIDATOS.map(([c, n]) => [c, n]));
// Alertas do cruzador: "o Teknisa tem outro código com o nome deste candidato". Se o nome é o do PRÓPRIO candidato, há
// código duplicado (dois códigos, mesmo produto). Se é o de uma alternativa, aquela alternativa já tem dono no Teknisa: é
// prova a favor do candidato por exclusão, mas não exclusão estrita, porque dois códigos podem ter o mesmo nome.
const tabela = JSON.parse(fs.readFileSync(path.join(rep, 'sacolas-q031/correspondencia/CORRESPONDENCIA_TEKNISA_ACADEMIA_20261206.json'), 'utf8')).tabela;
const alertasDe = new Map(tabela.map(e => [e.codigo, (e.candidatos ?? []).filter(c => c.alerta).map(c => ({ academia: c.academia, outro_codigo: (c.alerta.match(/(\w+)$/) ?? [])[1] ?? null }))]));

const sacola = linhas => { // linhas: [{p, q}] → resultado do motor + guarda, como no caixa
  const b = motor.packComanda(linhas.map(l => ({ product: l.p, quantity: l.q }))).bags;
  const motivos = b.causes.map(c => c.replace('grupo externo', 'sacola').replace('vinho/saque', 'vinho ou saquê'));
  const guarda = guardaQ031(linhas.map(l => ({ produto: { nome: NM(l.p), family: FA(l.p), subfamily: SF(l.p) }, quantidade: l.q })), motivos);
  return { min: b.minimum, ex: b.exact_bag_count ?? null, conferir: (b.conferir || []).length, guarda: !!guarda };
};
const chaveSacola = s => JSON.stringify(s);
// Produto Academia de uma linha real, com a escolha dada para os códigos candidatos.
const produtoDaLinha = (i, escolha = new Map()) => {
  if (escolha.has(i.codigo_arvore)) return escolha.get(i.codigo_arvore);
  if (candidatoDe.has(i.codigo_arvore)) return P(candidatoDe.get(i.codigo_arvore));
  const r = corr(i.codigo_arvore, i.sku); return AUTO.has(r.camada) ? P(r.academia) : null;
};

const validacao = [];
for (const [codigo, nome, motivo, extras = []] of CANDIDATOS) {
  const cand = P(nome), r = corr(codigo, internoDe.get(codigo) ?? null);
  const alternativas = [...new Set([...(r.candidatos ?? []).map(x => x.academia), ...extras])].filter(n => C.norm(n) !== C.norm(nome)).map(P);
  const fi = ifood.get(codigo), outrosCodigos = autoPorProduto.get(C.norm(nome)) ?? [];
  const mesmaComposicao = alternativas.filter(a => DS(a) && DS(a) === DS(cand)).map(NM);
  const ped = pedidos.filter(o => o.itens.some(i => i.codigo_arvore === codigo));
  // Embalagem: cada pedido real com o código, rodado com o candidato e com cada alternativa (o resto do pedido igual).
  let completos = 0, mudaria = 0; const porAlternativa = {};
  for (const o of ped) {
    const base = o.itens.map(i => ({ p: produtoDaLinha(i), q: i.quantidade })); if (base.some(x => !x.p)) continue; completos++;
    const s0 = chaveSacola(sacola(base)); let mudou = false;
    for (const a of alternativas) { const s1 = chaveSacola(sacola(o.itens.map(i => ({ p: produtoDaLinha(i, new Map([[codigo, a]])), q: i.quantidade }))));
      if (s1 !== s0) { mudou = true; porAlternativa[NM(a)] = (porAlternativa[NM(a)] ?? 0) + 1; } }
    if (mudou) mudaria++;
  }
  const familiaIgual = alternativas.every(a => FA(a) === FA(cand));
  if (confirmados.has(codigo) && C.norm(confirmados.get(codigo)) !== C.norm(nome)) throw Error('FONTE_OFICIAL_DIVERGE ' + codigo);
  const identidade = confirmados.has(codigo) ? 'CONFIRMADA_HUMANO' : fi ? (C.norm(fi) === C.norm(nome) ? 'CONFIRMADA_IFOOD' : 'CONTRADITA_IFOOD')
    : mesmaComposicao.length && mesmaComposicao.length === alternativas.length ? 'MESMO_PRODUTO_DUPLICADO_NA_ACADEMIA'
    : alternativas.length ? 'PROVAVEL_COM_ALTERNATIVA' : 'PROVAVEL_SEM_ALTERNATIVA';
  const al = alertasDe.get(codigo) ?? [];
  const duplicado = al.filter(x => C.norm(x.academia) === C.norm(nome)).map(x => x.outro_codigo);
  const alternativaComDono = al.filter(x => C.norm(x.academia) !== C.norm(nome)).map(x => x.academia + ' = ' + x.outro_codigo);
  validacao.push({ codigo, nome_teknisa: r.nome_teknisa, candidato: nome, familia: FA(cand), motivo,
    codigo_duplicado_do_candidato: duplicado, alternativas_com_outro_codigo: alternativaComDono,
    nome_ifood: fi ?? null, outros_codigos_teknisa_no_mesmo_produto: outrosCodigos.filter(c => c !== codigo),
    alternativas: alternativas.map(a => ({ nome: NM(a), familia: FA(a), mesma_composicao: DS(a) === DS(cand) })),
    identidade, embalagem: { pedidos_reais: ped.length, avaliados: completos, mudaria_com_alternativa: mudaria, por_alternativa: porAlternativa,
      veredito: !alternativas.length ? (familiaIgual ? 'SEM_ALTERNATIVA' : 'SEM_ALTERNATIVA') : mudaria ? 'SENSIVEL_A_IDENTIDADE' : 'INDEPENDENTE_DA_IDENTIDADE' } });
}

// Replay dos 244: cobertura antes (só camadas automáticas) e com os 24 candidatos; quem ainda precisa de gente.
const conferenciaPorPar = new Map(validacao.map(x => [x.codigo, x.identidade !== 'CONFIRMADA_IFOOD' && x.identidade !== 'CONFIRMADA_HUMANO' && x.identidade !== 'MESMO_PRODUTO_DUPLICADO_NA_ACADEMIA' && x.embalagem.veredito === 'SENSIVEL_A_IDENTIDADE']));
const r = { schema: 'deliveryos-q036-pares-24@2', pacote: HIST ? 'historico-do-leitor' : 'corpo-da-api', pacote_observado: new Date(v.observed_at).toISOString(), pedidos: pedidos.length,
  fonte_oficial: { arquivo: 'CORRESPONDENCIAS_OFICIAIS_Q036.json', confirmados: [...confirmados.keys()] },
  motor: 'Academia lib/packaging-current.js (mesmo do caixa, Q-031) + guardaQ031; nenhuma regra nova',
  cobertura: { antes_automatico: 0, com_24_candidatos: 0, sem_correspondencia: 0 },
  conferencia_humana: { total: 0, por_identidade_que_muda_sacola: 0, por_motor_conferir: 0, por_guarda: 0, sem_correspondencia: 0 },
  sacolas_automaticas: { pedidos: 0, distribuicao_minimo: {}, exatas: 0, so_minimo: 0 }, codigos_sem_correspondencia: {}, por_dia: {}, validacao };
// Três medidas que não se confundem: catálogo (todo item tem produto), previsão (o motor dá sacola sem pedir gente) e
// contagem física (só a equipe confirma; neste pacote é contada à parte e nunca inferida).
const fisicas = HIST ? null : pedidos.filter(o => o.physicalState != null || o.sacolas?.physical_count != null).length;
const dia = o => o.dia ?? 'pacote', D = o => (r.por_dia[dia(o)] ??= { pedidos: 0, catalogo: 0, previsao_automatica: 0, conferencia_humana: 0 });
for (const o of pedidos) {
  if (!o.itens.length) continue;
  D(o).pedidos++;
  if (o.itens.every(i => AUTO.has(corr(i.codigo_arvore, i.sku).camada))) r.cobertura.antes_automatico++;
  const linhas = o.itens.map(i => ({ p: produtoDaLinha(i), q: i.quantidade, c: i.codigo_arvore }));
  const falta = linhas.filter(l => !l.p);
  if (falta.length) { r.cobertura.sem_correspondencia++; r.conferencia_humana.total++; r.conferencia_humana.sem_correspondencia++;
    for (const l of falta) { const n = corr(l.c, o.itens.find(i => i.codigo_arvore === l.c).sku).nome_teknisa ?? l.c; r.codigos_sem_correspondencia[l.c + ' ' + n] = (r.codigos_sem_correspondencia[l.c + ' ' + n] ?? 0) + 1; } continue; }
  r.cobertura.com_24_candidatos++; D(o).catalogo++;
  const s = sacola(linhas), porId = linhas.some(l => conferenciaPorPar.get(l.c));
  if (porId || s.conferir || s.guarda) { D(o).conferencia_humana++; r.conferencia_humana.total++; if (porId) r.conferencia_humana.por_identidade_que_muda_sacola++; if (s.conferir) r.conferencia_humana.por_motor_conferir++; if (s.guarda) r.conferencia_humana.por_guarda++; continue; }
  r.sacolas_automaticas.pedidos++; D(o).previsao_automatica++; r.sacolas_automaticas.distribuicao_minimo[s.min] = (r.sacolas_automaticas.distribuicao_minimo[s.min] ?? 0) + 1;
  if (s.ex != null) r.sacolas_automaticas.exatas++; else r.sacolas_automaticas.so_minimo++;
}
for (const o of pedidos) if (!o.itens.length) D(o).pedidos++;
r.medidas = { cobertura_de_catalogo: r.cobertura.com_24_candidatos, previsao_automatica_de_sacolas: r.sacolas_automaticas.pedidos,
  quantidade_fisicamente_confirmada: fisicas == null ? 'NAO_DISPONIVEL_NO_HISTORICO' : fisicas, sem_itens: pedidos.filter(o => !o.itens.length).length };
const txt = JSON.stringify(r, null, 1) + '\n'; if (saida) fs.writeFileSync(saida, txt); else process.stdout.write(txt);
