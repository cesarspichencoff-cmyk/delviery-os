// Relatório do leitor (escalas/ler_escalas.py) -> SQL de importação para escala_ag (revisão 09/12-ag).
// O SQL sai num arquivo temporário que o publicador aplica e apaga; nem o JSON nem o SQL entram no Git (dados de pessoas).
// Mínimo necessário: quem trabalha no dia (nome como está na escala, função, turnos, marcas), folga só como contagem
// (nome '-'), extra como "Extra N" previsto, e o telefone 17–18h do Delivery. Desligado, não admitido, não necessário,
// não publicado, fechado, feriado, abono, férias, compensação e banco de horas inteiro NÃO são importados.
// node escalas/gerar-sql-escala.mjs <relatorio.json> <aprovado_por> <importado_em_ms> <saida.sql>
import fs from 'node:fs'; import crypto from 'node:crypto';
export const ROTULO = Object.freeze({
  delivery: 'Escala do Delivery · liberada para a equipe · RH validado (informado pela gestão)',
  salao: 'Escala do Salão 5×2 · ciclo de 6 semanas',
  sushibar_almoco: 'Escala do Sushibar · almoço · extras sujeitos a confirmação',
  sushibar_jantar: 'Escala do Sushibar · jantar · extras sujeitos a confirmação',
  servicos_gerais: 'Escala de Serviços Gerais · o PDF diz PROPOSTA; publicada por autorização do César (09/12)'
});
const q = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
export function linhasDaArea(area, a) {
  const out = [];
  for (const s of a.semanas) for (const d of s.datas) {
    let ordem = 0;
    for (const p of s.pessoas) {
      const c = p.dias[d]; if (!c) continue;
      const turnos = c.turnos.map(t => ({ de: t.de, ate: t.ate, vira_dia: !!t.vira_dia }));
      if (p.extra) { if (c.estado === 'trabalha') out.push({ dia: d, ordem: ordem++, nome: p.nome, funcao: '', estado: 'extra_previsto', turnos, marcas: [] }); continue; }
      if (c.estado === 'trabalha' || c.estado === 'bh_parcial') out.push({ dia: d, ordem: ordem++, nome: p.nome, funcao: p.funcao || '', estado: c.estado, turnos, marcas: c.marcas || [] });
      else if (c.estado === 'folga') out.push({ dia: d, ordem: ordem++, nome: '-', funcao: '', estado: 'folga', turnos: [], marcas: [] });
    }
    if (area === 'delivery' && a.telefone_17_18?.[d]) out.push({ dia: d, ordem: 900, nome: a.telefone_17_18[d], funcao: '', estado: 'telefone', turnos: [], marcas: [] });
  }
  return out;
}
export function gerarSQL(rel, aprovadoPor, importadoEm) {
  if (!aprovadoPor || aprovadoPor.length < 3) throw new Error('sem aprovação: aprovado_por obrigatório');
  if (rel.problemas?.length) throw new Error('relatório com problemas: ' + rel.problemas.length);
  const sql = [], resumo = {};
  for (const [area, a] of Object.entries(rel.areas)) {
    if (!ROTULO[area]) throw new Error('área desconhecida: ' + area);
    const datas = a.semanas.flatMap(s => s.datas).sort(), imp = crypto.createHash('sha256').update(area + ':' + a.sha256 + ':' + importadoEm).digest('hex').slice(0, 16);
    sql.push(`INSERT INTO escala_importacao_ag(importacao,area,arquivo_sha256,de,ate,rotulo,aprovado_por,importado_em) VALUES(${[imp, area, a.sha256, datas[0], datas.at(-1), ROTULO[area], aprovadoPor, importadoEm].map(q).join(',')});`);
    const ls = linhasDaArea(area, a);
    for (const l of ls) sql.push(`INSERT INTO escala_ag(importacao,dia,ordem,nome,funcao,estado,turnos,marcas) VALUES(${[imp, l.dia, l.ordem, l.nome, l.funcao, l.estado, JSON.stringify(l.turnos), JSON.stringify(l.marcas)].map(q).join(',')});`);
    resumo[area] = { importacao: imp, de: datas[0], ate: datas.at(-1), linhas: ls.length };
  }
  return { sql: sql.join('\n') + '\n', resumo };
}
if (process.argv[1] && process.argv[1].endsWith('gerar-sql-escala.mjs')) {
  const [rel, aprov, em, saida] = process.argv.slice(2);
  const { sql, resumo } = gerarSQL(JSON.parse(fs.readFileSync(rel, 'utf8')), aprov, Number(em));
  fs.writeFileSync(saida, sql); console.log(JSON.stringify(resumo));
}
