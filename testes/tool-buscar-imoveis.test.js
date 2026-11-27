// Teste de unidade da ferramenta buscar_imoveis (catálogo FAKE).
// Roda o código EXATO dos nós Code que está nos JSONs do n8n, fora do n8n,
// simulando $json, $env e $('Nó').
//
// Uso (na raiz do repo):  node testes/tool-buscar-imoveis.test.js
//
// Por que existe: no n8n 2.x, uma sub-workflow só pode ser chamada fora do modo
// manual se estiver PUBLICADA. Este teste valida a lógica sem publicar nada.
const fs = require('fs');
const path = require('path');

const wf = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'n8n', 'workflows', f), 'utf8'));
const code = (w, nome) => w.nodes.find(n => n.name === nome).parameters.jsCode;

const tool = wf('tool-buscar-imoveis-fake.json');
const testes = wf('testes-buscar-imoveis-fake.json');

const $env = { SITE_URL: 'https://imobiliaria.selucia.workers.dev' };
const rodar = (js, ctx) => new Function(...Object.keys(ctx), js)(...Object.values(ctx));

const catalogo = rodar(code(tool, 'Catálogo FAKE (2 imóveis)'), { $env, $json: {} }).json;
const casos = rodar(code(testes, 'Casos de teste'), { $env }).map(c => c.json);

let falhas = 0;
const linhas = casos.map(c => {
  const $ = () => ({ item: { json: c } });            // $('Chamado por outro workflow').item.json
  const r = rodar(code(tool, 'Filtrar imóveis'), { $env, $json: catalogo, $ }).json;
  const obtido = r.erro ? 'erro' : r.resultados.map(x => x.codigo);
  const ok = JSON.stringify(obtido) === JSON.stringify(c.esperado);
  if (!ok) falhas++;
  return { caso: c.caso, descricao: c.descricao, esperado: JSON.stringify(c.esperado),
           obtido: JSON.stringify(obtido), resultado: ok ? 'PASSOU' : 'FALHOU' };
});
console.table(linhas);

// Garantia extra: catálogo com formato errado deve FALHAR ALTO, não responder.
try {
  rodar(code(tool, 'Filtrar imóveis'), { $env, $json: { versao: 2, imoveis: [] }, $: () => ({ item: { json: {} } }) });
  console.log('FALHOU: catálogo versao 2 deveria lançar erro'); falhas++;
} catch (e) { console.log('PASSOU: catálogo com formato inesperado lança erro →', e.message); }

process.exit(falhas ? 1 : 0);
