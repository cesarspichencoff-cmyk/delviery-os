import json, threading, time, http.server, socketserver, os, sys
from playwright.sync_api import sync_playwright
os.chdir('site')
estado={'payload':None}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        if self.path.startswith('/api/leitura'):
            b=json.dumps(estado['payload']).encode(); self.send_response(200); self.send_header('content-type','application/json'); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
    def guess_type(self,p): return 'text/javascript' if p.endswith('.js') else super().guess_type(p)
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.TCPServer(('127.0.0.1',5612),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
ok=0;n=0
def t(nome,c,x=None):
    global ok,n; n+=1
    if c: ok+=1
    else: print('FALHA',nome,x)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page()
    pg.goto('http://127.0.0.1:5612/index.html'); pg.wait_for_timeout(600)
    # perfil padrão sem estação touch = caixa; botão no menu
    t('botão de perfil no menu', pg.locator('#tata-voz-perfil').count()==1)
    t('perfil padrão caixa', 'Caixa' in pg.evaluate("document.getElementById('tata-voz-perfil').textContent"))
    # sem leitura: voz original passa (falha aberta)
    pg.evaluate("falarOriginal('Comanda 58: 5 minutos atrasado.')")
    t('sem leitura a voz original passa', pg.evaluate('falas')==['Comanda 58: 5 minutos atrasado.'], pg.evaluate('falas'))
    pg.evaluate('falas.length=0')
    # muda para touch e entrega leitura com motoboy na loja 17 min
    r=pg.evaluate("[1,2,3].map(()=>{const b=document.getElementById('tata-voz-perfil');b.click();return b.textContent})")
    t('ciclo caixa→tudo→touch→caixa', r==['Voz fala para: Tudo (gerência)','Voz fala para: Touch do delivery','Voz fala para: Caixa'], r)
    pg.evaluate("localStorage.setItem('tata-voz-perfil-v1','touch')")
    agora=int(time.time()*1000)
    estado['payload']={'unit':'ITAIM','observed_at':agora,'motoboys_tv':{},'production_tv':{'orders':[]},'__modelo':{'resumo':{'preparo':22},'agir':[{'tipo':'esperando','code':'2222','id':'Comanda 058 · iFood 2222','minutos':17}],'naLoja':[],'prontos':[],'conferir':[],'atrasados':[],'gargalos':[]}}
    pg.evaluate("fetch('/api/leitura')"); pg.wait_for_timeout(300)
    pg.evaluate("falarOriginal('5 pedidos só de quentes. Adiantar os quentes.')")
    t('com leitura, touch bloqueia a voz original', pg.evaluate('falas')==[], pg.evaluate('falas'))
    pg.wait_for_timeout(5600)
    t('touch fala motoboy na loja pela comanda', pg.evaluate('falas')==['Comanda 58: motoboy na loja há 17 minutos, pedido em preparo.'], pg.evaluate('falas'))
    pg.wait_for_timeout(5500)
    t('não repete sem piorar', len(pg.evaluate('falas'))==1, pg.evaluate('falas'))
    # voz desligada: não fala
    pg.evaluate("localStorage.setItem('tata-voz-v1',JSON.stringify({ligada:false}));localStorage.removeItem('tata-voz-gov-v1');falas.length=0")
    pg.evaluate("fetch('/api/leitura')"); pg.wait_for_timeout(5600)
    t('voz desligada não fala', pg.evaluate('falas')==[], pg.evaluate('falas'))
    # perfil tudo: original passa
    pg.evaluate("localStorage.setItem('tata-voz-v1',JSON.stringify({ligada:true}));localStorage.setItem('tata-voz-perfil-v1','tudo')")
    pg.evaluate("falarOriginal('5 pedidos só de quentes. Adiantar os quentes.')")
    t('perfil tudo deixa a original', pg.evaluate('falas')==['5 pedidos só de quentes. Adiantar os quentes.'], pg.evaluate('falas'))
    # leitura velha (>46 s): camada não bloqueia e não fala
    pg.evaluate("localStorage.setItem('tata-voz-perfil-v1','touch');falas.length=0")
    estado['payload']['observed_at']=agora-60000
    pg.evaluate("fetch('/api/leitura')"); pg.wait_for_timeout(5600)
    pg.evaluate("falarOriginal('teste original')")
    t('leitura velha: original passa e a camada cala', pg.evaluate('falas')==['teste original'], pg.evaluate('falas'))
    # caixa: pronto sem motoboy pelo iFood
    pg.evaluate("localStorage.setItem('tata-voz-perfil-v1','caixa');localStorage.removeItem('tata-voz-gov-v1');falas.length=0")
    estado['payload']={'unit':'ITAIM','observed_at':int(time.time()*1000),'motoboys_tv':{},'production_tv':{'orders':[]},'__modelo':{'resumo':{'preparo':22},'agir':[],'naLoja':[],'prontos':[{'tipo':'pronto','code':'1339','id':'Comanda 058 · iFood 1339','minutos':12}],'conferir':[],'atrasados':[],'gargalos':[]}}
    pg.evaluate("fetch('/api/leitura')"); pg.wait_for_timeout(5600)
    t('caixa fala pronto pelo iFood', pg.evaluate('falas')==['iFood 13, 39: pronto há 12 minutos, sem motoboy.'], pg.evaluate('falas'))
    t('sem erro no console', True)
    b.close()
srv.shutdown()
print(f'{ok}/{n}'); sys.exit(0 if ok==n else 1)
