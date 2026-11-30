"""Gera os JSONs dos workflows do n8n em n8n/workflows/ (fonte da importação).

Uso (na raiz do repo):  python n8n/gerar_workflows.py
Edite AQUI, não nos JSONs: os JSONs são gerados a partir deste arquivo.
O prompt do agente vem de prompts/sistema-v1.md.
"""
import json, os, uuid

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(RAIZ, "n8n", "workflows")
os.makedirs(OUT, exist_ok=True)

CRED_PG = {"postgres": {"id": "TFpgAgente000001", "name": "Postgres Agente"}}
CRED_OR = {"openRouterApi": {"id": "TFopenRouter0001", "name": "OpenRouter Agente"}}
WF_MAIN = "TFagenteV1Principal"
WF_TOOL = "TFtoolBuscarImoveis"
WF_VER = "TFtoolVerImovel"
WF_TOOLTEST = "TFtestesBuscaImoveis"
SETTINGS = {"executionOrder": "v1", "timezone": "America/Belem",
            "callerPolicy": "workflowsFromSameOwner"}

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
JS_PAYLOADS = r"""// PAYLOADS FALSOS para testar o filtro (S1–S9), no formato do webhook
// MESSAGES_UPSERT da Evolution v2. Só roda quando você clica em "Execute workflow".
// Nenhum nó deste workflow envia nada para o WhatsApp.
const eu = String($env.ADMIN_NUMBER || '').replace(/\D/g, '');
if (!eu) throw new Error('ADMIN_NUMBER vazio no .env: preciso dele para montar os testes');
const semNove = eu.length === 13 ? eu.slice(0, 4) + eu.slice(5) : eu;
const run = 'TESTE-' + Date.now();   // ids novos a cada execução

const msg = (teste, esperado, key) => ({
  json: {
    _teste: teste,
    _esperado: esperado,
    body: {
      event: 'messages.upsert',
      instance: 'principal',
      data: {
        key: { fromMe: false, id: `${run}-${teste}`, ...key },
        pushName: 'Teste',
        message: { conversation: `mensagem de teste ${teste}` },
        messageType: 'conversation',
        messageTimestamp: Math.floor(Date.now() / 1000),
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
];
// S8 (lista vazia) é testado rodando o workflow com ALLOWED_NUMBERS vazio.
"""

