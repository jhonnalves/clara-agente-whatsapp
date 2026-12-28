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
// Reteste de 13/12: sem lista de pendências; uma orientação (proximo_passo): buscar antes, depois UMA pergunta.
checa('atualizar_lead', 'M1', 'proximo_passo: buscar e mostrar antes, depois UMA pergunta (valor), sem lista e sem aviso',
  !('falta_saber' in m.retorno) && m.retorno.ok === true && m.avisos.length === 0 &&
  m.retorno.proximo_passo === 'Se você ainda não mostrou imóveis nesta conversa, chame buscar_imoveis com o que a pessoa já disse e mostre o que encontrou ANTES de fazer qualquer pergunta. Depois de mostrar, se quiser refinar, faça UMA pergunta só, sobre a faixa de valor. Não pergunte o resto agora.', JSON.stringify(m));
const pp = faltam => montar({ telefone: 't', faltam, qualificou_agora: false }, { quer_alerta: false }).retorno.proximo_passo;
checa('atualizar_lead', 'M1b', 'falta a finalidade: pergunta só isso (sem ela a busca não fica certa)',
  pp(['finalidade', 'valor', 'prazo']) === 'Falta saber se é compra, aluguel ou temporada: pergunte só isso, numa pergunta curta, e depois busque.');
checa('atualizar_lead', 'M1c', 'ordem de prioridade: cidade antes de valor; pagamento antes de prazo',
  pp(['prazo', 'valor', 'regiao']).includes('sobre a cidade ou o bairro.') && pp(['prazo', 'pagamento']).includes('sobre a forma de pagamento.'));
checa('atualizar_lead', 'M1d', 'nada falta: perfil completo, sem pergunta', pp([]) === 'O perfil está completo: não precisa perguntar mais nada sobre ele.');
checa('atualizar_lead', 'M1e', 'só UM item citado, nunca a lista', (() => { const t = pp(['valor', 'pagamento', 'prazo']);
  return t.includes('faixa de valor') && !t.includes('forma de pagamento') && !t.includes('para quando precisa'); })());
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
  $env, $json: lead, $: $de({ 'Chamado por outro workflow': { tipo, resumo } }) }).json;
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
checa('avisos', 'AV6', 'fase 7: destino do aviso = ADMIN_NUMBER canônico (o .env tem o admin SEM o 9)',
  aviso('quer_alerta').destino === ADMIN, aviso('quer_alerta').destino);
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

checa('humano direto', 'H5', 'fora do horário: acrescenta a frase calculada pela ferramenta',
  respDireta({ ok: true, imoveis_interesse: [], aviso_horario: 'Como agora estamos fora do horário de atendimento, a equipe te responde amanhã a partir das 8h.' })
    .output.endsWith('Nosso horário de atendimento é seg. a sex. 8h–18h, sáb. 8h–12h. Como agora estamos fora do horário de atendimento, a equipe te responde amanhã a partir das 8h.'));

// ------------------------------------------------------------ pedir_humano: fora do horário?
// Hora de Belém (UTC-3). 30/11/2026 = segunda-feira.
const belem = (d, h, mi = 0) => Date.UTC(2026, 10, d, h + 3, mi);    // novembro; d > 30 vira dezembro
const devolver = (ms, horario = $env.HORARIO_ATENDIMENTO) => rodar(code(pedir, 'Devolver'), {
  $env: { HORARIO_ATENDIMENTO: horario }, $now: { toMillis: () => ms },
  $: $de({ 'Ligar trava': { imoveis_interesse: ['FAKE-0001'] } }) })[0].json;
const HOR = [
  ['HR1', 'segunda 23:52 (caso da msg 12) → amanhã a partir das 8h', belem(30, 23, 52), undefined,
    r => r.fora_do_horario === true && r.aviso_horario === 'Como agora estamos fora do horário de atendimento, a equipe te responde amanhã a partir das 8h.' &&
         r.abre_as === '8h' && r.quando === 'amanhã' && r.mensagem.includes(r.aviso_horario) && r.ok === true],
  ['HR2', 'terça 10:00 → dentro do horário (nada a acrescentar)', belem(31, 10), undefined,
    r => r.fora_do_horario === false && !('aviso_horario' in r) && !/FORA/.test(r.mensagem)],
  ['HR3', 'sábado 13:00 → na segunda-feira a partir das 8h', belem(35, 13), undefined,
    r => r.quando === 'na segunda-feira' && /responde na segunda-feira a partir das 8h\.$/.test(r.aviso_horario)],
  ['HR4', 'sábado 07:00 → hoje a partir das 8h', belem(35, 7), undefined, r => r.quando === 'hoje' && r.abre_as === '8h'],
  ['HR5', 'sexta 18:00 em ponto já é fora → amanhã (sábado) 8h', belem(34, 18), undefined, r => r.quando === 'amanhã'],
  ['HR6', 'domingo 10:00 → amanhã 8h', belem(36, 10), undefined, r => r.quando === 'amanhã' && r.abre_as === '8h'],
  ['HR7', 'sábado 11:59 → dentro', belem(35, 11, 59), undefined, r => r.fora_do_horario === false],
  ['HR8', 'HORARIO vazio → não afirma nada', belem(30, 23), '', r => r.fora_do_horario === false && !r.aviso_horario],
  ['HR9', 'HORARIO fora do formato ("horário comercial") → não afirma nada', belem(30, 23), 'horário comercial',
    r => r.fora_do_horario === false && !r.aviso_horario],
  ['HR10', '"seg. a sex. 8h30–18h", segunda 23:00 → a partir das 8h30', belem(30, 23), 'seg. a sex. 8h30–18h',
    r => r.abre_as === '8h30' && r.aviso_horario.endsWith('amanhã a partir das 8h30.')],
  ['HR11', 'imóvel de interesse continua no retorno', belem(30, 23), undefined, r => r.imoveis_interesse[0] === 'FAKE-0001'],
];
for (const [caso, descricao, ms, horario, ok] of HOR) {
  const r = devolver(ms, horario);
  checa('horário', caso, descricao, ok(r), JSON.stringify(r));
}

