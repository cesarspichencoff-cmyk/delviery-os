/**
 * Relatórios: histórico da loja por período (até 400 dias), a partir dos totais diários que o servidor soma.
 * Puro: recebe o resultado e devolve HTML. A cobertura é sempre dita (dias com dado, sem dado, incompletos,
 * sem salão); dia sem dado nunca vira zero; produto sem praça provada fica em "Praça a conferir".
 */
import { esc } from "../components/ui.js";

const numero = n => Number(n).toLocaleString("pt-BR");
const plural = (n, um, varios) => numero(n) + " " + (n === 1 ? um : varios);
const dataBR = d => d ? d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4) : "?";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DIA = 86_400_000;
const CANAIS = { salao: "salão", salao_balcao: "salão e balcão", ifood: "iFood", iFood: "iFood", delivery_proprio: "entrega própria",
  delivery_outros: "outros deliveries", retirada: "retirada", outros: "outras origens" };
const iso = t => new Date(t).toISOString().slice(0, 10);

/** Atalhos de período a partir de hoje em São Paulo (UTC-3). Todos terminam ontem: o dia corrente ainda não fechou. */
export function atalhosDePeriodo(agora = Date.now()) {
  const hoje = iso(agora - 3 * 3_600_000);
  const ontem = iso(Date.parse(hoje + "T12:00:00Z") - DIA);
  const menos = n => iso(Date.parse(ontem + "T12:00:00Z") - (n - 1) * DIA);
  const [a, m] = hoje.split("-").map(Number);
  const inicioDoMes = hoje.slice(0, 8) + "01";
  const mesPassadoFim = iso(Date.parse(inicioDoMes + "T12:00:00Z") - DIA);
  const mesPassadoIni = mesPassadoFim.slice(0, 8) + "01";
  return [
    { id: "ontem", rotulo: "Ontem", de: ontem, ate: ontem },
    { id: "7", rotulo: "7 dias", de: menos(7), ate: ontem },
    { id: "30", rotulo: "30 dias", de: menos(30), ate: ontem },
    ...(inicioDoMes <= ontem ? [{ id: "mes", rotulo: "Este mês", de: inicioDoMes, ate: ontem }] : []),
    { id: "mes-passado", rotulo: MESES[(m + 10) % 12] + "/" + (m === 1 ? a - 1 : a), de: mesPassadoIni, ate: mesPassadoFim },
    { id: "12m", rotulo: "12 meses", de: menos(365), ate: ontem },
  ];
}

function barras(linhas, valor, rotulo, detalhe) {
  const max = Math.max(1, ...linhas.map(valor));
  return '<ul class="rel-barras">' + linhas.map(l => '<li><span class="rel-barras__rotulo">' + esc(rotulo(l)) + '</span>' +
    '<span class="rel-barras__trilho"><span class="rel-barras__barra" style="width:' + (Math.round(valor(l) / max * 1000) / 10) + '%"></span></span>' +
    '<span class="rel-barras__valor">' + esc(detalhe(l)) + "</span></li>").join("") + "</ul>";
}

/** Série do período: por dia até 62 dias; acima disso, por mês. Dia sem dado aparece como "sem dado". */
function serieDoPeriodo(h) {
  if (h.serie.length <= 62) {
    return barras(h.serie, d => d.itens ?? 0, d => d.dia.slice(8, 10) + "/" + d.dia.slice(5, 7),
      d => d.itens == null ? "sem dado" : plural(d.itens, "item", "itens"));
  }
  const meses = new Map();
  for (const d of h.serie) {
    const k = d.dia.slice(0, 7);
    const m = meses.get(k) ?? { k, itens: 0, pedidos: 0, dias: 0, sem: 0 };
    if (d.itens == null) m.sem++; else { m.itens += d.itens; m.pedidos += d.pedidos ?? 0; m.dias++; }
    meses.set(k, m);
  }
  // Mês que entra pela metade no período diz quantos dias tem: não parece um mês fraco.
  const diasDoMes = k => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7), 0)).getUTCDate();
  return barras([...meses.values()], m => m.itens, m => MESES[+m.k.slice(5) - 1] + "/" + m.k.slice(2, 4),
    m => plural(m.itens, "item", "itens") + (m.dias + m.sem < diasDoMes(m.k) ? " · " + plural(m.dias + m.sem, "dia", "dias") + " no período" : "") +
      (m.sem ? " · " + m.sem + " sem dado" : ""));
}

