# Clara: agente de WhatsApp para uma imobiliária

A Clara é uma assistente virtual de WhatsApp para a **Terra Firme**, uma imobiliária de demonstração
do nordeste do Pará. Ela atende quem chega pelo WhatsApp:

- entende o que a pessoa procura;
- busca imóveis no catálogo do site;
- tira dúvidas sobre um imóvel;
- vai anotando o perfil do cliente (o lead);
- passa a conversa para um corretor humano quando é a hora.

É um projeto de portfólio construído com **n8n**, **PostgreSQL**, **Evolution API** (WhatsApp) e
**LLMs gratuitos via OpenRouter**. O foco é um agente **confiável**: o que não pode dar errado não
fica nas mãos do modelo.

> Site da imobiliária (Next.js estático no Cloudflare Workers), de onde vem o catálogo:
> https://imobiliaria.selucia.workers.dev

---

## Exemplo de conversa

Adaptado de um reteste anterior à fase 6, quando o agente ainda usava o catálogo de teste (por isso o imóvel se chama `FAKE-0001`). Hoje a Clara consulta o catálogo real do site:

> **Cliente:** Oi! Quero comprar uma casa em Bragança.
>
> **Clara:** Oi! Sou a Clara, assistente virtual da Terra Firme. Temos uma casa em Bragança que pode
> te interessar:
>
> *FAKE-0001* – Casa de 3 quartos com quintal, no Centro de Bragança.
> Preço: *R$ 185.000*
> Aceita financiamento e Minha Casa Minha Vida.
> Ver no site: https://imobiliaria.selucia.workers.dev/imoveis/FAKE-0001
>
> Tem alguma faixa de valor em mente?
>
> **Cliente:** Ela ainda está disponível?
>
> **Clara:** Sim, a FAKE-0001 continua disponível! Quer que eu peça para um corretor te chamar e
> combinar uma visita?

Por trás dessas duas respostas:

- a Clara chamou `buscar_imoveis` e `atualizar_lead` na 1ª mensagem;
- chamou `ver_imovel` antes de confirmar a disponibilidade, sem confiar na memória;
- o código garantiu a apresentação, o preço formatado e o link do imóvel.

Quando não há nada no perfil pedido, ela diz isso, manda o link do catálogo e oferece deixar o perfil
anotado. Se a pessoa aceitar, o lead fica marcado para a equipe chamar quando surgir algo.

---

## Arquitetura

```
 WhatsApp ──▶ Evolution API ──webhook──▶ n8n: fluxo principal
                                          │
                                          ├─ 1. Filtro de segurança (código, sem IA)
                                          │     só números permitidos, ignora grupos, @lid sem telefone etc.
                                          ├─ 2. Deduplicação + carrega o lead (Postgres)
                                          ├─ 3. Comandos do admin (#bot on/off, #status),
                                          │     trava "humano_ativo", pedido direto de atendente
                                          ├─ 4. AI Agent (LLM via OpenRouter, com modelo reserva)
                                          │     ├─ memória por telefone (Postgres)
                                          │     └─ ferramentas (sub-workflows):
                                          │          buscar_imoveis · ver_imovel
                                          │          atualizar_lead · pedir_humano
                                          ├─ 5. "Resposta da IA": garantias em código
                                          ├─ 6. Formatar para WhatsApp (Markdown → *negrito*)
                                          └─ 7. Registro da interação (Postgres) e envio
                                                     │
            site (Next.js) ◀── GET /api/imoveis.json ┘ (catálogo)
            avisos para a equipe ──▶ tabela `avisos` ──▶ número do admin (envio real na fase 7)
```

- **n8n 2.49.8** (versão fixada por digest) e **Postgres 16** sobem num `docker compose` próprio.
- **Os workflows não são editados à mão no n8n.** `n8n/gerar_workflows.py` gera os JSONs, e o código
  de cada nó fica versionado e testável.
- **A busca, o filtro e a qualificação são código.** O LLM só escolhe os parâmetros e escreve a
  resposta.

