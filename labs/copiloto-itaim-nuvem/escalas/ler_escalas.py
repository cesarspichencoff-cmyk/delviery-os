"""Leitor das escalas em PDF que o César mandou em 09/12 (Q-051): bruto -> inventário -> parser -> validação -> relatório.

Nada daqui grava em lugar nenhum além do arquivo de saída pedido. Os PDFs e a saída NÃO entram no Git (dados de pessoas);
este arquivo é só o código. A escala é PLANEJADA: não prova presença de ninguém.

Uso:  python -I escalas/ler_escalas.py <saida.json> <pdf> [<pdf> ...]
Cada PDF é reconhecido pelo título da primeira página:
  - "TATÁ SUSHI / ITAIM / DELIVERY"  -> área delivery   (grade sem bordas: leitura por posição das palavras)
  - "TATÁ ITAIM / SALÃO"             -> área salao      (1ª linha almoço, 2ª jantar)
  - "Escala do almoço" / "do jantar" -> sushibar_almoco / sushibar_jantar
  - "Serviços Gerais"                -> RECUSADO se a página diz "PROPOSTA • NÃO PUBLICAR" (e o ciclo não tem data)
"""
import hashlib, json, re, sys, unicodedata
import pymupdf

HORA = re.compile(r'(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})(\*?)')
ESTADOS = [  # ordem importa: o mais específico primeiro
    ('NÃO PUBLICADO', 'nao_publicado'), ('NÃO NECESSÁRIO', 'nao_necessario'), ('NÃO ADMITIDO', 'nao_admitido'),
    ('DESLIGADO', 'desligado'), ('FECHADO/BH', 'fechado_bh'), ('BANCO DE HORAS', 'banco_horas'), ('COMP. FERIADO', 'compensacao'),
    ('COMP. BANCO', 'compensacao'), ('FERIADO', 'feriado'), ('ABONO', 'abono'), ('FÉRIAS', 'ferias'), ('FECHADO', 'fechado'),
    ('FOLGA', 'folga'),
]
MARCAS = {'FECHA': 'fecha', 'TEL.': 'telefone', 'DOBRA': 'dobra'}
DIAS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM']


def norm(s):
    return unicodedata.normalize('NFC', (s or '').replace(' ', ' ')).strip()


def ano_de(dd_mm, base_ano=2026):
    d, m = map(int, dd_mm.split('/'))
    return f'{base_ano + (1 if m == 1 else 0)}-{m:02d}-{d:02d}'


def celula(texto):
    """Texto de uma célula -> {estado, turnos, marcas, bh?}."""
    t = norm(texto).upper().replace('\n', ' ')
    turnos = [{'de': a, 'ate': b, 'vira_dia': bool(s) or b < a} for a, b, s in HORA.findall(norm(texto))]
    marcas = sorted({v for k, v in MARCAS.items() if re.search(r'(^|[\s·])' + re.escape(k) + r'($|[\s·])', t)})
    estado = None
    for rot, cod in ESTADOS:
        if rot in t:
            estado = cod
            break
    bh = re.search(r'BH ALMOÇO\s+(\d+H\d+)', t)
    if bh:
        estado = 'bh_parcial'
    if estado is None:
        estado = 'trabalha' if turnos else ('vazio' if not t.strip() else 'desconhecido')
    if estado in ('folga', 'desligado', 'nao_admitido', 'nao_publicado', 'nao_necessario', 'fechado', 'fechado_bh', 'feriado', 'abono', 'ferias') and turnos:
        estado = 'desconhecido'  # célula com estado E horário: não adivinho
    r = {'estado': estado, 'turnos': turnos}
    if marcas:
        r['marcas'] = marcas
    if bh:
        r['bh_almoco'] = bh.group(1).lower()
    return r


def primeiro_nome(completo, area):
    n = norm(re.sub(r'\((A|J)\)', '', completo)).strip()
    if area.startswith('sushibar'):
        p = n.title().split()
        # "Carlos Henrique" tem dois nomes no próprio PDF (nas dobras aparece assim); os outros, o primeiro basta
        return ' '.join(p[:2]) if p[:2] == ['Carlos', 'Henrique'] else (p[0] if p else n)
    return n


