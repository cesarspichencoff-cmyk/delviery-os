/* Monta a tela num arquivo só, com as noites reais dentro. A saída fica FORA do Git (data/generated/).
   uso: node tools/termometro-pausa/historia.js && node tools/termometro-pausa/gerar_tela.js
   O que entra no arquivo: minutos de chegada, pronto e cancelamento. Nenhum código de pedido, item, cliente ou nome. */
const fs = require("fs"), path = require("path"), R = p => path.join(__dirname, "../..", p);
const log = console.log; console.log = () => {}; const { N, R: B } = require("./backtest.js"); console.log = log;
const { lerLote, hhmm } = require("./pedidos.js"), H = JSON.parse(fs.readFileSync(R("data/generated/termometro-pausa/historia.json"), "utf8")), D = lerLote();
const NOITES = N.map(n => { const lidos = new Set(D[n.dia].leituras.map(Math.floor)), sem = []; for (let t = 1076; t < 1400; t++) if (!lidos.has(t)) sem.push(t);
  return { d: n.dia, P: n.X.map(p => [p.ini, p.fim, p.canc]), sem, cortes: H.cortes.filter(c => c.d === n.dia).map(c => [c.a, c.b]), p: { versao: "até a véspera", curva: n.p.curva, leitura: n.p.leitura } }; });
// números da seção de acertos, contados aqui e não escritos à mão
const m = B.regras[0], fila = B.regras.find(r => /fila fixa ≥ 40/.test(r.nome)), tela = B.regras.find(r => /atraso na tela/.test(r.nome)), dm = d => d.slice(8) + "/" + d.slice(5, 7);
const ruins = B.noites_det.filter(n => n.ruim >= .2), perdeu = ruins.filter(n => !n.avisada).map(n => dm(n.dia)), toa = B.avisos.filter(a => a.n >= 3 && a.med <= 35);
const acertos = [
  ["Hora de pausar", `Certo em ${m.acerto35} de ${m.com_resposta} avisos. Com tão poucas noites, a faixa provável vai de ${Math.round(100 * B.ic90[0])}% a ${Math.round(100 * B.ic90[1])}%. Se a conta for passar de 45 min, e não de 35, o acerto cai para ${m.acerto45} de ${m.com_resposta}.`],
  ["Antecedência", `O aviso sai ${B.antes_da_tela.mediana} min antes de três pedidos passarem de 45 min na tela (mediana). Em ${B.antecedencia.com_corte} dos ${B.antecedencia.avisos} avisos a entrada parou depois, no que parece ser a pausa de vocês. Entre o aviso e essa parada entraram ${B.antecedencia.entraram} pedidos, e ${B.antecedencia.p45} passaram de 45 min.`],
  ["Pode reabrir", `Certo em ${B.reabrir.filter(r => r.med <= 35).length} de ${B.reabrir.length}: quem entrou depois saiu em até 35 min.`],
  ["Tudo fluindo", `Certo em ${Math.round(100 * (1 - B.estados.calmo.p45))}% dos minutos: os pedidos seguintes ficaram abaixo de 45 min.`],
  ["Minutos", `A leitura erra ${B.erro_medio.toFixed(0)} min em média, para mais ou para menos.`],
  ["Noites ruins", `Avisou ${ruins.length - perdeu.length} de ${ruins.length}. Perdeu ${perdeu.join(" e ")}.${perdeu.includes("22/12") ? " No dia 22 a cozinha travou com fila pequena, e a lista de pedidos não mostra por quê." : ""}`],
  ["Aviso à toa", `${toa.map(a => dm(a.dia) + " às " + hhmm(a.a)).join(" e ")}: os pedidos seguintes ficaram em ${toa.map(a => Math.round(a.med)).join(" e ")} min.`],
  ["Almoço", `Não provado. Foram ${H.origem.almoco.ruins} atrasos em ${H.origem.almoco.total.toLocaleString("pt-BR")} pedidos, e eles não vieram da fila. Ali ele só observa.`],
  ["Regra de bolso", `Sem tela nenhuma, "passou de 40 pedidos na cozinha, pause" acertou ${fila.acerto35} de ${fila.com_resposta}. Esperar o atraso aparecer acertou ${tela.acerto35} de ${tela.com_resposta}.`]];
