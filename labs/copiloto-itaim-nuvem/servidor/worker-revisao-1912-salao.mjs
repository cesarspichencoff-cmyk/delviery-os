// Entrada da revisão 19/12-salao: a 09/12-ak inteira + Resultados do salão (salao-resultados-dia-1912.mjs).
//  · "Hoje até agora": a nuvem guarda os lançamentos e atendimentos de mesa vistos hoje, depois de cada leitura aceita
//    da ponte assinada (tabelas aditivas salao_dia_*_r1 no mesmo D1, criadas sob demanda).
//  · "Último fechamento": lê reader_daily_history_r76 (kind 'salon'), que a ponte já grava, e avisa os dias que faltam.
//  · Histórico por período: acervo fixo + dias encerrados do D1 depois dele (antes parava na data da última publicação).
// Nada muda em autenticação, ingestão, delivery, ações ou na revisão ak: esta camada só acrescenta a respostas 200.
// Se a entrada no ar já for posterior à ak, troque o import abaixo pela entrada vigente; o resto não depende dela.
import ak from './worker-revisao-0912-ak.mjs';
import {salaoResultadosDia} from './salao-resultados-dia-1912.mjs';
import {refinedHistoryPage, ultimoDiaDoAcervo} from './historico-r76-nav-view.mjs';
import {historyPage} from './previsao-r27-view.candidate.mjs';
import {archive} from './previsao-r27-refino-dados.mjs';

export default salaoResultadosDia(ak, {historico: {ultimoDiaDoAcervo, acervo: () => archive.days, pagina: (u, dias) => refinedHistoryPage(u, historyPage, {dias})}});