// ------------------------------------------------------------ Resposta da IA: textos dos passos + horário
// Estrutura igual à gravada pelo n8n (execução 1120, msg 9, 1ª tentativa): o texto completo foi escrito
// no MESMO passo da chamada a atualizar_lead; o output final trouxe só o complemento.
const msgLog = content => [{ lc_serializable: true, content, tool_calls: [{}], type: 'ai' }];
const passo = (tool, content, observation = '[{"ok":true}]') => ({ action: { tool, toolInput: {}, log: '', messageLog: msgLog(content), toolCallId: 'x', type: 'tool_call' }, observation });
const respIA = (output, intermediateSteps) => rodar(code(main, 'Resposta da IA'), {
  $env: { LLM_MODEL: 'm' }, $json: { output, intermediateSteps }, $: () => ({ isExecuted: false }) }).json;
const COMPLETO = 'No momento não temos apartamentos disponíveis para alugar em Salinópolis.\n\nTambém dá para ver tudo no site: https://exemplo\n\nQuer que eu deixe seu perfil anotado?';
const CURTO = 'Se quiser ajustar a busca (outra cidade, outro tipo de imóvel ou faixa de valor), é só me dizer. 😊';
let ri = respIA(CURTO, [passo('buscar_imoveis', []), passo('atualizar_lead', COMPLETO + '\n')]);
checa('resposta IA', 'RI1', 'caso da msg 9: junta o texto do passo + o output final, na ordem',
  ri.output === COMPLETO + '\n\n' + CURTO && ri.tools.join(',') === 'buscar_imoveis,atualizar_lead,texto_dos_passos', JSON.stringify(ri));
ri = respIA(CURTO, [passo('buscar_imoveis', COMPLETO), passo('atualizar_lead', COMPLETO)]);
checa('resposta IA', 'RI2', 'duas ferramentas no mesmo passo (mesmo texto): entra uma vez só', ri.output === COMPLETO + '\n\n' + CURTO, ri.output);
ri = respIA(COMPLETO, [passo('atualizar_lead', COMPLETO)]);
checa('resposta IA', 'RI3', 'output final igual ao texto do passo: não duplica e não marca', ri.output === COMPLETO && !ri.tools.includes('texto_dos_passos'), ri.output);
ri = respIA(COMPLETO + '\n\nMais uma coisa.', [passo('atualizar_lead', COMPLETO)]);
checa('resposta IA', 'RI4', 'output final que contém o texto do passo: fica só o final', ri.output === COMPLETO + '\n\nMais uma coisa.', ri.output);
ri = respIA('Final.', [passo('ver_imovel', [{ type: 'thinking', thinking: 'pensando...' }, { type: 'text', text: 'Olha só:' }])]);
checa('resposta IA', 'RI5', 'content em partes: só as partes de texto entram', ri.output === 'Olha só:\n\nFinal.', ri.output);
ri = respIA('Resposta normal.', [passo('buscar_imoveis', [])]);
checa('resposta IA', 'RI6', 'caso comum (passo sem texto): nada muda', ri.output === 'Resposta normal.' && ri.tools.join(',') === 'buscar_imoveis');
ri = respIA('', []);
checa('resposta IA', 'RI7', 'sem texto nenhum: mensagem de desculpa + erro no log', /não consegui responder/.test(ri.output) && ri.erro === 'resposta vazia do modelo');
const OBS_FORA = JSON.stringify([{ ok: true, fora_do_horario: true, quando: 'amanhã', abre_as: '8h',
  aviso_horario: 'Como agora estamos fora do horário de atendimento, a equipe te responde amanhã a partir das 8h.', imoveis_interesse: [] }]);
const DESPEDIDA = 'Peço desculpas se não fui clara. Um corretor da nossa equipe vai continuar o atendimento por aqui com você.';
ri = respIA(DESPEDIDA, [passo('pedir_humano', [], OBS_FORA)]);
checa('resposta IA', 'RI8', 'caso da msg 12 (23:52): IA não disse quando → código acrescenta a frase',
  ri.output === DESPEDIDA + '\n\nComo agora estamos fora do horário de atendimento, a equipe te responde amanhã a partir das 8h.' &&
  ri.tools.includes('horario_pelo_codigo'), JSON.stringify(ri));
ri = respIA('Um corretor vai continuar por aqui. A equipe te responde amanhã a partir das 8h.', [passo('pedir_humano', [], OBS_FORA)]);
checa('resposta IA', 'RI9', 'IA já disse dia + hora: não repete', !ri.tools.includes('horario_pelo_codigo') && (ri.output.match(/8h/g) || []).length === 1, ri.output);
ri = respIA('Um corretor vai continuar. Nosso horário é seg. a sex. 8h–18h.', [passo('pedir_humano', [], OBS_FORA)]);
checa('resposta IA', 'RI10', 'citou só o horário geral (sem "amanhã"): acrescenta', ri.tools.includes('horario_pelo_codigo'), ri.output);
ri = respIA(DESPEDIDA, [passo('pedir_humano', [], '[{"ok":true,"fora_do_horario":false,"imoveis_interesse":[]}]')]);
checa('resposta IA', 'RI11', 'dentro do horário: nada acrescentado', ri.output === DESPEDIDA);
ri = respIA(DESPEDIDA, [passo('pedir_humano', [], '{"erro":"motivo inválido"}')]);
checa('resposta IA', 'RI12', 'pedir_humano com erro: nada acrescentado', ri.output === DESPEDIDA);

// ------------------------------------------------------------ v6: garantia do aviso na busca vazia
// v8: frase reescrita para o cliente (sem "perfil"; quem chama é a equipe, não a Clara).
const FRASE_AVISO = 'Se quiser, deixo anotado para a equipe te chamar quando aparecer algo assim.';
const VAZIA = '[{"total_encontrado":0,"resultados":[],"mensagem":"Nenhum imóvel..."}]';
const ACHOU = '[{"total_encontrado":1,"resultados":[{"codigo":"FAKE-0001"}],"mensagem":null}]';
const passoIn = (tool, observation, toolInput = {}) => ({ action: { tool, toolInput, log: '', messageLog: msgLog(''), toolCallId: 'x', type: 'tool_call' }, observation });
// decidir: objeto devolvido pelo "Decidir caminho"; 'ERRO' = a leitura lança exceção
const respAviso = (output, intermediateSteps, decidirJson) => rodar(code(main, 'Resposta da IA'), {
  $env: { LLM_MODEL: 'm' }, $json: { output, intermediateSteps },
  $: nome => {
    if (nome === 'Decidir caminho') {
      if (decidirJson === 'ERRO') throw new Error("Paired item data unavailable");
      return { item: { json: decidirJson } };
    }
    return { isExecuted: false };
  } }).json;