// as frases do estudo saem do lote: mudou o dado, muda a frase. Nada do que a loja viveu fica escrito neste arquivo.
const lista = v => v.length < 2 ? v.join("") : v.slice(0, -1).join(", ") + " e " + v[v.length - 1], EM = { "seg–qui": "de segunda a quinta", sex: "na sexta", "sáb": "no sábado", dom: "no domingo" }, Maius = s => s[0].toUpperCase() + s.slice(1), p100 = x => Math.round(100 * x) + "%";
const frases = (() => {
  const mal = {}; for (const g in H.horas) { const h = Object.keys(H.horas[g]).map(Number).filter(h => H.horas[g][h].ruim >= .45); if (h.length) (mal[`das ${h[0]}h às ${h[h.length - 1] + 1}h`] ||= []).push(g); }
  const F = Object.entries(mal).sort((a, b) => b[1].length - a[1].length), [faixa, gs] = F[0] || [null, []], cel = gs.flatMap(g => Object.values(H.horas[g]).filter(c => c.ruim >= .45)), n = cel.reduce((s, c) => s + c.n, 0);
  const resto = Object.keys(H.horas).filter(g => !F.some(f => f[1].includes(g))).map(g => { const [h, c] = Object.entries(H.horas[g]).sort((a, b) => b[1].ruim - a[1].ruim)[0]; return `${Maius(EM[g])}, o pior é às ${h}h, com ${p100(c.ruim)}.`; });
  const j = H.origem.jantar, al = H.origem.almoco, fila = (j.fila35 + j.fila35_lenta) / j.ruins, noAlmoco = H.blocos.filter(b => b.tr === "almoco"), dom = noAlmoco.filter(b => new Date(b.d + "T12:00:00Z").getUTCDay() === 0).length;
  return { quando: faixa ? `A loja falha ${faixa}, ${lista(gs.map(g => EM[g]))}` : "Nenhum horário falha de forma repetida",
    detalhe: [faixa && `${p100(cel.reduce((s, c) => s + c.n * c.ruim, 0) / n)} dos pedidos que entram nesse horário ficam mais de 45 min na cozinha.`, ...F.slice(1).map(([f, g]) => `${Maius(lista(g.map(x => EM[x])))}, a falha é ${f}.`), ...resto].filter(Boolean).join(" "),
    motivo: fila >= .5 && H.pracas[0].efeito < 5 ? "O motivo é a fila da cozinha inteira, não uma praça" : "De onde vêm os atrasos",
    almoco: `No almoço, ${al.fila35 + al.fila35_lenta === 0 ? "nenhum atraso veio" : `só ${al.fila35 + al.fila35_lenta} dos ${al.ruins} atrasos vieram`} de fila grande: a cozinha é que soltou devagar. ${dom} das ${noAlmoco.length} falhas do almoço foram no domingo.` };
})();
const ESTUDO = { frases, segundos: Math.round(B.pesos_finais.curva.fila * 6) * 10,  horas: H.horas, fila: H.fila, origem: H.origem, pracas: H.pracas, invisivel: H.invisivel, simulacao: B.simulacao, porNoite: N.reduce((s, n) => s + n.X.length, 0) / N.length, acertos, periodo: `${Object.keys(D).length} dias entre ${dm(Object.keys(D)[0])} e ${dm(Object.keys(D).pop())}, ${Object.values(D).reduce((s, d) => s + d.pedidos.filter(p => p.T !== null && p.canc === null).length, 0).toLocaleString("pt-BR")} pedidos com o preparo medido.` };
const seguro = o => JSON.stringify(o).replace(/</g, "\\u003c"), le = p => fs.readFileSync(R(p), "utf8").replace(/<\/script/gi, "<\\/script");
let html = fs.readFileSync(R("prototipos/termometro-pausa/index.html"), "utf8");
for (const [k, v] of [["/*MOTOR*/", le("src/termometro-pausa/motor.js")], ["/*TELA*/", le("src/termometro-pausa/fala.js") + "\n" + le("src/termometro-pausa/tela.js")], ["/*DADOS*/", `const NOITES=${seguro(NOITES)};const ESTUDO=${seguro(ESTUDO)};`]]) html = html.split(k).join(v);
const saida = R("data/generated/termometro-pausa/Termometro_de_Pausa.html"); fs.writeFileSync(saida, html); console.log(saida, Math.round(html.length / 1024) + " KB", NOITES.length + " noites"); for (const a of acertos) console.log(" -", a[0] + ":", a[1]);
