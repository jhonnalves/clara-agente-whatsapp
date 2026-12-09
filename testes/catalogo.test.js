// Testes OFFLINE da fase 6, etapa 3, no fluxo principal: a garantia catalogo_pelo_codigo
// (nó "Resposta da IA") e as descrições das ferramentas. Sem n8n, sem banco, sem IA.
// Uso (na raiz do repo):  node testes/catalogo.test.js
//
// A lógica das ferramentas com o catálogo fora do ar está em tool-buscar-imoveis.test.js (F1–F12).
const fs = require('fs');
const path = require('path');

const wf = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'n8n', 'workflows', f), 'utf8'));
const main = wf('agente-terra-firme-v1.json');
const code = (w, nome) => w.nodes.find(x => x.name === nome).parameters.jsCode;
const rodar = (js, ctx) => new Function(...Object.keys(ctx), js)(...Object.values(ctx));

const SITE = 'https://imobiliaria.selucia.workers.dev';
const msgLog = content => [{ lc_serializable: true, content, tool_calls: [{}], type: 'ai' }];
const passo = (tool, observation, toolInput = {}) =>
  ({ action: { tool, toolInput, log: '', messageLog: msgLog(''), toolCallId: 'x', type: 'tool_call' }, observation });
const resp = (output, passos, decidir = { quer_alerta: false, primeira_resposta: false }, env = { LLM_MODEL: 'm', SITE_URL: SITE }) =>
  rodar(code(main, 'Resposta da IA'), {
    $env: env, $json: { output, intermediateSteps: passos },
    $: nome => (nome === 'Decidir caminho' ? { item: { json: decidir } } : { isExecuted: false }) }).json;

// Observações como a ferramenta devolve (o n8n entrega a saída da sub-workflow como lista em texto).
const FORA = JSON.stringify([{ erro: 'catalogo_indisponivel', catalogo_indisponivel: true, detalhe: 'site: timeout of 5000ms exceeded',
  mensagem: 'Não consegui consultar o catálogo...', link_site: SITE }]);
const ACHOU = JSON.stringify([{ total_encontrado: 1, resultados: [{ codigo: 'TF-0142', preco_formatado: 'R$ 385.000', url: SITE + '/imoveis/TF-0142' }], mensagem: null }]);
const VAZIA = JSON.stringify([{ total_encontrado: 0, resultados: [], mensagem: 'Nenhum imóvel...', link_site: SITE, alternativas: [] }]);
const NAO_ACHOU_COD = JSON.stringify([{ erro: 'imóvel TF-9999 não encontrado no catálogo' }]);
const FRASE = 'Não consegui consultar nosso catálogo agora. Você pode ver todos os imóveis no site: ' + SITE +
  '\n\nSe quiser, me conta o que procura que eu tento de novo daqui a pouco.';

