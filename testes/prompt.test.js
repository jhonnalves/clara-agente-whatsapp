// Teste do prompt que vai para o nó "Agente Terra Firme".
// Uso (na raiz do repo):  node testes/prompt.test.js
//
// Garante que:
//  1. NADA do cabeçalho de desenvolvedor (antes da linha "=== PROMPT ===") entra no nó;
//  2. o texto do nó é EXATAMENTE o do arquivo, palavra por palavra (só os marcadores trocados);
//  3. não sobrou marcador [[...]] e o nome da assistente vem de $env.ASSISTENTE_NOME.
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');

// A versão vem do PRÓPRIO gerador (PROMPT_VERSAO), para o teste nunca conferir um arquivo diferente do usado.
const VERSAO = fs.readFileSync(path.join(raiz, 'n8n', 'gerar_workflows.py'), 'utf8').match(/^PROMPT_VERSAO = "([^"]+)"/m)[1];
console.log('prompt em uso:', VERSAO);
const arquivo = fs.readFileSync(path.join(raiz, 'prompts', VERSAO), 'utf8').replace(/\r\n/g, '\n');
const linhas = arquivo.split('\n');
const iMarca = linhas.findIndex(l => l.trim() === '=== PROMPT ===');
const cabecalho = linhas.slice(0, iMarca).join('\n');
const corpo = linhas.slice(iMarca + 1).join('\n').trim();

const wf = JSON.parse(fs.readFileSync(path.join(raiz, 'n8n', 'workflows', 'agente-terra-firme-v1.json'), 'utf8'));
const agente = wf.nodes.find(n => n.name === 'Agente Terra Firme');
const noPrompt = agente.parameters.options.systemMessage;

let falhas = 0;
const checa = (nome, ok, detalhe = '') => {
  console.log(`${ok ? 'PASSOU' : 'FALHOU'}: ${nome}${!ok && detalhe ? ' → ' + detalhe : ''}`);
  if (!ok) falhas++;
};

checa('arquivo tem exatamente 1 linha "=== PROMPT ==="', linhas.filter(l => l.trim() === '=== PROMPT ===').length === 1);

// 1. Nenhum trecho do cabeçalho no nó. Frases-sentinela + qualquer linha longa do cabeçalho.
const sentinelas = ['Marcadores trocados', 'Este arquivo é a', 'nota de desenvolvedor', '=== PROMPT ===',
  'gerar_workflows', 'O que mudou em relação'];
for (const s of sentinelas) checa(`nó não contém "${s}"`, !noPrompt.includes(s));
const linhasCab = cabecalho.split('\n').map(l => l.trim()).filter(l => l.length > 25);
const vazadas = linhasCab.filter(l => noPrompt.includes(l));
checa('nenhuma linha do cabeçalho aparece no nó', vazadas.length === 0, vazadas.slice(0, 2).join(' | '));

// 2. Texto idêntico ao arquivo (desfaz as expressões de volta para os marcadores).
const desfeito = noPrompt.replace(/^=/, '')
  .replace(/\{\{ \$env\.ASSISTENTE_NOME[^}]*\}\}/g, '[[ASSISTENTE]]')
  .replace(/\{\{ \(\$env\.SITE_URL[^}]*\}\}/g, '[[SITE]]')
  .replace(/\{\{ \(\$env\.HORARIO_ATENDIMENTO[^}]*\}\}/g, '[[HORARIO]]')
  .replace(/\{\{ \$now[^}]*\}\}/g, '[[AGORA]]')
  .replace(/\{\{ \$json\.nome[^}]*\}\}/g, '[[NOME]]')
  .replace(/\{\{ \$json\.resumo_lead[^}]*\}\}/g, '[[LEAD]]');
checa('texto do nó = texto do arquivo, palavra por palavra', desfeito === corpo,
  (() => { const i = [...desfeito].findIndex((c, k) => c !== corpo[k]); return `1ª diferença na posição ${i}: "${desfeito.slice(i, i + 40)}" vs "${corpo.slice(i, i + 40)}"`; })());
