#!/usr/bin/env python3
"""Gera o mapa de ruas da loja a partir de dados públicos.

  python -I tools/mapa_de_ruas.py baixar <pasta>
  python -I tools/mapa_de_ruas.py gerar  <pasta> <saida.json>

Ruas, cruzamentos e semáforos: OpenStreetMap e TomTom (ODbL), publicados pela Overture Maps.
Endereços: IBGE, Cadastro Nacional de Endereços (CNEFE), Censo 2022, publicados pela Overture Maps.
Precisa de Python 3.10+ e pyarrow. Só lê fonte pública: nenhum pedido, cliente ou endereço da loja entra aqui.
A mesma entrada gera sempre o mesmo arquivo. O formato está descrito em src/entregas/foundation/dispatch-local-roads.ts.
"""
import collections, json, math, os, re, struct, sys, unicodedata

VERSAO = "2026-12-16.0"
RUAS_DE = "2026-12-05"  # data do OpenStreetMap usada nesta versão
LOJA = (-23.5826319, -46.6784965)
RECORTE = (-23.700, -46.790, -23.490, -46.570)  # sul, oeste, norte, leste do que se baixa
ALCANCE_KM = 9.5        # até onde um destino é aceito
MARGEM_KM = 0.8         # ruas além do alcance, para a borda ter por onde contornar
VIAS = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service"]
FORA = {"driveway", "parking_aisle", "drive_through", "emergency_access"}  # dentro de lote e estacionamento
DA_MOTO = {"motorcycle", "motor_vehicle", "vehicle"}
TRACADO_M = 2.5         # quanto a linha da rua pode ser simplificada
MESMA_RUA_M = 80        # endereço vai para o eixo da rua de mesmo nome até esta distância
NUMERO_M = 12           # erro aceito ao guardar só parte dos números de uma rua
SALTO_M = 250           # dois números seguidos mais longe que isto não são o mesmo trecho...
METRAGEM_M = 1500       # ...a não ser que a numeração acompanhe os metros, como é regra em São Paulo
MESMO_NUMERO_M = 40

# A mesma regra de nomes do sistema (streetName em dispatch-local-roads.ts). Um teste confere as duas.
TIPO = {"r": "rua", "av": "avenida", "al": "alameda", "pc": "praca", "pca": "praca", "tv": "travessa", "trav": "travessa",
        "estr": "estrada", "rod": "rodovia", "lgo": "largo", "lg": "largo"}
TITULO = {"dr": "doutor", "dra": "doutora", "prof": "professor", "profa": "professora", "eng": "engenheiro", "cel": "coronel",
          "cap": "capitao", "gen": "general", "gal": "general", "mal": "marechal", "brig": "brigadeiro", "alm": "almirante",
          "pres": "presidente", "gov": "governador", "sen": "senador", "dep": "deputado", "ver": "vereador", "des": "desembargador",
          "min": "ministro", "cons": "conselheiro", "pe": "padre", "sta": "santa", "sto": "santo", "ten": "tenente", "maj": "major",
          "sgt": "sargento", "mons": "monsenhor", "visc": "visconde", "emb": "embaixador", "nsa": "nossa", "sra": "senhora"}


def nome_da_rua(texto):
    limpo = "".join(c for c in unicodedata.normalize("NFD", texto) if not "\u0300" <= c <= "\u036f").lower()
    partes = re.sub(r"[^a-z0-9]+", " ", limpo).split()
    if partes:
        partes[0] = TIPO.get(partes[0], partes[0])
    return " ".join([TITULO.get(p, p) if 0 < i < len(partes) - 1 else p for i, p in enumerate(partes)])


def metros(a, b):
    k = math.pi / 180
    return math.hypot((b[1] - a[1]) * k * math.cos((a[0] + b[0]) * k / 2), (b[0] - a[0]) * k) * 6_371_000


def no_trecho(p, a, b):
    """Distância de p ao trecho a-b e o ponto do trecho mais perto de p."""
    k = math.cos(p[0] * math.pi / 180)
    bx, by, px, py = (b[1] - a[1]) * k, b[0] - a[0], (p[1] - a[1]) * k, p[0] - a[0]
    dd = bx * bx + by * by
    t = 0 if dd == 0 else max(0, min(1, (px * bx + py * by) / dd))
    q = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    return metros(p, q), q


