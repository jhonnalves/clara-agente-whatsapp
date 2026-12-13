// Teste de unidade das ferramentas buscar_imoveis e ver_imovel, com o CATÁLOGO REAL do site
// numa cópia FIXA (testes/fixtures/imoveis-v1.json): sem internet, e os resultados não mudam
// quando o site muda. Roda o código EXATO dos nós Code que está nos JSONs do n8n, fora do n8n,
// simulando $json (a saída do nó HTTP "Catálogo do site"), $env e $('Nó').
//
// Uso (na raiz do repo):  node testes/tool-buscar-imoveis.test.js
//
// Para atualizar a cópia fixa (só quando o site mudar de propósito): baixar
// ${SITE_URL}/api/imoveis.json para testes/fixtures/imoveis-v1.json e rever os esperados abaixo.
const fs = require('fs');
const path = require('path');

const wf = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'n8n', 'workflows', f), 'utf8'));
const code = (w, nome) => {
  const n = w.nodes.find(x => x.name === nome);
  if (!n) throw new Error(`nó "${nome}" não existe em ${w.name}`);
  return n.parameters.jsCode;
};

const tool = wf('tool-buscar-imoveis.json');
const ver = wf('tool-ver-imovel.json');
const testes = wf('testes-buscar-imoveis.json');

const SITE = 'https://imobiliaria.selucia.workers.dev';
const $env = { SITE_URL: SITE };
const rodar = (js, ctx) => new Function(...Object.keys(ctx), js)(...Object.values(ctx));

// O que o nó HTTP entrega: o corpo como TEXTO em "corpo" (responseFormat text).
const FIXO = fs.readFileSync(path.join(__dirname, 'fixtures', 'imoveis-v1.json'), 'utf8');
const real = JSON.parse(FIXO);
const http = cat => ({ corpo: typeof cat === 'string' ? cat : JSON.stringify(cat) });
const SITE_OK = http(FIXO);

let falhas = 0;
const tabela = casos => console.table(casos.map(([caso, descricao, f, ok]) => {
  let r, passou;
  try { r = f(); passou = ok(r) === true; } catch (e) { r = 'EXCEÇÃO: ' + e.message; passou = false; }
  if (!passou) { falhas++; console.log(caso, 'obtido:', JSON.stringify(r).slice(0, 400)); }
  return { caso, descricao, resultado: passou ? 'PASSOU' : 'FALHOU' };
}));

const buscarEm = (entrada, params, env = $env) =>
  rodar(code(tool, 'Filtrar imóveis'), { $env: env, $json: entrada, $: () => ({ item: { json: params } }) }).json;
const buscar = (params, env) => buscarEm(SITE_OK, params, env);
const verEm = (entrada, codigo, env = $env) =>
  rodar(code(ver, 'Detalhar imóvel'), { $env: env, $json: entrada, $: () => ({ item: { json: { codigo } } }) }).json;
const verCod = codigo => verEm(SITE_OK, codigo);
const cods = r => (r.resultados || []).map(x => x.codigo);

// ---- a cópia fixa é o que os esperados supõem ----
tabela([
  ['D1', 'cópia fixa: versao 1, 12 imóveis', () => real, r => r.versao === 1 && r.imoveis.length === 12],
  ['D2', 'cópia fixa: TF-0098 vendido e TF-0171 reservado', () => real,
    r => r.imoveis.find(i => i.codigo === 'TF-0098').status === 'vendido' && r.imoveis.find(i => i.codigo === 'TF-0171').status === 'reservado'],
]);

// ---- T1–T10: os MESMOS casos do workflow de testes do n8n ----
const casos = rodar(code(testes, 'Casos de teste'), { $env }).map(c => c.json);
console.table(casos.map(c => {
  const r = buscarEm(SITE_OK, c);
  const obtido = r.erro ? 'erro' : cods(r);
  const ok = JSON.stringify(obtido) === JSON.stringify(c.esperado);
  if (!ok) falhas++;
  return { caso: c.caso, descricao: c.descricao, esperado: JSON.stringify(c.esperado),
           obtido: JSON.stringify(obtido), resultado: ok ? 'PASSOU' : 'FALHOU' };
}));