checa('nó começa com "Você é a"', noPrompt.startsWith('=Você é a '));

// 3. Marcadores
checa('não sobrou [[...]] no nó', !/\[\[[A-Z]+\]\]/.test(noPrompt));
checa('nome da assistente vem de $env.ASSISTENTE_NOME (2 vezes)', (noPrompt.match(/\$env\.ASSISTENTE_NOME/g) || []).length === 2);
checa('link do site vem de $env.SITE_URL (2 vezes: busca vazia e erro)', (noPrompt.match(/\$env\.SITE_URL/g) || []).length === 2);
// v4 (fase 5)
checa('horário vem de $env.HORARIO_ATENDIMENTO (1 vez, no contexto)', (noPrompt.match(/\$env\.HORARIO_ATENDIMENTO/g) || []).length === 1);
checa('perfil salvo vem de $json.resumo_lead (1 vez, no contexto)', (noPrompt.match(/\$json\.resumo_lead/g) || []).length === 1);
checa('prompt cita as ferramentas atualizar_lead e pedir_humano', /atualizar_lead/.test(noPrompt) && /pedir_humano/.test(noPrompt));
// v5 (fase 5, depois do roteiro de chat)
checa('busca vazia: só sugere o que veio em "alternativas"', noPrompt.includes('Só sugira cidade ou tipo que a ferramenta devolveu em alternativas. Se não veio nenhuma, ofereça o site.'));
checa('busca vazia: a sugestão livre "(outra cidade, outro valor)" saiu', !noPrompt.includes('outra cidade, outro valor'));
checa('mudança 1: não repetir informação', noPrompt.includes('Não repita na mesma mensagem uma informação que já apareceu'));
checa('mudança 2: palavras da pessoa', noPrompt.includes('use as palavras DELA'));
checa('mudança 3: não reoferecer + pedir de novo se mudar', noPrompt.includes('Nunca diga "a gente agenda"') &&
  noPrompt.includes('chame pedir_humano de novo, com a mudança no resumo'));
checa('coerência do horário: exceção para a frase da pedir_humano', noPrompt.includes('A única exceção é a frase sobre o horário que a ferramenta pedir_humano devolver'));
// v6 (acabamento, depois do reteste do v5)
checa('v6: aviso na mesma mensagem, com ou sem alternativas', noPrompt.includes('Em qualquer caso (com ou sem alternativas), ofereça o aviso na mesma mensagem'));
checa('v6: preço do imóvel via preco_formatado', noPrompt.includes('Para o preço do imóvel, use sempre preco_formatado.'));
checa('v6: MCMV dito uma vez só', noPrompt.includes('Minha Casa Minha Vida já aceita financiamento: diga uma vez só.'));
// v7 (depois do reteste do v6; cada regra nova explica o porquê)
checa('v7: oferece o aviso e espera (com o porquê; texto do v8)', noPrompt.includes('Depois pare aí: espere a resposta. Só pergunte o que falta (valor, prazo) depois que a pessoa aceitar.') &&
  noPrompt.includes('faz parecer que estamos coletando dados à força'));
checa('v6 → v7: a frase antiga do aviso saiu', !noPrompt.includes('Só pergunte o que falta (valor, prazo) se a pessoa aceitar o aviso.'));
checa('v7: pergunta aberta, sem opções nem exemplos de resposta (com o porquê)', noPrompt.includes('faça uma pergunta aberta e natural, como um corretor faria no WhatsApp') &&
  noPrompt.includes('Não dê opções entre parênteses nem exemplos de resposta.') && noPrompt.includes('faz a conversa parecer um formulário'));
checa('v7: proíbe "cadastro" e "formulário" com a pessoa', noPrompt.includes('não use as palavras "cadastro" nem "formulário" com a pessoa'));
checa('v7: categorias são códigos internos (sem o exemplo "até 3 meses")', noPrompt.includes('são códigos internos do sistema. Com a pessoa, use as palavras DELA: se ela disse "2 meses", fale "2 meses".') &&
  !noPrompt.includes('nunca "até 3 meses"') && !noPrompt.includes('só para o cadastro'));
