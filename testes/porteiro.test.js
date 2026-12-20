// Testes do porteiro (fase 7, etapa 2), sem n8n e sem internet:  node testes/porteiro.test.js
// Roda o código REAL do nó "Filtro de segurança" e confere a configuração dos dois workflows.
const fs = require('fs'), path = require('path');
const ler = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'n8n', 'workflows', f), 'utf8'));
const porteiro = ler('porteiro-whatsapp.json'), main = ler('agente-terra-firme-v1.json');
const no = (w, n) => w.nodes.find(x => x.name === n);

let falhas = 0, total = 0;
const checa = (id, desc, ok) => { total++; if (!ok) falhas++; console.log(`${ok ? 'PASSOU' : 'FALHOU'}  ${id}  ${desc}`); };

const EU = '5591900000001';
const ENV = { ALLOWED_NUMBERS: EU, EVOLUTION_INSTANCE: 'principal' };
const agora = () => Math.floor(Date.now() / 1000);
const filtra = new Function('$env', '$input', no(porteiro, 'Filtro de segurança').parameters.jsCode);
function passa({ key = {}, data = {}, corpo = {}, env = {} } = {}) {
  const body = { event: 'messages.upsert', instance: 'principal', apikey: 'TOKEN',
    data: { key: { remoteJid: `${EU}@s.whatsapp.net`, fromMe: false, id: 'X1', ...key },
      messageTimestamp: agora(), message: { conversation: 'oi' }, ...data }, ...corpo };
  return filtra({ ...ENV, ...env }, { all: () => [{ json: { headers: {}, body } }] });
}
const sim = o => passa(o).length === 1, nao = o => passa(o).length === 0;

checa('F1', 'número liberado passa, com o telefone certo', passa()[0]?.json.telefone === EU);
checa('F2', 'número liberado que chega sem o 9º dígito passa e vira o canônico',
  passa({ key: { remoteJid: '559190000001@s.whatsapp.net' }, env: { ALLOWED_NUMBERS: '5591990000001' } })[0]?.json.telefone === '5591990000001');
checa('F3', 'número NÃO liberado é descartado', nao({ key: { remoteJid: '5511900000001@s.whatsapp.net' } }));
checa('F4', 'lista vazia: ninguém passa', nao({ env: { ALLOWED_NUMBERS: '' } }));
checa('F5', 'mensagem enviada pelo próprio número é descartada', nao({ key: { fromMe: true } }));
checa('F6', 'grupo, status e canal são descartados', ['1203@g.us', 'status@broadcast', '12@newsletter'].every(j => nao({ key: { remoteJid: j } })));
checa('F7', '@lid sem telefone descarta; com telefone liberado passa',
  nao({ key: { remoteJid: '123@lid' } }) && sim({ key: { remoteJid: '123@lid', remoteJidAlt: `${EU}@s.whatsapp.net` } }));
checa('I1', 'outra instância é descartada', nao({ corpo: { instance: 'outra' } }));
checa('I2', 'sem instância no evento é descartada', nao({ corpo: { instance: undefined } }));
checa('I3', 'EVOLUTION_INSTANCE vazia: ninguém passa (mesmo com evento sem instância)',
  nao({ env: { EVOLUTION_INSTANCE: '' } }) && nao({ env: { EVOLUTION_INSTANCE: '' }, corpo: { instance: '' } }));
checa('T1', '9 minutos passa, 11 minutos não (padrão 10)',
  sim({ data: { messageTimestamp: agora() - 9 * 60 } }) && nao({ data: { messageTimestamp: agora() - 11 * 60 } }));
checa('T2', 'MENSAGEM_IDADE_MAX_MIN muda o limite; valor inválido volta ao padrão',
  nao({ data: { messageTimestamp: agora() - 180 }, env: { MENSAGEM_IDADE_MAX_MIN: '2' } })
  && nao({ data: { messageTimestamp: agora() - 11 * 60 }, env: { MENSAGEM_IDADE_MAX_MIN: 'abc' } }));
checa('T3', 'sem data, data zero ou texto: descarta', [undefined, 0, 'ontem', {}].every(v => nao({ data: { messageTimestamp: v } })));
checa('T4', 'data no futuro distante (ex.: milissegundos) descarta', nao({ data: { messageTimestamp: Date.now() } }));
checa('T5', 'data como texto numérico passa', sim({ data: { messageTimestamp: String(agora()) } }));
checa('T6', 'corpo vazio ou sem "data" descarta sem dar erro', filtra(ENV, { all: () => [{ json: { body: {} } }, { json: { body: { event: 'messages.upsert', instance: 'principal' } } }] }).length === 0);

const hook = no(porteiro, 'Webhook Evolution');
checa('P1', 'webhook exige senha (Header Auth com credencial)', hook.parameters.authentication === 'headerAuth' && !!hook.credentials.httpHeaderAuth.id);
checa('P2', 'porteiro não guarda execuções (sucesso, erro, manual e progresso)',
  (s => s.saveDataSuccessExecution === 'none' && s.saveDataErrorExecution === 'none' && s.saveManualExecutions === false && s.saveExecutionProgress === false)(porteiro.settings));
checa('P3', 'principal guarda as execuções', main.settings.saveDataSuccessExecution === 'all' && main.settings.saveDataErrorExecution === 'all');
checa('P4', 'principal não tem webhook: só entra pelo porteiro ou pelo chat do editor',
  !main.nodes.some(n => n.type === 'n8n-nodes-base.webhook') && no(main, 'Chat de teste').parameters.public === false);
const destinos = n => (porteiro.connections[n]?.main ?? []).flat().map(x => x.node).join();
checa('P5', 'webhook → filtro → extrair → principal, sem atalho', destinos('Webhook Evolution') === 'Filtro de segurança'
  && destinos('Filtro de segurança') === 'Extrair dados' && destinos('Extrair dados') === 'Chamar o principal');
checa('P6', 'porteiro chama o principal pelo id certo', no(porteiro, 'Chamar o principal').parameters.workflowId.value === main.id);
const campos = no(porteiro, 'Extrair dados').parameters.assignments.assignments.map(a => a.name).join();
checa('P7', 'só os 7 campos passam adiante (sem token nem senha), iguais ao gatilho do principal',
  campos === 'telefone,message_id,nome,tipo_msg,texto,recebida_em,_teste'
  && campos === no(main, 'Chamado por outro workflow').parameters.workflowInputs.values.map(v => v.name).join());
checa('P8', 'nenhum dos dois tem nó de envio pela Evolution', ![...porteiro.nodes, ...main.nodes].some(n => /evolution/i.test(n.type)));

console.log(`\nTOTAL: ${total - falhas}/${total} passaram`);
process.exit(falhas ? 1 : 0);