const SEM_AVISO = 'No momento não temos casa de praia para temporada. Veja tudo no site: https://exemplo';
// Lead novo de verdade: o "Decidir caminho" rodado com a linha que o INSERT devolve (quer_alerta DEFAULT false).
const decNovo = decidir('5591900000098', 'quero casa de praia para temporada', { quer_alerta: false });
const casosAviso = [
  ['AV1', '1ª mensagem de cliente novo, busca vazia, IA não ofereceu aviso → acrescenta',
    () => respAviso(SEM_AVISO, [passoIn('buscar_imoveis', VAZIA)], decNovo),
    r => r.output === SEM_AVISO + '\n\n' + FRASE_AVISO && r.tools.includes('aviso_pelo_codigo')],
  ['AV2', '"Decidir caminho" de lead novo devolve quer_alerta false', () => decNovo, r => r.quer_alerta === false],
  ['AV3', 'lead sem o campo (undefined) → trata como "não aceitou": acrescenta',
    () => respAviso(SEM_AVISO, [passoIn('buscar_imoveis', VAZIA)], { telefone: 'x' }), r => r.tools.includes('aviso_pelo_codigo')],
  ['AV4', 'quer_alerta null → acrescenta',
    () => respAviso(SEM_AVISO, [passoIn('buscar_imoveis', VAZIA)], { quer_alerta: null }), r => r.tools.includes('aviso_pelo_codigo')],
  ['AV5', 'leitura do "Decidir caminho" falha → não acrescenta',
    () => respAviso(SEM_AVISO, [passoIn('buscar_imoveis', VAZIA)], 'ERRO'), r => r.output === SEM_AVISO && !r.tools.includes('aviso_pelo_codigo')],
  ['AV6', 'quer_alerta true no lead → não acrescenta',
    () => respAviso(SEM_AVISO, [passoIn('buscar_imoveis', VAZIA)], { quer_alerta: true }), r => r.output === SEM_AVISO],
  ['AV7', 'aceitou neste turno (atualizar_lead quer_alerta=true ok) → não acrescenta',
    () => respAviso(SEM_AVISO, [passoIn('buscar_imoveis', VAZIA), passoIn('atualizar_lead', '[{"ok":true,"falta_saber":[]}]', { quer_alerta: true })], { quer_alerta: false }),
    r => r.output === SEM_AVISO],
  ['AV8', 'atualizar_lead com quer_alerta=true que deu ERRO → ainda acrescenta',
    () => respAviso(SEM_AVISO, [passoIn('buscar_imoveis', VAZIA), passoIn('atualizar_lead', '[{"erro":"x"}]', { quer_alerta: true })], { quer_alerta: false }),
    r => r.tools.includes('aviso_pelo_codigo')],
  ['AV9', 'IA já ofereceu ("AVISE", maiúsculas) → não duplica',
    () => respAviso(SEM_AVISO + ' Quer que eu te AVISE se surgir?', [passoIn('buscar_imoveis', VAZIA)], { quer_alerta: false }),
    r => !r.tools.includes('aviso_pelo_codigo') && !r.output.includes(FRASE_AVISO)],
  ['AV10', 'busca achou algo → não acrescenta',
    () => respAviso('Tenho a FAKE-0001.', [passoIn('buscar_imoveis', ACHOU)], { quer_alerta: false }), r => r.output === 'Tenho a FAKE-0001.'],
  ['AV11', 'duas buscas no turno, uma vazia e outra com resultado → não acrescenta',
    () => respAviso('Tenho a FAKE-0001.', [passoIn('buscar_imoveis', VAZIA), passoIn('buscar_imoveis', ACHOU)], { quer_alerta: false }),
    r => !r.tools.includes('aviso_pelo_codigo')],
  ['AV12', 'busca com erro (não é vazia) → não acrescenta',
    () => respAviso('Instável.', [passoIn('buscar_imoveis', '[{"erro":"finalidade inválida"}]')], { quer_alerta: false }), r => r.output === 'Instável.'],
  ['AV13', 'sem busca no turno → não acrescenta',
    () => respAviso('Oi!', [], { quer_alerta: false }), r => r.output === 'Oi!'],
  ['AV14', 'rodar a garantia sobre o próprio resultado não duplica (v8: frase reconhecida por "anot"/"te chamar")',
    () => { const r1 = respAviso(SEM_AVISO, [passoIn('buscar_imoveis', VAZIA)], { quer_alerta: false });
            return respAviso(r1.output, [passoIn('buscar_imoveis', VAZIA)], { quer_alerta: false }); },
    r => r.output.split(FRASE_AVISO).length === 2 && !r.tools.includes('aviso_pelo_codigo')],
];
for (const [caso, desc, fn, ok] of casosAviso) { const r = fn(); checa('aviso v6', caso, desc, ok(r), JSON.stringify(r).slice(0, 200)); }