def caixa(km):
    dlat, dlon = km / 111.195, km / (111.195 * math.cos(LOJA[0] * math.pi / 180))
    return (LOJA[0] - dlat, LOJA[1] - dlon, LOJA[0] + dlat, LOJA[1] + dlon)


dentro = lambda p, b: b[0] <= p[0] <= b[2] and b[1] <= p[1] <= b[3]


def ponto(wkb):
    x, y = struct.unpack_from("<dd" if wkb[0] == 1 else ">dd", wkb, 5)
    return (y, x)


def linha(wkb):
    e = "<" if wkb[0] == 1 else ">"
    n = struct.unpack_from(e + "I", wkb, 5)[0]
    f = struct.unpack_from(e + "%dd" % (2 * n), wkb, 9)
    return list(zip(f[1::2], f[0::2]))


def baixar(pasta):
    import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq
    proxy, ca = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy"), os.environ.get("SSL_CERT_FILE")
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **({"proxy_options": proxy} if proxy else {}), **({"tls_ca_file_path": ca} if ca else {}))
    s, w, n, e = RECORTE
    campo = lambda k: pc.field("bbox", k)
    for tema, tipo, saida, colunas, filtro in [
        ("transportation", "segment", "seg", ["id", "subtype", "class", "subclass", "names", "connectors", "access_restrictions", "speed_limits", "prohibited_transitions", "road_flags", "geometry"], None),
        ("transportation", "connector", "con", ["id", "geometry"], None),
        ("base", "infrastructure", "sin", ["id", "geometry"], pc.field("class") == "traffic_signals"),
        ("addresses", "address", "end", ["street", "number", "geometry"], None),
    ]:
        recorte = (campo("xmin") < e) & (campo("xmax") > w) & (campo("ymin") < n) & (campo("ymax") > s)
        d = ds.dataset(f"overturemaps-us-west-2/release/{VERSAO}/theme={tema}/type={tipo}/", filesystem=s3)
        t = d.to_table(filter=recorte & filtro if filtro is not None else recorte, columns=colunas)
        pq.write_table(t, os.path.join(pasta, saida + ".parquet"))
        print(tipo, t.num_rows)


def para_moto(quando):
    modos = (quando or {}).get("mode")
    return (not modos or bool(DA_MOTO & set(modos))) and not (quando or {}).get("vehicle")


def no_meio(regra, meio):
    entre = regra.get("between")
    return not entre or (entre[0] or 0) <= meio <= (entre[1] if entre[1] is not None else 1)


def sentidos(regras, meio):
    """(ida, volta) para a moto. Passagem só para morador, cliente ou destino não serve de caminho."""
    livre = {"forward": True, "backward": True}
    for r in regras or []:
        q = r.get("when") or {}
        if not para_moto(q) or not no_meio(r, meio):
            continue
        condicional = q.get("using") or q.get("recognized")
        passa = r["access_type"] != "denied" and not condicional
        for h in ([q["heading"]] if q.get("heading") else ["forward", "backward"]):
            livre[h] = passa
    return livre["forward"], livre["backward"]


def limite(regras, meio):
    for r in regras or []:
        v, q = r.get("max_speed") or {}, r.get("when") or {}
        if v.get("value") and v.get("unit") == "km/h" and para_moto(q) and not q.get("heading") and not q.get("during") and no_meio(r, meio):
            return v["value"]
    return 0


def tunel(marcas, meio):
    return any("is_tunnel" in m["values"] and no_meio(m, meio) for m in marcas or [])


