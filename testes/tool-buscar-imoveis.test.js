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

// Garantia: busca vazia devolve o link do site pronto na "mensagem" (para a IA repassar).
const buscar = (params, env = $env) => rodar(code(tool, 'Filtrar imóveis'), { $env: env, $json: catalogo, $: () => ({ item: { json: params } }) }).json;
const casosLink = [
  ['L1', 'busca vazia: mensagem e link_site trazem o SITE_URL',
    () => buscar({ finalidade: 'temporada' }), r => r.total_encontrado === 0 && r.mensagem.includes('https://imobiliaria.selucia.workers.dev') && r.link_site === 'https://imobiliaria.selucia.workers.dev'],
  ['L2', 'SITE_URL com barra no fim: link sem a barra',
    () => buscar({ finalidade: 'temporada' }, { SITE_URL: 'https://x.dev/' }), r => r.mensagem.includes('catálogo completo: https://x.dev ') && r.link_site === 'https://x.dev'],
  ['L3', 'SITE_URL vazio: sem link inventado',
    () => buscar({ finalidade: 'temporada' }, { SITE_URL: '' }), r => !/https?:/.test(r.mensagem) && r.link_site === null],
  ['L4', 'com resultado: sem mensagem nem link_site', () => buscar({ finalidade: 'compra' }), r => r.mensagem === null && r.link_site === null],
];
console.table(casosLink.map(([caso, descricao, f, ok]) => {
  const passou = ok(f());
  if (!passou) falhas++;
  return { caso, descricao, resultado: passou ? 'PASSOU' : 'FALHOU' };
}));

// Busca vazia devolve "alternativas": só o que EXISTE no catálogo (msg 9 do roteiro da fase 5:
// a IA sugeriu Capanema, Castanhal, casa de praia e lote, que não existem no catálogo FAKE).
const alt = r => JSON.stringify(r.alternativas);
// Catálogo maior, só para testar agrupamento, limite de 3 e status.
const im = (codigo, finalidade, tipo, cidade, preco, status = 'disponivel') =>
  ({ codigo, finalidade, tipo, cidade, preco, status, quartos: 2, elegivel_mcmv: false, aceita_financiamento: true });
const grande = { versao: 1, fonte: 'FAKE', imoveis: [
  im('X-1', 'aluguel', 'apartamento', 'Belém', 2000), im('X-2', 'aluguel', 'apartamento', 'Belém', 2100),
  im('X-3', 'aluguel', 'apartamento', 'Castanhal', 1500), im('X-4', 'aluguel', 'apartamento', 'Capanema', 1200),
  im('X-5', 'aluguel', 'apartamento', 'Bragança', 1300, 'reservado'),
  im('X-6', 'aluguel', 'casa_praia', 'Salinópolis', 3000), im('X-7', 'venda', 'apartamento', 'Salinópolis', 300000) ] };