// ------------------------------------------------------------ v7: "já ofereceu" sem a palavra "aviso"
// Texto EXATO da IA na msg 3 do reteste do v6 (interacoes.id 106, sem a frase que a garantia acrescentou).
const MSG3_V6 = [
  'Não temos apartamento para alugar em Salinópolis no momento. O catálogo não tem imóveis com esse perfil agora.',
  '',
  'Você pode conferir todas as opções no site: https://imobiliaria.selucia.workers.dev',
  '',
  'Se quiser, posso anotar seu perfil para a equipe te chamar quando surgir algo parecido em Salinópolis (ou na região). Só me diz: *para quando você pensa em se mudar?* (ex.: "até 3 meses", "imediato", "sem pressa").',
].join('\n');
const BASE_VAZIA = 'Não temos esse perfil agora. Veja o site: https://exemplo.';
const casosOferta7 = [
  ['AO1', 'texto exato da msg 3 do reteste do v6 ("anotar", "te chamar", "quando surgir") → não duplica', MSG3_V6],
  ['AO2', '"anot": "Quer que eu deixe anotado?"', BASE_VAZIA + ' Quer que eu deixe anotado?'],
  ['AO3', '"te chamar": "a equipe pode te chamar depois"', BASE_VAZIA + ' Se preferir, a equipe pode te chamar depois.'],
  ['AO4', '"te chama": "a gente te chama"', BASE_VAZIA + ' Se surgir, a gente te chama.'],
  ['AO5', '"quando surgir": "Posso guardar seu contato para quando surgir algo?"', BASE_VAZIA + ' Posso guardar seu contato para quando surgir algo?'],
  ['AO6', '"quando aparecer" com acento/maiúsculas: "QUANDO APARECER"', BASE_VAZIA + ' Falo com você QUANDO APARECER.'],
  // v8: a frase da própria garantia e o exemplo do prompt v8 também contam como oferta (não duplica)
  ['AO8', 'frase nova da garantia (v8) já no texto → não duplica', BASE_VAZIA + '\n\n' + FRASE_AVISO],
  ['AO9', 'exemplo do prompt v8: "Quer que eu deixe anotado para a equipe te chamar..."', BASE_VAZIA + ' Quer que eu deixe anotado para a equipe te chamar quando aparecer algo assim?'],
];
for (const [caso, desc, texto] of casosOferta7) {
  const r = respAviso(texto, [passoIn('buscar_imoveis', VAZIA)], { quer_alerta: false });
  checa('aviso v7', caso, desc, r.output === texto && !r.tools.includes('aviso_pelo_codigo'), JSON.stringify(r).slice(0, 200));
}
{
  const r = respAviso(BASE_VAZIA, [passoIn('buscar_imoveis', VAZIA)], { quer_alerta: false });
  checa('aviso v7', 'AO7', 'sem nenhum desses trechos → ainda acrescenta', r.tools.includes('aviso_pelo_codigo') && r.output.endsWith(FRASE_AVISO), r.output);
}

// ------------------------------------------------------------ v7: limpeza de restos de markup
// Texto EXATO da msg 1 do reteste do v6 (interacoes.id 104): "\begin{corto}" numa linha sozinha.
const MSG1_ANTES = 'Oi! Sou a Clara, assistente virtual da Terra Firme. Vamos encontrar casas em Bragança com até 200 mil pelo Minha Casa Minha Vida.';
const MSG1_DEPOIS = [
  'Encontrei uma casa que combina com o que você pediu:',
  '',
  '*FAKE-0001* – Casa de 3 quartos com quintal, no Centro de Bragança',
  'Preço: R$ 185.000',
  'Aceita financiamento MCMV: sim',
  '🔗 https://imobiliaria.selucia.workers.dev/imoveis/FAKE-0001',
  '',
  'Essa é a única disponível agora com essas características.',
].join('\n');
const MSG1_V6 = MSG1_ANTES + '\n\n\n\\begin{corto}\n\n' + MSG1_DEPOIS;
const casosLimpeza = [
  ['LM1', 'msg 1 do reteste do v6: sai a linha "\\begin{corto}" e sobra 1 linha vazia só',
    () => respIA(MSG1_V6, []),
    r => r.output === MSG1_ANTES + '\n\n' + MSG1_DEPOIS && r.tools.includes('limpeza_pelo_codigo')],
  ['LM2', 'o resto veio do texto do passo (messageLog do buscar_imoveis), como no reteste',
    () => respIA(MSG1_DEPOIS, [passo('buscar_imoveis', MSG1_ANTES + '\n\n\n\\begin{corto}')]),
    r => r.output === MSG1_ANTES + '\n\n' + MSG1_DEPOIS && r.tools.includes('limpeza_pelo_codigo') && r.tools.includes('texto_dos_passos')],
  ['LM3', '"\\end{...}" e espaços em volta também saem',
    () => respIA('Linha 1.\n  \\end{corto}  \nLinha 2.', []),
    r => r.output === 'Linha 1.\nLinha 2.' && r.tools.includes('limpeza_pelo_codigo')],
  ['LM4', 'resto de markup como ÚLTIMA linha: sai sem deixar linha vazia no fim',
    () => respIA('Tudo certo!\n\n\\end{corto}', []),
    r => r.output === 'Tudo certo!' && r.tools.includes('limpeza_pelo_codigo')],
  ['LM5', 'markup no meio de uma frase NÃO é mexido (e não marca)',
    () => respIA('O comando \\begin{x} aparece aqui.', []),
    r => r.output === 'O comando \\begin{x} aparece aqui.' && !r.tools.includes('limpeza_pelo_codigo')],
  ['LM6', 'texto normal: nada muda e não marca',
    () => respIA('Resposta normal.\n\nOutra linha.', []),
    r => r.output === 'Resposta normal.\n\nOutra linha.' && !r.tools.includes('limpeza_pelo_codigo')],
  ['LM7', 'só resto de markup: vira resposta vazia → mensagem de desculpa + erro no log',
    () => respIA('\\begin{corto}', []),
    r => /não consegui responder/.test(r.output) && r.erro === 'resposta vazia do modelo'],
];
for (const [caso, desc, fn, ok] of casosLimpeza) { const r = fn(); checa('limpeza v7', caso, desc, ok(r), JSON.stringify(r).slice(0, 300)); }

// ------------------------------------------------------------ v8: garantia do link na busca vazia
const SITE = 'https://imobiliaria.selucia.workers.dev';
const FRASE_LINK = 'Você pode ver todas as opções no site: ' + SITE;
const respLink = (output, intermediateSteps, decidirJson = { quer_alerta: false }, env = { LLM_MODEL: 'm', SITE_URL: SITE }) =>
  rodar(code(main, 'Resposta da IA'), {
    $env: env, $json: { output, intermediateSteps },
    $: nome => (nome === 'Decidir caminho' ? { item: { json: decidirJson } } : { isExecuted: false }) }).json;
