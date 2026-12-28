"""Gera os JSONs dos workflows do n8n em n8n/workflows/ (fonte da importação).

Uso (na raiz do repo):  python n8n/gerar_workflows.py
Edite AQUI, não nos JSONs: os JSONs são gerados a partir deste arquivo.
O prompt do agente vem de prompts/sistema-v9.1.md (ver PROMPT_VERSAO).
"""
import json, os, uuid

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(RAIZ, "n8n", "workflows")
os.makedirs(OUT, exist_ok=True)

CRED_PG = {"postgres": {"id": "TFpgAgente000001", "name": "Postgres Agente"}}
CRED_OR = {"openRouterApi": {"id": "TFopenRouter0001", "name": "OpenRouter Agente"}}
# Senha que a Evolution manda em toda chamada do webhook (cabeçalho). O valor fica no .env
# (WEBHOOK_SENHA) e na credencial do n8n, nunca aqui.
CRED_SENHA = {"httpHeaderAuth": {"id": "TFwebhookSenha01", "name": "Senha do webhook (porteiro)"}}
# Fase 7, etapa 3: chave da Evolution para ENVIAR (cabeçalho "apikey"). Valor = EVOLUTION_API_KEY do .env,
# só na credencial do n8n. Usada por UM nó, no workflow "TF | enviar da fila".
CRED_EVO_ENVIO = {"httpHeaderAuth": {"id": "TFevolutionEnv01", "name": "Evolution API (envio)"}}
WF_MAIN = "TFagenteV1Principal"
NOME_MAIN = "Agente Terra Firme - v1"
WF_PORTEIRO = "TFporteiroWhatsapp"   # fase 7: única porta de entrada do WhatsApp
NOME_PORTEIRO = "TF | porteiro WhatsApp"
WF_TOOL = "TFtoolBuscarImoveis"
WF_VER = "TFtoolVerImovel"
WF_TOOLTEST = "TFtestesBuscaImoveis"
WF_TESTECAT = "TFtestesCatalogo"
# fase 5
WF_ATUALIZAR = "TFtoolAtualizarLead"
WF_PEDIR = "TFtoolPedirHumano"
WF_NOTIFICAR = "TFnotificarAdmin"
WF_TESTES5 = "TFtestesFase5"
# fase 7, etapa 3: envio pela fila
WF_ENVIAR = "TFenviarDaFila"
NOME_ENVIAR = "TF | enviar da fila"
WF_TESTESENVIO = "TFtestesEnvio"
NOME_BUSCAR = "TF | tool buscar_imoveis"
NOME_VER = "TF | tool ver_imovel"
NOME_ATUALIZAR = "TF | tool atualizar_lead"
NOME_PEDIR = "TF | tool pedir_humano"
NOME_NOTIFICAR = "TF | notificar admin"
SETTINGS = {"executionOrder": "v1", "timezone": "America/Belem",
            "callerPolicy": "workflowsFromSameOwner"}
# O porteiro vê TODA mensagem que chega ao número (inclusive leads reais): não guarda execução nenhuma.
SETTINGS_PORTEIRO = {**SETTINGS, "saveDataSuccessExecution": "none", "saveDataErrorExecution": "none",
                     "saveManualExecutions": False, "saveExecutionProgress": False}
# O principal só recebe o que passou pelo filtro: guarda tudo (72 h, EXECUTIONS_DATA_MAX_AGE).
SETTINGS_MAIN = {**SETTINGS, "saveDataSuccessExecution": "all", "saveDataErrorExecution": "all"}

def nid(name):  # ids estáveis entre gerações
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "tf/" + name))

def node(name, type_, version, pos, params, **extra):
    n = {"id": nid(name), "name": name, "type": type_, "typeVersion": version,
         "position": pos, "parameters": params}
    n.update(extra)
    return n

def link(*pairs):
    """pairs: (origem, destino, saida_idx)"""
    c = {}
    for src, dst, out in pairs:
        main = c.setdefault(src, {"main": []})["main"]
        while len(main) <= out:
            main.append([])
        main[out].append({"node": dst, "type": "main", "index": 0})
    return c

def set_node(name, pos, fields):
    return node(name, "n8n-nodes-base.set", 3.4, pos, {
        "assignments": {"assignments": [
            {"id": nid(name + f), "name": f, "value": v, "type": t} for f, v, t in fields]},
        "options": {}})

# ---------------------------------------------------------------- JS dos nós
JS_PAYLOADS = r"""// PAYLOADS FALSOS para testar o filtro (S0–S12), no formato do webhook
// MESSAGES_UPSERT da Evolution v2. Só roda quando você clica em "Execute workflow".
// Nenhum nó deste workflow envia nada para o WhatsApp.
const eu = String($env.ADMIN_NUMBER || '').replace(/\D/g, '');
if (!eu) throw new Error('ADMIN_NUMBER vazio no .env: preciso dele para montar os testes');
const semNove = eu.length === 13 ? eu.slice(0, 4) + eu.slice(5) : eu;
const run = 'TESTE-' + Date.now();   // ids novos a cada execução

const instancia = String($env.EVOLUTION_INSTANCE || '').trim();
const agora = Math.floor(Date.now() / 1000);

const msg = (teste, esperado, key, extra = {}) => ({
  json: {
    _teste: teste,
    _esperado: esperado,
    body: {
      event: 'messages.upsert',
      instance: 'instance' in extra ? extra.instance : instancia,
      data: {
        key: { fromMe: false, id: `${run}-${teste}`, ...key },
        pushName: 'Teste',
        message: { conversation: `mensagem de teste ${teste}` },
        messageType: 'conversation',
        messageTimestamp: 'ts' in extra ? extra.ts : agora,
      },
    },
  },
});

return [
  msg('S0', 'passa',    { remoteJid: `${eu}@s.whatsapp.net` }),                 // controle
  msg('S1', 'descarta', { remoteJid: '5511900000001@s.whatsapp.net' }),         // não permitido
  msg('S2', 'descarta', { remoteJid: `${eu}@s.whatsapp.net`, fromMe: true }),   // enviada por nós
  msg('S3', 'descarta', { remoteJid: '120363000000000001@g.us', participant: `${eu}@s.whatsapp.net` }),
  msg('S4', 'descarta', { remoteJid: 'status@broadcast', participant: `${eu}@s.whatsapp.net` }),
  msg('S5', 'descarta', { remoteJid: '123456789012345@lid' }),                  // @lid sem telefone
  msg('S6', 'passa',    { remoteJid: '123456789012345@lid', remoteJidAlt: `${eu}@s.whatsapp.net` }),
  msg('S7', 'passa',    { remoteJid: `${semNove}@s.whatsapp.net` }),            // sem o 9º dígito
  // S9: a MESMA mensagem (mesmo id) entregue duas vezes
  msg('S9a', 'passa',     { remoteJid: `${eu}@s.whatsapp.net`, id: `${run}-S9` }),
  msg('S9b', 'duplicada', { remoteJid: `${eu}@s.whatsapp.net`, id: `${run}-S9` }),
  // Fase 7: número liberado, mas a mensagem não serve
  msg('S10', 'descarta', { remoteJid: `${eu}@s.whatsapp.net` }, { instance: 'outra' }),        // outra instância
  msg('S11', 'descarta', { remoteJid: `${eu}@s.whatsapp.net` }, { ts: agora - 24 * 3600 }),    // de ontem
  msg('S12', 'descarta', { remoteJid: `${eu}@s.whatsapp.net` }, { ts: undefined }),            // sem data
];
// S8 (lista vazia) é testado rodando o workflow com ALLOWED_NUMBERS vazio.
"""

JS_FILTRO = r"""// FILTRO DE SEGURANÇA: primeiro nó depois do webhook (que já conferiu a senha).
// Regra de ouro: na dúvida, DESCARTA (fail closed). Nada de IA, banco ou envio antes daqui.
const permitidos = String($env.ALLOWED_NUMBERS || '')
  .split(',').map(n => n.replace(/\D/g, '')).filter(Boolean);

// O WhatsApp às vezes identifica celulares BR sem o 9º dígito. Geramos as duas formas.
function variantes(n) {
  const v = new Set([n]);
  if (/^55\d{2}9\d{8}$/.test(n)) v.add(n.slice(0, 4) + n.slice(5));        // tira o 9
  if (/^55\d{2}[6-9]\d{7}$/.test(n)) v.add(n.slice(0, 4) + '9' + n.slice(4)); // põe o 9
  return [...v];
}
// Forma "oficial" do número (com o 9), para o mesmo lead ter sempre a mesma chave.
function canonico(n) {
  return /^55\d{2}[6-9]\d{7}$/.test(n) ? n.slice(0, 4) + '9' + n.slice(4) : n;
}
const permitidosTodos = new Set(permitidos.flatMap(variantes));

// Só a instância configurada (vazia = ninguém passa).
const instancia = String($env.EVOLUTION_INSTANCE || '').trim();
// Mensagem antiga não é respondida: ao reconectar, o WhatsApp entrega o que chegou com o número fora do ar.
const limiteMin = Number($env.MENSAGEM_IDADE_MAX_MIN) > 0 ? Number($env.MENSAGEM_IDADE_MAX_MIN) : 10;

const aprovados = [];
for (const item of $input.all()) {
  const corpo = item.json.body ?? item.json;
  const key = corpo?.data?.key ?? {};
  const jid = String(key.remoteJid ?? '');

  if (permitidosTodos.size === 0) continue;               // lista vazia = ninguém passa
  if (corpo?.event !== 'messages.upsert') continue;       // só mensagens recebidas
  if (!instancia || corpo.instance !== instancia) continue; // outra instância da Evolution
  if (key.fromMe === true) continue;                      // enviada por nós: evita loop
  if (!key.id) continue;                                  // sem id não dá para deduplicar
  const enviada = Number(corpo.data.messageTimestamp);    // segundos desde 1970
  if (!(enviada > 0)) continue;                           // sem data: não dá para saber a idade
  if (Math.abs(Date.now() / 1000 - enviada) > limiteMin * 60) continue; // antiga (ou data absurda)
  if (jid.endsWith('@g.us')) continue;                    // grupo
  if (jid.endsWith('@broadcast')) continue;               // status@broadcast e listas
  if (jid.endsWith('@newsletter')) continue;              // canais

  // @lid = ID interno do WhatsApp; o telefone real (se vier) está em outro campo
  let jidTelefone = jid;
  if (jid.endsWith('@lid')) jidTelefone = String(key.remoteJidAlt || key.senderPn || '');
  if (!jidTelefone.endsWith('@s.whatsapp.net')) continue; // não achou telefone: descarta

  const numero = jidTelefone.split('@')[0].split(':')[0].replace(/\D/g, '');
  if (!variantes(numero).some(v => permitidosTodos.has(v))) continue;

  aprovados.push({ json: { ...corpo, telefone: canonico(numero), _teste: item.json._teste } });
}
return aprovados;   // vazio = o fluxo para aqui, sem nenhum efeito colateral
"""

SQL_DEDUPE = """-- Tenta registrar o id. Se já existir, o INSERT não faz nada (ON CONFLICT).
-- "nova" diz se ESTA execução foi a primeira a ver a mensagem.
WITH ins AS (
  INSERT INTO mensagens_processadas (message_id)
  VALUES ($1)
  ON CONFLICT (message_id) DO NOTHING
  RETURNING message_id
)
SELECT $1::text AS message_id,
       EXISTS (SELECT 1 FROM ins) AS nova;"""

# Fase 6, etapa 3: o catálogo vem do SITE publicado (GET ${SITE_URL}/api/imoveis.json, contrato v1
# em ARQUITETURA.md 4.2). O nó HTTP Request entrega o corpo como TEXTO em "corpo" (ou {error} se o
# site falhou: onError segue pela saída normal); este bloco lê, confere a versão e, se algo deu
# errado, a ferramenta devolve um erro claro em vez de lançar exceção ou inventar.
# CATALOGO_URL só existe nos testes (servidor falso dentro do n8n descartável); no real vale o SITE_URL.
URL_CATALOGO = (r"={{ ($env.CATALOGO_URL || '').trim() || "
                r"(($env.SITE_URL || '').trim().replace(/\/$/, '') + '/api/imoveis.json') }}")
TIMEOUT_CATALOGO_MS = 5000   # o JSON vem do cache da Cloudflare (~15 KB, < 0,5 s); 5 s já é falha
TENTATIVAS_CATALOGO = 2      # 1 nova tentativa depois de 1 s: pior caso ~11 s, bem abaixo dos 90 s do modelo

JS_LER_CATALOGO = r"""// ---- leitura do catálogo (gerado por n8n/gerar_workflows.py: o mesmo bloco em buscar_imoveis e ver_imovel) ----
// Entrada: o item do nó "Catálogo do site" (HTTP Request, resposta como texto em "corpo").
// Saída: { catalogo } ou { falha: motivo técnico }. NUNCA lança: falha vira resposta clara para a IA.
function lerCatalogo(entrada) {
  if (!entrada || typeof entrada !== 'object') return { falha: 'sem resposta do site' };
  if (entrada.error) {
    const e = entrada.error;
    const m = typeof e === 'string' ? e : (e.message || e.description || JSON.stringify(e));
    return { falha: 'site: ' + String(m).slice(0, 200) };
  }
  let c = entrada.corpo !== undefined ? entrada.corpo : entrada;
  if (typeof c === 'string') {
    try { c = JSON.parse(c); } catch (e) { return { falha: 'resposta do site não é JSON' }; }
  }
  if (!c || typeof c !== 'object') return { falha: 'resposta do site vazia' };
  if (c.versao !== 1) return { falha: `versao ${JSON.stringify(c.versao ?? null)} no catálogo (esperado 1)` };
  if (!Array.isArray(c.imoveis)) return { falha: 'catálogo sem a lista "imoveis"' };
  return { catalogo: c };
}
// Resposta da ferramenta quando o catálogo não pôde ser lido. "erro" é um código fixo: a garantia
// catalogo_pelo_codigo (nó "Resposta da IA") reconhece o campo catalogo_indisponivel.
function catalogoIndisponivel(motivo) {
  const site = String($env.SITE_URL || '').trim().replace(/\/$/, '');
  return { json: {
    erro: 'catalogo_indisponivel',
    catalogo_indisponivel: true,
    detalhe: motivo,
    mensagem: 'Não consegui consultar o catálogo de imóveis agora (falha técnica do site). ' +
      'NÃO cite nenhum imóvel, código, preço nem disponibilidade, nem de memória. ' +
      'Diga ao cliente que não conseguiu consultar agora' +
      (site ? ` e passe este link, onde ele vê todos os imóveis: ${site}` : '') +
      '. Pode oferecer tentar de novo daqui a pouco.',
    link_site: site || null,
  } };
}
// ---- fim da leitura do catálogo ----
"""

# Preço já formatado para a IA só repassar (achado d do reteste do v5: "R$ 185 000").
# Padrão brasileiro: "R$ 185.000"; aluguel ganha "/mês", temporada "/diária" (o preço de
# temporada no site é por diária, ARQUITETURA.md 4.2); sem preço = null.
JS_PRECO = r"""// ---- preço formatado (gerado por n8n/gerar_workflows.py: o mesmo bloco em buscar_imoveis e ver_imovel) ----
function precoFormatado(i) {
  const n = Number(i?.preco);
  if (i?.preco === null || i?.preco === undefined || i?.preco === '' || !Number.isFinite(n) || n <= 0) return null;
  const v = 'R$ ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return i.finalidade === 'aluguel' ? v + '/mês' : i.finalidade === 'temporada' ? v + '/diária' : v;
}
// Condomínio e IPTU são MENSAIS no site (ARQUITETURA.md 4.2): saem com "/mês" (reteste de 13/12:
// a IA escreveu "Condomínio: R$ 580", sem dizer que é por mês). Sem valor = null.
function mensalFormatado(n) {
  const v = Number(n);
  if (n === null || n === undefined || n === '' || !Number.isFinite(v) || v <= 0) return null;
  return 'R$ ' + String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '/mês';
}
// ---- fim do preço formatado ----
"""