const buscarEm = (cat, params) => rodar(code(tool, 'Filtrar imóveis'), { $env, $json: cat, $: () => ({ item: { json: params } }) }).json;
const casosAlt = [
  ['AL1', 'apto p/ alugar em Salinópolis (caso da msg 9): só Belém, que existe',
    () => buscar({ finalidade: 'aluguel', tipo: 'apartamento', cidade: 'Salinópolis' }),
    r => alt(r) === '[{"cidade":"Belém","tipo":"apartamento","finalidade":"aluguel","quantidade":1,"motivo":"outra cidade"}]' &&
         /SÓ as que estão em "alternativas"/.test(r.mensagem)],
  ['AL2', 'compra de casa em Salinópolis → casa à venda em Bragança (finalidade na língua do lead)',
    () => buscar({ finalidade: 'compra', tipo: 'casa', cidade: 'Salinópolis' }),
    r => alt(r) === '[{"cidade":"Bragança","tipo":"casa","finalidade":"compra","quantidade":1,"motivo":"outra cidade"}]'],
  ['AL3', 'compra de apto em Bragança → outro tipo na mesma cidade (casa)',
    () => buscar({ finalidade: 'compra', tipo: 'apartamento', cidade: 'Bragança' }),
    r => alt(r) === '[{"cidade":"Bragança","tipo":"casa","finalidade":"compra","quantidade":1,"motivo":"outro tipo na mesma cidade"}]'],
  ['AL4', 'temporada (nada parecido): lista vazia e mensagem proíbe sugerir',
    () => buscar({ finalidade: 'temporada' }),
    r => alt(r) === '[]' && /não sugira outra cidade nem outro tipo/.test(r.mensagem)],
  ['AL5', 'compra até 150 mil: orçamento vale nas alternativas → vazia',
    () => buscar({ finalidade: 'compra', preco_max: 150000, cidade: 'Belém' }), r => alt(r) === '[]'],
  ['AL6', 'MCMV vale nas alternativas: aluguel MCMV → vazia',
    () => buscar({ finalidade: 'aluguel', financiamento: 'mcmv', cidade: 'Bragança' }), r => alt(r) === '[]'],
  ['AL7', 'com resultado: alternativas vazia',
    () => buscar({ finalidade: 'compra' }), r => alt(r) === '[]' && r.total_encontrado === 1],
  ['AL8', 'catálogo maior: máx. 3, agrupa por cidade/tipo, conta, ordena por quantidade, ignora reservado',
    () => buscarEm(grande, { finalidade: 'aluguel', tipo: 'apartamento', cidade: 'Salinópolis' }),
    r => r.alternativas.length === 3 &&
         r.alternativas.map(a => `${a.cidade}:${a.quantidade}`).join(',') === 'Belém:2,Capanema:1,Castanhal:1' &&
         !r.alternativas.some(a => a.cidade === 'Bragança')],
  ['AL9', 'catálogo maior até R$ 1.600: orçamento corta Belém e a casa de praia; empate ordena por cidade',
    () => buscarEm(grande, { finalidade: 'aluguel', tipo: 'apartamento', cidade: 'Salinópolis', preco_max: 1600 }),
    r => alt(r) === '[{"cidade":"Capanema","tipo":"apartamento","finalidade":"aluguel","quantidade":1,"motivo":"outra cidade"},' +
                    '{"cidade":"Castanhal","tipo":"apartamento","finalidade":"aluguel","quantidade":1,"motivo":"outra cidade"}]'],
  ['AL10', 'catálogo maior: outro tipo na mesma cidade com rótulo legível',
    () => buscarEm(grande, { finalidade: 'aluguel', tipo: 'casa', cidade: 'Salinópolis' }),
    r => r.alternativas.some(a => a.cidade === 'Salinópolis' && a.tipo === 'casa de praia' && a.motivo === 'outro tipo na mesma cidade') &&
         r.alternativas.length <= 3],
];
console.table(casosAlt.map(([caso, descricao, f, ok]) => {
  const r = f();
  const passou = ok(r);
  if (!passou) { falhas++; console.log(caso, 'obtido:', alt(r), '|', r.mensagem); }
  return { caso, descricao, resultado: passou ? 'PASSOU' : 'FALHOU' };
}));

// ---- ver_imovel (detalhes por código) ----
const ver = wf('tool-ver-imovel-fake.json');
const casosVer = [
  ['V1', 'código existente',          { codigo: 'FAKE-0001' }, r => r.imovel?.codigo === 'FAKE-0001' && !('lat' in r.imovel)],
  ['V2', 'minúsculo e com espaços',   { codigo: ' fake-0002 ' }, r => r.imovel?.codigo === 'FAKE-0002'],
  ['V3', 'código que não existe',     { codigo: 'TF-9999' }, r => /não encontrado/.test(r.erro || '')],
  ['V4', 'sem código (null)',         { codigo: null }, r => /informe o código/.test(r.erro || '')],
];
console.table(casosVer.map(([caso, descricao, params, ok]) => {
  const r = rodar(code(ver, 'Detalhar imóvel'), { $env, $json: catalogo, $: () => ({ item: { json: params } }) }).json;
  const passou = ok(r);
  if (!passou) falhas++;
  return { caso, descricao, resultado: passou ? 'PASSOU' : 'FALHOU' };
}));