// ---- catálogo fora do ar ou inválido: erro claro, sem imóvel, sem exceção ----
const FALHAS_SITE = [
  ['F1', 'site fora do ar (conexão recusada)', { error: { message: 'connect ECONNREFUSED 104.21.0.1:443' } }, /ECONNREFUSED/],
  ['F2', 'timeout', { error: { message: 'timeout of 5000ms exceeded' } }, /timeout/],
  ['F3', 'HTTP 500', { error: { message: '500 - "Internal Server Error"' } }, /500/],
  ['F4', 'erro como texto solto', { error: 'socket hang up' }, /socket hang up/],
  ['F5', 'HTML no lugar do JSON', http('<!DOCTYPE html><html><body>Não encontrado</body></html>'), /não é JSON/],
  ['F6', 'versão errada (2)', http({ ...real, versao: 2 }), /versao 2/],
  ['F7', 'sem versão', http({ imoveis: real.imoveis }), /versao null/],
  ['F8', 'versão 1 sem a lista de imóveis', http({ versao: 1, total: 0 }), /imoveis/],
  ['F9', 'corpo vazio', { corpo: '' }, /não é JSON/],
  ['F10', 'nada (item vazio)', null, /sem resposta/],
];
const indisponivel = (r, re) => r.erro === 'catalogo_indisponivel' && r.catalogo_indisponivel === true &&
  re.test(r.detalhe) && !r.resultados && !r.imovel && r.link_site === SITE &&
  r.mensagem.includes(SITE) && /NÃO cite nenhum imóvel/.test(r.mensagem);
tabela(FALHAS_SITE.flatMap(([caso, descricao, entrada, re]) => [
  [caso + 'b', 'buscar_imoveis: ' + descricao, () => buscarEm(entrada, { finalidade: 'compra' }), r => indisponivel(r, re)],
  [caso + 'v', 'ver_imovel: ' + descricao, () => verEm(entrada, 'TF-0142'), r => indisponivel(r, re)],
]));
tabela([
  ['F11', 'sem SITE_URL: erro claro sem link inventado', () => buscarEm({ error: { message: 'x' } }, {}, { SITE_URL: '' }),
    r => r.catalogo_indisponivel === true && r.link_site === null && !/https?:/.test(r.mensagem)],
  ['F12', 'corpo já em objeto (resposta autodetectada) também é aceito', () => buscarEm({ corpo: real }, { finalidade: 'temporada' }),
    r => JSON.stringify(cods(r)) === '["TF-0150"]'],
]);

// ---- terreno / lote (um terreno AVULSO montado só para o teste: o site ainda não tem) ----
const comTerreno = http({ ...real, imoveis: [...real.imoveis,
  { codigo: 'X-T1', finalidade: 'venda', tipo: 'terreno', status: 'disponivel', cidade: 'Bragança', preco: 50000, quartos: 0, destaque: false },
  { codigo: 'X-T2', finalidade: 'venda', tipo: 'terreno', status: 'vendido', cidade: 'Bragança', preco: 40000, quartos: 0, destaque: false }] });
const alt = r => JSON.stringify(r.alternativas);
tabela([
  ['TR1', '"terreno" busca terreno E lote (vendido fora; destaque primeiro)', () => buscarEm(comTerreno, { tipo: 'terreno', cidade: 'Bragança' }),
    r => JSON.stringify(cods(r)) === '["TF-0170","X-T1"]'],
  ['TR2', '"lote" busca os dois também', () => buscarEm(comTerreno, { tipo: 'lote', cidade: 'Bragança' }),
    r => JSON.stringify(cods(r)) === '["TF-0170","X-T1"]'],
  ['TR3', '"loteamento" explícito: só lote_loteamento', () => buscarEm(comTerreno, { tipo: 'loteamento' }),
    r => JSON.stringify(cods(r)) === '["TF-0170"]'],
  ['TR4', '"Terrenos" com maiúscula e plural', () => buscarEm(comTerreno, { tipo: 'Terrenos' }),
    r => JSON.stringify(cods(r)) === '["TF-0170","X-T1"]'],
  ['TR5', 'filtros_aplicados mostra os dois tipos', () => buscar({ tipo: 'terreno' }),
    r => JSON.stringify(r.filtros_aplicados.tipo) === '["terreno","lote_loteamento"]'],
  ['TR6', 'terreno em Salinópolis: alternativa é o lote de Bragança; "outro tipo" não traz lote',
    () => buscar({ tipo: 'terreno', cidade: 'Salinópolis' }),
    r => r.total_encontrado === 0 && r.alternativas[0].cidade === 'Bragança' && r.alternativas[0].tipo === 'lote' &&
         r.alternativas.filter(a => a.motivo === 'outro tipo na mesma cidade').every(a => a.tipo !== 'lote' && a.tipo !== 'terreno')],
  ['TR7', 'tipo inválido cita terreno na lista', () => buscar({ tipo: 'cobertura' }), r => /terreno, lote/.test(r.erro)],
]);

