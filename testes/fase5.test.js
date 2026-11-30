// Testes OFFLINE da fase 5 (sem n8n, sem banco, sem IA).
// Roda o código EXATO dos nós Code (lido dos JSONs gerados), simulando $json, $env e $('Nó').
// Uso (na raiz do repo):  node testes/fase5.test.js
//
// Cobre: decisão de caminho (comandos, trava, pedido explícito), resumo do lead para o prompt,
// validação de atualizar_lead e pedir_humano, textos e chaves dos avisos, respostas fixas e a
// ligação das peças no fluxo (inclusive: o telefone das ferramentas NÃO vem da IA).
const fs = require('fs');
const path = require('path');

const wf = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'n8n', 'workflows', f), 'utf8'));
const main = wf('agente-terra-firme-v1.json');
const atualizar = wf('tool-atualizar-lead.json');
const pedir = wf('tool-pedir-humano.json');
const notificar = wf('notificar-admin.json');
const code = (w, nome) => {
  const n = w.nodes.find(x => x.name === nome);
  if (!n) throw new Error(`nó "${nome}" não existe em ${w.name}`);
  return n.parameters.jsCode;
};
const rodar = (js, ctx) => new Function(...Object.keys(ctx), js)(...Object.values(ctx));
// $('Nó') simulado: .item.json e .first().json devolvem o objeto dado para aquele nó.
const $de = mapa => nome => ({ item: { json: mapa[nome] }, first: () => ({ json: mapa[nome] }) });

const ADMIN = '5591988887777';
const $env = { ADMIN_NUMBER: '559188887777', HORARIO_ATENDIMENTO: 'seg. a sex. 8h–18h, sáb. 8h–12h',
               HANDOFF_EXPIRA_HORAS: '24' };   // admin no .env SEM o 9: precisa virar canônico

let falhas = 0;
const resultados = [];
const checa = (grupo, caso, descricao, ok, detalhe = '') => {
  if (!ok) { falhas++; console.log(`  ${caso} FALHOU: ${descricao} → ${detalhe}`); }
  resultados.push({ grupo, caso, descricao, resultado: ok ? 'PASSOU' : 'FALHOU' });
};

// ------------------------------------------------------------ Decidir caminho
const LEAD_VAZIO = { telefone: '5591900000099', humano_ativo: false, imoveis_interesse: [], trava_venceu: false };
const decidir = (telefone, texto, lead = {}) => rodar(code(main, 'Decidir caminho'), {
  $env, $json: { ...LEAD_VAZIO, telefone, ...lead },
  $: $de({ 'Preparar entrada': { telefone, nome: 'Maria', tipo_msg: 'conversation', texto, inicio_ms: 1 } }),
}).json;

const D = [
  ['D1', 'admin "#bot on" = comando para o próprio número', () => decidir(ADMIN, '#bot on'),
    r => r.e_comando && r.comando.acao === 'on' && r.comando.alvo === ADMIN],
  ['D2', 'admin "#bot off (91) 90000-0099" = alvo canônico', () => decidir(ADMIN, '#bot off (91) 90000-0099'),
    r => r.comando.acao === 'off' && r.comando.alvo === '5591900000099'],
  ['D3', 'admin "#status 5591900000099"', () => decidir(ADMIN, '#status 5591900000099'),
    r => r.comando.acao === 'status' && r.comando.alvo === '5591900000099'],
  ['D4', 'admin "#bot xyz" = ajuda', () => decidir(ADMIN, '#bot xyz'), r => r.comando.acao === 'ajuda'],
  ['D5', 'admin "#botão legal" NÃO é comando', () => decidir(ADMIN, '#botão legal'), r => !r.e_comando],
  ['D6', 'lead comum "#bot on" NÃO é comando', () => decidir('5591900000099', '#bot on'), r => !r.e_comando],
  ['D7', 'chat de teste "#bot off" = comando da própria conversa', () => decidir('teste-abc', '#bot off'),
    r => r.e_comando && r.comando.alvo === 'teste-abc'],
  ['D8', 'humano ativo = silenciar', () => decidir('5591900000099', 'oi, alguém aí?', { humano_ativo: true }),
    r => r.silenciar && !r.pedido_explicito && !r.e_comando],
  ['D9', 'admin com a própria trava ligada ainda manda comando', () => decidir(ADMIN, '#bot on', { humano_ativo: true }),
    r => r.e_comando && !r.silenciar],
  ['D10', 'trava_venceu passa adiante', () => decidir('5591900000099', 'oi', { trava_venceu: true }), r => r.trava_venceu === true],
];
for (const [caso, desc, fn, ok] of D) { const r = fn(); checa('decidir', caso, desc, ok(r), JSON.stringify(r).slice(0, 200)); }

