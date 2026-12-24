/* A folha das entregas, do dia ou do mês. As frases vêm prontas do servidor (pilot/day-report.ts e month-report.ts);
   aqui só se desenha. Tudo entra como texto, nunca como HTML. */
import { ensureAccess } from "../shared/access-gate.js";
import { api } from "../shared/client.js";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, ...kids) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.append(...kids.filter(Boolean));
  return n;
};
const long = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const noon = (day) => new Date(day + "T12:00:00Z");
const shift = (day, n) => new Date(noon(day).getTime() + n * 864e5).toISOString().slice(0, 10);

/** Vazio = hoje, ou o mês de ontem: quem decide é o servidor, porque a noite vira às 4h. */
const query = new URLSearchParams(location.search);
let monthly = query.has("mes"), chosen = query.get(monthly ? "mes" : "dia") || "";
let sheet = null, asked = 0;

/** "previsto 26 min" e "comanda 3" não se partem no fim da linha. */
const whole = (text) => text.replace(/previsto .+|comanda .+/g, (part) => part.replaceAll(" ", "\u00a0"));

/** Em cima, o pedido e o tempo que levou; embaixo, como terminou e o que era previsto. */
function line(x) {
  const said = el("span", "r-said", x.text);
  const more = [x.label && said, x.distance, x.detail && whole(x.detail)].filter(Boolean).flatMap((v, i) => i ? [" · ", v] : [v]);
  const li = el("li", null, el("time", null, x.at), el("i"),
    el("span", null, x.label ? el("strong", null, x.label) : said, more.length && el("small", null, ...more)),
    (x.took || x.expected) && el("span", "r-pace", el("b", null, x.took || "\u00a0"), x.expected && el("small", null, whole(x.expected))));
  li.dataset.mark = x.mark;
  return li;
}
const trip = (t) => el("ol", "r-trip", line(t.left), ...t.stops.map(line), t.back && line(t.back));

const shiftMonth = (month, n) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 15)).toISOString().slice(0, 7);
const block = (title, aside, ...body) => el("section", "r-block", el("header", null, el("h2", null, title), aside && el("p", null, aside)), el("div", null, ...body));
const dayLink = (day, ...kids) => { const a = el("a", null, ...kids); a.href = "?dia=" + day; return a; };

function drawDay(r) {
  const day = long.format(noon(r.day));
  $("dia").textContent = day[0].toUpperCase() + day.slice(1);
  document.title = `Quem levou o quê · ${r.day.split("-").reverse().join("/")}`;
  $("escolher").value = r.day;
  if (r.today) $("escolher").max = r.day;
  $("depois").disabled = $("hoje").disabled = r.today;
  $("motoboys").replaceChildren(...r.riders.map((m) => el("section", "r-block",
    el("header", null, el("h2", null, m.label), el("p", null, m.total), m.distance && el("p", "r-km", el("b", null, m.distance.text), m.distance.note)),
    el("div", "r-trips", ...m.trips.map(trip)))));
  return [el("ul", "r-loose", ...r.loose.orders.map((o) => el("li", null, el("strong", null, o.label), el("small", null, o.detail))))];
}

/** Do pedido aberto à porta: o creme é a espera na loja, o verde é a rua. A largura é o tempo, na mesma escala em todas as linhas. */
function paceRow(label, row, longest, strong) {
  const p = row.pace, part = (cls, min, text) => { const s = el("span", cls, el("b", null, text)); s.style.width = (100 * min) / longest + "%"; return s; };
  const bar = p ? el("span", "m-bar", part("m-in", p.wait_min, p.wait), part("m-out", p.road_min, p.road)) : el("span", "m-few", "Poucas entregas para medir");
  const li = el("li", strong ? "m-month" : null, el("strong", null, label), bar, el("small", null, row.covered));
  if (p) { bar.setAttribute("role", "img"); bar.setAttribute("aria-label", bar.title = `${p.wait} na loja e ${p.road} na rua`); }
  return li;
}

function drawMonth(r) {
  $("dia").textContent = r.title;
  document.title = `O mês das entregas · ${r.month.slice(5)}/${r.month.slice(0, 4)}`;
  $("escolher-mes").value = r.month;
  if (r.current) $("escolher-mes").max = r.month;
  $("depois").disabled = r.current;
  const { month, weeks } = r.pace, longest = Math.max(1, ...[month, ...weeks.map((w) => w.pace)].map((p) => p ? p.wait_min + p.road_min : 0));
  $("motoboys").replaceChildren(...[
    month && block("Do pedido à porta", "O tempo típico, da comanda aberta até a entrega.",
      el("p", "m-key", el("i", "m-in"), "na loja", el("i", "m-out"), "na rua"),
      el("ul", "m-pace", paceRow("O mês", { pace: month, covered: r.pace.covered }, longest, true), ...weeks.map((w) => paceRow(w.label, w, longest))),
      month.expected && el("p", "r-note", month.expected[0].toUpperCase() + month.expected.slice(1) + ".")),
    (r.findings.length || r.calm || r.unknown) && block("O que o mês mostra", null,
      el("div", "m-finds", ...r.findings.map((f) => el("div", "m-found", el("h3", null, f.title), el("p", null, f.detail, f.day && " ", f.day && dayLink(f.day, "Abrir o dia.")), f.act && el("p", "m-act", f.act)))),
      ...[r.calm, r.unknown].map((t) => t && el("p", "r-note", t))),
    r.riders.length && block("Cada motoboy", null, el("ul", "m-riders", ...r.riders.map((m) => el("li", null, el("strong", null, m.label),
      ...[m.total, m.road, m.distance].map((x) => x && el("span", null, x.text, x.note && el("small", null, x.note))))))),
    r.slowest.length && block("Os que mais demoraram", null, el("ul", "m-slow", ...r.slowest.map((x) => el("li", null, el("b", null, x.total), el("span", null, dayLink(x.day, `${x.when}, ${x.label}`), el("small", null, x.detail)))))),
  ].filter(Boolean));
  return [el("p", "m-days", ...r.loose.days.map((d) => { const a = dayLink(d.day, d.label, " ", el("b", null, String(d.count))); a.setAttribute("aria-label", `Dia ${d.label}: ${d.count} sem motoboy`); return a; }))];
}