// ---- "casa" inclui casa de praia (reteste de 13/12, D1) e outros sinônimos ----
tabela([
  ['CP1', 'temporada + casa + Salinópolis → TF-0150 (casa_praia)', () => buscar({ finalidade: 'temporada', tipo: 'casa', cidade: 'Salinópolis' }),
    r => JSON.stringify(cods(r)) === '["TF-0150"]' && JSON.stringify(r.filtros_aplicados.tipo) === '["casa","casa_praia"]'],
  ['CP2', 'compra + casa + Salinópolis → TF-0119 (casa de praia à venda)', () => buscar({ finalidade: 'compra', tipo: 'casa', cidade: 'Salinópolis' }),
    r => JSON.stringify(cods(r)) === '["TF-0119"]'],
  ['CP3', '"casa de praia" explícito: só casa_praia (a casa do Riozinho fica de fora)', () => buscar({ finalidade: 'compra', tipo: 'casa de praia' }),
    r => JSON.stringify(cods(r)) === '["TF-0119"]'],
  ['CP4', 'compra + casa + Bragança: a casa (casa de praia não existe lá) e T1 continua igual', () => buscar({ finalidade: 'compra', tipo: 'casa', cidade: 'Bragança' }),
    r => JSON.stringify(cods(r)) === '["TF-0142"]'],
  ['CP5', '"casas" (plural) = casa', () => buscar({ finalidade: 'temporada', tipo: 'casas' }), r => JSON.stringify(cods(r)) === '["TF-0150"]'],
  ['CP6', 'casa em cidade sem casa: alternativa NÃO sugere "casa de praia" como outro tipo da mesma cidade',
    () => buscar({ finalidade: 'temporada', tipo: 'casa', cidade: 'Belém' }),
    r => r.total_encontrado === 0 && !r.alternativas.some(a => a.tipo === 'casa de praia' && a.motivo === 'outro tipo na mesma cidade')],
  ['CP7', '"loja", "sala comercial" e "comercial" = ponto_comercial (TF-0109)', () => ['loja', 'sala comercial', 'comercial'].map(t => cods(buscar({ tipo: t }))),
    r => r.every(x => JSON.stringify(x) === '["TF-0109"]')],
  ['CP8', '"chácara" e "fazenda" = sitio (TF-0084)', () => ['chácara', 'fazenda'].map(t => cods(buscar({ tipo: t }))),
    r => r.every(x => JSON.stringify(x) === '["TF-0084"]')],
  ['CP9', 'todo tipo do catálogo é alcançável por alguma palavra', () => [...new Set(real.imoveis.map(i => i.tipo))],
    tiposDoSite => tiposDoSite.every(t => ['casa', 'apartamento', 'terreno', 'ponto comercial', 'sitio'].some(w => (buscar({ tipo: w }).filtros_aplicados.tipo || []).includes(t)))],
]);

// ---- condomínio e IPTU formatados com "/mês" (reteste de 13/12, B1 e C1) ----
tabela([
  ['CO1', 'busca: condominio_formatado "R$ 580/mês" (TF-0163) e sem o número cru', () => buscar({ finalidade: 'aluguel', cidade: 'Belém' }).resultados[0],
    i => i.condominio_formatado === 'R$ 580/mês' && !('condominio' in i)],
  ['CO2', 'busca: sem condomínio = null', () => buscar({ finalidade: 'compra', cidade: 'Bragança', tipo: 'casa' }).resultados[0], i => i.condominio_formatado === null],
  ['CO3', 'ver_imovel: condomínio e IPTU com "/mês"', () => verCod('TF-0131').imovel,
    i => i.condominio_formatado === 'R$ 320/mês' && i.iptu_formatado === 'R$ 60/mês' && i.condominio === 320],
  ['CO4', 'ver_imovel: milhar com ponto', () => verEm(http({ versao: 1, imoveis: [{ codigo: 'X-C1', status: 'disponivel', condominio: 1250 }] }), 'X-C1').imovel,
    i => i.condominio_formatado === 'R$ 1.250/mês' && i.iptu_formatado === null],
]);