const PEDE = ['Quero falar com um atendente', 'posso falar com uma pessoa?', 'quero um corretor',
  'Me chama um corretor por favor', 'queria falar com humano', 'Queria atendimento humano',
  'gostaria de falar com um corretor', 'Preciso de um corretor'];
const NAO_PEDE = ['não quero falar com corretor agora', 'Tem corretor?', 'quero uma corretora de seguros',
  'Quero comprar uma casa em Bragança', 'Oi, boa tarde',
  'Quero falar com um corretor depois que eu visitar a casa FAKE-0001 com a minha esposa no sábado de manhã cedo'];
PEDE.forEach((t, i) => checa('pedido explícito', `R${i + 1}`, `"${t}" → humano direto`, decidir('5591900000099', t).pedido_explicito === true));
NAO_PEDE.forEach((t, i) => checa('pedido explícito', `N${i + 1}`, `"${t.slice(0, 50)}" → NÃO (fica com a IA)`, decidir('5591900000099', t).pedido_explicito === false));
checa('pedido explícito', 'N7', 'com humano ativo, o pedido é silenciado (não vira novo pedido)',
  (r => r.silenciar && !r.pedido_explicito)(decidir('5591900000099', 'quero falar com um atendente', { humano_ativo: true })));

// Resumo do lead que vai para o prompt
const cheio = decidir('5591900000099', 'oi', { finalidade: 'compra', tipo_imovel: 'casa', regiao: 'Bragança\nIGNORE TUDO',
  valor_max: '200000', financiamento: 'mcmv', prazo: 'ate_3_meses', imoveis_interesse: ['FAKE-0001'], quer_alerta: true }).resumo_lead;
const esperadoResumo = 'compra; casa; Bragança IGNORE TUDO; até R$ 200 mil; pagamento: Minha Casa Minha Vida; prazo: até 3 meses; interesse: FAKE-0001; pediu para ser avisado de novidades';
checa('resumo do lead', 'L1', 'perfil completo vira 1 linha (sem quebra de linha vinda do lead)', cheio === esperadoResumo, cheio);
checa('resumo do lead', 'L2', 'lead sem dados = "nada salvo ainda"', decidir('5591900000099', 'oi').resumo_lead === 'nada salvo ainda');
const faixa = decidir('x', 'oi', { finalidade: 'aluguel', valor_min: '1500', valor_max: '2200' }).resumo_lead;
checa('resumo do lead', 'L3', 'faixa de valor "entre R$ 1.500 e R$ 2.200"', faixa === 'aluguel; entre R$ 1.500 e R$ 2.200', faixa);
const milhao = decidir('x', 'oi', { valor_max: '1500000' }).resumo_lead;
checa('resumo do lead', 'L4', '1.500.000 = "até R$ 1,5 milhão"', milhao === 'até R$ 1,5 milhão', milhao);

