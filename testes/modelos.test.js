// Teste das opções dos 2 nós de modelo do fluxo principal (diagnóstico de lentidão de 02/12).
// Uso (na raiz do repo):  node testes/modelos.test.js
//
// Garante que:
//  - o principal pede raciocínio "low" (o nó envia reasoning: {effort: "low"} ao OpenRouter);
//  - o reserva NÃO recebe a opção (nem todo modelo aceita);
//  - os dois têm timeout de 90 s e nenhuma nova tentativa automática (cada uma gastaria cota).
const fs = require('fs');
const path = require('path');
const wf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'n8n', 'workflows', 'agente-terra-firme-v1.json'), 'utf8'));

let falhas = 0;
const checa = (nome, ok, detalhe = '') => {
  console.log(`${ok ? 'PASSOU' : 'FALHOU'}: ${nome}${!ok && detalhe ? ' → ' + detalhe : ''}`);
  if (!ok) falhas++;
};

const modelos = wf.nodes.filter(n => n.type === '@n8n/n8n-nodes-langchain.lmChatOpenRouter');
checa('existem exatamente 2 nós de modelo', modelos.length === 2, modelos.map(n => n.name).join(', '));
const principal = modelos.find(n => n.name === 'Modelo principal (OpenRouter)');
const reserva = modelos.find(n => n.name === 'Modelo reserva (OpenRouter)');
checa('nó do modelo principal existe', !!principal);
checa('nó do modelo reserva existe', !!reserva);

if (principal && reserva) {
  const op = principal.parameters.options, or = reserva.parameters.options;
  checa('principal usa $env.LLM_MODEL', principal.parameters.model === '={{ $env.LLM_MODEL }}');
  checa('reserva usa $env.LLM_MODEL_RESERVA', reserva.parameters.model === '={{ $env.LLM_MODEL_RESERVA }}');
  checa('principal: reasoningEffort = "low"', op.reasoningEffort === 'low', JSON.stringify(op.reasoningEffort));
  checa('reserva: sem reasoningEffort', !('reasoningEffort' in or), JSON.stringify(or.reasoningEffort));
  for (const [nome, o] of [['principal', op], ['reserva', or]]) {
    checa(`${nome}: timeout = 90000`, o.timeout === 90000, String(o.timeout));
    checa(`${nome}: maxRetries = 0`, o.maxRetries === 0, String(o.maxRetries));
  }
  // O fallback continua ligado: sem ele, a falha do principal deixaria o cliente sem resposta.
  const agente = wf.nodes.find(n => n.name === 'Agente Terra Firme');
  checa('agente com reserva ligado (needsFallback)', agente && agente.parameters.needsFallback === true);
  const lig = (wf.connections['Modelo reserva (OpenRouter)'] || {}).ai_languageModel || [];
  checa('reserva conectado ao agente como 2º modelo', lig.flat().some(c => c.node === 'Agente Terra Firme' && c.index === 1));
}

process.exit(falhas ? 1 : 0);
