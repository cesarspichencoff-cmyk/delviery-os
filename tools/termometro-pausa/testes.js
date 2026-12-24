/* Testes do Termômetro de Pausa. Usam noites SINTÉTICAS (inventadas para o teste), não precisam do lote real.
   uso: node tools/termometro-pausa/testes.js */
const T = require("../../src/termometro-pausa/motor.js");
let ok = 0, falhas = 0;
const prova = (nome, cond, visto) => { if (cond) ok++; else { falhas++; console.error("FALHOU: " + nome + (visto !== undefined ? " | visto: " + JSON.stringify(visto) : "")); } };
const TER = "2026-12-15", DOM = "2026-12-13";
/* noite sintética: pedidos [chegada, saída]; devolve as leituras minuto a minuto */
function rodar(pedidos, de, ate, { dia = TER, pula = () => false, s = T.novaSessao() } = {}) {
  const out = []; for (let t = de; t <= ate; t++) { if (pula(t)) continue; out.push({ t, x: T.observar(s, { dia, t, fonte_t: t, em_preparo: pedidos.map((p, i) => ({ id: i, min: t - p[0], a: p })).filter(p => p.a[0] <= t && p.a[1] > t).map(({ id, min }) => ({ id, min })) }) }); }
  out.s = s; return out;
}
const onda = (inicio, n, passo, dura) => Array.from({ length: n }, (_, i) => [inicio + Math.floor(i * passo), inicio + Math.floor(i * passo) + dura]);
const em = (r, t) => r.find(l => l.t === t).x, lista = (n, min) => Array.from({ length: n }, (_, i) => ({ id: "p" + i, min }));

// 1. Sem fonte, o termômetro não inventa
{ const s = T.novaSessao();
  prova("fonte ausente", T.observar(s, { dia: TER, t: 1200, em_preparo: null }).estado === "sem_leitura");
  prova("fonte velha", T.observar(s, { dia: TER, t: 1200, fonte_t: 1195, em_preparo: lista(50, 5) }).motivo === "fonte_velha");
  prova("fora do expediente", T.observar(s, { dia: TER, t: 1000, em_preparo: lista(50, 5) }).motivo === "fora_do_expediente");
  prova("sem leitura não traz minutos", T.observar(s, { dia: TER, t: 1000, em_preparo: [] }).minutos === null); }
// 2. Almoço: observa, mas nunca manda pausar (não há prova de acerto)
{ const r = rodar(onda(700, 60, .5, 80), 700, 760); prova("almoço nunca sinaliza", r.every(l => l.x.estado === "observando" && !l.x.foco), em(r, 740).estado); }
// 3. Noite tranquila fica calma e em silêncio
{ const r = rodar(onda(1090, 60, 3, 20), 1100, 1260); prova("noite tranquila: sempre calmo", r.every(l => l.x.estado === "calmo" && !l.x.foco), r.find(l => l.x.estado !== "calmo")); }
// 4. Onda forte: avisa, só depois de se sustentar, e depois recua para o ambiente
{ const r = rodar(onda(1170, 80, .6, 60), 1165, 1235), a = r.find(l => l.x.estado === "pausar"), q = r.find(l => l.x.minutos >= 40);
  prova("onda forte vira aviso", !!a); prova("aviso espera confirmar", a.t - q.t === 2, [q.t, a.t]); prova("leitura do aviso passa do limite", a.x.minutos >= 40);
  prova("pausa sugerida entre 10 e 30 min", a.x.pausa_sugerida >= 10 && a.x.pausa_sugerida <= 30, a.x.pausa_sugerida); prova("motivo é a entrada", a.x.motivo === "entrando_mais", a.x.motivo);
  prova("nunca pausa sozinho", r.every(l => l.x.auto_aplicar === false));
  prova("foco dura no máximo 15 min", r.filter(l => l.x.foco).length <= 15, r.filter(l => l.x.foco).length);
  const b = rodar([...onda(1170, 80, .6, 90), ...onda(1218, 40, 1, 90)], 1165, 1250); prova("sem alívio, o aviso vira ambiente em vez de repetir", em(b, 1240).estado === "acima" && !em(b, 1240).foco, em(b, 1240).estado); }
