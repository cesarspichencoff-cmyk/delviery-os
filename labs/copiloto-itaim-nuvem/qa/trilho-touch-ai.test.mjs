// Revisão 09/12-ai: trilho do turno (navegação única do Delivery OS) e tema de alta visibilidade da estação touch-delivery.
// Uso: node qa/trilho-touch-ai.test.mjs [assets]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url';
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = path.resolve(process.argv[2] || path.join(raiz, 'assets'));
let ok = 0, n = 0; const t = (nome, v) => { n++; if (v) ok++; else console.log('FALHA', nome); };
const ler = f => fs.readFileSync(path.join(A, f), 'utf8');
// Os módulos das telas são ESM servidos ao navegador; aqui vão para um temporário marcado como módulo (como nos outros testes).
import os from 'node:os';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trilho-ai-')); fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
for (const f of ['bolinhas-delivery.js', 'tata-kai.js']) fs.copyFileSync(path.join(A, 'surfaces', f), path.join(tmp, f));
const N = await import(pathToFileURL(path.join(tmp, 'bolinhas-delivery.js')).href);
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const G = await import(pathToFileURL(path.join(raiz, 'design', 'gerar-tema-touch-delivery.mjs')).href);

// 1. Navegação: só endereços que já existiam; nada que conceda acesso ou escreva.
t('cinco destinos na ordem do pedido', N.DESTINOS.map(d => d.id).join() === 'agora,producao,prazos,saida,operacao');
t('todo destino é um endereço do Copiloto (ou a Central)', N.DESTINOS.every(d => d.href.startsWith('#/copiloto?unidade=ITAIM&menu=')) && N.CENTRAL.href === '/central');
const js = ler('surfaces/bolinhas-delivery.js');
t('não busca, não grava, não pede permissão', !/fetch\(|XMLHttpRequest|localStorage|sessionStorage|setItem|method\s*:|POST|Authorization|cookie/i.test(js));
t('a Kai do trilho espelha a do topo (estado e tom)', js.includes("querySelector('.real-header .tata-kai')") && js.includes('k.estado(') && js.includes("'sem_leitura'"));
// 2. Destino aceso por tela: cada menu existente acende no máximo um destino; os da Operação continuam alcançáveis.
const mapa = { agora: 'agora', preparo: 'producao', pracas: 'producao', boqueta: 'producao', composicao: 'producao', atrasos: 'prazos', rua: 'saida', sacolas: 'saida', volumes: 'saida', motoboys: 'saida', entregas: 'saida', operacao: 'operacao', delivery: 'operacao', atendimento: 'operacao', previsao: 'operacao', relatorios: 'operacao', imprimir: 'operacao', fontes: 'operacao', gestao: 'operacao' };
t('cada tela acende o destino certo', Object.entries(mapa).every(([m, d]) => N.destinoDo(m) === d));
t('nenhum menu está em dois destinos', new Set(N.DESTINOS.flatMap(d => d.menus)).size === N.DESTINOS.flatMap(d => d.menus).length);
t('sem menu → Agora; #/entregas → Saída', N.menuAtual('#/copiloto?unidade=ITAIM') === 'agora' && N.menuAtual('') === 'agora' && N.destinoDo(N.menuAtual('#/entregas?x=1')) === 'saida');
const h = N.trilhoHTML('rua');
t('trilho marca só o destino atual', (h.match(/aria-current="page"/g) || []).length === 1 && /data-destino="saida"[^>]*aria-current/.test(h));
t('trilho com Central e nav rotulada', h.includes('data-destino="central"') && h.includes('aria-label="Delivery OS"'));
// 3. A navegação de cima continua no HTML (só escondida enquanto o trilho existe) e as folhas entram nesta ordem.
const html = ler('operacao-real.html');
t('abas de cima preservadas no HTML', /<nav class="real-nav"[^>]*>.*href="\/central".*menu=agora.*menu=operacao.*<\/nav>/s.test(html));
t('folhas do trilho e do tema depois das antigas', /estilo\.css">\s*<link[^>]*navegacao-delivery\.css">\s*<link[^>]*touch-delivery-claro\.css">/.test(html));
t('script do trilho carregado uma vez', (html.match(/bolinhas-delivery\.js/g) || []).length === 1);
const nav = ler('surfaces/navegacao-delivery.css');
t('abas de cima só somem com o trilho montado', nav.includes('body.ds.com-trilho>main.org .real-nav{display:none}') && !/\.real-nav\{display:none/.test(nav.replace('body.ds.com-trilho>main.org .real-nav{display:none}', '')));
t('bolinhas antigas removidas da folha principal', !/\.bls\b|\.bl__/.test(ler('operacao-real.css')));
// 4. Tema touch-delivery: só no escopo da estação, reproduzível, sem Kai nem notificações, contraste alto.
const tema = ler('surfaces/touch-delivery-claro.css');
t('tema regenerado é idêntico ao publicado', G.gerar(A) === tema);
const sels = tema.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').split('}').map(r => r.split('{')[0].trim()).filter(Boolean);
t('toda regra do tema está sob a estação touch-delivery', sels.length > 50 && sels.every(s => s.split(/,(?![^(]*\))/).every(x => x.trim().startsWith(G.ESCOPO))));
t('Kai e balão aprovado fora do tema', !/tata-kai|tata-assistente/.test(tema));
const lum = hx => { const v = [1, 3, 5].map(i => parseInt(hx.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hx = c => '#' + G.traduzir(c).map(x => x.toString(16).padStart(2, '0')).join('');
const papel = '#' + G.traduzir([10, 12, 11], 'fundo').map(x => x.toString(16).padStart(2, '0')).join('');
t('texto principal ≥ 12:1 sobre o papel', contraste(hx([232, 233, 227]), papel) >= 12);
t('texto secundário ≥ 7:1 sobre o papel', contraste(hx([184, 193, 182]), papel) >= 7);
t('fundo escuro vira papel claro, não branco puro', lum(papel) > 0.75 && papel !== '#ffffff');
const verde = G.traduzir([140, 198, 63]); t('verde continua verde (matiz preservado)', verde[1] > verde[0] && verde[1] > verde[2]);
const verm = G.traduzir([239, 138, 109]); t('alerta continua quente', verm[0] > verm[2]);
t('trilho claro desenhado à mão na estação', /body\.ds\[data-estacao=touch-delivery\] \.nvd\{background:#e9e2cf/.test(nav));
console.log((ok === n ? 'APROVADO ' : 'REPROVADO ') + ok + '/' + n);
process.exitCode = ok === n ? 0 : 1;
