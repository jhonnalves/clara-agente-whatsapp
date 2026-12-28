// Testes OFFLINE do envio pela fila (fase 7, etapa 3), sem n8n, sem banco e sem internet:
//   node testes/envio.test.js
// Roda o código REAL dos nós "Segunda conferência" e "Resultado do envio" (lido dos JSONs gerados)
// e confere a ligação das peças: só o "TF | enviar da fila" fala com a Evolution.
const fs = require('fs'), path = require('path');
const ler = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'n8n', 'workflows', f), 'utf8'));
const W = Object.fromEntries(fs.readdirSync(path.join(__dirname, '..', 'n8n', 'workflows'))
  .filter(f => f.endsWith('.json')).map(f => [f, ler(f)]));
const enviar = W['enviar-da-fila.json'], main = W['agente-terra-firme-v1.json'], notificar = W['notificar-admin.json'];
const no = (w, n) => { const x = w.nodes.find(y => y.name === n); if (!x) throw new Error(`nó "${n}" não existe em ${w.name}`); return x; };

let falhas = 0, total = 0;
const checa = (id, desc, ok, detalhe = '') => { total++; if (!ok) falhas++; console.log(`${ok ? 'PASSOU' : 'FALHOU'}  ${id}  ${desc}${ok ? '' : '  → ' + detalhe}`); };

// ---------------------------------------------------------------- 2ª conferência
const ADMIN = '5591960000001', LEAD = '5591960000002';
const ENV = { ALLOWED_NUMBERS: '5591960000001, 559160000002', ADMIN_NUMBER: '559160000001',   // lead e admin SEM o 9 no .env
  EVOLUTION_INSTANCE: 'principal', EVOLUTION_API_URL: 'http://evolution:8080/', ENVIO_LIGADO: 'true' };
const conferir = new Function('$env', '$json', no(enviar, 'Segunda conferência').parameters.jsCode);
const item = (o = {}) => ({ id: 7, origem: 'resposta', destino: LEAD, texto: 'Oi! Sou a Clara.', idade_s: 3, ...o });
const conf = (o = {}, env = {}) => conferir({ ...ENV, ...env }, item(o)).json;
const motivos = r => r.motivo ? r.motivo.split(',') : [];
const bloqueia = (r, m) => r.enviar === false && r.status === 'bloqueado' && motivos(r).includes(m);

let r = conf();
checa('C1', 'resposta para número da lista: envia, com a URL da instância', r.enviar === true && r.numero === LEAD &&
  r.url_envio === 'http://evolution:8080/message/sendText/principal' && r.motivo === '', JSON.stringify(r));
r = conf({ destino: '559160000002' });
checa('C2', 'destino SEM o 9: é o mesmo número, sai na forma com o 9', r.enviar === true && r.numero === LEAD, JSON.stringify(r));
checa('C3', 'número fora da lista: bloqueado (fora_da_lista)', bloqueia(conf({ destino: '5511960000003' }), 'fora_da_lista'));
checa('C4', 'lista vazia: ninguém recebe', bloqueia(conf({}, { ALLOWED_NUMBERS: '' }), 'fora_da_lista'));
checa('C5', 'texto vazio, só espaços ou null: bloqueado (texto_vazio)',
  ['', '   ', ' \n\t ', null].every(t => bloqueia(conf({ texto: t }), 'texto_vazio')));
checa('C6', 'aviso para o admin (admin SEM o 9 no .env): envia', conf({ origem: 'aviso', destino: ADMIN }).enviar === true);
checa('C7', 'aviso para outro número da lista: bloqueado (só vai para o admin)',
  bloqueia(conf({ origem: 'aviso', destino: LEAD }), 'aviso_so_vai_para_o_admin'));
checa('C8', 'aviso com ADMIN_NUMBER vazio: bloqueado', bloqueia(conf({ origem: 'aviso', destino: ADMIN }, { ADMIN_NUMBER: '' }), 'aviso_so_vai_para_o_admin'));
checa('C9', 'item com mais de 5 min: bloqueado (antigo); 4 min passa',
  bloqueia(conf({ idade_s: 301 }), 'antigo') && conf({ idade_s: 240 }).enviar === true);
