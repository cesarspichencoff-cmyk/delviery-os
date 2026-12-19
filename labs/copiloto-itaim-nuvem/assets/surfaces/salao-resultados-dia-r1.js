// Resultados do salão · r1 (19/12). Dois blocos, nessa ordem: o dia de hoje até agora e o último fechamento.
// Só mostra o que a nuvem guardou da leitura (salao.dia) e o que a ponte do caixa fechou (salao.fechamento).
// Nunca estima: quando falta dado, diz o que falta. Não é fechamento financeiro.
import {esc} from "../components/ui.js";

const n = x => typeof x === "number" && Number.isFinite(x) ? new Intl.NumberFormat("pt-BR", {maximumFractionDigits: 1}).format(x) : "—";
const hora = t => Number.isFinite(t) ? new Intl.DateTimeFormat("pt-BR", {timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit"}).format(t) : "—";
const ddmm = d => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) ? d.slice(8, 10) + "/" + d.slice(5, 7) : "—";
const semana = d => {try {return new Intl.DateTimeFormat("pt-BR", {timeZone: "UTC", weekday: "long"}).format(new Date(d + "T12:00:00Z"));} catch {return "";}};
const lista = xs => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " e " + xs.at(-1);
const metric = (rotulo, valor) => '<div><small>' + esc(rotulo) + '</small><b>' + esc(valor) + '</b></div>';

export function blocoHoje(dia, agora) {
 if (!dia || typeof dia !== "object") return '<section class="salon-table-card" data-salao-dia="indisponivel"><h3>Hoje até agora</h3><p>O resultado do dia está indisponível agora. Nenhum número foi estimado.</p></section>';
 const titulo = '<h3>Hoje até agora · ' + esc(semana(dia.dia)) + ' ' + esc(ddmm(dia.dia)) + '</h3>';
 if (dia.status === "SEM_OBSERVACAO") return '<section class="salon-table-card" data-salao-dia="sem-observacao">' + titulo + '<p>A leitura do salão ainda não registrou nada hoje.</p></section>';
 if (dia.status !== "OBSERVED_PARTIAL") return '<section class="salon-table-card" data-salao-dia="indisponivel">' + titulo + '<p>O resultado do dia está indisponível agora. Nenhum número foi estimado.</p></section>';
 const c = dia.cobertura ?? {}, avisos = [];
 if (c.lacuna_relevante) avisos.push('A leitura ficou até ' + esc(n(c.maior_lacuna_min)) + ' min sem dados hoje. Pode faltar lançamento desse intervalo.');
 if (dia.sem_identificacao > 0) avisos.push(esc(n(dia.sem_identificacao)) + ' lançamento(s) vieram sem identificação da fonte e foram contados uma vez.');
 if (dia.mesas > 0 && dia.mesas_sem_pessoas > 0) avisos.push(esc(n(dia.mesas_sem_pessoas)) + ' mesa(s) sem número de pessoas informado.');
 const top = Array.isArray(dia.mais_pedidos) ? dia.mais_pedidos.slice(0, 5) : [];
 return '<section class="salon-table-card" data-salao-dia="parcial">' + titulo +
  '<div class="sv-metrics">' + metric("Itens lançados", n(dia.itens)) + metric("Mesas atendidas", n(dia.mesas)) + metric("Pessoas", dia.pessoas == null ? "—" : n(dia.pessoas)) + '</div>' +
  '<p>Almoço <b>' + esc(n(dia.turnos?.almoco)) + '</b> · Jantar <b>' + esc(n(dia.turnos?.jantar)) + '</b> · Outros horários <b>' + esc(n(dia.turnos?.outros)) + '</b></p>' +
  (top.length ? '<p><small>Mais pedidos</small><br>' + top.map(x => esc(x.nome ?? ("SKU " + x.sku)) + ' <b>' + esc(n(x.quantidade)) + '</b>').join(" · ") + '</p>' : '') +
  avisos.map(a => '<p class="sv-alert">' + a + '</p>').join("") +
  '<small>Atualizado às ' + esc(hora(c.ultima)) + '. Conta só o que a leitura viu desde ' + esc(hora(c.primeira)) + '. Não é o fechamento do caixa.</small></section>';
}

export function blocoFechamento(f) {
 if (!f || typeof f !== "object" || f.status === "INDISPONIVEL") return '<section class="salon-table-card" data-salao-fechamento="indisponivel"><h3>Último fechamento</h3><p>Os fechamentos estão indisponíveis agora.</p></section>';
 if (f.status === "SEM_FECHAMENTO") return '<section class="salon-table-card" data-salao-fechamento="ausente"><h3>Último fechamento</h3><p class="sv-alert">Nenhum fechamento do salão chegou de ' + esc(ddmm(f.janela_de)) + ' a ' + esc(ddmm(f.janela_ate)) + '. O envio do computador do caixa precisa ser conferido.</p></section>';
 if (f.status !== "FECHAMENTO_OBSERVADO") return '';
 const falta = Array.isArray(f.faltando) ? f.faltando : [];
 return '<section class="salon-table-card" data-salao-fechamento="' + (falta.length ? "atrasado" : "em-dia") + '"><h3>Último fechamento · ' + esc(semana(f.dia)) + ' ' + esc(ddmm(f.dia)) + '</h3>' +
  (falta.length ? '<p class="sv-alert">O fechamento de ' + esc(lista(falta.map(ddmm))) + ' ainda não chegou. Os números abaixo são de ' + esc(ddmm(f.dia)) + '.</p>' : '') +
  '<div class="sv-metrics">' + metric("Vendas de mesa", n(f.vendas)) + metric("Itens", n(f.itens)) + metric("Sem horário validado", n(f.sem_horario)) + '</div>' +
  '<p>Almoço <b>' + esc(n(f.almoco)) + '</b> · Jantar <b>' + esc(n(f.jantar)) + '</b> · Outros horários <b>' + esc(n(f.outros)) + '</b></p>' +
  '<small>Fechamento observado pela ponte do caixa: itens sem taxa, cobertura parcial. Não é fechamento financeiro.</small></section>';
}

export function resultadosDoDia(salao, agora) {
 return blocoHoje(salao?.dia, agora) + blocoFechamento(salao?.fechamento);
}