JS_FILTRAR = r"""// FILTRAR IMÓVEIS: a busca é feita em CÓDIGO, não pela IA.
// Comparar preço, quartos e cidade é trabalho exato; o LLM só escolhe os parâmetros.
""" + JS_PRECO + JS_LER_CATALOGO + r"""
const p = $('Chamado por outro workflow').item.json;   // parâmetros da busca

// Site fora do ar, timeout, resposta inválida ou versão diferente de 1: erro claro para a IA,
// nunca resultado inventado nem exceção (exceção vira um texto técnico solto para o modelo).
const lido = lerCatalogo($json);
if (lido.falha) return catalogoIndisponivel(lido.falha);
const catalogo = lido.catalogo;

const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// O lead fala "compra"; o site usa "venda". Traduzimos aqui, num lugar só.
const FINALIDADE = { compra: 'venda', comprar: 'venda', venda: 'venda',
  aluguel: 'aluguel', alugar: 'aluguel', locacao: 'aluguel', temporada: 'temporada' };
// Cada tipo do lead vira a LISTA de tipos do site em que buscar: a palavra do cliente é mais
// larga que o tipo do site.
//  - "terreno" e "lote" buscam terreno e lote_loteamento (só "loteamento" explícito fica com
//    lote_loteamento);
//  - "casa" busca casa E casa_praia (reteste de 13/12, D1: "casa de temporada em Salinópolis"
//    voltou vazia, porque o TF-0150 é casa_praia). Só "casa de praia" explícito fica com casa_praia;
//  - sinônimos: "chácara"/"fazenda" = sitio; "loja"/"sala comercial"/"comercial" = ponto_comercial.
const TERRENO = ['terreno', 'lote_loteamento'];
const CASA = ['casa', 'casa_praia'];
const COMERCIAL = ['ponto_comercial'];
const TIPO = { casa: CASA, casas: CASA, apartamento: ['apartamento'], apartamentos: ['apartamento'], apto: ['apartamento'],
  'casa de praia': ['casa_praia'], casa_praia: ['casa_praia'],
  terreno: TERRENO, terrenos: TERRENO, lote: TERRENO, lotes: TERRENO,
  loteamento: ['lote_loteamento'], lote_loteamento: ['lote_loteamento'],
  'ponto comercial': COMERCIAL, ponto_comercial: COMERCIAL, comercial: COMERCIAL, loja: COMERCIAL,
  'sala comercial': COMERCIAL,
  sitio: ['sitio'], chacara: ['sitio'], fazenda: ['sitio'] };

const finalidade = p.finalidade ? FINALIDADE[norm(p.finalidade)] : null;
if (p.finalidade && !finalidade) {
  return { json: { erro: 'finalidade inválida: use compra, aluguel ou temporada' } };
}
const tipos = p.tipo ? TIPO[norm(p.tipo)] : null;
if (p.tipo && !tipos) {
  return { json: { erro: 'tipo inválido: use casa, apartamento, casa de praia, terreno, lote, ponto comercial ou sitio' } };
}
const cidade = p.cidade ? norm(p.cidade) : null;
const precoMax = Number(p.preco_max) > 0 ? Number(p.preco_max) : null;
const quartosMin = Number(p.quartos_min) > 0 ? Number(p.quartos_min) : null;
const fin = norm(p.financiamento);
const querMcmv = fin === 'mcmv' || fin.includes('minha casa');
const querFinanciamento = fin === 'financiamento' || fin.startsWith('financ');

// Filtros "do bolso" (valor, quartos, pagamento) valem SEMPRE, inclusive para as alternativas:
// sugerir algo fora do orçamento não ajuda ninguém.
const disponiveis = catalogo.imoveis
  .filter(i => i.status === 'disponivel')            // nunca oferece vendido/reservado/alugado
  .filter(i => !precoMax || i.preco <= precoMax)
  .filter(i => !quartosMin || (i.quartos ?? 0) >= quartosMin)
  .filter(i => !querMcmv || i.elegivel_mcmv === true)
  .filter(i => !querFinanciamento || i.aceita_financiamento === true);

const encontrados = disponiveis
  .filter(i => !finalidade || i.finalidade === finalidade)
  .filter(i => !tipos || tipos.includes(i.tipo))
  .filter(i => !cidade || norm(i.cidade) === cidade)
  .sort((a, b) => (b.destaque === true) - (a.destaque === true) || a.preco - b.preco);

// ALTERNATIVAS (só quando não achou nada): opções que EXISTEM no catálogo, para a IA nunca
// sugerir cidade ou tipo "de cabeça". Dois tipos, no máximo 3 no total:
//  1) mesma finalidade (e mesmo tipo, se a pessoa disse) em OUTRA cidade;
//  2) mesma finalidade na MESMA cidade, com OUTRO tipo (só se a pessoa disse a cidade).
// Cada uma: cidade, tipo, finalidade (na língua do lead) e quantidade. Nada parecido = lista vazia.
const ROTULO_TIPO = { casa_praia: 'casa de praia', lote_loteamento: 'lote', ponto_comercial: 'ponto comercial' };
// "Outro tipo" = fora da lista pedida: quem pediu terreno não recebe "lote" como alternativa.
const ROTULO_FIN = { venda: 'compra' };
function agrupa(lista, motivo) {
  const g = new Map();
  for (const i of lista) {
    const k = `${i.cidade}|${i.tipo}|${i.finalidade}`;
    if (!g.has(k)) g.set(k, { cidade: i.cidade, tipo: ROTULO_TIPO[i.tipo] ?? i.tipo,
      finalidade: ROTULO_FIN[i.finalidade] ?? i.finalidade, quantidade: 0, motivo });
    g.get(k).quantidade++;
  }
  return [...g.values()].sort((a, b) => b.quantidade - a.quantidade || a.cidade.localeCompare(b.cidade));
}
let alternativas = [];
if (encontrados.length === 0) {
  const mesmaFin = disponiveis.filter(i => !finalidade || i.finalidade === finalidade);
  const outraCidade = agrupa(mesmaFin.filter(i => (!tipos || tipos.includes(i.tipo)) && (!cidade || norm(i.cidade) !== cidade)), 'outra cidade');
  const outroTipo = cidade && tipos
    ? agrupa(mesmaFin.filter(i => norm(i.cidade) === cidade && !tipos.includes(i.tipo)), 'outro tipo na mesma cidade') : [];
  alternativas = [...outraCidade, ...outroTipo].slice(0, 3);
}

// Busca vazia: o link do site vem PRONTO na mensagem (garantia de código), para a IA só repassar.
const site = String($env.SITE_URL || '').replace(/\/$/, '');
const semResultado = 'Nenhum imóvel disponível com esse perfil no momento.' +
  (site ? ` Inclua na resposta este link, onde o cliente vê o catálogo completo: ${site}` : '') +
  (alternativas.length
    ? ' Se for sugerir outra opção, sugira SÓ as que estão em "alternativas" (existem no catálogo).'
    : ' Não há alternativa parecida no catálogo: não sugira outra cidade nem outro tipo.') +
  // Achado a do reteste do v5: a IA perguntava o que faltava no perfil e esquecia o aviso.
  ' Ofereça deixar o perfil anotado para avisar quando surgir um imóvel assim.';

// Resposta enxuta: só o que o agente precisa (economiza tokens e reduz invenção).
const resumo = i => ({
  codigo: i.codigo, titulo: i.titulo, finalidade: i.finalidade, tipo: i.tipo,
  cidade: i.cidade, bairro: i.bairro, preco: i.preco, preco_formatado: precoFormatado(i),
  condominio_formatado: mensalFormatado(i.condominio),
  quartos: i.quartos, area_util: i.area_util, aceita_financiamento: i.aceita_financiamento,
  elegivel_mcmv: i.elegivel_mcmv, url: i.url,
});

return {
  json: {
    fonte: catalogo.fonte ?? 'site',
    filtros_aplicados: { finalidade, tipo: tipos, cidade: p.cidade ?? null, preco_max: precoMax,
      quartos_min: quartosMin, financiamento: querMcmv ? 'mcmv' : querFinanciamento ? 'financiamento' : null },
    total_encontrado: encontrados.length,
    resultados: encontrados.slice(0, 5).map(resumo),
    mensagem: encontrados.length === 0 ? semResultado : null,
    link_site: encontrados.length === 0 && site ? site : null,
    alternativas,
  },
};
"""

JS_CASOS_TOOL = r"""// Casos de teste da ferramenta buscar_imoveis no CATÁLOGO REAL (fase 6, etapa 3).
// No n8n descartável, o catálogo vem de uma CÓPIA FIXA (testes/fixtures/imoveis-v1.json, servida
// por um servidor falso dentro do container): os resultados não mudam quando o site muda.
// Disponíveis: 10 (TF-0098 vendido e TF-0171 reservado ficam de fora). Ordem: destaque, depois preço.
const c = (caso, descricao, esperado, params) => ({ json: { caso, descricao, esperado, ...params } });
return [
  c('T1', 'casa à venda em Bragança até 400 mil',  ['TF-0142'], { finalidade: 'compra', tipo: 'casa', cidade: 'Bragança', preco_max: 400000 }),
  c('T2', 'MCMV em Castanhal',                      ['TF-0131'], { finalidade: 'compra', financiamento: 'mcmv', cidade: 'Castanhal' }),
  c('T3', 'aluguel em Belém',                       ['TF-0163'], { finalidade: 'aluguel', cidade: 'Belém' }),
  c('T4', 'temporada em Salinópolis',               ['TF-0150'], { finalidade: 'temporada', cidade: 'Salinópolis' }),
  c('T5', 'casa em Bragança até 200 mil (vazia)',   [],          { finalidade: 'compra', tipo: 'casa', cidade: 'Bragança', preco_max: 200000 }),
  c('T6', 'terreno em Bragança: lote entra, reservado não', ['TF-0170'], { tipo: 'terreno', cidade: 'Bragança' }),
  c('T7', 'cidade sem acento ("braganca"), aluguel', ['TF-0156', 'TF-0109'], { finalidade: 'aluguel', cidade: 'braganca' }),
  c('T8', 'compra em Capanema (só o vendido): vazia', [],         { finalidade: 'compra', cidade: 'Capanema' }),
  c('T9', 'aluguel exigindo financiamento',         [],          { finalidade: 'aluguel', financiamento: 'financiamento' }),
  c('T10', 'finalidade inválida ("permuta")',       'erro',      { finalidade: 'permuta' }),
];
"""

JS_CONFERIR = r"""// Compara o resultado de cada caso com o esperado.
const casos = $('Casos de teste').all();
const res = $input.all();
return casos.map((c, i) => {
  const r = res[i]?.json ?? {};
  const obtido = r.erro ? 'erro' : (r.resultados ?? []).map(x => x.codigo);
  const ok = JSON.stringify(obtido) === JSON.stringify(c.json.esperado);
  return { json: {
    caso: c.json.caso, descricao: c.json.descricao,
    esperado: JSON.stringify(c.json.esperado), obtido: JSON.stringify(obtido),
    resultado: ok ? 'PASSOU' : 'FALHOU',
  } };
});
"""

JS_CASO_FALHA_BUSCA = r"""return [{ json: { finalidade: 'compra', cidade: 'Bragança' } }];"""
JS_CASO_FALHA_VER = r"""return [{ json: { codigo: 'TF-0142' } }];"""
JS_CONFERIR_FALHA = r"""// Com o catálogo fora do ar (ou inválido), as DUAS ferramentas devem devolver
// catalogo_indisponivel, sem nenhum imóvel. O shell compara "situacao" com o esperado do modo.
const b = $('Chamar buscar_imoveis').first().json;
const v = $input.first().json;
const sit = r => r.catalogo_indisponivel === true ? 'indisponivel'
  : (Array.isArray(r.resultados) && r.resultados.length) || r.imovel ? 'ok' : 'outro';
return [{ json: {
  situacao: sit(b) + '|' + sit(v),
  sem_imovel: !(b.resultados || []).length && !v.imovel,
  link: b.link_site || '',
  detalhe: (b.detalhe || '') + ' / ' + (v.detalhe || ''),
} }];
"""

JS_VER_IMOVEL = r"""// VER IMÓVEL: detalhes de UM imóvel pelo código. Também é código, não IA.
""" + JS_PRECO + JS_LER_CATALOGO + r"""
const p = $('Chamado por outro workflow').item.json;
const lido = lerCatalogo($json);
if (lido.falha) return catalogoIndisponivel(lido.falha);
const catalogo = lido.catalogo;
const codigo = String(p.codigo ?? '').trim().toUpperCase();
if (!codigo) return { json: { erro: 'informe o código do imóvel (ex.: TF-0131)' } };
const i = catalogo.imoveis.find(x => String(x.codigo).toUpperCase() === codigo);
if (!i) return { json: { erro: `imóvel ${codigo} não encontrado no catálogo` } };
// VAGAS em frase pronta (fase 6): "vagas: 2" + "Garagem coberta" levou a IA a dizer "2 vagas
// cobertas" sem saber. vagas_cobertas = 0 quer dizer "o anúncio não diz", NÃO "descoberta".
function vagasResumo(i) {
  const v = Math.max(0, Math.round(Number(i.vagas) || 0));
  const c = Math.min(v, Math.max(0, Math.round(Number(i.vagas_cobertas) || 0)));
  if (v === 0) return 'o anúncio não informa vaga de garagem';
  const qtd = v === 1 ? '1 vaga' : `${v} vagas`;
  if (c === v) return v === 1 ? '1 vaga, coberta' : `${qtd}, as ${v} cobertas`;
  if (c === 0) return `${qtd} (o anúncio não diz se ${v === 1 ? 'é coberta' : 'são cobertas'})`;
  return `${qtd}, ${c === 1 ? '1 coberta' : c + ' cobertas'} (o anúncio não diz se ${v - c === 1 ? 'a outra é coberta' : 'as outras são cobertas'})`;
}
// Status diferente de disponível: frase por status, para a IA explicar e oferecer parecidos.
const AVISO_STATUS = {
  vendido: 'Este imóvel já foi vendido.',
  reservado: 'Este imóvel está reservado para outro cliente.',
  alugado: 'Este imóvel já está alugado (tem inquilino).',
};
// Tudo menos coordenadas e campos internos. Vendido/reservado/alugado volta com o status,
// para o agente explicar e oferecer parecidos.
const { lat, lng, loteamento_slug, ...detalhes } = i;
return { json: {
  fonte: catalogo.fonte ?? 'site',
  imovel: { ...detalhes, preco_formatado: precoFormatado(i), condominio_formatado: mensalFormatado(i.condominio),
    iptu_formatado: mensalFormatado(i.iptu), vagas_resumo: vagasResumo(i) },
  aviso: i.status !== 'disponivel'
    ? (AVISO_STATUS[i.status] ?? `Este imóvel está ${i.status}.`) +
      ' Não ofereça como disponível: diga isso ao cliente e ofereça buscar parecidos.'
    : null,
} };
"""

# Campos que as ferramentas aceitam: declarados no gatilho da sub-workflow.
CAMPOS_BUSCA = [("finalidade", "string"), ("tipo", "string"), ("cidade", "string"),
                ("preco_max", "number"), ("quartos_min", "number"), ("financiamento", "string")]
CAMPOS_VER = [("codigo", "string")]

def gatilho_sub(campos):
    """Gatilho da sub-workflow com campos TIPADOS (em vez de aceitar qualquer coisa).
    Campo que não vier chega como null, e o código trata null como "sem filtro"."""
    return node("Chamado por outro workflow", "n8n-nodes-base.executeWorkflowTrigger", 1.3, [0, 0], {
        "inputSource": "workflowInputs",
        "workflowInputs": {"values": [{"name": n, "type": t} for n, t in campos]}})

def call_tool(name, pos, wf_id=WF_TOOL, wf_name=NOME_BUSCAR):
    """Execute Workflow v1.4 no modo recomendado ("Run once with all items").
    Os nós Code da ferramenta rodam "uma vez por item", então mandar todos os
    itens numa execução só devolve um resultado por item, na mesma ordem.
    workflowInputs vazio = os itens passam inteiros e o gatilho fica só com os
    campos que declarou."""
    return node(name, "n8n-nodes-base.executeWorkflow", 1.4, pos, {
        "source": "database",
        "workflowId": {"__rl": True, "value": wf_id, "mode": "id",
                       "cachedResultName": wf_name},
        "workflowInputs": {"mappingMode": "defineBelow", "value": {},
                           "matchingColumns": [], "schema": [],
                           "attemptToConvertTypes": False, "convertFieldsToString": True},
        "mode": "once", "options": {"waitForSubWorkflow": True}})


# ---------------------------------------------------------------- fase 4: IA
def if_node(name, pos, left, operator):
    return node(name, "n8n-nodes-base.if", 2.2, pos, {
        "conditions": {
            "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
            "conditions": [{"id": nid(name), "leftValue": left, "rightValue": "", "operator": operator}],
            "combinator": "and"},
        "options": {}})

def link_ai(src, dst, kind, index=0):
    """Conexão de sub-nó de IA (modelo, memória, ferramenta) para o agente."""
    return {src: {kind: [[{"node": dst, "type": kind, "index": index}]]}}

def merge_conn(*parts):
    out = {}
    for part in parts:
        for k, v in part.items():
            out.setdefault(k, {}).update(v)
    return out

def modelo(name, env_var, pos, raciocinio=None):
    """O modelo vem de variável de ambiente: trocar de modelo = mudar o .env.
    raciocinio: "low", "minimal"... (opção Reasoning Effort do nó, enviada como reasoning.effort).
    Só para o modelo que comprovadamente aceita; None = o nó nem recebe a opção."""
    opcoes = {
        "temperature": "={{ Number($env.LLM_TEMPERATURE) || 0.3 }}",
        "maxRetries": 0,      # sem nova tentativa automática: cada uma gastaria 1 requisição
        # 90 s: o Lightning respondeu em 29 s pensando à vontade (diagnóstico de 02/12); com "low" deve
        # ficar bem abaixo. Mais que isso, o cliente espera demais e o reserva demora a assumir.
        "timeout": 90000}
    if raciocinio:
        opcoes["reasoningEffort"] = raciocinio
    return node(name, "@n8n/n8n-nodes-langchain.lmChatOpenRouter", 1, pos, {
        "model": "={{ $env.%s }}" % env_var,
        "options": opcoes},
        credentials=CRED_OR)

def ferramenta(name, wf_id, wf_name, pos, descricao, campos, fixos=()):
    """Ferramenta da IA = sub-workflow. A IA preenche cada campo via $fromAI();
    o código da sub-workflow valida e filtra.
    fixos: campos preenchidos pelo FLUXO, nunca pela IA (ex.: o telefone do lead).
    A IA nem vê esses campos: o esquema da ferramenta só tem os $fromAI().
    campos: (nome, tipo, descrição) = OBRIGATÓRIO; (nome, tipo, descrição, padrão) = OPCIONAL.
    O 4º parâmetro do $fromAI (n8n 2.49.8, n8n-workflow/from-ai-parse-utils.js) vira
    .default(padrão) no esquema zod que o modelo recebe: o campo deixa de ser "Required" e,
    se o modelo omitir, o n8n usa o padrão (workflow-data-proxy: valor ?? defaultValue).
    Reteste do v9, msg 2: "Required -> valor_min, Required -> imovel_interesse" fez o modelo
    repetir a chamada inteira (15,7 s)."""
    def padrao(t, v):  # texto do 4º parâmetro, já no formato que o n8n lê
        if t == "string": return "''" if v == "" else "'%s'" % v
        if t == "boolean": return "true" if v else "false"
        return repr(v)
    valores = {c[0]: ("={{ $fromAI('%s', `%s`, '%s', %s) }}" % (c[0], c[2], c[1], padrao(c[1], c[3]))
                      if len(c) == 4 else "={{ $fromAI('%s', `%s`, '%s') }}" % (c[0], c[2], c[1]))
               for c in campos}
    valores.update({n: expr for n, expr in fixos})
    schema = [{"id": n, "displayName": n, "required": False, "defaultMatch": False, "display": True,
               "canBeUsedToMatch": True, "type": t, "removed": False}
              for n, t in [(c[0], c[1]) for c in campos] + [(n, "string") for n, _ in fixos]]
    return node(name, "@n8n/n8n-nodes-langchain.toolWorkflow", 2.2, pos, {
        "description": descricao,
        "source": "database",
        "workflowId": {"__rl": True, "value": wf_id, "mode": "id", "cachedResultName": wf_name},
        "workflowInputs": {"mappingMode": "defineBelow", "value": valores, "matchingColumns": [],
                           "schema": schema, "attemptToConvertTypes": False,
                           "convertFieldsToString": False}})

PROMPT_VERSAO = "sistema-v9.1.md"

# Cada marcador do arquivo de prompt vira uma expressão do n8n.
# (O teste testes/prompt.test.js desfaz essa troca e compara com o arquivo, palavra por palavra.)
MARCADORES = {
    "[[ASSISTENTE]]": "{{ $env.ASSISTENTE_NOME || 'Clara' }}",
    "[[SITE]]": "{{ ($env.SITE_URL || '').replace(/\\/$/, '') }}",
    "[[HORARIO]]": "{{ ($env.HORARIO_ATENDIMENTO || '').trim() || 'não informado' }}",
    "[[AGORA]]": "{{ $now.setZone('America/Belem').setLocale('pt-BR').toFormat(\"cccc, dd/MM/yyyy 'às' HH:mm\") }}",
    "[[NOME]]": "{{ $json.nome || 'não informado' }}",
    # Resumo do perfil salvo em leads, montado em código pelo nó "Decidir caminho".
    "[[LEAD]]": "{{ $json.resumo_lead || 'nada salvo ainda' }}",
}

def corpo_do_prompt(texto):
    """Só o que vem DEPOIS da linha que contém APENAS '=== PROMPT ==='.
    Bug corrigido: antes o corte era na 1ª ocorrência do marcador em qualquer lugar, e o
    cabeçalho do v1 cita o marcador numa frase, então parte do cabeçalho ia para a IA."""
    linhas = texto.splitlines()
    marcas = [i for i, l in enumerate(linhas) if l.strip() == "=== PROMPT ==="]
    assert len(marcas) == 1, f"precisa de exatamente 1 linha '=== PROMPT ===' (achei {len(marcas)})"
    return "\n".join(linhas[marcas[0] + 1:]).strip()