// ---- status: a busca só oferece "disponivel"; ver_imovel explica o resto ----
const tf0163 = real.imoveis.find(i => i.codigo === 'TF-0163');
const comAlugado = http({ ...real, imoveis: [...real.imoveis, { ...tf0163, codigo: 'X-A1', status: 'alugado', url: SITE + '/imoveis/X-A1' }] });
tabela([
  ['S1', 'alugado não aparece na busca', () => buscarEm(comAlugado, { finalidade: 'aluguel', cidade: 'Belém' }),
    r => JSON.stringify(cods(r)) === '["TF-0163"]'],
  ['S2', 'alugado não conta nas alternativas', () => buscarEm(comAlugado, { finalidade: 'aluguel', tipo: 'apartamento', cidade: 'Salinópolis' }),
    r => alt(r) === '[{"cidade":"Belém","tipo":"apartamento","finalidade":"aluguel","quantidade":1,"motivo":"outra cidade"}]'],
  ['S3', 'ver_imovel alugado: status + aviso "já está alugado"', () => verEm(comAlugado, 'X-A1'),
    r => r.imovel.status === 'alugado' && /já está alugado \(tem inquilino\)/.test(r.aviso) && /ofereça buscar parecidos/.test(r.aviso)],
  ['S4', 'ver_imovel vendido (TF-0098)', () => verCod('TF-0098'),
    r => r.imovel.status === 'vendido' && /já foi vendido/.test(r.aviso) && /Não ofereça como disponível/.test(r.aviso)],
  ['S5', 'ver_imovel reservado (TF-0171)', () => verCod('TF-0171'),
    r => r.imovel.status === 'reservado' && /reservado/.test(r.aviso)],
  ['S6', 'ver_imovel disponível: sem aviso', () => verCod('TF-0131'), r => r.aviso === null],
  ['S7', 'status desconhecido: aviso genérico com o status', () => verEm(http({ ...real, imoveis: [{ ...tf0163, codigo: 'X-S1', status: 'em_obra' }] }), 'X-S1'),
    r => /está em_obra/.test(r.aviso)],
  ['S8', 'busca nunca traz vendido/reservado', () => buscar({}),
    r => cods(r).length === 5 && r.total_encontrado === 10 && !cods(r).includes('TF-0098') && !cods(r).includes('TF-0171')],
]);

// ---- ver_imovel: básico ----
tabela([
  ['V1', 'código existente, sem coordenadas nem slug', () => verCod('TF-0131'),
    r => r.imovel.codigo === 'TF-0131' && !('lat' in r.imovel) && !('loteamento_slug' in r.imovel) && r.imovel.url === SITE + '/imoveis/TF-0131'],
  ['V2', 'minúsculo e com espaços', () => verCod(' tf-0163 '), r => r.imovel?.codigo === 'TF-0163'],
  ['V3', 'código que não existe', () => verCod('TF-9999'), r => /não encontrado/.test(r.erro || '') && !r.catalogo_indisponivel],
  ['V4', 'sem código (null)', () => verCod(null), r => /informe o código/.test(r.erro || '')],
]);

// ---- preço formatado: venda, aluguel /mês, temporada /diária ----
const pf = (r, cod) => r.resultados.find(x => x.codigo === cod)?.preco_formatado;
const catPreco = http({ versao: 1, imoveis: [
  { codigo: 'P-1', finalidade: 'venda', tipo: 'casa', cidade: 'Belém', preco: 1250000, status: 'disponivel' },
  { codigo: 'P-3', finalidade: 'temporada', tipo: 'casa_praia', cidade: 'Salinópolis', preco: null, status: 'disponivel' } ] });
tabela([
  ['PF1', 'venda TF-0142: "R$ 385.000"', () => pf(buscar({ finalidade: 'compra', cidade: 'Bragança' }), 'TF-0142'), r => r === 'R$ 385.000'],
  ['PF2', 'aluguel TF-0163: "R$ 2.600/mês"', () => pf(buscar({ finalidade: 'aluguel', cidade: 'Belém' }), 'TF-0163'), r => r === 'R$ 2.600/mês'],
  ['PF3', 'temporada TF-0150: "R$ 950/diária"', () => pf(buscar({ finalidade: 'temporada' }), 'TF-0150'), r => r === 'R$ 950/diária'],
  ['PF4', 'venda com milhão: "R$ 1.250.000"', () => pf(buscarEm(catPreco, {}), 'P-1'), r => r === 'R$ 1.250.000'],
  ['PF5', 'sem preço: null', () => pf(buscarEm(catPreco, { finalidade: 'temporada' }), 'P-3'), r => r === null],
  ['PF6', 'ver_imovel temporada: "/diária"', () => verCod('TF-0150').imovel.preco_formatado, r => r === 'R$ 950/diária'],
  ['PF7', 'ver_imovel aluguel: "/mês"', () => verCod('TF-0156').imovel.preco_formatado, r => r === 'R$ 1.400/mês'],
  ['PF8', 'ver_imovel venda', () => verCod('TF-0119').imovel.preco_formatado, r => r === 'R$ 890.000'],
]);

