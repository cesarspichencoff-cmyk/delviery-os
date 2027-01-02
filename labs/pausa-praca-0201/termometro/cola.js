/* Termômetro de pausa na tela do Itaim. Vai colado no fim do /operacao-real.js e usa os nomes daquele módulo:
   data, params, relogioReal, setorAtual, updateAgora, exiting, sessionUnavailable.
   Só lê o que a tela já recebeu. Não faz pedido à rede, não grava no servidor, não pausa nada.
   T = motor.js · P = pracas.js · F = fala.js · HISTORICO = precedentes reais (montar.js). */
const MEMORIA = "tata-termometro-v1", VELHA = 180000, PRACA = "#/copiloto?unidade=ITAIM&menu=pracas&area=";
const loja = T.novaSessao(), pracas = P.novaSessao(), inicio = relogioReal();
let vista = 0, r = null, a = null, alvo = null, linha = null, escrito = "";

// Memória do aparelho: recarregar a página no meio do jantar não repete o aviso nem esquece o ritmo da noite.
try {
  const m = JSON.parse(localStorage.getItem(MEMORIA));
  if (m.versao === T.PARAMETROS.versao) { Object.assign(loja, m.loja, { pedidos: new Map(m.loja.pedidos) }); Object.assign(pracas, m.pracas); }
} catch {}
function guardar() {
  const { p, pedidos, ...l } = loja, { L, ...q } = pracas;
  try { localStorage.setItem(MEMORIA, JSON.stringify({ versao: p.versao, loja: { ...l, pedidos: [...pedidos] }, pracas: q })); } catch {}
}

// Cada leitura nova da cozinha passa uma vez pelo motor, com a hora da própria leitura. Três minutos sem nenhuma: sem leitura.
function ler() {
  const agora = relogioReal(), fonte = data?.production_tv;
  if (fonte?.status === "OBSERVED_PARTIAL" && fonte.source_at > vista && agora - fonte.source_at <= VELHA) {
    vista = fonte.source_at;
    const l = T.doDeliveryOS(data, vista);
    for (const x of l.em_preparo) x.id = x.id.slice(0, 16);
    r = T.observar(loja, l);
    const q = P.doDeliveryOS(data);
    a = P.observar(pracas, { dia: l.dia, t: l.t, ...q }, r); alvo = P.alvo(q);
    guardar();
  } else if (agora - Math.max(vista, inicio) > VELHA) { r = T.observar(T.novaSessao(), T.doDeliveryOS(null, agora)); a = alvo = null; }
  linha = r && !exiting && !sessionUnavailable ? F.linha(r, a, HISTORICO, alvo) : null;
}