def carregar_prompt(arquivo=PROMPT_VERSAO):
    texto = open(os.path.join(RAIZ, "prompts", arquivo), encoding="utf-8").read()
    corpo = corpo_do_prompt(texto)
    assert "{{" not in corpo, "o prompt não pode ter {{ }} literal (vira expressão do n8n)"
    for marca, expr in MARCADORES.items():
        corpo = corpo.replace(marca, expr)
    assert "[[" not in corpo, "sobrou marcador [[...]] sem tradução no prompt"
    return "=" + corpo

PROMPT_EXPR = carregar_prompt()

JS_PREPARAR = r"""// Ponto de encontro: WhatsApp e chat de teste chegam aqui no MESMO formato.
// inicio_ms serve para medir quanto tempo a IA levou (vai para a tabela interacoes).
return { json: {
  telefone: $json.telefone,
  nome: $json.nome || '',
  tipo_msg: $json.tipo_msg || 'desconhecido',
  texto: String($json.texto ?? '').trim(),
  inicio_ms: Date.now(),
} };
"""

JS_RESPOSTA_IA = r"""// Resposta da IA + lista das ferramentas que ela chamou (para o log).
//
// 1) TEXTO DOS PASSOS: alguns modelos escrevem a resposta NO MESMO passo em que chamam uma
//    ferramenta (texto + chamada juntos) e, depois da ferramenta, só um complemento curto.
//    O "output" do agente traz só esse último texto; o resto fica em intermediateSteps
//    (action.messageLog[].content). Aqui juntamos, NA ORDEM, todos os textos não vazios
//    dos passos + o output final, sem repetir: texto igual ou já contido em outro entra uma
//    vez só (duas ferramentas chamadas no mesmo passo carregam o MESMO texto).
// 2) HORÁRIO: se pedir_humano avisou que estamos fora do horário e a resposta não diz
//    quando a equipe volta (dia + hora), a frase pronta da ferramenta vai no fim.
// 3) AVISO NA BUSCA VAZIA: se buscar_imoveis voltou vazio neste turno (e nenhuma busca do
//    turno achou algo), o lead ainda não aceitou o aviso e a resposta não oferece aviso,
//    a frase pronta vai no fim. "Já aceitou" = quer_alerta no lead (vem do "Decidir caminho")
//    ou atualizar_lead com quer_alerta=true que deu certo neste turno.
// 4) LINK DO SITE na busca vazia (v8), LIMPEZA de markup (v7) e EXEMPLO DEPOIS DE PERGUNTA (v9).
// 5) APRESENTAÇÃO (v9): na primeira resposta da IA ao telefone, se o nome da assistente não
//    aparece, "Oi! Sou a <nome>, assistente virtual da Terra Firme." no início.
// O reserva só roda quando o principal falha. Então, se ele rodou nesta execução,
// pelo menos parte da resposta veio dele: o log diz isso, para a comparação de
// modelos ser honesta.
const passos = $json.intermediateSteps || [];
const final = String($json.output ?? '').trim();
const marcas = [];

// content pode ser texto ou lista de partes ({type:'text', text}); outras partes (ex.: raciocínio) não entram.
const textoDe = c => typeof c === 'string' ? c
  : Array.isArray(c) ? c.map(p => typeof p === 'string' ? p : (p && p.type === 'text' ? String(p.text ?? '') : '')).join('')
  : '';
const sem = s => s.replace(/\s+/g, ' ').trim().toLowerCase();
const partes = [];
function junta(t) {
  t = String(t ?? '').trim();
  if (!t) return;
  const n = sem(t);
  if (partes.some(p => sem(p).includes(n))) return;                     // já dito
  for (let i = partes.length - 1; i >= 0; i--) if (n.includes(sem(partes[i]))) partes.splice(i, 1);  // o novo repete um antigo inteiro
  partes.push(t);
}
for (const p of passos) for (const m of (p.action?.messageLog || [])) junta(textoDe(m?.content ?? m?.kwargs?.content));
junta(final);
if (partes.some(p => p !== final)) marcas.push('texto_dos_passos');
let texto = partes.join('\n\n');

// LIMPEZA: linhas que são só resto de markup (ex.: "\begin{corto}", visto no reteste do v6,
// vindo do texto escrito junto com a chamada de uma ferramenta). Sai a linha inteira e as
// linhas vazias que sobrarem viram uma só. Markup NO MEIO de uma frase não é mexido.
const RESTO_MARKUP = /^[ \t]*\\(begin|end)\{[^}\n]*\}[ \t]*$/;
const linhas = texto.split('\n');
if (linhas.some(l => RESTO_MARKUP.test(l))) {
  texto = linhas.filter(l => !RESTO_MARKUP.test(l)).join('\n').replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n').trim();
  marcas.push('limpeza_pelo_codigo');
}

// EXEMPLO DEPOIS DE PERGUNTA (reteste do v8, msgs 1 e 2: "...para a casa? (ex.: "até R$ 300 mil"
// ou ...)"). Exemplo de resposta transforma a pergunta em formulário. Sai só o parêntese que
// começa com "ex."/"exemplo"/"por exemplo" e vem LOGO depois de um "?". Outros parênteses e
// "(ex.:" no meio de uma frase que não é pergunta ficam.
const EXEMPLO_POS_PERGUNTA = /\?[ \t]*\((?:ex\.?|exemplos?|por exemplo)(?=[\s:,.])[^()\n]*\)[ \t]*\.?/gi;
if (EXEMPLO_POS_PERGUNTA.test(texto)) {
  texto = texto.replace(EXEMPLO_POS_PERGUNTA, '?').trim();
  marcas.push('exemplo_removido_pelo_codigo');
}

// Garantia do horário (dado calculado pela ferramenta pedir_humano, não pela IA).
const semAcento = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const lerObs = o => { try { const v = typeof o === 'string' ? JSON.parse(o) : o; return Array.isArray(v) ? v[0] : v; } catch (e) { return null; } };
let aviso = null;
for (const p of passos) {
  if (p.action?.tool !== 'pedir_humano') continue;
  const r = lerObs(p.observation);
  if (r && r.ok === true && r.aviso_horario) aviso = r;
}
if (aviso && texto) {
  const plano = semAcento(texto);
  const hh = (String(aviso.abre_as ?? '').match(/^\d+/) || [])[0];
  const disseHora = !!hh && new RegExp('(^|[^0-9])0?' + hh + ' ?(h|:)').test(plano);
  const dia = semAcento(aviso.quando).replace(/^(no|na) /, '').split('-')[0];   // "na segunda-feira" -> "segunda"
  if (!(disseHora && dia && plano.includes(dia))) {
    texto += '\n\n' + aviso.aviso_horario;
    marcas.push('horario_pelo_codigo');
  }
}

// Garantia do aviso na busca vazia (achado a do reteste do v5).
const FRASE_AVISO = 'Se quiser, deixo anotado para a equipe te chamar quando aparecer algo assim.';
let buscaVazia = false, buscaAchou = false, alertaNoTurno = false;
for (const p of passos) {
  const r = lerObs(p.observation);
  if (p.action?.tool === 'buscar_imoveis' && r && !r.erro) {
    if (Number(r.total_encontrado) === 0) buscaVazia = true; else if (Number(r.total_encontrado) > 0) buscaAchou = true;
  }
  if (p.action?.tool === 'atualizar_lead' && r && r.ok === true) {
    const q = p.action?.toolInput?.quer_alerta;
    if (q === true || semAcento(q) === 'true') alertaNoTurno = true;
  }
}
// CATÁLOGO FORA DO AR NESTE TURNO? (usado pelas garantias abaixo). "Só falhou" = alguma consulta
// ao catálogo voltou catalogo_indisponivel e NENHUMA deu certo. Nesse caso NÃO é busca vazia: as
// garantias de busca vazia (link do site e oferta do aviso) não agem (reteste de 13/12, H1).
let catFalhou = false, catOk = false;
for (const p of passos) {
  if (p.action?.tool !== 'buscar_imoveis' && p.action?.tool !== 'ver_imovel') continue;
  const r = lerObs(p.observation);
  if (r && r.catalogo_indisponivel === true) catFalhou = true;
  else if (r && !r.erro) catOk = true;
}
const catSoFalhou = catFalhou && !catOk;

// Códigos comparados com hífen normalizado: o modelo escreveu "FAKE‑0001" com U+2011.
const hifen = s => String(s ?? '').replace(/[‐-―−﹣－]/g, '-').toUpperCase();
// Quebra de linha que vale nos dois lugares: no WhatsApp "\n" já quebra; no Open chat (Markdown)
// uma linha só quebra se a anterior terminar com dois espaços (reteste de 13/12, B1 e C1: o
// "Ver no site:" colou na linha do condomínio). Os dois espaços não aparecem no WhatsApp.
const QUEBRA = '  \n';

// GARANTIA DOS CARTÕES (reteste de 13/12, A1 2ª tentativa: a busca achou o TF-0142 e a resposta
// só perguntou o prazo). Se o buscar_imoveis DESTE turno devolveu imóveis e a resposta não cita
// nenhum dos códigos, os cartões entram pelo código (até 3, da última busca que achou algo), com
// o link. Se o texto termina numa pergunta, os cartões entram ANTES dela (mostrar vem antes de
// perguntar); senão, no fim.
let achados = [];
for (const p of passos) {
  if (p.action?.tool !== 'buscar_imoveis') continue;
  const r = lerObs(p.observation);
  if (r && !r.erro && Array.isArray(r.resultados) && r.resultados.length) achados = r.resultados.filter(i => i && i.codigo);
}
const cartao = i => {
  const local = [i.bairro, i.cidade].filter(Boolean).join(', ');
  const q = Number(i.quartos) > 0 ? `${i.quartos} ${Number(i.quartos) === 1 ? 'quarto' : 'quartos'}` : '';
  return [
    `*${i.codigo}* – ${i.titulo || 'Imóvel'}`,
    [local, i.preco_formatado].filter(Boolean).join(' · '),
    [q, Number(i.area_util) > 0 ? `${i.area_util} m²` : '', i.condominio_formatado ? `condomínio ${i.condominio_formatado}` : '']
      .filter(Boolean).join(' · '),
    i.url ? 'Ver no site: ' + i.url : '',
  ].filter(Boolean).join(QUEBRA);
};
if (achados.length && !achados.some(i => hifen(texto).includes(hifen(i.codigo)))) {
  const mostra = achados.slice(0, 3);
  const bloco = (mostra.length === 1 ? 'Encontrei esta opção:' : 'Encontrei estas opções:') + '\n\n' + mostra.map(cartao).join('\n\n');
  const paras = texto ? texto.split(/\n[ \t]*\n/) : [];
  if (paras.length && /\?[\s*_)"”]*$/.test(paras[paras.length - 1])) {
    paras.splice(paras.length - 1, 0, bloco);
    texto = paras.join('\n\n');
  } else {
    texto = texto ? texto + '\n\n' + bloco : bloco;
  }
  marcas.push('cartoes_pelo_codigo');
}

// GARANTIA DO LINK DO IMÓVEL (reteste do v9, msg 1: cartão da FAKE-0001 sem o link).
// Imóveis que vieram de buscar_imoveis ou ver_imovel NESTE turno, com a url de cada um.
// "Cartão" = parágrafo (bloco entre linhas vazias) que cita o código E traz um preço ("R$").
//  - cartão de UM imóvel só, sem a url dele -> "Ver no site: <url>" na última linha do cartão;
//  - parágrafo com preço que cita mais de um desses imóveis (ex.: lista numa linha por imóvel):
//    não dá para saber com segurança onde termina cada um -> no fim da mensagem, com o código;
//  - código citado SEM preço (ex.: "Sim, a FAKE-0001 continua disponível!", "Quer visitar a
//    FAKE-0001?") é menção a um imóvel já mostrado, não cartão: não mexe (o prompt pede para não
//    mandar o cartão de novo).
const urlDe = {};
for (const p of passos) {
  const r = lerObs(p.observation);
  if (!r || r.erro) continue;
  const lista = p.action?.tool === 'buscar_imoveis' ? (Array.isArray(r.resultados) ? r.resultados : [])
    : p.action?.tool === 'ver_imovel' && r.imovel ? [r.imovel] : [];
  for (const i of lista) if (i && i.codigo && typeof i.url === 'string' && i.url) urlDe[hifen(i.codigo)] = i.url;
}
const semUrl = Object.keys(urlDe).filter(c => !texto.includes(urlDe[c]));
if (texto && semUrl.length) {
  const paras = texto.split(/\n[ \t]*\n/);
  const temCodigo = (par, c) => hifen(par).includes(c);
  const fim = [];
  let mexeu = false;
  for (const c of semUrl) {
    const cartoes = paras.map((par, k) => k).filter(k => temCodigo(paras[k], c) && paras[k].includes('R$'));
    if (!cartoes.length) continue;                                   // só menção: não mexe
    const k = cartoes[0];
    const outros = Object.keys(urlDe).filter(o => o !== c && temCodigo(paras[k], o));
    if (outros.length) { fim.push(`Ver no site (${c}): ${urlDe[c]}`); mexeu = true; continue; }
    paras[k] = paras[k].replace(/\s+$/, '') + QUEBRA + 'Ver no site: ' + urlDe[c];
    mexeu = true;
  }
  if (mexeu) {
    texto = paras.join('\n\n') + (fim.length ? '\n\n' + fim.join(QUEBRA) : '');
    marcas.push('link_imovel_pelo_codigo');
  }
}

// GARANTIA DO LINK (reteste do v7, msg 4: busca vazia respondida sem o link do site).
// Mesmo critério de "busca vazia" da garantia do aviso. Vem ANTES do aviso, para a oferta
// do aviso continuar sendo a última frase (é ela que pede resposta).
const siteUrl = String($env.SITE_URL || '').trim().replace(/\/$/, '');
if (buscaVazia && !buscaAchou && !catSoFalhou && texto && siteUrl && !texto.includes(siteUrl)) {
  texto += '\n\nVocê pode ver todas as opções no site: ' + siteUrl;
  marcas.push('link_pelo_codigo');
}
// GARANTIA DO CATÁLOGO FORA DO AR (fase 6, etapa 3). Se o catálogo só falhou neste turno (catSoFalhou):
//  - texto que cita código de imóvel (XX-0000) ou preço ("R$"), ou texto vazio -> troca INTEIRO pela
//    frase fixa: com o site fora, qualquer imóvel, preço ou "ainda disponível" seria memória ou invenção;
//  - texto que diz que NÃO TEM o imóvel ("não temos", "nenhum imóvel"...) ou oferece o AVISO -> troca
//    também (reteste de 13/12, H1: depois do "não conseguimos consultar", o PRÓPRIO MODELO escreveu
//    "No momento não temos o que você pediu (...), posso deixar um aviso". Isso é falso: com o site fora
//    não dá para saber se tem; e o aviso é para busca vazia, não para falha técnica);
//  - senão, só garante o link do site no fim.
// Limite conhecido: "Sim, ainda está disponível!" sem código nem preço passa; contra isso existe a
// mensagem da própria ferramenta ("não afirme nada sobre o imóvel").
if (catSoFalhou) {
  marcas.push('catalogo_indisponivel');
  const CITA_IMOVEL = /\b[A-Z]{2,10}[‐-―−﹣－-]\d{3,6}\b|R\$/;
  const NEGA_OU_AVISO = /\bnao (temos|tem|ha|encontr|ach|dispo)|nenhum imove|sem imove|avis|anot|te cham/;
  const FRASE_CATALOGO = 'Não consegui consultar nosso catálogo agora.' +
    (siteUrl ? ` Você pode ver todos os imóveis no site: ${siteUrl}` : '') +
    (siteUrl ? '\n\nSe quiser' : ' Se quiser') + ', me conta o que procura que eu tento de novo daqui a pouco.';
  if (!texto || CITA_IMOVEL.test(texto) || NEGA_OU_AVISO.test(semAcento(texto))) {
    texto = FRASE_CATALOGO;
    marcas.push('catalogo_pelo_codigo');
  } else if (siteUrl && !texto.includes(siteUrl)) {
    texto += '\n\nVocê pode ver todos os imóveis no site: ' + siteUrl;
    marcas.push('catalogo_pelo_codigo');
  }
}
// Três situações, separadas de propósito:
//  - a leitura do "Decidir caminho" falhou -> 'nao_sei': não acrescenta (melhor calar do que repetir);
//  - lead novo/inexistente ou quer_alerta null/undefined/false -> 'nao': ainda não aceitou;
//  - quer_alerta === true -> 'sim': já aceitou, não oferece de novo.
let alertaLead = 'nao_sei';
let decidir = null;   // também usado pela garantia da apresentação, lá embaixo
try {
  const d = $('Decidir caminho').item.json;
  if (d === null || typeof d !== 'object') throw new Error('sem dados do Decidir caminho');
  decidir = d;
  alertaLead = d.quer_alerta === true ? 'sim' : 'nao';
} catch (e) { alertaLead = 'nao_sei'; }
// "Já ofereceu": a IA pode oferecer sem a palavra "aviso" (reteste do v6, msg 3: "posso anotar
// seu perfil para a equipe te chamar"). Qualquer um destes trechos conta como oferta.
const JA_OFERECEU = ['avis', 'anot', 'te chamar', 'te chama', 'quando surgir', 'quando aparecer'];
const textoPlano = semAcento(texto);
if (buscaVazia && !buscaAchou && !catSoFalhou && texto && alertaLead === 'nao' && !alertaNoTurno && !JA_OFERECEU.some(t => textoPlano.includes(t))) {
  texto += '\n\n' + FRASE_AVISO;
  marcas.push('aviso_pelo_codigo');
}

// GARANTIA DO AVISO FORA DE HORA (reteste curto de 13/12: 4 vezes, ex.: exec 1268 e 1274). Com a
// busca ACHANDO imóvel, a Clara fechava com "Quer que eu deixe anotado para a equipe te chamar quando
// aparecer algo assim?". O aviso é para busca VAZIA; com imóvel na tela, o próximo passo é detalhar
// ou visitar. Troca SÓ a frase da oferta (o resto, cartões e link, fica igual).
// Age quando: algum buscar_imoveis deste turno achou imóveis, nenhum voltou vazio, o catálogo não
// só falhou e a pessoa NÃO pediu o aviso (quer_alerta no lead ou aceito neste turno). Se a leitura
// do lead falhou ('nao_sei'), não mexe (pode ser que ela tenha pedido).
// "Frase da oferta" = frase (termina em . ! ?) que fala do aviso ("anot", "avis", "te chamar",
// "quando aparecer/surgir") E oferece algo ("?", "quer que", "posso", "se quiser", "gostaria").
if (texto && buscaAchou && !buscaVazia && !catSoFalhou && achados.length && alertaLead === 'nao' && !alertaNoTurno) {
  const FALA_AVISO = /anot|avis|te cham|quando (aparec|surg)/;
  const OFERECE = /\?|quer que|posso|se quiser|gostaria/;
  const novaFrase = achados.length > 1
    ? 'Quer mais detalhes sobre algum deles ou que eu chame um corretor para combinar uma visita?'
    : 'Quer mais detalhes sobre ele ou que eu chame um corretor para combinar uma visita?';
  let trocou = false;
  const paras = texto.split(/\n[ \t]*\n/).map(par => par.split('\n').map(linha => {
    // frases: corta depois de . ! ? (e dos marcadores que fecham: ** _ " ) só quando vem espaço,
    // para não cortar "R$ 385.000" nem uma url
    let mudou = false;
    const nova = linha.split(/(?<=[.!?][*_"”)]*)(?=\s)/).map(f => {
      const plano = semAcento(f);
      if (!(FALA_AVISO.test(plano) && OFERECE.test(plano))) return f;
      mudou = true;
      if (trocou) return '';                       // 2ª oferta na mesma resposta: sai
      trocou = true;
      return (f.match(/^\s*/) || [''])[0] + novaFrase;
    }).join('');
    return mudou ? nova.replace(/[ \t]+$/, '') : linha;   // linha sem oferta fica IGUAL (inclusive os espaços do fim)
  }).join('\n'));
  if (trocou) {
    texto = paras.join('\n\n');
    marcas.push('aviso_fora_de_hora_pelo_codigo');
  }
}

// GARANTIA DA APRESENTAÇÃO (reteste do v8: 3 sessões seguidas sem se apresentar).
// Só na PRIMEIRA resposta da IA a este telefone: "primeira_resposta" vem do "Decidir caminho",
// que leu no banco se já existe alguma resposta da IA em interacoes. Se a leitura falhar, não mexe.
// Se o texto já cita o nome da assistente, não mexe. Se começa com saudação, a apresentação entra
// logo depois dela, sem duplicar: "Oi"/"Olá" viram "Oi!"; "Bom dia!", "Boa tarde!" e "Boa noite!"
// são mantidos ("Bom dia! Sou a Clara, ..."). Um vocativo logo depois ("Oi, Maria!") é mantido.
const nomeAssistente = String($env.ASSISTENTE_NOME || 'Clara').trim();
if (texto && decidir && decidir.primeira_resposta === true &&
    !semAcento(texto).includes(semAcento(nomeAssistente))) {
  const apresentacao = `Sou a ${nomeAssistente}, assistente virtual da Terra Firme.`;
  // Sem flag "i" de propósito: o vocativo precisa começar com MAIÚSCULA ("Oi, tudo bem?" não é nome).
  // "Oi"/"Olá" (ou sem saudação) viram "Oi!"; "Bom dia"/"Boa tarde"/"Boa noite" são mantidos.
  const SAUDACAO = /^(?:[Oo][Ii]+[Ee]?|[Oo]l[aá]|([Bb]om dia|[Bb]oa tarde|[Bb]oa noite))(?=[\s!.,]|$)(?:[ \t]*,[ \t]*(\p{Lu}\p{Ll}*)(?=[ \t]*[!.]))?[ \t]*[!.,]*/u;
  const m = texto.match(SAUDACAO);
  let resto = (m ? texto.slice(m[0].length) : texto).replace(/^\s+/, '');
  const palavra = m && m[1] ? m[1].charAt(0).toUpperCase() + m[1].slice(1) : 'Oi';
  const abertura = (m && m[2] ? `${palavra}, ${m[2]}! ` : `${palavra}! `) + apresentacao;
  if (m) resto = resto.charAt(0).toUpperCase() + resto.slice(1);
  // texto que começa com cartão (*FAKE-0001*), lista ou número vai num parágrafo separado
  const sep = !resto ? '' : (/^[\p{L}"“]/u.test(resto) ? ' ' : '\n\n');
  texto = (abertura + sep + resto).trim();
  marcas.push('apresentacao_pelo_codigo');
}

let usouReserva = false;
try { usouReserva = $('Modelo reserva (OpenRouter)').isExecuted; } catch (e) { /* sem dado: assume principal */ }
return { json: {
  output: texto || 'Desculpe, não consegui responder agora. Pode repetir?',
  tools: passos.map(p => p.action?.tool).filter(Boolean).concat(marcas),
  modelo: usouReserva ? `reserva: ${$env.LLM_MODEL_RESERVA} (principal falhou)` : $env.LLM_MODEL,
  erro: texto ? null : 'resposta vazia do modelo',
} };
"""

