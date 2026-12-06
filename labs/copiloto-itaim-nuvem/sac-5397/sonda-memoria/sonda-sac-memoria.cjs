'use strict';
// SÓ LEITURA: uma passada do SAC pela memória da página no caixa (módulo instalável, pasta claude-0612\sac-loja), montada
// pelo mesmo montador da /api/sac/chat. Sai só contagens e estados: nenhum código, texto, nome ou url.
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const D = path.join(__dirname, '..', 'sac-loja');
(async () => {
  const t0 = Date.now(), { criarLeitorMemoria } = require(path.join(D, 'sac-memoria-5397.cjs'));
  const robo = await criarLeitorMemoria({ dir: D })();
  const { montarSacChat } = await import(pathToFileURL(path.join(D, 'sac-chat-r115.mjs')).href);
  const v = montarSacChat(robo, { now: Date.now() });
  const out = { em: new Date().toISOString(), ms: Date.now() - t0, cobertura: robo.cobertura, motivo_robo: robo.motivo || null, gaveta_aberta: robo.gaveta_aberta ?? null,
    estado_leitura: v.estado_leitura, motivo: v.motivo, fonte_loja: v.proveniencia?.fonte ?? null, contagens: v.contagens ?? null,
    com_codigo: (v.previas || []).filter(p => p.codigo).length, autores: (v.previas || []).reduce((a, p) => (a[p.autor] = (a[p.autor] || 0) + 1, a), {}),
    trecho_vazio: (v.previas || []).every(p => p.trecho === '') };
  fs.writeFileSync(path.join(__dirname, 'SONDA_SAC_MEMORIA.json'), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out));
})().catch(e => console.log('ERRO ' + e.message));
