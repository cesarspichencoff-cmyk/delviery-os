"use strict";
/**
 * Põe na loja a versão do aplicativo que os celulares do Itaim vão instalar.
 *
 *   conferir <pasta> <sha256 do versao.json>      só lê: baixa, confere e diz se pode
 *   publicar=SIM <pasta> <sha256 do versao.json>  guarda a de agora, põe a nova e confere pelo portão
 *   voltar=SIM                                    volta a oferecer a de antes (ou nenhuma)
 *
 * <pasta> é o endereço HTTPS, ou o caminho, onde estão o APK e o versao.json que `android_compilar_assinar_piloto.sh`
 * deixou prontos. Nada reinicia: o piloto lê a pasta a cada pedido. `voltar` só vale para quem ainda não instalou, porque
 * o Android não aceita versão menor; para consertar um celular já atualizado, publica-se uma versão maior.
 */
const fs = require("node:fs"), path = require("node:path");
const { createHash } = require("node:crypto");

const RAIZ = "C:\\Users\\Tata\\DeliveryOS-Ensaio";
const LOJA = {
  app: RAIZ + "\\dispatch-intake-candidate-20261203",
  dados: RAIZ + "\\itaim-dispatch-service-20261204\\console-data",
  portao: "http://127.0.0.1:5196",
  ...(process.env.ENTREGAS_LOJA ? JSON.parse(fs.readFileSync(process.env.ENTREGAS_LOJA, "utf8")) : {}),
};
const PASTA = path.join(LOJA.dados, "app"), FICHA = path.join(PASTA, "versao.json"), ANTES = path.join(PASTA, "versao.anterior.json");

const sha = b => createHash("sha256").update(b).digest("hex");
const dizer = o => console.log(JSON.stringify(o, null, 1));
const recusar = motivo => { console.error(JSON.stringify({ resultado: "NAO_FEITO", motivo })); process.exit(1); };

const REGRAS = path.join(LOJA.app, "dist", "src", "entregas", "pilot", "app-release.js"); // as do próprio servidor da loja
if (!fs.existsSync(REGRAS)) recusar("O servidor desta loja ainda não sabe oferecer o aplicativo. Publique antes a versão nova dele.");
const { parseAppRelease, offeredRelease, readAppRelease, APP_RELEASE_PATH, MAX_APK_BYTES } = require(REGRAS);

async function trazer(pasta, nome) {
  if (!/^https:\/\//.test(pasta)) return fs.readFileSync(path.join(pasta, nome));
  const r = await fetch(`${pasta.replace(/\/+$/, "")}/${nome}`, { redirect: "error", signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw Error(`${nome}: a origem respondeu ${r.status}`);
  if (Number(r.headers.get("content-length") ?? 0) > MAX_APK_BYTES) throw Error(`${nome}: grande demais`);
  return Buffer.from(await r.arrayBuffer());
}

function gravar(arquivo, conteudo) {
  const fd = fs.openSync(arquivo + ".novo", "w");
  try { fs.writeFileSync(fd, conteudo); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(arquivo + ".novo", arquivo);
}

async function conferir(pasta, esperado) {
  const ficha = await trazer(pasta, "versao.json");
  if (sha(ficha) !== esperado) throw Error("O versao.json não é o que foi autorizado.");
  const nova = parseAppRelease(ficha.toString("utf8")), atual = offeredRelease(LOJA.dados);
  if (!nova || nova.package !== "br.com.tata.entregas.pilot") throw Error("O versao.json não é de uma versão do aplicativo do motoboy.");
  if (atual && nova.version_code <= atual.version_code) throw Error(`A loja já oferece a ${atual.version_name}, igual ou mais nova.`);
  const apk = await trazer(pasta, nova.apk);
  if (apk.length !== nova.size || sha(apk) !== nova.sha256) throw Error("O APK não é o que o versao.json descreve.");
  return { ficha, apk, nova, atual };
}

/** Pelo portão, como o celular vê. */
async function pelaRua(nome) {
  const r = await fetch(LOJA.portao + APP_RELEASE_PATH + nome, { signal: AbortSignal.timeout(30_000) });
  return { status: r.status, sha256: sha(Buffer.from(await r.arrayBuffer())) };
}

async function main() {
  const [comando, pasta, esperado] = process.argv.slice(2);
  if (comando === "voltar=SIM") {
    if (fs.existsSync(ANTES)) fs.renameSync(ANTES, FICHA); else fs.rmSync(FICHA, { force: true });
    return dizer({ resultado: "VOLTOU", oferece: offeredRelease(LOJA.dados)?.version_name ?? null });
  }
  if (!["conferir", "publicar=SIM"].includes(comando) || !pasta || !/^[0-9a-f]{64}$/.test(esperado ?? ""))
    throw Error("Uso: conferir|publicar=SIM <pasta> <sha256 do versao.json>, ou voltar=SIM");
  const { ficha, apk, nova, atual } = await conferir(pasta, esperado);
  if (comando === "conferir") return dizer({ resultado: "PODE_PUBLICAR", de: atual?.version_name ?? null, para: nova.version_name, bytes: nova.size });

  fs.mkdirSync(PASTA, { recursive: true });
  gravar(path.join(PASTA, nova.apk), apk); // o APK antes da ficha: enquanto ela não troca, ninguém vê a versão nova
  if (atual) fs.copyFileSync(FICHA, ANTES); else fs.rmSync(ANTES, { force: true });
  gravar(FICHA, ficha);
  const ruaFicha = await pelaRua("versao.json"), ruaApk = await pelaRua(nova.apk);
  if (!readAppRelease(LOJA.dados, nova.apk) || ruaFicha.sha256 !== esperado || ruaApk.sha256 !== nova.sha256)
    throw Error(`A versão foi gravada, mas o portão não a entrega (${ruaFicha.status}/${ruaApk.status}). Desfaça com voltar=SIM.`);
  dizer({ resultado: "PUBLICADO", de: atual?.version_name ?? null, para: nova.version_name, sha256: nova.sha256 });
}

main().catch(e => recusar(e instanceof Error ? e.message : String(e)));