JS_RESPOSTA_ERRO = r"""// Os DOIS modelos falharam (ex.: limite diário atingido). A pessoa recebe uma
// mensagem educada em vez de silêncio, e o erro real vai para o log.
const e = $json.error;
const msg = typeof e === 'string' ? e : (e?.message ?? JSON.stringify(e ?? 'erro desconhecido'));
return { json: {
  output: 'Estou com uma instabilidade agora. Pode me mandar a mensagem de novo daqui a pouquinho?',
  tools: [],
  modelo: $env.LLM_MODEL,
  erro: String(msg).slice(0, 500),
} };
"""

JS_FORMATAR_WHATSAPP = r"""// FORMATAR PARA WHATSAPP: regra de formatação garantida no CÓDIGO.
// O prompt pede *negrito* com UM asterisco, mas o modelo às vezes manda **negrito**
// (padrão Markdown), que no WhatsApp aparece com os asteriscos sobrando.
// Também troca link em Markdown "[texto](url)" por "texto: url" (reteste do v7: o modelo
// mandou "[Ver no site](url)", e o WhatsApp não entende essa sintaxe e mostra os colchetes).
// Só mexe nessas três coisas; o resto do texto (links soltos, listas, emojis) fica igual.
const original = String($json.output ?? '');
const formatado = original
  // [texto](url) -> "texto: url"; sem texto (ou texto igual à url) -> só a url
  .replace(/\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, url) => {
    const rotulo = t.trim().replace(/:$/, '').trim();
    return rotulo && rotulo !== url ? rotulo + ': ' + url : url;
  })
  // **texto** -> *texto*  (não atravessa linhas, para não juntar trechos distantes)
  .replace(/\*\*([^*\n]+?)\*\*/g, '*$1*')
  // "# Título", "## Título"... no INÍCIO da linha -> "Título"  ("#1" ou "site/#x" ficam)
  .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '');
return { json: { ...$json, output: formatado } };
"""

JS_SO_TEXTO = r"""// Áudio, imagem, figurinha... ficam para uma etapa futura. Responde sem chamar a IA
// (não gasta requisição).
return { json: {
  output: 'Por enquanto eu só consigo ler mensagens de texto. Pode escrever sua dúvida?',
  tools: [],
  modelo: '',
  erro: null,
} };
"""

# Fase 7, etapa 3: o MESMO comando grava a interação e, se for o caso, põe a resposta na FILA de envio
# (tabela fila_envio, sql/003_fila_envio.sql). Entra na fila só:
#  - telefone de WhatsApp (só dígitos). O chat de teste ("teste-...") nunca entra;
#  - resposta com algum caractere visível. Silêncio (humano atendendo) grava resposta NULL e não entra.
# Quem envia é o "TF | enviar da fila", que confere tudo de novo (2ª conferência) antes de enviar.
SQL_LOG = """WITH log AS (
  INSERT INTO interacoes (telefone, modelo, entrada, resposta, tools_usadas, duracao_ms, erro)
  VALUES ($1, NULLIF($2, ''), $3, NULLIF($4, ''), string_to_array(NULLIF($5, ''), ','), $6::int, NULLIF($7, ''))
  RETURNING id, telefone, resposta
), fila AS (
  INSERT INTO fila_envio (origem, destino, texto, interacao_id)
  SELECT 'resposta', telefone, resposta, id FROM log
   WHERE telefone ~ '^[0-9]{10,15}$' AND COALESCE(resposta, '') ~ '[^[:space:]]'
  RETURNING id
)
SELECT log.id AS interacao_id,
  -- resposta NULL = silêncio (humano atendendo). Só o chat de teste mostra esta nota;
  -- no WhatsApp resposta NULL significa "não enviar nada" (não entra na fila).
  COALESCE(log.resposta, '(sem resposta: um corretor está atendendo este número e a IA ficou em silêncio)') AS output,
  (SELECT id FROM fila) AS fila_id
FROM log;"""

# Parâmetros em LISTA: o Postgres recebe cada valor separado (sem risco de SQL injection
# e sem quebrar quando o texto tem vírgula).
LOG_PARAMS = ("={{ [ $('Preparar entrada').item.json.telefone, $json.modelo || '', "
              "$('Preparar entrada').item.json.texto, $json.output, ($json.tools || []).join(','), "
              "Date.now() - $('Preparar entrada').item.json.inicio_ms, $json.erro || '' ] }}")

# ---------------------------------------------------------------- fase 5: lead, humano, avisos
# Rótulos e formatação usados em VÁRIOS nós (resumo do lead no prompt, avisos, #status).
# Um texto só, colado no começo de cada nó que precisa: mudou aqui, muda em todos.
JS_COMUM = r"""// ---- comum (gerado por n8n/gerar_workflows.py: o mesmo bloco em vários nós) ----
const ROTULO = {
  finalidade: { compra: 'compra', aluguel: 'aluguel', temporada: 'temporada' },
  tipo: { casa: 'casa', apartamento: 'apartamento', casa_praia: 'casa de praia', lote_loteamento: 'lote',
          ponto_comercial: 'ponto comercial', sitio: 'sítio' },
  pagamento: { a_vista: 'à vista', financiamento: 'financiamento bancário', mcmv: 'Minha Casa Minha Vida',
               consorcio: 'consórcio', nao_sabe: 'ainda não sabe' },
  prazo: { imediato: 'imediato', ate_3_meses: 'até 3 meses', '3_a_6_meses': 'de 3 a 6 meses',
           mais_6_meses: 'mais de 6 meses', sem_prazo: 'sem pressa' },
  motivo: { pedido_atendente: 'pediu atendente', visita: 'visita', negociacao: 'negociação',
            fora_escopo: 'fora do escopo do bot', insatisfacao: 'insatisfação',
            erro_catalogo: 'erro no catálogo', manual: 'pausa manual (#bot off)' },
};
function dinheiro(v) {
  const n = Math.round(Number(v));
  if (n >= 1000000 && n % 100000 === 0) { const m = n / 1000000; return `R$ ${String(m).replace('.', ',')} ${m < 2 ? 'milhão' : 'milhões'}`; }
  if (n >= 1000 && n % 1000 === 0) return `R$ ${n / 1000} mil`;
  return 'R$ ' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
function faixaValor(min, max) {
  const a = Number(min) > 0 ? dinheiro(min) : null;
  const b = Number(max) > 0 ? dinheiro(max) : null;
  if (a && b) return `entre ${a} e ${b}`;
  if (b) return `até ${b}`;
  if (a) return `a partir de ${a}`;
  return null;
}
function dataHora(d) {   // "01/12 às 21:30", no fuso de Belém
  if (!d) return '';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Belem', day: '2-digit', month: '2-digit',
    hour: '2-digit', minute: '2-digit' }).format(new Date(d)).replace(', ', ' às ');
}
function limpo(s, max) {   // uma linha só, sem quebras: texto do lead nunca "vira" instrução nova
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}
function resumoPerfil(l) {
  if (!l) return 'nada salvo ainda';
  const p = [];
  if (l.finalidade) p.push(ROTULO.finalidade[l.finalidade] || l.finalidade);
  if (l.tipo_imovel) p.push(ROTULO.tipo[l.tipo_imovel] || l.tipo_imovel);
  if (l.regiao) p.push(limpo(l.regiao, 60));
  const f = faixaValor(l.valor_min, l.valor_max);
  if (f) p.push(f);
  if (l.financiamento) p.push('pagamento: ' + (ROTULO.pagamento[l.financiamento] || l.financiamento));
  if (l.prazo) p.push('prazo: ' + (ROTULO.prazo[l.prazo] || l.prazo));
  const interesse = (l.imoveis_interesse || []).filter(Boolean);
  if (interesse.length) p.push('interesse: ' + interesse.join(', '));
  if (l.quer_alerta === true) p.push('pediu para ser avisado de novidades');
  return p.length ? p.join('; ') : 'nada salvo ainda';
}
// Número digitado num comando -> forma canônica (55 + DDD + 9 + número).
function canonico(d) {
  d = String(d ?? '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return /^55\d{2}[6-9]\d{7}$/.test(d) ? d.slice(0, 4) + '9' + d.slice(4) : d;
}
// ---- fim do bloco comum ----
"""

# Garante o lead e já solta a trava vencida (expiração "preguiçosa": sem workflow agendado,
# a trava é conferida quando chega mensagem nova). Tudo num comando só, sem corrida.
# O status é recalculado pelo gatilho leads_calcula_status (sql/002_fase5.sql).
SQL_CARREGAR_LEAD = """WITH novo AS (
  INSERT INTO leads (telefone, nome) VALUES ($1, NULLIF($2, ''))
  ON CONFLICT (telefone) DO NOTHING
  RETURNING *
), venceu AS (
  UPDATE leads SET humano_ativo = false
   WHERE telefone = $1 AND humano_ativo AND humano_ate IS NOT NULL AND humano_ate <= now()
     AND NOT EXISTS (SELECT 1 FROM novo)
  RETURNING *
)
-- ia_ja_respondeu (v9, garantia da apresentação): a IA já deu alguma resposta de verdade a este
-- telefone? Conta só linhas de interacoes com modelo preenchido e sem erro: comandos, silêncio,
-- pedido direto e "só texto" gravam modelo vazio (NULL), e a resposta de erro grava erro.
-- A interação desta mensagem ainda não foi gravada (o registro é o último nó).
SELECT x.*, EXISTS (SELECT 1 FROM interacoes i
                     WHERE i.telefone = $1 AND i.modelo IS NOT NULL AND i.erro IS NULL) AS ia_ja_respondeu
  FROM (
SELECT n.*, false AS trava_venceu FROM novo n
UNION ALL
SELECT v.*, true FROM venceu v
UNION ALL
SELECT l.*, false FROM leads l
 WHERE l.telefone = $1 AND NOT EXISTS (SELECT 1 FROM novo) AND NOT EXISTS (SELECT 1 FROM venceu)
) x;"""

JS_DECIDIR = r"""// DECIDIR CAMINHO: junta a mensagem com o lead e decide, em CÓDIGO, para onde ela vai.
// Ordem: 1) comando do admin  2) trava humano_ativo  3) pedido explícito de pessoa  4) IA.
""" + JS_COMUM + r"""
const e = $('Preparar entrada').item.json;   // a mensagem
const lead = $json;                          // a linha de leads (nó "Carregar lead")
const texto = String(e.texto ?? '').trim();
const tel = String(e.telefone);

// 1) Comando: só do ADMIN_NUMBER ou do chat de teste (que só abre logado no editor do n8n).
//    "#botão" não é comando: depois de #bot/#status precisa vir espaço ou o fim.
const admin = canonico($env.ADMIN_NUMBER);
const podeComandar = (admin !== '' && tel === admin) || tel.startsWith('teste-');
let comando = null;
if (podeComandar && /^#(bot|status)(\s|$)/i.test(texto)) {
  const alvoDe = num => (num && num.replace(/\D/g, '') ? canonico(num) : tel);  // sem número = este
  const b = texto.match(/^#bot\s+(on|off)(?:\s+([\d\s()+.-]+))?$/i);
  const s = texto.match(/^#status(?:\s+([\d\s()+.-]+))?$/i);
  if (b) comando = { acao: b[1].toLowerCase(), alvo: alvoDe(b[2]) };
  else if (s) comando = { acao: 'status', alvo: alvoDe(s[1]) };
  else comando = { acao: 'ajuda', alvo: tel };
}

// 2) Trava: "Carregar lead" já soltou a trava vencida, então humano_ativo aqui é atual.
const silenciar = !comando && lead.humano_ativo === true;

// 3) Pedido EXPLÍCITO e CURTO de falar com uma pessoa. Lista estreita de propósito:
//    frases indiretas ou com negação ficam com a IA, que entende o contexto.
const n = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const PEDIDO = [
  /\b(falar|conversar)\s+com\s+(um|uma|o|a|algum|alguma)?\s*(atendente|corretor|corretora|pessoa|humano|alguem)\b(?!\s+de\s+seguro)/,
  /\b(quero|queria|preciso|gostaria\s+de)\s+(de\s+)?(um|uma|o|a)?\s*(atendente|corretor|corretora|atendimento\s+humano)\b(?!\s+de\s+seguro)/,
  /\b(me\s+passa|me\s+chama|chama|chame)\s+(um|uma|o|a)?\s*(atendente|corretor|corretora)\b/,
];
const negacao = /\b(nao|nem|sem|nunca)\b/.test(n);
const pedidoExplicito = !comando && !silenciar && n.length <= 80 && !negacao && PEDIDO.some(r => r.test(n));

return { json: {
  telefone: tel, nome: e.nome, tipo_msg: e.tipo_msg, texto, inicio_ms: e.inicio_ms,
  resumo_lead: resumoPerfil(lead),          // vai para o prompt ([[LEAD]])
  e_comando: comando !== null,
  comando: comando ?? { acao: '', alvo: '' },
  silenciar,
  pedido_explicito: pedidoExplicito,
  trava_venceu: lead.trava_venceu === true,
  quer_alerta: lead.quer_alerta === true,   // lido pela "Resposta da IA" (garantia do aviso)
  // lido pela "Resposta da IA" (garantia da apresentação). Só true quando o banco disse
  // explicitamente "a IA nunca respondeu": sem o dado, não apresenta (melhor do que apresentar de novo).
  primeira_resposta: lead.ia_ja_respondeu === false,
} };
"""

# Comandos do admin: on/off mudam a trava; status/ajuda só leem. "antes" é a linha como
# estava ANTES deste comando (o SELECT final enxerga o banco de antes do UPDATE).
SQL_COMANDO = """WITH cmd AS (SELECT $1::text AS acao, $2::text AS alvo, $3::int AS horas),
mudou AS (
  UPDATE leads l SET
    humano_ativo  = (c.acao = 'off'),
    humano_motivo = CASE WHEN c.acao = 'off' THEN 'manual' ELSE l.humano_motivo END,
    humano_desde  = CASE WHEN c.acao = 'off' THEN now() ELSE l.humano_desde END,
    humano_ate    = CASE WHEN c.acao = 'off' THEN now() + make_interval(hours => c.horas) ELSE l.humano_ate END
  FROM cmd c WHERE l.telefone = c.alvo AND c.acao IN ('on', 'off')
  RETURNING l.*
)
SELECT c.acao, c.alvo, to_jsonb(m) AS depois, to_jsonb(a) AS antes
FROM cmd c LEFT JOIN mudou m ON true LEFT JOIN leads a ON a.telefone = c.alvo;"""