function draw(r) {
  sheet = r;
  const loose = r.loose, link = el("a", null, loose.title + ".");
  link.href = "#sem-motoboy";
  const body = monthly ? drawMonth(r) : drawDay(r);
  $("resumo").replaceChildren(r.summary, ...(loose.mark === "attention" ? [" ", link] : []));
  const box = $("sem-motoboy");
  box.hidden = !loose.title;
  box.dataset.mark = loose.mark;
  box.replaceChildren(el("header", null, el("h2", null, loose.title)), el("div", null, ...body, loose.note && el("p", "r-note", loose.note)));
  $("notas").textContent = r.notes.join(" ");
  $("lido").textContent = `Lido às ${clock.format(new Date())}.`;
}

/** O cabeçalho do período escolhido, antes de a resposta chegar. */
function frame() {
  $("titulo").textContent = monthly ? "O mês das entregas" : "Quem levou o quê";
  $("folha").classList.toggle("r-month", monthly);
  $("ver-dia").setAttribute("aria-pressed", String(!monthly));
  $("ver-mes").setAttribute("aria-pressed", String(monthly));
  $("escolher").hidden = $("hoje").hidden = monthly;
  $("escolher-mes").hidden = !monthly;
  $("antes").setAttribute("aria-label", monthly ? "Mês anterior" : "Dia anterior");
  $("depois").setAttribute("aria-label", monthly ? "Mês seguinte" : "Dia seguinte");
}

function clear(message) {
  sheet = null;
  $("motoboys").replaceChildren();
  $("sem-motoboy").hidden = true;
  $("dia").textContent = $("notas").textContent = $("lido").textContent = "";
  $("hoje").disabled = !monthly && !chosen;
  $("resumo").textContent = message;
}

/** `quiet`: releitura automática. Se falhar, a folha que já está na tela continua, dizendo de que hora é. */
async function open(quiet = false) {
  const mine = ++asked;
  try {
    const r = await api(monthly ? "/api/month-report" + (chosen ? "?month=" + encodeURIComponent(chosen) : "") : "/api/day-report" + (chosen ? "?day=" + encodeURIComponent(chosen) : ""));
    if (mine === asked) draw(r);
  } catch (e) {
    if (mine !== asked) return;
    if (quiet && sheet) { $("lido").textContent = $("lido").textContent.replace(/( Sem conexão agora\.)?$/, " Sem conexão agora."); return; }
    clear(e.status >= 400 && e.status < 500 ? e.message : `Não consegui abrir este ${monthly ? "mês" : "dia"}. Tente de novo em instantes.`);
  }
}

function go(when, month = monthly) {
  const turned = month !== monthly;
  monthly = month;
  chosen = when;
  history.replaceState(null, "", monthly ? "?mes=" + when : when ? "?dia=" + when : location.pathname);
  frame();
  if (turned) clear(monthly ? "Lendo o mês inteiro. Na primeira vez leva alguns segundos." : "Abrindo a folha do dia…");
  void open();
}
$("ver-dia").addEventListener("click", () => monthly && go("", false));
$("ver-mes").addEventListener("click", () => !monthly && go(sheet && !sheet.today ? sheet.day.slice(0, 7) : "", true));
$("antes").addEventListener("click", () => sheet && go(monthly ? shiftMonth(sheet.month, -1) : shift(sheet.day, -1)));
$("depois").addEventListener("click", () => sheet && go(monthly ? shiftMonth(sheet.month, 1) : shift(sheet.day, 1)));
$("hoje").addEventListener("click", () => go(""));
for (const id of ["escolher", "escolher-mes"]) $(id).addEventListener("change", (e) => e.target.value && go(e.target.value));
$("imprimir").addEventListener("click", () => window.print());
frame();

ensureAccess({ gateBefore: $("folha"), hideWhileLocked: true, logoutIn: $("ir") }).then((actor) => {
  if (!actor) return;
  if (monthly) clear("Lendo o mês inteiro. Na primeira vez leva alguns segundos.");
  void open();
  // O mês só conta dia fechado: não muda enquanto está na tela.
  const again = () => { if (!document.hidden && (!sheet || (!monthly && sheet.today))) void open(true); };
  setInterval(again, 60_000);
  document.addEventListener("visibilitychange", again);
});