def ler_vias(pasta):
    """Cada via vira partes com sentido e limite únicos, cortadas também onde há conversão proibida."""
    import pyarrow.parquet as pq
    col = lambda arq, *c: [pq.read_table(os.path.join(pasta, arq + ".parquet"), columns=list(c))[k].to_pylist() for k in c]
    cruz = dict(zip(*[f(v) for f, v in zip((list, lambda gs: map(ponto, gs)), col("con", "id", "geometry"))]))
    sinais = set(map(ponto, col("sin", "geometry")[0]))
    alcance = caixa(ALCANCE_KM + MARGEM_KM)
    campos = ["id", "subtype", "class", "subclass", "names", "connectors", "access_restrictions", "speed_limits", "prohibited_transitions", "road_flags", "geometry"]
    vias, cortes, proibidas = {}, collections.defaultdict(set), []
    for v in zip(*col("seg", *campos)):
        x = dict(zip(campos, v))
        if x["subtype"] != "road" or x["class"] not in VIAS or x["subclass"] in FORA:
            continue
        g = linha(x["geometry"])
        if not any(dentro(p, alcance) for p in g):
            continue
        vias[x["id"]] = x
        x["g"] = g
        onde = {p: i for i, p in reversed(list(enumerate(g)))}
        x["cruz"] = {onde[cruz[c["connector_id"]]]: c["connector_id"] for c in x["connectors"] if cruz.get(c["connector_id"]) in onde}
        for r in x["prohibited_transitions"] or []:
            if para_moto(r.get("when")) and len(r["sequence"]) <= 2:
                proibidas.append((x["id"], (r.get("when") or {}).get("heading"), [(s["connector_id"], s["segment_id"]) for s in r["sequence"]], r["final_heading"]))
    for de, _, passos, _ in proibidas:
        anterior = de
        for c, s in passos:
            cortes[anterior].add(c)
            cortes[s].add(c)
            anterior = s
    partes = []
    for id_ in sorted(vias):
        x, g = vias[id_], vias[id_]["g"]
        soma = [0.0]
        for a, b in zip(g, g[1:]):
            soma.append(soma[-1] + metros(a, b))
        total = soma[-1] or 1
        feito = []
        for i in range(len(g) - 1):
            meio = (soma[i] + soma[i + 1]) / 2 / total
            jeito = (*sentidos(x["access_restrictions"], meio), limite(x["speed_limits"], meio), tunel(x["road_flags"], meio))
            if feito and feito[-1][0] == jeito and x["cruz"].get(i) not in cortes[id_]:
                feito[-1][2] = i + 1
            else:
                feito.append([jeito, i, i + 1])
        for (ida, volta, teto, embaixo), a, b in feito:
            if ida or volta:
                partes.append({"seg": id_, "a": a, "b": b, "ida": ida, "volta": volta, "teto": teto, "tunel": embaixo, "tipo": VIAS.index(x["class"]), "nome": (x["names"] or {}).get("primary")})
    return vias, partes, proibidas, sinais


def maior_ilha(partes, nos):
    """Partes entre pontos em que se chega e de onde se sai: rua isolada não vira destino sem caminho."""
    ida, volta = collections.defaultdict(list), collections.defaultdict(list)
    for p, ns in zip(partes, nos):
        for a, b in zip(ns, ns[1:]):
            if p["ida"]:
                ida[a].append(b); volta[b].append(a)
            if p["volta"]:
                ida[b].append(a); volta[a].append(b)
    ordem, visto = [], set()
    for raiz in list(ida):
        if raiz in visto:
            continue
        visto.add(raiz)
        pilha = [(raiz, iter(ida[raiz]))]
        while pilha:
            n, vizinhos = pilha[-1]
            for m in vizinhos:
                if m not in visto:
                    visto.add(m)
                    pilha.append((m, iter(ida.get(m, ()))))
                    break
            else:
                ordem.append(n)
                pilha.pop()
    melhor, posto = set(), set()
    for raiz in reversed(ordem):
        if raiz in posto:
            continue
        posto.add(raiz)
        ilha, pilha = {raiz}, [raiz]
        while pilha:
            for m in volta.get(pilha.pop(), ()):
                if m not in posto:
                    posto.add(m); ilha.add(m); pilha.append(m)
        if len(ilha) > len(melhor):
            melhor = ilha
    return melhor


def simplificar(ns, onde, fixos):
    """Tira ponto que quase não muda o desenho; cruzamento e semáforo ficam sempre."""
    fica = {0, len(ns) - 1} | {i for i, n in enumerate(ns) if n in fixos}
    marcos = sorted(fica)
    pilha = list(zip(marcos, marcos[1:]))
    while pilha:
        a, b = pilha.pop()
        pior, i = max(((no_trecho(onde[ns[k]], onde[ns[a]], onde[ns[b]])[0], k) for k in range(a + 1, b)), default=(0, 0))
        if pior > TRACADO_M:
            fica.add(i)
            pilha += [(a, i), (i, b)]
    return [ns[i] for i in sorted(fica)]