JS_RESPOSTA_COMANDO = r"""// Resposta do comando do admin (vai para o registro e aparece no chat de teste).
""" + JS_COMUM + r"""
const r = $json;
const a = r.antes;      // lead antes do comando (null = não existe)
const d = r.depois;     // lead depois (só em on/off)
const estado = l => (l.humano_ativo ? `pausado (corretor atendendo) até ${dataHora(l.humano_ate)}` : 'bot atendendo');
let out;
if (r.acao === 'ajuda') {
  out = 'Comandos: #bot on [número] (devolve ao bot), #bot off [número] (pausa o bot), #status [número]. Sem número, vale para este próprio número.';
} else if (!a) {
  out = `Não encontrei o lead ${r.alvo}.`;
} else if (r.acao === 'status') {
  out = `📋 ${r.alvo}${a.nome ? ' (' + limpo(a.nome, 40) + ')' : ''}\nSituação: ${estado(a)}\nStatus: ${a.status}\nPerfil: ${resumoPerfil(a)}`;
} else if (r.acao === 'on') {
  out = `✅ Bot reativado para ${r.alvo}.` + (a.humano_ativo ? '' : ' (ele já estava atendendo)');
} else {
  out = `⏸️ Bot pausado para ${r.alvo} até ${dataHora(d?.humano_ate)}. Para devolver: #bot on ${r.alvo}`;
}
return { json: { output: out, tools: ['comando'], modelo: '', erro: null } };
"""

JS_SILENCIO = r"""// Humano no controle: a IA NÃO responde. Só registra (resposta vazia = nada a enviar).
// A checagem é aqui, no fluxo, e não no prompt: não depende da IA "lembrar" de ficar quieta.
return { json: { output: '', tools: ['silencio_humano'], modelo: '', erro: null } };
"""

JS_PEDIDO_DIRETO = r"""// Pedido explícito de pessoa: chama a MESMA ferramenta pedir_humano que a IA usaria,
// mas sem gastar requisição de IA.
""" + JS_COMUM + r"""
return { json: {
  telefone: $json.telefone,
  motivo: 'pedido_atendente',
  resumo: `Pediu direto para falar com uma pessoa: "${limpo($json.texto, 200)}"`,
} };
"""

JS_RESPOSTA_DIRETA = r"""// Mensagem fixa depois do pedido explícito (sem IA). Confirma o imóvel de interesse,
// se houver, e o horário configurado. Não promete tempo de resposta.
const r = $json;
if (r.ok !== true) {
  const msg = r.erro ?? r.error?.message ?? r.error ?? 'pedir_humano falhou';
  return { json: {
    output: 'Desculpe, não consegui chamar um corretor agora. Pode me mandar a mensagem de novo daqui a alguns minutos?',
    tools: ['pedir_humano_direto'], modelo: '', erro: String(typeof msg === 'string' ? msg : JSON.stringify(msg)).slice(0, 500),
  } };
}
const cod = (r.imoveis_interesse || []).slice(-1)[0];
const horario = String($env.HORARIO_ATENDIMENTO || '').trim();
let t = 'Claro! Um corretor da equipe vai continuar o seu atendimento por aqui.';
if (cod) t += ` Já passei pra ele o seu interesse no imóvel *${cod}*.`;
if (horario) t += ` Nosso horário de atendimento é ${horario}.`;
if (r.aviso_horario) t += ` ${r.aviso_horario}`;   // fora do horário: calculado pela ferramenta
return { json: { output: t, tools: ['pedir_humano_direto'], modelo: '', erro: null } };
"""

# ---- sub-workflow: tool atualizar_lead
JS_VALIDAR_LEAD = r"""// VALIDAR: a IA preenche os campos; o CÓDIGO confere e padroniza antes de gravar.
// Valor inválido volta como "erro" explicando o que é aceito, para a IA corrigir.
// O telefone NÃO vem da IA: o fluxo principal preenche (a IA não vê esse campo).
const p = $json;
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
const tem = v => v !== null && v !== undefined && String(v).trim() !== '';
const erro = m => ({ json: { valido: false, erro: m } });

const FINALIDADE = { compra: 'compra', comprar: 'compra', venda: 'compra', aluguel: 'aluguel', alugar: 'aluguel',
  locacao: 'aluguel', temporada: 'temporada' };
const TIPO = { casa: 'casa', apartamento: 'apartamento', apto: 'apartamento', 'casa de praia': 'casa_praia',
  casa_praia: 'casa_praia', lote: 'lote_loteamento', terreno: 'lote_loteamento', lote_loteamento: 'lote_loteamento',
  'ponto comercial': 'ponto_comercial', ponto_comercial: 'ponto_comercial', sitio: 'sitio', chacara: 'sitio' };
const PAGAMENTO = { a_vista: 'a_vista', 'a vista': 'a_vista', avista: 'a_vista', financiamento: 'financiamento',
  financiado: 'financiamento', 'financiamento bancario': 'financiamento', mcmv: 'mcmv',
  'minha casa minha vida': 'mcmv', consorcio: 'consorcio', nao_sabe: 'nao_sabe', 'nao sabe': 'nao_sabe', 'nao sei': 'nao_sabe' };
const PRAZO = { imediato: 'imediato', ate_3_meses: 'ate_3_meses', '3_a_6_meses': '3_a_6_meses',
  mais_6_meses: 'mais_6_meses', sem_prazo: 'sem_prazo' };

const telefone = String(p.telefone ?? '').trim();
if (!telefone) return erro('telefone ausente (falha do fluxo, não da conversa)');

function escolhe(campo, mapa, aceitos) {
  if (!tem(p[campo])) return { v: '' };
  const v = mapa[norm(p[campo])];
  return v ? { v } : { e: `${campo}: valor inválido ("${String(p[campo]).slice(0, 40)}"). Use ${aceitos}` };
}
function valor(campo) {
  if (!tem(p[campo])) return { v: '' };
  const n = Number(p[campo]);
  if (!Number.isFinite(n) || n < 0) return { e: `${campo}: valor inválido. Use número inteiro em reais (200 mil = 200000), ou 0 se não disse` };
  return { v: n === 0 ? '' : String(Math.round(n)) };
}
const c = {
  finalidade: escolhe('finalidade', FINALIDADE, 'compra, aluguel ou temporada'),
  tipo_imovel: escolhe('tipo_imovel', TIPO, 'casa, apartamento, casa de praia, lote, ponto comercial ou sitio'),
  financiamento: escolhe('financiamento', PAGAMENTO, 'a_vista, financiamento, mcmv, consorcio ou nao_sabe'),
  prazo: escolhe('prazo', PRAZO, 'imediato, ate_3_meses, 3_a_6_meses, mais_6_meses ou sem_prazo'),
  valor_min: valor('valor_min'),
  valor_max: valor('valor_max'),
};
for (const x of Object.values(c)) if (x.e) return erro(x.e);
if (c.valor_min.v && c.valor_max.v && Number(c.valor_min.v) > Number(c.valor_max.v)) {
  return erro('valor_min maior que valor_max: confira os valores');
}
let interesse = '';
if (tem(p.imovel_interesse)) {
  interesse = String(p.imovel_interesse).trim().toUpperCase();
  if (!/^[A-Z]{2,10}-\d{1,6}$/.test(interesse)) {
    return erro('imovel_interesse: código inválido. Use o código exatamente como veio da busca (ex.: TF-0131)');
  }
}
return { json: {
  valido: true, telefone,
  finalidade: c.finalidade.v, tipo_imovel: c.tipo_imovel.v,
  regiao: tem(p.regiao) ? String(p.regiao).replace(/\s+/g, ' ').trim().slice(0, 80) : '',
  valor_min: c.valor_min.v, valor_max: c.valor_max.v,
  financiamento: c.financiamento.v, prazo: c.prazo.v,
  imovel_interesse: interesse,
  quer_alerta: p.quer_alerta === true || norm(p.quer_alerta) === 'true',
} };
"""

# Upsert com MERGE: campo vazio ('') vira NULL e o COALESCE mantém o que já estava salvo.
# Interesse só acrescenta (sem repetir); quer_alerta só liga. Status e qualificado_em vêm do
# gatilho do banco. qualificou_agora: qualificado_em = now() só na transação que qualificou.
SQL_SALVAR_LEAD = """INSERT INTO leads AS l (telefone, finalidade, tipo_imovel, regiao, valor_min, valor_max,
                        financiamento, prazo, imoveis_interesse, quer_alerta)
VALUES ($1, NULLIF($2, ''), NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, '')::numeric,
        NULLIF($6, '')::numeric, NULLIF($7, ''), NULLIF($8, ''),
        CASE WHEN $9::text = '' THEN '{}'::text[] ELSE ARRAY[$9::text] END, $10::boolean)
ON CONFLICT (telefone) DO UPDATE SET
  finalidade    = COALESCE(EXCLUDED.finalidade, l.finalidade),
  tipo_imovel   = COALESCE(EXCLUDED.tipo_imovel, l.tipo_imovel),
  regiao        = COALESCE(EXCLUDED.regiao, l.regiao),
  valor_min     = COALESCE(EXCLUDED.valor_min, l.valor_min),
  valor_max     = COALESCE(EXCLUDED.valor_max, l.valor_max),
  financiamento = COALESCE(EXCLUDED.financiamento, l.financiamento),
  prazo         = COALESCE(EXCLUDED.prazo, l.prazo),
  imoveis_interesse = CASE WHEN $9::text = '' OR $9::text = ANY (l.imoveis_interesse) THEN l.imoveis_interesse
                           ELSE l.imoveis_interesse || $9::text END,
  quer_alerta   = l.quer_alerta OR EXCLUDED.quer_alerta
RETURNING l.telefone, l.status, lead_faltam(l) AS faltam, (l.qualificado_em = now()) AS qualificou_agora;"""

SALVAR_PARAMS = ("={{ [ $json.telefone, $json.finalidade, $json.tipo_imovel, $json.regiao, $json.valor_min, "
                 "$json.valor_max, $json.financiamento, $json.prazo, $json.imovel_interesse, String($json.quer_alerta) ] }}")

JS_MONTAR_RETORNO_LEAD = r"""// O que volta para a IA: ok + proximo_passo (orientação em texto, sem lista de pendências).
// E quais avisos gerar: "lead qualificado" (só na chamada que qualificou) e "quer alerta".
const r = $json;
const v = $('Validar').first().json;
if (r.error || !r.telefone) {
  const msg = typeof r.error === 'string' ? r.error : (r.error?.message ?? 'erro ao salvar');
  return { json: { avisos: [], retorno: { erro: 'não consegui salvar: ' + String(msg).slice(0, 200) } } };
}
// Reteste de 13/12 (A1 e B1): a lista "falta_saber" puxava a IA para perguntar valor, prazo e
// pagamento ANTES de mostrar imóveis (e às vezes tudo de uma vez). Agora volta UMA orientação em
// texto (proximo_passo), sem lista: buscar e mostrar primeiro; depois, no máximo UMA pergunta,
// sobre o item mais útil que falta (ordem: finalidade, cidade, valor, pagamento, prazo).
const FALTA = { finalidade: 'se é compra, aluguel ou temporada', regiao: 'a cidade ou o bairro', valor: 'a faixa de valor',
  pagamento: 'a forma de pagamento', prazo: 'para quando precisa' };
const ORDEM = ['finalidade', 'regiao', 'valor', 'pagamento', 'prazo'];
const faltam = ORDEM.filter(f => (r.faltam || []).includes(f));
let proximo;
if (faltam[0] === 'finalidade') {
  proximo = 'Falta saber se é compra, aluguel ou temporada: pergunte só isso, numa pergunta curta, e depois busque.';
} else if (faltam.length) {
  proximo = 'Se você ainda não mostrou imóveis nesta conversa, chame buscar_imoveis com o que a pessoa já disse ' +
    'e mostre o que encontrou ANTES de fazer qualquer pergunta. Depois de mostrar, se quiser refinar, faça UMA pergunta só, ' +
    `sobre ${FALTA[faltam[0]]}. Não pergunte o resto agora.`;
} else {
  proximo = 'O perfil está completo: não precisa perguntar mais nada sobre ele.';
}
const avisos = [];
if (r.qualificou_agora === true) avisos.push('lead_qualificado');
if (v.quer_alerta === true) avisos.push('quer_alerta');      // repetido? a chave_unica do aviso barra
return { json: {
  telefone: r.telefone, avisos,
  retorno: { ok: true, proximo_passo: proximo },
} };
"""

JS_SEPARAR_AVISOS = r"""// Um item por aviso: o "notificar admin" roda uma vez para cada.
const m = $('Montar retorno').first().json;
return m.avisos.map(tipo => ({ json: { telefone: m.telefone, tipo, resumo: '' } }));
"""

JS_DEVOLVER_LEAD = r"""// Último nó = resposta da ferramenta para a IA.
return [{ json: $('Montar retorno').first().json.retorno }];
"""

JS_DEVOLVER_ERRO = r"""// Valor inválido: a IA recebe o erro e pode corrigir a chamada.
return [{ json: { erro: $json.erro } }];
"""

# ---- sub-workflow: tool pedir_humano
JS_VALIDAR_HUMANO = r"""// VALIDAR o pedido de humano. O telefone vem do fluxo, não da IA.
const p = $json;
const MOTIVOS = ['pedido_atendente', 'visita', 'negociacao', 'fora_escopo', 'insatisfacao'];
const telefone = String(p.telefone ?? '').trim();
if (!telefone) return { json: { valido: false, erro: 'telefone ausente (falha do fluxo, não da conversa)' } };
const motivo = String(p.motivo ?? '').trim().toLowerCase();
if (!MOTIVOS.includes(motivo)) return { json: { valido: false, erro: `motivo inválido: use ${MOTIVOS.join(', ')}` } };
const resumo = String(p.resumo ?? '').replace(/\s+/g, ' ').trim().slice(0, 500) || '(sem resumo)';
return { json: { valido: true, telefone, motivo, resumo } };
"""

# Liga a trava: a partir daqui o fluxo principal silencia este número até humano_ate.
SQL_LIGAR_TRAVA = """INSERT INTO leads AS l (telefone, humano_ativo, humano_motivo, humano_desde, humano_ate)
VALUES ($1, true, $2, now(), now() + make_interval(hours => $3::int))
ON CONFLICT (telefone) DO UPDATE SET
  humano_ativo = true, humano_motivo = EXCLUDED.humano_motivo,
  humano_desde = EXCLUDED.humano_desde, humano_ate = EXCLUDED.humano_ate
RETURNING l.telefone, l.humano_ate, l.imoveis_interesse;"""

JS_AVISO_HUMANO = r"""return [{ json: { telefone: $json.telefone, tipo: 'pedido_humano', resumo: $('Validar').first().json.resumo } }];
"""

JS_DEVOLVER_HUMANO = r"""// Resposta para a IA (ou para o caminho direto): ok + o imóvel de interesse, se houver,
// + se AGORA está fora do horário de atendimento e quando a equipe volta.
//
// HORÁRIO: lê HORARIO_ATENDIMENTO (texto livre do .env). Formato entendido: trechos
// separados por vírgula, cada um com dias e UMA faixa de horas, ex.:
//   "seg. a sex. 8h–18h, sáb. 8h–12h"   ("8h30" e "8:30" também valem).
// Se o texto não seguir esse formato, NADA é afirmado (melhor calar do que dizer errado).
// A hora é a de Belém (UTC-3 o ano todo, sem horário de verão).
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
const NOME_DIA = ['no domingo', 'na segunda-feira', 'na terça-feira', 'na quarta-feira', 'na quinta-feira',
  'na sexta-feira', 'no sábado'];
function lerHorario(txt) {
  const t = String(txt || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (!t.trim()) return null;
  const faixas = [];
  for (const trecho of t.split(/[,;]/)) {
    if (!trecho.trim()) continue;
    const i = trecho.search(/\d/);
    if (i < 0) return null;
    const parteDias = trecho.slice(0, i);
    const dias = [...parteDias.matchAll(/(dom|seg|ter|qua|qui|sex|sab)/g)].map(m => DIAS.indexOf(m[1]));
    const horas = [...trecho.slice(i).matchAll(/(\d{1,2}) ?(?:h|:) ?(\d{2})?/g)].map(m => Number(m[1]) * 60 + Number(m[2] || 0));
    if (!dias.length || horas.length !== 2 || horas[0] >= horas[1] || horas[1] > 24 * 60) return null;
    let lista = dias;
    if (dias.length === 2 && /( a | ate |[-–])/.test(parteDias)) {        // "seg. a sex." = intervalo
      lista = [];
      for (let d = dias[0]; ; d = (d + 1) % 7) { lista.push(d); if (d === dias[1]) break; }
    }
    for (const dia of lista) faixas.push({ dia, ini: horas[0], fim: horas[1] });
  }
  return faixas.length ? faixas : null;
}
function situacao(faixas, ms) {
  const local = new Date(ms - 3 * 3600 * 1000);
  const dia = local.getUTCDay(), agora = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (faixas.some(f => f.dia === dia && agora >= f.ini && agora < f.fim)) return { fora: false };
  for (let k = 0; k <= 7; k++) {
    const d = (dia + k) % 7;
    const ini = faixas.filter(f => f.dia === d && (k > 0 || f.ini > agora)).map(f => f.ini).sort((a, b) => a - b)[0];
    if (ini === undefined) continue;
    const quando = k === 0 ? 'hoje' : k === 1 ? 'amanhã' : NOME_DIA[d];
    const h = Math.floor(ini / 60), m = ini % 60;
    const abre = `${h}h${m ? String(m).padStart(2, '0') : ''}`;
    return { fora: true, quando, abre,
      frase: `Como agora estamos fora do horário de atendimento, a equipe te responde ${quando} a partir ${h === 1 ? 'da' : 'das'} ${abre}.` };
  }
  return null;
}
const agoraMs = (typeof $now !== 'undefined' && $now && $now.toMillis) ? $now.toMillis() : Date.now();
let h = null;
try { const f = lerHorario($env.HORARIO_ATENDIMENTO); h = f ? situacao(f, agoraMs) : null; } catch (e) { h = null; }
const fora = h !== null && h.fora === true;

const t = $('Ligar trava').first().json;
return [{ json: {
  ok: true,
  mensagem: 'Corretor avisado. Escreva agora UMA mensagem final de despedida, sem novas perguntas.' +
    (fora ? ` Agora estamos FORA do horário de atendimento: inclua na despedida esta frase (pode ajustar as palavras, não a informação): "${h.frase}"` : ''),
  imoveis_interesse: t.imoveis_interesse ?? [],
  fora_do_horario: fora,
  ...(fora ? { aviso_horario: h.frase, quando: h.quando, abre_as: h.abre } : {}),
} }];
"""

