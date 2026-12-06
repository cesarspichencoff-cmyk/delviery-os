// Guarda de publicação da linhagem única do Worker tata-delivery-os (06/12-f).
//
// Por que: em 05/12 a Estação Tatá R6 publicou sobre a revisão d enquanto a e estava em preparo; se tivesse ficado no
// ar, teria desfeito o servidor da e. Um arquivo local não protege publicadores em computadores diferentes.
// A trava e a linhagem moram no próprio D1 de produção (delivery-os-itaim-access), que todo publicador já alcança
// pela mesma credencial do wrangler. Tabelas aditivas; o Worker não as lê.
//   publicacao_trava    — exclusão mútua com validade (uma publicação por vez; trava vencida pode ser retomada).
//   publicacao_linhagem — cada versão publicada: base, commit, manifesto, rótulo, estado. A cabeça ATIVA é a base
//                         obrigatória da próxima publicação; versão no ar diferente da cabeça = alguém publicou por
//                         fora → recusa.
// Uso: import {criarGuarda} ...; const g=criarGuarda({run,alvo,dono}); await g.adquirir(base) ... g.liberar().
export const schemaTrava = "CREATE TABLE IF NOT EXISTS publicacao_trava (alvo TEXT PRIMARY KEY, dono TEXT NOT NULL, base TEXT NOT NULL, desde INTEGER NOT NULL, expira_em INTEGER NOT NULL)";
export const schemaLinhagem = "CREATE TABLE IF NOT EXISTS publicacao_linhagem (version_id TEXT PRIMARY KEY, base_version TEXT NOT NULL, alvo TEXT NOT NULL, commit_git TEXT NOT NULL, manifesto_sha256 TEXT NOT NULL, rotulo TEXT NOT NULL, publicado_em INTEGER NOT NULL, estado TEXT NOT NULL CHECK(estado IN ('ATIVA','SUBSTITUIDA','REVERTIDA')))";
const ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/, SAFE = /^[A-Za-z0-9_.:@-]{1,80}$/, HEX = /^[a-f0-9]{7,64}$/;
const q = (v, re) => { if (!re.test(String(v))) throw Error('valor recusado na guarda: ' + v); return "'" + v + "'"; };

/** `sql(comando)` executa no D1 remoto e devolve as linhas (array). */
export function criarGuarda({ sql, alvo, dono, validadeMs = 20 * 60_000, agora = Date.now }) {
  q(alvo, SAFE); q(dono, SAFE);
  return {
    async preparar() { await sql(schemaTrava); await sql(schemaLinhagem); },
    async adquirir(base) {
      const t = agora();
      await sql(`INSERT INTO publicacao_trava(alvo,dono,base,desde,expira_em) VALUES(${q(alvo, SAFE)},${q(dono, SAFE)},${q(base, ID)},${t},${t + validadeMs}) ON CONFLICT(alvo) DO UPDATE SET dono=excluded.dono,base=excluded.base,desde=excluded.desde,expira_em=excluded.expira_em WHERE publicacao_trava.expira_em<${t}`);
      const r = await sql(`SELECT dono,base,expira_em FROM publicacao_trava WHERE alvo=${q(alvo, SAFE)}`);
      if (r[0]?.dono !== dono || r[0]?.base !== base) throw Error('TRAVA_OCUPADA por ' + (r[0]?.dono ?? '?') + ' até ' + new Date(r[0]?.expira_em ?? 0).toISOString());
      return r[0];
    },
    async aindaMinha() { const r = await sql(`SELECT dono,expira_em FROM publicacao_trava WHERE alvo=${q(alvo, SAFE)}`); return r[0]?.dono === dono && r[0].expira_em > agora(); },
    async liberar() { await sql(`DELETE FROM publicacao_trava WHERE alvo=${q(alvo, SAFE)} AND dono=${q(dono, SAFE)}`); },
    async cabeca() { const r = await sql(`SELECT version_id,base_version,commit_git,manifesto_sha256,rotulo,publicado_em FROM publicacao_linhagem WHERE alvo=${q(alvo, SAFE)} AND estado='ATIVA' ORDER BY publicado_em DESC`); if (r.length > 1) throw Error('LINHAGEM_AMBIGUA: ' + r.length + ' cabeças ATIVAS'); return r[0] ?? null; },
    /** Só na primeira vez: registra a versão no ar como origem da linhagem, com a procedência dada pelo humano/recibo. */
    async semear({ version, base, commit, manifesto, rotulo, publicado_em }) {
      if (await this.cabeca()) throw Error('LINHAGEM_JA_SEMEADA');
      await sql(`INSERT INTO publicacao_linhagem VALUES(${q(version, ID)},${q(base, ID)},${q(alvo, SAFE)},${q(commit, HEX)},${q(manifesto, HEX)},${q(rotulo, SAFE)},${Number(publicado_em)},'ATIVA')`);
    },
    async registrar({ version, base, commit, manifesto, rotulo }) {
      await sql(`INSERT INTO publicacao_linhagem VALUES(${q(version, ID)},${q(base, ID)},${q(alvo, SAFE)},${q(commit, HEX)},${q(manifesto, HEX)},${q(rotulo, SAFE)},${agora()},'ATIVA')`);
      await sql(`UPDATE publicacao_linhagem SET estado='SUBSTITUIDA' WHERE alvo=${q(alvo, SAFE)} AND version_id=${q(base, ID)} AND estado='ATIVA'`);
    },
    /** Rollback da própria publicação: ela vira REVERTIDA e a base volta a ser a cabeça. */
    async reverter({ version, base }) { await sql(`UPDATE publicacao_linhagem SET estado='REVERTIDA' WHERE alvo=${q(alvo, SAFE)} AND version_id=${q(version, ID)}`); await sql(`UPDATE publicacao_linhagem SET estado='ATIVA' WHERE alvo=${q(alvo, SAFE)} AND version_id=${q(base, ID)}`); },
  };
}
