/* TATÁ Academia — MOTOR DE EMBALAGEM VIGENTE · 2026-09-10
   Fonte humana mais fresca: César — caixa é NUMÉRICA; P/M/G é SACOLA.
   Fonte operacional: delviery-os@a441bc7e9ed209ca965be549dbbd0cd787867bd5
   docs/Logica_Embalagens_DeliveryOS_V0.md.

   Este arquivo substitui o runtime de lib/packaging.js, cujo modelo histórico
   promovia P/M/G a nomes de caixa. O arquivo antigo permanece apenas como
   evidência histórica; não deve ser carregado pelo produto.
*/
(function (root) {
  "use strict";

  var FACT = "FACT";
  var UNKNOWN = "UNKNOWN";
  var SOURCE = Object.freeze({
    human_current: "César · correções humanas vigentes até 2026-10-07: mesma praça compatível agrupa antes da caixa; temperatura exige segregação interna e não duas sacolas por si só; encaixe/medição decide sacola externa; pedido real 3 Kids + Edamame + Nasu + Unagui = 1 G; Combinado Executivo = caixa 750 + Kit p/1 por unidade; pedido iFood 8332 = Sacola M; Executivo + 1 Temaki = 1 Kit p/1 + Sacola M; Executivo + 1 Sashimi = 1 Kit p/1 + Sacola M; Executivo + 1 Nasu no Misso = 1 Kit p/1 + 1 Kit Quente + Sacola G com segregação interna; kits por pessoas + shoyu",
    operational_repo: "cesarspichencoff-cmyk/delviery-os",
    operational_commit: "a1b203b07738125640f4953b71725b418584809d",
    operational_path: "docs/Logica_Embalagens_DeliveryOS_V0.md"
  });

  var CATEGORIES = {
    dupla_dyo: { label: "Duplas e Dyo", temp: "frio" },
    enrolado: { label: "Enrolados", temp: "frio" },
    temaki: { label: "Temaki", temp: "frio" },
    sashimi: { label: "Sashimi", temp: "frio" },
    combinado: { label: "Combinado", temp: "frio" },
    selada_650: { label: "650 selada", temp: "frio" },
    prato_quente: { label: "Prato da Cozinha", temp: "quente" },
    entrada_cozinha: { label: "Entrada da Cozinha", temp: "quente" },
    cozinha_outro: { label: "Item da Cozinha", temp: "quente" },
    sobremesa: { label: "Sobremesa", temp: "frio" },
    bebida: { label: "Bebida", temp: "neutro" },
    nao_producao: { label: "Fora de produção", temp: "neutro" },
    caixa_fixa: { label: "Caixa fixa", temp: "frio" },
    // Registro humano 14/10/2026: recipiente que nao e caixa numerica.
    isopor: { label: "Isopor", temp: "conforme_item" },
    sem_recipiente: { label: "Sem recipiente", temp: "neutro" }
  };

  var RULES = {
    dupla_dyo: {
      source: "HUMAN-CURRENT + PACKAGING-V0",
      status: "PROVEN_CURRENT_HUMAN_RULE",
      claim_ids: ["BOX-001", "BOX-002", "BOX-003"],
      bands: [[1, "240"], [2, "450"], [4, "750"], [6, "1.500"]]
    },
    enrolado: {
      source: "HUMAN-CURRENT + PACKAGING-V0",
      status: "PROVEN_CURRENT_HUMAN_RULE",
      claim_ids: ["BOX-004"],
      bands: [[1, "450"], [2, "750"], [3, "1.500"]],
      complement_from: 3,
      complement_note: "A partir de 3, a base é 1.500; se não couber fisicamente, complementar com caixas menores."
    },
    temaki: {
      source: "PACKAGING-V0",
      status: "PROVEN_OPERATIONAL_DOCUMENT",
      claim_ids: [],
      bands: [[1, "450"], [2, "750"], [4, "1.500"]],
      complement_after: 6,
      complement_note: "Acima de 6: 1.500 + complemento conforme volume físico."
    },
    sashimi: {
      source: "HUMAN-CURRENT 2026-09-26",
      status: "PROVEN_CURRENT_HUMAN_RULE",
      claim_ids: ["BOX-008"],
      bands: [[1, "240"], [2, "450"], [5, "750"], [8, "1.500"]]
    }
  };

  // Capacidade documentada por categoria para caixas menores.
  // Em 27/09/2026 César confirmou que itens compatíveis da MESMA PRAÇA
  // devem ser agrupados antes da escolha da caixa. Exemplo humano:
  // 2 duplas + 1 sashimi, todos em Duplas -> uma caixa 450.
  //
  // Para grupos mistos, 240/450/750 usam ocupação relativa às capacidades
  // documentadas. A menor caixa com soma(qty/capacidade) <= 1 vence.
  // 1.500 continua sendo o próximo tier vigente quando nenhuma menor fecha.
  var MIXED_CAPACITY = Object.freeze({
    "240": Object.freeze({ dupla_dyo:1, sashimi:1 }),
    "450": Object.freeze({ dupla_dyo:3, sashimi:4, enrolado:1, temaki:1 }),
    "750": Object.freeze({ dupla_dyo:5, sashimi:7, enrolado:2, temaki:3 })
  });

  var FIXED_BOX = {
    batera: { box: "750", source: "HUMAN-CURRENT + PACKAGING-V0", claim_ids: ["BOX-005"], status: "PROVEN_CURRENT_HUMAN_RULE" },
    tirashi: { box: "1.000", source: "HUMAN-CURRENT + PACKAGING-V0", claim_ids: ["BOX-005"], status: "PROVEN_CURRENT_HUMAN_RULE" },
    // Promovido em 2026-09-13 pela autoridade humana do Cesar, em resposta a
    // divergencia DIV-CARPACCIO-750 que estava aberta desde que o PACKAGING-V0
    // foi cruzado com o cardapio atual: "Carpaccio sempre na 750, nunca entra em
    // caixas maiores, assim como o batera." Vale para os DOIS carpaccios que o
    // cardapio publica (Salmao Trufado e Polvo Espanhol) — a regra foi dada para
    // o item, sem qualificar sabor, igual a do batera.
    carpaccio: { box: "750", source: "HUMAN-CURRENT 2026-09-27 (Cesar, reconfirmado) + PACKAGING-V0", claim_ids: ["BOX-005"], status: "PROVEN_CURRENT_HUMAN_RULE" }
  };

  var BAG_RULES = Object.freeze({
    P: {
      name: "pequena",
      proven: ["até 4 caixas 450", "até 3 caixas 650 seladas"],
      note: "Cervejas e saquês 300 ml podem usar P quando a montagem permanecer segura."
    },
    M: {
      name: "média",
      proven: ["até 4 caixas 650 seladas", "Tirashi 1.000 quando não estiver em composição fria maior"],
      note: "Carpaccio de Salmão Trufado e Carpaccio de Polvo Espanhol: 750 fixa + Sacola M, reconfirmado por César em 27/09/2026."
    },
    G: {
      name: "grande",
      proven: ["até 4 caixas 1.500", "até 4 caixas 1.600", "caixa 1.500 quente usa G"],
      note: "1.500/1.600 frias podem compartilhar espaço apenas nas combinações e condições de estabilidade documentadas."
    }
  });

  // Missoshiro/Missoshiru SAIRAM desta lista em 14/12/2026: o registro humano
  // de 14/10/2026 (A4) corrigiu a embalagem — Missoshiro vai em ISOPOR, e o
  // motor nao deve afirmar caixa 650. Ver HUMAN_PRODUCTS_20261014.
  var SELADA_650 = [
    "guioza", "edamame", "tempura de milho doce",
    "tempura de milho", "tartar de salmao", "tartar de atum spicy",
    "tuna shiso tartar", "tuna shisso tartar", "tuna shiso", "ceviche", "sunomono", "nasu no misso"
  ];

  var QUENTE_1500 = [
    "beef com nira", "salmao grelhado", "katsudon", "katsu don", "fish katsu",
    "tempura de legumes", "tempura de camarao", "tempura misto", "frango teriyaki"
  ];

  // ── REGISTRO HUMANO DE 14/10/2026 ─────────────────────────────────────────
  // Respostas diretas do Cesar capturadas no caixa do Itaim e nunca integradas
  // ao motor ate 14/12/2026. Politica do proprio registro:
  //   EXACT_PRODUCT_OR_EXACT_COMPOSITION_ONLY · no_inference_to_similar_orders.
  // Por isso tudo aqui casa NOME TEKNISA EXATO (normalizado) e, nas composicoes,
  // a comanda INTEIRA: nenhuma linha a mais, nenhuma quantidade fora da faixa.
  // Fora disso o motor continua UNKNOWN, como antes.
  // Ficaram de fora de proposito: B14 e C14 (escopo com plurais genericos, sem
  // quantidade), A3 com 2+ unidades (o registro marca VERIFY), canudo (A1),
  // rota do cookie e PHYSICAL_V68 (pendencias abertas no registro).
  var HUMAN_20261014_SOURCE = "delviery-os runtime/shadow/human-validations-cesar-20261014.review.json · CESAR_DIRECT_CHAT_2026_10_14 (Issue #102 / PR #135)";

  var HUMAN_PRODUCTS_20261014 = Object.freeze({
    // A1: bebida, sem caixa de comida, sem kit proprio.
    "coca cola 350ml - un": { id:"A1", category:"bebida" },
    "fanta guarana zero 350ml - un": { id:"A1", category:"bebida" },
    "blue moon long neck - un": { id:"A1", category:"bebida" },
    // A4: Missoshiro em isopor; nao renderizar recipiente na comanda.
    // "missoshiru" ja era grafia alternativa do MESMO item na lista 650.
    "missoshiro": { id:"A4", category:"isopor", container:"isopor" },
    "missoshiru": { id:"A4", category:"isopor", container:"isopor" },
    // A5: combinado de 1 pessoa, caixa 750, Kit p/1.
    "salmao/atum 1 pessoa": { id:"A5", category:"combinado", box:"750", people:1 },
    // A6: isopor, sem Kit Sobremesa, sem numero de potes inferido.
    "mochi individual": { id:"A6", category:"isopor", container:"isopor", dessert:true, dessert_kit:false },
    // A7: caixa 1.500 selada + Kit Quente.
    "fishkatsu kids": { id:"A7", category:"prato_quente", box:"1.500", hot_main:true },
    // A8 e A9: caixa 450. O registro so viu 1 unidade; 2+ fica UNKNOWN.
    "tata chocolate": { id:"A8", category:"sobremesa", box:"450", max_qty:1, dessert:true, dessert_kit:true },
    "choux cream": { id:"A9", category:"sobremesa", box:"450", max_qty:1, dessert:true, dessert_kit:false },
    // A10: nenhum recipiente, sem kit. Rota de producao NAO confirmada.
    "cookie tres chocolates": { id:"A10", category:"sem_recipiente", container:"nenhuma", dessert:true, dessert_kit:false },
    // D1: 1 Letra B = 1 caixa 750; 2 = 2; 3 = 3. 4+ nao comprovado.
    "letra b - comb exec sushi + sashimi": { id:"D1", category:"combinado", box:"750", max_qty:3 }
  });

  // Respostas do Cesar em 15/12/2026 as perguntas abertas pelo commit ae4c951:
  //   1. Letra A segue a regra do Executivo: caixa 750 + Kit p/1 por unidade.
  //      (So caixa e kit. As sacolas de casos com Executivo NAO se estendem.)
  //   2. "Carpaccio de Salmao Trufado" (cardapio) e o CARPACCIO DE SALMAO do
  //      Teknisa; "Mochi" (cardapio) e o MOCHI INDIVIDUAL. Herdam A2 e A6.
  var HUMAN_20261215_SOURCE = "Cesar, chat de 15/12/2026: respostas as perguntas do commit ae4c951 (Letra A = Executivo; Carpaccio de Salmao = Trufado; Mochi = Mochi Individual)";
  var HUMAN_PRODUCTS_20261215 = Object.freeze({
    "letra a - comb exec sushi": { id:"Q1-20261215", category:"combinado", box:"750", executive:true, source:HUMAN_20261215_SOURCE, date:"15/12/2026" },
    "mochi": { id:"A6", category:"isopor", container:"isopor", dessert:true, dessert_kit:false, source:HUMAN_20261215_SOURCE, date:"14/10/2026 + equivalencia de 15/12/2026" }
  });

  // Confirmacoes do Cesar em 26/11/2026, na medicao de caixas e sacolas do
  // laboratorio V124 do Itaim (overlay "frios confirmados"). Nome EXATO.
  // As medidas e o simulador de encaixe desse dia NAO entram aqui como FACT:
  // contra os 19 casos de sacola que o Cesar decidiu, o simulador sozinho
  // acerta 8 (14 com latas fora da conta) e erra sempre para sacola maior.
  // Ver delviery-os docs/comandas/V718_*.md.
  var HUMAN_20261126_SOURCE = "Cesar, 26/11/2026: medicao de caixas e sacolas no laboratorio V124 do Itaim (checkpoints de 26/11)";
  var HUMAN_BOX_650_20261126 = ["ebi spicy", "shitake", "shimeji", "gohan"];
  var HUMAN_HOT_1500_20261126 = ["grelhados de frutos do mar"];
  // Pares de caixas confirmados em 26/11 (a sacola inteira: nada a mais).
  var HUMAN_BOX_PAIRS_20261126 = {
    "450:frio+750:frio": { size:"M", separation:false, rule:"PAIR_450_750_COLD_M" },
    "450:frio+650:quente": { size:"M", separation:true, rule:"PAIR_450_COLD_650_HOT_M" }
  };

  // Respostas do Cesar em 18/12/2026.
  var HUMAN_20261218_SOURCE = "Cesar, chat de 18/12/2026: caixa 750 sozinha = Sacola M; Carpaccio de Salmao sozinho = Kit Simples; Tuna Shisso sozinho = Kit Simples; Mochi e Tata Chocolate viajam frios; Missoshiro nunca vai junto de outros pratos";
  var HUMAN_COLD_TRAVEL_20261218 = ["mochi individual", "mochi", "tata chocolate"];
  // "Sozinho" = a unica linha da comanda, 1 unidade. 2+ continua UNKNOWN.
  var HUMAN_SOLO_SIMPLE_KIT_20261218 = ["carpaccio de salmao", "carpaccio de salmao trufado", "tuna shisso tartar", "tuna shiso tartar"];
  // 06/11 + 18/12: Missoshiro tem sacola P propria, sem kit, nunca com outro prato.
  var MISSOSHIRO_NAMES = ["missoshiro", "missoshiru"];

  // A2: CARPACCIO DE SALMAO — ate 3 unidades na MESMA 750. O nome do cardapio
  // entrou em 15/12/2026, quando o Cesar confirmou que e o mesmo produto.
  // Carpaccio de Polvo Espanhol NAO entra: segue 1 caixa por unidade.
  var CARPACCIO_SHARED_750_20261014 = { "carpaccio de salmao": 3, "carpaccio de salmao trufado": 3 };
  // A3: tartares na 650 selada. O Cesar disse "mesma embalagem com 2 ou 3",
  // mas o registro marca a distribuicao como VERIFY: so 1 unidade vira FACT.
  var TARTAR_650_VERIFY_20261014 = ["tartar de atum spicy", "tuna shisso tartar"];

  var SODA_350_RE = /^(?:coca cola|coca-cola|fanta|sprite|guarana)\b.*\b350\s*ml\b/;
  var ONE = [1, 1];
  function L(name, qty) { return { name:name, qty:qty || ONE }; }
  var EXEC_SALMAO = "comb exec sushi salmao";
  var KIDS = "combinado kids";
  var LETRA_A = "letra a - comb exec sushi";
  var LETRA_B = "letra b - comb exec sushi + sashimi";

  var HUMAN_COMPOSITIONS_20261014 = [
    { id:"B1", lines:[L(EXEC_SALMAO)], bags:["M"] },
    { id:"B2", lines:[L(EXEC_SALMAO), { re:SODA_350_RE, qty:[1, 2] }], bags:["M"] },
    { id:"B3", lines:[L(EXEC_SALMAO), { re:SODA_350_RE, qty:ONE }, L("tata chocolate")], bags:["M"] },
    { id:"B4", lines:[L(KIDS), L("coca cola zero 350ml - un")], bags:["M"] },
    { id:"B5", lines:[L(KIDS), L("temaki de salmao"), L("sprite 350ml - un")], bags:["M"] },
    { id:"B6", lines:[L(KIDS), L("batera de salmao"), L("hot roll")], bags:["M"] },
    { id:"B7", lines:[L(EXEC_SALMAO), L("hot roll")], bags:["M"] },
    { id:"B8", lines:[L("comb sushi especial 1 p"), { cats:["sashimi", "dupla_dyo"], qty:ONE }], bags:["M"] },
    { id:"B9", lines:[{ cats:["temaki"], qty:ONE }, { re:/^(?:hossomaki|hosomaki|uramaki)\b/, qty:ONE }], bags:["M"] },
    { id:"B10", lines:[L(LETRA_B)], bags:["M"] },
    { id:"B11", lines:[L(LETRA_B), L("mochi individual", [2, 2])], bags:["M"] },
    { id:"B12", lines:[L(LETRA_A), L("missoshiro")], bags:["M", "P"] },
    { id:"B13", lines:[L("tuna shisso tartar"), L("shimeji"), L("coca cola zero 350ml - un"), L("gengibre porcao")], bags:["P", "P"] },
    { id:"B15", lines:[L("cookie tres chocolates")], bags:["P"] },
    { id:"D2", lines:[L(LETRA_B), L("ebi spicy")], bags:["G"], internal_separation:true },
    { id:"D3", lines:[L("temaki de salmao"), L("yakisoba misto")], bags:["G", "P"], internal_separation:true },
    { id:"D4", lines:[L("shitake"), L("shimeji"), L("ebi spicy")], bags:["P"] },
    { id:"D5", lines:[L("fishkatsu kids"), L("mochi individual"), L("choux cream"), L("tata chocolate"), L("cookie tres chocolates")], bags:["G", "P"] },
    { id:"C1", lines:[L(KIDS), L("coca cola zero 350ml - un")], kits:[{ kit:"Kit Kids", quantidade:1 }] },
    { id:"C2", lines:[L(KIDS), L("batera de salmao"), L("hot roll")], kits:[{ kit:"Kit Kids", quantidade:1 }, { kit:"Kit Simples", quantidade:1 }] },
    { id:"C3", lines:[L(EXEC_SALMAO), L("hot roll")], kits:[{ kit:"Kit p/1", quantidade:1 }] },
    { id:"C4", lines:[L("comb sushi especial 1 p"), { cats:["dupla_dyo"], qty:ONE }], kits:[{ kit:"Kit p/1", quantidade:1 }] },
    { id:"C11", lines:[L(LETRA_B), L("mochi individual", [0, 2])], kits:[{ kit:"Kit p/1", quantidade:1 }] },
    { id:"C12", lines:[L(LETRA_A), L("missoshiro")], kits:[{ kit:"Kit p/1", quantidade:1 }] }
  ];

  // C5–C10: misturas frias avulsas julgadas em 14/10/2026 (contagem por familia,
  // na mesma semantica de MIXED_COLD_FACTS de 22/09/2026).
  var MIXED_COLD_FACTS_20261014 = {
    "temaki:1|sashimi:2": { id:"C5", kits:[{ kit:"Kit Simples", quantidade:1 }] },
    "sashimi:1|dupla:1|enrolado:1": { id:"C6", kits:[{ kit:"Kit p/1", quantidade:1 }] },
    "dupla:3|enrolado:1": { id:"C7", kits:[{ kit:"Kit p/1", quantidade:1 }] },
    "dupla:3|enrolado:2": { id:"C8", kits:[{ kit:"Kit p/1", quantidade:1 }] },
    "sashimi:3|enrolado:1": { id:"C9", kits:[{ kit:"Kit p/1", quantidade:1 }] },
    "sashimi:4|dupla:3": { id:"C10", kits:[{ kit:"Kit p/1", quantidade:1 }] }
  };

  function humanProduct(name) {
    return HUMAN_PRODUCTS_20261014[name] || HUMAN_PRODUCTS_20261215[name] || null;
  }

  function humanProductCategory20261014(name) {
    var h = humanProduct(name);
    if (!h) return null;
    var why = "Regra humana " + (h.date || "14/10/2026") + " (" + h.id + ").";
    var out = { category:h.category, status:FACT, why:why, ledger_id:h.id, source:h.source || HUMAN_20261014_SOURCE };
    if (h.executive) out.executive = true;
    if (h.container) out.container = h.container;
    if (h.box) { out.box = h.box; out.per_unit = true; }
    if (h.max_qty) {
      out.max_qty = h.max_qty;
      out.max_qty_why = "Registro humano 14/10/2026 (" + h.id + ") so comprova ate " + h.max_qty + " unidade(s); acima disso nao ha regra.";
    }
    if (h.people) out.people = h.people;
    if (h.hot_main) out.hot_main = true;
    if (h.dessert) { out.dessert = true; out.dessert_kit = h.dessert_kit; }
    return out;
  }

  function lineAccepts20261014(line, entry) {
    if (line.name) return entry.name === line.name;
    if (line.re) return line.re.test(entry.name);
    if (line.cats) return line.cats.indexOf(entry.category) >= 0;
    return false;
  }

  // Casa a comanda INTEIRA contra os casos do registro. Cada linha da comanda
  // precisa cair em exatamente uma linha do caso, e cada linha do caso precisa
  // somar uma quantidade dentro da faixa. Qualquer sobra = sem caso.
  function matchHumanComposition20261014(items, field) {
    var entries = (items || []).map(function (entry) {
      var p = entry.product || entry;
      return {
        name:normalize(p.nome || p.name),
        qty:Math.max(1, Number(entry.quantity || entry.qty || 1)),
        category:(categoryOf(p) || {}).category
      };
    }).filter(function (e) { return e.name; });
    if (!entries.length) return null;
    for (var c = 0; c < HUMAN_COMPOSITIONS_20261014.length; c += 1) {
      var hc = HUMAN_COMPOSITIONS_20261014[c];
      if (!hc[field]) continue;
      var totals = hc.lines.map(function () { return 0; });
      var fits = entries.every(function (e) {
        for (var i = 0; i < hc.lines.length; i += 1) {
          if (lineAccepts20261014(hc.lines[i], e)) { totals[i] += e.qty; return true; }
        }
        return false;
      });
      if (fits && hc.lines.every(function (line, i) { return totals[i] >= line.qty[0] && totals[i] <= line.qty[1]; })) {
        return hc;
      }
    }
    return null;
  }

  function humanBagVerdict20261014(items) {
    var hc = matchHumanComposition20261014(items, "bags");
    if (!hc) return null;
    return {
      size:hc.bags.join("+"), sizes:hc.bags.slice(), status:FACT,
      exact_bag_count:hc.bags.length,
      internal_separation_required:hc.internal_separation === true,
      ledger_id:hc.id,
      why:"Composicao exata respondida pelo Cesar em 14/10/2026 (" + hc.id + "): "
        + hc.bags.length + " sacola(s) " + hc.bags.join(" + ") + ". Nao vale para pedidos parecidos.",
      source:HUMAN_20261014_SOURCE
    };
  }

  var DIVERGENCIAS = [
    {
      id: "SUPERSEDED-PMG-BOX",
      tema: "P/M/G usados historicamente como caixa interna",
      decisao: "SUPERSEDED pela correção humana de 2026-09-10. Caixa é numérica; P/M/G é sacola.",
      status: "RESOLVED_BY_HUMAN_AUTHORITY"
    },
    {
      id: "DIV-CARPACCIO-750",
      tema: "Carpaccio de salmão em 750 fixa",
      fonte: "PACKAGING-V0 declara Carpaccio de salmão 750; cardápio atual contém Carpaccio de Salmão Trufado e Carpaccio de Polvo Espanhol.",
      decisao: "RESOLVIDO pela autoridade humana do César em 2026-09-13: \"Carpaccio sempre na 750, nunca entra em caixas maiores, assim como o batera.\" Vale para os dois carpaccios publicados — a regra foi dada para o item, sem qualificar sabor.",
      status: "RESOLVED_BY_HUMAN_AUTHORITY"
    }
  ];

  function normalize(value) {
    return String(value == null ? "" : value)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/\s+/g, " ").trim();
  }

  function listed(name, list) {
    return list.indexOf(name) >= 0;
  }

  function isExecutiveComboName(value) {
    var n = normalize(value);
    return /^comb(?:inado)?\s+exec(?:utivo)?\b/.test(n)
      || /^combinado\s+executivo\b/.test(n);
  }

  function isComboName(value) {
    var n = normalize(value);
    return /^comb(?:inado)?\b/.test(n);
  }

  function comboPeopleDeclared(value) {
    var n = normalize(value);
    if (/\b2\s*(?:p|pessoas?)\b/.test(n)) return 2;
    if (/\b1\s*(?:p|pessoas?)\b/.test(n)) return 1;
    return 0;
  }

  function categoryOf(product) {
    var name = normalize(product && (product.nome || product.name));
    var family = normalize(product && product.classification && product.classification.family);
    var station = normalize(product && product.classification && product.classification.station);
    if (!name) return { category: null, status: UNKNOWN, why: "produto sem nome" };

    var human20261014 = humanProductCategory20261014(name);
    if (human20261014) return human20261014;

    if (/^batera\b/.test(name)) return { category: "caixa_fixa", fixed: "batera", status: FACT, why: "Baterá usa caixa 750 fixa." };
    if (name === "tirashi") return { category: "caixa_fixa", fixed: "tirashi", status: FACT, why: "Tirashi usa caixa 1.000 fixa." };
    // Antes das regras de familia/praca de proposito: o carpaccio mora na praca
    // `duplas`, e sem esta linha ele cairia na matriz numerica das duplas — que e
    // exatamente a caixa maior que a regra proibe.
    if (/^carpaccio\b/.test(name)) {
      var carpaccio = { category: "caixa_fixa", fixed: "carpaccio", status: FACT, why: "Carpaccio usa caixa 750 fixa." };
      if (CARPACCIO_SHARED_750_20261014[name]) {
        carpaccio.max_per_box = CARPACCIO_SHARED_750_20261014[name];
        carpaccio.ledger_id = "A2";
        carpaccio.why = "Carpaccio de Salmao: ate " + carpaccio.max_per_box + " unidades na mesma caixa 750 (registro humano 14/10/2026, A2"
          + (name === "carpaccio de salmao" ? "" : "; equivalencia com o nome do cardapio confirmada em 15/12/2026") + ").";
      }
      return carpaccio;
    }
    if (isExecutiveComboName(name)) return { category: "combinado", executive: true, status: FACT, why: "Combinado Executivo é produto fechado com regra humana própria." };
    if (isComboName(name)) return { category: "combinado", status: FACT, why: "Combinado é produto fechado; COMB é alias operacional do Retail." };
    if (/^sashimi\b/.test(name)) return { category: "sashimi", status: FACT, why: "Sashimi é categoria própria." };
    if (/^temaki\b/.test(name)) return { category: "temaki", status: FACT, why: "Temaki é categoria própria." };
    if (/^(uramaki|hossomaki|hosomaki|hot roll)\b/.test(name)) return { category: "enrolado", status: FACT, why: "Uramaki, Hossomaki/Hosomaki e Hot Roll são Enrolados." };
    if (/^(sushi|dyo)\b/.test(name)) return { category: "dupla_dyo", status: FACT, why: "Duplas de sushi e Dyo usam a matriz numérica de Duplas/Dyo." };
    if (listed(name, HUMAN_BOX_650_20261126)) {
      return { category: "selada_650", box: "650", per_unit: true, status: FACT, ledger_id: "26/11",
        why: "Caixa 650 selada confirmada pelo Cesar em 26/11/2026.", source: HUMAN_20261126_SOURCE };
    }
    if (listed(name, HUMAN_HOT_1500_20261126)) {
      return { category: "prato_quente", box: "1.500", per_unit: true, hot_main: true, status: FACT, ledger_id: "26/11",
        why: "Caixa 1.500 quente confirmada pelo Cesar em 26/11/2026.", source: HUMAN_20261126_SOURCE };
    }
    // Regra específica do item vence a regra genérica de praça/família.
    if (listed(name, SELADA_650)) {
      var selada = { category: "selada_650", box: "650", per_unit: true, status: FACT, why: "Item com regra explícita de caixa 650 selada." };
      if (listed(name, TARTAR_650_VERIFY_20261014)) {
        selada.max_qty = 1;
        selada.max_qty_why = "Registro humano 14/10/2026 (A3): 2 ou 3 tartares vao na mesma 650, mas a distribuicao fisica esta em VERIFY; so 1 unidade e FACT.";
      }
      return selada;
    }
    // Regra humana vigente de 26/09/2026: na Cozinha, PRATOS (não entradas) usam 1.500.
    if (family === "prato_quente" && station === "cozinha_quentes") return {
      category: "prato_quente", box: "1.500", per_unit: true, status: FACT,
      why: "Prato da Cozinha usa caixa 1.500 pela regra humana vigente de 26/09/2026."
    };
    // Fallback documental para aliases já provados.
    if (listed(name, QUENTE_1500) || /^yakis{1,2}oba\b/.test(name)) return { category: "prato_quente", box: "1.500", per_unit: true, status: FACT, why: "Prato quente documentado para caixa 1.500." };
    if (family === "nao_producao") return { category: "nao_producao", status: FACT, why: "Não é item de produção; não recebe caixa." };
    if (family === "bebida") return { category: "bebida", status: FACT, why: "Bebida segue regra de transporte, não matriz de caixa de sushi." };
    if (family === "sobremesa") return { category: "sobremesa", status: UNKNOWN, why: "A fonte não declara uma única caixa para todas as sobremesas." };
    if (station === "cozinha_quentes" && family === "entrada") return {
      category: "entrada_cozinha", status: UNKNOWN,
      why: "É entrada da Cozinha; entradas não herdam caixa 1.500 e este item não tem outra caixa explícita."
    };
    if (station === "cozinha_quentes") return {
      category: "cozinha_outro", status: UNKNOWN,
      why: "É item da Cozinha, mas não está classificado como prato nem possui caixa explícita."
    };
    return { category: null, status: UNKNOWN, why: "Nenhuma fonte autorizada declara a categoria de embalagem deste item." };
  }

  function tempOf(product) {
    // 18/12/2026: Mochi e Tata Chocolate viajam frios, mesmo impressos na Cozinha.
    if (listed(normalize(product && (product.nome || product.name)), HUMAN_COLD_TRAVEL_20261218)) return "frio";
    var station = normalize(product && product.classification && product.classification.station);
    if (station === "cozinha_quentes") return "quente";
    var family = normalize(product && product.classification && product.classification.family);
    if (family === "bebida" || family === "nao_producao") return "neutro";
    // Confirmação humana 27/09/2026: combinado fechado é FRIO para transporte.
    // Este fallback já produz esse resultado para combinados; o comentário fixa a semântica.
    return "frio";
  }

  function bandBox(category, count) {
    var rule = RULES[category];
    if (!rule || count <= 0) return null;
    var chosen = null;
    for (var i = 0; i < rule.bands.length; i += 1) {
      if (count >= rule.bands[i][0]) chosen = rule.bands[i][1];
    }
    return chosen;
  }

  function mixedBandBox(counts) {
    var active = Object.keys(counts || {}).filter(function (k) { return Number(counts[k] || 0) > 0; });
    if (!active.length) return { box:null, status:UNKNOWN, load:null, why:"grupo misto vazio" };
    var candidates = ["240", "450", "750"];
    for (var i = 0; i < candidates.length; i += 1) {
      var box = candidates[i];
      var caps = MIXED_CAPACITY[box] || {};
      var load = 0;
      var supported = true;
      for (var j = 0; j < active.length; j += 1) {
        var cat = active[j];
        var cap = Number(caps[cat] || 0);
        if (!cap) { supported = false; break; }
        load += Number(counts[cat] || 0) / cap;
      }
      if (supported && load <= 1 + 1e-9) {
        return {
          box:box,
          status:"DERIVED_FROM_PROVEN_CAPACITIES",
          load:load,
          why:"Menor caixa suficiente para a ocupação combinada da mesma praça."
        };
      }
    }
    var allHave1500 = active.every(function (cat) {
      var rule = RULES[cat];
      return Boolean(rule && rule.bands && rule.bands.some(function (band) { return String(band[1]) === "1.500"; }));
    });
    return allHave1500
      ? { box:"1.500", status:"DERIVED_FROM_PROVEN_CAPACITIES", load:null,
          why:"Nenhuma caixa menor comporta o grupo misto; todas as famílias possuem tier 1.500 vigente." }
      : { box:null, status:UNKNOWN, load:null,
          why:"Não há capacidade comum documentada suficiente para este grupo misto." };
  }

  function comboBox(name) {
    var n = normalize(name);
    var human = humanProduct(n);
    if (human && human.category === "combinado") return { box: human.box, status: FACT, max_qty: human.max_qty || null, ledger_id: human.id };
    if (isExecutiveComboName(n)) return { box: "750", status: FACT };
    if (!isComboName(n)) return null;
    if (/kids/.test(n)) return { box: "750", status: FACT };
    var people = comboPeopleDeclared(n);
    if (people === 2) {
      if (/sashimi/.test(n)) return { box: "1.500", status: FACT };
      return { box: "1.600", status: FACT };
    }
    if (people === 1) return { box: "750", status: FACT };
    return { box: null, status: UNKNOWN };
  }

  // ── TAMANHO DA SACOLA ─────────────────────────────────────────────────────
  // A REGRA EXISTIA E ESTE MOTOR DIZIA QUE NAO.
  // `size_status` ficou UNKNOWN ate 13/09/2026, e em 13/09 eu cheguei a pedir ao
  // Cesar "uma frase" sobre o que decide P, M e G. Ele respondeu que a regra ja
  // estava escrita — e estava, em PACKAGING_RULES_CURRENT_2026-09-10.md, na raiz
  // deste mesmo repositorio, secao "Sacolas — P / M / G". Erro de leitura meu,
  // nao ausencia de fonte.
  //
  // Transcricao da fonte, para ninguem precisar abrir o arquivo:
  //   P — ate 4 caixas 450; ate 3 caixas 650 seladas; cervejas e saques 300 ml
  //       podem ir nela quando separados ou com frios, se ficar seguro.
  //   M — ate 4 caixas 650 seladas; Tirashi em 1.000 quando nao estiver em
  //       composicao fria maior; Carpaccio 750.
  //   G — ate 4 caixas 1.500; ate 4 caixas 1.600; caixa 1.500 quente usa sacola
  //       grande.
  //
  // O que a fonte NAO resolve continua UNKNOWN, e ela mesma manda: "quando o
  // pedido nao prova volume/estabilidade, o sistema deve manter essa parte como
  // UNKNOWN em vez de chutar".
  // Política humana 27/09/2026: entre tamanhos comprovadamente suficientes,
  // usar SEMPRE a menor sacola que der (P < M < G). Sem capacidade provada,
  // permanece UNKNOWN; a regra não autoriza "subir para G por segurança".
  function boxSignature(caixas) {
    return caixas.map(function (c) { return c.n + ":" + c.temp; }).sort().join("+");
  }

  function bagSizeVerdict(groups) {
    // Registro 14/10/2026: isopor e item sem recipiente ocupam a sacola, mas
    // nenhuma fonte diz quanto. So as composicoes exatas do registro decidem.
    var semCapacidade = (groups || []).filter(function (g) { return g.container; });
    if (semCapacidade.length) {
      return { size: null, status: UNKNOWN,
        why: "Isopor ou item sem recipiente (" + semCapacidade.map(function (g) {
          return (g.products || []).map(function (p) { return p.name; }).join(", ");
        }).join("; ") + ") nao tem capacidade de sacola provada fora das composicoes exatas de 14/10/2026." };
    }
    var caixas = [];
    (groups || []).forEach(function (g) {
      var n = Number(String(g.box == null ? "" : g.box).replace(/[^\d]/g, ""));
      // O grupo pode conter vários itens dentro de UMA caixa. Para sacola,
      // conta caixa física (g.boxes), não quantidade de itens (g.count).
      if (n) for (var i = 0; i < Math.max(1, Number(g.boxes || 1)); i += 1) caixas.push({ n: n, temp: g.temp });
    });
    if (!caixas.length) {
      return { size: null, status: UNKNOWN, why: "Sem caixa provada, o tamanho da sacola nao se decide." };
    }
    var conta = function (n) { return caixas.filter(function (c) { return c.n === n; }).length; };
    var maior = Math.max.apply(null, caixas.map(function (c) { return c.n; }));
    var temQuenteGrande = caixas.some(function (c) { return c.n >= 1500 && c.temp === "quente"; });

    // G primeiro: a caixa grande manda, e quente de 1.500 manda sozinha.
    if (temQuenteGrande) {
      return { size: "G", status: FACT, why: "Caixa 1.500 quente usa sacola grande." };
    }
    if (maior >= 1500) {
      var grandes = caixas.filter(function (c) { return c.n >= 1500; }).length;
      if (grandes <= 4) {
        return { size: "G", status: FACT,
          why: "Sacola G leva ate 4 caixas de 1.500 ou 1.600. Aqui sao " + grandes + "." };
      }
      return { size: null, status: UNKNOWN,
        why: grandes + " caixas grandes passam do que a fonte declara para uma sacola G (ate 4). O volume real decide." };
    }
    if (maior >= 1000) {
      return { size: "M", status: FACT,
        why: "Tirashi em 1.000 vai na sacola M quando nao esta em composicao fria maior." };
    }
    if (maior === 750) {
      var onlyCarpaccio750 = (groups || []).length > 0 && (groups || []).every(function (g) {
        if (String(g.box) !== "750") return true;
        return g.category === "caixa_fixa" && (g.products || []).every(function (p) {
          return /^carpaccio\b/.test(normalize(p.name || ""));
        });
      });
      if (onlyCarpaccio750) {
        return { size: "M", status: FACT, why: "Carpaccio 750 usa sacola M pela regra específica." };
      }
      if (caixas.length === 1) {
        return { size: "M", status: FACT, why: "Caixa 750 sozinha vai sempre na Sacola M (Cesar, 18/12/2026).", source: HUMAN_20261218_SOURCE };
      }
      var pair26 = HUMAN_BOX_PAIRS_20261126[boxSignature(caixas)];
      if (pair26 && !pair26.separation) {
        return { size: pair26.size, status: FACT, why: "Par de caixas confirmado pelo Cesar em 26/11/2026: 450 + 750 frias = Sacola M.", source: HUMAN_20261126_SOURCE };
      }
      return { size: null, status: UNKNOWN,
        why: "Caixa 750 genérica não tem tamanho P/M/G provado. Apenas o Carpaccio 750 possui regra específica para M." };
    }
    if (maior === 650) {
      var seladas = conta(650);
      if (seladas <= 3) {
        return { size: "P", status: FACT,
          why: "Sacola P leva ate 3 caixas 650 seladas. Aqui sao " + seladas + "." };
      }
      if (seladas <= 4) {
        return { size: "M", status: FACT,
          why: "Sacola M leva ate 4 caixas 650 seladas. Aqui sao " + seladas + "." };
      }
      return { size: null, status: UNKNOWN,
        why: seladas + " caixas 650 passam do que a fonte declara (ate 4 na M). O volume real decide." };
    }
    if (maior <= 450) {
      var pequenas = caixas.length;
      if (pequenas <= 4) {
        return { size: "P", status: FACT,
          why: "Sacola P leva ate 4 caixas 450. Aqui sao " + pequenas + "." };
      }
      return { size: null, status: UNKNOWN,
        why: pequenas + " caixas 450 passam do que a fonte declara para a P (ate 4). O volume real decide." };
    }
    return { size: null, status: UNKNOWN, why: "Combinacao de caixas que a fonte nao cobre." };
  }

  function exactHumanExternalBagVerdict(groups) {
    // FACT humano 07/10/2026, iFood 7491:
    // 1 COMB SUSHI ESPECIAL 1 P isolado na caixa 750 recebe uma sacola M.
    // Nao generalizar a outros combinados, quantidades ou caixas 750.
    var exact7491 = (groups || []).length === 1 && (groups || []).some(function (g) {
      var products = g.products || [];
      return g.category === "combinado" && g.kind === "combinado"
        && String(g.box) === "750" && Number(g.boxes) === 1
        && products.length === 1
        && Number(products[0].quantity) === 1
        && normalize(products[0].name || "") === "comb sushi especial 1 p";
    });
    if (exact7491) {
      return {
        size:"M", status:FACT, exact_bag_count:1,
        internal_separation_required:false,
        why:"Pedido iFood 7491 confirmado por Cesar em 07/10/2026: 1 COMB SUSHI ESPECIAL 1 P em uma caixa 750 recebe uma Sacola M.",
        source:"content-source/human-current/operational_truth_2026-10-07_order_7491_cesar.md"
      };
    }
    // FACT humano geral 07/10/2026: combinado 1P sozinho em caixa 750 -> 1 Sacola M.
    // Kids, extras, outros tamanhos e quantidades nao herdam esta regra.
    var soloOnePerson750 = (groups || []).length === 1 && (groups || []).some(function (g) {
      var products = g.products || [];
      if (g.kind !== "combinado" || g.category !== "combinado"
          || String(g.box) !== "750" || Number(g.boxes) !== 1
          || Number(g.count) !== 1 || products.length !== 1
          || Number(products[0].quantity) !== 1) return false;
      var name = normalize(products[0].name || "");
      var humanCombo = HUMAN_PRODUCTS_20261014[name];
      var isCombo = isComboName(name) || Boolean(humanCombo && humanCombo.category === "combinado" && humanCombo.people === 1);
      return isCombo && comboPeopleDeclared(name) === 1
        && !/\bkids?\b/.test(name);
    });
    if (soloOnePerson750) {
      return {
        size:"M", status:FACT, exact_bag_count:1,
        internal_separation_required:false,
        why:"Regra humana geral de 07/10/2026: combinado de 1 pessoa sozinho em uma caixa 750 usa 1 Sacola M, exceto Kids.",
        source:"content-source/human-current/operational_truth_2026-10-07_solo_1p_750_bag_cesar.md"
      };
    }
    // FACT humano iFood 1161 em 07/10/2026: Uramaki de Salmao Especial
    // + Temaki de Barriga de Salmao (um de cada), 1 caixa interna 750 = 1 Sacola M.
    // Nao generalizar para outros sabores, quantidades ou caixas 750.
    var exact1161 = (groups || []).length === 1 && (groups || []).some(function (g) {
      if (g.kind !== "faixa" || g.category !== "mixed" || String(g.box) !== "750"
          || Number(g.boxes) !== 1 || Number(g.count) !== 2
          || Number(g.categories && g.categories.enrolado) !== 1
          || Number(g.categories && g.categories.temaki) !== 1
          || (g.products || []).length !== 2) return false;
      var products = (g.products || []).map(function (p) {
        return {name:normalize(p.name || ""), quantity:Number(p.quantity || 0)};
      });
      return products.every(function (p) { return p.quantity === 1; })
        && products.map(function (p) { return p.name; }).sort().join("|")
           === "temaki de barriga de salmao|uramaki de salmao especial";
    });
    if (exact1161) {
      return {
        size:"M", status:FACT, exact_bag_count:1,
        internal_separation_required:false,
        why:"Pedido iFood 1161 confirmado por Cesar em 07/10/2026: Uramaki de Salmao Especial + Temaki de Barriga de Salmao em 1 caixa 750 usam 1 Sacola M.",
        source:"content-source/human-current/operational_truth_2026-10-07_order_1161_cesar.md"
      };
    }
    // FACT humano do pedido iFood 6407 (07/10/2026).
    // Uma caixa 750 de COMB SUSHI + SASHIMI ESPECIAL 1 P
    // e uma porcao de gengibre sem caixa: exatamente 1 Sacola M.
    // Nao generalizar a outras caixas 750 ou a adicionais.
    var exact6407 = (groups || []).length === 2
      && (groups || []).every(function (g) { return (g.products || []).length === 1; })
      && (groups || []).some(function (g) {
        var p = (g.products || [])[0] || {};
        return g.category === "combinado" && String(g.box) === "750"
          && Number(g.boxes) === 1 && Number(p.quantity) === 1
          && normalize(p.name || "") === "comb sushi + sashimi especial 1 p";
      })
      && (groups || []).some(function (g) {
        var p = (g.products || [])[0] || {};
        return g.category === "nao_producao" && Number(g.boxes) === 0
          && Number(p.quantity) === 1 && normalize(p.name || "") === "gengibre porcao";
      });
    if (exact6407) {
      return {
        size:"M", status:FACT, exact_bag_count:1,
        internal_separation_required:false,
        why:"Pedido iFood 6407 confirmado em 07/10/2026: 1 COMB SUSHI + SASHIMI ESPECIAL 1 P em caixa 750 + 1 porcao de gengibre usam 1 Sacola M.",
        source:"content-source/human-current/operational_truth_2026-10-07_order_6407_cesar.md"
      };
    }
    var profile = { kids750:0, edamame650:0, nasu650:0, unagui240:0, executive750:0, temaki450:0, sashimi240:0, ebiten750:0, cocaZero350:0, otherBoxes:0 };
    (groups || []).forEach(function (g) {
      var box = String(g.box == null ? "" : g.box).replace(/[^\d]/g, "");
      var boxes = Math.max(0, Number(g.boxes || 0));
      var names = (g.products || []).map(function (p) {
        return { name:normalize(p.name || ""), quantity:Math.max(1, Number(p.quantity || 1)) };
      });
      if (box === "750" && names.length === 1 && names[0].name === "combinado kids") {
        profile.kids750 += boxes;
        return;
      }
      if (box === "650" && names.length === 1 && names[0].name === "edamame") {
        profile.edamame650 += boxes;
        return;
      }
      if (box === "650" && names.length === 1 && names[0].name === "nasu no misso") {
        profile.nasu650 += boxes;
        return;
      }
      if (box === "240" && names.length === 1 && names[0].name === "sushi de unagui") {
        profile.unagui240 += boxes;
        return;
      }
      if (box === "450" && names.length === 1 && /^temaki\b/.test(names[0].name)) {
        profile.temaki450 += boxes;
        return;
      }
      if (box === "240" && names.length === 1 && /^sashimi\b/.test(names[0].name)) {
        profile.sashimi240 += boxes;
        return;
      }
      if (box === "750" && names.length === 1 && isExecutiveComboName(names[0].name)) {
        profile.executive750 += boxes;
        return;
      }
      if (box === "750" && names.length === 1 && names[0].name === "uramaki ebiten") {
        profile.ebiten750 += boxes;
        return;
      }
      if (g.category === "bebida" && names.length === 1
          && /^coca cola zero 350ml(?: - un)?$/.test(names[0].name)) {
        profile.cocaZero350 += names[0].quantity;
        return;
      }
      profile.otherBoxes += boxes || 1;
    });

    if (profile.kids750 === 3 && profile.edamame650 === 1 && profile.nasu650 === 1
        && profile.unagui240 === 1 && profile.otherBoxes === 0) {
      return {
        size:"G", status:FACT, exact_bag_count:1,
        internal_separation_required:true,
        why:"Caso humano confirmado em 05/10/2026: 3 caixas 750 Kids + 2 caixas 650 seladas + 1 caixa 240 cabem em 1 Sacola G, com quente e frio segregados internamente e montagem conferida por encaixe/medição.",
        source:"content-source/human-current/operational_truth_2026-10-05_cesar.md"
      };
    }
    if (profile.executive750 === 2 && profile.ebiten750 === 1 && profile.cocaZero350 === 2
        && profile.otherBoxes === 0) {
      return {
        size:"M", status:FACT, exact_bag_count:1,
        internal_separation_required:false,
        why:"Caso humano confirmado em 05/10/2026 para o pedido iFood 8332: 2 Combinados Executivos em 750 + 2 Uramaki Ebiten agrupados em 1 caixa 750 + 2 Coca-Cola Zero 350 ml usam 1 Sacola M.",
        source:"content-source/human-current/operational_truth_2026-10-05_cesar.md"
      };
    }
    if (profile.executive750 === 1 && profile.temaki450 === 1
        && profile.kids750 === 0 && profile.edamame650 === 0 && profile.nasu650 === 0
        && profile.unagui240 === 0 && profile.sashimi240 === 0 && profile.ebiten750 === 0
        && profile.cocaZero350 === 0 && profile.otherBoxes === 0) {
      return {
        size:"M", status:FACT, exact_bag_count:1,
        internal_separation_required:false,
        why:"Caso humano confirmado em 07/10/2026: 1 Combinado Executivo em 750 + 1 Temaki em 450 usam 1 Sacola M.",
        source:"content-source/human-current/operational_truth_2026-10-07_cesar.md"
      };
    }
    if (profile.executive750 === 1 && profile.sashimi240 === 1
        && profile.kids750 === 0 && profile.edamame650 === 0 && profile.nasu650 === 0
        && profile.unagui240 === 0 && profile.temaki450 === 0 && profile.ebiten750 === 0
        && profile.cocaZero350 === 0 && profile.otherBoxes === 0) {
      return {
        size:"M", status:FACT, exact_bag_count:1,
        internal_separation_required:false,
        why:"Caso humano confirmado em 07/10/2026: 1 Combinado Executivo em 750 + 1 Sashimi em 240 usam 1 Sacola M.",
        source:"content-source/human-current/operational_truth_2026-10-07_cesar.md"
      };
    }
    if (profile.executive750 === 1 && profile.nasu650 === 1
        && profile.kids750 === 0 && profile.edamame650 === 0 && profile.unagui240 === 0
        && profile.temaki450 === 0 && profile.sashimi240 === 0 && profile.ebiten750 === 0
        && profile.cocaZero350 === 0 && profile.otherBoxes === 0) {
      return {
        size:"G", status:FACT, exact_bag_count:1,
        internal_separation_required:true,
        why:"Caso humano confirmado em 07/10/2026: 1 Combinado Executivo em 750 + 1 Nasu no Misso em 650 usam 1 Sacola G; a M nao deixa espaco suficiente para preservar a separacao interna quente/frio.",
        source:"content-source/human-current/operational_truth_2026-10-07_cesar.md"
      };
    }
    return null;
  }

  function isMissoshiroGroup(g) {
    return (g.products || []).length > 0 && (g.products || []).every(function (p) {
      return listed(normalize(p.name || ""), MISSOSHIRO_NAMES);
    });
  }

  // 06/11/2026 + 18/12/2026: Missoshiro vai numa Sacola P so dele, sem kit, e
  // nunca divide sacola com outro prato ("e muito quente, pode derramar").
  // 1 Missoshiro: as sacolas do resto do pedido + 1 P. Quantos Missoshiros
  // cabem numa P ninguem disse: 2+ deixa a contagem UNKNOWN.
  function bagVerdictWithMissoshiro(groups) {
    var miso = (groups || []).filter(isMissoshiroGroup);
    var rest = (groups || []).filter(function (g) { return !isMissoshiroGroup(g); });
    var qty = miso.reduce(function (n, g) {
      return n + (g.products || []).reduce(function (m, p) { return m + Math.max(1, Number(p.quantity || 1)); }, 0);
    }, 0);
    var misoWhy = "Missoshiro: Sacola P propria, sem kit, nunca junto de outro prato (Cesar, 06/11 e 18/12/2026).";
    var restHasFood = rest.some(function (g) { return g.category !== "bebida" && g.category !== "nao_producao"; });
    if (qty !== 1) {
      // Sem dividir de novo: o grupo do Missoshiro fica na conta e a sacola sai UNKNOWN.
      var unk = bagVerdict(groups, null, true);
      unk.size = null; unk.size_status = UNKNOWN; unk.exact_bag_count = null; unk.exact_bag_count_status = UNKNOWN;
      unk.bag_sizes = null;
      unk.why = qty + " Missoshiros: cada pedido de Missoshiro tem Sacola P propria, mas ninguem disse quantos cabem numa P.";
      unk.size_why = unk.why;
      return unk;
    }
    if (!restHasFood) {
      return {
        minimum: 1, status: "PROVEN_OPERATIONAL_DOCUMENT", claim_ids: ["BAG-001"], size_system: "P/M/G",
        size: "P", size_status: FACT, size_why: misoWhy, size_source: HUMAN_20261218_SOURCE,
        group_sizes: [{ group: "missoshiro", size: "P", status: FACT, why: misoWhy }],
        exact_bag_count: rest.length ? null : 1, bag_sizes: ["P"], ledger_id: "06/11+18/12",
        exact_bag_count_status: rest.length ? UNKNOWN : FACT,
        internal_separation_required: false, internal_separation_status: null,
        measurement_required_for_external_count: false,
        why: rest.length ? misoWhy + " A bebida do pedido nao tem lugar declarado." : misoWhy,
        causes: ["missoshiro em sacola P propria"]
      };
    }
    var r = bagVerdict(rest, null);
    var restSizes = r.bag_sizes && r.bag_sizes.length === r.exact_bag_count ? r.bag_sizes.slice()
      : (r.exact_bag_count === 1 && r.size ? [r.size] : null);
    if (r.size_status !== FACT || r.exact_bag_count_status !== FACT || !restSizes) {
      r.size = null; r.size_status = UNKNOWN; r.exact_bag_count = null; r.exact_bag_count_status = UNKNOWN;
      r.bag_sizes = null;
      r.why = "Missoshiro vai numa Sacola P a parte; o resto do pedido ainda nao tem sacola provada: " + (r.size_why || r.why);
      r.size_why = r.why;
      return r;
    }
    var sizes = restSizes.concat(["P"]);
    r.size = sizes.join("+");
    r.bag_sizes = sizes;
    r.exact_bag_count = sizes.length;
    r.minimum = Math.max(r.minimum || 1, sizes.length);
    r.size_why = (r.size_why || "") + " + " + misoWhy;
    r.why = r.size_why;
    r.size_source = (r.size_source || "") + " + " + HUMAN_20261218_SOURCE;
    r.group_sizes = (r.group_sizes || []).concat([{ group: "missoshiro", size: "P", status: FACT, why: misoWhy }]);
    r.causes = (r.causes || []).concat(["missoshiro em sacola P propria"]);
    return r;
  }

  function hotColdPairVerdict20261126(groups) {
    var caixas = [];
    var ok = (groups || []).every(function (g) {
      if (g.category === "bebida" || g.category === "nao_producao") return true;
      if (g.container || g.status === UNKNOWN || g.complement_status === UNKNOWN) return false;
      var n = Number(String(g.box == null ? "" : g.box).replace(/[^\d]/g, ""));
      if (!n || !Number(g.boxes)) return false;
      for (var i = 0; i < Number(g.boxes); i += 1) caixas.push({ n: n, temp: g.temp });
      return true;
    });
    if (!ok || caixas.length !== 2) return null;
    var pair = HUMAN_BOX_PAIRS_20261126[boxSignature(caixas)];
    if (!pair || !pair.separation) return null;
    return {
      size: pair.size, status: FACT, exact_bag_count: 1, internal_separation_required: true,
      why: "Par confirmado pelo Cesar em 26/11/2026: 1 caixa 450 fria + 1 caixa 650 quente = 1 Sacola M, com separacao por dentro.",
      source: HUMAN_20261126_SOURCE
    };
  }

  function bagVerdict(groups, exactHuman20261014, semDividirMissoshiro) {
    if (!exactHuman20261014 && !semDividirMissoshiro && (groups || []).some(isMissoshiroGroup)) return bagVerdictWithMissoshiro(groups);
    var quente = groups.some(function (g) { return g.temp === "quente"; });
    var frio = groups.some(function (g) { return g.temp === "frio"; });
    var cannedDrinks = 0;
    var large720 = 0;
    var drinkQty = 0;
    var hasNonDrink = groups.some(function (g) { return g.category !== "bebida"; });
    (groups || []).forEach(function (g) {
      if (g.category !== "bebida") return;
      (g.products || []).forEach(function (p) {
        var n = normalize(p.name || "");
        var q = Math.max(1, Number(p.quantity || 1));
        drinkQty += q;
        if (/\blata\b|aluminum can/.test(n)) cannedDrinks += q;
        if (/\b(?:vinho|saque)\b/.test(n) && /\b720\s*ml\b/.test(n)) large720 += q;
      });
    });

    // Temperatura define segregacao interna, nao quantidade automatica de sacolas externas.
    // A quantidade externa depende do encaixe/capacidade/estabilidade medidos.
    var exactHumanBag = exactHuman20261014 || exactHumanExternalBagVerdict(groups) || hotColdPairVerdict20261126(groups);
    var otherThanCans = hasNonDrink || (drinkQty - cannedDrinks) > 0;
    var otherThanLarge720 = hasNonDrink || (drinkQty - large720) > 0;
    var separatesCans = cannedDrinks >= 6 && otherThanCans;
    var separatesLarge720 = large720 > 0 && otherThanLarge720;
    var baseFoodBags = hasNonDrink ? 1 : 0;
    var beverageGroups = 0;
    if (hasNonDrink) {
      if (cannedDrinks >= 6) beverageGroups += 1;
      if (large720 > 0) beverageGroups += 1;
    } else if (drinkQty > 0) {
      beverageGroups = (large720 > 0 && drinkQty > large720) ? 2 : 1;
    }
    var minimum = Math.max(1, baseFoodBags + beverageGroups);
    var causes = [];
    if (quente && frio) causes.push("segregacao interna quente/frio");
    if (separatesCans) causes.push("6 ou mais latas em grupo externo separado");
    if (separatesLarge720) causes.push("vinho/saque 720 ml em grupo externo separado");

    var tamanho = exactHumanBag || bagSizeVerdict(groups);
    var claimIds = quente && frio ? ["BAG-003"] : ["BAG-001", "BAG-002"];
    if (cannedDrinks >= 6 && claimIds.indexOf("BAG-009") < 0) claimIds.push("BAG-009");

    var groupSizes = [];
    if (hasNonDrink) {
      groupSizes.push({
        group:"food",
        size:tamanho.size,
        status:tamanho.status,
        why:tamanho.why
      });
    }
    if (cannedDrinks >= 6) {
      groupSizes.push({
        group:"beverage_cans_6_plus",
        size:null,
        status:UNKNOWN,
        separate_required:separatesCans,
        why:"A fonte exige grupo externo separado quando houver restante do pedido, mas nao define capacidade maxima de latas por sacola."
      });
    }
    if (large720 > 0) {
      groupSizes.push({
        group:"beverage_wine_or_sake_720ml",
        size:"G",
        status:FACT,
        separate_required:separatesLarge720,
        why:"Vinho/saque 720 ml exige Sacola G; com outro grupo, vai separado."
      });
    }

    var genericHotColdNeedsMeasurement = quente && frio && !exactHumanBag;
    var exactUnknown = cannedDrinks >= 6 || large720 > 1 || genericHotColdNeedsMeasurement;
    var explanation = exactHumanBag
      ? exactHumanBag.why
      : (quente && frio
          ? "Quente e frio precisam ficar segregados internamente. A temperatura, sozinha, nao cria outra sacola externa; medir encaixe e estabilidade para decidir 1 ou mais sacolas."
          : (causes.length ? "Aplicar os grupos externos especificos: " + causes.join(" + ") + "." : "Sem gatilho de separacao externa provado so pela comanda."));

    return {
      minimum: minimum,
      status: "PROVEN_OPERATIONAL_DOCUMENT",
      claim_ids: claimIds,
      size_system: "P/M/G",
      size: tamanho.size,
      size_status: tamanho.status,
      size_why: tamanho.why,
      size_source: exactHumanBag ? exactHumanBag.source : "PACKAGING_RULES_CURRENT_2026-09-10.md · Sacolas — P / M / G",
      group_sizes: groupSizes,
      exact_bag_count: exactHumanBag ? (exactHumanBag.exact_bag_count || 1) : (exactUnknown ? null : minimum),
      bag_sizes: exactHumanBag && exactHumanBag.sizes ? exactHumanBag.sizes.slice() : null,
      ledger_id: exactHumanBag && exactHumanBag.ledger_id ? exactHumanBag.ledger_id : null,
      exact_bag_count_status: exactHumanBag ? FACT : (exactUnknown ? UNKNOWN : FACT),
      internal_separation_required: Boolean(quente && frio),
      internal_separation_status: quente && frio ? FACT : null,
      measurement_required_for_external_count: Boolean(genericHotColdNeedsMeasurement),
      why: explanation,
      causes: causes
    };
  }

  // ── QUANTOS KITS, E QUAIS ─────────────────────────────────────────────────
  // Fonte humana vigente: Cesar · 22/09/2026.
  //
  // Regra operacional: kit nao e uma tabela universal de pecas.
  // Ele cobre duas necessidades ao mesmo tempo:
  //   1) quantas pessoas o pedido provavelmente alimenta;
  //   2) quanto shoyu a comida provavelmente exige.
  // Garrafinha = 50 ml; sache = 8 ml.
  // O motor usa FACT apenas nos limites julgados pelo Cesar. Fora deles,
  // generalizacoes ficam INFERENCE/UNKNOWN — nunca viram verdade por conveniencia.
  var KIT_SOURCE = "content-source/human-current/kits_2026-09-22_cesar.md";

  function mergeKits(list) {
    var order = ["Kit Kids", "Kit Quente", "Kit Sobremesa", "Kit Simples", "Kit p/1", "Kit p/2"];
    var map = {};
    (list || []).forEach(function (item) {
      if (!item || !item.kit || !item.quantidade) return;
      map[item.kit] = (map[item.kit] || 0) + Number(item.quantidade);
    });
    return order.filter(function (name) { return map[name]; })
      .map(function (name) { return { kit:name, quantidade:map[name] }; });
  }

  function kitsForPeople(people) {
    var out = [];
    var n = Math.max(0, Number(people) || 0);
    while (n >= 2) { out.push({ kit:"Kit p/2", quantidade:1 }); n -= 2; }
    if (n === 1) out.push({ kit:"Kit p/1", quantidade:1 });
    return out;
  }

  function coldKind(product) {
    var cat = categoryOf(product);
    var name = normalize(product && (product.nome || product.name));
    if (cat && cat.category === "temaki") return "temaki";
    if (cat && cat.category === "sashimi") return "sashimi";
    if (cat && cat.category === "enrolado") return "enrolado";
    if ((cat && cat.category === "dupla_dyo") || /\bdupla\b/.test(name)) return "dupla";
    return null;
  }

  function standaloneColdKit(kind, count) {
    var n = Math.max(0, Number(count) || 0);
    if (!n) return null;
    if (kind === "temaki") {
      if (n === 1) return [{ kit:"Kit Simples", quantidade:1 }];
      if (n <= 3) return [{ kit:"Kit p/1", quantidade:1 }];
      if (n <= 5) return [{ kit:"Kit p/2", quantidade:1 }];
    }
    if (kind === "sashimi") {
      if (n <= 2) return [{ kit:"Kit Simples", quantidade:1 }];
      if (n <= 4) return [{ kit:"Kit p/1", quantidade:1 }];
      if (n === 5) return [{ kit:"Kit p/2", quantidade:1 }];
    }
    if (kind === "dupla") {
      if (n <= 3) return [{ kit:"Kit Simples", quantidade:1 }];
      if (n <= 5) return [{ kit:"Kit p/1", quantidade:1 }];
    }
    if (kind === "enrolado") {
      if (n === 1) return [{ kit:"Kit Simples", quantidade:1 }];
      if (n === 2) return [{ kit:"Kit p/1", quantidade:1 }];
      if (n <= 4) return [{ kit:"Kit p/2", quantidade:1 }];
    }
    return null;
  }

  function coldSignature(counts) {
    return ["temaki","sashimi","dupla","enrolado"]
      .filter(function (k) { return counts[k] > 0; })
      .map(function (k) { return k + ":" + counts[k]; }).join("|");
  }

  var MIXED_COLD_FACTS = {
    "temaki:1|dupla:1": [{ kit:"Kit p/1", quantidade:1 }],
    "temaki:1|sashimi:1|dupla:1": [{ kit:"Kit p/1", quantidade:1 }],
    "temaki:1|enrolado:1": [{ kit:"Kit p/1", quantidade:1 }],
    "sashimi:1|enrolado:1": [{ kit:"Kit p/1", quantidade:1 }],
    "temaki:2|sashimi:1": [{ kit:"Kit p/1", quantidade:1 }],
    "temaki:2|sashimi:1|dupla:1": [{ kit:"Kit p/1", quantidade:1 }],
    "temaki:2|enrolado:2": [{ kit:"Kit p/2", quantidade:1 }],
    "sashimi:2|enrolado:2": [{ kit:"Kit p/2", quantidade:1 }]
  };

  function coldOnlyVerdict(counts) {
    var active = ["temaki","sashimi","dupla","enrolado"].filter(function (k) { return counts[k] > 0; });
    if (!active.length) return null;
    if (active.length === 1) {
      var direct = standaloneColdKit(active[0], counts[active[0]]);
      if (direct) return { kits:direct, status:FACT, why:"Faixa humana vigente da familia " + active[0] + "." };
      return { kits:[], status:UNKNOWN, why:"Quantidade de " + active[0] + " acima dos limites julgados pela fonte humana atual." };
    }
    var sig = coldSignature(counts);
    if (MIXED_COLD_FACTS_20261014[sig]) {
      var h14 = MIXED_COLD_FACTS_20261014[sig];
      return { kits:h14.kits, status:FACT, ledger_id:h14.id, source:HUMAN_20261014_SOURCE,
        why:"Mistura fria julgada diretamente pelo Cesar em 14/10/2026 (" + h14.id + ")." };
    }
    if (MIXED_COLD_FACTS[sig]) {
      return { kits:MIXED_COLD_FACTS[sig], status:FACT, why:"Combinacao fria julgada diretamente pelo Cesar em 22/09/2026." };
    }
    return { kits:[], status:UNKNOWN, why:"Mistura fria ainda nao julgada pela fonte humana atual: " + sig + "." };
  }

  function hotKitCount(mains, starters) {
    var main = Math.max(0, Number(mains) || 0);
    var starter = Math.max(0, Number(starters) || 0);
    return Math.max(main, Math.ceil((main + starter) / 2));
  }

  function kitVerdict(items) {
    var entries = (items || []).map(function (entry) {
      var product = entry.product || entry;
      return { product:product, quantity:Math.max(1, Number(entry.quantity || entry.qty || 1)) };
    }).filter(function (entry) { return normalize(entry.product.nome || entry.product.name); });

    if (!entries.length) return { kits:[], status:UNKNOWN, why:"Comanda sem item legivel." };

    var exactKit20261014 = matchHumanComposition20261014(entries, "kits");
    if (exactKit20261014) {
      return {
        kits:exactKit20261014.kits.map(function (k) { return { kit:k.kit, quantidade:k.quantidade }; }),
        status:FACT, ledger_id:exactKit20261014.id,
        why:"Composicao exata respondida pelo Cesar em 14/10/2026 (" + exactKit20261014.id + "). Nao vale para pedidos parecidos.",
        source:HUMAN_20261014_SOURCE
      };
    }

    // 18/12/2026: Carpaccio de Salmao sozinho e Tuna Shisso sozinho = Kit Simples.
    if (entries.length === 1 && entries[0].quantity === 1
        && listed(normalize(entries[0].product.nome || entries[0].product.name), HUMAN_SOLO_SIMPLE_KIT_20261218)) {
      return { kits:[{ kit:"Kit Simples", quantidade:1 }], status:FACT, ledger_id:"18/12",
        why:"Resposta do Cesar em 18/12/2026: " + (entries[0].product.nome || entries[0].product.name) + " sozinho leva Kit Simples. 2 unidades ou outro item junto nao herdam.",
        source:HUMAN_20261218_SOURCE };
    }
    // 06/11/2026: Missoshiro nao recebe kit nenhum.
    if (entries.every(function (e) { return listed(normalize(e.product.nome || e.product.name), MISSOSHIRO_NAMES); })) {
      return { kits:[], status:FACT, ledger_id:"06/11",
        why:"Missoshiro nao recebe Kit Quente nem Kit p/1 (Cesar, 06/11/2026).",
        source:"delviery-os docs/comandas/REGRAS_HUMANAS_CONFERENCIA_MISSOHIRO_COMBINADO_P1_20261106.md" };
    }

    var counts = { temaki:0, sashimi:0, dupla:0, enrolado:0 };
    var combos1 = 0;
    var combos2 = 0;
    var executiveCombos = 0;
    var kids = 0;
    var hotMains = 0;
    var hotStarters = 0;
    var desserts = 0;
    var dessertSeen = 0;
    var beverages = 0;
    var yakisobaMains = 0;
    var undeclaredCombos = 0;
    var unaccounted = [];
    var evidence = [];
    var names = [];
    var totalQty = entries.reduce(function (sum, entry) { return sum + entry.quantity; }, 0);

    entries.forEach(function (entry) {
      var p = entry.product;
      var qty = entry.quantity;
      var name = normalize(p.nome || p.name);
      var cls = p.classification || {};
      var family = normalize(cls.family);
      var station = normalize(cls.station);
      var cat = categoryOf(p);
      names.push({ name:name, qty:qty });

      if (cat && cat.category === "combinado" && /kids/.test(name)) {
        kids += qty;
        evidence.push((p.nome || p.name) + " -> Kids x" + qty);
        return;
      }
      if (cat && cat.category === "combinado" && (isExecutiveComboName(name) || cat.executive)) {
        executiveCombos += qty;
        evidence.push((p.nome || p.name) + " -> Executivo x" + qty + " (Kit p/1 por unidade)");
        return;
      }
      if (cat && cat.category === "combinado") {
        var declaredPeople = comboPeopleDeclared(name);
        if (declaredPeople === 2) combos2 += qty;
        else if (declaredPeople === 1) combos1 += qty;
        else {
          undeclaredCombos += qty;
          evidence.push((p.nome || p.name) + " -> combinado sem pessoas declaradas");
        }
        return;
      }

      if (family === "sobremesa" || (cat && cat.dessert)) {
        dessertSeen += qty;
        var needsDessertKit = cat && typeof cat.dessert_kit === "boolean"
          ? cat.dessert_kit
          : !/\b(?:mochi|choux|cookie)\b/.test(name);
        if (needsDessertKit) desserts += qty;
        return;
      }
      if (family === "bebida" || (cat && cat.category === "bebida")) { beverages += qty; return; }
      if (family === "nao_producao") return;

      // Missoshiro (A4, isopor, quente): sem esta linha a estacao Cozinha o
      // contaria como entrada quente e inventaria um Kit Quente. Em 06/11/2026
      // o Cesar disse que ele nao recebe kit: nao soma nada ao resto do pedido.
      if (listed(name, MISSOSHIRO_NAMES)) {
        evidence.push((p.nome || p.name) + " -> sem kit (06/11)");
        return;
      }
      if (cat && cat.category === "isopor" && !cat.dessert) {
        unaccounted.push((p.nome || p.name) + " x" + qty);
        return;
      }

      var ck = coldKind(p);
      if (ck) {
        counts[ck] += qty;
        evidence.push((p.nome || p.name) + " -> " + ck + " x" + qty);
        return;
      }

      if (station === "cozinha_quentes" || (cat && cat.hot_main)) {
        if (family === "prato_quente" || (cat && cat.hot_main)) {
          hotMains += qty;
          if (/yakis{1,2}oba/.test(name)) yakisobaMains += qty;
        } else {
          hotStarters += qty;
        }
        evidence.push((p.nome || p.name) + " -> quente x" + qty);
        return;
      }
      // Item que nenhuma regra de kit conta. Antes de 14/12/2026 ele sumia
      // em silencio e o kit do resto do pedido saia FACT como se ele nao
      // existisse (ex.: Batera + Temaki -> Kit Simples).
      unaccounted.push((p.nome || p.name) + " x" + qty);
    });

    var extras = [];
    if (kids) extras.push({ kit:"Kit Kids", quantidade:kids });
    if (executiveCombos) extras.push({ kit:"Kit p/1", quantidade:executiveCombos });
    if (desserts) extras.push({ kit:"Kit Sobremesa", quantidade:desserts });

    var coldTotal = counts.temaki + counts.sashimi + counts.dupla + counts.enrolado;
    var comboPeople = combos1 + (combos2 * 2);
    // FACT humano 07/10/2026, pedido real iFood 2937:
    // 1 Uramaki de Salmao Especial + 1 Hot Roll + 1 Sushi de Salmao = 1 Kit p/1.
    // Somente a composicao exata; nao generalizar para outras misturas ou quantidades.
    if (names.length === 3 && totalQty === 3
        && names.every(function (item) { return item.qty === 1; })
        && names.map(function (item) { return item.name; }).sort().join("|")
           === "hot roll|sushi de salmao|uramaki de salmao especial") {
      return {
        kits:[{kit:"Kit p/1",quantidade:1}], status:FACT,
        why:"Pedido iFood 2937 julgado diretamente pelo Cesar em 07/10/2026: 1 Kit p/1 para esta composicao exata.",
        source:"content-source/human-current/operational_truth_2026-10-07_order_2937_cesar.md",
        evidence:evidence
      };
    }

    if (undeclaredCombos || unaccounted.length) {
      return {
        kits:mergeKits(extras), status:UNKNOWN,
        why:"Ha item que a regra de kits nao sabe contar ("
          + (undeclaredCombos ? "combinado sem pessoas declaradas" : "")
          + (undeclaredCombos && unaccounted.length ? "; " : "")
          + unaccounted.join(", ") + "); o kit do resto do pedido nao pode virar FACT ignorando-o.",
        evidence:evidence, source:KIT_SOURCE
      };
    }

    // FACT: sobremesa pura usa Kit Sobremesa somente quando precisa de colher.
    if (dessertSeen === totalQty) {
      return {
        kits:mergeKits(extras), status:FACT,
        why:desserts ? "Uma unidade de Kit Sobremesa por sobremesa que precisa de colher." : "Mochi, Choux e cookies nao usam Kit Sobremesa.",
        source:KIT_SOURCE
      };
    }

    // FACT: pedido so de bebida nao recebe kit de comida; canudo e tratado na camada de bebida.
    if (beverages === totalQty) {
      return { kits:[], status:FACT, why:"Pedido so de bebidas nao recebe kit de comida; aplicar a regra de canudo.", source:KIT_SOURCE };
    }

    // FACT humano 05/10/2026: todo Combinado Executivo recebe 1 Kit p/1 por unidade.
    // O pedido real iFood 8332 confirmou 2 Executivos + 2 Uramaki Ebiten + 2 Coca Zero
    // sem kit adicional para os avulsos, preservando 2 x Kit p/1.
    if (executiveCombos === 2 && counts.enrolado === 2 && beverages === 2
        && counts.temaki === 0 && counts.sashimi === 0 && counts.dupla === 0
        && hotMains === 0 && hotStarters === 0 && kids === 0 && comboPeople === 0
        && dessertSeen === 0 && totalQty === 6) {
      return {
        kits:mergeKits(extras), status:FACT,
        why:"Pedido iFood 8332: 2 Combinados Executivos recebem 2 Kit p/1; Uramaki Ebiten e bebidas nao criam kit adicional neste caso humano confirmado.",
        source:"content-source/human-current/operational_truth_2026-10-05_cesar.md",
        evidence:evidence
      };
    }

    if (executiveCombos && coldTotal === 0 && !hotMains && !hotStarters && !kids && !comboPeople) {
      return {
        kits:mergeKits(extras), status:FACT,
        why:"Cada Combinado Executivo recebe 1 Kit p/1 pela regra humana de 05/10/2026.",
        source:"content-source/human-current/operational_truth_2026-10-05_cesar.md",
        evidence:evidence
      };
    }

    if (executiveCombos === 1 && counts.temaki === 1 && counts.sashimi === 0
        && counts.dupla === 0 && counts.enrolado === 0 && hotMains === 0 && hotStarters === 0
        && kids === 0 && comboPeople === 0 && dessertSeen === 0 && beverages === 0
        && totalQty === 2) {
      return {
        kits:mergeKits(extras), status:FACT,
        why:"Caso humano confirmado em 07/10/2026: 1 Combinado Executivo + 1 Temaki usa 1 Kit p/1 total.",
        source:"content-source/human-current/operational_truth_2026-10-07_cesar.md",
        evidence:evidence
      };
    }

    if (executiveCombos === 1 && counts.sashimi === 1 && counts.temaki === 0
        && counts.dupla === 0 && counts.enrolado === 0 && hotMains === 0 && hotStarters === 0
        && kids === 0 && comboPeople === 0 && dessertSeen === 0 && beverages === 0
        && totalQty === 2) {
      return {
        kits:mergeKits(extras), status:FACT,
        why:"Caso humano confirmado em 07/10/2026: 1 Combinado Executivo + 1 Sashimi usa 1 Kit p/1 total.",
        source:"content-source/human-current/operational_truth_2026-10-07_cesar.md",
        evidence:evidence
      };
    }

    var nasuNoMissoQty = names.reduce(function (sum, item) {
      return sum + (item.name === "nasu no misso" ? item.qty : 0);
    }, 0);
    if (executiveCombos === 1 && nasuNoMissoQty === 1 && totalQty === 2) {
      return {
        kits:mergeKits(extras.concat([{kit:"Kit Quente",quantidade:1}])), status:FACT,
        why:"Caso humano confirmado em 07/10/2026: 1 Combinado Executivo + 1 Nasu no Misso usa 1 Kit p/1 + 1 Kit Quente.",
        source:"content-source/human-current/operational_truth_2026-10-07_cesar.md",
        evidence:evidence
      };
    }

    if (executiveCombos) {
      return {
        kits:mergeKits(extras), status:UNKNOWN,
        why:"Combinado Executivo conserva 1 Kit p/1 por unidade, mas esta mistura adicional ainda nao tem regra humana exata.",
        source:"content-source/human-current/operational_truth_2026-10-05_cesar.md",
        evidence:evidence
      };
    }

    // FACT: Kids puro conserva um Kit Kids por Kids.
    if (kids && kids === totalQty) {
      return { kits:mergeKits(extras), status:FACT, why:"Cada Kids recebe um Kit Kids.", source:KIT_SOURCE };
    }

    // FACT: combinado(s) sem avulsos frios seguem as pessoas declaradas.
    if (comboPeople && !coldTotal) {
      var base = kitsForPeople(comboPeople);
      if (hotMains || hotStarters) base.push({ kit:"Kit Quente", quantidade:hotKitCount(hotMains, hotStarters) });
      return {
        kits:mergeKits(extras.concat(base)), status:FACT,
        why:"Combinados cobrem as pessoas declaradas; quente adicional conserva sua propria cobertura.",
        principio:"Cobrir pessoas e shoyu com o menor conjunto de kits.",
        evidence:evidence, source:KIT_SOURCE
      };
    }

    // FACT: um unico combinado com avulsos julgados em 22/09/2026.
    if ((combos1 + combos2) === 1 && coldTotal) {
      var sig = coldSignature(counts);
      var comboKits = null;
      if (combos1 === 1) {
        if (sig === "temaki:1" || sig === "enrolado:1" || sig === "sashimi:1" || sig === "sashimi:2") comboKits = [{kit:"Kit p/1",quantidade:1}];
        else if (sig === "temaki:2") comboKits = [{kit:"Kit p/1",quantidade:1},{kit:"Kit Simples",quantidade:1}];
        else if (sig === "temaki:3" || sig === "enrolado:2") comboKits = [{kit:"Kit p/2",quantidade:1}];
      } else if (combos2 === 1) {
        if (sig === "temaki:1" || sig === "enrolado:1" || sig === "sashimi:1") comboKits = [{kit:"Kit p/2",quantidade:1}];
        else if (sig === "temaki:2") comboKits = [{kit:"Kit p/2",quantidade:1},{kit:"Kit Simples",quantidade:1}];
        else if (sig === "enrolado:2") comboKits = [{kit:"Kit p/2",quantidade:1},{kit:"Kit p/1",quantidade:1}];
        else if (sig === "sashimi:3") comboKits = [{kit:"Kit p/2",quantidade:1},{kit:"Kit Simples",quantidade:1}];
      }
      if (comboKits) {
        if (hotMains || hotStarters) comboKits.push({ kit:"Kit Quente", quantidade:hotKitCount(hotMains, hotStarters) });
        return {
          kits:mergeKits(extras.concat(comboKits)), status:FACT,
          why:"Combinado + avulsos aplicado pelos casos humanos julgados em 22/09/2026.",
          principio:"Cobrir pessoas e shoyu com o menor conjunto de kits.",
          evidence:evidence, source:KIT_SOURCE
        };
      }
      return { kits:mergeKits(extras), status:UNKNOWN, why:"Combinado + avulsos fora dos limites julgados: " + sig + ".", source:KIT_SOURCE };
    }

    // FACT: Kids + um temaki e absorvido pelo proprio Kids.
    if (kids === 1 && !comboPeople && !hotMains && !hotStarters
        && counts.temaki === 1 && counts.sashimi === 0 && counts.dupla === 0 && counts.enrolado === 0) {
      return { kits:mergeKits([{kit:"Kit Kids",quantidade:1}].concat(desserts ? [{kit:"Kit Sobremesa",quantidade:desserts}] : [])),
        status:FACT, why:"Kids + 1 temaki usa somente o Kit Kids.", source:KIT_SOURCE };
    }

    // FACT preservado de 24/08 e reiterado em 20/09:
    // Combinado Kids + Yakisoba + 1 dupla -> Kit Kids + Kit Quente.
    // A dupla e complemento do pedido e nao cria um terceiro kit.
    if (kids === 1 && !comboPeople && yakisobaMains === 1 && hotMains === 1 && hotStarters === 0
        && counts.dupla === 1 && counts.temaki === 0 && counts.sashimi === 0 && counts.enrolado === 0
        && dessertSeen === 0 && beverages === 0 && totalQty === 3) {
      return {
        kits:mergeKits(extras.concat([{kit:"Kit Quente",quantidade:1}])),
        status:FACT,
        why:"Combinado Kids + Yakisoba + 1 dupla usa Kit Kids + Kit Quente; a dupla e complemento e nao cria kit proprio.",
        source:"content-source/human-current/kits_2026-08-24_cesar.md + content-source/human-current/kits_2026-09-20_cesar.md",
        evidence:evidence
      };
    }

    // FACT humano 05/10/2026: combinação exata observada no replay real.
    // 3 Kids + 2 entradas quentes + 1 dupla -> 3 Kit Kids + 1 Kit Quente.
    if (kids === 3 && !comboPeople && hotMains === 0 && hotStarters === 2
        && counts.dupla === 1 && counts.temaki === 0 && counts.sashimi === 0 && counts.enrolado === 0
        && dessertSeen === 0 && beverages === 0 && totalQty === 6) {
      return {
        kits:mergeKits(extras.concat([{kit:"Kit Quente",quantidade:1}])),
        status:FACT,
        why:"3 Kids + 2 entradas quentes + 1 dupla usa 3 Kit Kids + 1 Kit Quente; a dupla não cria kit adicional.",
        source:"content-source/human-current/operational_truth_2026-10-05_cesar.md",
        evidence:evidence
      };
    }

    // FACT: misturas quente + frio julgadas. O padrao vale como FACT para
    // Yakisoba; outros pratos quentes equivalentes continuam INFERENCE ate
    // receberem julgamento humano direto.
    if (!comboPeople && !kids && hotMains === 1 && hotStarters === 0 && coldTotal) {
      var hs = coldSignature(counts);
      var hk = null;
      if (hs === "enrolado:1" || hs === "temaki:1" || hs === "temaki:2") hk = [{kit:"Kit p/1",quantidade:1}];
      else if (hs === "temaki:3" || hs === "enrolado:2" || hs === "sashimi:3") hk = [{kit:"Kit p/1",quantidade:1},{kit:"Kit Quente",quantidade:1}];
      else if (hs === "sashimi:2") hk = [{kit:"Kit Simples",quantidade:1},{kit:"Kit Quente",quantidade:1}];
      if (hk) {
        return {
          kits:mergeKits(extras.concat(hk)),
          status:yakisobaMains === 1 ? FACT : "INFERENCE_HUMAN_RULE_EXTENSION",
          why:yakisobaMains === 1
            ? "Mistura Yakisoba + frio julgada diretamente em 22/09/2026."
            : "Extensao da logica julgada de Yakisoba para outro prato quente; precisa de validacao humana se virar conteudo.",
          source:KIT_SOURCE, evidence:evidence
        };
      }
    }

    // FACT: Shimeji + um enrolado/uramaki -> p/1.
    var hasShimeji = names.some(function (x) { return /\bshimeji\b/.test(x.name); });
    if (!comboPeople && !kids && hasShimeji && hotStarters === 1
        && counts.enrolado === 1 && coldTotal === 1) {
      return { kits:mergeKits(extras.concat([{kit:"Kit p/1",quantidade:1}])), status:FACT,
        why:"Shimeji + 1 Uramaki usa Kit p/1 pela regra humana de 22/09/2026.", source:KIT_SOURCE };
    }

    // FACT: quente sem frio. A familia observada fecha pela cobertura:
    // max(pratos principais, ceil(total quente/2)).
    if (!comboPeople && !coldTotal && (hotMains || hotStarters)) {
      var q = hotKitCount(hotMains, hotStarters);
      return {
        kits:mergeKits(extras.concat([{kit:"Kit Quente",quantidade:q}])),
        status:FACT,
        why:"Cobertura quente vigente: cada prato principal precisa de cobertura e entradas podem compartilhar um kit a cada duas.",
        hot_main:hotMains, hot_starter:hotStarters, source:KIT_SOURCE
      };
    }

    // FACT: pedido apenas frio avulso dentro dos limites julgados.
    if (!comboPeople && !kids && !hotMains && !hotStarters && coldTotal) {
      var cv = coldOnlyVerdict(counts);
      return {
        kits:mergeKits(extras.concat(cv.kits)), status:cv.status, why:cv.why,
        principio:"Cobrir pessoas e shoyu com o menor conjunto de kits.",
        evidence:evidence, source:cv.source || KIT_SOURCE, ledger_id:cv.ledger_id || null
      };
    }

    // Kids + combinado e aditivo por pessoa.
    if (kids && comboPeople && !coldTotal) {
      var persons = kitsForPeople(comboPeople);
      if (hotMains || hotStarters) persons.push({kit:"Kit Quente",quantidade:hotKitCount(hotMains, hotStarters)});
      return { kits:mergeKits(extras.concat(persons)), status:FACT,
        why:"Kids permanece proprio e o combinado cobre suas pessoas declaradas.", source:KIT_SOURCE };
    }

    return {
      kits:mergeKits(extras), status:UNKNOWN,
      why:"Combinacao ainda nao coberta por um julgamento humano vigente; o motor nao chuta.",
      principio:"Pessoas + necessidade de shoyu; generalizacao nao vira FACT automaticamente.",
      evidence:evidence, source:KIT_SOURCE
    };
  }

  function TEMP_BY_CATEGORY(cat) {
    if (!cat || !cat.category) return null;
    if (cat.category === "caixa_fixa") return "frio";
    var def = CATEGORIES[cat.category];
    return def ? def.temp : null;
  }

  function packComanda(items) {
    var groups = [];
    var unknowns = [];
    var byKey = {};

    (items || []).forEach(function (entry) {
      var product = entry.product || entry;
      var qty = Math.max(1, Number(entry.quantity || entry.qty || 1));
      var cat = categoryOf(product);
      var station = (product.classification && product.classification.station) || null;
      var name = product.nome || product.name || "";

      if (cat.category === "caixa_fixa" && cat.max_per_box) {
        var fxs = FIXED_BOX[cat.fixed];
        var fitsOneBox = qty <= cat.max_per_box;
        groups.push({
          kind: "fixa", category: "caixa_fixa", label: CATEGORIES.caixa_fixa.label,
          station: station, products: [{ name: name, quantity: qty }], count: qty,
          boxes: fitsOneBox ? 1 : null, box: fxs.box, temp: tempOf(product),
          status: fitsOneBox ? FACT : UNKNOWN, source: HUMAN_20261014_SOURCE, ledger_id: cat.ledger_id,
          claim_ids: fxs.claim_ids,
          why: fitsOneBox
            ? name + ": " + qty + " unidade(s) na mesma caixa " + fxs.box + " (registro humano 14/10/2026, " + cat.ledger_id + ")."
            : name + ": " + qty + " unidades passam do limite comprovado (" + cat.max_per_box + " por caixa " + fxs.box + ")."
        });
        if (!fitsOneBox) unknowns.push({ item: name, motivo: "Registro humano 14/10/2026 (" + cat.ledger_id + ") so comprova ate " + cat.max_per_box + " unidades na mesma caixa " + fxs.box + "." });
        return;
      }

      if (cat.category === "caixa_fixa") {
        var fx = FIXED_BOX[cat.fixed];
        groups.push({
          kind: "fixa", category: "caixa_fixa", label: CATEGORIES.caixa_fixa.label,
          station: station, products: [{ name: name, quantity: qty }], count: qty,
          boxes: qty, box: fx.box, temp: tempOf(product), status: fx.status,
          source: fx.source, claim_ids: fx.claim_ids,
          why: name + " usa caixa " + fx.box + " fixa: " + qty + " item(ns) = " + qty + " caixa(s)."
        });
        return;
      }

      if (cat.category === "combinado") {
        var cb = comboBox(name);
        if (cb.status === FACT && cb.max_qty && qty > cb.max_qty) {
          groups.push({
            kind: "combinado", category: "combinado", label: CATEGORIES.combinado.label,
            station: station, products: [{ name: name, quantity: qty }], count: qty,
            boxes: null, box: cb.box, temp: tempOf(product), status: UNKNOWN,
            source: HUMAN_20261014_SOURCE, ledger_id: cb.ledger_id, claim_ids: ["COMBO-001"],
            why: name + ": o registro humano de 14/10/2026 (" + cb.ledger_id + ") comprova 1 caixa " + cb.box
              + " por unidade somente ate " + cb.max_qty + " unidades."
          });
          unknowns.push({ item: name, motivo: "quantidade " + qty + " acima do comprovado (" + cb.max_qty + ") no registro humano 14/10/2026" });
          return;
        }
        groups.push({
          kind: "combinado", category: "combinado", label: CATEGORIES.combinado.label,
          station: station, products: [{ name: name, quantity: qty }], count: qty,
          boxes: cb.status === FACT ? qty : null, box: cb.box, temp: tempOf(product),
          status: cb.status === FACT ? "PROVEN_OPERATIONAL_DOCUMENT" : UNKNOWN,
          source: "PACKAGING-V0", claim_ids: ["COMBO-001"],
          why: cb.status === FACT
            ? "Combinado é fechado: usa caixa " + cb.box + "; extras seguem a própria categoria."
            : "Combinado fechado, mas a fonte não declara a caixa deste combinado."
        });
        if (cb.status !== FACT) unknowns.push({ item: name, motivo: "caixa do combinado não declarada na fonte" });
        return;
      }

      if (cat.status === FACT && cat.container) {
        groups.push({
          kind: "sem_caixa", category: cat.category,
          label: (CATEGORIES[cat.category] || {}).label || cat.category,
          station: station,
          products: [{ name: name, quantity: qty }],
          count: qty, boxes: 0, box: null, container: cat.container,
          render_container_in_ticket: false,
          temp: tempOf(product),
          status: FACT, source: HUMAN_20261014_SOURCE, ledger_id: cat.ledger_id,
          claim_ids: [],
          why: cat.container === "isopor"
            ? name + " vai em isopor, nao em caixa numerica (registro humano 14/10/2026, " + cat.ledger_id + ")."
            : name + " nao usa recipiente de comida (registro humano 14/10/2026, " + cat.ledger_id + ")."
        });
        return;
      }

      if (cat.status === FACT && (cat.category === "bebida" || cat.category === "nao_producao")) {
        groups.push({
          kind: "sem_caixa", category: cat.category,
          label: (CATEGORIES[cat.category] || {}).label || cat.category,
          station: station,
          products: [{ name: name, quantity: qty }],
          count: qty, boxes: 0, box: null, temp: tempOf(product),
          status: "PROVEN_OPERATIONAL_DOCUMENT",
          source: "CLASSIFICATION_CURRENT",
          claim_ids: [],
          why: cat.why
        });
        return;
      }

      if (cat.status === FACT && cat.box && cat.max_qty && qty > cat.max_qty) {
        groups.push({
          kind: "desconhecida", category: cat.category, label: (CATEGORIES[cat.category] || {}).label || cat.category,
          station: station, products: [{ name: name, quantity: qty }], count: qty,
          boxes: null, box: null, temp: tempOf(product), status: UNKNOWN,
          source: cat.source || null, ledger_id: cat.ledger_id || null, claim_ids: [], why: cat.max_qty_why
        });
        unknowns.push({ item: name, motivo: cat.max_qty_why });
        return;
      }

      if (cat.status === FACT && cat.box) {
        groups.push({
          kind: "documentada", category: cat.category, label: (CATEGORIES[cat.category] || {}).label || cat.category,
          station: station, products: [{ name: name, quantity: qty }], count: qty,
          boxes: cat.per_unit ? qty : 1, box: cat.box, temp: tempOf(product),
          status: "PROVEN_OPERATIONAL_DOCUMENT", source: "PACKAGING-V0", claim_ids: [], why: cat.why
        });
        return;
      }

      if (cat.status === UNKNOWN || !RULES[cat.category]) {
        groups.push({
          kind: "desconhecida", category: cat.category,
          label: cat.category ? (CATEGORIES[cat.category] || {}).label || cat.category : "Sem categoria",
          station: station, products: [{ name: name, quantity: qty }], count: qty,
          boxes: null, box: null, temp: tempOf(product), status: UNKNOWN,
          source: null, claim_ids: [], why: cat.why
        });
        unknowns.push({ item: name, motivo: cat.why });
        return;
      }

      // Itens de faixa compatíveis agrupam por PRAÇA + temperatura primeiro.
      // A categoria mede capacidade, mas não deve criar uma caixa separada.
      var key = "faixa|" + (station || "sem_praca") + "|" + tempOf(product);
      if (!byKey[key]) {
        byKey[key] = {
          kind: "faixa", category: cat.category, label: CATEGORIES[cat.category].label,
          categories: {}, station: station, products: [], count: 0, boxes: 1, box: null,
          temp: tempOf(product), status: RULES[cat.category].status,
          source: RULES[cat.category].source, claim_ids: RULES[cat.category].claim_ids.slice(),
          why: "", complement_status: null
        };
        groups.push(byKey[key]);
      }
      var rangeGroup = byKey[key];
      rangeGroup.products.push({ name: name, quantity: qty, category: cat.category });
      rangeGroup.count += qty;
      rangeGroup.categories[cat.category] = (rangeGroup.categories[cat.category] || 0) + qty;
      var categoryNames = Object.keys(rangeGroup.categories);
      if (categoryNames.length > 1) {
        rangeGroup.category = "mixed";
        rangeGroup.label = "Grupo misto da praça";
        rangeGroup.status = "PROVEN_CURRENT_HUMAN_RULE_WITH_DERIVED_CAPACITY";
        rangeGroup.source = "HUMAN-CURRENT 2026-09-27 + matrizes de capacidade vigentes";
        rangeGroup.claim_ids = Array.from(new Set(categoryNames.flatMap(function (k) { return RULES[k]?.claim_ids || []; })));
      }
    });

    groups.forEach(function (group) {
      if (group.kind !== "faixa") return;
      var categoryNames = Object.keys(group.categories || {});
      if (categoryNames.length <= 1) {
        var singleCategory = categoryNames[0] || group.category;
        var rule = RULES[singleCategory];
        group.category = singleCategory;
        group.label = CATEGORIES[singleCategory].label;
        group.box = bandBox(singleCategory, group.count);
        var sabores = group.products.length;
        group.why = group.count + " " + (group.count === 1 ? "item" : "itens") + " da categoria " + group.label
          + (sabores > 1 ? " (" + sabores + " sabores)" : "") + " → caixa " + group.box + ". O sabor não muda a caixa.";
        if ((rule.complement_after && group.count > rule.complement_after)
            || (rule.complement_from && group.count >= rule.complement_from)) {
          group.complement_status = UNKNOWN;
          group.complement_note = rule.complement_note;
        }
        return;
      }

      var mixed = mixedBandBox(group.categories);
      group.box = mixed.box;
      group.status = mixed.status;
      group.why = Object.keys(group.categories).map(function (k) {
        return group.categories[k] + " " + CATEGORIES[k].label;
      }).join(" + ") + " na mesma praça → " + (mixed.box ? "caixa " + mixed.box : "caixa UNKNOWN")
        + ". " + mixed.why;

      // Preserva qualquer fronteira de complemento já existente na família.
      var complementNotes = [];
      categoryNames.forEach(function (k) {
        var rule = RULES[k];
        var q = Number(group.categories[k] || 0);
        if (!rule) return;
        if ((rule.complement_after && q > rule.complement_after)
            || (rule.complement_from && q >= rule.complement_from)) {
          complementNotes.push(rule.complement_note);
        }
      });
      if (complementNotes.length) {
        group.complement_status = UNKNOWN;
        group.complement_note = Array.from(new Set(complementNotes)).join(" ");
      }
      if (!mixed.box) {
        group.boxes = null;
        unknowns.push({ item: group.products.map(function (p) { return p.name; }).join(" + "),
          motivo: mixed.why });
      }
    });

    var boxesKnown = groups.filter(function (g) { return g.boxes !== null; })
      .reduce(function (sum, g) { return sum + Number(g.boxes || 0); }, 0);
    var totalItems = (items || []).reduce(function (sum, e) {
      return sum + Math.max(1, Number(e.quantity || e.qty || 1));
    }, 0);

    return {
      groups: groups,
      total_items: totalItems,
      total_boxes: boxesKnown,
      has_unknown: unknowns.length > 0 || groups.some(function (g) { return g.complement_status === UNKNOWN; }),
      unknowns: unknowns,
      bags: bagVerdict(groups, humanBagVerdict20261014(items)),
      divergencias: DIVERGENCIAS
    };
  }

  function patchQuestion(question, patch) {
    if (!question || !patch) return question;
    Object.keys(patch).forEach(function (key) { question[key] = patch[key]; });
    return question;
  }

  var QUESTION_PATCHES = {
    "KIT-Q012": {
      claim_ids: ["KIT-006"],
      prompt: "O Kit Sobremesa chegou com uma colher de sobremesa e um guardanapo. A montagem está completa?",
      options: ["Sim. São exatamente os dois componentes.", "Não. Falta um hashi.", "Não. Falta um sachê de shoyu.", "Não. Falta uma shoyuzara."],
      correct_index: 0,
      feedback_correct: "Certo. Kit Sobremesa é colher de sobremesa + guardanapo.",
      feedback_wrong: "O Kit Sobremesa fecha com dois componentes: 1 colher de sobremesa e 1 guardanapo.",
      difficulty: 1, mode: "kit_assembly", mode_label: "Montagem de kit", experience_tier: "observe"
    },
    "W4-4.1-02": {
      options: [
        "Sim, toda caixa 750 exige sacola M.",
        "Não. A caixa numérica organiza cada grupo; a sacola P/M/G transporta o conjunto.",
        "Sim, porque caixa e sacola medem o pedido inteiro do mesmo jeito.",
        "Não, porque caixa interna só existe para bebidas."
      ],
      correct_index: 1,
      feedback_correct: "São camadas diferentes: caixa é numérica; P/M/G é tamanho de sacola.",
      feedback_wrong: "São camadas diferentes. Caixa é numérica e P/M/G pertence à sacola. Resposta correta: a caixa organiza cada grupo; a sacola transporta o conjunto."
    },
    "W4-4.2-01": {
      prompt: "Para enrolados da mesma praça, qual é a matriz numérica vigente?",
      options: [
        "1=450; 2=750; 3 ou mais=1.500.",
        "1=240; 2–3=450; 4–5=750; 6+=1.500.",
        "Todo enrolado usa 750.",
        "1=450; 2=1.500; 3+=duas caixas obrigatoriamente."
      ],
      correct_index: 0,
      feedback_correct: "Enrolados da mesma praça: 1 usa 450, 2 usam 750 e 3 ou mais usam 1.500; falta de espaço físico pode exigir complemento.",
      feedback_wrong: "Enrolados da mesma praça usam caixas numéricas: 1=450; 2=750; 3+=1.500. P/M/G é sacola, não caixa."
    },
    "W4-4.2-02": {
      prompt: "Dois enrolados da mesma praça usam qual caixa?",
      options: ["450", "750", "1.500", "1.000"],
      correct_index: 1,
      feedback_correct: "Dois enrolados da mesma praça usam caixa 750.",
      feedback_wrong: "Dois enrolados da mesma praça usam caixa 750."
    },
    "W4-4.2-04": {
      prompt: "Há um enrolado em cada uma de duas praças. Como aplicar a regra de caixas?",
      options: [
        "Somar os dois e usar uma caixa 750.",
        "Usar uma caixa 1.500 para compensar as praças diferentes.",
        "Usar uma caixa 450 para cada praça.",
        "Escolher a caixa pela praça que terminar primeiro."
      ],
      correct_index: 2,
      feedback_correct: "As praças são calculadas separadamente: um enrolado em cada praça pede uma caixa 450 em cada grupo.",
      feedback_wrong: "Não some praças diferentes. Um enrolado em cada praça usa uma caixa 450 por grupo."
    },
    "W4-4.3-01": {
      prompt: "Qual é a matriz numérica vigente para duplas de sushi e Dyo?",
      options: [
        "1=240; 2–3=450; 4–5=750; 6 ou mais=1.500.",
        "1=450; 2=750; 3 ou mais=1.500.",
        "1–2=240; 3–4=450; 5+=750.",
        "Toda dupla usa 450."
      ],
      correct_index: 0,
      feedback_correct: "Duplas/Dyo: 1=240; 2–3=450; 4–5=750; 6+=1.500.",
      feedback_wrong: "A matriz correta é numérica: 1=240; 2–3=450; 4–5=750; 6+=1.500. P/M/G pertence às sacolas."
    },
    "W4-4.3-04": {
      prompt: "Duas duplas de niguiri da mesma praça usam qual caixa?",
      options: ["240", "450", "750", "1.500"],
      correct_index: 1,
      feedback_correct: "Duas duplas da mesma praça usam caixa 450.",
      feedback_wrong: "Duas duplas da mesma praça usam caixa 450."
    },
    "W4-4.3-08": {
      prompt: "Na mesma comanda há duas duplas de uma praça e dois enrolados de outra. Quais caixas usar?",
      options: [
        "450 para as duplas e 750 para os enrolados, em grupos separados.",
        "750 para as duplas e 750 para os enrolados, em grupos separados.",
        "Uma única 1.500 para juntar as duas praças.",
        "240 para as duplas e 450 para os enrolados."
      ],
      correct_index: 0,
      feedback_correct: "As contas ficam separadas: 2 duplas → 450; 2 enrolados → 750.",
      feedback_wrong: "As praças não se somam: 2 duplas usam 450 e 2 enrolados usam 750."
    },
    "W6-6.3-04": {
      prompt: "Uma praça entregou dois enrolados e outra entregou cinco duplas. Quais caixas correspondem aos grupos?",
      options: [
        "750 para os enrolados e 750 para as duplas, em caixas separadas.",
        "450 para os enrolados e 1.500 para as duplas.",
        "Uma única 1.500 para juntar tudo.",
        "750 para os enrolados e 450 para as duplas."
      ],
      correct_index: 0,
      feedback_correct: "Dois enrolados usam 750; cinco duplas também usam 750. O tamanho igual não autoriza misturar as praças.",
      feedback_wrong: "Dois enrolados → 750; cinco duplas → 750. São dois grupos separados, mesmo com o mesmo número de caixa."
    },
    "Q31-FORT-001": {
      prompt: "Uma praça entregou cinco duplas e outra entregou dois enrolados. Como organizar as caixas internas?",
      options: [
        "Uma caixa 750 para as duplas e uma caixa 750 para os enrolados, em grupos separados.",
        "Uma caixa 1.500 única para juntar todas as peças.",
        "Uma caixa 450 para as duplas e uma caixa 750 para os enrolados.",
        "Uma caixa 750 para as duplas e uma caixa 450 para os enrolados."
      ],
      correct_index: 0,
      feedback_correct: "Cinco duplas usam caixa 750; dois enrolados também usam caixa 750. As praças permanecem em grupos separados.",
      feedback_wrong: "Cinco duplas → 750 e dois enrolados → 750. O mesmo número de caixa não autoriza misturar praças diferentes."
    }
  };

  var LEGACY_TEXT_REPLACEMENTS = [
    ["Combinados e caixa M.", "Combinados e caixa 1.500."],
    ["Cozinha Quentes e caixa G.", "Cozinha Quentes e caixa 1.500."],
    ["Combinados e caixa G.", "Combinados e caixa 1.600."],
    ["Montagem e Outros e caixa M.", "Montagem e Outros e caixa 650."],
    ["Duas duplas definem caixa M, não sacola extra.", "Duas duplas definem caixa 450, não sacola extra."],
    ["Usar uma caixa M para duas duplas.", "Usar uma caixa 450 para duas duplas."],
    ["Toda caixa M exige sacola M", "Toda caixa 750 exige sacola M"],
    ["Trocar a caixa original por uma caixa G e reunir tudo no mesmo interno.", "Trocar a caixa original por uma caixa maior e reunir tudo no mesmo interno."],
    ["Quantidade, caixa G ou número de praças não decidem sozinhos.", "Quantidade, a simples presença de uma caixa 1.500/1.600 ou número de praças não decidem sozinhos."],
    ["Existe um número único de caixas G que sempre obriga abrir outra sacola?", "Existe um número único de caixas 1.500 que sempre obriga abrir outra sacola?"],
    ["Sim: a primeira caixa G já exige outra sacola.", "Sim: a primeira caixa 1.500 já exige outra sacola."],
    ["Sim: duas caixas G sempre exigem duas sacolas.", "Sim: duas caixas 1.500 sempre exigem duas sacolas."],
    ["Não existe gatilho geral G→duas sacolas.", "Não existe gatilho geral de uma caixa 1.500 para duas sacolas."],
    ["A quantidade total define uma caixa interna e a mesma letra define a sacola externa.", "A quantidade total define uma caixa única antes de considerar a sacola externa."]
  ];

  function sanitizeLegacyQuestionText(question) {
    if (!question) return question;
    ["prompt", "feedback_correct", "feedback_wrong"].forEach(function (key) {
      if (typeof question[key] !== "string") return;
      LEGACY_TEXT_REPLACEMENTS.forEach(function (pair) {
        question[key] = question[key].split(pair[0]).join(pair[1]);
      });
    });
    if (Array.isArray(question.options)) {
      question.options = question.options.map(function (option) {
        var value = String(option);
        LEGACY_TEXT_REPLACEMENTS.forEach(function (pair) { value = value.split(pair[0]).join(pair[1]); });
        return value;
      });
    }
    return question;
  }

  function patchAppData(input) {
    var data = input;
    if (!data || typeof data !== "object") return data;

    var claims = Object.fromEntries((data.claims || []).map(function (c) { return [c.id, c]; }));
    var currentRefs = ["HUMAN-CURRENT", "PACKAGING-V0"];
    var dessertKitClaim = {
      id: "KIT-006", world: 5, phase: "W5:kits", title: "Kit Sobremesa",
      teach: "Kit Sobremesa: 1 colher de sobremesa e 1 guardanapo.",
      detail: "Vai em cada sobremesa que precisa de colher. Mochi, Choux e cookies não recebem Kit Sobremesa.",
      truth_class: FACT, source_status: "PROVEN_CURRENT_HUMAN_RULE", source_refs: ["HUMAN-CURRENT"],
      phase_title: "Montagem e conferência de kits", kind: "lesson"
    };
    if (claims["KIT-006"]) Object.assign(claims["KIT-006"], dessertKitClaim);
    else {
      data.claims = Array.isArray(data.claims) ? data.claims : [];
      data.claims.push(dessertKitClaim);
      claims["KIT-006"] = dessertKitClaim;
    }
    if (claims["BOX-001"]) Object.assign(claims["BOX-001"], {
      title: "Uma dupla/Dyo usa 240",
      teach: "Uma dupla de sushi ou um Dyo usa caixa 240.",
      detail: "Caixas são numéricas. P/M/G é nomenclatura de sacola.",
      truth_class: FACT, source_status: "PROVEN_CURRENT_HUMAN_RULE", source_refs: currentRefs
    });
    if (claims["BOX-002"]) Object.assign(claims["BOX-002"], {
      title: "Duas a três duplas/Dyo usam 450",
      teach: "Duas ou três duplas/Dyo da mesma praça usam caixa 450.",
      detail: "Quatro ou cinco passam para 750. A categoria mede capacidade, mas itens compatíveis da mesma praça podem compartilhar a caixa; 2 duplas + 1 sashimi em Duplas usam juntos 450.",
      truth_class: FACT, source_status: "PROVEN_CURRENT_HUMAN_RULE", source_refs: currentRefs
    });
    if (claims["BOX-003"]) Object.assign(claims["BOX-003"], {
      title: "Quatro a cinco usam 750; seis ou mais usam 1.500",
      teach: "Quatro ou cinco duplas/Dyo usam caixa 750; seis ou mais usam 1.500.",
      detail: "A matriz é 1=240; 2–3=450; 4–5=750; 6+=1.500.",
      truth_class: FACT, source_status: "PROVEN_CURRENT_HUMAN_RULE", source_refs: currentRefs
    });
    if (claims["BOX-004"]) Object.assign(claims["BOX-004"], {
      title: "Matriz numérica dos enrolados",
      teach: "Enrolados da mesma praça: 1 usa 450, 2 usam 750 e 3 ou mais usam 1.500.",
      detail: "Se o volume físico não couber, a 1.500 recebe complemento; não existe caixa P/M/G.",
      truth_class: FACT, source_status: "PROVEN_CURRENT_HUMAN_RULE", source_refs: currentRefs
    });
    if (claims["BOX-005"]) Object.assign(claims["BOX-005"], {
      title: "Caixas fixas numéricas",
      teach: "Baterá usa caixa 750 fixa; Tirashi usa caixa 1.000 fixa.",
      detail: "P/M/G é sacola e nunca deve substituir a identificação numérica destas caixas.",
      truth_class: FACT, source_status: "PROVEN_CURRENT_HUMAN_RULE", source_refs: currentRefs
    });
    if (claims["BAG-002"]) Object.assign(claims["BAG-002"], {
      teach: "Quantidade total, presença de uma caixa 1.500/1.600 ou um corte fixo de oito itens não provam, sozinhos, a necessidade de outra sacola.",
      detail: "P/M/G identifica a sacola. Observe capacidade, temperatura e estabilidade e aplique apenas os gatilhos específicos comprovados.",
      truth_class: FACT, source_status: "PROVEN_OPERATIONAL_DOCUMENT", source_refs: ["PACKAGING-V0"]
    });
    if (claims["BAG-003"]) Object.assign(claims["BAG-003"], {
      title: "Quente e frio: separar por dentro",
      teach: "Quente da Cozinha e frio precisam ficar segregados internamente; podem compartilhar a sacola externa quando o encaixe medido for seguro e estável.",
      detail: "Temperatura não cria automaticamente outra sacola. Primeiro preserve a separação física interna; depois meça capacidade/encaixe para escolher P/M/G e quantidade de sacolas.",
      truth_class: FACT, source_status: "PROVEN_CURRENT_HUMAN_RULE", source_refs: ["HUMAN-CURRENT"]
    });

    if (data.boxes && Array.isArray(data.boxes.rules)) {
      var retained = data.boxes.rules.filter(function (rule) {
        return !/^BOX-(?:D|E)/.test(String(rule.id || ""));
      });
      data.boxes.rules = retained.concat([
        { id: "BOX-D1", family: "duplas", quantity: "1 dupla/Dyo", box: "240", zone: null, proven: true },
        { id: "BOX-D23", family: "duplas", quantity: "2–3 duplas/Dyo", box: "450", zone: null, proven: true },
        { id: "BOX-D45", family: "duplas", quantity: "4–5 duplas/Dyo", box: "750", zone: null, proven: true },
        { id: "BOX-D6", family: "duplas", quantity: "6 ou mais duplas/Dyo", box: "1500", zone: null, proven: true },
        { id: "BOX-E1", family: "enrolados", quantity: "1 enrolado", box: "450", zone: null, proven: true },
        { id: "BOX-E2", family: "enrolados", quantity: "2 enrolados", box: "750", zone: null, proven: true },
        { id: "BOX-E3", family: "enrolados", quantity: "3 ou mais enrolados", box: "1500", zone: null, proven: true }
      ]);
    }

    if (data.kits) {
      data.kits.updated_at = "2026-09-22";
      data.kits.source_refs = Array.from(new Set([...(data.kits.source_refs || []), "HUMAN-CURRENT"]));
      data.kits.components = data.kits.components || { items: [], claim_ids: [] };
      data.kits.components.claim_ids = Array.from(new Set([...(data.kits.components.claim_ids || []), "KIT-006"]));
      var componentItems = Array.isArray(data.kits.components.items) ? data.kits.components.items : [];
      var hashiComponent = componentItems.find(function (item) { return item.name === "hashi"; });
      if (hashiComponent) hashiComponent.teaches = "Presente nos cinco kits de sushi/quente/kids; não integra o Kit Sobremesa.";
      var napkinComponent = componentItems.find(function (item) { return item.name === "guardanapo"; });
      if (napkinComponent) napkinComponent.teaches = "Presente nos seis kits vigentes, inclusive no Kit Sobremesa.";
      if (!componentItems.some(function (item) { return item.name === "colher de sobremesa"; })) {
        componentItems.push({ name:"colher de sobremesa", glyph:"◒", teaches:"Somente no Kit Sobremesa.", status:"PROVEN_CURRENT_HUMAN_RULE", source_refs:["HUMAN-CURRENT"] });
      }
      data.kits.components.items = componentItems;
      data.kits.completeness = {
        status:"COMPLETE_CURRENT_HUMAN_SET", kit_count:6, is_complete_set:true,
        source_refs:["HUMAN-CURRENT"], assignment_only_count:0,
        note:"Os seis kits vigentes têm composição humana declarada. Kit Sobremesa = 1 colher de sobremesa + 1 guardanapo."
      };
      var dessertKit = {
        id:"sobremesa", name:"Kit Sobremesa",
        components:[{name:"colher de sobremesa",quantity:1},{name:"guardanapo",quantity:1}],
        why:"Vai em cada sobremesa que precisa de colher. Mochi, Choux e cookies não levam Kit Sobremesa.",
        why_source_refs:["HUMAN-CURRENT"]
      };
      data.kits.items = Array.isArray(data.kits.items) ? data.kits.items : [];
      var dessertKitIndex = data.kits.items.findIndex(function (item) { return item.id === "sobremesa"; });
      if (dessertKitIndex >= 0) data.kits.items[dessertKitIndex] = dessertKit; else data.kits.items.push(dessertKit);
      data.kits.assignment_only_kits = [];
      data.kits.assignment_rule = {
        status: "CERTIFIED_CURRENT_HUMAN_RULE_WITH_BOUNDED_INFERENCE",
        source_refs: ["HUMAN-CURRENT"],
        declared_at: "2026-09-22",
        declared_by: "César",
        principle: "Pensar em quantas pessoas vao comer e quanto shoyu o pedido precisa. Garrafinha = 50 ml; sache = 8 ml. Usar o menor conjunto de kits que cubra os dois.",
        direct_rules: [
          "Combinados seguem as pessoas declaradas.",
          "Itens frios avulsos seguem faixas proprias por familia; nao existe uma faixa universal de pecas.",
          "Quentes cobrem pratos principais e permitem compartilhar entradas: max(pratos, ceil(total quente/2)).",
          "Kit Sobremesa: 1 por sobremesa que precisa de colher; composição = 1 colher de sobremesa + 1 guardanapo; Mochi, Choux e cookies nao usam.",
          "Generalizacao fora dos casos julgados permanece INFERENCE ou UNKNOWN."
        ],
        judged_examples: [{"order":"2 enrolados","right":["1x Kit p/1"],"why":"Dois enrolados cobrem aproximadamente uma pessoa e pedem mais shoyu que um Kit Simples."},{"order":"1 Shimeji + 1 Uramaki","right":["1x Kit p/1"],"why":"A garrafinha de 50 ml cobre melhor esse pedido sem empilhar Kit Quente."},{"order":"Yakisoba + 2 sashimis","right":["1x Kit Quente","1x Kit Simples"],"why":"O quente mantém sua cobertura e dois sashimis ainda ficam na faixa Simples."},{"order":"Combinado 1p + 2 temakis","right":["1x Kit p/1","1x Kit Simples"],"why":"O combinado cobre uma pessoa; os dois temakis excedentes recebem cobertura simples adicional."},{"order":"Combinado Kids + Yakisoba + Dupla de Salmão","right":["1x Kit Kids","1x Kit Quente"],"why":"A dupla é complemento do pedido e não pede um terceiro kit."},{"order":"3 entradas quentes","right":["2x Kit Quente"],"why":"Entradas quentes podem compartilhar um kit a cada duas."},{"order":"4 temakis","right":["1x Kit p/2"],"why":"Quatro temakis já representam cobertura de duas pessoas."}],
        shoyu_capacity_ml: { garrafinha: 50, sache: 8 },
        source_document: "content-source/human-current/kits_2026-09-22_cesar.md",
        how_to_decide: "Primeiro pense em quantas pessoas vão comer. Depois veja quanto shoyu o pedido precisa. Use o menor conjunto de kits que cubra os dois.",
        how_to_decide_source: "César · correção humana 22/09/2026.",
        engine: "lib/packaging-current.js · kitVerdict()"
      };
    }

    [data.questions, data.mastery_questions].forEach(function (bank) {
      (bank || []).forEach(function (question) {
        patchQuestion(question, QUESTION_PATCHES[question.id]);
        sanitizeLegacyQuestionText(question);
      });
    });

    if (data.meta) {
      data.meta.packaging_truth_revision = "2026-10-07-yakisoba-spelling";
    }

    var stale = staleInternalBoxLanguage(data);
    if (stale.length) {
      throw new Error("PACKAGING_TRUTH_STALE_PMG_BOX:" + stale.slice(0, 8).join(","));
    }
    return data;
  }

  function hasStalePmgBoxLanguage(text) {
    var value = String(text || "")
      .replace(/\bnão existe caixa P\/M\/G\b/gi, "")
      .replace(/\bP\/M\/G é sacola, não caixa\b/gi, "");
    return /\bcaixas?(?:\s+internas?)?\s+[PMG]\b/i.test(value)
      || /\b(?:usa|usam)\s+[PMG]\b/i.test(value)
      || /\b\d(?:[^.;]{0,24})=[PMG]\b/i.test(value)
      || /\bG→duas\s+sacolas\b/i.test(value);
  }

  function staleInternalBoxLanguage(data) {
    var stale = [];
    (data.claims || []).forEach(function (claim) {
      var text = [claim.title, claim.teach, claim.detail].filter(Boolean).join(" ");
      if (hasStalePmgBoxLanguage(text)) stale.push("claim:" + claim.id);
    });
    [data.questions, data.mastery_questions].forEach(function (bank) {
      (bank || []).forEach(function (question) {
        var fields = [question.prompt].concat(question.options || [], [question.feedback_correct, question.feedback_wrong]);
        if (hasStalePmgBoxLanguage(fields.filter(Boolean).join(" "))) stale.push("question:" + question.id);
      });
    });
    return stale;
  }

  function installAppDataPatch() {
    if (typeof window === "undefined" || typeof window.fetch !== "function" || window.__tataPackagingTruthFetch) return;
    var nativeFetch = window.fetch.bind(window);
    window.__tataPackagingTruthFetch = true;
    window.fetch = async function (input, init) {
      var response = await nativeFetch(input, init);
      var url = typeof input === "string" ? input : (input && input.url) || "";
      if (!/(?:^|\/)data\/app-data\.json(?:$|[?#])/i.test(url) || !response.ok) return response;
      var nativeJson = response.json.bind(response);
      Object.defineProperty(response, "json", {
        configurable: true,
        value: async function () { return patchAppData(await nativeJson()); }
      });
      return response;
    };
  }

  var api = {
    SOURCE: SOURCE,
    CATEGORIES: CATEGORIES,
    RULES: RULES,
    FIXED_BOX: FIXED_BOX,
    BAG_RULES: BAG_RULES,
    SELADA_650: SELADA_650,
    QUENTE_1500: QUENTE_1500,
    HUMAN_PRODUCTS_20261014: HUMAN_PRODUCTS_20261014,
    HUMAN_COMPOSITIONS_20261014: HUMAN_COMPOSITIONS_20261014,
    MIXED_COLD_FACTS_20261014: MIXED_COLD_FACTS_20261014,
    DIVERGENCIAS: DIVERGENCIAS,
    categoryOf: categoryOf,
    isComboName: isComboName,
    comboPeopleDeclared: comboPeopleDeclared,
    tempOf: tempOf,
    bandBox: bandBox,
    mixedBandBox: mixedBandBox,
    MIXED_CAPACITY: MIXED_CAPACITY,
    comboBox: comboBox,
    bagVerdict: bagVerdict,
    bagSizeVerdict: bagSizeVerdict,
    kitVerdict: kitVerdict,
    packComanda: packComanda,
    patchAppData: patchAppData,
    staleInternalBoxLanguage: staleInternalBoxLanguage,
    normalize: normalize,
    FACT: FACT,
    UNKNOWN: UNKNOWN
  };

  root.TATAPackaging = api;
  installAppDataPatch();
})(typeof globalThis !== "undefined" ? globalThis : this);