// Texto EXATO da msg 4 do reteste do v7 (interacoes.id 121): sem o link, com espaços no fim das
// linhas e o hífen U+2011 em "chamá‑la". Já ofereceu o aviso ("anotado").
const MSG4_V7 = 'Oi! Sou a Clara, assistente virtual da Terra Firme 👋  \n\nNão temos apartamento para alugar em Salinópolis no momento.  \nMas temos um apartamento disponível para alugar em *Belém*.  \n\nSe quiser, posso deixar seu perfil anotado para a equipe chamá‑la quando surgir algo parecido (em Salinópolis ou Belém). Quer deixar?';
const casosLink = [
  ['LK1', 'busca vazia sem o link → acrescenta a frase com o SITE_URL',
    () => respLink('Não temos esse perfil agora. Quer que eu deixe anotado?', [passoIn('buscar_imoveis', VAZIA)]),
    r => r.output === 'Não temos esse perfil agora. Quer que eu deixe anotado?\n\n' + FRASE_LINK && r.tools.includes('link_pelo_codigo')],
  ['LK2', 'busca vazia que já tem o link → não mexe',
    () => respLink(`Não temos agora. Veja no site: ${SITE} . Quer que eu deixe anotado?`, [passoIn('buscar_imoveis', VAZIA)]),
    r => r.output === `Não temos agora. Veja no site: ${SITE} . Quer que eu deixe anotado?` && !r.tools.includes('link_pelo_codigo')],
  ['LK3', 'busca achou algo → não mexe',
    () => respLink('Tenho a FAKE-0001.', [passoIn('buscar_imoveis', ACHOU)]),
    r => r.output === 'Tenho a FAKE-0001.' && !r.tools.includes('link_pelo_codigo')],
  ['LK4', 'texto EXATO da msg 4 do reteste do v7 → acrescenta o link e NÃO duplica o aviso',
    () => respLink(MSG4_V7, [passoIn('buscar_imoveis', VAZIA)]),
    r => r.output === MSG4_V7 + '\n\n' + FRASE_LINK && r.tools.includes('link_pelo_codigo') && !r.tools.includes('aviso_pelo_codigo')],
  ['LK5', 'falta o link E o aviso → link antes, aviso depois (aviso fica por último)',
    () => respLink('Não temos esse perfil agora.', [passoIn('buscar_imoveis', VAZIA)]),
    r => r.output === 'Não temos esse perfil agora.\n\n' + FRASE_LINK + '\n\n' + FRASE_AVISO &&
         r.tools.indexOf('link_pelo_codigo') < r.tools.indexOf('aviso_pelo_codigo')],
  ['LK6', 'SITE_URL com barra no fim: aceita o link sem a barra e não duplica',
    () => respLink(`Veja no site: ${SITE} — quer que eu deixe anotado?`, [passoIn('buscar_imoveis', VAZIA)], { quer_alerta: false }, { LLM_MODEL: 'm', SITE_URL: SITE + '/' }),
    r => !r.tools.includes('link_pelo_codigo')],
  ['LK7', 'SITE_URL vazio: não inventa link',
    () => respLink('Não temos agora. Quer que eu deixe anotado?', [passoIn('buscar_imoveis', VAZIA)], { quer_alerta: false }, { LLM_MODEL: 'm', SITE_URL: '' }),
    r => r.output === 'Não temos agora. Quer que eu deixe anotado?' && !r.tools.includes('link_pelo_codigo')],
  ['LK8', 'busca com erro (não é vazia) → não mexe',
    () => respLink('Instável.', [passoIn('buscar_imoveis', '[{"erro":"finalidade inválida"}]')]),
    r => r.output === 'Instável.'],
];
for (const [caso, desc, fn, ok] of casosLink) { const r = fn(); checa('link v8', caso, desc, ok(r), JSON.stringify(r).slice(0, 300)); }

// ------------------------------------------------------------ v9: exemplo depois de pergunta + apresentação
// Textos EXATOS do reteste do v8 (interacoes 133, 134 e 137; to_json do banco).
const MSG1_V8 = 'Que ótimo! Para começar, qual é a faixa de valor que você tem em mente para a casa? (ex.: "até R$ 300 mil" ou "entre R$ 200 e R$ 400 mil")';
const MSG2_V8 = 'E para quando você precisa? (ex.: "até o fim do ano", "em breve", "ainda está estudando")';
const MSG4_V8 = 'No momento não temos apartamento para alugar em Salinópolis. Você pode conferir todas as opções no site: https://imobiliaria.selucia.workers.dev. Também temos um apartamento para alugar em Belém, se quiser ampliar a busca.  \n\nQuer que eu deixe anotado para a equipe te chamar quando aparecer algo assim em Salinópolis?';
const APRES = 'Oi! Sou a Clara, assistente virtual da Terra Firme.';
const ENV9 = { LLM_MODEL: 'm', SITE_URL: SITE, ASSISTENTE_NOME: 'Clara' };
// primeira: valor de primeira_resposta no "Decidir caminho"; 'ERRO' = a leitura falha
const resp9 = (output, primeira, passos = [], env = ENV9) => rodar(code(main, 'Resposta da IA'), {
  $env: env, $json: { output, intermediateSteps: passos },
  $: nome => {
    if (nome === 'Decidir caminho') {
      if (primeira === 'ERRO') throw new Error('Paired item data unavailable');
      return { item: { json: { quer_alerta: false, primeira_resposta: primeira } } };
    }
    return { isExecuted: false };
  } }).json;