// Na Agora, sempre presente. Nas outras telas do delivery, só quando há o que decidir, e menor. Nunca em TV nem no salão.
function onde() {
  const p = params(), menu = p.get("menu") ?? "agora";
  if (p.has("tela") || setorAtual() === "salao") return null;
  return !location.hash.startsWith("#/entregas") && (["agora", "acoes"].includes(menu) || menu === "mapa" && !p.get("area")) ? "agora" : p.get("area") ?? "outra";
}
const casa = document.createElement("section");
casa.id = "termometro-pausa"; casa.hidden = true; casa.setAttribute("aria-label", "Termômetro de pausa");
const frase = x => x.replace(/[&<>"]/g, c => "&#" + c.charCodeAt(0) + ";"), paragrafos = v => v.map(x => "<p>" + frase(x) + "</p>").join("");
function pintar() {
  const lugar = onde(), l = lugar === "agora" || lugar && linha?.tipo === "foco" ? linha : null, html = !l ? "" : l.tipo === "clima"
    ? "<p><i></i><b>" + frase(l.titulo) + "</b> " + frase(l.texto.join(" ")) + "</p>"
    : "<h2>" + frase(l.titulo) + "</h2>" + paragrafos(l.texto) + (l.praca ? paragrafos([l.praca]) : "")
      + (l.area && l.area !== lugar ? '<a href="' + PRACA + l.area + '">Ver a praça</a>' : "")
      + (l.prova?.length ? "<details><summary>Como sei disso</summary>" + paragrafos(l.prova) + "</details>" : "");
  casa.hidden = !l; casa.dataset.tipo = l?.tipo ?? ""; casa.dataset.estado = l?.estado ?? ""; casa.dataset.onde = lugar === "agora" ? "agora" : "fora";
  if (html === escrito) return;
  const aberto = casa.querySelector("details")?.open;
  casa.innerHTML = escrito = html;
  if (aberto) casa.querySelector("details")?.setAttribute("open", "");
}

// No mapa, a luz vai para onde o aviso aponta: os pedidos em preparo ou a praça. Se já está acesa por outro motivo, fica como está.
function acender(html) {
  const no = linha?.estado === "pausar" && !linha.area ? "caixa" : linha?.estado === "pausar" ? linha.area : linha?.estado === "praca" ? linha.area : null; if (!no) return html;
  const t = document.createElement("template"); t.innerHTML = html;
  const c = t.content.querySelector('a.fluxo__celula[data-no="' + no + '"]'), praca = c?.closest(".fluxo__praca"); if (!c || c.dataset.brilho) return html;
  c.dataset.brilho = "atencao";
  if (praca) { praca.dataset.brilho = "atencao"; c.insertAdjacentHTML("beforebegin", '<span class="fluxo__selo">Conferir pausa</span>'); }
  return t.innerHTML;
}

// O site tem folhas de estilo que esta camada não conhece: o cartão começa do zero e só vale o que está aqui.
const estilo = document.createElement("style");
estilo.textContent = "#termometro-pausa,#termometro-pausa *{all:revert}"
  + "#termometro-pausa{margin:0 0 14px;font:400 16px/1.45 var(--org-interface,system-ui,sans-serif);color:var(--org-verde-texto,#bfcbb2)}"
  + "#termometro-pausa[hidden]{display:none}"
  + "#termometro-pausa p{margin:0}"
  + "#termometro-pausa b{margin-right:.3em;font-weight:600;color:var(--org-creme,#f2ebd9)}"
  + "#termometro-pausa i{display:inline-block;width:9px;height:9px;margin-right:9px;border-radius:50%;background:var(--org-vivo,#8cc63f)}"
  + "#termometro-pausa:is([data-estado=enchendo],[data-estado=acima],[data-estado=segurar]) i{background:var(--org-ambar,#e0a25a)}"
  + "#termometro-pausa:is([data-estado=observando],[data-estado=sem_leitura]) i{background:none;box-shadow:inset 0 0 0 1.5px var(--org-falha-clara,#9aa7b0)}"
  + "#termometro-pausa[data-tipo=foco]{margin-bottom:18px;padding:18px 22px 20px;border-radius:14px;border-left:6px solid var(--org-ambar,#e0a25a);background:var(--org-ambar-veu-fraco,rgba(224,162,90,.2));color:var(--org-creme-3,#e9e2ce);font-size:18px}"
  + "#termometro-pausa[data-tipo=foco][data-estado=voltar]{border-color:var(--org-vivo,#8cc63f);background:var(--org-vivo-veu,rgba(140,198,63,.15))}"
  + "#termometro-pausa h2{margin:0 0 8px;font:600 clamp(26px,4vw,34px)/1.15 var(--org-serifa,Georgia,serif);color:var(--org-creme,#f2ebd9)}"
  + "#termometro-pausa[data-tipo=foco] p+p{margin-top:6px}"
  + "#termometro-pausa a{display:inline-flex;align-items:center;min-height:48px;margin:14px 18px 0 0;padding:0 22px;border-radius:999px;background:var(--org-creme,#f2ebd9);color:var(--org-fundo,#08130d);font-weight:600;text-decoration:none}"
  + "#termometro-pausa details{display:inline-block;font-size:16px}"
  + "#termometro-pausa details[open]{display:block}"
  + "#termometro-pausa summary{line-height:48px;cursor:pointer}"
  + "#termometro-pausa[data-tipo=foco][data-onde=fora]{padding:12px 18px 14px;font-size:16px}"
  + "#termometro-pausa[data-onde=fora] h2{margin-bottom:4px;font-size:22px}"
  + "#termometro-pausa[data-onde=fora] details{display:none}"
  + "@media print{#termometro-pausa{display:none!important}}";

const vizinho = document.getElementById("real-search") ?? document.getElementById("real-content");
if (vizinho) {
  document.head.append(estilo); vizinho.before(casa);
  const seguro = f => { try { return f(); } catch (e) { casa.dataset.falha = e.message; } }, passo = () => { ler(); pintar(); }, redesenhar = updateAgora;
  updateAgora = (conteudo, html) => { seguro(passo); redesenhar(conteudo, seguro(() => acender(html)) ?? html); };
  setInterval(() => { if (document.visibilityState === "visible") seguro(passo); }, 5000);
  addEventListener("hashchange", () => seguro(pintar));
}