// ---- v6: preco_formatado (padrão brasileiro) e oferta do aviso na busca vazia ----
const verCod = (cat, codigo) => rodar(code(ver, 'Detalhar imóvel'), { $env, $json: cat, $: () => ({ item: { json: { codigo } } }) }).json;
const catPreco = { versao: 1, fonte: 'FAKE', imoveis: [
  { codigo: 'P-1', finalidade: 'venda', tipo: 'casa', cidade: 'Belém', preco: 1250000, status: 'disponivel' },
  { codigo: 'P-2', finalidade: 'aluguel', tipo: 'casa', cidade: 'Belém', preco: 1500, status: 'disponivel' },
  { codigo: 'P-3', finalidade: 'temporada', tipo: 'casa_praia', cidade: 'Salinópolis', preco: null, status: 'disponivel' } ] };
const pf = (r, cod) => r.resultados.find(x => x.codigo === cod)?.preco_formatado;
const casosPreco = [
  ['PF1', 'venda FAKE-0001: "R$ 185.000"', () => pf(buscar({ finalidade: 'compra' }), 'FAKE-0001') === 'R$ 185.000'],
  ['PF2', 'aluguel FAKE-0002: "R$ 2.200/mês"', () => pf(buscar({ finalidade: 'aluguel' }), 'FAKE-0002') === 'R$ 2.200/mês'],
  ['PF3', 'venda com milhão: "R$ 1.250.000"', () => pf(buscarEm(catPreco, {}), 'P-1') === 'R$ 1.250.000'],
  ['PF4', 'aluguel "R$ 1.500/mês"', () => pf(buscarEm(catPreco, {}), 'P-2') === 'R$ 1.500/mês'],
  ['PF5', 'sem preço: null', () => pf(buscarEm(catPreco, { finalidade: 'temporada' }), 'P-3') === null],
  ['PF6', 'ver_imovel venda: "R$ 185.000"', () => verCod(catalogo, 'FAKE-0001').imovel.preco_formatado === 'R$ 185.000'],
  ['PF7', 'ver_imovel aluguel: "R$ 2.200/mês"', () => verCod(catalogo, 'FAKE-0002').imovel.preco_formatado === 'R$ 2.200/mês'],
  ['PF8', 'ver_imovel sem preço: null', () => verCod(catPreco, 'P-3').imovel.preco_formatado === null],
];
const OFERTA = 'Ofereça deixar o perfil anotado para avisar quando surgir um imóvel assim.';
const casosOferta = [
  ['AV1', 'busca vazia SEM alternativas: link + oferta do aviso no fim',
    () => { const m = buscar({ finalidade: 'temporada' }).mensagem; return m.includes('https://imobiliaria.selucia.workers.dev') && m.endsWith(OFERTA); }],
  ['AV2', 'busca vazia COM alternativas: alternativas + oferta do aviso',
    () => { const m = buscar({ finalidade: 'aluguel', tipo: 'apartamento', cidade: 'Salinópolis' }).mensagem; return /SÓ as que estão em "alternativas"/.test(m) && m.endsWith(OFERTA); }],
  ['AV3', 'busca vazia sem SITE_URL: oferta continua', () => buscar({ finalidade: 'temporada' }, { SITE_URL: '' }).mensagem.endsWith(OFERTA)],
  ['AV4', 'com resultado: sem mensagem (sem oferta)', () => buscar({ finalidade: 'compra' }).mensagem === null],
];
console.table([...casosPreco, ...casosOferta].map(([caso, descricao, f]) => {
  const passou = f() === true;
  if (!passou) falhas++;
  return { caso, descricao, resultado: passou ? 'PASSOU' : 'FALHOU' };
}));

// O catálogo da busca e o do ver_imovel precisam ser o MESMO código.
if (code(ver, 'Catálogo FAKE (2 imóveis)') !== code(tool, 'Catálogo FAKE (2 imóveis)')) {
  console.log('FALHOU: catálogos diferentes entre buscar_imoveis e ver_imovel'); falhas++;
} else console.log('PASSOU: buscar_imoveis e ver_imovel usam o mesmo catálogo');

process.exit(falhas ? 1 : 0);