def montar_ruas(pasta):
    vias, partes, proibidas, sinais = ler_vias(pasta)
    alcance, onde = caixa(ALCANCE_KM + MARGEM_KM), {}

    def nos_de(p):
        g, cruz = vias[p["seg"]]["g"], vias[p["seg"]]["cruz"]
        ns = [cruz.get(i) or f'{p["seg"]}#{i}' for i in range(p["a"], p["b"] + 1)]
        onde.update(zip(ns, g[p["a"]:p["b"] + 1]))
        return ns

    # O que passa da borda é cortado na borda.
    cortadas, nos = [], []
    for p in partes:
        ns, trecho = nos_de(p), []
        for i, n in enumerate(ns + [None]):
            if n is not None and dentro(onde[n], alcance):
                trecho.append(i)
            elif trecho:
                if len(trecho) > 1:
                    cortadas.append({**p, "b": p["a"] + trecho[-1], "a": p["a"] + trecho[0]})
                    nos.append(ns[trecho[0]:trecho[-1] + 1])
                trecho = []
    ilha = maior_ilha(cortadas, nos)
    pares = [(p, ns) for p, ns in zip(cortadas, nos) if all(n in ilha for n in ns)]
    contas = {"partes": len(cortadas), "partes_ligadas": len(pares)}

    chega, sai = {}, {}  # (via, cruzamento, sentido) → parte que chega nele / que sai dele
    uso = collections.Counter(n for _, ns in pares for n in {ns[0], ns[-1], *ns})
    for i, (p, ns) in enumerate(pares):
        if p["ida"]:
            chega[p["seg"], ns[-1], "forward"] = i
            sai[p["seg"], ns[0], "forward"] = i
        if p["volta"]:
            chega[p["seg"], ns[0], "backward"] = i
            sai[p["seg"], ns[-1], "backward"] = i
    regras, copias, usadas = set(), {}, collections.Counter()
    for de, sentido, passos, final in proibidas:
        for h in ([sentido] if sentido else ["forward", "backward"]):
            origem = chega.get((de, passos[0][0], h))
            if origem is None:
                continue
            if len(passos) == 1:
                destino = sai.get((passos[0][1], passos[0][0], final))
                if destino is not None:
                    regras.add((passos[0][0], origem, destino)); usadas["uma_via"] += 1
                continue
            (c1, meio), (c2, ultimo) = passos
            destino = sai.get((ultimo, c2, final))
            passagem = next((i for g in ("forward", "backward") for i in [sai.get((meio, c1, g))] if i is not None and i == chega.get((meio, c2, g))), None)
            if destino is None or passagem is None:
                continue
            # "Vindo de A pela via B não pode ir para C": a via B ganha uma cópia que só quem vem de A usa.
            copias.setdefault((origem, c1, passagem, c2), set()).add(destino)
            usadas["via_de_passagem"] += 1
    fim = len(pares)
    chegadas = collections.defaultdict(set)
    for (_, c, _), i in chega.items():
        chegadas[c].add(i)
    for p, ns in pares:
        for c in ns[1:-1]:
            chegadas[c].add(None)  # via que atravessa o cruzamento sem corte
    for (origem, c1, passagem, c2), destinos in sorted(copias.items()):
        if None in chegadas[c1]:
            continue
        p, ns = pares[passagem]
        ns = ns if ns[0] == c1 else ns[::-1]
        novos = [ns[0]] + [f"{n}@{fim}" for n in ns[1:-1]] + [ns[-1]]
        for n, velho in zip(novos, ns):
            onde[n] = onde[velho]
        pares.append(({**p, "ida": True, "volta": False, "copia": True}, novos))
        regras.add((c1, origem, passagem))
        regras.update((c1, w, fim) for w in chegadas[c1] if w != origem)
        regras.update((c2, fim, d) for d in destinos)
        fim += 1

    fixos = {n for n, q in uso.items() if q > 1} | {n for n, p in onde.items() if p in sinais} | {r[0] for r in regras}
    celula = lambda ns: (round(onde[ns[0]][0] / .005), round(onde[ns[0]][1] / .005))
    lista = []
    for i, (p, ns) in enumerate(pares):
        ns = simplificar(ns, onde, fixos)
        if not p["ida"]:
            ns = ns[::-1]
        lista.append((celula(ns), p["seg"], p["a"], bool(p.get("copia")), i, p, ns))
    lista.sort(key=lambda x: x[:5])
    contas.update(regras=len(regras), **usadas, copias=fim - contas["partes_ligadas"])
    return lista, regras, onde, sinais, contas


