export function retryNavigation(request,response) {
 const url=new URL(request.url);
 if(response.status!==503||request.method!=='GET'||request.headers.get('Sec-Fetch-Mode')!=='navigate'||
    !['/','/operacao-real'].includes(url.pathname))return response;
 const headers=new Headers(response.headers);
 headers.delete('Content-Length');
 headers.delete('Content-Encoding');
 headers.set('Content-Type','text/html; charset=utf-8');
 headers.set('Cache-Control','private, no-store');
 headers.set('Content-Security-Policy',"default-src 'none'; script-src 'sha256-4OHCCt5YjBeeyzmje/+hrtYYTVj2E2HWPVj8HrFDbzE='; base-uri 'none'; frame-ancestors 'none'");
 headers.set('Retry-After','30');
 void response.body?.cancel().catch(()=>{});
 return new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script>setTimeout(function () { window.location.reload(); }, 30000);</script><title>Reconectando · TATÁ Itaim</title><p>Conexão temporariamente indisponível. Nova tentativa em 30 segundos.</p></html>',{status:503,headers});
}
