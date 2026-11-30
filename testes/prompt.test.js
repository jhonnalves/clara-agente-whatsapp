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

const VERSAO = 'sistema-v4.md';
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

process.exit(falhas ? 1 : 0);