Detalhes e o porquê de cada escolha: [`ARQUITETURA.md`](ARQUITETURA.md) e
[`docs/COMO-FUNCIONA.md`](docs/COMO-FUNCIONA.md).

---

## Decisões técnicas

### "O prompt orienta, o código garante"
O prompt (`prompts/sistema-v9.1.md`, versão 9.1) explica cada regra **com o porquê**, para o modelo
generalizar bem. Mas tudo o que não pode falhar é **garantido em código**, depois da resposta do
modelo. Cada garantia deixa uma marca no log quando age, e assim dá para medir quando o modelo errou.

| Garantia | O que faz |
|---|---|
| `apresentacao_pelo_codigo` | Na 1ª resposta, se a Clara não se apresentou, entra "Sou a Clara, assistente virtual…", sem repetir a saudação |
| `link_imovel_pelo_codigo` | Imóvel mostrado com preço e sem link ganha "Ver no site: <url>" (a url vem da ferramenta, nunca do modelo) |
| `link_pelo_codigo` | Busca vazia sempre leva o link do catálogo |
| `aviso_pelo_codigo` | Busca vazia sempre oferece deixar o perfil anotado, uma vez só |
| `exemplo_removido_pelo_codigo` | Remove "(ex.: …)" que o modelo cola depois de uma pergunta |
| `limpeza_pelo_codigo` | Remove restos de markup, e o formatador converte Markdown para o WhatsApp |
| preço formatado | A ferramenta já devolve "R$ 185.000" e "/mês", e o modelo só repassa |

Regras críticas nem passam pelo modelo:

- quem pode falar com o bot;
- deduplicação;
- trava de atendimento humano com expiração;
- comandos do admin;
- "quero falar com um atendente".

### Ferramentas tolerantes (campos opcionais)
No n8n, o 4º parâmetro do `$fromAI()` vira o valor padrão do campo no esquema que o modelo recebe, e
o campo deixa de ser obrigatório. Antes disso, quando o modelo omitia um campo, o n8n recusava a
chamada ("Required -> valor_min"), e o modelo repetia a chamada inteira, gastando tempo e tokens. Com
um campo obrigatório, o modelo também **inventava** um valor (um prazo que o cliente nunca disse).
Hoje só os campos essenciais são obrigatórios, como o código do imóvel no `ver_imovel`.

### API do site como fonte única
O catálogo vem de `GET /api/imoveis.json`, uma rota **estática gerada no mesmo build** das páginas do
site, com contrato versionado (`versao: 1`) e cache de 5 min.

- O que o cliente vê no site é exatamente o que a Clara sabe.
- "Aceita financiamento" e "Minha Casa Minha Vida" saem das mesmas características exibidas na página,
  por comparação exata de texto.
- Se o formato mudar, o fluxo **falha alto** em vez de responder com dados errados.

### Outras
- **Transparência:** a Clara se apresenta como assistente virtual e confirma que é uma IA se
  perguntarem.
- **Modelo reserva:** se o principal falhar, entra outro provedor.
- **Custo zero:** só modelos `:free`, com o limite diário levado em conta.
- **Segredos só no `.env`**, que fica fora do git. Os workflows referenciam as credenciais do n8n por
  id, nunca pelo valor.

---

## Testes e resultados medidos

**452 conferências offline**, que rodam o código **exato** dos nós (lido dos JSONs gerados), sem n8n e
sem chamar o modelo:

| Suíte | Conferências |
|---|---|
| `testes/fase5.test.js` (lead, humano, avisos, garantias, campos das ferramentas) | 191 |
| `testes/tool-buscar-imoveis.test.js` | 98 |
| `testes/prompt.test.js` | 57 |
| `testes/catalogo.test.js` (catálogo real do site) | 54 |
| `testes/porteiro.test.js` (filtro de segurança da entrada do WhatsApp) | 24 |
| `testes/formatar-whatsapp.test.js` | 15 |
| `testes/modelos.test.js` | 13 |

