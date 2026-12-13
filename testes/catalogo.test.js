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
const tabela = lista => console.table(lista.map(([caso, descricao, f, ok]) => {
  let r, passou;
  try { r = f(); passou = ok(r) === true; } catch (e) { r = 'EXCEÇÃO: ' + e.message; passou = false; }
  if (!passou) { falhas++; console.log(caso, 'obtido:', JSON.stringify(r)); }
  return { caso, descricao, resultado: passou ? 'PASSOU' : 'FALHOU' };
}));
tabela(casos);

// ======== Reteste de 13/12 ========
const URL42 = SITE + '/imoveis/TF-0142';
const TF0142 = { codigo: 'TF-0142', titulo: 'Casa com varanda e quintal no Riozinho', finalidade: 'venda', tipo: 'casa', cidade: 'Bragança',
  bairro: 'Riozinho', preco: 385000, preco_formatado: 'R$ 385.000', condominio_formatado: null, quartos: 3, area_util: 140,
  aceita_financiamento: true, elegivel_mcmv: true, url: URL42 };
const TF0131 = { codigo: 'TF-0131', titulo: 'Apartamento de 2 quartos com elevador no Centro', cidade: 'Castanhal', bairro: 'Centro',
  preco_formatado: 'R$ 245.000', condominio_formatado: 'R$ 320/mês', quartos: 2, area_util: 58, url: SITE + '/imoveis/TF-0131' };
const TF0163 = { codigo: 'TF-0163', titulo: 'Apartamento de 2 quartos com vista no Marco', cidade: 'Belém', bairro: 'Marco',
  preco_formatado: 'R$ 2.600/mês', condominio_formatado: 'R$ 580/mês', quartos: 2, area_util: 64, url: SITE + '/imoveis/TF-0163' };
const busca = (...imoveis) => JSON.stringify([{ total_encontrado: imoveis.length, resultados: imoveis, mensagem: null, alternativas: [] }]);
const LEAD_OK = JSON.stringify([{ ok: true, proximo_passo: 'Se você ainda não mostrou imóveis...' }]);
const CARD42 = '*TF-0142* – Casa com varanda e quintal no Riozinho  \nRiozinho, Bragança · R$ 385.000  \n3 quartos · 140 m²  \nVer no site: ' + URL42;
const APRES = 'Oi! Sou a Clara, assistente virtual da Terra Firme.';