// 5. Pico de uma leitura só não vira aviso
{ const s = T.novaSessao(), l = (t, n) => T.observar(s, { dia: TER, t, fonte_t: t, em_preparo: lista(n, 5) }); l(1200, 20); const p = l(1201, 60), d = l(1202, 20); prova("pico isolado não avisa", p.estado !== "pausar" && d.estado !== "pausar", [p.estado, d.estado]); }
// 6. Entrada cortada: segura, conta quanto falta e só então libera
{ const P = [...onda(1170, 60, .5, 45)], r = rodar(P, 1165, 1260), seg = r.filter(l => l.x.estado === "segurar"), v = r.find(l => l.x.estado === "voltar");
  prova("com a entrada cortada, segura", seg.length > 0); prova("contagem para voltar só desce", seg.every((l, i) => !i || l.x.voltar_em <= seg[i - 1].x.voltar_em)); prova("depois libera", !!v && v.t > seg[seg.length - 1].t); prova("libera com a cozinha vazia de verdade", v.x.fila <= T.PARAMETROS.limites.fila_voltar, v && v.x.fila); }
// 7. Pedidos presos: a leitura se declara fraca e nunca diz "calmo" nem "pode voltar"
{ const P = [...onda(1110, 12, 1, 200), ...onda(1165, 4, 3, 30)], r = rodar(P, 1105, 1190); prova("cozinha fora do ritmo é declarada", em(r, 1170).fora_do_ritmo && em(r, 1170).confianca === "baixa"); prova("fora do ritmo não é calmo", em(r, 1170).estado === "enchendo", em(r, 1170).estado);
  // Pausa longa (aconteceu em 23/12): só sobram pedidos velhos, mas eles estão saindo. É a cozinha esvaziando, não presa.
  const F = require("../../src/termometro-pausa/fala.js"), Q = [...Array.from({ length: 27 }, (_, i) => [1180 + i, 1205 + i * 1.35]), ...Array.from({ length: 30 }, (_, i) => [1208, 1241 + i * .85])], z = rodar(Q, 1175, 1275), k = z.findIndex(l => l.x.estado === "voltar"), depois = z.slice(Math.max(k, 0));
  prova("na pausa longa sobram quase só pedidos velhos", k > 0 && depois.some(l => l.x.fila >= 10 && l.x.estourados / l.x.fila >= .35), k); prova("depois do pode reabrir, o cartão não se desmente", k > 0 && depois.every(l => !l.x.fora_do_ritmo && !/antes de reabrir/.test(F.falar(l.x).porque)), depois.find(l => l.x.fora_do_ritmo));
  const preso = { estado: "enchendo", minutos: 24, fila: 25, estourados: 9, fora_do_ritmo: true, noite: 0 }; prova("com a loja aberta não fala em reabrir", !/reabrir/.test(F.falar({ ...preso, sem_entrada: 2 }).porque) && !/reabrir/.test(F.falar({ ...preso, sem_entrada: null }).porque)); prova("com a loja parada, olhar antes de reabrir", /antes de reabrir/.test(F.falar({ ...preso, estado: "segurar", sem_entrada: 12 }).porque)); }
// 8. Memória: some e volta não conta duas vezes; zumbi não é fila; buraco de leitura não vira tempo de preparo
{ const s = T.novaSessao(), l = (t, ids) => T.observar(s, { dia: TER, t, fonte_t: t, em_preparo: ids.map(([id, min]) => ({ id, min })) });
  l(1200, [["a", 1], ["b", 1]]); l(1201, [["b", 2]]); const x = l(1202, [["a", 3], ["b", 3]]); prova("pedido que some e volta é o mesmo", x.entrada15 === 2 && x.saida15 === 0 && x.fila === 2, x);
  prova("zumbi fora da fila", l(1203, [["a", 4], ["b", 4], ["z", 400]]).fila === 2);
  const g = T.novaSessao(); T.observar(g, { dia: TER, t: 1200, em_preparo: lista(10, 2) }); T.observar(g, { dia: TER, t: 1230, em_preparo: [] }); prova("buraco de leitura não mede preparo", [...g.pedidos.values()].every(o => !o.medido)); }
