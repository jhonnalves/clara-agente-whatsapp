// Conta, nas execuções do n8n descartável, quantas vezes cada nó de modelo rodou
// (= requisições ao OpenRouter) e quais ferramentas foram chamadas com quais parâmetros.
const N = '/usr/local/lib/node_modules/n8n/node_modules/';
const sqlite3 = require(N + 'sqlite3');
const { parse } = require(N + 'flatted');
const db = new sqlite3.Database('/home/node/.n8n/database.sqlite', sqlite3.OPEN_READONLY);
db.all(`select e.id, e.status, e.mode, w.name as wf, d.data from execution_entity e
        join execution_data d on d.executionId = e.id join workflow_entity w on w.id = e.workflowId
        order by e.id`, (err, rows) => {
  if (err) { console.log('erro lendo execuções:', err.message); return; }
  let total = 0;
  for (const r of rows) {
    if (r.wf !== 'Agente Terra Firme - v1') continue;   // chamado pelo porteiro (ou pelo chat)
    const rd = parse(r.data).resultData.runData || {};
    const princ = (rd['Modelo principal (OpenRouter)'] || []);
    const res = (rd['Modelo reserva (OpenRouter)'] || []);
    const erros = [...princ, ...res].filter(x => x.error).map(x => x.error.message?.slice(0, 120));
    const tools = ['buscar_imoveis', 'ver_imovel', 'atualizar_lead', 'pedir_humano'].flatMap(t => (rd[t] || []).map(x =>
      t + '(' + JSON.stringify(x.inputOverride?.ai_tool?.[0]?.[0]?.json ?? x.data?.ai_tool?.[0]?.[0]?.json?.query ?? '') .slice(0, 160) + ')'));
    total += princ.length + res.length;
    console.log(`execução ${r.id} (${r.status}): principal ${princ.length}x | reserva ${res.length}x` +
      (erros.length ? ' | erros: ' + erros.join(' ; ') : ''));
    tools.forEach(t => console.log('   ferramenta:', t));
  }
  console.log('TOTAL de chamadas ao OpenRouter neste teste:', total);
});
