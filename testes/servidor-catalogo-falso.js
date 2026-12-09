// SERVIDOR FALSO do catálogo, SÓ para o n8n descartável do rodar-testes-fase5.sh.
// Roda DENTRO do container descartável, em 127.0.0.1:8099 (nada fica exposto fora dele), e o
// descartável sobe com CATALOGO_URL apontando para cá: os testes usam o nó HTTP Request de
// verdade, sem internet e sem tocar o site.
//
// Uso: node servidor-catalogo-falso.js <arquivo do catálogo fixo>
// O modo vem do arquivo /tmp/catalogo-modo (lido a cada pedido; sem arquivo = ok):
//   ok    → 200, o catálogo fixo (application/json)
//   fora  → derruba a conexão sem responder (site fora do ar)
//   500   → HTTP 500
//   html  → 200 com uma página HTML no lugar do JSON
//   v2    → 200, o catálogo com "versao": 2
//   lento → responde só depois de 7 s (passa do timeout de 5 s do nó)
// Cada pedido soma 1 em /tmp/catalogo-pedidos (para conferir a nova tentativa do nó).
const http = require('http');
const fs = require('fs');

const catalogo = fs.readFileSync(process.argv[2], 'utf8');
const MODO = '/tmp/catalogo-modo', PEDIDOS = '/tmp/catalogo-pedidos';
const modo = () => { try { return fs.readFileSync(MODO, 'utf8').trim() || 'ok'; } catch (e) { return 'ok'; } };
const conta = () => { let n = 0; try { n = Number(fs.readFileSync(PEDIDOS, 'utf8')) || 0; } catch (e) {} fs.writeFileSync(PEDIDOS, String(n + 1)); };

http.createServer((req, res) => {
  conta();
  const m = modo();
  if (req.url !== '/api/imoveis.json') { res.writeHead(404); return res.end('nao encontrado'); }
  if (m === 'fora') return req.socket.destroy();
  if (m === '500') { res.writeHead(500, { 'content-type': 'text/plain' }); return res.end('Internal Server Error'); }
  if (m === 'html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!DOCTYPE html><html><body>Pagina</body></html>'); }
  if (m === 'v2') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ...JSON.parse(catalogo), versao: 2 })); }
  const ok = () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(catalogo); };
  if (m === 'lento') return setTimeout(() => { if (!res.destroyed) ok(); }, 7000);
  ok();
}).listen(8099, '127.0.0.1', () => console.log('catálogo falso em 127.0.0.1:8099'));