def ler_grade_bordas(pg, area, base_ano):
    """Salão e Sushibar: a primeira tabela da página é a grade. Lê o texto de cada célula pela caixa (não pelo extract,
    que corta a terceira linha da dobra)."""
    tabs = pg.find_tables().tables
    if not tabs:
        raise ValueError('sem tabela')
    t = tabs[0]
    linhas = t.rows
    cab = [norm(pg.get_text('text', clip=c).replace('\n', ' ')) if c else '' for c in linhas[0].cells]
    off = 2 if area.startswith('sushibar') else 1
    datas = []
    for c in cab[off:]:
        m = re.search(r'(\d{2}/\d{2})(?:\s*/?\s*(\d{4}))?', c)
        if not m:
            raise ValueError('cabeçalho sem data: ' + c)
        datas.append(ano_de(m.group(1), base_ano) if not m.group(2) else f"{m.group(2)}-{m.group(1)[3:5]}-{m.group(1)[0:2]}")
    pessoas = []
    for r in linhas[1:]:
        cs = r.cells
        nome_txt = norm(pg.get_text('text', clip=cs[0]))
        if not nome_txt:
            continue
        partes = [p for p in nome_txt.split('\n') if p.strip()]
        if area == 'salao':
            nome, funcao = partes[0], (partes[1] if len(partes) > 1 else '')
        else:
            nome, funcao = ' '.join(partes), ''
        extra = re.match(r'EXTRA\s+(\d+)', nome.upper())
        dias = {}
        for d, c in zip(datas, cs[off:]):
            dias[d] = celula(pg.get_text('text', clip=c) if c else '')
            if area == 'salao' and dias[d]['estado'] == 'trabalha':
                for i, tr in enumerate(dias[d]['turnos']):
                    tr['servico'] = 'almoco' if i == 0 and len(dias[d]['turnos']) > 1 else ('jantar' if i == 1 else None)
        pessoas.append({'nome': ('Extra ' + extra.group(1)) if extra else primeiro_nome(nome, area), 'funcao': funcao,
                        'extra': bool(extra), 'domingo_folga': norm(pg.get_text('text', clip=cs[1])).replace('\n', ' ') if area.startswith('sushibar') else None,
                        'dias': dias})
    return datas, pessoas


def ler_grade_delivery(pg, base_ano):
    ws = [(x0, y0, x1, y1, norm(t)) for x0, y0, x1, y1, t, *_ in pg.get_text('words')]
    cab = [w for w in ws if w[4] in DIAS and 130 < w[1] < 150]
    if len(cab) != 7:
        raise ValueError('cabeçalho do delivery com %d dias' % len(cab))
    cab.sort(key=lambda w: w[0])
    datas, centros = [], []
    for w in cab:
        dd = [v for v in ws if abs(v[1] - w[1]) < 3 and v[0] > w[0] and re.fullmatch(r'\d{2}/\d{2}', v[4])]
        dd.sort(key=lambda v: v[0])
        datas.append(ano_de(dd[0][4], base_ano))
        centros.append((w[0] + dd[0][2]) / 2)
    larg = (centros[1] - centros[0])
    # pessoas: palavras na coluna do nome (x<170) que não são função; a função fica na linha de baixo
    FUNCOES = ('Sênior', 'Atendente', 'SAC', 'Assistente', 'Caixa')
    nomes = []
    tel_y = next((w[1] for w in ws if w[4] == 'TELEFONE'), None)
    linhas_col0 = {}
    for w in ws:
        if w[0] < 170 and 150 < w[1] < (tel_y - 3 if tel_y else 545):
            linhas_col0.setdefault(round(w[1]), []).append(w)
    ys = sorted(linhas_col0)
    i = 0
    while i < len(ys):
        y = ys[i]
        txt = ' '.join(v[4] for v in sorted(linhas_col0[y]))
        if txt.startswith(FUNCOES) or txt.startswith('de ') or txt == '':
            i += 1
            continue
        funcao = ''
        if i + 1 < len(ys) and ys[i + 1] - y < 20:
            funcao = ' '.join(v[4] for v in sorted(linhas_col0[ys[i + 1]]))
        nomes.append((y, txt, funcao))
        i += 1
    pessoas = []
    for k, (y, nome, funcao) in enumerate(nomes):
        topo = y - 9
        base = (nomes[k + 1][0] - 9) if k + 1 < len(nomes) else (tel_y - 2 if tel_y else y + 22)
        dias = {}
        for d, cx in zip(datas, centros):
            cel = [w for w in ws if topo <= w[1] < base and abs((w[0] + w[2]) / 2 - cx) < larg / 2 and w[0] > 170]
            cel.sort(key=lambda w: (round(w[1]), w[0]))
            dias[d] = celula(' '.join(w[4] for w in cel))
        pessoas.append({'nome': nome, 'funcao': funcao, 'extra': False, 'dias': dias})
    telefone = {}
    if tel_y:
        for d, cx in zip(datas, centros):
            cel = sorted([w for w in ws if abs(w[1] - tel_y) < 12 and abs((w[0] + w[2]) / 2 - cx) < larg / 2 and w[0] > 170], key=lambda w: w[0])
            if cel:
                telefone[d] = ' '.join(w[4] for w in cel)
    return datas, pessoas, telefone