let falhas = 0;
const casos = [
  ['C1', 'site fora + IA inventou um cartão (código e preço) → troca inteiro pela frase fixa',
    () => resp('Temos a *TF-0142* em Bragança por R$ 385.000!', [passo('buscar_imoveis', FORA)]),
    r => r.output === FRASE && r.tools.includes('catalogo_pelo_codigo') && r.tools.includes('catalogo_indisponivel')],
  ['C2', 'site fora + ver_imovel + "o TF-0098 continua à venda" (código) → troca',
    () => resp('Sim, o TF-0098 continua à venda!', [passo('ver_imovel', FORA, { codigo: 'TF-0098' })]),
    r => r.output === FRASE],
  ['C3', 'site fora + código com hífen U+2011 → troca',
    () => resp('A TF‑0131 está disponível.', [passo('ver_imovel', FORA)]), r => r.output === FRASE],
  ['C4', 'site fora + só preço ("R$") → troca',
    () => resp('Tenho opções a partir de R$ 200 mil.', [passo('buscar_imoveis', FORA)]), r => r.output === FRASE],
  ['C5', 'site fora + IA explicou certo, sem o link → só acrescenta o link',
    () => resp('Não consegui consultar os imóveis agora, desculpe!', [passo('buscar_imoveis', FORA)]),
    r => r.output === 'Não consegui consultar os imóveis agora, desculpe!\n\nVocê pode ver todos os imóveis no site: ' + SITE &&
         r.tools.includes('catalogo_pelo_codigo')],
  ['C6', 'site fora + IA explicou certo COM o link → não mexe (só a marca de log)',
    () => resp('Não consegui consultar agora. Veja no site: ' + SITE, [passo('buscar_imoveis', FORA)]),
    r => r.output === 'Não consegui consultar agora. Veja no site: ' + SITE && !r.tools.includes('catalogo_pelo_codigo') &&
         r.tools.includes('catalogo_indisponivel')],
  ['C7', 'site fora + resposta vazia do modelo → frase fixa (não "Desculpe, não consegui responder")',
    () => resp('', [passo('buscar_imoveis', FORA)]), r => r.output === FRASE && r.erro === null],
  ['C8', 'site fora numa tentativa e OK na outra (mesmo turno) → não mexe',
    () => resp('Temos a *TF-0142* por R$ 385.000.\nVer no site: ' + SITE + '/imoveis/TF-0142',
      [passo('buscar_imoveis', FORA), passo('buscar_imoveis', ACHOU)]),
    r => r.output === 'Temos a *TF-0142* por R$ 385.000.\nVer no site: ' + SITE + '/imoveis/TF-0142' &&
         !r.tools.includes('catalogo_pelo_codigo') && !r.tools.includes('catalogo_indisponivel')],
  ['C9', 'site fora: a garantia do aviso NÃO dispara (não é busca vazia)',
    () => resp('Não consegui consultar agora. Veja no site: ' + SITE, [passo('buscar_imoveis', FORA)]),
    r => !r.tools.includes('aviso_pelo_codigo') && !r.tools.includes('link_pelo_codigo') && !/anotado/.test(r.output)],
  ['C10', 'busca vazia normal: catalogo_pelo_codigo não age (link_pelo_codigo continua)',
    () => resp('Não achei casa assim.', [passo('buscar_imoveis', VAZIA)]),
    r => !r.tools.includes('catalogo_pelo_codigo') && r.tools.includes('link_pelo_codigo')],
  ['C11', 'ver_imovel com código inexistente (erro comum) não é "site fora"',
    () => resp('Não encontrei o TF-9999. Quer que eu busque parecidos?', [passo('ver_imovel', NAO_ACHOU_COD)]),
    r => r.output === 'Não encontrei o TF-9999. Quer que eu busque parecidos?' && !r.tools.includes('catalogo_indisponivel')],
  ['C12', 'sem SITE_URL: frase fixa sem link inventado',
    () => resp('Temos a TF-0142 por R$ 385.000.', [passo('buscar_imoveis', FORA)], undefined, { LLM_MODEL: 'm', SITE_URL: '' }),
    r => r.output === 'Não consegui consultar nosso catálogo agora. Se quiser, me conta o que procura que eu tento de novo daqui a pouco.'],
  ['C13', 'primeira resposta + site fora: a apresentação entra antes da frase fixa',
    () => resp('Temos a TF-0142.', [passo('buscar_imoveis', FORA)], { quer_alerta: false, primeira_resposta: true }),
    r => r.output === 'Oi! Sou a Clara, assistente virtual da Terra Firme. ' + FRASE],
  ['C14', 'site fora + atualizar_lead ok no mesmo turno: ainda conta como catálogo fora',
    () => resp('Anotei! Temos a TF-0142.', [passo('atualizar_lead', '[{"ok":true,"falta_saber":[]}]'), passo('buscar_imoveis', FORA)]),
    r => r.output === FRASE],
];
console.table(casos.map(([caso, descricao, f, ok]) => {
  let r, passou;
  try { r = f(); passou = ok(r) === true; } catch (e) { r = 'EXCEÇÃO: ' + e.message; passou = false; }
  if (!passou) { falhas++; console.log(caso, 'obtido:', JSON.stringify(r)); }
  return { caso, descricao, resultado: passou ? 'PASSOU' : 'FALHOU' };
}));

// ---- descrições das ferramentas no fluxo principal ----
const ferr = nome => main.nodes.find(n => n.name === nome);
const desc = nome => ferr(nome).parameters.description;
const campo = (nome, c) => ferr(nome).parameters.workflowInputs.value[c];
const checks = [
  ['D1', 'buscar_imoveis aponta para "TF | tool buscar_imoveis" (sem FAKE)', () => ferr('buscar_imoveis').parameters.workflowId.cachedResultName === 'TF | tool buscar_imoveis'],
  ['D2', 'ver_imovel aponta para "TF | tool ver_imovel" (sem FAKE)', () => ferr('ver_imovel').parameters.workflowId.cachedResultName === 'TF | tool ver_imovel'],
  ['D3', 'as duas descrições falam de catalogo_indisponivel', () => /catalogo_indisponivel/.test(desc('buscar_imoveis')) && /catalogo_indisponivel/.test(desc('ver_imovel'))],
  ['D4', 'ver_imovel cita vagas_resumo', () => /vagas_resumo/.test(desc('ver_imovel'))],
  ['D5', 'tipo da busca aceita terreno', () => /terreno, lote/.test(campo('buscar_imoveis', 'tipo'))],
  ['D6', 'nenhum "FAKE-" nas descrições e campos das ferramentas', () =>
    !/FAKE-/.test(JSON.stringify(['buscar_imoveis', 'ver_imovel', 'atualizar_lead', 'pedir_humano'].map(n => ferr(n).parameters)))],
  ['D7', 'fluxo principal continua despublicado no JSON', () => main.active === false],
];
console.table(checks.map(([caso, descricao, f]) => {
  const passou = f() === true;
  if (!passou) falhas++;
  return { caso, descricao, resultado: passou ? 'PASSOU' : 'FALHOU' };
}));

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTODOS PASSARAM');
process.exit(falhas ? 1 : 0);