checa('C10', 'ENVIO_IDADE_MAX_MIN muda o limite; idade ausente ou negativa = antigo',
  bloqueia(conf({ idade_s: 61 }, { ENVIO_IDADE_MAX_MIN: '1' }), 'antigo') &&
  bloqueia(conf({ idade_s: undefined }), 'antigo') && bloqueia(conf({ idade_s: -5 }), 'antigo'));
checa('C11', 'ENVIO_LIGADO ausente, vazio, "false", "1", "sim" ou "yes": NADA sai (envio_desligado)',
  [undefined, '', 'false', '1', 'sim', 'yes', 'verdadeiro'].every(v => bloqueia(conf({}, { ENVIO_LIGADO: v }), 'envio_desligado')));
checa('C12', 'ENVIO_LIGADO " TRUE " (espaços, maiúsculas) liga', conf({}, { ENVIO_LIGADO: ' TRUE ' }).enviar === true);
checa('C13', 'destino de grupo, "teste-...", @lid ou com @: inválido',
  ['120363000000000001', 'teste-abc', '123@lid', `${LEAD}@s.whatsapp.net`, ''].every(d => bloqueia(conf({ destino: d }), 'destino_invalido')));
checa('C14', 'sem instância ou sem URL da Evolution: bloqueado',
  bloqueia(conf({}, { EVOLUTION_INSTANCE: ' ' }), 'sem_instancia') && bloqueia(conf({}, { EVOLUTION_API_URL: '' }), 'sem_url_da_evolution'));
checa('C15', 'origem desconhecida: bloqueado', bloqueia(conf({ origem: 'outra' }), 'origem_desconhecida'));
r = conf({ destino: '5511960000003', texto: ' ' }, { ENVIO_LIGADO: 'false' });
checa('C16', 'todos os motivos ficam registrados juntos', ['texto_vazio', 'fora_da_lista', 'envio_desligado'].every(m => motivos(r).includes(m)), r.motivo);
r = conferir(ENV, {}).json;
checa('C17', 'sem item pendente (id já processado): nada a fazer', r.enviar === false && r.status === 'nada' && r.fila_id === null, JSON.stringify(r));
checa('C18', 'bloqueado não leva URL de envio', conf({}, { ENVIO_LIGADO: 'false' }).url_envio === '');

// ---------------------------------------------------------------- resultado do envio
const resultado = (resp) => new Function('$', '$json', no(enviar, 'Resultado do envio').parameters.jsCode)(
  () => ({ first: () => ({ json: { fila_id: 7 } }) }), resp).json;
r = resultado({ statusCode: 201, body: { key: { id: 'ABC123' } } });
checa('R1', 'HTTP 201: enviado, com o id da mensagem', r.status === 'enviado' && r.resposta === 'ABC123' && r.fila_id === 7, JSON.stringify(r));
r = resultado({ statusCode: 401, body: { error: 'Unauthorized' } });
checa('R2', 'HTTP 401: erro, com o código no motivo', r.status === 'erro' && r.motivo.startsWith('evolution: HTTP 401'), JSON.stringify(r));
r = resultado({ error: { message: 'connect ECONNREFUSED' } });
checa('R3', 'falha de rede: erro com a mensagem', r.status === 'erro' && r.motivo.includes('ECONNREFUSED'), JSON.stringify(r));
r = resultado({ statusCode: 500, body: 'x'.repeat(1000) });
checa('R4', 'motivo curto (até ~220 caracteres)', r.motivo.length <= 230, String(r.motivo.length));

// ---------------------------------------------------------------- ligação das peças
const http = no(enviar, 'Evolution: enviar texto');
const tipos = (w) => w.nodes.map(n => n.type);
const falaComEvolution = Object.entries(W).filter(([, w]) => w.nodes.some(n => /httpRequest|evolution/i.test(n.type) &&
  !/catálogo/i.test(n.name))).map(([f]) => f);
checa('L1', 'só o enviar-da-fila tem nó que fala com a Evolution (fora o catálogo do site)',
  JSON.stringify(falaComEvolution) === '["enviar-da-fila.json"]', falaComEvolution.join());
checa('L2', 'o envio não tem nova tentativa automática e não para o fluxo em erro',
  !http.retryOnFail && http.onError === 'continueRegularOutput' && http.parameters.options.response.response.neverError === true);
