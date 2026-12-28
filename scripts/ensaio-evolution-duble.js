// DUBLÊ da API da Evolution, SÓ para o ensaio da etapa 4 (scripts/ensaio-etapa4.sh).
// Roda num contêiner da rede interna do ensaio (sem internet) e mexe só na CÓPIA do banco da Evolution.
// Faz o mínimo que o scripts/aplicar-etapa4.sh usa:
//   GET  /                       → 200 (pronta)
//   POST /webhook/set/<instância> com o cabeçalho apikey = AUTHENTICATION_API_KEY → grava o webhook na
//        tabela evolution_api."Webhook" da cópia, como a Evolution 2.3.7 faz (url, enabled, events, headers,
//        byEvents, base64) e responde 201. Chave errada: 401. Instância que não existe: 404.
const http = require('http');
const { Client } = require('/usr/local/lib/node_modules/n8n/node_modules/pg');

async function gravar(inst, w) {
  const c = new Client();   // PGHOST, PGUSER, PGPASSWORD, PGDATABASE vêm do ambiente
  await c.connect();
  try {
    const i = await c.query('select id from evolution_api."Instance" where name = $1', [inst]);
    if (!i.rows.length) return 404;
    await c.query(`update evolution_api."Webhook" set url = $2, enabled = $3, events = $4::jsonb, headers = $5::jsonb,
                   "webhookByEvents" = $6, "webhookBase64" = $7, "updatedAt" = now() where "instanceId" = $1`,
      [i.rows[0].id, w.url, w.enabled === true, JSON.stringify(w.events || []), JSON.stringify(w.headers ?? null),
       w.byEvents === true, w.base64 === true]);
    return 201;
  } finally { await c.end(); }
}

http.createServer((req, res) => {
  let b = '';
  req.on('data', d => (b += d)).on('end', async () => {
    if (req.method === 'GET' && req.url === '/') { res.writeHead(200); return res.end('{"status":200}'); }
    const m = req.url.match(/^\/webhook\/set\/([^/?]+)$/);
    if (!m || req.method !== 'POST') { res.writeHead(404); return res.end('{}'); }
    if (!process.env.AUTHENTICATION_API_KEY || req.headers.apikey !== process.env.AUTHENTICATION_API_KEY) { res.writeHead(401); return res.end('{}'); }
    try {
      const st = await gravar(decodeURIComponent(m[1]), JSON.parse(b || '{}').webhook || {});
      res.writeHead(st); res.end('{}');
    } catch (e) { res.writeHead(500); res.end(JSON.stringify({ erro: e.message })); }
  });
}).listen(8080, () => console.log('dublê da Evolution em :8080'));
