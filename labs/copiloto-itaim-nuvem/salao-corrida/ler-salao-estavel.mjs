// Salão (06/12): releitura LIMITADA quando a própria lerSalao acusa leitura rasgada entre o recibo e o feed.
//
// Causa medida no caixa: cada arquivo já é publicado de forma atômica (temporário + Replace/rename), mas são DOIS
// arquivos, em dois momentos: o coletor troca o latest.json (~:03 de cada minuto) e o materializador troca o
// latest-feed.json 1–2 s depois. A lerSalao já confere se as duas pontas são da MESMA geração (cursor com o SHA do
// recibo, digest do recibo no feed, releitura final dos dois arquivos) e, se algo mudou no meio, devolve UNKNOWN
// (SOURCE_CHANGED, CURSOR, RECEIPT, FILE, READ_OR_PARSE_FAILED). Ela detecta certo, mas desiste no primeiro ciclo.
//
// Aqui: SÓ esses motivos transitórios disparam nova leitura, no máximo três, com espera curta e crescente; quem decide
// se a nova leitura vale continua sendo a lerSalao, com as mesmas conferências de geração. Qualquer outro motivo
// (feed velho, erro do produtor, adiado, sem captura, catching up) volta na hora, igual a hoje. A resposta é a MESMA
// forma de objeto da lerSalao: nenhum campo novo, para os leitores e contratos existentes.
//
// Orçamento: a soma das esperas (1,85 s) cobre o intervalo medido entre o latest.json e o feed no laboratório do caixa
// (1,58–1,66 s em 40 gerações, 06/12). Com [250, 600] (0,85 s) sobraram 2 de 28 leituras rasgadas.
//
// Prazo: a ponte mata a captura em 8 s, e a captura do expediente com delivery (r77c) já levou 2,2–7,1 s medidos no
// caixa. `ate` (epoch ms) proíbe qualquer espera que termine depois dele: sem folga, volta o UNKNOWN de hoje, nunca um
// SOURCE_TIMEOUT que derrubaria a captura inteira.
export const TRANSITORIOS = Object.freeze(['SOURCE_CHANGED', 'CURSOR', 'RECEIPT', 'FILE', 'READ_OR_PARSE_FAILED']);
export const ESPERAS_MS = Object.freeze([250, 600, 1000]);
const dormir = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** lerSalao(raiz, agora) → objeto. `agora` é chamado a cada tentativa. `aoReler(motivo, tentativa)` só observa. */
export function lerSalaoEstavel(lerSalao, raiz, agora = Date.now, { esperas = ESPERAS_MS, aoReler = null, espera = dormir, ate = Infinity, relogio = Date.now } = {}) {
  let r = lerSalao(raiz, agora());
  for (let i = 0; i < esperas.length && r?.status === 'UNKNOWN' && TRANSITORIOS.includes(r.reason) && relogio() + esperas[i] <= ate; i++) {
    if (aoReler) aoReler(r.reason, i + 1);
    espera(esperas[i]);
    r = lerSalao(raiz, agora());
  }
  return r;
}
