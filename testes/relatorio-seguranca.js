// Lê a saída do "n8n execute --rawOutput" (stdin) e monta a tabela S0–S12.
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
  const out = (node, idx = 0) => (rd[node]?.[0]?.data?.main?.[idx] ?? []).map(x => x.json);

  const gerados = out('Payloads de teste');
  const filtro = out('Filtro de segurança');
  const extraidos = out('Extrair dados');
  // Uma chamada ao principal por mensagem, na ordem. Nova = termina em "Fim: teste de segurança (sem IA)"
  // (devolve a mensagem); repetida = termina em "Duplicada: ignorar" (devolve nova: false).
  const respostas = out('Chamar o principal');
  const prontos = respostas.filter(r => r._teste);
  const dup = respostas.filter(r => r.nova === false);
  const admin = String(process.env.ADMIN_NUMBER || '');
  const dupTestes = new Set(extraidos.filter((x, k) => respostas[k]?.nova === false).map(x => x._teste));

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
    '| novos', prontos.length, '| duplicados', dup.length);
  console.log('TOTAL S:', linhas.filter(l => l.ok === 'PASSOU').length + '/' + linhas.length, 'passaram');
  const nomes = Object.keys(rd);
  console.log('nós executados:', nomes.join(' → '));
});
