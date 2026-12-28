// SÓ LEITURA. Roda DENTRO do contêiner do n8n. Usado por scripts/aplicar-etapa4.sh.
//   node conferir-execucoes.js max            → maior id de execução hoje
//   node conferir-execucoes.js <desde_id>     → resumo das execuções com id maior que desde_id:
//     modelo=<vezes que um nó de modelo rodou>  envio=<vezes que "Evolution: enviar texto" rodou>
//     erros=<execuções com erro>  principal=<execuções do principal>  enviar=<execuções do "enviar da fila">
// Não imprime conteúdo de mensagens, números nem segredos.
const { DatabaseSync } = require('node:sqlite');
const { parse } = require('/usr/local/lib/node_modules/n8n/node_modules/flatted');
const db = new DatabaseSync('/home/node/.n8n/database.sqlite', { readOnly: true });
if (process.argv[2] === 'max') {
  console.log(db.prepare('select coalesce(max(id), 0) n from execution_entity').get().n);
} else {
  const desde = Number(process.argv[2] || 0);
  const rows = db.prepare(`select e.id, e.status, e.workflowId, d.data from execution_entity e
                           left join execution_data d on d.executionId = e.id where e.id > ?`).all(desde);
  let modelo = 0, envio = 0, erros = 0, principal = 0, enviar = 0;
  for (const r of rows) {
    if (['error', 'crashed'].includes(r.status)) erros++;
    if (r.workflowId === 'TFagenteV1Principal') principal++;
    if (r.workflowId === 'TFenviarDaFila') enviar++;
    if (!r.data) continue;
    const rd = parse(r.data).resultData?.runData || {};
    modelo += (rd['Modelo principal (OpenRouter)'] || []).length + (rd['Modelo reserva (OpenRouter)'] || []).length;
    envio += (rd['Evolution: enviar texto'] || []).length;
  }
  console.log(`modelo=${modelo} envio=${envio} erros=${erros} principal=${principal} enviar=${enviar}`);
}