export function telaRelatorios(h, parametros, rota, agora = Date.now()) {
  const atalhos = atalhosDePeriodo(agora);
  const de = parametros.get("historico_de"), ate = parametros.get("historico_ate");
  const link = a => "#" + rota + "&menu=relatorios&historico_de=" + a.de + "&historico_ate=" + a.ate;
  const atual = a => h?.disponivel && h.de === a.de && h.ate === a.ate;
  const periodo = '<nav class="turno-abas rel-periodos" aria-label="Período">' + atalhos.map(a => '<a href="' + esc(link(a)) + '"' +
    (atual(a) ? ' aria-current="page"' : "") + ">" + esc(a.rotulo) + "</a>").join("") + "</nav>" +
    '<form class="rel-livre" data-periodo-historico><label>De <input type="date" name="de" value="' + esc(h?.de ?? de ?? "") + '" required></label>' +
    '<label>Até <input type="date" name="ate" value="' + esc(h?.ate ?? ate ?? "") + '" required></label><button type="submit">Ver período</button></form>';
  if (!h) return periodo + '<p role="status">Relatórios indisponíveis nesta leitura.</p>';
  if (!h.disponivel) return periodo + '<section class="turno-dados" data-estado="indisponivel" role="status"><strong>' + esc(h.titulo) + "</strong> · " + esc(h.explicacao) + "</section>";
  const c = h.cobertura, t = h.totais;
  const faltas = [];
  if (c.dias_com_dado < c.dias_no_periodo) faltas.push(plural(c.dias_no_periodo - c.dias_com_dado, "dia sem dado", "dias sem dado") +
    (c.sem_dado.length ? " (" + c.sem_dado.slice(0, 6).map(d => d.slice(8, 10) + "/" + d.slice(5, 7)).join(", ") + (c.sem_dado.length > 6 ? "…" : "") + ")" : "") + ": fora das somas, não contam como zero");
  if (c.dias_incompletos) faltas.push(plural(c.dias_incompletos, "dia incompleto", "dias incompletos") + " na extração");
  if (c.dias_sem_salao) faltas.push(plural(c.dias_sem_salao, "dia", "dias") + " só com delivery (sem salão na fonte)");
  if (c.dias_ilegiveis) faltas.push(plural(c.dias_ilegiveis, "arquivo diário ilegível", "arquivos diários ilegíveis") + ", fora das somas");
  const estado = '<section class="turno-dados" data-estado="' + (faltas.length ? "parcial" : "completa") + '" role="status"><strong>' +
    esc(dataBR(h.de) + " a " + dataBR(h.ate)) + "</strong> · " + esc(c.dias_com_dado + " de " + c.dias_no_periodo + " dias com dado") +
    " · histórico disponível de " + esc(dataBR(c.primeiro_dia)) + " a " + esc(dataBR(c.ultimo_dia)) +
    (faltas.length ? '<ul class="turno-lista">' + faltas.map(f => "<li>" + esc(f) + "</li>").join("") + "</ul>" : "") +
    (c.fontes.length ? '<p class="turno-legenda">Fonte: ' + esc(c.fontes.join(", ")) + ". Só totais: nenhum cliente nem pedido individual.</p>" : "") + "</section>";
  if (!c.dias_com_dado) return periodo + estado + "<p>Nenhum dia com dado neste período.</p>";
  const media = Math.round(t.itens / c.dias_com_dado);
  // "Cancelados" só quando a fonte sabe cancelar; sem isso, o cartão não aparece (nunca um zero inventado).
  const cartoes = '<div class="rel-cartoes">' + [["Itens", numero(t.itens)], ["Pedidos", numero(t.pedidos)], ["Itens por dia com dado", numero(media)],
    ...(t.itens_cancelados != null ? [["Itens cancelados", numero(t.itens_cancelados)]] : [])]
    .map(([r, v]) => '<div class="rel-cartao"><span>' + esc(r) + "</span><strong>" + esc(v) + "</strong></div>").join("") + "</div>" +
    (Object.keys(t.por_canal).length ? '<p class="turno-legenda">Pedidos por canal: ' + esc(Object.entries(t.por_canal).map(([k, v]) => (CANAIS[k] ?? k) + " " + numero(v)).join(" · ")) + "</p>" : "") +
    (t.itens_estado_x ? '<p class="turno-legenda">Inclui ' + esc(plural(t.itens_estado_x, "item", "itens")) + " em " + esc(plural(t.comandas_estado_x ?? 0, "comanda", "comandas")) +
      " com estado X na Teknisa: pode ser cancelamento, mas a fonte não separa, então não foram descontados.</p>" : "");
  const pracas = "<section><h3>Praças · itens que saíram</h3>" + barras(h.pracas, p => p.itens, p => p.rotulo, p => numero(p.itens) + " · " + p.pct.toLocaleString("pt-BR") + "%") +
    (h.pracas.some(p => p.praca === null) ? '<p class="turno-legenda">"Praça a conferir": produto sem praça provada na classificação; a quantidade está dita, sem chute por nome parecido.</p>' : "") + "</section>";
  const produtos = "<section><h3>Produtos que mais saíram</h3><ol class=\"rel-produtos\">" + h.produtos.map(p => "<li><span>" + esc(p.nome) + ' <small>' + esc(p.praca) +
    "</small></span><strong>" + esc(numero(p.quantidade)) + "</strong></li>").join("") + "</ol></section>";
  const horas = h.por_hora.length ? "<section><h3>Itens por hora do pedido</h3>" + barras(h.por_hora, x => x.itens, x => String(x.hora).padStart(2, "0") + "h",
    x => plural(x.itens, "item", "itens")) + "</section>" : "";
  const semana = "<section><h3>Média de itens por dia da semana</h3>" + barras(h.por_dia_da_semana.filter(s => s.dias), s => s.itens / s.dias, s => s.dia,
    s => numero(Math.round(s.itens / s.dias)) + " · " + plural(s.dias, "dia", "dias")) + "</section>";
  const serie = "<section><h3>" + (h.serie.length <= 62 ? "Dia a dia" : "Mês a mês") + "</h3>" + serieDoPeriodo(h) + "</section>";
  const conferir = h.a_conferir.length ? '<details class="turno-produto" id="rel-a-conferir"><summary>Produtos com praça a conferir · ' + h.a_conferir.length +
    '</summary><ol class="rel-produtos">' + h.a_conferir.map(p => "<li><span>" + esc(p.nome) + "</span><strong>" + esc(numero(p.quantidade)) + "</strong></li>").join("") + "</ol></details>" : "";
  return '<div class="relatorios">' + periodo + estado + cartoes + pracas + produtos + serie + horas + semana + conferir + "</div>";
}
