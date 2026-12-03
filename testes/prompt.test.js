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
checa('v6 é o prompt em uso', VERSAO === 'sistema-v6.md');
checa('v6: aviso na mesma mensagem, com ou sem alternativas', noPrompt.includes('Em qualquer caso (com ou sem alternativas), ofereça o aviso na mesma mensagem') &&
  noPrompt.includes('Só pergunte o que falta (valor, prazo) se a pessoa aceitar o aviso.'));
checa('v6: perguntas abertas, sem listar opções do cadastro', noPrompt.includes('pergunte de forma aberta') && noPrompt.includes('Nunca liste as opções do cadastro.'));
checa('v6: não repetir o cartão de imóvel já apresentado', noPrompt.includes('não mande o cartão de novo'));
checa('v6: preço do imóvel via preco_formatado', noPrompt.includes('Para o preço do imóvel, use sempre preco_formatado.'));
checa('v6: MCMV dito uma vez só', noPrompt.includes('Minha Casa Minha Vida já aceita financiamento: diga uma vez só.'));

process.exit(falhas ? 1 : 0);
