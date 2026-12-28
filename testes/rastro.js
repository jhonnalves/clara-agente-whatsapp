// Roda DENTRO do n8n descartável. Confere o que ficou guardado:
//   execs <workflowId>     linhas desse workflow no banco do n8n (inclusive as já escondidas)
//   visiveis <workflowId>  as que aparecem na tela de execuções
//   procura <marca>        linhas de qualquer tabela que contêm a marca. Bytes soltos de linhas já apagadas
//                          (espaço livre do SQLite, até ser reaproveitado) só são avisados na tela.
//   conteudo <marca>       o que a execução do principal com essa marca contém
const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const DIR = '/home/node/.n8n', [, , op, alvo] = process.argv;
const abre = () => new DatabaseSync(DIR + '/database.sqlite', { readOnly: true });
if (op === 'execs') console.log(abre().prepare('select count(*) n from execution_entity where workflowId=?').get(alvo).n);
if (op === 'visiveis') console.log(abre().prepare('select count(*) n from execution_entity where workflowId=? and deletedAt is null').get(alvo).n);
if (op === 'conteudo') {
  const d = abre().prepare("select d.data from execution_data d join execution_entity e on e.id=d.executionId where e.workflowId='TFagenteV1Principal'").all().map(r => r.data).find(x => x.includes(alvo)) || '';
  console.log(`texto=${d.includes('atendente ' + alvo)} token=${d.includes('TOKENFALSO')} senha=${d.includes(process.env.WEBHOOK_SENHA)}`);
}
// saida  execuções do principal que terminaram no nó "Saída" com o texto da resposta ("ok/total")
if (op === 'saida') {
  const { parse } = require('/usr/local/lib/node_modules/n8n/node_modules/flatted');
  const rows = abre().prepare("select d.data from execution_data d join execution_entity e on e.id=d.executionId where e.workflowId='TFagenteV1Principal'").all();
  const ok = rows.filter(r => { const x = parse(r.data).resultData || {};
    const out = x.runData?.['Saída']?.[0]?.data?.main?.[0]?.[0]?.json;
    return x.lastNodeExecuted === 'Saída' && out && typeof out.output === 'string' && out.output.length > 0; }).length;
  console.log(`${ok}/${rows.length}`);
}
// erros  execuções (de qualquer workflow) que terminaram com erro
if (op === 'erros') console.log(abre().prepare("select count(*) n from execution_entity where status in ('error','crashed')").get().n);
if (op === 'procura') {
  const db = abre(); let n = 0;
  for (const { name: t } of db.prepare("select name from sqlite_master where type='table'").all())
    for (const { name: c } of db.prepare(`pragma table_info("${t}")`).all())
      n += db.prepare(`select count(*) n from "${t}" where instr(cast("${c}" as text), ?) > 0`).get(alvo).n;
  const soltos = fs.readdirSync(DIR).filter(f => fs.statSync(path.join(DIR, f)).isFile() && fs.readFileSync(path.join(DIR, f)).includes(alvo));
  if (!n && soltos.length) console.error('   (info) bytes de linha já apagada ainda em:', soltos.join(', '));
  console.log(n);
}