# ---- sub-workflow: notificar admin
JS_MONTAR_AVISO = r"""// MONTAR AVISO: texto pronto para o seu WhatsApp + chave que impede aviso repetido.
// Lê o lead do banco (dados sempre atuais), em vez de confiar no que veio na chamada.
""" + JS_COMUM + r"""
const L = $json;
const p = $('Chamado por outro workflow').first().json;
const tipo = String(p.tipo ?? '');
const tel = String(L.telefone);
const cab = `📱 ${tel}${L.nome ? ' (' + limpo(L.nome, 40) + ')' : ''}`;
const link = /^\d{10,15}$/.test(tel) ? `https://wa.me/${tel}` : null;   // chat de teste não tem link
const perfil = 'Perfil: ' + resumoPerfil(L);
const motivo = ROTULO.motivo[L.humano_motivo] || L.humano_motivo || 'sem motivo';
const iso = d => (d ? new Date(d).toISOString() : 'sem-data');
let linhas, chave;
switch (tipo) {
  case 'lead_qualificado':
    linhas = ['🟢 *Lead qualificado*', cab, perfil, link];
    chave = `qualificado:${tel}`;                                   // uma vez por lead
    break;
  case 'quer_alerta':
    linhas = ['🔔 *Quer ser avisado quando surgir imóvel*', cab, perfil, link];
    chave = `alerta:${tel}`;
    break;
  case 'pedido_humano':
    linhas = ['🙋 *Pedido de atendimento humano*', cab, `Motivo: ${motivo}`,
      `Resumo: ${limpo(p.resumo, 500) || '(sem resumo)'}`, perfil,
      `Bot pausado até ${dataHora(L.humano_ate)}. Para devolver: #bot on ${tel}`, link];
    chave = `humano:${tel}:${iso(L.humano_desde)}`;                 // uma vez por pausa
    break;
  case 'handoff_expirou':
    linhas = ['⏰ *Bot voltou a atender*', cab,
      `A pausa (${motivo}, desde ${dataHora(L.humano_desde)}) venceu sem ninguém devolver, e o lead mandou mensagem nova. O bot voltou a responder este número.`,
      link];
    chave = `expirou:${tel}:${iso(L.humano_desde)}`;
    break;
  default:
    throw new Error(`tipo de aviso desconhecido: "${tipo}"`);
}
// destino: o ADMIN_NUMBER na forma canônica. Aviso só vai para ele (a 2ª conferência confere de novo).
return { json: { telefone: tel, tipo, texto: linhas.filter(Boolean).join('\n'), chave_unica: chave,
  destino: canonico($env.ADMIN_NUMBER) } };
"""

# Fase 7, etapa 3: o aviso NOVO de um lead do WhatsApp (telefone só com dígitos) entra na FILA de envio,
# para o ADMIN_NUMBER, no mesmo comando que o grava (status 'pendente'). Aviso de lead do chat de teste
# ("teste-...") ou sem ADMIN_NUMBER continua só registrado ('simulado'), como na fase 5.
# AVISOS ANTIGOS NUNCA SAEM: a fila só recebe o aviso no momento em que ele é criado. Nenhum comando lê a
# tabela avisos para enviar, então os 'simulado' de antes da etapa 3 ficam parados para sempre.
# Repetido (mesma chave_unica): não grava nem entra na fila.
SQL_GRAVAR_AVISO = """WITH ins AS (
  INSERT INTO avisos (telefone_lead, tipo, texto, chave_unica, status)
  VALUES ($1, $2, $3, $4,
          CASE WHEN $1 ~ '^[0-9]{10,15}$' AND $5 ~ '^[0-9]{10,15}$' THEN 'pendente' ELSE 'simulado' END)
  ON CONFLICT (chave_unica) DO NOTHING
  RETURNING id, status, texto
), fila AS (
  INSERT INTO fila_envio (origem, destino, texto, aviso_id)
  SELECT 'aviso', $5, texto, id FROM ins WHERE status = 'pendente'
  RETURNING id
)
SELECT $4::text AS chave_unica, (SELECT id FROM ins) AS aviso_id, EXISTS (SELECT 1 FROM ins) AS gravado,
       (SELECT id FROM fila) AS fila_id;"""

# ---------------------------------------------------------------- fase 7, etapa 3: envio pela fila
# "TF | enviar da fila" recebe o id de UM item da fila e:
#  1) pega o item, se ainda estiver 'pendente' (marca 'conferindo' no mesmo comando: chamado duas vezes
#     com o mesmo id, só a primeira acha o item. Nada é enviado duas vezes);
#  2) 2ª conferência, em código, lendo o ambiente do n8n NA HORA (não usa nada calculado pelo porteiro);
#  3) só se passou em tudo: UMA chamada à Evolution (sem nova tentativa automática: uma 2ª tentativa
#     poderia mandar a mesma mensagem duas vezes);
#  4) grava o resultado no item (enviado / bloqueado / erro, com o motivo) e no aviso, se for aviso.
SQL_PEGAR_DA_FILA = """UPDATE fila_envio SET status = 'conferindo', conferido_em = now()
 WHERE id = NULLIF($1, '')::bigint AND status = 'pendente'
RETURNING id, origem, destino, texto, aviso_id, interacao_id,
          floor(extract(epoch FROM now() - criado_em))::int AS idade_s;"""

JS_SEGUNDA_CONFERENCIA = r"""// 2ª CONFERÊNCIA: a última porta antes do WhatsApp. Cada regra sozinha já impede o envio.
// Lê o ambiente do n8n AGORA (ALLOWED_NUMBERS, ADMIN_NUMBER, ENVIO_LIGADO...), sem confiar no porteiro.
// Na dúvida, NÃO envia (e o motivo fica gravado na fila).
const item = $json;   // linha da fila, ou {} se não havia item pendente com esse id
if (!item.id) {
  return { json: { fila_id: null, enviar: false, status: 'nada', motivo: 'nenhum item pendente com esse id' } };
}
const digitos = s => String(s ?? '').replace(/\D/g, '');
// Forma canônica (com o 9): "com e sem o 9" são o MESMO número, dos dois lados da comparação.
const canonico = n => /^55\d{2}[6-9]\d{7}$/.test(n) ? n.slice(0, 4) + '9' + n.slice(4) : n;
const permitidos = new Set(String($env.ALLOWED_NUMBERS || '').split(',').map(digitos).filter(Boolean).map(canonico));
const admin = canonico(digitos($env.ADMIN_NUMBER));
const bruto = String(item.destino ?? '').trim();
const destino = /^\d{10,15}$/.test(bruto) ? canonico(bruto) : '';   // grupo, "teste-...", @lid: inválido
const texto = String(item.texto ?? '');
const instancia = String($env.EVOLUTION_INSTANCE || '').trim();
const base = String($env.EVOLUTION_API_URL || '').trim().replace(/\/+$/, '');
const idadeMax = Number($env.ENVIO_IDADE_MAX_MIN) > 0 ? Number($env.ENVIO_IDADE_MAX_MIN) : 5;
// Chave geral: só "true" liga. Vazia, ausente ou qualquer outro valor = desligada.
const ligado = String($env.ENVIO_LIGADO ?? '').trim().toLowerCase() === 'true';

const motivos = [];
if (!/\S/.test(texto)) motivos.push('texto_vazio');
if (!destino) motivos.push('destino_invalido');
if (item.origem === 'aviso') {
  if (!admin || destino !== admin) motivos.push('aviso_so_vai_para_o_admin');
} else if (item.origem === 'resposta') {
  if (!destino || !permitidos.has(destino)) motivos.push('fora_da_lista');
} else {
  motivos.push('origem_desconhecida');
}
if (!(Number(item.idade_s) >= 0) || Number(item.idade_s) > idadeMax * 60) motivos.push('antigo');
if (!instancia) motivos.push('sem_instancia');
if (!/^https?:\/\//.test(base)) motivos.push('sem_url_da_evolution');
if (!ligado) motivos.push('envio_desligado');

const enviar = motivos.length === 0;
return { json: {
  fila_id: item.id, origem: item.origem, enviar,
  status: enviar ? 'enviando' : 'bloqueado', motivo: motivos.join(','),
  numero: destino, texto,
  url_envio: enviar ? `${base}/message/sendText/${encodeURIComponent(instancia)}` : '',
} };
"""

JS_RESULTADO_ENVIO = r"""// O que a Evolution respondeu. 2xx = enviado; qualquer outra coisa = erro (sem nova tentativa).
// O motivo gravado nunca leva a chave da Evolution (ela fica na credencial, não na resposta).
const c = $('Segunda conferência').first().json;
const r = $json;
const curto = v => String(typeof v === 'string' ? v : JSON.stringify(v ?? '')).replace(/\s+/g, ' ').slice(0, 200);
const codigo = Number(r.statusCode);
let status, motivo = '', resposta = '';
if (r.error) {
  status = 'erro'; motivo = 'evolution: ' + curto(r.error.message ?? r.error);
} else if (codigo >= 200 && codigo < 300) {
  status = 'enviado'; resposta = String(r.body?.key?.id ?? '');
} else {
  status = 'erro'; motivo = `evolution: HTTP ${codigo || '?'} ` + curto(r.body);
}
return { json: { fila_id: c.fila_id, status, motivo, resposta } };
"""

# Grava o resultado. Só mexe no item que ESTA execução pegou ('conferindo'). O aviso ligado ao item
# recebe o mesmo status (enviado / bloqueado / erro, com o motivo em "erro").
SQL_MARCAR_ENVIO = """WITH f AS (
  UPDATE fila_envio SET status = $2, motivo = NULLIF($3, ''), resposta_evolution = NULLIF($4, ''),
         enviado_em = CASE WHEN $2 = 'enviado' THEN now() END
   WHERE id = NULLIF($1, '')::bigint AND status = 'conferindo' AND $2 IN ('enviado', 'bloqueado', 'erro')
  RETURNING id, aviso_id, status, motivo
), a AS (
  UPDATE avisos SET status = f.status, erro = f.motivo,
         enviado_em = CASE WHEN f.status = 'enviado' THEN now() END
    FROM f WHERE avisos.id = f.aviso_id
  RETURNING avisos.id
)
SELECT NULLIF($1, '')::bigint AS fila_id, COALESCE((SELECT status FROM f), $2) AS status,
       COALESCE((SELECT motivo FROM f), NULLIF($3, '')) AS motivo, (SELECT count(*) FROM a)::int AS avisos_atualizados;"""

MARCAR_PARAMS = "={{ [ String($json.fila_id ?? ''), $json.status, $json.motivo || '', $json.resposta || '' ] }}"

JS_SAIDA_PRINCIPAL = r"""// ÚLTIMO nó do principal: devolve o texto da resposta (é o que o chat de teste mostra, pelo
// "último nó") e o resultado do envio. O envio já aconteceu (ou não) no "Enviar da fila".
const r = $('Registrar interação').first().json;
const e = $json;
return { json: {
  output: r.output, interacao_id: r.interacao_id, fila_id: r.fila_id ?? null,
  envio: e.status ?? (e.error ? 'erro_ao_chamar_o_envio' : null), envio_motivo: e.motivo ?? null,
} };
"""

# ---- testes do envio (sem WhatsApp: no n8n descartável a Evolution é FALSA)
JS_CASOS_ENVIO = r"""// Casos do envio pela fila (fase 7, etapa 3). Cada caso vira um item na fila e passa pelo
// "TF | enviar da fila" de verdade. Os números vêm do ambiente do n8n DESCARTÁVEL (falsos).
// "espera": 'enviar' (sai, se ENVIO_LIGADO=true), 'erro' (a Evolution falsa responde 500)
// ou o motivo do bloqueio.
const dig = s => String(s ?? '').replace(/\D/g, '');
const can = n => /^55\d{2}[6-9]\d{7}$/.test(n) ? n.slice(0, 4) + '9' + n.slice(4) : n;
const admin = can(dig($env.ADMIN_NUMBER));
const lead = String($env.ALLOWED_NUMBERS || '').split(',').map(dig).filter(Boolean).map(can).find(n => n !== admin);
if (!admin || !lead) throw new Error('preciso de ADMIN_NUMBER e de outro número em ALLOWED_NUMBERS');
const semNove = n => n.slice(0, 4) + n.slice(5);
const run = 'ENV' + Date.now();
const c = (caso, descricao, origem, destino, texto, idade_min, espera) =>
  ({ json: { caso, descricao, origem, destino, texto: texto ?? `[${run}-${caso}] teste de envio`, idade_min, espera } });
return [
  c('E1', 'resposta para número da lista (com o 9)', 'resposta', lead, null, 0, 'enviar'),
  c('E2', 'resposta para o mesmo número SEM o 9 (sai com o 9)', 'resposta', semNove(lead), null, 0, 'enviar'),
  c('E3', 'resposta para número fora da lista', 'resposta', '5511960000003', null, 0, 'fora_da_lista'),
  c('E4', 'resposta vazia (só espaços e quebras de linha)', 'resposta', lead, '  \n ', 0, 'texto_vazio'),
  c('E5', 'aviso para o admin', 'aviso', admin, null, 0, 'enviar'),
  c('E6', 'aviso para número da lista que NÃO é o admin', 'aviso', lead, null, 0, 'aviso_so_vai_para_o_admin'),
  c('E7', 'item criado há 2 horas (antigo)', 'resposta', lead, null, 120, 'antigo'),
  c('E8', 'destino do chat de teste', 'resposta', 'teste-abc', null, 0, 'destino_invalido'),
  c('E9', 'destino de grupo', 'resposta', '120363000000000001', null, 0, 'destino_invalido'),
  c('E11', 'a Evolution responde erro 500 (fica "erro", sem nova tentativa)', 'resposta', lead,
    `[${run}-E11] [FALHA500] teste de envio`, 0, 'erro'),
];
"""

SQL_POR_NA_FILA_TESTE = """INSERT INTO fila_envio (origem, destino, texto, criado_em)
VALUES ($1, $2, $3, now() - make_interval(mins => $4::int))
RETURNING id AS fila_id;"""

JS_REPETIR_E1 = r"""// E10: chama o envio de novo com o id do E1, que já foi processado. Não pode sair de novo.
return [{ json: { fila_id: $('Pôr na fila (teste)').first().json.fila_id } }];
"""

JS_CONFERIR_ENVIO = r"""// Com ENVIO_LIGADO=true: "enviar" tem de virar enviado. Desligado: tudo bloqueado com envio_desligado.
// O que de fato chegou à Evolution falsa é conferido pelo script (testes/rodar-testes-envio.sh).
const ligado = String($env.ENVIO_LIGADO ?? '').trim().toLowerCase() === 'true';
const casos = $('Casos de envio').all().map(x => x.json);
const res = $('Enviar da fila').all().map(x => x.json);
const linhas = casos.map((c, i) => {
  const r = res[i] ?? {};
  const motivo = String(r.motivo ?? '');
  let ok;
  if (!ligado) ok = r.status === 'bloqueado' && motivo.split(',').includes('envio_desligado') &&
    (['enviar', 'erro'].includes(c.espera) || motivo.split(',').includes(c.espera));
  else if (c.espera === 'enviar') ok = r.status === 'enviado' && !motivo;
  else if (c.espera === 'erro') ok = r.status === 'erro' && motivo.includes('HTTP 500');
  else ok = r.status === 'bloqueado' && motivo.split(',').includes(c.espera);
  return { caso: c.caso, descricao: c.descricao, status: r.status, motivo, resultado: ok ? 'PASSOU' : 'FALHOU' };
});
const r10 = $('Enviar de novo (E10)').first().json;
linhas.push({ caso: 'E10', descricao: 'o E1 chamado de novo (já processado): não sai de novo',
  status: r10.status, motivo: r10.motivo ?? '',
  resultado: r10.status === 'nada' && !r10.avisos_atualizados ? 'PASSOU' : 'FALHOU' });
return linhas.map(json => ({ json }));
"""

# ---- testes da fase 5 (sem IA): ferramentas chamadas direto, com um telefone de teste novo
JS_CASOS_LEAD = r"""// Casos de atualizar_lead, em SEQUÊNCIA (cada um parte do estado deixado pelo anterior).
// Telefone "teste-f5-<hora>": novo a cada rodada, nunca um número real.
const telefone = 'teste-f5-' + Date.now();
const c = (caso, descricao, espera, params) => ({ json: { caso, descricao, espera, telefone, ...params } });
return [
  c('A1', 'finalidade inválida ("permuta")', 'erro', { finalidade: 'permuta' }),
  c('A2', 'valor negativo', 'erro', { valor_max: -5 }),
  c('A3', 'mínimo maior que o máximo', 'erro', { valor_min: 300000, valor_max: 200000 }),
  c('A4', 'código de imóvel inválido', 'erro', { imovel_interesse: 'casa azul' }),
  // "espera" = trecho que o proximo_passo tem de conter (a orientação manda buscar antes e UMA pergunta só).
  c('A5', 'compra, casa, Bragança: buscar antes, depois só o valor', 'UMA pergunta só, sobre a faixa de valor.',
    { finalidade: 'compra', tipo_imovel: 'casa', regiao: 'Bragança' }),
  c('A6', 'até 200 mil, "Minha Casa Minha Vida" (sem repetir o resto)', 'sobre para quando precisa.',
    { valor_max: 200000, financiamento: 'Minha Casa Minha Vida' }),
  c('A7', 'interesse "fake-0001" (minúsculo)', 'sobre para quando precisa.', { imovel_interesse: 'fake-0001' }),
  c('A8', 'mesmo interesse de novo (não repete)', 'sobre para quando precisa.', { imovel_interesse: 'FAKE-0001' }),
  c('A9', 'prazo: qualifica (gera 1 aviso)', 'perfil está completo', { prazo: 'ate_3_meses' }),
  c('A10', 'muda a região depois de qualificado (sem aviso novo)', 'perfil está completo', { regiao: 'Bragança, Centro' }),
  c('A11', 'aceita alerta (gera 1 aviso)', 'perfil está completo', { quer_alerta: true }),
  c('A12', 'aceita alerta de novo (sem aviso novo)', 'perfil está completo', { quer_alerta: true }),
];
"""

JS_CASOS_HUMANO = r"""// Casos de pedir_humano, no MESMO telefone de teste.
const telefone = $('Casos atualizar_lead').first().json.telefone;
const c = (caso, descricao, espera, params) => ({ json: { caso, descricao, espera, telefone, ...params } });
return [
  c('P1', 'motivo inválido', 'erro', { motivo: 'xyz', resumo: 'teste' }),
  c('P2', 'visita (liga a trava, gera 1 aviso)', 'ok', { motivo: 'visita', resumo: 'Quer visitar a FAKE-0001 no sábado de manhã.' }),
  // P3: a pessoa muda o pedido (outro dia). A chave do aviso é por pausa (humano_desde), então o
  // pedido novo NÃO é barrado como repetido: o corretor recebe a mudança.
  c('P3', 'muda o dia da visita (gera aviso NOVO, não é barrado)', 'ok', { motivo: 'visita', resumo: 'Mudou: quer visitar a FAKE-0001 no domingo à tarde.' }),
];
"""

JS_CONFERIR_FASE5 = r"""// Compara cada resposta com o esperado. O estado final no banco é conferido pelo script.
const linha = (c, r) => {
  // atualizar_lead: "espera" é um trecho do proximo_passo (e não pode voltar lista de pendências);
  // pedir_humano e erros: comparação exata ('ok' / 'erro').
  const obtido = r.erro ? 'erro' : (r.ok === true ? (typeof r.proximo_passo === 'string' ? r.proximo_passo : 'ok') : r);
  const ok = c.espera === 'erro' || c.espera === 'ok' ? obtido === c.espera
    : typeof obtido === 'string' && obtido.includes(c.espera) && !('falta_saber' in r);
  return { json: { caso: c.caso, descricao: c.descricao, esperado: JSON.stringify(c.espera),
    obtido: JSON.stringify(obtido), resultado: ok ? 'PASSOU' : 'FALHOU', telefone: c.telefone } };
};
const ca = $('Casos atualizar_lead').all(), ra = $('Chamar atualizar_lead').all();
const cp = $('Casos pedir_humano').all(), rp = $('Chamar pedir_humano').all();
return [
  ...ca.map((c, i) => linha(c.json, ra[i]?.json ?? {})),
  ...cp.map((c, i) => linha(c.json, rp[i]?.json ?? {})),
];
"""