checa('v7: o prompt não lista as categorias de prazo em linguagem de cliente', !/sem pressa|até 3 meses/.test(noPrompt));
checa('v7: disponibilidade = chamar ver_imovel antes, com o porquê', noPrompt.includes('chame ver_imovel antes de responder, mesmo que ele já tenha aparecido na conversa') &&
  noPrompt.includes('afirmar de memória pode enganar o cliente') && noPrompt.includes('não mande o cartão de novo'));
checa('v6 → v7: o exemplo "Sim, continua disponível!" (sem consulta) saiu', !noPrompt.includes('"Sim, continua disponível!"'));
// v8 (depois do reteste do v7; frases que o cliente pode ver já escritas para ele)
checa('v8 (a): uma pergunta por mensagem, com o porquê', noPrompt.includes('Faça uma pergunta por mensagem e espere a resposta') &&
  noPrompt.includes('cansam quem está lendo no celular'));
checa('v7 → v8 (a): as opções entre parênteses da Qualificação saíram', !noPrompt.includes('(compra, aluguel ou temporada)') &&
  !noPrompt.includes('(à vista, financiamento ou Minha Casa Minha Vida'));
checa('v8 (b): salvar nos bastidores, sem comentar', noPrompt.includes('Salvar acontece nos bastidores') && !noPrompt.includes('Salvar é silencioso'));
checa('v8 (c): não repetir código, preço e link de imóvel já mostrado', noPrompt.includes('não repita o código, o preço e o link') &&
  noPrompt.includes('"Nesse perfil, a casa que te mostrei ainda é a única opção no momento."'));
checa('v8 (d): oferta do aviso como pergunta, sem redundância', noPrompt.includes('ofereça o aviso na mesma mensagem, com uma pergunta, por exemplo: "Quer que eu deixe anotado para a equipe te chamar quando aparecer algo assim?"') &&
  !noPrompt.includes('Ofereça o aviso e pare aí'));
checa('v8: nenhum "chamá-la" / "chamá‑la" no prompt (origem da msg 4)', !/cham[aá][-‑]la/i.test(noPrompt));
checa('v8: quer_alerta = true (não "= sim") e confirmação com exemplo', noPrompt.includes('quer_alerta = true') && !noPrompt.includes('quer_alerta = sim') &&
  noPrompt.includes('"Combinado! Se aparecer algo assim, a equipe te chama por aqui."'));
checa('v8: objetivo sem "salvar esse perfil"', !noPrompt.includes('salvar esse perfil') && !noPrompt.includes('perfil dela'));
checa('v8: busca vazia com exemplo adaptável, sem "não temos esse perfil"', noPrompt.includes('por exemplo (adapte ao que a pessoa pediu): "No momento não temos apartamento para alugar em Salinópolis."') &&
  !noPrompt.includes('não temos esse perfil'));
checa('v8: [[LEAD]] marcado como dado interno', /dados internos: use para não perguntar de novo, não repita para o cliente\): /.test(noPrompt));
checa('v8: exemplo de pergunta do corretor na dúvida', noPrompt.includes('"Quer que um corretor continue o atendimento com você?"'));
// v9 (depois do reteste do v8: a msg 2 só perguntou o prazo, sem buscar)
// v9.1 (fase 6, etapa 3): o v9 com SÓ os 3 exemplos de código trocados para imóveis reais.
checa('v9.1 é o prompt em uso', VERSAO === 'sistema-v9.1.md');
checa('v9.1: nenhum "FAKE-" no corpo do prompt nem no nó (o cabeçalho de desenvolvedor cita o antigo)', !/FAKE-/i.test(corpo) && !/FAKE-/i.test(noPrompt));
const TROCAS_V91 = [
  ['Ex.: "Quer visitar a FAKE-0001 (Centro, Bragança) no sábado de manhã. Compra com MCMV, até R$ 200 mil."',
   'Ex.: "Quer visitar a TF-0142 (Riozinho, Bragança) no sábado de manhã. Compra com MCMV, até R$ 400 mil."'],
  ['(ex.: "Já passei pro corretor que seu interesse é a casa *FAKE-0001*, no Centro de Bragança.")',
   '(ex.: "Já passei pro corretor que seu interesse é o apartamento *TF-0131*, no Centro de Castanhal.")'],
  ['"Sim, a FAKE-0001 continua disponível! Quer que eu chame um corretor para combinar uma visita?"',
   '"Sim, o TF-0163 continua disponível! Quer que eu chame um corretor para combinar uma visita?"'],
];
const corpoDe = arq => { const l = fs.readFileSync(path.join(raiz, 'prompts', arq), 'utf8').replace(/\r\n/g, '\n').split('\n');
  return l.slice(l.findIndex(x => x.trim() === '=== PROMPT ===') + 1).join('\n').trim(); };