// ---- achado 1(b): garantia dos cartões ----
tabela([
  ['K1', '#1222 exato: busca achou o TF-0142 e a resposta só perguntou o prazo → cartão ANTES da pergunta',
    () => resp('Para quando você pensa em fechar negócio?', [passo('buscar_imoveis', busca(TF0142)), passo('atualizar_lead', LEAD_OK)]),
    r => r.output === 'Encontrei esta opção:\n\n' + CARD42 + '\n\nPara quando você pensa em fechar negócio?' && r.tools.includes('cartoes_pelo_codigo') &&
         !r.tools.includes('link_imovel_pelo_codigo')],
  ['K2', '#1222 como 1ª resposta: apresentação + cartão + pergunta',
    () => resp('Para quando você pensa em fechar negócio?', [passo('buscar_imoveis', busca(TF0142)), passo('atualizar_lead', LEAD_OK)],
      { quer_alerta: false, primeira_resposta: true }),
    r => r.output === APRES + ' Encontrei esta opção:\n\n' + CARD42 + '\n\nPara quando você pensa em fechar negócio?'],
  ['K3', 'resposta já cita o código → não mexe',
    () => resp('Temos a *TF-0142* por R$ 385.000.\nVer no site: ' + URL42, [passo('buscar_imoveis', busca(TF0142))]),
    r => !r.tools.includes('cartoes_pelo_codigo') && r.output === 'Temos a *TF-0142* por R$ 385.000.\nVer no site: ' + URL42],
  ['K4', 'código com hífen U+2011 conta como citado → não mexe',
    () => resp('A TF‑0142 é a única: R$ 385.000. ' + URL42, [passo('buscar_imoveis', busca(TF0142))]),
    r => !r.tools.includes('cartoes_pelo_codigo')],
  ['K5', 'sem pergunta no fim → cartões no fim; 2 imóveis = "Encontrei estas opções"',
    () => resp('Achei duas opções boas.', [passo('buscar_imoveis', busca(TF0131, TF0163))]),
    r => r.output.startsWith('Achei duas opções boas.\n\nEncontrei estas opções:\n\n*TF-0131* – ') &&
         r.output.includes('2 quartos · 58 m² · condomínio R$ 320/mês  \nVer no site: ' + SITE + '/imoveis/TF-0131\n\n*TF-0163* – ') &&
         r.output.endsWith('Ver no site: ' + SITE + '/imoveis/TF-0163')],
  ['K6', 'no máximo 3 cartões', () => resp('Veja:', [passo('buscar_imoveis', busca(TF0142, TF0131, TF0163, { ...TF0131, codigo: 'TF-0999' }))]),
    r => (r.output.match(/Ver no site:/g) || []).length === 3 && !r.output.includes('TF-0999')],
  ['K7', 'busca vazia → nenhum cartão', () => resp('Não achei.', [passo('buscar_imoveis', VAZIA)]), r => !r.tools.includes('cartoes_pelo_codigo')],
  ['K8', 'catálogo fora → nenhum cartão (e a frase fixa age)', () => resp('Para quando?', [passo('buscar_imoveis', FORA)]),
    r => !r.tools.includes('cartoes_pelo_codigo')],
  ['K9', 'só ver_imovel (sem busca) e sem citar → não mexe (é resposta sobre imóvel já mostrado)',
    () => resp('Sim, continua disponível!', [passo('ver_imovel', JSON.stringify([{ imovel: { ...TF0142, status: 'disponivel' }, aviso: null }]))]),
    r => !r.tools.includes('cartoes_pelo_codigo') && r.output === 'Sim, continua disponível!'],
  ['K10', 'pergunta em negrito no fim ("**...?**") também conta como pergunta', () => resp('Gostou?\n\n**Quer visitar?**', [passo('buscar_imoveis', busca(TF0142))]),
    r => r.output === 'Gostou?\n\nEncontrei esta opção:\n\n' + CARD42 + '\n\n**Quer visitar?**'],
]);

// ---- achado 4: quebra de linha antes do "Ver no site:" que o código acrescenta ----
const MSG_1232 = 'Ótimo! Encontramos um apartamento que combina com o que você pediu:\n\n**TF-0131** – Apartamento de 2 quartos com elevador no Centro, Castanhal  \nPreço: R$ 245.000 (aceita financiamento MCMV)  \nÁrea: 58 m²  \nCondomínio: R$ 320\n\nQuer que eu chame um corretor para te passar mais detalhes ou combinar uma visita?';
tabela([
  ['Q1', '#1232 exato: "Ver no site:" numa linha própria (dois espaços + quebra depois do condomínio)',
    () => resp(MSG_1232, [passo('buscar_imoveis', busca(TF0131))]),
    r => r.output.includes('Condomínio: R$ 320  \nVer no site: ' + SITE + '/imoveis/TF-0131\n\nQuer que eu chame') && r.tools.includes('link_imovel_pelo_codigo')],
  ['Q2', 'cartão cuja última linha já tinha os dois espaços: não duplica espaços',
    () => resp('*TF-0131* – Apto  \nR$ 245.000  ', [passo('buscar_imoveis', busca(TF0131))]),
    r => r.output === '*TF-0131* – Apto  \nR$ 245.000  \nVer no site: ' + SITE + '/imoveis/TF-0131'],
]);