def montar_enderecos(pasta, lista, onde):
    import pyarrow.parquet as pq
    alcance = caixa(ALCANCE_KM)
    eixo = collections.defaultdict(list)
    for *_, p, ns in lista:
        if p["nome"] and not p["tunel"]:
            eixo[nome_da_rua(p["nome"])] += [(onde[a], onde[b]) for a, b in zip(ns, ns[1:])]
    contas = collections.Counter()
    ruas = collections.defaultdict(lambda: collections.defaultdict(list))
    nomes, folga = {}, MESMA_RUA_M / 100_000
    for lote in pq.read_table(os.path.join(pasta, "end.parquet"), columns=["street", "number", "geometry"]).to_batches():
        for rua, numero, g in zip(*[lote.column(i).to_pylist() for i in range(3)]):
            p = ponto(g)
            m = re.match(r"\s*0*([1-9]\d{0,4})(?!\d)", numero or "")
            if not rua or not dentro(p, alcance):
                continue
            contas["enderecos"] += 1
            if not m:
                contas["sem_numero"] += 1
                continue
            chave = nomes.get(rua) or nomes.setdefault(rua, nome_da_rua(rua))
            perto = min((no_trecho(p, a, b) for a, b in eixo.get(chave, ())
                         if min(a[0], b[0]) - folga <= p[0] <= max(a[0], b[0]) + folga and min(a[1], b[1]) - folga <= p[1] <= max(a[1], b[1]) + folga),
                        default=(1e9, p))
            na_rua = perto[0] <= MESMA_RUA_M
            contas["no_eixo_da_rua"] += na_rua
            ruas[chave][int(m[1])].append(perto[1] if na_rua else p)
    saida = []
    for rua in sorted(ruas):
        trechos = []
        for grupo in separar(ruas[rua]):
            for lado in (0, 1):
                trechos += resumir([(n, q) for n, q in grupo if n % 2 == lado], contas)
        if trechos:
            saida.append((rua, trechos))
    contas["ruas"] = len(saida)
    return saida, contas