def ler_grade_sg(pg, inicio_semana):
    """Serviços Gerais: grade sem bordas e SEM datas ("Semana N de 6", "Ciclo sem data de início definida").
    As datas vêm de --inicio-sg (a segunda-feira da semana 1), nunca de palpite."""
    import datetime
    ws = [(x0, y0, x1, y1, norm(t)) for x0, y0, x1, y1, t, *_ in pg.get_text('words')]
    linhas = {}
    for w in ws:
        if w[4] in DIAS:
            linhas.setdefault(round(w[1]), []).append(w)
    cab = next((sorted(v, key=lambda w: w[0]) for v in linhas.values() if len(v) == 7), None)
    if not cab:
        raise ValueError('cabeçalho de Serviços Gerais sem os 7 dias')
    y_cab = cab[0][1]
    centros = [(w[0] + w[2]) / 2 for w in cab]
    larg = centros[1] - centros[0]
    datas = [(inicio_semana + datetime.timedelta(days=i)).isoformat() for i in range(7)]
    rodape = min([w[1] for w in ws if w[0] < 30 and w[1] > y_cab + 10] or [pg.rect.height])
    nomes = sorted({(round(w[1]), w[4]) for w in ws if 33 < w[0] < 120 and y_cab + 10 < w[1] < rodape - 4 and re.fullmatch(r'[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+', w[4])})
    pessoas = []
    for k, (y, nome) in enumerate(nomes):
        topo = y - 14
        base = (nomes[k + 1][0] - 14) if k + 1 < len(nomes) else rodape - 2
        dias = {}
        for d, cx in zip(datas, centros):
            cel = sorted([w for w in ws if topo <= w[1] < base and abs((w[0] + w[2]) / 2 - cx) < larg / 2 and w[0] > 120], key=lambda w: (round(w[1]), w[0]))
            dias[d] = celula(' '.join(w[4] for w in cel))
        pessoas.append({'nome': nome, 'funcao': '', 'extra': False, 'dias': dias})
    return datas, pessoas

def area_do(pg):
    t = norm(pg.get_text('text'))
    cab = re.sub(r'\s+', ' ', t[:400]).upper()
    if 'SERVIÇOS GERAIS' in cab:
        return 'servicos_gerais'
    if '/ DELIVERY' in cab:
        return 'delivery'
    if '/ SALÃO' in cab:
        return 'salao'
    if 'ESCALA DO ALMOÇO' in cab:
        return 'sushibar_almoco'
    if 'ESCALA DO JANTAR' in cab:
        return 'sushibar_jantar'
    return None