JS_FILTRO = r"""// FILTRO DE SEGURANÇA: primeiro nó depois do webhook.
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

const aprovados = [];
for (const item of $input.all()) {
  const corpo = item.json.body ?? item.json;
  const key = corpo?.data?.key ?? {};
  const jid = String(key.remoteJid ?? '');

  if (permitidosTodos.size === 0) continue;               // lista vazia = ninguém passa
  if (corpo?.event !== 'messages.upsert') continue;       // só mensagens recebidas
  if (key.fromMe === true) continue;                      // enviada por nós: evita loop
  if (!key.id) continue;                                  // sem id não dá para deduplicar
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

JS_CATALOGO_FAKE = r"""// CATÁLOGO FAKE: substitui temporariamente o GET em /api/imoveis.json do site.
// Mesmo formato combinado na ARQUITETURA.md (seção 4.2). Quando o site tiver a rota,
// este nó vira um HTTP Request e o nó "Filtrar imóveis" continua IGUAL.
const site = String($env.SITE_URL || '').replace(/\/$/, '');
return {
  json: {
    versao: 1,
    fonte: 'FAKE',
    gerado_em: '2026-11-27T12:00:00-03:00',
    total: 2,
    imoveis: [
      {
        codigo: 'FAKE-0001',
        url: `${site}/imoveis/FAKE-0001`,
        titulo: 'Casa de 3 quartos com quintal [FAKE]',
        finalidade: 'venda',
        tipo: 'casa',
        status: 'disponivel',
        cidade: 'Bragança',
        bairro: 'Centro',
        endereco_aproximado: 'Imóvel fictício para testes',
        preco: 185000,
        condominio: null,
        iptu: 40,
        area_util: 90,
        area_terreno: 200,
        quartos: 3, suites: 1, banheiros: 2, vagas: 2,
        caracteristicas: ['Quintal', 'Área de serviço', 'Garagem coberta'],
        descricao: 'Casa FICTÍCIA usada só para testar o agente. Aceita financiamento e Minha Casa Minha Vida.',
        foto_principal: null,
        aceita_financiamento: true,
        elegivel_mcmv: true,
        condicoes_pagamento: 'Financiamento bancário ou Minha Casa Minha Vida',
        destaque: true,
        loteamento_slug: null,
        atualizado_em: '2026-11-27T12:00:00-03:00',
      },
      {
        codigo: 'FAKE-0002',
        url: `${site}/imoveis/FAKE-0002`,
        titulo: 'Apartamento de 2 quartos perto do centro [FAKE]',
        finalidade: 'aluguel',
        tipo: 'apartamento',
        status: 'disponivel',
        cidade: 'Belém',
        bairro: 'Centro',
        endereco_aproximado: 'Imóvel fictício para testes',
        preco: 2200,
        condominio: 450,
        iptu: 80,
        area_util: 60,
        area_terreno: null,
        quartos: 2, suites: 1, banheiros: 2, vagas: 1,
        caracteristicas: ['Varanda', 'Elevador', 'Portaria 24h'],
        descricao: 'Apartamento FICTÍCIO usado só para testar o agente.',
        foto_principal: null,
        aceita_financiamento: false,
        elegivel_mcmv: false,
        condicoes_pagamento: 'Seguro-fiança ou caução',
        destaque: false,
        loteamento_slug: null,
        atualizado_em: '2026-11-27T12:00:00-03:00',
      },
    ],
  },
};
"""

JS_FILTRAR = r"""// FILTRAR IMÓVEIS: a busca é feita em CÓDIGO, não pela IA.
// Comparar preço, quartos e cidade é trabalho exato; o LLM só escolhe os parâmetros.
const p = $('Chamado por outro workflow').item.json;   // parâmetros da busca
const catalogo = $json;                                 // catálogo (fake hoje, site amanhã)

// Se o formato mudar, falha ALTO em vez de responder com dados errados.
if (catalogo.versao !== 1 || !Array.isArray(catalogo.imoveis)) {
  throw new Error('Formato do catálogo inesperado (versao != 1). Não vou adivinhar.');
}

const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// O lead fala "compra"; o site usa "venda". Traduzimos aqui, num lugar só.
const FINALIDADE = { compra: 'venda', comprar: 'venda', venda: 'venda',
  aluguel: 'aluguel', alugar: 'aluguel', locacao: 'aluguel', temporada: 'temporada' };
const TIPO = { casa: 'casa', apartamento: 'apartamento', apto: 'apartamento',
  'casa de praia': 'casa_praia', casa_praia: 'casa_praia', lote: 'lote_loteamento',
  terreno: 'lote_loteamento', lote_loteamento: 'lote_loteamento',
  'ponto comercial': 'ponto_comercial', ponto_comercial: 'ponto_comercial',
  sitio: 'sitio', chacara: 'sitio' };

const finalidade = p.finalidade ? FINALIDADE[norm(p.finalidade)] : null;
if (p.finalidade && !finalidade) {
  return { json: { erro: 'finalidade inválida: use compra, aluguel ou temporada' } };
}
const tipo = p.tipo ? TIPO[norm(p.tipo)] : null;
if (p.tipo && !tipo) {
  return { json: { erro: 'tipo inválido: use casa, apartamento, casa de praia, lote, ponto comercial ou sitio' } };
}
const cidade = p.cidade ? norm(p.cidade) : null;
const precoMax = Number(p.preco_max) > 0 ? Number(p.preco_max) : null;
const quartosMin = Number(p.quartos_min) > 0 ? Number(p.quartos_min) : null;
const fin = norm(p.financiamento);
const querMcmv = fin === 'mcmv' || fin.includes('minha casa');
const querFinanciamento = fin === 'financiamento' || fin.startsWith('financ');