// ---- achado 3: catálogo fora do ar não é busca vazia ----
const MSG_1256 = 'Oi! Sou a Clara, assistente virtual da Terra Firme. \n\nNo momento não conseguimos consultar o catálogo de imóveis. Você pode ver todos os disponíveis no site: https://imobiliaria.selucia.workers.dev.\n\nNo momento não temos o que você pediu (casa para comprar em Bragança), mas se quiser, posso deixar um aviso para a equipe te chamar quando aparecer algo parecido. **Quer que eu deixe anotado para a equipe te chamar quando aparecer algo assim?**';
const LEAD_1256 = JSON.stringify([{ ok: true, proximo_passo: 'Se você ainda não mostrou imóveis...' }]);
tabela([
  ['H1', '#1256 exato (o "não temos" + aviso veio do MODELO) → frase fixa, sem "não temos" e sem aviso',
    () => resp(MSG_1256, [passo('buscar_imoveis', FORA), passo('atualizar_lead', LEAD_1256)], { quer_alerta: false, primeira_resposta: false }),
    r => r.output === FRASE && r.tools.includes('catalogo_pelo_codigo') && !/não temos|avis|anotad/i.test(r.output)],
  ['H2', '#1256 como 1ª resposta: apresentação + frase fixa, sem "não temos"',
    () => resp(MSG_1256, [passo('buscar_imoveis', FORA), passo('atualizar_lead', LEAD_1256)], { quer_alerta: false, primeira_resposta: true }),
    r => r.output === APRES + ' ' + FRASE],
  ['H3', 'catálogo fora: garantias de BUSCA VAZIA (link_pelo_codigo e aviso_pelo_codigo) não agem',
    () => resp('Não consegui consultar agora, desculpe.', [passo('buscar_imoveis', FORA)], { quer_alerta: false, primeira_resposta: false }),
    r => !r.tools.includes('aviso_pelo_codigo') && !r.tools.includes('link_pelo_codigo') && !/anotado|todas as opções/.test(r.output) &&
         r.output === 'Não consegui consultar agora, desculpe.\n\nVocê pode ver todos os imóveis no site: ' + SITE],
  ['H4', 'catálogo fora + "nenhum imóvel" → frase fixa', () => resp('Não encontrei nenhum imóvel assim. ' + SITE, [passo('buscar_imoveis', FORA)]),
    r => r.output === FRASE],
  ['H5', 'catálogo fora + texto correto (só "não consegui consultar" + link) → não troca',
    () => resp('No momento não conseguimos consultar o catálogo. Veja no site: ' + SITE, [passo('buscar_imoveis', FORA)]),
    r => r.output === 'No momento não conseguimos consultar o catálogo. Veja no site: ' + SITE && !r.tools.includes('catalogo_pelo_codigo')],
  ['H6', 'falhou e depois a busca deu certo e veio VAZIA → aí sim é busca vazia (link e aviso agem)',
    () => resp('Não temos casa assim.', [passo('buscar_imoveis', FORA), passo('buscar_imoveis', VAZIA)], { quer_alerta: false, primeira_resposta: false }),
    r => r.tools.includes('link_pelo_codigo') && r.tools.includes('aviso_pelo_codigo') && !r.tools.includes('catalogo_pelo_codigo')],
]);

// ---- reteste curto de 13/12: aviso fora de hora (a busca ACHOU e a resposta oferece o aviso) ----
const URL50 = SITE + '/imoveis/TF-0150';
const TF0150 = { codigo: 'TF-0150', titulo: 'Casa pé na areia para temporada no Atalaia', cidade: 'Salinópolis', bairro: 'Atalaia',
  preco_formatado: 'R$ 950/diária', condominio_formatado: null, quartos: 3, area_util: 180, url: URL50 };