// ---- vagas_resumo: 0 coberta = "o anúncio não diz", nunca "descoberta" ----
const catVagas = http({ versao: 1, imoveis: [{ codigo: 'X-V1', status: 'disponivel', vagas: 3, vagas_cobertas: 1 },
  { codigo: 'X-V2', status: 'disponivel', vagas: 2, vagas_cobertas: 5 }, { codigo: 'X-V3', status: 'disponivel' }] });
const vr = c => verCod(c).imovel.vagas_resumo;
tabela([
  ['VG1', 'TF-0142 (2 de 2 cobertas)', () => vr('TF-0142'), r => r === '2 vagas, as 2 cobertas'],
  ['VG2', 'TF-0150 (3, cobertas = 0)', () => vr('TF-0150'), r => r === '3 vagas (o anúncio não diz se são cobertas)'],
  ['VG3', 'TF-0131 (1 coberta)', () => vr('TF-0131'), r => r === '1 vaga, coberta'],
  ['VG4', 'TF-0156 (1, cobertas = 0)', () => vr('TF-0156'), r => r === '1 vaga (o anúncio não diz se é coberta)'],
  ['VG5', 'TF-0170 (lote, 0 vagas)', () => vr('TF-0170'), r => r === 'o anúncio não informa vaga de garagem'],
  ['VG6', '3 vagas, 1 coberta', () => verEm(catVagas, 'X-V1').imovel.vagas_resumo, r => r === '3 vagas, 1 coberta (o anúncio não diz se as outras são cobertas)'],
  ['VG7', 'cobertas > vagas: limita', () => verEm(catVagas, 'X-V2').imovel.vagas_resumo, r => r === '2 vagas, as 2 cobertas'],
  ['VG8', 'sem os campos', () => verEm(catVagas, 'X-V3').imovel.vagas_resumo, r => r === 'o anúncio não informa vaga de garagem'],
  ['VG9', 'ver_imovel mantém vagas e vagas_cobertas originais', () => verCod('TF-0150').imovel, r => r.vagas === 3 && r.vagas_cobertas === 0],
]);

// ---- busca vazia: link do site + alternativas que existem + oferta do aviso ----
const OFERTA = 'Ofereça deixar o perfil anotado para avisar quando surgir um imóvel assim.';
tabela([
  ['L1', 'busca vazia: mensagem e link_site trazem o SITE_URL', () => buscar({ finalidade: 'compra', cidade: 'Capanema' }),
    r => r.total_encontrado === 0 && r.mensagem.includes(SITE) && r.link_site === SITE],
  ['L2', 'SITE_URL com barra no fim: link sem a barra', () => buscar({ finalidade: 'compra', cidade: 'Capanema' }, { SITE_URL: 'https://x.dev/' }),
    r => r.mensagem.includes('catálogo completo: https://x.dev ') && r.link_site === 'https://x.dev'],
  ['L3', 'SITE_URL vazio: sem link inventado', () => buscar({ finalidade: 'compra', cidade: 'Capanema' }, { SITE_URL: '' }),
    r => !/https?:/.test(r.mensagem) && r.link_site === null],
  ['L4', 'com resultado: sem mensagem nem link_site', () => buscar({ finalidade: 'temporada' }), r => r.mensagem === null && r.link_site === null],
  ['AL1', 'apto p/ alugar em Salinópolis: só Belém, que existe', () => buscar({ finalidade: 'aluguel', tipo: 'apartamento', cidade: 'Salinópolis' }),
    r => alt(r) === '[{"cidade":"Belém","tipo":"apartamento","finalidade":"aluguel","quantidade":1,"motivo":"outra cidade"}]' &&
         /SÓ as que estão em "alternativas"/.test(r.mensagem) && r.mensagem.endsWith(OFERTA)],
  ['AL2', 'compra de apartamento em Salinópolis: só o apto de Castanhal (outra cidade) e a casa de praia (outro tipo)',
    () => buscar({ finalidade: 'compra', tipo: 'apartamento', cidade: 'Salinópolis' }),
    r => alt(r) === '[{"cidade":"Castanhal","tipo":"apartamento","finalidade":"compra","quantidade":1,"motivo":"outra cidade"},' +
                    '{"cidade":"Salinópolis","tipo":"casa de praia","finalidade":"compra","quantidade":1,"motivo":"outro tipo na mesma cidade"}]'],
  ['AL3', 'casa em Bragança até 200 mil: orçamento vale nas alternativas (só o lote cabe)',
    () => buscar({ finalidade: 'compra', tipo: 'casa', cidade: 'Bragança', preco_max: 200000 }),
    r => alt(r) === '[{"cidade":"Bragança","tipo":"lote","finalidade":"compra","quantidade":1,"motivo":"outro tipo na mesma cidade"}]'],
  ['AL4', 'MCMV vale nas alternativas: aluguel MCMV → vazia e proíbe sugerir',
    () => buscar({ finalidade: 'aluguel', financiamento: 'mcmv', cidade: 'Bragança' }),
    r => alt(r) === '[]' && /não sugira outra cidade nem outro tipo/.test(r.mensagem) && r.mensagem.endsWith(OFERTA)],
  ['AL5', 'com resultado: alternativas vazia', () => buscar({ finalidade: 'temporada' }), r => alt(r) === '[]' && r.total_encontrado === 1],
]);