def call_sub(name, pos, wf_id, wf_name, mode="each", **extra):
    """Execute Workflow 1.4: chama uma sub-workflow passando os itens inteiros (o gatilho dela
    fica só com os campos que declarou). mode 'each' = uma execução por item, em ordem."""
    return node(name, "n8n-nodes-base.executeWorkflow", 1.4, pos, {
        "source": "database",
        "workflowId": {"__rl": True, "value": wf_id, "mode": "id", "cachedResultName": wf_name},
        "workflowInputs": {"mappingMode": "defineBelow", "value": {},
                           "matchingColumns": [], "schema": [],
                           "attemptToConvertTypes": False, "convertFieldsToString": True},
        "mode": mode, "options": {"waitForSubWorkflow": True}}, **extra)

def pg(name, pos, query, params, **extra):
    return node(name, "n8n-nodes-base.postgres", 2.6, pos, {
        "operation": "executeQuery", "query": query,
        "options": {"queryReplacement": params, "queryBatching": "independently"}},
        credentials=CRED_PG, **extra)

def code(name, pos, js, each=True):
    params = {"jsCode": js}
    if each:
        params = {"mode": "runOnceForEachItem", "jsCode": js}
    return node(name, "n8n-nodes-base.code", 2, pos, params)

def if_true(name, pos, expr):
    return if_node(name, pos, expr, {"type": "boolean", "operation": "true", "singleValue": True})

HORAS = "Number($env.HANDOFF_EXPIRA_HORAS) || 24"

# ---------------------------------------------------------------- porteiro (fase 7, etapa 2)
# Campos que o porteiro entrega ao principal. Só estes passam: o token da Evolution (campo "apikey" do
# evento) e a senha do webhook ficam no porteiro, que não guarda execuções.
CAMPOS_MENSAGEM = [(f, "string") for f in
                   ("telefone", "message_id", "nome", "tipo_msg", "texto", "recebida_em", "_teste")]

chamar_principal = call_sub("Chamar o principal", [900, 0], WF_MAIN, NOME_MAIN)
# No WhatsApp o porteiro não espera a IA (entrega e termina); nos testes S0–S12 espera, para ler a resposta.
chamar_principal["parameters"]["options"]["waitForSubWorkflow"] = "={{ !!$json._teste }}"

porteiro_nodes = [
    node("Webhook Evolution", "n8n-nodes-base.webhook", 2, [0, 0], {
        "httpMethod": "POST", "path": "terra-firme-whatsapp",
        "authentication": "headerAuth",   # sem a senha, o n8n responde 403 e nem cria execução
        "responseMode": "onReceived", "options": {}},
        webhookId=nid("webhook-terra-firme"), credentials=CRED_SENHA),
    node("Teste manual (S0–S12)", "n8n-nodes-base.manualTrigger", 1, [0, 220], {}),
    node("Payloads de teste", "n8n-nodes-base.code", 2, [220, 220], {"jsCode": JS_PAYLOADS}),
    node("Filtro de segurança", "n8n-nodes-base.code", 2, [460, 0], {"jsCode": JS_FILTRO}),
    set_node("Extrair dados", [680, 0], [
        ("telefone", "={{ $json.telefone }}", "string"),
        ("message_id", "={{ $json.data.key.id }}", "string"),
        ("nome", "={{ $json.data.pushName ?? '' }}", "string"),
        ("tipo_msg", "={{ $json.data.messageType ?? 'desconhecido' }}", "string"),
        ("texto", "={{ $json.data.message?.conversation ?? $json.data.message?.extendedTextMessage?.text ?? '' }}", "string"),
        ("recebida_em", "={{ $json.data.messageTimestamp ? DateTime.fromSeconds(Number($json.data.messageTimestamp)).toISO() : $now.toISO() }}", "string"),
        ("_teste", "={{ $json._teste ?? '' }}", "string"),
    ]),
    chamar_principal,
    node("Nota", "n8n-nodes-base.stickyNote", 1, [-40, -280], {
        "width": 860, "height": 220,
        "content": "## Porteiro do WhatsApp (fase 7)\n"
                   "Única porta de entrada. Confere a **senha** (nó Webhook), aplica o **filtro** (lista de números, "
                   "instância, idade da mensagem) e só então chama o principal.\n"
                   "**Não guarda execuções:** mensagens de quem não está na lista não deixam rastro aqui. "
                   "Para investigar a Clara, veja as execuções de *Agente Terra Firme - v1*.\n"
                   "**Testes S0–S12:** *Execute workflow* a partir de *Teste manual* (não gastam IA)."}),
]
porteiro = {
    "id": WF_PORTEIRO, "name": NOME_PORTEIRO, "active": False,
    "settings": SETTINGS_PORTEIRO, "pinData": {}, "nodes": porteiro_nodes,
    "connections": link(
        ("Webhook Evolution", "Filtro de segurança", 0),
        ("Teste manual (S0–S12)", "Payloads de teste", 0),
        ("Payloads de teste", "Filtro de segurança", 0),
        ("Filtro de segurança", "Extrair dados", 0),
        ("Extrair dados", "Chamar o principal", 0),
    ),
}

# ---------------------------------------------------------------- workflow principal
main_nodes = [
    # A porta do WhatsApp é o workflow do porteiro (senha + filtro). Aqui só chega mensagem aprovada.
    gatilho_sub(CAMPOS_MENSAGEM),
    node("Deduplicação", "n8n-nodes-base.postgres", 2.6, [900, 0], {
        "operation": "executeQuery", "query": SQL_DEDUPE,
        "options": {"queryReplacement": "={{ $json.message_id }}",
                    "queryBatching": "independently"}},
        credentials=CRED_PG),
    node("Mensagem nova?", "n8n-nodes-base.if", 2.2, [1120, 0], {
        "conditions": {
            "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "strict", "version": 2},
            "conditions": [{"id": nid("cond-nova"), "leftValue": "={{ $json.nova }}",
                            "rightValue": "", "operator": {"type": "boolean", "operation": "true",
                                                           "singleValue": True}}],
            "combinator": "and"},
        "options": {}}),
    set_node("Mensagem pronta", [1340, -100], [
        ("telefone", "={{ $('Chamado por outro workflow').item.json.telefone }}", "string"),
        ("message_id", "={{ $('Chamado por outro workflow').item.json.message_id }}", "string"),
        ("nome", "={{ $('Chamado por outro workflow').item.json.nome }}", "string"),
        ("tipo_msg", "={{ $('Chamado por outro workflow').item.json.tipo_msg }}", "string"),
        ("texto", "={{ $('Chamado por outro workflow').item.json.texto }}", "string"),
        ("recebida_em", "={{ $('Chamado por outro workflow').item.json.recebida_em }}", "string"),
        ("_teste", "={{ $('Chamado por outro workflow').item.json._teste }}", "string"),
    ]),
    node("Duplicada: ignorar", "n8n-nodes-base.noOp", 1, [1340, 120], {}),
    if_node("Teste de segurança?", [1560, -100],
            "={{ $json._teste }}", {"type": "string", "operation": "notEmpty", "singleValue": True}),
    node("Fim: teste de segurança (sem IA)", "n8n-nodes-base.noOp", 1, [1780, -220], {}),

    # ---- entrada de teste: chat do próprio n8n (só funciona dentro do editor) ----
    node("Chat de teste", "@n8n/n8n-nodes-langchain.chatTrigger", 1.5, [1340, 360], {
        "public": False, "options": {"responseMode": "lastNode"}},
        webhookId=nid("chat-teste-terra-firme")),
    set_node("Adaptar chat", [1560, 360], [
        # Cada conversa do chat de teste tem sua própria memória ("teste-<sessão>"),
        # para não misturar com a memória do seu número de verdade.
        ("telefone", "={{ 'teste-' + $json.sessionId }}", "string"),
        ("message_id", "={{ 'CHAT-' + $now.toMillis() }}", "string"),
        ("nome", "Teste (chat do n8n)", "string"),
        ("tipo_msg", "conversation", "string"),
        ("texto", "={{ $json.chatInput }}", "string"),
        ("_teste", "", "string"),
    ]),

    # ---- daqui em diante, WhatsApp e chat de teste seguem o MESMO caminho ----
    node("Preparar entrada", "n8n-nodes-base.code", 2, [1780, 60],
         {"mode": "runOnceForEachItem", "jsCode": JS_PREPARAR}),

    # ---- fase 5: lead, comandos, trava humano e pedido explícito (tudo ANTES da IA) ----
    pg("Carregar lead", [2000, 60], SQL_CARREGAR_LEAD, "={{ [ $json.telefone, $json.nome ] }}"),
    code("Decidir caminho", [2220, 60], JS_DECIDIR),
    # Ramo de cima (roda primeiro): a trava venceu nesta mensagem? avisa o admin e segue.
    if_true("Trava venceu?", [2440, -360], "={{ $json.trava_venceu }}"),
    set_node("Aviso: bot voltou", [2660, -380], [
        ("telefone", "={{ $json.telefone }}", "string"),
        ("tipo", "handoff_expirou", "string"),
        ("resumo", "", "string"),
    ]),
    call_sub("Avisar admin: bot voltou", [2880, -380], WF_NOTIFICAR, NOME_NOTIFICAR),
    if_true("É comando?", [2440, 60], "={{ $json.e_comando }}"),
    pg("Executar comando", [2660, -140], SQL_COMANDO,
       "={{ [ $json.comando.acao, $json.comando.alvo, %s ] }}" % HORAS),
    code("Resposta do comando", [2880, -140], JS_RESPOSTA_COMANDO),
    if_true("Humano ativo?", [2660, 160], "={{ $json.silenciar }}"),
    code("Silêncio: humano ativo", [2880, 60], JS_SILENCIO),
    if_true("Pedido explícito de pessoa?", [2880, 260], "={{ $json.pedido_explicito }}"),
    code("Montar pedido direto", [3100, 160], JS_PEDIDO_DIRETO),
    call_sub("Chamar pedir_humano (direto)", [3320, 160], WF_PEDIR, NOME_PEDIR,
             onError="continueRegularOutput"),
    code("Resposta: humano direto", [3540, 160], JS_RESPOSTA_DIRETA),

    node("É texto?", "n8n-nodes-base.if", 2.2, [3100, 420], {
        "conditions": {
            "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
            "conditions": [
                {"id": nid("cond-tipo-texto"),
                 "leftValue": "={{ ['conversation', 'extendedTextMessage'].includes($json.tipo_msg) }}",
                 "rightValue": "", "operator": {"type": "boolean", "operation": "true", "singleValue": True}},
                {"id": nid("cond-texto-cheio"), "leftValue": "={{ $json.texto }}",
                 "rightValue": "", "operator": {"type": "string", "operation": "notEmpty", "singleValue": True}}],
            "combinator": "and"},
        "options": {}}),
    node("Agente Terra Firme", "@n8n/n8n-nodes-langchain.agent", 3.1, [3360, 380], {
        "promptType": "define",
        "text": "={{ $json.texto }}",
        "needsFallback": True,
        "options": {
            "systemMessage": PROMPT_EXPR,
            "maxIterations": 4,               # teto de voltas: protege a cota de 50/dia
            "returnIntermediateSteps": True,  # para registrar quais ferramentas foram usadas
            "enableStreaming": False}},
        onError="continueErrorOutput"),
    modelo("Modelo principal (OpenRouter)", "LLM_MODEL", [3200, 640], raciocinio="low"),
    modelo("Modelo reserva (OpenRouter)", "LLM_MODEL_RESERVA", [3340, 640]),
    node("Memória por telefone", "@n8n/n8n-nodes-langchain.memoryPostgresChat", 1.4, [3480, 640], {
        "sessionIdType": "customKey",
        "sessionKey": "={{ $json.telefone }}",
        "tableName": "chat_historico",
        # MEMORY_WINDOW conta MENSAGENS; o nó conta TROCAS (pergunta + resposta). 15 -> 8 trocas.
        "contextWindowLength": "={{ Math.ceil((Number($env.MEMORY_WINDOW) || 15) / 2) }}"},
        credentials=CRED_PG),
    ferramenta("buscar_imoveis", WF_TOOL, NOME_BUSCAR, [3620, 640],
        "Busca imóveis DISPONÍVEIS no catálogo da Terra Firme. Use sempre antes de falar de qualquer "
        "imóvel. Preencha só o que a pessoa já disse; deixe vazio o que não sabe. Devolve até 5 imóveis "
        "resumidos (código, título, preço, bairro, cidade, link) ou um campo erro explicando o valor inválido. "
        "Se não achar nada, devolve em alternativas só opções que existem no catálogo (cidade, tipo, quantidade). "
        "Se voltar catalogo_indisponivel, o site não respondeu: siga a mensagem e não cite nenhum imóvel.",
        [("finalidade", "string", "compra, aluguel ou temporada. Vazio se a pessoa ainda não disse.", ""),
         ("tipo", "string", "casa, apartamento, casa de praia, terreno, lote, ponto comercial ou sitio. Vazio se não disse.", ""),
         ("cidade", "string", "Uma de: Belém, Bragança, Capanema, Castanhal, Salinópolis. Vazio se não disse.", ""),
         ("preco_max", "number", "Valor máximo em reais, número inteiro (200 mil = 200000). 0 se não disse.", 0),
         ("quartos_min", "number", "Mínimo de quartos. 0 se não disse.", 0),
         ("financiamento", "string", "mcmv (Minha Casa Minha Vida) ou financiamento, só se a pessoa pediu. Vazio caso contrário.", "")]),
    ferramenta("ver_imovel", WF_VER, NOME_VER, [3760, 640],
        "Mostra os detalhes completos de UM imóvel pelo código (ex.: TF-0131), incluindo características, "
        "condições de pagamento, vagas (use vagas_resumo) e status. Use quando a pessoa quiser saber mais de um imóvel já mostrado ou perguntar se ele ainda está disponível. "
        "Se voltar catalogo_indisponivel, o site não respondeu: siga a mensagem e não afirme nada sobre o imóvel.",
        [("codigo", "string", "Código do imóvel, exatamente como veio da busca (ex.: TF-0131).")]),
    ferramenta("atualizar_lead", WF_ATUALIZAR, NOME_ATUALIZAR, [3900, 640],
        "Salva no perfil do cliente o que ele disse sobre o imóvel que procura. Mande só os dados NOVOS "
        "que a pessoa disse de fato; deixe vazio (ou 0/false) o que não mudou. Devolve ok e proximo_passo (siga essa "
        "orientação: mostrar imóveis vem antes de perguntar), ou um campo erro explicando o valor inválido.",
        [("finalidade", "string", "compra, aluguel ou temporada. Vazio se não disse agora.", ""),
         ("tipo_imovel", "string", "casa, apartamento, casa de praia, terreno, lote, ponto comercial ou sitio. Vazio se não disse.", ""),
         ("regiao", "string", "Cidade e, se disse, o bairro (ex.: Bragança, Centro). Vazio se não disse.", ""),
         ("valor_min", "number", "Valor mínimo em reais, número inteiro. 0 se não disse.", 0),
         ("valor_max", "number", "Valor máximo em reais, número inteiro (200 mil = 200000; 2 mil por mês = 2000). 0 se não disse.", 0),
         ("financiamento", "string", "a_vista, financiamento, mcmv (Minha Casa Minha Vida), consorcio ou nao_sabe. Vazio se não disse.", ""),
         ("prazo", "string", "Código interno, nunca mostre ao cliente: imediato, ate_3_meses, 3_a_6_meses, mais_6_meses ou sem_prazo. Vazio se não disse.", ""),
         ("imovel_interesse", "string", "Código do imóvel em que a pessoa mostrou interesse (ex.: TF-0131). Vazio se nenhum.", ""),
         ("quer_alerta", "boolean", "true só se a pessoa ACEITOU deixar anotado para a equipe chamar quando surgir algo. Senão false.", False)],
        fixos=[("telefone", "={{ $json.telefone }}")]),
    ferramenta("pedir_humano", WF_PEDIR, NOME_PEDIR, [4040, 640],
        "Passa o atendimento para um corretor humano: avisa a equipe e deixa a IA em silêncio com este "
        "cliente por um tempo. Use só nos casos das instruções. Depois de chamar, escreva uma única mensagem "
        "final de despedida.",
        [("motivo", "string", "pedido_atendente, visita, negociacao, fora_escopo ou insatisfacao."),
         ("resumo", "string", "1 ou 2 frases para o corretor: o que a pessoa quer e o código do imóvel, se houver.")],
        fixos=[("telefone", "={{ $json.telefone }}")]),
    node("Formatar para WhatsApp", "n8n-nodes-base.code", 2, [4020, 300],
         {"mode": "runOnceForEachItem", "jsCode": JS_FORMATAR_WHATSAPP}),
    node("Resposta da IA", "n8n-nodes-base.code", 2, [3800, 300],
         {"mode": "runOnceForEachItem", "jsCode": JS_RESPOSTA_IA}),
    node("Resposta de erro", "n8n-nodes-base.code", 2, [3800, 480],
         {"mode": "runOnceForEachItem", "jsCode": JS_RESPOSTA_ERRO}),
    node("Resposta: só texto", "n8n-nodes-base.code", 2, [3360, 840],
         {"mode": "runOnceForEachItem", "jsCode": JS_SO_TEXTO}),
    node("Registrar interação", "n8n-nodes-base.postgres", 2.6, [4300, 160], {
        "operation": "executeQuery", "query": SQL_LOG,
        "options": {"queryReplacement": LOG_PARAMS, "queryBatching": "independently"}},
        credentials=CRED_PG),
    # Fase 7, etapa 3: o envio. Chamado SEMPRE (sem item na fila, o envio só responde "nada").
    # Falha ao chamar não desfaz o registro: segue para a Saída com o erro.
    call_sub("Enviar da fila", [4520, 160], WF_ENVIAR, NOME_ENVIAR, onError="continueRegularOutput"),
    code("Saída", [4740, 160], JS_SAIDA_PRINCIPAL),
    node("Nota", "n8n-nodes-base.stickyNote", 1, [-40, -320], {
        "width": 900, "height": 280,
        "content": "## Agente Terra Firme - v1 (fase 5: lead e humano)\n"
                   "**WhatsApp:** *TF | porteiro WhatsApp* (senha + filtro) → Dedupe → Carregar lead → Decidir caminho → "
                   "(comando | silêncio | pedido direto | Agente) → Registrar.\n"
                   "**Conversar com o agente:** botão *Open chat* (nó *Chat de teste*). Gasta requisições do OpenRouter. "
                   "No chat, `#bot on`, `#bot off` e `#status` valem para a própria conversa.\n"
                   "**Testes S0–S12:** ficam no porteiro; param aqui ANTES da IA (não gastam nada).\n"
                   "**Envio (fase 7):** a resposta entra na tabela `fila_envio` (no mesmo comando do registro) e o "
                   "*TF | enviar da fila* confere de novo (lista, admin, idade, `ENVIO_LIGADO`) antes de enviar. "
                   "Chat de teste e silêncio não entram na fila. Nenhum nó DESTE workflow fala com a Evolution.\n"
                   "**Imóveis:** catálogo do site (`/api/imoveis.json`), lido nas ferramentas buscar_imoveis e ver_imovel.\n"
                   "Prompt: `prompts/` (ver PROMPT_VERSAO no gerador). Explicação nó a nó: `docs/COMO-FUNCIONA.md`."}),
]
main = {
    "id": WF_MAIN, "name": NOME_MAIN, "active": False,
    "settings": SETTINGS_MAIN, "pinData": {}, "nodes": main_nodes,
    "connections": merge_conn(
        link(
            ("Chamado por outro workflow", "Deduplicação", 0),
            ("Deduplicação", "Mensagem nova?", 0),
            ("Mensagem nova?", "Mensagem pronta", 0),
            ("Mensagem nova?", "Duplicada: ignorar", 1),
            ("Mensagem pronta", "Teste de segurança?", 0),
            ("Teste de segurança?", "Fim: teste de segurança (sem IA)", 0),
            ("Teste de segurança?", "Preparar entrada", 1),
            ("Chat de teste", "Adaptar chat", 0),
            ("Adaptar chat", "Preparar entrada", 0),
            ("Preparar entrada", "Carregar lead", 0),
            ("Carregar lead", "Decidir caminho", 0),
            ("Decidir caminho", "Trava venceu?", 0),
            ("Decidir caminho", "É comando?", 0),
            ("Trava venceu?", "Aviso: bot voltou", 0),
            ("Aviso: bot voltou", "Avisar admin: bot voltou", 0),
            ("É comando?", "Executar comando", 0),
            ("É comando?", "Humano ativo?", 1),
            ("Executar comando", "Resposta do comando", 0),
            ("Resposta do comando", "Registrar interação", 0),
            ("Humano ativo?", "Silêncio: humano ativo", 0),
            ("Humano ativo?", "Pedido explícito de pessoa?", 1),
            ("Silêncio: humano ativo", "Registrar interação", 0),
            ("Pedido explícito de pessoa?", "Montar pedido direto", 0),
            ("Pedido explícito de pessoa?", "É texto?", 1),
            ("Montar pedido direto", "Chamar pedir_humano (direto)", 0),
            ("Chamar pedir_humano (direto)", "Resposta: humano direto", 0),
            ("Resposta: humano direto", "Registrar interação", 0),
            ("É texto?", "Agente Terra Firme", 0),
            ("É texto?", "Resposta: só texto", 1),
            ("Agente Terra Firme", "Resposta da IA", 0),
            ("Agente Terra Firme", "Resposta de erro", 1),
            ("Resposta da IA", "Formatar para WhatsApp", 0),
            ("Formatar para WhatsApp", "Registrar interação", 0),
            ("Resposta de erro", "Registrar interação", 0),
            ("Resposta: só texto", "Registrar interação", 0),
            ("Registrar interação", "Enviar da fila", 0),
            ("Enviar da fila", "Saída", 0),
        ),
        link_ai("Modelo principal (OpenRouter)", "Agente Terra Firme", "ai_languageModel", 0),
        link_ai("Modelo reserva (OpenRouter)", "Agente Terra Firme", "ai_languageModel", 1),
        link_ai("Memória por telefone", "Agente Terra Firme", "ai_memory"),
        link_ai("buscar_imoveis", "Agente Terra Firme", "ai_tool"),
        link_ai("ver_imovel", "Agente Terra Firme", "ai_tool"),
        link_ai("atualizar_lead", "Agente Terra Firme", "ai_tool"),
        link_ai("pedir_humano", "Agente Terra Firme", "ai_tool"),
    ),
}