const casosV9 = [
  // exemplo depois de pergunta
  ['EX1', 'texto exato da msg 1: sai o "(ex.: ...)" depois da pergunta (2ª resposta, sem apresentação)',
    () => resp9(MSG1_V8, false),
    r => r.output === 'Que ótimo! Para começar, qual é a faixa de valor que você tem em mente para a casa?' && r.tools.includes('exemplo_removido_pelo_codigo')],
  ['EX2', 'texto exato da msg 2: sai o "(ex.: ...)" com 3 exemplos',
    () => resp9(MSG2_V8, false),
    r => r.output === 'E para quando você precisa?' && r.tools.includes('exemplo_removido_pelo_codigo')],
  ['EX3', '"(por exemplo ...)" e "(exemplo: ...)" depois de "?" também saem, e o texto seguinte fica',
    () => resp9('Qual cidade? (por exemplo, Belém)\n\nE o tipo? (exemplo: casa). Te ajudo já.', false),
    r => r.output === 'Qual cidade?\n\nE o tipo? Te ajudo já.'],
  ['EX4', '"(ex.:" no meio de frase que não é pergunta → não mexe',
    () => resp9('Aceita várias formas (ex.: MCMV e financiamento). Quer ver?', false),
    r => r.output === 'Aceita várias formas (ex.: MCMV e financiamento). Quer ver?' && !r.tools.includes('exemplo_removido_pelo_codigo')],
  ['EX5', 'parêntese que não é exemplo, depois de pergunta → não mexe',
    () => resp9('Quer ver a casa? (fica no Centro de Bragança)', false),
    r => r.output === 'Quer ver a casa? (fica no Centro de Bragança)' && !r.tools.includes('exemplo_removido_pelo_codigo')],
  ['EX6', 'palavra que começa com "ex" não é exemplo: "(extra: ...)" fica',
    () => resp9('Tem vaga? (extra: garagem coberta)', false), r => r.output === 'Tem vaga? (extra: garagem coberta)'],
  // apresentação
  ['AP1', '1ª resposta sem o nome → acrescenta a apresentação no início',
    () => resp9('Tenho uma casa em Bragança.', true),
    r => r.output === APRES + ' Tenho uma casa em Bragança.' && r.tools.includes('apresentacao_pelo_codigo')],
  ['AP2', '1ª resposta que já tem o nome → não mexe',
    () => resp9('Olá! Aqui é a Clara, da Terra Firme. Tenho uma casa.', true),
    r => r.output === 'Olá! Aqui é a Clara, da Terra Firme. Tenho uma casa.' && !r.tools.includes('apresentacao_pelo_codigo')],
  ['AP3', 'começa com "Oi!" → troca só a saudação (sem "Oi! ... Oi!")',
    () => resp9('Oi! Tudo bem? Tenho uma casa em Bragança.', true),
    r => r.output === APRES + ' Tudo bem? Tenho uma casa em Bragança.' && (r.output.match(/\bOi\b/g) || []).length === 1],
  ['AP4', '"Olá," vira "Oi!" (e a frase seguinte ganha maiúscula); "Bom dia!", "Boa tarde!" e "Boa noite!" são mantidos',
    () => [resp9('Olá, tudo bem? Posso ajudar.', true).output, resp9('Bom dia! Posso ajudar.', true).output,
           resp9('Boa tarde! Posso ajudar.', true).output, resp9('boa noite, posso ajudar.', true).output],
    r => r[0] === APRES + ' Tudo bem? Posso ajudar.' &&
         r[1] === 'Bom dia! Sou a Clara, assistente virtual da Terra Firme. Posso ajudar.' &&
         r[2] === 'Boa tarde! Sou a Clara, assistente virtual da Terra Firme. Posso ajudar.' &&
         r[3] === 'Boa noite! Sou a Clara, assistente virtual da Terra Firme. Posso ajudar.'],
  ['AP4b', 'saudação com vocativo mantida: "Bom dia, Maria!" → "Bom dia, Maria! Sou a Clara, ..."',
    () => resp9('Bom dia, Maria! Tenho uma casa.', true),
    r => r.output === 'Bom dia, Maria! Sou a Clara, assistente virtual da Terra Firme. Tenho uma casa.'],
  ['AP5', 'vocativo mantido: "Oi, Maria!" → "Oi, Maria! Sou a Clara, ..."',
    () => resp9('Oi, Maria! Tenho uma casa.', true),
    r => r.output === 'Oi, Maria! Sou a Clara, assistente virtual da Terra Firme. Tenho uma casa.'],
  ['AP6', '2ª resposta (primeira_resposta = false) → não mexe',
    () => resp9('Tenho uma casa em Bragança.', false), r => r.output === 'Tenho uma casa em Bragança.' && !r.tools.includes('apresentacao_pelo_codigo')],
  ['AP7', 'leitura do "Decidir caminho" falha → não mexe',
    () => resp9('Tenho uma casa em Bragança.', 'ERRO'), r => r.output === 'Tenho uma casa em Bragança.'],
  ['AP8', 'texto que começa com cartão vai num parágrafo separado',
    () => resp9('*FAKE-0001* – Casa em Bragança', true), r => r.output === APRES + '\n\n*FAKE-0001* – Casa em Bragança'],
  ['AP9', 'ASSISTENTE_NOME de outra assistente vale (e vazio cai em "Clara")',
    () => [resp9('Posso ajudar.', true, [], { LLM_MODEL: 'm', ASSISTENTE_NOME: 'Lia' }).output, resp9('Posso ajudar.', true, [], { LLM_MODEL: 'm' }).output],
    r => r[0] === 'Oi! Sou a Lia, assistente virtual da Terra Firme. Posso ajudar.' && r[1] === APRES + ' Posso ajudar.'],
  ['AP10', 'texto exato da msg 1 como 1ª resposta: tira o exemplo E apresenta',
    () => resp9(MSG1_V8, true),
    r => r.output === APRES + ' Que ótimo! Para começar, qual é a faixa de valor que você tem em mente para a casa?' &&
         r.tools.includes('apresentacao_pelo_codigo') && r.tools.includes('exemplo_removido_pelo_codigo')],
  ['AP11', 'texto exato da msg 4 como 1ª resposta (busca vazia): apresenta, sem link nem aviso a mais',
    () => resp9(MSG4_V8, true, [passoIn('buscar_imoveis', VAZIA)]),
    r => r.output === APRES + ' ' + MSG4_V8 && r.tools.includes('apresentacao_pelo_codigo') &&
         !r.tools.includes('link_pelo_codigo') && !r.tools.includes('aviso_pelo_codigo')],
  // de onde vem o sinal
  ['DP1', '"Decidir caminho": banco diz que a IA nunca respondeu → primeira_resposta true',
    () => decidir('5591900000098', 'oi', { ia_ja_respondeu: false }), r => r.primeira_resposta === true],
  ['DP2', '"Decidir caminho": a IA já respondeu → false',
    () => decidir('5591900000098', 'oi', { ia_ja_respondeu: true }), r => r.primeira_resposta === false],
  ['DP3', '"Decidir caminho": sem o dado (coluna ausente) → false (não apresenta)',
    () => decidir('5591900000098', 'oi'), r => r.primeira_resposta === false],
  ['DP4', '"Carregar lead" calcula ia_ja_respondeu só com respostas da IA (modelo preenchido e sem erro)',
    () => main.nodes.find(x => x.name === 'Carregar lead').parameters.query,
    q => /EXISTS \(SELECT 1 FROM interacoes i\s+WHERE i\.telefone = \$1 AND i\.modelo IS NOT NULL AND i\.erro IS NULL\) AS ia_ja_respondeu/.test(q)],
];
for (const [caso, desc, fn, ok] of casosV9) { const r = fn(); checa('v9', caso, desc, ok(r), JSON.stringify(r).slice(0, 300)); }