Além disso, um **teste integrado** (`testes/rodar-testes-fase5.sh`) sobe um n8n descartável, roda os
cenários pelo webhook e confere que houve **0 chamadas ao modelo**.

**Retestes de conversa** com roteiro fixo, registrados versão a versão em
[`docs/COMO-FUNCIONA.md`](docs/COMO-FUNCIONA.md). Exemplo de efeito medido, na mesma mensagem do
roteiro ("até uns 200 mil, pelo Minha Casa Minha Vida"), antes e depois das ferramentas tolerantes:

| | Antes | Depois |
|---|---|---|
| Tempo de resposta | 15,7 s | 11,5 s |
| Tokens | ~25 mil | 18,4 mil (~25% menos) |
| Chamada recusada pelo esquema | sim (o modelo repetiu a chamada) | não |
| Prazo inventado pelo modelo | sim | não |

---

## Como rodar

Pré-requisitos: Docker (no Windows, via WSL), Python 3 e Node.js.

```bash
# 1. Configuração: copie e preencha (o .env nunca vai para o git)
cp .env.example .env

# 2. n8n + Postgres do agente (o schema em sql/ roda na criação do volume)
docker compose --env-file .env -f docker/docker-compose.yml -p agente-imobiliaria up -d

# 3. Gerar os workflows a partir do código
python n8n/gerar_workflows.py

# 4. Importar os JSONs de n8n/workflows/ no n8n (localhost:5678), criar as credenciais
#    "Postgres Agente" e "OpenRouter Agente" e publicar as sub-workflows de ferramenta

# 5. Testes offline (não chamam o modelo)
for t in testes/*.test.js; do node "$t"; done
```

O chat de teste do próprio n8n ("Open chat") permite conversar com a Clara sem WhatsApp. A ligação
real com o WhatsApp (Evolution API) é a fase 7.

---

## Status e próximos passos

| Fase | Status |
|---|---|
| 1. Planejamento e arquitetura | ✅ |
| 2. Infraestrutura (n8n + Postgres) | ✅ |
| 3. Portão de segurança, sem IA | ✅ |
| 4. Cérebro (agente, ferramentas, memória) | ✅ |
| 5. Qualificação do lead e passagem para humano | ✅ |
| 6. Imóveis reais (API do site) | ✅ catálogo real do site nas ferramentas (14/12) |
| 7. Ligar no WhatsApp | 🟨 em andamento: segredos rotacionados e proteções da entrada prontas; falta envio, webhook real, teste com número real e escolha do modelo pago (os grátis oscilam em latência e limite) |
| 8. Portfólio | ⬜ vídeo de demonstração |

Acompanhamento detalhado em [`docs/ROADMAP.md`](docs/ROADMAP.md).

---

## Como este projeto foi desenvolvido

Desenvolvi com o **Claude Code** (IA da Anthropic) como par de programação. Eu defino os objetivos e
as regras, reviso e aprovo cada etapa, e rodo os retestes de conversa. A IA escreve o código e os
testes, sob regras que mantenho no projeto:

- trabalho por etapas com aprovação;
- nenhum segredo exibido;
- nada publicado sem OK;
- testes que não gastam chamadas ao modelo.

O histórico de decisões (o que mudou em cada versão do prompt e por quê) está em
[`docs/COMO-FUNCIONA.md`](docs/COMO-FUNCIONA.md).

---

## Estrutura

```
ARQUITETURA.md            arquitetura e decisões (com o porquê)
docker/docker-compose.yml n8n + Postgres do agente
n8n/gerar_workflows.py    gera todos os workflows (edite aqui, não no n8n)
n8n/workflows/            JSONs gerados (sem credenciais: só referências por id)
prompts/sistema-v1..v9.1.md evolução do prompt (em uso: v9.1)
sql/                      schema do banco do agente
testes/                   testes offline e integrados
docs/                     como funciona, roadmap, retomada
```