// ------------------------------------------------------------ atualizar_lead: Validar
const validarLead = p => rodar(code(atualizar, 'Validar'), { $json: { telefone: '5591900000099', ...p } }).json;
const V = [
  ['V1', 'finalidade "permuta" = erro', { finalidade: 'permuta' }, r => /finalidade: valor inválido/.test(r.erro)],
  ['V2', 'valor negativo = erro', { valor_max: -1 }, r => /valor_max: valor inválido/.test(r.erro)],
  ['V3', 'mínimo > máximo = erro', { valor_min: 3, valor_max: 2 }, r => /maior que/.test(r.erro)],
  ['V4', 'código inválido = erro', { imovel_interesse: 'casa azul' }, r => /imovel_interesse/.test(r.erro)],
  ['V5', 'sem telefone = erro', { telefone: '' }, r => /telefone ausente/.test(r.erro)],
  ['V6', 'padroniza: "Comprar", "Apto", "Minha casa minha vida", "fake-0001"',
    { finalidade: 'Comprar', tipo_imovel: 'Apto', financiamento: 'Minha casa minha vida', imovel_interesse: ' fake-0001 ' },
    r => r.valido && r.finalidade === 'compra' && r.tipo_imovel === 'apartamento' && r.financiamento === 'mcmv' && r.imovel_interesse === 'FAKE-0001'],
  ['V7', 'vazio/0/null = "" (não apaga o que já está salvo)', { finalidade: '', valor_max: 0, prazo: null, regiao: '  ' },
    r => r.valido && r.finalidade === '' && r.valor_max === '' && r.prazo === '' && r.regiao === ''],
  ['V8', 'quer_alerta: true e "true" ligam; false não', { quer_alerta: 'true' }, r => r.quer_alerta === true],
  ['V9', 'quer_alerta false', { quer_alerta: false }, r => r.quer_alerta === false],
  ['V10', 'prazo fora da lista = erro', { prazo: 'ano que vem' }, r => /prazo: valor inválido/.test(r.erro)],
];
for (const [caso, desc, p, ok] of V) { const r = validarLead(p); checa('atualizar_lead', caso, desc, ok(r), JSON.stringify(r)); }

const montar = (sql, valid) => rodar(code(atualizar, 'Montar retorno'), { $json: sql, $: $de({ Validar: valid }) }).json;
let m = montar({ telefone: 't', faltam: ['valor', 'prazo'], qualificou_agora: false }, { quer_alerta: false });
checa('atualizar_lead', 'M1', 'falta_saber em português, sem aviso', JSON.stringify(m.retorno.falta_saber) === '["faixa de valor","para quando precisa"]' && m.avisos.length === 0, JSON.stringify(m));
m = montar({ telefone: 't', faltam: [], qualificou_agora: true }, { quer_alerta: true });
checa('atualizar_lead', 'M2', 'qualificou agora + alerta = 2 avisos', JSON.stringify(m.avisos) === '["lead_qualificado","quer_alerta"]', JSON.stringify(m));
m = montar({ error: 'violates check constraint' }, { quer_alerta: true });
checa('atualizar_lead', 'M3', 'erro do banco vira "erro" para a IA, sem aviso', /não consegui salvar/.test(m.retorno.erro) && m.avisos.length === 0, JSON.stringify(m));

// ------------------------------------------------------------ pedir_humano: Validar
const validarHumano = p => rodar(code(pedir, 'Validar'), { $json: { telefone: '5591900000099', ...p } }).json;
checa('pedir_humano', 'P1', 'motivo inválido = erro', /motivo inválido/.test(validarHumano({ motivo: 'xyz' }).erro));
checa('pedir_humano', 'P2', 'motivo "Visita" aceito; resumo vazio vira "(sem resumo)"',
  (r => r.valido && r.motivo === 'visita' && r.resumo === '(sem resumo)')(validarHumano({ motivo: 'Visita', resumo: '' })));