// ------------------------------------------------------------ pós-v9: garantia do link do imóvel
// Texto EXATO da msg 1 do reteste do v9 (interacoes.id 159, sessão teste-82c13…): cartão sem link,
// código com o hífen U+2011 ("FAKE‑0001") e espaços no fim das linhas.
const MSG1_V9 = 'Oi! Sou a Clara, assistente virtual da Terra Firme. Showo que temos uma casa em Bragança que pode ser do seu interesse:\n\n*FAKE‑0001* – Casa de 3 quartos com quintal, localizada no Centro de Bragança.  \nPreço: *R$ 185.000*  \nÁrea útil: 90 m²  \nAceita financiamento e está elegível ao Minha Casa Minha Vida.\n\nQuer continuar vendo mais opções ou tem alguma faixa de valor em mente?';
const URL1 = SITE + '/imoveis/FAKE-0001', URL2 = SITE + '/imoveis/FAKE-0002';
const BUSCA_1 = JSON.stringify([{ total_encontrado: 1, resultados: [{ codigo: 'FAKE-0001', preco_formatado: 'R$ 185.000', url: URL1 }], mensagem: null }]);
const BUSCA_2 = JSON.stringify([{ total_encontrado: 2, resultados: [{ codigo: 'FAKE-0001', url: URL1 }, { codigo: 'FAKE-0002', url: URL2 }], mensagem: null }]);
const VER_1 = JSON.stringify([{ fonte: 'site', imovel: { codigo: 'FAKE-0001', status: 'disponivel', url: URL1 }, aviso: null }]);
const respLI = (output, passos) => respLink(output, passos, { quer_alerta: false, primeira_resposta: false });
const casosLI = [
  ['LI1', 'texto exato da msg 1 (id 159): "Ver no site: <url>" na última linha do cartão',
    () => respLI(MSG1_V9, [passoIn('buscar_imoveis', BUSCA_1), passoIn('atualizar_lead', '[{"ok":true,"falta_saber":[]}]')]),
    r => r.output === MSG1_V9.replace('Minha Casa Minha Vida.\n\n', 'Minha Casa Minha Vida.  \nVer no site: ' + URL1 + '\n\n') &&
         r.tools.includes('link_imovel_pelo_codigo')],
  ['LI2', 'cartão que já tem a url → não mexe',
    () => respLI('*FAKE-0001* – Casa\nPreço: R$ 185.000\nVer no site: ' + URL1, [passoIn('buscar_imoveis', BUSCA_1)]),
    r => r.output === '*FAKE-0001* – Casa\nPreço: R$ 185.000\nVer no site: ' + URL1 && !r.tools.includes('link_imovel_pelo_codigo')],
  ['LI3', 'cartão vindo de ver_imovel sem a url → acrescenta',
    () => respLI('*FAKE-0001* – Casa no Centro\nPreço: R$ 185.000\n\nQuer visitar?', [passoIn('ver_imovel', VER_1)]),
    r => r.output === '*FAKE-0001* – Casa no Centro\nPreço: R$ 185.000  \nVer no site: ' + URL1 + '\n\nQuer visitar?'],
  ['LI4', 'só menção, sem preço (resposta de disponibilidade) → não mexe',
    () => respLI('Sim, a *FAKE‑0001* continua disponível!  \n\nQuer que eu chame um corretor?', [passoIn('ver_imovel', VER_1)]),
    r => r.output === 'Sim, a *FAKE‑0001* continua disponível!  \n\nQuer que eu chame um corretor?' && !r.tools.includes('link_imovel_pelo_codigo')],
  ['LI5', 'dois cartões em parágrafos separados → cada um ganha o seu link',
    () => respLI('*FAKE-0001* – Casa\nR$ 185.000\n\n*FAKE-0002* – Apartamento\nR$ 1.500/mês', [passoIn('buscar_imoveis', BUSCA_2)]),
    r => r.output === '*FAKE-0001* – Casa\nR$ 185.000  \nVer no site: ' + URL1 + '\n\n*FAKE-0002* – Apartamento\nR$ 1.500/mês  \nVer no site: ' + URL2],
  ['LI6', 'dois imóveis no MESMO parágrafo (não dá para achar o bloco com segurança) → no fim, com o código',
    () => respLI('1. *FAKE-0001* – Casa, R$ 185.000\n2. *FAKE-0002* – Apto, R$ 1.500/mês\n\nQual te interessa?', [passoIn('buscar_imoveis', BUSCA_2)]),
    r => r.output === '1. *FAKE-0001* – Casa, R$ 185.000\n2. *FAKE-0002* – Apto, R$ 1.500/mês\n\nQual te interessa?\n\nVer no site (FAKE-0001): ' + URL1 + '  \nVer no site (FAKE-0002): ' + URL2],
  ['LI7', 'código que NÃO veio de ferramenta neste turno → não mexe',
    () => respLI('*FAKE-0001* – Casa\nR$ 185.000', [passoIn('atualizar_lead', '[{"ok":true,"falta_saber":[]}]')]),
    r => r.output === '*FAKE-0001* – Casa\nR$ 185.000'],
  ['LI8', 'busca com erro → não mexe',
    () => respLI('*FAKE-0001* – Casa\nR$ 185.000', [passoIn('buscar_imoveis', '[{"erro":"x"}]')]),
    r => r.output === '*FAKE-0001* – Casa\nR$ 185.000'],
  ['LI9', 'imóvel que veio da busca mas não foi citado → não mexe',
    () => respLI('*FAKE-0001* – Casa\nR$ 185.000\nVer no site: ' + URL1, [passoIn('buscar_imoveis', BUSCA_2)]),
    r => r.output === '*FAKE-0001* – Casa\nR$ 185.000\nVer no site: ' + URL1],
];
for (const [caso, desc, fn, ok] of casosLI) { const r = fn(); checa('link imóvel', caso, desc, ok(r), JSON.stringify(r).slice(0, 400)); }