// 9. Cozinha lenta hoje sobe a leitura com a mesma fila; pedido cancelado não conta como preparo
{ const rapida = rodar(onda(1090, 40, 2, 12), 1085, 1180), lenta = rodar([...onda(1090, 40, 2, 12).map(([a], i) => [a, a + (i < 25 ? 38 : 12)])], 1085, 1180);
  prova("noite lenta pesa na leitura", em(lenta, 1175).noite > em(rapida, 1175).noite + 5, [em(rapida, 1175).noite, em(lenta, 1175).noite]);
  const s = T.novaSessao(); T.observar(s, { dia: TER, t: 1200, em_preparo: lista(3, 1) }); T.observar(s, { dia: TER, t: 1201, em_preparo: [], cancelados: new Set(["p0", "p1", "p2"]) }); prova("cancelado não mede preparo", [...s.pedidos.values()].every(o => !o.medido)); }
// 10. Turno novo começa do zero; mesma entrada dá a mesma saída
{ const s = T.novaSessao(); rodar(onda(1170, 80, .6, 60), 1165, 1215, { s }); prova("dia novo zera a memória", T.observar(s, { dia: "2026-12-16", t: 1200, em_preparo: [] }).estado === "calmo");
  const P = onda(1170, 80, .6, 60); prova("determinístico", JSON.stringify(rodar(P, 1165, 1230)) === JSON.stringify(rodar(P, 1165, 1230))); }
// 11. Leitura ao vivo do DeliveryOS: só chave e minutos entram; fonte bloqueada não vira fila vazia
{ const agora = Date.parse("2026-12-15T23:10:00Z"), v = { production_tv: { status: "OBSERVED_PARTIAL", source_at: agora - 20000, orders: [{ key: "k1", code: "1234", minutes: 7, items: [{ sku: "X" }], courier: false }, { key: "k2", code: "5678", minutes: null, items: [] }] } }, l = T.doDeliveryOS(v, agora);
  prova("hora de São Paulo", l.dia === TER && Math.floor(l.t) === 20 * 60 + 10, l); prova("só chave e minutos", JSON.stringify(l.em_preparo) === JSON.stringify([{ id: "k1", min: 7 }, { id: "k2", min: null }]));
  prova("pedido sem minuto não vira fila", T.observar(T.novaSessao(), l).fila === 1); prova("bloqueada = sem leitura", T.observar(T.novaSessao(), T.doDeliveryOS({ production_tv: { status: "BLOCKED", source_at: agora, orders: null } }, agora)).estado === "sem_leitura");
  prova("fonte de 4 min atrás = sem leitura", T.observar(T.novaSessao(), T.doDeliveryOS({ production_tv: Object.assign({}, v.production_tv, { source_at: agora - 240000 }) }, agora)).motivo === "fonte_velha"); }
// 12. Horários: domingo tem almoço até 16h30, terça até 15h
prova("almoço de domingo vai até 16h30", T.turnoDe(DOM, 980) === "almoco" && T.turnoDe(TER, 980) === null);