const v9 = corpoDe('sistema-v9.md');
checa('v9.1: cada trecho trocado aparece 1 vez no v9 e 1 vez no v9.1',
  TROCAS_V91.every(([a, b]) => v9.split(a).length === 2 && corpo.split(b).length === 2));
checa('v9.1: corpo = corpo do v9 com SÓ essas 3 substituições (nenhuma regra mudou)',
  TROCAS_V91.reduce((t, [a, b]) => t.replace(a, b), v9) === corpo);
// Cada exemplo é um imóvel REAL e disponível da cópia fixa do catálogo, com bairro, cidade e tipo certos,
// e um código diferente em cada exemplo (nenhum vira "padrão" copiado por hábito).
const cat = JSON.parse(fs.readFileSync(path.join(raiz, 'testes', 'fixtures', 'imoveis-v1.json'), 'utf8')).imoveis;
const EXEMPLOS = [['TF-0142', 'casa', 'Riozinho', 'Bragança'], ['TF-0131', 'apartamento', 'Centro', 'Castanhal'], ['TF-0163', 'apartamento', 'Marco', 'Belém']];
for (const [cod, tipo, bairro, cidade] of EXEMPLOS) {
  const i = cat.find(x => x.codigo === cod);
  checa(`v9.1: ${cod} existe, disponível, ${tipo} em ${bairro}, ${cidade}`,
    !!i && i.status === 'disponivel' && i.tipo === tipo && i.bairro === bairro && i.cidade === cidade);
}
checa('v9.1: TF-0142 é MCMV e cabe no "até R$ 400 mil" do exemplo', (() => { const i = cat.find(x => x.codigo === 'TF-0142'); return i.elegivel_mcmv === true && i.preco <= 400000; })());
const codsNoPrompt = [...new Set(corpo.match(/\b[A-Z]{2,10}-\d{3,6}\b/g) || [])].sort();
checa('v9.1: os únicos códigos no prompt são os 3 exemplos, cada um diferente', JSON.stringify(codsNoPrompt) === '["TF-0131","TF-0142","TF-0163"]' &&
  EXEMPLOS.every(([c]) => corpo.split(c).length === 2), codsNoPrompt.join());
checa('v9: com finalidade, tipo e cidade, buscar e mostrar antes de perguntar valor ou prazo', noPrompt.includes(
  'Assim que souber o que a pessoa quer fazer (comprar, alugar ou temporada), o tipo de imóvel e a cidade, chame buscar_imoveis e mostre o que encontrou, mesmo sem saber o valor ou o prazo (se faltar tipo ou cidade, você ainda pode buscar só com a finalidade).'));
checa('v9: o porquê e "uma pergunta só" depois de mostrar', noPrompt.includes('perguntar tudo antes de mostrar algo faz o atendimento parecer um questionário') &&
  noPrompt.includes('Depois de mostrar, se faltar algo para refinar a busca, faça uma pergunta só.'));
checa('v8 → v9: "pergunte primeiro a que mais ajuda a busca" saiu', !noPrompt.includes('pergunte primeiro a que mais ajuda a busca'));
checa('v9: a regra de só perguntar a finalidade antes de buscar continua', noPrompt.includes('Se a pessoa ainda não disse se quer comprar, alugar ou temporada, pergunte só isso antes de buscar.'));

process.exit(falhas ? 1 : 0);
