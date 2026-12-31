/**
 * A versão do aplicativo do motoboy que esta loja oferece.
 *
 * Mora na pasta de dados (`<dados>/app/`), nunca no código: o APK é assinado
 * fora daqui, e o repositório é público. Só sai o que `versao.json` nomeia e o
 * conteúdo confirma. Cópia pela metade, ou APK trocado sem trocar a ficha,
 * vale como "não há versão nova": os celulares seguem com a que têm.
 *
 * O outro lado é `android/.../update/AppRelease.kt`, com as mesmas regras;
 * `run-app-release-tests.ts` confere um contra o outro.
 *
 * O endereço puro é uma página: é o que se manda ao motoboy para instalar.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const APP_RELEASE_PATH = "/rider-mobile/app/";
export const APP_RELEASE_MANIFEST = "versao.json";
export const APP_RELEASE_SCHEMA = "entregas-app@1";
export const MAX_APK_BYTES = 60 * 1024 * 1024;
export const APK_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.apk$/;

export interface AppRelease {
  readonly schema: typeof APP_RELEASE_SCHEMA;
  readonly package: string;
  readonly version_code: number;
  readonly version_name: string;
  readonly sha256: string;
  readonly size: number;
  readonly apk: string;
  readonly min_sdk: number;
}

export function parseAppRelease(text: string): AppRelease | null {
  let r: AppRelease;
  try {
    r = JSON.parse(text) as AppRelease;
  } catch {
    return null;
  }
  const valid = r !== null && typeof r === "object" && r.schema === APP_RELEASE_SCHEMA &&
    typeof r.package === "string" && r.package !== "" && typeof r.version_name === "string" &&
    Number.isSafeInteger(r.version_code) && r.version_code > 0 && Number.isSafeInteger(r.min_sdk) &&
    Number.isSafeInteger(r.size) && r.size > 0 && r.size <= MAX_APK_BYTES &&
    typeof r.sha256 === "string" && /^[0-9a-f]{64}$/.test(r.sha256) &&
    typeof r.apk === "string" && APK_NAME.test(r.apk);
  return valid ? r : null;
}

/** A ficha que está na pasta, ainda sem conferir o APK. */
export function offeredRelease(dataDir: string): AppRelease | null {
  try {
    return parseAppRelease(readFileSync(join(dataDir, "app", APP_RELEASE_MANIFEST), "utf8"));
  } catch {
    return null;
  }
}

/** Sem script e sem dado: um botão e os três passos que o Android pede. */
const installPage = (apk: string) => `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TATÁ Entregas · aplicativo</title>
  <link rel="stylesheet" href="/shared/tokens.css" />
  <link rel="stylesheet" href="/rider-mobile/rider.css" />
  <style>
    .baixar { display: grid; place-items: center; min-height: 60px; border-radius: 14px; background: #8cc63f; color: #0b1a11; font-weight: 700; font-size: 1.05rem; text-decoration: none; }
    .passos { margin: 0; padding: 1rem 1rem 1rem 2.4rem; display: grid; gap: .8rem; font-size: 1rem; line-height: 1.45; }
  </style>
</head>
<body class="mobile">
  <header class="m-header"><div class="shell-brand">TATÁ Entregas</div></header>
  <main class="m-main">
    <section class="m-focus">
      <h1 class="title-sov">Aplicativo do motoboy</h1>
      <p class="sub-human">Já tem no celular? Não desinstale: a versão nova entra por cima.</p>
    </section>
    <a class="baixar" href="${APP_RELEASE_PATH}${apk}" download>BAIXAR O APLICATIVO</a>
    <ol class="card passos">
      <li>Toque em <strong>Baixar o aplicativo</strong>. Se o celular perguntar, confirme.</li>
      <li>Abra o arquivo que baixou. Se ele pedir, ligue <strong>Permitir desta fonte</strong> e volte.</li>
      <li>Toque em <strong>Atualizar</strong> ou <strong>Instalar</strong> e abra o TATÁ Entregas.</li>
    </ol>
    <p class="muted small">Abra esta página no próprio celular. Quem está começando pede à gerência para liberar o aparelho.</p>
  </main>
</body>
</html>
`;

/** `name` é o que vem depois de {@link APP_RELEASE_PATH}. `null` = não há o que entregar. */
export function readAppRelease(dataDir: string, name: string): { body: Buffer; headers: Record<string, string> } | null {
  const dir = join(dataDir, "app");
  try {
    const manifest = readFileSync(join(dir, APP_RELEASE_MANIFEST));
    const release = parseAppRelease(manifest.toString("utf8"));
    if (!release || !["", APP_RELEASE_MANIFEST, release.apk].includes(name)) return null;
    const apk = readFileSync(join(dir, release.apk));
    if (apk.length !== release.size || createHash("sha256").update(apk).digest("hex") !== release.sha256) return null;
    if (name === "") {
      return { body: Buffer.from(installPage(release.apk)), headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-ancestors 'none'",
      } };
    }
    return name === release.apk
      ? { body: apk, headers: { "Content-Type": "application/vnd.android.package-archive", "Content-Disposition": `attachment; filename="${release.apk}"` } }
      : { body: manifest, headers: { "Content-Type": "application/json; charset=utf-8" } };
  } catch {
    return null;
  }
}