const UM = 'Quer mais detalhes sobre ele ou que eu chame um corretor para combinar uma visita?';
const VARIOS = 'Quer mais detalhes sobre algum deles ou que eu chame um corretor para combinar uma visita?';
// Textos EXATOS (output do agente, antes do "Formatar para WhatsApp"), com os dois espaços no fim das linhas.
const MSG_1268 = 'Oi! Sou a Clara, assistente virtual da Terra Firme.\n\nEncontrei uma casa que pode ser do seu interesse:\n\n**TF-0142** – Casa com varanda e quintal no Riozinho  \nBairro: Riozinho, Bragança  \nPreço: R$ 385.000  \n🔗 https://imobiliaria.selucia.workers.dev/imoveis/TF-0142  \n\nQuer que eu deixe anotado para a equipe te chamar quando aparecer algo assim?';
const MSG_1274 = 'Oi! Sou a Clara, assistente virtual da Terra Firme.\n\nEncontramos uma casa de temporada em Salinópolis:\n\n**TF-0150 – Casa pé na areia para temporada no Atalaia**  \n- Diária: R$ 950  \n- Bairro: Atalaia  \n- 3 quartos  \n- Área: 180 m²  \n- Link: https://imobiliaria.selucia.workers.dev/imoveis/TF-0150  \n\nQuer que eu deixe anotado para a equipe te chamar quando aparecer outra casa de temporada em Salinópolis?';
const LEAD_1268 = JSON.stringify([{ ok: true, proximo_passo: 'Se você ainda não mostrou imóveis nesta conversa, chame buscar_imoveis...' }]);
const NOVO = { quer_alerta: false, primeira_resposta: true };
const VELHO = { quer_alerta: false, primeira_resposta: false };
// "Decidir caminho" que falha na leitura: alertaLead fica 'nao_sei'
const respSemLead = (output, passos) => rodar(code(main, 'Resposta da IA'), {
  $env: { LLM_MODEL: 'm', SITE_URL: SITE }, $json: { output, intermediateSteps: passos },
  $: nome => { if (nome === 'Decidir caminho') throw new Error('sem dados'); return { isExecuted: false }; } }).json;