// ---- as duas ferramentas: mesmo nó HTTP e mesmo bloco de leitura ----
const bloco = js => js.slice(js.indexOf('// ---- leitura do catálogo'), js.indexOf('// ---- fim da leitura do catálogo'));
const http1 = tool.nodes.find(n => n.name === 'Catálogo do site');
const http2 = ver.nodes.find(n => n.name === 'Catálogo do site');
const conecta = (w, de, para) => w.connections[de]?.main?.[0]?.some(c => c.node === para);
tabela([
  ['N1', 'buscar_imoveis e ver_imovel: mesmo bloco de leitura', () => [bloco(code(tool, 'Filtrar imóveis')), bloco(code(ver, 'Detalhar imóvel'))],
    ([a, b]) => a.length > 500 && a === b],
  ['N2', 'mesmo nó HTTP nos dois (url, timeout, tentativas, onError)', () => [http1, http2],
    ([a, b]) => JSON.stringify({ ...a, position: 0 }) === JSON.stringify({ ...b, position: 0 })],
  ['N3', 'HTTP: GET, timeout 5 s, 2 tentativas com 1 s, segue em erro, texto em "corpo"', () => http1,
    n => n.type === 'n8n-nodes-base.httpRequest' && n.parameters.method === 'GET' && n.parameters.options.timeout === 5000 &&
         n.retryOnFail === true && n.maxTries === 2 && n.waitBetweenTries === 1000 && n.onError === 'continueRegularOutput' &&
         n.parameters.options.response.response.responseFormat === 'text' && n.parameters.options.response.response.outputPropertyName === 'corpo'],
  ['N4', 'URL: CATALOGO_URL (testes) ou SITE_URL + /api/imoveis.json', () => {
      const expr = http1.parameters.url.replace(/^=\{\{/, '').replace(/\}\}$/, '');
      const avalia = env => new Function('$env', 'return ' + expr)(env);
      return [avalia({ SITE_URL: SITE + '/' }), avalia({ SITE_URL: SITE, CATALOGO_URL: ' http://127.0.0.1:8099/api/imoveis.json ' })];
    }, ([a, b]) => a === SITE + '/api/imoveis.json' && b === 'http://127.0.0.1:8099/api/imoveis.json'],
  ['N5', 'gatilho → HTTP → código, nas duas', () => [tool, ver],
    ([t, v]) => conecta(t, 'Chamado por outro workflow', 'Catálogo do site') && conecta(t, 'Catálogo do site', 'Filtrar imóveis') &&
                conecta(v, 'Chamado por outro workflow', 'Catálogo do site') && conecta(v, 'Catálogo do site', 'Detalhar imóvel')],
  ['N6', 'nenhum resto do catálogo FAKE nas ferramentas', () => JSON.stringify([tool, ver, testes]),
    s => !/FAKE/.test(s) && !/Catálogo FAKE/.test(s)],
]);

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTODOS PASSARAM');
process.exit(falhas ? 1 : 0);
