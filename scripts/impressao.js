// SÓ LEITURA. Uma linha por workflow e por credencial, com hash (sem valores).
// Usado por scripts/aplicar-etapa2.sh (roda dentro do contêiner do n8n).
const { DatabaseSync } = require('node:sqlite'), c = require('node:crypto');
const db = new DatabaseSync('/home/node/.n8n/database.sqlite', { readOnly: true });
const h = x => c.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
for (const r of db.prepare('select id,name,active,nodes,connections,settings from workflow_entity order by id').all()) console.log('wf', r.id, 'pub=' + r.active, h([r.name, r.nodes, r.connections, r.settings]));
for (const r of db.prepare('select id,name,type,data from credentials_entity order by id').all()) console.log('cred', r.id, h([r.name, r.type, r.data]));