// ------------------------------------------------------------ ligação das peças
const c = main.connections;
const destinos = (no, i = 0) => (c[no]?.main?.[i] ?? []).map(x => x.node);
const ferr = n => main.nodes.find(x => x.name === n);
checa('fluxo', 'G1', 'Preparar entrada → Carregar lead → Decidir caminho', destinos('Preparar entrada')[0] === 'Carregar lead' && destinos('Carregar lead')[0] === 'Decidir caminho');
checa('fluxo', 'G2', 'ordem: comando → trava → pedido explícito → É texto? (IA)',
  destinos('É comando?', 1)[0] === 'Humano ativo?' && destinos('Humano ativo?', 1)[0] === 'Pedido explícito de pessoa?' &&
  destinos('Pedido explícito de pessoa?', 1)[0] === 'É texto?' && destinos('É texto?', 0)[0] === 'Agente Terra Firme');
checa('fluxo', 'G3', 'ramo "trava venceu" fica ACIMA (roda antes, a Saída continua sendo o último nó)',
  ferr('Trava venceu?').position[1] < ferr('É comando?').position[1]);
const ligadasAoAgente = Object.entries(c).filter(([, v]) => v.ai_tool).map(([k]) => k).sort();
checa('fluxo', 'G4', 'agente tem as 4 ferramentas', JSON.stringify(ligadasAoAgente) === '["atualizar_lead","buscar_imoveis","pedir_humano","ver_imovel"]', JSON.stringify(ligadasAoAgente));
for (const t of ['atualizar_lead', 'pedir_humano']) {
  const v = ferr(t).parameters.workflowInputs.value;
  checa('fluxo', `G5-${t}`, `${t}: telefone vem do fluxo, NÃO da IA`, v.telefone === '={{ $json.telefone }}' && !/fromAI/.test(v.telefone));
}
const semEnvio = [main, atualizar, pedir, notificar].every(w => !w.nodes.some(n => /evolution|httpRequest/i.test(n.type)));
checa('fluxo', 'G6', 'nenhum workflow tem nó de envio (Evolution/HTTP)', semEnvio);
const descCampo = (no, campo) => (ferr(no).parameters.workflowInputs.value[campo].match(/\$fromAI\('[^']+', `([^`]*)`/) || [])[1] || '';
checa('fluxo', 'G8', 'v7: prazo do atualizar_lead só com códigos internos (sem "sem pressa"/"agora, urgente")',
  descCampo('atualizar_lead', 'prazo').startsWith('Código interno, nunca mostre ao cliente:') && !/sem pressa|urgente|até 3/.test(descCampo('atualizar_lead', 'prazo')), descCampo('atualizar_lead', 'prazo'));
checa('fluxo', 'G9', 'v7: descrição do atualizar_lead sem "cadastro"', !/cadastro/i.test(ferr('atualizar_lead').parameters.description));
checa('fluxo', 'G10', 'v7: ver_imovel também para "ainda está disponível?"', ferr('ver_imovel').parameters.description.includes('ou perguntar se ele ainda está disponível'));
// Pós-v9: campos opcionais com padrão (4º parâmetro do $fromAI). Reteste do v9, msg 2:
// "Required -> valor_min, Required -> imovel_interesse" fez o modelo repetir a chamada inteira.
// null = obrigatório (sem 4º parâmetro). Cada campo é conferido pelo texto (o que o n8n lê para
// montar o esquema) e executando a expressão com um $fromAI que simula o campo omitido.
const CAMPOS_ESPERADOS = {
  buscar_imoveis: { finalidade: '', tipo: '', cidade: '', preco_max: 0, quartos_min: 0, financiamento: '' },
  atualizar_lead: { finalidade: '', tipo_imovel: '', regiao: '', valor_min: 0, valor_max: 0, financiamento: '',
                    prazo: '', imovel_interesse: '', quer_alerta: false },
  ver_imovel: { codigo: null },
  pedir_humano: { motivo: null, resumo: null },
};
const FROMAI = /^=\{\{ \$fromAI\('(\w+)', `[^`]*`, '(string|number|boolean)'(?:, ('[^']*'|-?\d+|true|false))?\) \}\}$/;
for (const [tool, campos] of Object.entries(CAMPOS_ESPERADOS)) {
  const valores = ferr(tool).parameters.workflowInputs.value;
  for (const [campo, esperado] of Object.entries(campos)) {
    const expr = valores[campo];
    const m = FROMAI.exec(expr || '');
    let ok = !!m && m[1] === campo;
    let omitido;
    if (ok) {
      const tipo = m[2];
      omitido = new Function('$fromAI', 'return ' + expr.slice(4, -3))((k, d, t, padrao) => padrao);
      ok = esperado === null
        ? m[3] === undefined && omitido === undefined
        : m[3] !== undefined && omitido === esperado && typeof omitido === tipo;
    }
    checa('ferramentas', `CF ${tool}.${campo}`, esperado === null ? 'obrigatório (sem padrão)' : `opcional, padrão ${JSON.stringify(esperado)}`,
      ok, `${expr} → ${JSON.stringify(omitido)}`);
  }
  // nenhum campo da IA fora da lista (o telefone é fixo, preenchido pelo fluxo)
  const daIA = Object.entries(valores).filter(([, v]) => String(v).includes('$fromAI')).map(([k]) => k).sort();
  checa('ferramentas', `CF ${tool}`, 'todos os campos da IA conferidos', JSON.stringify(daIA) === JSON.stringify(Object.keys(campos).sort()), daIA.join());
}
checa('fluxo', 'G12', '13/12: atualizar_lead fala de proximo_passo (mostrar antes de perguntar), sem "o que falta saber"', (() => {
  const d = ferr('atualizar_lead').parameters.description;
  return d.includes('Devolve ok e proximo_passo (siga essa orientação: mostrar imóveis vem antes de perguntar)') &&
    !/falta saber|cadastro|perfil anotado|cham[aá]-la/.test(d);
})());
checa('fluxo', 'G11', 'v8: quer_alerta sem "chamá-la" e sem "perfil anotado" (a IA copiava)', (() => {
  const d = descCampo('atualizar_lead', 'quer_alerta');
  return d.includes('deixar anotado para a equipe chamar quando surgir algo') && !/cham[aá]-la|perfil anotado/.test(d);
})());
checa('fluxo', 'G7', 'nada publicado no JSON (active = false)', [main, atualizar, pedir, notificar].every(w => w.active === false));

console.table(resultados);
console.log(`TOTAL: ${resultados.length - falhas}/${resultados.length} passaram`);
process.exit(falhas ? 1 : 0);