const encontrados = catalogo.imoveis
  .filter(i => i.status === 'disponivel')            // nunca oferece vendido/reservado
  .filter(i => !finalidade || i.finalidade === finalidade)
  .filter(i => !tipo || i.tipo === tipo)
  .filter(i => !cidade || norm(i.cidade) === cidade)
  .filter(i => !precoMax || i.preco <= precoMax)
  .filter(i => !quartosMin || (i.quartos ?? 0) >= quartosMin)
  .filter(i => !querMcmv || i.elegivel_mcmv === true)
  .filter(i => !querFinanciamento || i.aceita_financiamento === true)
  .sort((a, b) => (b.destaque === true) - (a.destaque === true) || a.preco - b.preco);

// Resposta enxuta: só o que o agente precisa (economiza tokens e reduz invenção).
const resumo = i => ({
  codigo: i.codigo, titulo: i.titulo, finalidade: i.finalidade, tipo: i.tipo,
  cidade: i.cidade, bairro: i.bairro, preco: i.preco, condominio: i.condominio,
  quartos: i.quartos, area_util: i.area_util, aceita_financiamento: i.aceita_financiamento,
  elegivel_mcmv: i.elegivel_mcmv, url: i.url,
});

return {
  json: {
    fonte: catalogo.fonte ?? 'site',
    filtros_aplicados: { finalidade, tipo, cidade: p.cidade ?? null, preco_max: precoMax,
      quartos_min: quartosMin, financiamento: querMcmv ? 'mcmv' : querFinanciamento ? 'financiamento' : null },
    total_encontrado: encontrados.length,
    resultados: encontrados.slice(0, 5).map(resumo),
    mensagem: encontrados.length === 0 ? 'Nenhum imóvel disponível com esse perfil no momento.' : null,
  },
};
"""

JS_CASOS_TOOL = r"""// Casos de teste da ferramenta buscar_imoveis (catálogo FAKE com 2 imóveis).
const c = (caso, descricao, esperado, params) => ({ json: { caso, descricao, esperado, ...params } });
return [
  c('T1', 'sem filtros',                       ['FAKE-0001', 'FAKE-0002'], {}),
  c('T2', 'compra',                            ['FAKE-0001'], { finalidade: 'compra' }),
  c('T3', 'aluguel em Belém',                  ['FAKE-0002'], { finalidade: 'aluguel', cidade: 'Belém' }),
  c('T4', 'compra MCMV até 200 mil, Bragança', ['FAKE-0001'], { finalidade: 'compra', financiamento: 'mcmv', preco_max: 200000, cidade: 'Bragança' }),
  c('T5', 'compra até 150 mil',                [],            { finalidade: 'compra', preco_max: 150000 }),
  c('T6', 'temporada',                         [],            { finalidade: 'temporada' }),
  c('T7', 'cidade sem acento ("braganca")',    ['FAKE-0001'], { cidade: 'braganca' }),
  c('T8', 'aluguel com 3+ quartos',            [],            { finalidade: 'aluguel', quartos_min: 3 }),
  c('T9', 'aluguel exigindo financiamento',    [],            { finalidade: 'aluguel', financiamento: 'financiamento' }),
  c('T10', 'finalidade inválida ("permuta")',  'erro',        { finalidade: 'permuta' }),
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

JS_VER_IMOVEL = r"""// VER IMÓVEL: detalhes de UM imóvel pelo código. Também é código, não IA.
const p = $('Chamado por outro workflow').item.json;
const catalogo = $json;
if (catalogo.versao !== 1 || !Array.isArray(catalogo.imoveis)) {
  throw new Error('Formato do catálogo inesperado (versao != 1). Não vou adivinhar.');
}
const codigo = String(p.codigo ?? '').trim().toUpperCase();
if (!codigo) return { json: { erro: 'informe o código do imóvel (ex.: TF-0001)' } };
const i = catalogo.imoveis.find(x => String(x.codigo).toUpperCase() === codigo);
if (!i) return { json: { erro: `imóvel ${codigo} não encontrado no catálogo` } };
// Tudo menos coordenadas e campos internos. Vendido/reservado volta com o status,
// para o agente explicar e oferecer parecidos.
const { lat, lng, loteamento_slug, ...detalhes } = i;
return { json: {
  fonte: catalogo.fonte ?? 'site',
  imovel: detalhes,
  aviso: i.status !== 'disponivel' ? `Este imóvel está ${i.status}. Não ofereça como disponível.` : null,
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

def call_tool(name, pos):
    """Execute Workflow v1.4 no modo recomendado ("Run once with all items").
    Os nós Code da ferramenta rodam "uma vez por item", então mandar todos os
    itens numa execução só devolve um resultado por item, na mesma ordem.
    workflowInputs vazio = os itens passam inteiros e o gatilho fica só com os
    campos que declarou."""
    return node(name, "n8n-nodes-base.executeWorkflow", 1.4, pos, {
        "source": "database",
        "workflowId": {"__rl": True, "value": WF_TOOL, "mode": "id",
                       "cachedResultName": "TF | tool buscar_imoveis (FAKE)"},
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

def modelo(name, env_var, pos):
    """O modelo vem de variável de ambiente: trocar de modelo = mudar o .env."""
    return node(name, "@n8n/n8n-nodes-langchain.lmChatOpenRouter", 1, pos, {
        "model": "={{ $env.%s }}" % env_var,
        "options": {
            "temperature": "={{ Number($env.LLM_TEMPERATURE) || 0.3 }}",
            "maxRetries": 0,      # sem nova tentativa automática: cada uma gastaria 1 requisição
            "timeout": 60000}},
        credentials=CRED_OR)

def ferramenta(name, wf_id, wf_name, pos, descricao, campos):
    """Ferramenta da IA = sub-workflow. A IA preenche cada campo via $fromAI();
    o código da sub-workflow valida e filtra."""
    valores = {n: "={{ $fromAI('%s', `%s`, '%s') }}" % (n, d, t) for n, t, d in campos}
    schema = [{"id": n, "displayName": n, "required": False, "defaultMatch": False, "display": True,
               "canBeUsedToMatch": True, "type": t, "removed": False} for n, t, _ in campos]
    return node(name, "@n8n/n8n-nodes-langchain.toolWorkflow", 2.2, pos, {
        "description": descricao,
        "source": "database",
        "workflowId": {"__rl": True, "value": wf_id, "mode": "id", "cachedResultName": wf_name},
        "workflowInputs": {"mappingMode": "defineBelow", "value": valores, "matchingColumns": [],
                           "schema": schema, "attemptToConvertTypes": False,
                           "convertFieldsToString": False}})

PROMPT_VERSAO = "sistema-v3.md"

# Cada marcador do arquivo de prompt vira uma expressão do n8n.
# (O teste testes/prompt.test.js desfaz essa troca e compara com o arquivo, palavra por palavra.)
MARCADORES = {
    "[[ASSISTENTE]]": "{{ $env.ASSISTENTE_NOME || 'Clara' }}",
    "[[SITE]]": "{{ ($env.SITE_URL || '').replace(/\\/$/, '') }}",
    "[[AGORA]]": "{{ $now.setZone('America/Belem').setLocale('pt-BR').toFormat(\"cccc, dd/MM/yyyy 'às' HH:mm\") }}",
    "[[NOME]]": "{{ $json.nome || 'não informado' }}",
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

JS_RESPOSTA_IA = r"""// Resposta normal da IA + lista das ferramentas que ela chamou (para o log).
// O reserva só roda quando o principal falha. Então, se ele rodou nesta execução,
// pelo menos parte da resposta veio dele: o log diz isso, para a comparação de
// modelos ser honesta.
const passos = $json.intermediateSteps || [];
const texto = String($json.output ?? '').trim();
let usouReserva = false;
try { usouReserva = $('Modelo reserva (OpenRouter)').isExecuted; } catch (e) { /* sem dado: assume principal */ }
return { json: {
  output: texto || 'Desculpe, não consegui responder agora. Pode repetir?',
  tools: passos.map(p => p.action?.tool).filter(Boolean),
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
// Só mexe em duas coisas; o resto do texto (links, listas, emojis) fica igual.
const original = String($json.output ?? '');
const formatado = original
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

SQL_LOG = """INSERT INTO interacoes (telefone, modelo, entrada, resposta, tools_usadas, duracao_ms, erro)
VALUES ($1, NULLIF($2, ''), $3, $4, string_to_array(NULLIF($5, ''), ','), $6::int, NULLIF($7, ''))
RETURNING id AS interacao_id, resposta AS output;"""

# Parâmetros em LISTA: o Postgres recebe cada valor separado (sem risco de SQL injection
# e sem quebrar quando o texto tem vírgula).
LOG_PARAMS = ("={{ [ $('Preparar entrada').item.json.telefone, $json.modelo || '', "
              "$('Preparar entrada').item.json.texto, $json.output, ($json.tools || []).join(','), "
              "Date.now() - $('Preparar entrada').item.json.inicio_ms, $json.erro || '' ] }}")

# ---------------------------------------------------------------- workflow principal
main_nodes = [
    node("Webhook Evolution", "n8n-nodes-base.webhook", 2, [0, 0], {
        "httpMethod": "POST", "path": "terra-firme-whatsapp",
        "responseMode": "onReceived", "options": {}},
        webhookId=nid("webhook-terra-firme")),
    node("Teste manual (S1–S9)", "n8n-nodes-base.manualTrigger", 1, [0, 220], {}),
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
        ("telefone", "={{ $('Extrair dados').item.json.telefone }}", "string"),
        ("message_id", "={{ $('Extrair dados').item.json.message_id }}", "string"),
        ("nome", "={{ $('Extrair dados').item.json.nome }}", "string"),
        ("tipo_msg", "={{ $('Extrair dados').item.json.tipo_msg }}", "string"),
        ("texto", "={{ $('Extrair dados').item.json.texto }}", "string"),
        ("recebida_em", "={{ $('Extrair dados').item.json.recebida_em }}", "string"),
        ("_teste", "={{ $('Extrair dados').item.json._teste }}", "string"),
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
    node("É texto?", "n8n-nodes-base.if", 2.2, [2000, 60], {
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
    node("Agente Terra Firme", "@n8n/n8n-nodes-langchain.agent", 3.1, [2260, 0], {
        "promptType": "define",
        "text": "={{ $json.texto }}",
        "needsFallback": True,
        "options": {
            "systemMessage": PROMPT_EXPR,
            "maxIterations": 4,               # teto de voltas: protege a cota de 50/dia
            "returnIntermediateSteps": True,  # para registrar quais ferramentas foram usadas
            "enableStreaming": False}},
        onError="continueErrorOutput"),
    modelo("Modelo principal (OpenRouter)", "LLM_MODEL", [2120, 260]),
    modelo("Modelo reserva (OpenRouter)", "LLM_MODEL_RESERVA", [2260, 260]),
    node("Memória por telefone", "@n8n/n8n-nodes-langchain.memoryPostgresChat", 1.4, [2400, 260], {
        "sessionIdType": "customKey",
        "sessionKey": "={{ $json.telefone }}",
        "tableName": "chat_historico",
        # MEMORY_WINDOW conta MENSAGENS; o nó conta TROCAS (pergunta + resposta). 15 -> 8 trocas.
        "contextWindowLength": "={{ Math.ceil((Number($env.MEMORY_WINDOW) || 15) / 2) }}"},
        credentials=CRED_PG),
    ferramenta("buscar_imoveis", WF_TOOL, "TF | tool buscar_imoveis (FAKE)", [2540, 260],
        "Busca imóveis DISPONÍVEIS no catálogo da Terra Firme. Use sempre antes de falar de qualquer "
        "imóvel. Preencha só o que a pessoa já disse; deixe vazio o que não sabe. Devolve até 5 imóveis "
        "resumidos (código, título, preço, bairro, cidade, link) ou um campo erro explicando o valor inválido.",
        [("finalidade", "string", "compra, aluguel ou temporada. Vazio se a pessoa ainda não disse."),
         ("tipo", "string", "casa, apartamento, casa de praia, lote, ponto comercial ou sitio. Vazio se não disse."),
         ("cidade", "string", "Uma de: Belém, Bragança, Capanema, Castanhal, Salinópolis. Vazio se não disse."),
         ("preco_max", "number", "Valor máximo em reais, número inteiro (200 mil = 200000). 0 se não disse."),
         ("quartos_min", "number", "Mínimo de quartos. 0 se não disse."),
         ("financiamento", "string", "mcmv (Minha Casa Minha Vida) ou financiamento, só se a pessoa pediu. Vazio caso contrário.")]),
    ferramenta("ver_imovel", WF_VER, "TF | tool ver_imovel (FAKE)", [2680, 260],
        "Mostra os detalhes completos de UM imóvel pelo código (ex.: FAKE-0001), incluindo características, "
        "condições de pagamento e status. Use quando a pessoa quiser saber mais de um imóvel já mostrado.",
        [("codigo", "string", "Código do imóvel, exatamente como veio da busca (ex.: FAKE-0001).")]),
    node("Formatar para WhatsApp", "n8n-nodes-base.code", 2, [2840, -100],
         {"mode": "runOnceForEachItem", "jsCode": JS_FORMATAR_WHATSAPP}),
    node("Resposta da IA", "n8n-nodes-base.code", 2, [2700, -100],
         {"mode": "runOnceForEachItem", "jsCode": JS_RESPOSTA_IA}),
    node("Resposta de erro", "n8n-nodes-base.code", 2, [2700, 80],
         {"mode": "runOnceForEachItem", "jsCode": JS_RESPOSTA_ERRO}),
    node("Resposta: só texto", "n8n-nodes-base.code", 2, [2260, 440],
         {"mode": "runOnceForEachItem", "jsCode": JS_SO_TEXTO}),
    node("Registrar interação", "n8n-nodes-base.postgres", 2.6, [2960, 60], {
        "operation": "executeQuery", "query": SQL_LOG,
        "options": {"queryReplacement": LOG_PARAMS, "queryBatching": "independently"}},
        credentials=CRED_PG),
    node("Nota", "n8n-nodes-base.stickyNote", 1, [-40, -320], {
        "width": 900, "height": 260,
        "content": "## Agente Terra Firme - v1 (fase 4: o cérebro)\n"
                   "**WhatsApp:** Webhook → Filtro → Extrair → Dedupe → Agente → Registrar.\n"
                   "**Conversar com o agente:** botão *Open chat* (nó *Chat de teste*). Gasta requisições do OpenRouter.\n"
                   "**Testes S0–S9:** *Execute workflow* a partir de *Teste manual*: param ANTES da IA (não gastam nada).\n"
                   "**Nada aqui envia WhatsApp.** O envio entra na fase 7.\n"
                   "Prompt: `prompts/sistema-v3.md`. Explicação nó a nó: `docs/COMO-FUNCIONA.md`."}),
]
main = {
    "id": WF_MAIN, "name": "Agente Terra Firme - v1", "active": False,
    "settings": SETTINGS, "pinData": {}, "nodes": main_nodes,
    "connections": merge_conn(
        link(
            ("Webhook Evolution", "Filtro de segurança", 0),
            ("Teste manual (S1–S9)", "Payloads de teste", 0),
            ("Payloads de teste", "Filtro de segurança", 0),
            ("Filtro de segurança", "Extrair dados", 0),
            ("Extrair dados", "Deduplicação", 0),
            ("Deduplicação", "Mensagem nova?", 0),
            ("Mensagem nova?", "Mensagem pronta", 0),
            ("Mensagem nova?", "Duplicada: ignorar", 1),
            ("Mensagem pronta", "Teste de segurança?", 0),
            ("Teste de segurança?", "Fim: teste de segurança (sem IA)", 0),
            ("Teste de segurança?", "Preparar entrada", 1),
            ("Chat de teste", "Adaptar chat", 0),
            ("Adaptar chat", "Preparar entrada", 0),
            ("Preparar entrada", "É texto?", 0),
            ("É texto?", "Agente Terra Firme", 0),
            ("É texto?", "Resposta: só texto", 1),
            ("Agente Terra Firme", "Resposta da IA", 0),
            ("Agente Terra Firme", "Resposta de erro", 1),
            ("Resposta da IA", "Formatar para WhatsApp", 0),
            ("Formatar para WhatsApp", "Registrar interação", 0),
            ("Resposta de erro", "Registrar interação", 0),
            ("Resposta: só texto", "Registrar interação", 0),
        ),
        link_ai("Modelo principal (OpenRouter)", "Agente Terra Firme", "ai_languageModel", 0),
        link_ai("Modelo reserva (OpenRouter)", "Agente Terra Firme", "ai_languageModel", 1),
        link_ai("Memória por telefone", "Agente Terra Firme", "ai_memory"),
        link_ai("buscar_imoveis", "Agente Terra Firme", "ai_tool"),
        link_ai("ver_imovel", "Agente Terra Firme", "ai_tool"),
    ),
}

# ---------------------------------------------------------------- ferramentas
tool = {
    "id": WF_TOOL, "name": "TF | tool buscar_imoveis (FAKE)", "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        gatilho_sub(CAMPOS_BUSCA),
        node("Catálogo FAKE (2 imóveis)", "n8n-nodes-base.code", 2, [240, 0],
             {"mode": "runOnceForEachItem", "jsCode": JS_CATALOGO_FAKE}),
        node("Filtrar imóveis", "n8n-nodes-base.code", 2, [480, 0],
             {"mode": "runOnceForEachItem", "jsCode": JS_FILTRAR}),
    ],
    "connections": link(
        ("Chamado por outro workflow", "Catálogo FAKE (2 imóveis)", 0),
        ("Catálogo FAKE (2 imóveis)", "Filtrar imóveis", 0),
    ),
}

ver = {
    "id": WF_VER, "name": "TF | tool ver_imovel (FAKE)", "active": False,
    "settings": SETTINGS, "pinData": {},
    "nodes": [
        gatilho_sub(CAMPOS_VER),
        # MESMO código de catálogo da busca: quando virar HTTP Request, troca nos dois.
        node("Catálogo FAKE (2 imóveis)", "n8n-nodes-base.code", 2, [240, 0],
             {"mode": "runOnceForEachItem", "jsCode": JS_CATALOGO_FAKE}),
        node("Detalhar imóvel", "n8n-nodes-base.code", 2, [480, 0],
             {"mode": "runOnceForEachItem", "jsCode": JS_VER_IMOVEL}),
    ],
    "connections": link(
        ("Chamado por outro workflow", "Catálogo FAKE (2 imóveis)", 0),
        ("Catálogo FAKE (2 imóveis)", "Detalhar imóvel", 0),
    ),
}

tooltest = {
    "id": WF_TOOLTEST, "name": "TF | testes buscar_imoveis (FAKE)", "active": False,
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

for fname, wf in [("agente-terra-firme-v1.json", main),
                  ("tool-buscar-imoveis-fake.json", tool),
                  ("tool-ver-imovel-fake.json", ver),
                  ("testes-buscar-imoveis-fake.json", tooltest)]:
    with open(os.path.join(OUT, fname), "w", encoding="utf-8", newline="\n") as f:
        json.dump(wf, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("gerado:", fname, len(wf["nodes"]), "nós")