def separar(numeros):
    """Ruas diferentes com o mesmo nome: grupos de pontos longe uns dos outros."""
    passo = SALTO_M / 111_195
    celula = lambda p: (math.floor(p[0] / passo), math.floor(p[1] * .9164 / passo))
    celulas = {celula(p) for ps in numeros.values() for p in ps}
    grupo, n = {}, 0
    for c in sorted(celulas):
        if c in grupo:
            continue
        pilha = [c]
        grupo[c] = n
        while pilha:
            y, x = pilha.pop()
            for v in ((y + i, x + j) for i in (-1, 0, 1) for j in (-1, 0, 1)):
                if v in celulas and v not in grupo:
                    grupo[v] = n
                    pilha.append(v)
        n += 1
    grupos = [[] for _ in range(n)]
    for num in sorted(numeros):
        por = collections.defaultdict(list)
        for p in numeros[num]:
            por[grupo[celula(p)]].append(p)
        for g, ps in por.items():
            ys, xs = sorted(p[0] for p in ps), sorted(p[1] for p in ps)
            centro = (ys[len(ys) // 2], xs[len(xs) // 2])
            certos = [p for p in ps if metros(p, centro) <= MESMO_NUMERO_M]
            if len(certos) * 10 >= len(ps) * 7:
                grupos[g].append((num, min(certos, key=lambda p: (metros(p, centro), p))))
    return grupos


def resumir(numeros, contas):
    """Guarda só os números que fazem falta: os do meio saem por proporção, com erro de até NUMERO_M."""
    limpos = [x for i, x in enumerate(numeros) if not (0 < i < len(numeros) - 1 and metros(numeros[i - 1][1], numeros[i + 1][1]) < SALTO_M / 2 and
              min(metros(numeros[i - 1][1], x[1]), metros(x[1], numeros[i + 1][1])) > SALTO_M / 2)]
    contas["numeros"] += len(limpos)
    contas["fora_do_lugar"] += len(numeros) - len(limpos)
    trechos = []
    for x in limpos:
        longe = metros(trechos[-1][-1][1], x[1]) if trechos else 0
        if trechos and (longe <= SALTO_M or longe <= METRAGEM_M and .6 <= (x[0] - trechos[-1][-1][0]) / longe <= 1.7):
            trechos[-1].append(x)
        else:
            trechos.append([x])
    saida = []
    for t in trechos:
        fica, i = [t[0]], 0
        while i < len(t) - 1:
            j = i + 1
            while j + 1 < len(t):
                (n0, a), (n1, b) = t[i], t[j + 1]
                if any(metros(q, (a[0] + (b[0] - a[0]) * (n - n0) / (n1 - n0), a[1] + (b[1] - a[1]) * (n - n0) / (n1 - n0))) > NUMERO_M for n, q in t[i + 1:j + 1]):
                    break
                j += 1
            fica.append(t[j])
            i = j
        contas["numeros_guardados"] += len(fica)
        saida.append(fica)
    return saida


def diferencas(valores):
    antes, saida = 0, []
    for v in valores:
        saida.append(v - antes)
        antes = v
    return saida


def gerar(pasta, arquivo):
    lista, regras, onde, sinais, contas = montar_ruas(pasta)
    ruas, contas_end = montar_enderecos(pasta, lista, onde)
    indice, nomes = {}, {}
    vias, via_de = [], {}
    for k, (*_, i, p, ns) in enumerate(lista):
        via_de[i] = k
        ids = [indice.setdefault(n, len(indice)) for n in ns]
        nome = nomes.setdefault(p["nome"], len(nomes)) if p["nome"] else -1
        vias.append([p["tipo"], p["teto"], 0 if p["ida"] and p["volta"] else 1, (1 if p.get("copia") else 0) + (2 if p["tunel"] else 0), nome, *diferencas(ids)])
    mi = lambda x: round(x * 1e6)
    pontos = [onde[n] for n in indice]
    lat, lon = diferencas([mi(p[0]) for p in pontos]), diferencas([mi(p[1]) for p in pontos])
    trechos = [[rua, [[v for par in zip(*[diferencas(c) for c in zip(*[(n, mi(p[0]), mi(p[1])) for n, p in t])]) for v in par] for t in ts]] for rua, ts in ruas]
    saida = {
        "format": 2, "map_date": RUAS_DE + "T00:00:00Z", "release": VERSAO,
        "credit": "Ruas © OpenStreetMap e TomTom, via Overture Maps (ODbL) · Endereços: IBGE, Censo 2022",
        "bounds": [[round(v, 6) for v in caixa(ALCANCE_KM)]], "roads": VIAS,
        "nodes": [v for par in zip(lat, lon) for v in par], "signals": diferencas(i for i, p in enumerate(pontos) if p in sinais),
        "names": list(nomes), "ways": vias, "turns": [v for r in sorted((indice[c], via_de[a], via_de[b]) for c, a, b in regras) for v in r], "streets": trechos,
    }
    with open(arquivo, "w", encoding="utf-8", newline="\n") as f:
        json.dump(saida, f, ensure_ascii=False, separators=(",", ":"))
    print(json.dumps({"arquivo_mb": round(os.path.getsize(arquivo) / 1e6, 2), "pontos": len(indice), "vias": len(vias), "nomes": len(nomes),
                      "semaforos": len(saida["signals"]), **contas, **contas_end}, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "baixar":
        baixar(sys.argv[2])
    elif len(sys.argv) == 4 and sys.argv[1] == "gerar":
        gerar(sys.argv[2], sys.argv[3])
    else:
        sys.exit(__doc__)