def main(saida, pdfs, inicio_sg=None):
    rel = {'gerado_por': 'escalas/ler_escalas.py', 'natureza': 'PLANEJADA (não é presença)', 'arquivos': [], 'recusados': [], 'areas': {}}
    for f in pdfs:
        b = open(f, 'rb').read()
        doc = pymupdf.open(stream=b, filetype='pdf')
        area = area_do(doc[0])
        meta = {'arquivo': f.replace('\\', '/').split('/')[-1], 'sha256': hashlib.sha256(b).hexdigest(), 'paginas': len(doc), 'area': area}
        txt0 = norm(doc[0].get_text('text')).upper()
        if area is None:
            meta['motivo'] = 'título não reconhecido'; rel['recusados'].append(meta); continue
        sem_data = 'SEM DATA DE INÍCIO' in txt0
        if area == 'servicos_gerais' and inicio_sg is None:
            meta['motivo'] = 'Serviços Gerais: o ciclo não tem data de início' + (' (o PDF ainda diz PROPOSTA • NÃO PUBLICAR; o César autorizou publicar em 09/12)' if 'NÃO PUBLICAR' in txt0 else '') + '; falta --inicio-sg'
            rel['recusados'].append(meta); continue
        if area != 'servicos_gerais' and ('NÃO PUBLICAR' in txt0 or 'PROPOSTA' in txt0[:300]):
            meta['motivo'] = 'a própria escala diz PROPOSTA • NÃO PUBLICAR' + (' e o ciclo não tem data de início' if 'SEM DATA DE INÍCIO' in txt0 else '')
            rel['recusados'].append(meta); continue
        a = rel['areas'].setdefault(area, {'arquivo': meta['arquivo'], 'sha256': meta['sha256'], 'semanas': [], 'telefone_17_18': {}})
        for n, pg in enumerate(doc):
            t = norm(pg.get_text('text'))
            rot = re.findall(r'(ESCALA LIBERADA[^\n]*|PÁGINA \d/\d • [A-Z]+|Extras (?:planejados|previstos), sujeitos a confirmação)', t)
            if area == 'servicos_gerais':
                import datetime
                sem = int(re.search(r'Semana (\d) de', t).group(1))
                datas, pessoas = ler_grade_sg(pg, inicio_sg + datetime.timedelta(days=7 * (sem - 1)))
                rot = ['Escala de Serviços Gerais · o PDF diz PROPOSTA; publicada por autorização do César em 09/12; semana ' + str(sem) + ' começa ' + datas[0]]
            elif area == 'delivery':
                datas, pessoas, tel = ler_grade_delivery(pg, 2026)
                a['telefone_17_18'].update(tel)
            else:
                datas, pessoas = ler_grade_bordas(pg, area, 2026)
            a['semanas'].append({'pagina': n + 1, 'datas': datas, 'rotulos': sorted(set(rot)), 'pessoas': pessoas})
        meta['semanas'] = len(a['semanas'])
        rel['arquivos'].append(meta)
    # validação
    prob = []
    for area, a in rel['areas'].items():
        vistas = set()
        for s in a['semanas']:
            if len(s['datas']) != 7 or len(set(s['datas'])) != 7:
                prob.append(f'{area} p{s["pagina"]}: datas {s["datas"]}')
            for d in s['datas']:
                if d in vistas:
                    prob.append(f'{area}: data repetida {d}')
                vistas.add(d)
            for p in s['pessoas']:
                for d, c in p['dias'].items():
                    if c['estado'] in ('desconhecido', 'vazio'):
                        prob.append(f'{area} {d} {p["nome"]}: célula {c["estado"]}')
                    if c['estado'] == 'trabalha' and area != 'sushibar_almoco' and len(c['turnos']) not in (1, 2):
                        prob.append(f'{area} {d} {p["nome"]}: {len(c["turnos"])} turnos')
    rel['problemas'] = prob
    json.dump(rel, open(saida, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    # resumo sem nomes
    for area, a in rel['areas'].items():
        ds = [d for s in a['semanas'] for d in s['datas']]
        trab = sum(1 for s in a['semanas'] for p in s['pessoas'] for c in p['dias'].values() if c['estado'] in ('trabalha', 'bh_parcial'))
        print(f'{area}: {len(a["semanas"])} semanas, {ds[0]}..{ds[-1]}, {len(a["semanas"][0]["pessoas"])} linhas/semana, {trab} dias-pessoa escalados')
    for r in rel['recusados']:
        print('RECUSADO', r['area'], '-', r['motivo'])
    print('problemas:', len(prob))
    for p in prob[:40]:
        print('  ', p)


if __name__ == '__main__':
    import datetime
    args = sys.argv[1:]
    inicio = None
    if '--inicio-sg' in args:
        i = args.index('--inicio-sg'); inicio = datetime.date.fromisoformat(args[i + 1]); del args[i:i + 2]
        assert inicio.weekday() == 0, '--inicio-sg tem de ser uma segunda-feira'
    main(args[0], args[1:], inicio)