const OFERTA_1268 = 'Quer que eu deixe anotado para a equipe te chamar quando aparecer algo assim?';
tabela([
  ['AF1', '#1268 exato: troca SÓ a pergunta do aviso (1 imóvel = "sobre ele"); o resto, inclusive os espaços do fim, fica igual',
    () => resp(MSG_1268, [passo('atualizar_lead', LEAD_1268), passo('buscar_imoveis', busca(TF0142))], NOVO),
    r => r.output === MSG_1268.replace(OFERTA_1268, UM) && r.tools.includes('aviso_fora_de_hora_pelo_codigo') &&
         !r.tools.includes('cartoes_pelo_codigo') && !r.tools.includes('link_imovel_pelo_codigo') && !r.tools.includes('apresentacao_pelo_codigo')],
  ['AF2', '#1274 exato: "…quando aparecer outra casa de temporada em Salinópolis?" → "sobre ele"',
    () => resp(MSG_1274, [passo('buscar_imoveis', busca(TF0150))], NOVO),
    r => r.output === MSG_1274.replace('Quer que eu deixe anotado para a equipe te chamar quando aparecer outra casa de temporada em Salinópolis?', UM) &&
         r.tools.includes('aviso_fora_de_hora_pelo_codigo')],
  ['AF3', '2 imóveis achados → "sobre algum deles"',
    () => resp('*TF-0131* – Apto\n\n*TF-0163* – Apto\n\nQuer que eu deixe anotado para a equipe te chamar quando aparecer algo assim?',
      [passo('buscar_imoveis', busca(TF0131, TF0163))], VELHO),
    r => r.output.endsWith('\n\n' + VARIOS) && !r.output.includes('anotado')],
  ['AF4', 'F1 da manhã: corretor OU aviso na mesma pergunta → vira a frase nova',
    () => resp('*TF-0142* – Casa ' + URL42 + '\n\nQuer que eu chame um corretor para conversar sobre esse lote ou deixar um aviso para a equipe te chamar quando surgir algo parecido?',
      [passo('buscar_imoveis', busca(TF0142))], VELHO),
    r => r.output === '*TF-0142* – Casa ' + URL42 + '\n\n' + UM],
  ['AF5', 'oferta depois de outra frase na mesma linha: só a frase da oferta muda',
    () => resp('*TF-0142* – Casa ' + URL42 + '\n\nGostou da casa? Se quiser, posso deixar anotado para a equipe te chamar quando aparecer algo assim.',
      [passo('buscar_imoveis', busca(TF0142))], VELHO),
    r => r.output === '*TF-0142* – Casa ' + URL42 + '\n\nGostou da casa? ' + UM],
  ['AF6', 'duas ofertas na mesma resposta → a frase nova entra uma vez só',
    () => resp('*TF-0142* – Casa ' + URL42 + '\n\nPosso deixar um aviso quando surgir algo parecido.\n\nQuer que eu deixe anotado?',
      [passo('buscar_imoveis', busca(TF0142))], VELHO),
    r => (r.output.match(/Quer mais detalhes/g) || []).length === 1 && !/aviso|anotado/.test(r.output)],
  // ---- não age ----
  ['AF7', 'busca VAZIA → não age (aí o aviso é o certo)',
    () => resp('Não temos casa assim. ' + SITE + '\n\n' + OFERTA_1268, [passo('buscar_imoveis', VAZIA)], VELHO),
    r => !r.tools.includes('aviso_fora_de_hora_pelo_codigo') && r.output.includes(OFERTA_1268)],
  ['AF8', 'sem busca no turno (só ver_imovel, ex.: E1 vendido) → não age',
    () => resp('O TF-0098 já foi vendido. ' + OFERTA_1268, [passo('ver_imovel', JSON.stringify([{ imovel: { codigo: 'TF-0098', status: 'vendido', url: SITE + '/imoveis/TF-0098' }, aviso: 'x' }]))], VELHO),
    r => !r.tools.includes('aviso_fora_de_hora_pelo_codigo') && r.output.includes(OFERTA_1268)],
  ['AF9', 'catálogo fora do ar → não age (a garantia do catálogo cuida)',
    () => resp('Não consegui consultar. ' + OFERTA_1268, [passo('buscar_imoveis', FORA)], VELHO),
    r => !r.tools.includes('aviso_fora_de_hora_pelo_codigo') && r.output === FRASE],
  ['AF10', 'a pessoa JÁ pediu o aviso (quer_alerta = true no lead) → não age',
    () => resp(MSG_1268, [passo('buscar_imoveis', busca(TF0142))], { quer_alerta: true, primeira_resposta: false }),
    r => !r.tools.includes('aviso_fora_de_hora_pelo_codigo') && r.output === MSG_1268],
  ['AF11', 'a pessoa pediu o aviso NESTE turno (atualizar_lead com quer_alerta = true) → não age',
    () => resp(MSG_1268, [passo('buscar_imoveis', busca(TF0142)), passo('atualizar_lead', LEAD_1268, { quer_alerta: true })], VELHO),
    r => !r.tools.includes('aviso_fora_de_hora_pelo_codigo') && r.output === MSG_1268],
  ['AF12', 'leitura do lead falhou (não dá para saber se pediu) → não age',
    () => respSemLead(MSG_1268, [passo('buscar_imoveis', busca(TF0142))]),
    r => !r.tools.includes('aviso_fora_de_hora_pelo_codigo') && r.output === MSG_1268],
  ['AF13', 'uma busca vazia e outra que achou no mesmo turno → não age (o aviso pode ser da vazia)',
    () => resp(MSG_1268, [passo('buscar_imoveis', VAZIA), passo('buscar_imoveis', busca(TF0142))], VELHO),
    r => !r.tools.includes('aviso_fora_de_hora_pelo_codigo')],
  ['AF14', 'busca achou e a resposta NÃO oferece aviso → não mexe',
    () => resp('*TF-0142* – Casa R$ 385.000 ' + URL42 + '\n\nQuer marcar uma visita?', [passo('buscar_imoveis', busca(TF0142))], VELHO),
    r => r.output === '*TF-0142* – Casa R$ 385.000 ' + URL42 + '\n\nQuer marcar uma visita?' && !r.tools.includes('aviso_fora_de_hora_pelo_codigo')],
  ['AF15', '"anot…" sem oferta (ex.: "Anotei sua preferência.") → não mexe',
    () => resp('*TF-0142* – Casa ' + URL42 + '\n\nAnotei sua preferência.', [passo('buscar_imoveis', busca(TF0142))], VELHO),
    r => r.output.endsWith('Anotei sua preferência.') && !r.tools.includes('aviso_fora_de_hora_pelo_codigo')],
]);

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