checa('L3', 'a chave da Evolution vem da credencial (nada de $env.EVOLUTION_API_KEY no workflow)',
  http.credentials?.httpHeaderAuth?.id === 'TFevolutionEnv01' && !JSON.stringify(W).includes('EVOLUTION_API_KEY'));
const dest = (w, n, i = 0) => (w.connections[n]?.main?.[i] ?? []).map(x => x.node);
checa('L4', 'enviar: pegar → conferir → "Pode enviar?" (sim: Evolution; não: só marcar)',
  dest(enviar, 'Chamado por outro workflow')[0] === 'Pegar da fila' && dest(enviar, 'Pegar da fila')[0] === 'Segunda conferência' &&
  dest(enviar, 'Segunda conferência')[0] === 'Pode enviar?' && dest(enviar, 'Pode enviar?', 0)[0] === 'Evolution: enviar texto' &&
  dest(enviar, 'Pode enviar?', 1)[0] === 'Marcar resultado' && dest(enviar, 'Resultado do envio')[0] === 'Marcar resultado');
checa('L5', '"Pode enviar?" exige enviar === true (estrito)', no(enviar, 'Pode enviar?').parameters.conditions.conditions[0].leftValue === '={{ $json.enviar === true }}');
const pegar = no(enviar, 'Pegar da fila');
checa('L6', 'pegar só item pendente, marcando "conferindo" no mesmo comando (mesmo id não sai 2 vezes)',
  /SET status = 'conferindo'/.test(pegar.parameters.query) && /AND status = 'pendente'/.test(pegar.parameters.query) && pegar.alwaysOutputData === true);
checa('L7', 'marcar só mexe no item "conferindo" e só aceita enviado/bloqueado/erro',
  /AND status = 'conferindo' AND \$2 IN \('enviado', 'bloqueado', 'erro'\)/.test(no(enviar, 'Marcar resultado').parameters.query));
checa('L8', 'principal: Registrar → Enviar da fila → Saída (a Saída é o último nó, para o chat de teste)',
  dest(main, 'Registrar interação')[0] === 'Enviar da fila' && dest(main, 'Enviar da fila')[0] === 'Saída' && !main.connections['Saída']);
checa('L9', 'principal e notificar chamam o enviar-da-fila pelo id, sem parar em erro',
  [no(main, 'Enviar da fila'), no(notificar, 'Enviar da fila')].every(n => n.parameters.workflowId.value === enviar.id && n.onError === 'continueRegularOutput'));
const log = no(main, 'Registrar interação').parameters.query;
checa('L10', 'resposta entra na fila no MESMO comando do registro, só telefone de dígitos e texto não vazio',
  /INSERT INTO fila_envio/.test(log) && /telefone ~ '\^\[0-9\]\{10,15\}\$'/.test(log) && /COALESCE\(resposta, ''\) ~ '\[\^\[:space:\]\]'/.test(log));
const grava = no(notificar, 'Gravar aviso').parameters.query;
checa('L11', 'aviso: "pendente" e na fila só com lead do WhatsApp e admin; senão "simulado"; repetido não entra',
  /THEN 'pendente' ELSE 'simulado'/.test(grava) && /FROM ins WHERE status = 'pendente'/.test(grava) && /ON CONFLICT \(chave_unica\) DO NOTHING/.test(grava));
checa('L12', 'avisos antigos: nenhum workflow lê a tabela avisos para enviar',
  !Object.values(W).some(w => w.nodes.some(n => /FROM avisos|JOIN avisos/i.test(n.parameters?.query ?? ''))));
checa('L13', 'nada publicado no JSON (active = false)', Object.values(W).every(w => w.active === false));
const sqlFila = fs.readFileSync(path.join(__dirname, '..', 'sql', '003_fila_envio.sql'), 'utf8');
checa('L14', 'sql/003 não copia avisos antigos para a fila', !/INSERT INTO fila_envio/i.test(sqlFila) && !/SELECT[\s\S]*FROM avisos/i.test(sqlFila));
const exemplo = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8');
checa('L15', '.env.example traz ENVIO_LIGADO=false', /^ENVIO_LIGADO=false$/m.test(exemplo));

console.log(`\nTOTAL: ${total - falhas}/${total} passaram`);
process.exit(falhas ? 1 : 0);
