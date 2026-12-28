// EVOLUTION FALSA, SÓ para o n8n descartável do testes/rodar-testes-envio.sh.
// Roda DENTRO do container descartável, em 127.0.0.1:8098, e o descartável sobe com EVOLUTION_API_URL
// apontando para cá. Ela NÃO envia nada: só ANOTA, uma linha JSON por chamada, em /tmp/evolution-chamadas.jsonl:
//   { rota, instancia, chave_ok, numero, texto }   (chave_ok = o cabeçalho apikey é a chave FALSA do descartável)
//
// POST /message/sendText/<instância>  → 201 { key: { id } }, como a Evolution v2.
//   Texto com "[FALHA500]" → 500 (para testar o "erro", sem nova tentativa).
//   Depois de responder, faz o que a Evolution real faz: manda ao webhook do porteiro o ECO da mensagem
//   enviada (messages.upsert com fromMe: true) e um evento send.message. O teste confere que o eco
//   não gera resposta (sem loop).
// Qualquer outra rota (ex.: marcar como lida) → 404, mas também é anotada: o teste exige que não haja nenhuma.
const http = require('http');
const fs = require('fs');

const LOG = '/tmp/evolution-chamadas.jsonl';
const WEBHOOK = 'http://127.0.0.1:5678/webhook/terra-firme-whatsapp';
let n = 0;

function eco(numero, texto, instancia) {
  const agora = Math.floor(Date.now() / 1000);
  const data = { key: { remoteJid: `${numero}@s.whatsapp.net`, fromMe: true, id: `ECO-${Date.now()}-${n}` },
    pushName: 'Clara', message: { conversation: texto }, messageType: 'conversation', messageTimestamp: agora };
  for (const event of ['messages.upsert', 'send.message']) {
    fetch(WEBHOOK, { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-senha-porteiro': process.env.WEBHOOK_SENHA || '' },
      body: JSON.stringify({ event, instance: instancia, data }) }).catch(() => {});
  }
}

http.createServer((req, res) => {
  let corpo = '';
  req.on('data', d => (corpo += d)).on('end', () => {
    let b = {};
    try { b = JSON.parse(corpo || '{}'); } catch (e) { b = { invalido: corpo.slice(0, 100) }; }
    const m = req.url.match(/^\/message\/sendText\/([^/?]+)$/);
    const linha = { rota: `${req.method} ${req.url.replace(/\/[^/]*$/, '/…')}`,
      instancia: m ? decodeURIComponent(m[1]) : null,
      chave_ok: req.headers.apikey === process.env.EVOLUTION_API_KEY && !!process.env.EVOLUTION_API_KEY,
      numero: b.number ?? null, texto: b.text ?? null };
    fs.appendFileSync(LOG, JSON.stringify(linha) + '\n');
    if (!m || req.method !== 'POST') { res.writeHead(404); return res.end('{}'); }
    n++;
    if (String(b.text).includes('[FALHA500]')) {
      res.writeHead(500, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ status: 500, error: 'Internal Server Error (falsa)' }));
    }
    res.writeHead(201, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ key: { remoteJid: `${b.number}@s.whatsapp.net`, fromMe: true, id: `FALSO${n}` },
      message: { conversation: b.text }, status: 'PENDING' }));
    setTimeout(() => eco(b.number, b.text, linha.instancia), 300);
  });
}).listen(8098, '127.0.0.1', () => console.log('Evolution falsa em 127.0.0.1:8098'));
