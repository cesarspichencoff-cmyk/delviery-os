// Backtest do simulador de encaixe V124 (26/11/2026) contra os casos de
// sacola que o César decidiu (14/10, 05/10, 07/10). Todos os pedidos aqui
// são composições de produto do cardápio, sem pedido real nem cliente.
// Uso: node labs/v124-geometria-20261126/backtest_casos_cesar.mjs <caminho do packaging-current.js da Academia>
import { createRequire } from "module";
import path from "path";
import { pathToFileURL } from "url";
const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const motor = process.argv[2];
if (!motor) { console.error("informe o caminho do motor da Academia"); process.exit(2); }
await import(pathToFileURL(path.resolve(motor)).href);
const P = globalThis.TATAPackaging;
const G = require(path.join(here, "motor-geometria-modelos-confirmados.candidate.cjs"));
const V = require(path.join(here, "recomendacao-embalagens-frios-confirmados.candidate.cjs"));
const combo={family:"combinado",station:"combinados"},drink={family:"bebida",station:"bar_bebidas"},dessert={family:"sobremesa",station:"sobremesa"},enF={family:"enrolado",station:"enrolados"},enQ={family:"enrolado_quente",station:"enrolados_quentes"},dupla={family:"dupla",station:"duplas"},entC={family:"entrada",station:"cozinha_quentes"},pratoC={family:"prato_quente",station:"cozinha_quentes"};
const CLS={"COMB EXEC SUSHI SALMAO":combo,"LETRA B - COMB EXEC SUSHI + SASHIMI":combo,"COMBINADO KIDS":combo,"COMB SUSHI ESPECIAL 1 P":combo,"COCA COLA ZERO 350ML - UN":drink,"SPRITE 350ML - UN":drink,"TATA CHOCOLATE":dessert,"TEMAKI DE SALMAO":enF,"BATERA DE SALMAO":enF,"URAMAKI DE SALMAO":enF,"HOT ROLL":enQ,"SASHIMI DE SALMAO":dupla,"TUNA SHISSO TARTAR":{family:"entrada",station:"enrolados"},"SHIMEJI":entC,"SHITAKE":entC,"EBI SPICY":entC,"GENGIBRE PORÇÃO":{family:"nao_producao",station:null},"YAKISOBA MISTO":pratoC,"EDAMAME":entC,"NASU NO MISSO":entC,"SUSHI DE UNAGUI":dupla,"URAMAKI EBITEN":enF};
const cases=[
 ["B1",[["COMB EXEC SUSHI SALMAO"]],["M"]],
 ["B2",[["COMB EXEC SUSHI SALMAO"],["COCA COLA ZERO 350ML - UN"]],["M"]],
 ["B3",[["COMB EXEC SUSHI SALMAO"],["COCA COLA ZERO 350ML - UN"],["TATA CHOCOLATE"]],["M"]],
 ["B4",[["COMBINADO KIDS"],["COCA COLA ZERO 350ML - UN"]],["M"]],
 ["B5",[["COMBINADO KIDS"],["TEMAKI DE SALMAO"],["SPRITE 350ML - UN"]],["M"]],
 ["B6",[["COMBINADO KIDS"],["BATERA DE SALMAO"],["HOT ROLL"]],["M"]],
 ["B7",[["COMB EXEC SUSHI SALMAO"],["HOT ROLL"]],["M"]],
 ["B8",[["COMB SUSHI ESPECIAL 1 P"],["SASHIMI DE SALMAO"]],["M"]],
 ["B9",[["TEMAKI DE SALMAO"],["URAMAKI DE SALMAO"]],["M"]],
 ["B10",[["LETRA B - COMB EXEC SUSHI + SASHIMI"]],["M"]],
 ["B13",[["TUNA SHISSO TARTAR"],["SHIMEJI"],["COCA COLA ZERO 350ML - UN"],["GENGIBRE PORÇÃO"]],["P","P"]],
 ["D2",[["LETRA B - COMB EXEC SUSHI + SASHIMI"],["EBI SPICY"]],["G"]],
 ["D3",[["TEMAKI DE SALMAO"],["YAKISOBA MISTO"]],["G","P"]],
 ["D4",[["SHITAKE"],["SHIMEJI"],["EBI SPICY"]],["P"]],
 ["05/10 kids",[["COMBINADO KIDS",3],["EDAMAME"],["NASU NO MISSO"],["SUSHI DE UNAGUI"]],["G"]],
 ["05/10 8332",[["COMB EXEC SUSHI SALMAO",2],["URAMAKI EBITEN",2],["COCA COLA ZERO 350ML - UN",2]],["M"]],
 ["07/10 exec+temaki",[["COMB EXEC SUSHI SALMAO"],["TEMAKI DE SALMAO"]],["M"]],
 ["07/10 exec+sashimi",[["COMB EXEC SUSHI SALMAO"],["SASHIMI DE SALMAO"]],["M"]],
 ["07/10 exec+nasu",[["COMB EXEC SUSHI SALMAO"],["NASU NO MISSO"]],["G"]],
];
let v124=0, motorOk=0;
for (const [id, spec, want] of cases) {
  const its = spec.map(([n, q = 1]) => ({ product: { nome: n, classification: CLS[n] }, quantity: q }));
  const r = P.packComanda(its);
  const v = V.recommend(r.groups, { minimum: 1 }, "UNKNOWN");
  const got = v.suggestion ? v.suggestion.slice().sort().join("+") : "—";
  const mot = r.bags.bag_sizes ? r.bags.bag_sizes.slice().sort().join("+") : (r.bags.size_status === "FACT" ? r.bags.size : "UNKNOWN");
  const w = want.slice().sort().join("+");
  if (got === w) v124++; if (mot === w) motorOk++;
  console.log(id.padEnd(20), "César", w.padEnd(5), "| simulador V124", got.padEnd(5), got === w ? "ok  " : "ERRA", "| motor", mot.padEnd(7), mot === w ? "ok" : "ERRA");
}
console.log(`\nsimulador V124 sozinho: ${v124}/${cases.length} · motor da Academia: ${motorOk}/${cases.length}`);
