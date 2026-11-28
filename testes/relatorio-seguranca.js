// Lê a saída do "n8n execute --rawOutput" (stdin) e monta a tabela S0–S9.
// Não imprime números de telefone. Uso: veja testes/rodar-testes-seguranca.sh
let s = '';
process.stdin.on('data', d => (s += d)).on('end', () => {
  // A saída pode ser o JSON puro (sucesso) ou um dump do JSON seguido de logs (erro).
  const i = s.indexOf('{\n  "data"') >= 0 ? s.indexOf('{\n  "data"') : s.indexOf('{"data"');
  const fim = s.indexOf('\n}\n', i) >= 0 ? s.indexOf('\n}\n', i) + 2 : s.length;
  const S8 = process.argv[2] === 'S8';   // rodada S8: tudo deve ser descartado
  let run;
  try { run = JSON.parse(s.slice(i, fim)); } catch (e) {
    console.log('SAÍDA NÃO-JSON (erro na execução?):\n' + s.slice(0, 3000)); return;
  }
  const rd = run.data.resultData.runData;
  const err = run.data.resultData.error;
  if (err) console.log('execução parou em:', err.node?.name, '→', err.description || err.message);
  const dedupe = (rd['Deduplicação']?.[0]?.data?.main?.[0] ?? []).map(x => x.json);
  console.log('saída da Deduplicação (nova?):', dedupe.map(d => d.nova).join(', ') || '(não executou)');
  const out = (node, idx = 0) => (rd[node]?.[0]?.data?.main?.[idx] ?? []).map(x => x.json);

  const gerados = out('Payloads de teste');
  const filtro = out('Filtro de segurança');
  const extraidos = out('Extrair dados');
  const prontos = out('Mensagem pronta');
  // Saída "false" do IF = mensagens que o banco já conhecia (duplicadas)
  const dup = out('Mensagem nova?', 1);
  // Fase 4: mensagens de teste param ANTES da IA (não gastam requisição).
  const fimTeste = out('Fim: teste de segurança (sem IA)');
  const ia = Object.keys(rd).filter(n => /Agente|Modelo|Preparar entrada/.test(n));
  const admin = String(process.env.ADMIN_NUMBER || '');

  const idParaTeste = {};
  extraidos.forEach(x => (idParaTeste[x.message_id] = idParaTeste[x.message_id] || []).push(x._teste));
  const dupTestes = new Set();
  dup.forEach(d => { const ts = idParaTeste[d.message_id] || []; dupTestes.add(ts[ts.length - 1]); });

  const linhas = gerados.map(g => {
    const t = g._teste;
    const passouFiltro = filtro.some(f => f._teste === t);
    const pronto = prontos.find(p => p._teste === t);
    let obtido;
    if (!passouFiltro) obtido = 'descarta';
    else if (pronto) obtido = 'passa';
    else if (dupTestes.has(t)) obtido = 'duplicada';
    else obtido = '???';
    const telOk = pronto ? (pronto.telefone === admin ? 'telefone canônico OK' : 'telefone DIFERENTE do admin') : '';
    const esperado = S8 ? 'descarta' : g._esperado;
    return { teste: t, esperado, obtido, ok: esperado === obtido ? 'PASSOU' : 'FALHOU', obs: telOk };
  });
  console.table(linhas);
  console.log('itens: gerados', gerados.length, '| passaram filtro', filtro.length,
    '| novos', prontos.length, '| duplicados', dup.length, '| pararam antes da IA', fimTeste.length);
  console.log('nós de IA executados:', ia.length ? ia.join(', ') + '  <-- NÃO deveria!' : 'nenhum (ok: teste não gasta requisição)');
  const nomes = Object.keys(rd);
  console.log('nós executados:', nomes.join(' → '));
});
