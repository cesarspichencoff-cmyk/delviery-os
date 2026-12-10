# Entregas: visual aprovado "Entregas simples" (D153, 09/12/2026)

Esta pasta guarda os blocos de estilo publicados no caixa. Só apresentação.

- `rider-bloco.css` vai anexado ao fim de `src/entregas/ui/rider-mobile/rider.css` (v1).
- `rider-bloco-v2.css` é o ajuste visto no ar: rótulo da entrada e texto escuro nos botões verdes.
- `central-bloco.css` vai anexado ao fim de `src/entregas/ui/central/central.css`.
- Em `central/central.js` mudam só seis cores das linhas do mapa:
  - ruas: d9d2c3→173226 e c4b99f→1f4030;
  - planejado: b9c8bd→2c5940;
  - previsto: 22563c→d9c9a3;
  - percorrido: 143528→8cc63f;
  - sem sinal: 5e6b86→9aa7b0.
- Em `central/index.html` o título "Na rua agora" virou "Viagens agora".

A publicação e a volta ficam no caixa, em `Documents/TATA_LEITURAS_0912/entregas-visual-0912/publicar-visual.cjs`. Esse
script cuida do manifesto por hash, do backup, do rename atômico, da conferência servida e pública, e da volta automática.
Os recibos estão em `DeliveryOS-Ensaio/TATA_ENTREGAS_VISUAL_20261209/`.
