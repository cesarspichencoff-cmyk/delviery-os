'use strict';
// Manifestos de partida do caixa (César, 07/12: "alterações legítimas de arquivos atualizam seus manifestos").
// Hoje um componente confere arquivos ao ligar: a 5298 (servir-5298.cjs confere cada arquivo de copiloto/ contra
// instalacao.json e se recusa a subir se um divergir). A guarda fica como está. O que muda é quem instala:
//   escrever(destino, conteudo, origem) → grava o arquivo (atômico) e, se ele estiver num manifesto, atualiza a linha
//   dele no mesmo passo (cópia do manifesto antes, escrita atômica, releitura conferida). Se a conferência final
//   falhar, devolve arquivo e manifesto como estavam.
//   conferir() → divergências de cada manifesto agora, sem esperar o computador reiniciar.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const R5298 = 'C:\\Users\\Tata\\DeliveryOS-ReaderV3-Preflight\\Revisao-Copiloto-Relatorios-20261120';
const MANIFESTOS = [{ id: '5298', recibo: path.join(R5298, 'instalacao.json'), raiz: path.join(R5298, 'copiloto') }];
const BK = 'C:\\Users\\Tata\\DeliveryOS-Ensaio\\claude-0612\\manifestos-backup';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const norm = p => path.resolve(p).toLowerCase();
const atomico = (f, b) => { const t = f + '.' + process.pid + '.tmp'; fs.writeFileSync(t, b); fs.renameSync(t, f); };

function localizar(destino, manifestos = MANIFESTOS) {
  for (const m of manifestos) {
    const rel = path.relative(m.raiz, destino);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return { m, nome: rel.split(path.sep).join('/') };
  }
  return null;
}

function conferir(manifestos = MANIFESTOS) {
  return manifestos.map(m => {
    let recibo; try { recibo = JSON.parse(fs.readFileSync(m.recibo, 'utf8')); } catch (e) { return { id: m.id, ok: false, erro: 'RECIBO_ILEGIVEL ' + (e.code || e.message) }; }
    const divergentes = [];
    for (const f of recibo.files || []) {
      let h = 'AUSENTE'; try { h = sha(fs.readFileSync(path.join(m.raiz, f.name))); } catch {}
      if (h !== f.sha) divergentes.push({ nome: f.name, atual: h.slice(0, 12), recibo: String(f.sha).slice(0, 12) });
    }
    return { id: m.id, ok: divergentes.length === 0 && (recibo.files || []).length > 0, arquivos: (recibo.files || []).length, divergentes };
  });
}

function escrever(destino, conteudo, origem, { manifestos = MANIFESTOS, bk = BK } = {}) {
  const b = Buffer.isBuffer(conteudo) ? conteudo : Buffer.from(conteudo);
  const alvo = localizar(destino, manifestos);
  if (!alvo) { atomico(destino, b); return { manifesto: null }; }
  const bruto = fs.readFileSync(alvo.m.recibo, 'utf8'), recibo = JSON.parse(bruto);
  const linha = (recibo.files || []).filter(f => f.name === alvo.nome);
  if (linha.length > 1) throw Error('MANIFESTO_AMBIGUO ' + alvo.nome);
  const antesArq = fs.existsSync(destino) ? fs.readFileSync(destino) : null;
  fs.mkdirSync(bk, { recursive: true });
  fs.writeFileSync(path.join(bk, alvo.m.id + '-' + Date.now() + '.json'), bruto);
  if (!linha.length) { atomico(destino, b); return { manifesto: alvo.m.id, nome: alvo.nome, fora_do_manifesto: true }; }
  const anterior = linha[0].sha;
  try {
    atomico(destino, b);
    linha[0].sha = sha(b);
    recibo.trocas = [...(recibo.trocas || []), { nome: alvo.nome, de: anterior, para: linha[0].sha, origem: String(origem || 'sem origem'), em: new Date().toISOString() }].slice(-50);
    atomico(alvo.m.recibo, JSON.stringify(recibo, null, 1));
    const c = conferir([alvo.m])[0];
    if (c.divergentes?.some(d => d.nome === alvo.nome)) throw Error('CONFERENCIA_FALHOU ' + alvo.nome);
    return { manifesto: alvo.m.id, nome: alvo.nome, de: anterior, para: linha[0].sha };
  } catch (e) {
    if (antesArq) atomico(destino, antesArq);
    atomico(alvo.m.recibo, bruto);
    throw e;
  }
}

module.exports = { MANIFESTOS, conferir, escrever, localizar, sha };
if (require.main === module) console.log(JSON.stringify(conferir()));