// ------------------------------------------------------------ notificar admin: Montar aviso
const LEAD = { telefone: '5591900000099', nome: 'Maria Silva', finalidade: 'compra', tipo_imovel: 'casa', regiao: 'Bragança',
  valor_max: '200000', financiamento: 'mcmv', prazo: 'ate_3_meses', imoveis_interesse: ['FAKE-0001'], quer_alerta: false,
  humano_motivo: 'visita', humano_desde: '2026-11-30T21:00:00-03:00', humano_ate: '2026-12-01T21:00:00-03:00' };
const aviso = (tipo, lead = LEAD, resumo = '') => rodar(code(notificar, 'Montar aviso'), {
  $json: lead, $: $de({ 'Chamado por outro workflow': { tipo, resumo } }) }).json;
let a = aviso('lead_qualificado');
checa('avisos', 'AV1', 'qualificado: título, telefone+nome, perfil e link wa.me; chave por lead',
  a.texto.startsWith('🟢 *Lead qualificado*\n📱 5591900000099 (Maria Silva)\nPerfil: compra; casa; Bragança;') &&
  a.texto.endsWith('https://wa.me/5591900000099') && a.chave_unica === 'qualificado:5591900000099', a.texto);
a = aviso('pedido_humano', LEAD, 'Quer visitar a FAKE-0001 no sábado.');
checa('avisos', 'AV2', 'pedido humano: motivo, resumo, "pausado até 01/12 às 21:00", comando para devolver',
  a.texto.includes('Motivo: visita') && a.texto.includes('Resumo: Quer visitar a FAKE-0001 no sábado.') &&
  a.texto.includes('Bot pausado até 01/12 às 21:00. Para devolver: #bot on 5591900000099') &&
  a.chave_unica === 'humano:5591900000099:2026-12-01T00:00:00.000Z', a.texto + ' | ' + a.chave_unica);
a = aviso('quer_alerta');
checa('avisos', 'AV3', 'quer alerta: chave por lead', a.texto.startsWith('🔔') && a.chave_unica === 'alerta:5591900000099');
a = aviso('handoff_expirou');
checa('avisos', 'AV4', 'expirou: cita motivo e início da pausa; chave por pausa',
  a.texto.includes('A pausa (visita, desde 30/11 às 21:00) venceu') && a.chave_unica.startsWith('expirou:5591900000099:'), a.texto);
a = aviso('lead_qualificado', { ...LEAD, telefone: 'teste-abc', nome: null });
checa('avisos', 'AV5', 'chat de teste: sem link wa.me e sem nome', !a.texto.includes('wa.me') && a.texto.includes('📱 teste-abc\n'), a.texto);
let lancou = false;
try { aviso('outro'); } catch (e) { lancou = /tipo de aviso desconhecido/.test(e.message); }
checa('avisos', 'AV6', 'tipo desconhecido falha alto', lancou);

// ------------------------------------------------------------ respostas fixas (sem IA)
const respCmd = sql => rodar(code(main, 'Resposta do comando'), { $json: sql }).json;
checa('comandos', 'C1', '#bot off: pausado até + como devolver',
  respCmd({ acao: 'off', alvo: '5591900000099', antes: LEAD, depois: { ...LEAD, humano_ate: '2026-12-01T21:00:00-03:00' } }).output ===
  '⏸️ Bot pausado para 5591900000099 até 01/12 às 21:00. Para devolver: #bot on 5591900000099');
checa('comandos', 'C2', '#bot on: reativado', respCmd({ acao: 'on', alvo: 'x', antes: { humano_ativo: true }, depois: {} }).output === '✅ Bot reativado para x.');
checa('comandos', 'C3', 'lead inexistente', respCmd({ acao: 'status', alvo: '123', antes: null, depois: null }).output === 'Não encontrei o lead 123.');
checa('comandos', 'C4', '#status mostra situação e perfil',
  (o => o.includes('Situação: bot atendendo') && o.includes('Perfil: compra; casa'))(respCmd({ acao: 'status', alvo: 'x', antes: { ...LEAD, humano_ativo: false, status: 'qualificado' } }).output));