// 13. A tela fala em toda situação, sem buraco no texto, e no almoço nunca manda pausar
{ const TELA = require("../../src/termometro-pausa/tela.js"), FALA = require("../../src/termometro-pausa/fala.js"), falas = [];
  for (const dia of [TER, DOM]) for (const ritmo of [.3, 1.1, 2]) { const s = T.novaSessao(), P = [];
    for (let t = 660; t < 1400; t++) { if (Math.floor(t * ritmo) > Math.floor((t - 1) * ritmo) && !(t > 1200 && t < 1225)) for (let k = 0; k < Math.floor(t * ritmo) - Math.floor((t - 1) * ritmo); k++) P.push({ id: P.length, ini: t, fim: t + 14 + Math.round(.7 * P.filter(p => p.fim > t).length) });
      const r = T.observar(s, { dia, t, fonte_t: t % 97 === 0 ? t - 9 : t, em_preparo: P.filter(p => p.ini <= t && p.fim > t).map(p => ({ id: p.id, min: t - p.ini })) }); falas.push({ r, f: FALA.falar(r) }); } }
  const estados = new Set(falas.map(x => x.r.estado));
  prova("tela: toda leitura tem título", falas.every(x => x.f.titulo.length > 3));
  prova("tela: nenhum texto com undefined, null ou NaN", !falas.some(x => /undefined|null|NaN/.test(x.f.titulo + x.f.apoio + x.f.porque)));
  prova("tela: no almoço nunca manda pausar", !falas.some(x => x.r.turno === "almoco" && /pausar|reabrir/i.test(x.f.titulo)));
  prova("tela: a simulação passou por calma, aviso e falta de leitura", ["calmo", "pausar", "sem_leitura", "observando"].every(e => estados.has(e)));
  const h = TELA.campo([{ t: 1080, minutos: 20 }, { t: 1081, minutos: 21 }, { t: 1100, minutos: 22 }, { t: 1101, minutos: 23 }], { w: 300, h: 100, de: 1080, ate: 1380, limite: 40, agora: 1101 });
  prova("tela: buraco de leitura não é emendado", (h.match(/class="relevo" d="([^"]*)"/)[1].match(/M/g) || []).length === 2); }

// 14. Praças: só avisa com a praça cheia E a cozinha enchendo, uma por vez, depois de durar; recua do foco e não repete
{ const P = require("../../src/termometro-pausa/pracas.js"), L = P.LIMITES, r = (minutos, x) => Object.assign({ turno: "jantar", medivel: true, minutos }, x), cheia = { enrolados: L.enrolados + 4, duplas: L.duplas - 1 };
  const corre = (de, ate, itens, leitura, extra) => { const s = P.novaSessao(), out = []; for (let t = de; t <= ate; t++) out.push({ t, a: P.observar(s, Object.assign({ dia: TER, t, itens: typeof itens === "function" ? itens(t) : itens }, extra), typeof leitura === "function" ? leitura(t) : leitura) }); return out; };
  const c = corre(1200, 1230, cheia, r(37)), p = c.find(x => x.a);
  prova("praça: avisa com praça cheia e cozinha enchendo", p && p.a.praca === "enrolados" && p.a.itens === L.enrolados + 4 && p.a.foco, p); prova("praça: espera 3 min", p.t === 1203, p.t);
  prova("praça: foco dura 15 min e depois recua", c.filter(x => x.a && x.a.foco).length === 15 && c[30].a && !c[30].a.foco, c.filter(x => x.a && x.a.foco).length);
  prova("praça: cozinha tranquila não avisa", corre(1200, 1230, cheia, r(35)).every(x => !x.a)); prova("praça: abaixo do limite não avisa", corre(1200, 1230, { enrolados: L.enrolados - 1 }, r(44)).every(x => !x.a));
  prova("praça: almoço, fora da janela medida e sem leitura ficam em silêncio", [r(44, { turno: "almoco" }), r(44, { medivel: false }), { turno: "jantar", medivel: true, minutos: null }, null].every(x => corre(1200, 1230, cheia, x).every(y => !y.a)));
  prova("praça: pico de 2 min não avisa", corre(1200, 1230, t => t < 1202 ? cheia : { enrolados: 10 }, r(40)).every(x => !x.a));
  prova("praça: se já parece pausada, não sugere", corre(1200, 1230, cheia, r(40), { ultima: { enrolados: 12 } }).every(x => !x.a));
  const duas = corre(1200, 1230, { enrolados: L.enrolados, duplas: L.duplas * 2 }, r(40)).filter(x => x.a); prova("praça: uma por vez, a mais cheia para o normal dela", duas.length > 0 && duas.every(x => x.a.praca === "duplas"), duas[0]);
  const vai = corre(1200, 1300, t => ({ enrolados: t < 1210 || t >= 1216 && t < 1230 || t >= 1250 ? L.enrolados + 4 : 5 }), r(40)).filter(x => x.a), ligou = vai.filter((x, i) => !i || vai[i - 1].t !== x.t - 1).map(x => x.t); prova("praça: esvaziou, sai; não volta ao foco antes de 30 min", ligou.length === 2 && ligou[1] - ligou[0] > 40, ligou);
  const s = P.novaSessao(); for (let t = 1200; t < 1206; t++) P.observar(s, { dia: TER, t, itens: cheia }, r(40)); prova("praça: dia novo começa do zero", P.observar(s, { dia: "2026-12-16", t: 1200, itens: cheia }, r(40)) === null);
  const v = P.doDeliveryOS({ production_tv: { orders: [{ key: "a", minutes: 9, items: [{ station: "duplas", quantity: 3 }, { station: "duplas", quantity: 2 }, { station: "unknown", quantity: 1 }] }, { key: "b", minutes: 2, items: [{ station: "duplas", quantity: 1 }] }] } }); prova("praça: soma as quantidades como a bolinha da tela", v.itens.duplas === 6 && v.ultima.duplas === 2, v); prova("praça: sem lista não vira zero", P.doDeliveryOS({}).itens === null); }
// 15. A linha do topo: uma coisa por vez, a loja antes da praça, o precedente por extenso, e nada fora do horário
{ const F = require("../../src/termometro-pausa/fala.js"), H = { de: "2026-11-23", ate: "2026-12-22", noites: 26, pracas: { enrolados: { limite: 42, noites: 12, medidas: 11, longas: 9, ultima: { dia: "2026-12-20", t: 1254, min: 54 } }, enrolados_quentes: { limite: 18, noites: 8, medidas: 8, longas: 8, ultima: { dia: "2026-12-18", t: 1195, min: 45 } } } };
  const a = { praca: "enrolados", itens: 46, foco: true }, base = { minutos: 41.2, fila: 39, entrada15: 18, saida15: 9, noite: 0, estourados: 1, turno: "jantar", tendencia: "subindo", motivo: "entrando_mais", pausa_sugerida: 10, voltar_em: 6, sem_entrada: 1, fora_do_ritmo: false }, L = (x, y = null) => F.linha(Object.assign({}, base, x), y, H), texto = l => l ? [l.titulo, ...l.texto, l.praca || ""].join(" ") : "";
  const loja = L({ estado: "pausar", foco: true }, a), praca = L({ estado: "enchendo", foco: false, minutos: 37 }, a);
  prova("linha: a loja vem antes, com a praça como opção", loja.titulo === "Hora de pausar a loja" && /só uma praça, confira Enrolados: são 46 itens/.test(loja.praca), loja);
  prova("linha: praça com fato, precedente e pedido", praca.tipo === "foco" && praca.titulo === "A praça Enrolados já ficou assim" && texto(praca).includes("São 46 itens agora. Em 9 das 12 noites") && praca.texto[1] === "Confira se precisa pausar.", praca);
  prova("linha: praça fora do foco vira clima", L({ estado: "enchendo", foco: false }, Object.assign({}, a, { foco: false })).tipo === "clima"); prova("linha: com a pausa em curso, não fala de praça", L({ estado: "segurar", foco: false }, a).titulo === "Segure a pausa");
  prova("linha: fora do horário não ocupa lugar", F.linha({ estado: "sem_leitura", motivo: "fora_do_expediente" }, null, H) === null); prova("linha: no almoço só observa", ["observando", "sem_leitura"].every(e => /só observa/.test(texto(L({ estado: e, turno: "almoco" }, a)))));
  prova("precedente: todas as noites", F.falarPraca({ praca: "enrolados_quentes", itens: 19 }, H).antes.startsWith("Nas 8 noites")); prova("precedente: dia da semana certo", F.falarPraca(a, H).ultima.startsWith("No domingo, 20/12, às 20h54, levaram 54"), F.falarPraca(a, H).ultima);
  prova("precedente: sem histórico, não inventa", (f => f.antes === "" && f.ultima === "" && f.base === "")(F.falarPraca(a, null)));
  prova("linha: nenhum texto com undefined, null ou NaN", !["calmo", "enchendo", "pausar", "segurar", "acima", "voltar", "sem_leitura"].some(e => [true, false].some(foco => [a, null].some(y => /undefined|null|NaN/.test(texto(L({ estado: e, foco }, y))))))); }

console.log(`${ok} provas passaram, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