# ---------------------------------------------------------------- ferramentas
def catalogo_site(pos):
    """HTTP Request do catálogo. Resposta como TEXTO (o código lê o JSON: HTML ou corpo cortado viram
    erro tratado). onError segue pela saída normal: fora do ar/timeout/4xx/5xx chegam como {error}."""
    return node("Catálogo do site", "n8n-nodes-base.httpRequest", 4.2, pos, {
        "method": "GET", "url": URL_CATALOGO,
        "options": {"timeout": TIMEOUT_CATALOGO_MS,
                    "response": {"response": {"responseFormat": "text", "outputPropertyName": "corpo"}}}},
        retryOnFail=True, maxTries=TENTATIVAS_CATALOGO, waitBetweenTries=1000,
        onError="continueRegularOutput")

tool = {
    "id": WF_TOOL, "name": NOME_BUSCAR, "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        gatilho_sub(CAMPOS_BUSCA),
        catalogo_site([240, 0]),
        node("Filtrar imóveis", "n8n-nodes-base.code", 2, [480, 0],
             {"mode": "runOnceForEachItem", "jsCode": JS_FILTRAR}),
    ],
    "connections": link(
        ("Chamado por outro workflow", "Catálogo do site", 0),
        ("Catálogo do site", "Filtrar imóveis", 0),
    ),
}

ver = {
    "id": WF_VER, "name": NOME_VER, "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        gatilho_sub(CAMPOS_VER),
        catalogo_site([240, 0]),   # o MESMO nó da busca (mesma URL, timeout e tratamento)
        node("Detalhar imóvel", "n8n-nodes-base.code", 2, [480, 0],
             {"mode": "runOnceForEachItem", "jsCode": JS_VER_IMOVEL}),
    ],
    "connections": link(
        ("Chamado por outro workflow", "Catálogo do site", 0),
        ("Catálogo do site", "Detalhar imóvel", 0),
    ),
}

tooltest = {
    "id": WF_TOOLTEST, "name": "TF | testes buscar_imoveis", "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        node("Rodar testes", "n8n-nodes-base.manualTrigger", 1, [0, 0], {}),
        node("Casos de teste", "n8n-nodes-base.code", 2, [220, 0], {"jsCode": JS_CASOS_TOOL}),
        call_tool("Chamar buscar_imoveis", [440, 0]),
        node("Conferir", "n8n-nodes-base.code", 2, [660, 0], {"jsCode": JS_CONFERIR}),
    ],
    "connections": link(
        ("Rodar testes", "Casos de teste", 0),
        ("Casos de teste", "Chamar buscar_imoveis", 0),
        ("Chamar buscar_imoveis", "Conferir", 0),
    ),
}

# Catálogo fora do ar: roda uma busca e um ver_imovel e diz o que voltou. O rodar-testes-fase5.sh
# troca o modo do servidor falso (fora, 500, html, v2, lento) e roda este workflow em cada um.
testecat = {
    "id": WF_TESTECAT, "name": "TF | testes catálogo fora do ar", "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        node("Rodar testes", "n8n-nodes-base.manualTrigger", 1, [0, 0], {}),
        node("Caso busca", "n8n-nodes-base.code", 2, [220, 0], {"jsCode": JS_CASO_FALHA_BUSCA}),
        call_tool("Chamar buscar_imoveis", [440, 0]),
        node("Caso ver_imovel", "n8n-nodes-base.code", 2, [660, 0], {"jsCode": JS_CASO_FALHA_VER}),
        call_tool("Chamar ver_imovel", [880, 0], WF_VER, NOME_VER),
        node("Conferir", "n8n-nodes-base.code", 2, [1100, 0], {"jsCode": JS_CONFERIR_FALHA}),
    ],
    "connections": link(
        ("Rodar testes", "Caso busca", 0),
        ("Caso busca", "Chamar buscar_imoveis", 0),
        ("Chamar buscar_imoveis", "Caso ver_imovel", 0),
        ("Caso ver_imovel", "Chamar ver_imovel", 0),
        ("Chamar ver_imovel", "Conferir", 0),
    ),
}

# ---------------------------------------------------------------- fase 5: sub-workflows
CAMPOS_LEAD = [("telefone", "string"), ("finalidade", "string"), ("tipo_imovel", "string"),
               ("regiao", "string"), ("valor_min", "number"), ("valor_max", "number"),
               ("financiamento", "string"), ("prazo", "string"), ("imovel_interesse", "string"),
               ("quer_alerta", "boolean")]
CAMPOS_HUMANO = [("telefone", "string"), ("motivo", "string"), ("resumo", "string")]
CAMPOS_AVISO = [("telefone", "string"), ("tipo", "string"), ("resumo", "string")]

atualizar = {
    "id": WF_ATUALIZAR, "name": NOME_ATUALIZAR, "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        gatilho_sub(CAMPOS_LEAD),
        code("Validar", [240, 0], JS_VALIDAR_LEAD),
        if_true("Válido?", [460, 0], "={{ $json.valido }}"),
        pg("Salvar lead", [680, -100], SQL_SALVAR_LEAD, SALVAR_PARAMS, onError="continueRegularOutput"),
        code("Montar retorno", [900, -100], JS_MONTAR_RETORNO_LEAD),
        if_true("Tem aviso?", [1120, -100], "={{ $json.avisos.length > 0 }}"),
        code("Separar avisos", [1340, -200], JS_SEPARAR_AVISOS, each=False),
        call_sub("Notificar admin", [1560, -200], WF_NOTIFICAR, NOME_NOTIFICAR),
        code("Devolver", [1780, -100], JS_DEVOLVER_LEAD, each=False),
        code("Devolver erro", [680, 140], JS_DEVOLVER_ERRO, each=False),
    ],
    "connections": link(
        ("Chamado por outro workflow", "Validar", 0),
        ("Validar", "Válido?", 0),
        ("Válido?", "Salvar lead", 0),
        ("Válido?", "Devolver erro", 1),
        ("Salvar lead", "Montar retorno", 0),
        ("Montar retorno", "Tem aviso?", 0),
        ("Tem aviso?", "Separar avisos", 0),
        ("Tem aviso?", "Devolver", 1),
        ("Separar avisos", "Notificar admin", 0),
        ("Notificar admin", "Devolver", 0),
    ),
}

pedir = {
    "id": WF_PEDIR, "name": NOME_PEDIR, "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        gatilho_sub(CAMPOS_HUMANO),
        code("Validar", [240, 0], JS_VALIDAR_HUMANO),
        if_true("Válido?", [460, 0], "={{ $json.valido }}"),
        pg("Ligar trava", [680, -100], SQL_LIGAR_TRAVA,
           "={{ [ $json.telefone, $json.motivo, %s ] }}" % HORAS),
        code("Preparar aviso", [900, -100], JS_AVISO_HUMANO, each=False),
        call_sub("Notificar admin", [1120, -100], WF_NOTIFICAR, NOME_NOTIFICAR),
        code("Devolver", [1340, -100], JS_DEVOLVER_HUMANO, each=False),
        code("Devolver erro", [680, 140], JS_DEVOLVER_ERRO, each=False),
    ],
    "connections": link(
        ("Chamado por outro workflow", "Validar", 0),
        ("Validar", "Válido?", 0),
        ("Válido?", "Ligar trava", 0),
        ("Válido?", "Devolver erro", 1),
        ("Ligar trava", "Preparar aviso", 0),
        ("Preparar aviso", "Notificar admin", 0),
        ("Notificar admin", "Devolver", 0),
    ),
}

notificar = {
    "id": WF_NOTIFICAR, "name": NOME_NOTIFICAR, "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        gatilho_sub(CAMPOS_AVISO),
        pg("Ler lead", [240, 0], "SELECT * FROM leads WHERE telefone = $1;", "={{ [ $json.telefone ] }}"),
        code("Montar aviso", [460, 0], JS_MONTAR_AVISO),
        pg("Gravar aviso", [680, 0], SQL_GRAVAR_AVISO,
           "={{ [ $json.telefone, $json.tipo, $json.texto, $json.chave_unica, $json.destino ] }}"),
        call_sub("Enviar da fila", [900, 0], WF_ENVIAR, NOME_ENVIAR, onError="continueRegularOutput"),
        node("Nota", "n8n-nodes-base.stickyNote", 1, [0, -260], {
            "width": 900, "height": 220,
            "content": "## Avisos para o admin\n"
                       "*Gravar aviso* registra na tabela `avisos`. Aviso NOVO de lead do WhatsApp entra também na "
                       "`fila_envio` (status `pendente`), para o `ADMIN_NUMBER`; lead do chat de teste fica `simulado`.\n"
                       "*Enviar da fila* confere de novo e só então envia (ou bloqueia, com o motivo). "
                       "Avisos antigos nunca entram na fila.\n"
                       "`chave_unica` impede aviso repetido do mesmo evento."}),
    ],
    "connections": link(
        ("Chamado por outro workflow", "Ler lead", 0),
        ("Ler lead", "Montar aviso", 0),
        ("Montar aviso", "Gravar aviso", 0),
        ("Gravar aviso", "Enviar da fila", 0),
    ),
}

# ---------------------------------------------------------------- fase 7, etapa 3: enviar da fila
enviar = {
    "id": WF_ENVIAR, "name": NOME_ENVIAR, "active": False,
    "settings": SETTINGS_MAIN, "pinData": {},
    "nodes": [
        gatilho_sub([("fila_id", "any")]),
        pg("Pegar da fila", [240, 0], SQL_PEGAR_DA_FILA, "={{ [ String($json.fila_id ?? '') ] }}",
           alwaysOutputData=True),
        code("Segunda conferência", [460, 0], JS_SEGUNDA_CONFERENCIA),
        if_true("Pode enviar?", [680, 0], "={{ $json.enviar === true }}"),
        # O ÚNICO nó do projeto que fala com a Evolution. Sem nova tentativa (retryOnFail desligado);
        # neverError: 4xx/5xx chegam como resposta e viram "erro" no item; falha de rede chega em {error}.
        node("Evolution: enviar texto", "n8n-nodes-base.httpRequest", 4.2, [900, -100], {
            "method": "POST", "url": "={{ $json.url_envio }}",
            "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
            "sendBody": True, "specifyBody": "json",
            "jsonBody": "={{ JSON.stringify({ number: $json.numero, text: $json.texto }) }}",
            "options": {"timeout": 15000,
                        "response": {"response": {"fullResponse": True, "neverError": True}}}},
            credentials=CRED_EVO_ENVIO, onError="continueRegularOutput"),
        code("Resultado do envio", [1120, -100], JS_RESULTADO_ENVIO),
        pg("Marcar resultado", [1340, 0], SQL_MARCAR_ENVIO, MARCAR_PARAMS),
        node("Nota", "n8n-nodes-base.stickyNote", 1, [0, -360], {
            "width": 1000, "height": 240,
            "content": "## Enviar da fila (fase 7, etapa 3)\n"
                       "Único workflow que envia pelo WhatsApp. Recebe o id de UM item da `fila_envio`.\n"
                       "1. *Pegar da fila*: só item `pendente` (vira `conferindo`; o mesmo id nunca sai duas vezes).\n"
                       "2. *Segunda conferência*: lista (`ALLOWED_NUMBERS`, com e sem o 9), aviso só para o `ADMIN_NUMBER`, "
                       "texto não vazio, item com menos de `ENVIO_IDADE_MAX_MIN` (5), e a chave `ENVIO_LIGADO=true`.\n"
                       "3. Passou em tudo: UMA chamada à Evolution, sem nova tentativa.\n"
                       "4. *Marcar resultado*: `enviado`, `bloqueado` ou `erro`, com o motivo (e o aviso também)."}),
    ],
    "connections": link(
        ("Chamado por outro workflow", "Pegar da fila", 0),
        ("Pegar da fila", "Segunda conferência", 0),
        ("Segunda conferência", "Pode enviar?", 0),
        ("Pode enviar?", "Evolution: enviar texto", 0),
        ("Pode enviar?", "Marcar resultado", 1),
        ("Evolution: enviar texto", "Resultado do envio", 0),
        ("Resultado do envio", "Marcar resultado", 0),
    ),
}

testesenvio = {
    "id": WF_TESTESENVIO, "name": "TF | testes envio", "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        node("Rodar testes", "n8n-nodes-base.manualTrigger", 1, [0, 0], {}),
        code("Casos de envio", [220, 0], JS_CASOS_ENVIO, each=False),
        pg("Pôr na fila (teste)", [440, 0], SQL_POR_NA_FILA_TESTE,
           "={{ [ $json.origem, $json.destino, $json.texto, $json.idade_min ] }}"),
        call_sub("Enviar da fila", [660, 0], WF_ENVIAR, NOME_ENVIAR),
        code("Repetir o E1", [880, 0], JS_REPETIR_E1, each=False),
        call_sub("Enviar de novo (E10)", [1100, 0], WF_ENVIAR, NOME_ENVIAR),
        code("Conferir", [1320, 0], JS_CONFERIR_ENVIO, each=False),
        node("Nota", "n8n-nodes-base.stickyNote", 1, [0, -260], {
            "width": 900, "height": 200,
            "content": "## Testes do envio (E1–E11)\n"
                       "Põe itens na fila e chama o *TF | enviar da fila* de verdade. **Só no n8n descartável** "
                       "(testes/rodar-testes-envio.sh), onde a Evolution é falsa e os números são inventados. "
                       "Não rode no n8n real."}),
    ],
    "connections": link(
        ("Rodar testes", "Casos de envio", 0),
        ("Casos de envio", "Pôr na fila (teste)", 0),
        ("Pôr na fila (teste)", "Enviar da fila", 0),
        ("Enviar da fila", "Repetir o E1", 0),
        ("Repetir o E1", "Enviar de novo (E10)", 0),
        ("Enviar de novo (E10)", "Conferir", 0),
    ),
}

testes5 = {
    "id": WF_TESTES5, "name": "TF | testes fase 5", "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        node("Rodar testes", "n8n-nodes-base.manualTrigger", 1, [0, 0], {}),
        code("Casos atualizar_lead", [220, 0], JS_CASOS_LEAD, each=False),
        call_sub("Chamar atualizar_lead", [440, 0], WF_ATUALIZAR, NOME_ATUALIZAR),
        code("Casos pedir_humano", [660, 0], JS_CASOS_HUMANO, each=False),
        call_sub("Chamar pedir_humano", [880, 0], WF_PEDIR, NOME_PEDIR),
        code("Conferir", [1100, 0], JS_CONFERIR_FASE5, each=False),
    ],
    "connections": link(
        ("Rodar testes", "Casos atualizar_lead", 0),
        ("Casos atualizar_lead", "Chamar atualizar_lead", 0),
        ("Chamar atualizar_lead", "Casos pedir_humano", 0),
        ("Casos pedir_humano", "Chamar pedir_humano", 0),
        ("Chamar pedir_humano", "Conferir", 0),
    ),
}

for fname, wf in [("porteiro-whatsapp.json", porteiro),
                  ("agente-terra-firme-v1.json", main),
                  ("tool-buscar-imoveis.json", tool),
                  ("tool-ver-imovel.json", ver),
                  ("testes-buscar-imoveis.json", tooltest),
                  ("testes-catalogo.json", testecat),
                  ("tool-atualizar-lead.json", atualizar),
                  ("tool-pedir-humano.json", pedir),
                  ("notificar-admin.json", notificar),
                  ("testes-fase5.json", testes5),
                  ("enviar-da-fila.json", enviar),
                  ("testes-envio.json", testesenvio)]:
    with open(os.path.join(OUT, fname), "w", encoding="utf-8", newline="\n") as f:
        json.dump(wf, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("gerado:", fname, len(wf["nodes"]), "nós")