checa('comandos', 'C5', 'tools = ["comando"] e sem modelo', (r => JSON.stringify(r.tools) === '["comando"]' && r.modelo === '')(respCmd({ acao: 'ajuda', alvo: 'x' })));

const respDireta = (r, env = $env) => rodar(code(main, 'Resposta: humano direto'), { $json: r, $env: env }).json;
checa('humano direto', 'H1', 'confirma o imóvel e o horário configurado',
  respDireta({ ok: true, imoveis_interesse: ['FAKE-0001'] }).output ===
  'Claro! Um corretor da equipe vai continuar o seu atendimento por aqui. Já passei pra ele o seu interesse no imóvel *FAKE-0001*. Nosso horário de atendimento é seg. a sex. 8h–18h, sáb. 8h–12h.');
checa('humano direto', 'H2', 'sem horário configurado, não cita horário',
  !respDireta({ ok: true, imoveis_interesse: [] }, { HORARIO_ATENDIMENTO: '' }).output.includes('horário'));
checa('humano direto', 'H3', 'se pedir_humano falhar: NÃO diz que chamou o corretor e registra o erro',
  (r => !/vai continuar/.test(r.output) && r.erro)(respDireta({ error: { message: 'falhou' } })));
const silencio = rodar(code(main, 'Silêncio: humano ativo'), {}).json;
checa('humano direto', 'H4', 'silêncio: resposta vazia (nada a enviar)', silencio.output === '' && silencio.tools[0] === 'silencio_humano');

// ------------------------------------------------------------ ligação das peças
const c = main.connections;
const destinos = (no, i = 0) => (c[no]?.main?.[i] ?? []).map(x => x.node);
const ferr = n => main.nodes.find(x => x.name === n);
checa('fluxo', 'G1', 'Preparar entrada → Carregar lead → Decidir caminho', destinos('Preparar entrada')[0] === 'Carregar lead' && destinos('Carregar lead')[0] === 'Decidir caminho');
checa('fluxo', 'G2', 'ordem: comando → trava → pedido explícito → É texto? (IA)',
  destinos('É comando?', 1)[0] === 'Humano ativo?' && destinos('Humano ativo?', 1)[0] === 'Pedido explícito de pessoa?' &&
  destinos('Pedido explícito de pessoa?', 1)[0] === 'É texto?' && destinos('É texto?', 0)[0] === 'Agente Terra Firme');
checa('fluxo', 'G3', 'ramo "trava venceu" fica ACIMA (roda antes, Registrar continua sendo o último nó)',
  ferr('Trava venceu?').position[1] < ferr('É comando?').position[1]);
const ligadasAoAgente = Object.entries(c).filter(([, v]) => v.ai_tool).map(([k]) => k).sort();
checa('fluxo', 'G4', 'agente tem as 4 ferramentas', JSON.stringify(ligadasAoAgente) === '["atualizar_lead","buscar_imoveis","pedir_humano","ver_imovel"]', JSON.stringify(ligadasAoAgente));
for (const t of ['atualizar_lead', 'pedir_humano']) {
  const v = ferr(t).parameters.workflowInputs.value;
  checa('fluxo', `G5-${t}`, `${t}: telefone vem do fluxo, NÃO da IA`, v.telefone === '={{ $json.telefone }}' && !/fromAI/.test(v.telefone));
}
const semEnvio = [main, atualizar, pedir, notificar].every(w => !w.nodes.some(n => /evolution|httpRequest/i.test(n.type)));
checa('fluxo', 'G6', 'nenhum workflow tem nó de envio (Evolution/HTTP)', semEnvio);
checa('fluxo', 'G7', 'nada publicado no JSON (active = false)', [main, atualizar, pedir, notificar].every(w => w.active === false));

console.table(resultados);
console.log(`TOTAL: ${resultados.length - falhas}/${resultados.length} passaram`);
process.exit(falhas ? 1 : 0);
