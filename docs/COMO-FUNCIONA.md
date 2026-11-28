# Como funciona: Agente Terra Firme v1 (parte 1)

> Escopo desta parte: **webhook → filtro de segurança → deduplicação → ferramenta fake de imóveis**.
> Ainda **sem IA** e **sem enviar nada** para o WhatsApp. O workflow está **despublicado**.

Cada nó tem duas perguntas respondidas: **o que faz** e **por que existe**. No fim há um
resumo de "perguntas de entrevista" com respostas curtas.

---

## Visão do fluxo

```
PRODUÇÃO (quando for publicado)
 Webhook Evolution ─┐
                    ├─▶ Filtro de segurança ─▶ Extrair dados ─▶ Deduplicação ─▶ Mensagem nova?
 TESTE (manual)     │                                                         │ sim        │ não
 Teste manual ─▶ Payloads de teste ─┘                                          ▼            ▼
                                                                   Mensagem pronta   Duplicada: ignorar
                                                                          │
                                                                          ▼
                                                          Ferramenta fake: buscar_imoveis
                                                          (sub-workflow "TF | tool buscar_imoveis (FAKE)")
```

São três workflows no n8n:

| Workflow | Para quê |
|---|---|
| **Agente Terra Firme - v1** | O fluxo principal (acima) |
| **TF \| tool buscar_imoveis (FAKE)** | A ferramenta de busca de imóveis, com catálogo falso de 2 imóveis |
| **TF \| testes buscar_imoveis (FAKE)** | Roda 10 casos de teste contra a ferramenta e mostra PASSOU/FALHOU |

---

## Workflow principal: "Agente Terra Firme - v1"

### 1. Webhook Evolution

- **O que faz:** abre uma URL (`/webhook/terra-firme-whatsapp`) que a Evolution API chama a cada
  mensagem recebida no WhatsApp (evento `MESSAGES_UPSERT`). Responde "OK" **imediatamente**
  (*Respond: Immediately*).
- **Por que existe:** é a porta de entrada. Responder na hora é importante: se o n8n demorasse
  (a IA leva segundos), a Evolution poderia achar que falhou e **reenviar o mesmo evento**.
- **Detalhe:** só funciona quando o workflow está **publicado**. Hoje está despublicado, então essa
  porta está fechada, e o webhook da instância `principal` ainda nem aponta para cá.

### 2. Teste manual (S1–S9) + Payloads de teste

- **O que faz:** quando você clica em **Execute workflow**, gera 10 mensagens **falsas** no mesmo
  formato que a Evolution envia: seu número, um número desconhecido, grupo, status, `@lid`, etc.
  Essas mensagens entram no **mesmo** filtro que as mensagens reais.
- **Por que existe:** para testar a segurança **sem WhatsApp, sem leads reais e sem risco**. Como o
  teste passa pelo mesmo nó de filtro da produção, ele prova que o filtro de verdade funciona, e não
  uma cópia dele.
- **Detalhe:** o seu número é lido de `ADMIN_NUMBER` (no `.env`) na hora da execução. Ele **não fica
  gravado** no workflow, então o JSON pode ir para o GitHub sem expor seu telefone.

### 3. Filtro de segurança ⭐ (o nó mais importante)

- **O que faz:** olha cada mensagem e só deixa passar se **todas** as regras forem verdadeiras:
  1. a lista `ALLOWED_NUMBERS` não está vazia;
  2. é uma mensagem recebida (`event = messages.upsert`);
  3. **não** foi enviada por nós (`fromMe = false`);
  4. tem um id (necessário para a deduplicação);
  5. **não** é de grupo (`@g.us`), status (`status@broadcast`) nem canal (`@newsletter`);
  6. dá para descobrir o telefone real (inclusive quando vem como `@lid`);
  7. o telefone está na lista de permitidos.
- **Por que existe:** a instância `principal` é o número de trabalho da SelucIA, **com leads reais**.
  Todas as mensagens deles chegam ao n8n. O filtro garante que **nenhuma IA, banco ou envio** aconteça
  para quem não está na lista. Por isso ele é o **primeiro** nó depois do webhook.
- **Conceitos-chave:**
  - **Fail closed** ("na dúvida, bloqueia"): se algo estiver estranho (lista vazia, telefone que não
    dá para identificar), a mensagem é descartada. Um bug no filtro deve causar "o bot não respondeu",
    nunca "o bot respondeu um cliente real".
  - **`fromMe`:** sem essa regra, cada resposta do bot voltaria como mensagem nova, e ele responderia
    a si mesmo em **loop infinito**, gastando API.
  - **`@lid`:** o WhatsApp às vezes esconde o telefone atrás de um ID interno. O filtro procura o
    número em `remoteJidAlt`/`senderPn`. Se não achar, descarta.
  - **9º dígito:** o WhatsApp às vezes identifica celulares brasileiros sem o 9. O filtro aceita as
    duas formas e **sempre devolve o número com o 9** (forma canônica). Assim a memória e o cadastro do
    lead usam sempre a mesma chave.
- **Por que é um nó Code e não vários nós IF?** Todas as regras ficam num lugar só, legíveis de cima
  para baixo, e "descartar" é simplesmente não devolver o item. Com 7 IFs encadeados seria fácil
  esquecer um caminho.

### 4. Extrair dados

- **O que faz:** tira do JSON grande e aninhado da Evolution só o que importa: `telefone`,
  `message_id`, `nome`, `tipo_msg`, `texto` e `recebida_em`.
- **Por que existe:** daqui para a frente todos os nós usam nomes simples (`$json.texto`) em vez de
  caminhos frágeis como `$json.data.message.extendedTextMessage.text`. Se a Evolution mudar o formato,
  só este nó muda.
- **Detalhe:** o texto pode vir em `conversation` (mensagem simples) ou em
  `extendedTextMessage.text` (mensagem com link/citação). O nó tenta os dois.

### 5. Deduplicação (Postgres)

- **O que faz:** tenta gravar o `message_id` na tabela `mensagens_processadas`. Se o id já existe, o
  banco não grava (`ON CONFLICT DO NOTHING`) e o nó devolve `nova = false`.
- **Por que existe:** a Evolution às vezes entrega **o mesmo evento duas vezes** (reconexão,
  reenvio). Sem isso, o lead receberia **duas respostas** e você pagaria duas chamadas de IA.
- **Por que no banco e não em memória?** Porque duas execuções do n8n podem rodar **ao mesmo tempo**.
  A chave primária do Postgres garante que só uma delas consegue gravar o id. É uma trava atômica,
  sem condição de corrida.
- **Configuração importante:** *Query Batching = independently*. Cada mensagem é uma consulta
  separada, para que duas mensagens iguais no mesmo lote também sejam detectadas.
- **Credencial:** "Postgres Agente" aponta para o container `agente_postgres` (banco **só do
  agente**, sem porta aberta para fora). Não é o banco da Evolution.

### 6. Mensagem nova?

- **O que faz:** um IF simples. `nova = true` vai para a frente, `nova = false` vai para
  "Duplicada: ignorar".
- **Por que existe:** separar a decisão ("é nova?") da ação (gravar no banco) deixa o fluxo legível no
  editor: dá para ver, visualmente, para onde vão as duplicadas.

### 7. Mensagem pronta / Duplicada: ignorar

- **Mensagem pronta:** remonta os dados da mensagem (telefone, texto…) a partir do nó
  "Extrair dados". Existe porque a saída do Postgres só tem `message_id` e `nova`, e os próximos nós
  (lead, IA) precisam do resto.
- **Duplicada: ignorar:** um nó que não faz nada (*No Operation*). Existe só para deixar **explícito**
  no desenho que duplicadas terminam ali.

### 8. Ferramenta fake: buscar_imoveis

- **O que faz:** chama a sub-workflow "TF | tool buscar_imoveis (FAKE)" e recebe a lista de imóveis.
- **Por que existe agora:** é um **marcador de lugar** (*placeholder*). Na próxima etapa, quem vai
  chamar a ferramenta é o **agente de IA**, escolhendo os filtros conforme a conversa. Por enquanto ela
  é chamada sem filtros, só para provar que a cadeia está ligada.
- **Versão do nó e modo:** *Execute Workflow* v1.3, no modo **"Run once with all items"** (o modo
  recomendado; "Run once for each item" foi descontinuado).
  - Todos os itens vão numa **única** execução da sub-workflow, em vez de uma execução por item.
  - O resultado é o mesmo: os nós Code da ferramenta rodam "uma vez por item", então cada mensagem
    recebe a sua resposta, na mesma ordem.
  - Não precisou de *Loop Over Items*. O loop só seria necessário se a sub-workflow tratasse o lote
    inteiro de uma vez (ex.: somando itens). Aqui, cada item é independente.
  - *Workflow Inputs* fica vazio porque o gatilho da sub-workflow é *passthrough* (aceita os dados
    como vierem). Assim os dados passam inteiros.

---

## Sub-workflow: "TF | tool buscar_imoveis (FAKE)"

### Chamado por outro workflow

- **O que faz:** recebe os parâmetros de busca: `finalidade`, `tipo`, `cidade`, `preco_max`,
  `quartos_min`, `financiamento`. Todos são opcionais.
- **Por que é uma sub-workflow separada:** pode ser testada sozinha, e o mesmo código vai servir
  tanto para o fluxo de hoje quanto para o agente de IA amanhã (*Call n8n Workflow Tool*).

### Catálogo FAKE (2 imóveis)

- **O que faz:** devolve um catálogo com **exatamente o formato** combinado para o futuro
  `/api/imoveis.json` do site (ARQUITETURA.md, seção 4.2): `versao`, `imoveis[]` com os mesmos campos
  do site, mais os campos novos `aceita_financiamento`, `elegivel_mcmv` e `condicoes_pagamento`.
  - `FAKE-0001`: casa à **venda** em Bragança, R$ 185 mil, aceita financiamento e **MCMV**.
  - `FAKE-0002`: apartamento para **aluguel** em Belém, R$ 2.200/mês, sem financiamento.
- **Por que existe:** o site ainda não expõe JSON. Com o catálogo falso no **mesmo formato**, todo o
  resto pode ser construído e testado agora. Quando a rota do site existir, **só este nó** é trocado
  por um *HTTP Request*, e o nó de filtro continua idêntico.
- **Por que os códigos são `FAKE-…` e os títulos têm `[FAKE]`?** Para nunca serem confundidos com
  imóveis reais (`TF-…`), nem por você nem pela IA.

### Filtrar imóveis

- **O que faz:** aplica os filtros em **código** e devolve no máximo 5 resultados resumidos.
  - Só oferece imóveis `disponivel`, nunca `vendido`/`reservado`.
  - Traduz a linguagem do lead para a do site: o lead diz "**compra**", o site usa "**venda**".
  - Ignora acentos e maiúsculas ("braganca" = "Bragança").
  - `financiamento: "mcmv"` exige `elegivel_mcmv = true`. `"financiamento"` exige
    `aceita_financiamento = true`.
  - Ordena com os destaques primeiro e depois pelo menor preço.
  - Valor inválido (ex.: finalidade "permuta") devolve `{ erro: ... }` explicando os valores aceitos.
    Assim a IA pode corrigir a chamada.
  - Catálogo com `versao` diferente de 1 faz o nó **falhar alto**, em vez de responder com dados
    errados.
- **Por que filtrar em código e não deixar a IA filtrar?** Comparar números e textos é um trabalho
  **exato**, e LLMs erram aritmética e inventam. A IA só escolhe **os parâmetros**. O código decide
  **o que existe**. Isso é o que impede o bot de oferecer um imóvel que não está no catálogo.
- **Por que resultado resumido?** Menos texto para a IA ler significa menos custo, menos latência e
  menos chance de ela "misturar" informações.

---

## Testes

### Segurança (S0–S9)

| Teste | Simula | Esperado |
|---|---|---|
| S0 | (controle) seu número, mensagem normal | passa |
| S1 | número que não está na lista | descarta |
| S2 | mensagem do seu número com `fromMe = true` | descarta |
| S3 | mensagem de **grupo** (`@g.us`), mesmo enviada por você | descarta |
| S4 | **status** (`status@broadcast`) | descarta |
| S5 | `@lid` **sem** telefone alternativo | descarta |
| S6 | `@lid` **com** `remoteJidAlt` = seu número | passa |
| S7 | seu número **sem o 9º dígito** | passa (e vira o número com 9) |
| S8 | `ALLOWED_NUMBERS` vazio | **tudo** descartado |
| S9 | a mesma mensagem (mesmo id) duas vezes | 1ª passa, 2ª duplicada |

**Como rodar:**
- **Na interface:** abra "Agente Terra Firme - v1" e clique em **Execute workflow**. Em cada nó dá
  para ver quantos itens entraram e saíram. Os campos `_teste` mostram qual caso é cada item.
- **Pela CLI** (no WSL, na raiz do repo): `bash testes/rodar-testes-seguranca.sh`. Imprime a tabela
  PASSOU/FALHOU e roda também o S8, com a lista vazia só para aquele processo.

### Ferramenta (T1–T10)

- **Na interface:** abra "TF | testes buscar_imoveis (FAKE)" e clique em **Execute workflow**. O nó
  *Conferir* mostra PASSOU/FALHOU por caso.
- **Fora do n8n:** `node testes/tool-buscar-imoveis.test.js`. Roda o código **exato** dos nós Code
  (lido dos JSONs) com dados simulados.

---

## ⚠️ Regra do n8n 2.x: sub-workflows e publicação

No n8n 2.x, quando um workflow chama outro (*Execute Workflow* ou, no futuro, a ferramenta da IA):

| Como o workflow principal rodou | Versão da sub-workflow usada |
|---|---|
| Manual (botão *Execute workflow*) ou chat de teste | **rascunho** (não precisa publicar) |
| Produção (webhook), CLI, agendamento | **publicada**. Se não estiver publicada: *"Workflow is not active and cannot be executed"* |

Consequências:
- Pela interface, tudo funciona sem publicar nada.
- Pela CLI, o fluxo para no nó da ferramenta. É esperado e não afeta os testes S0–S9, que
  acontecem antes.
- **Na 2.49.x**, publicar virou um processo em duas partes:
  - O `n8n publish:workflow` só grava um **pedido** de publicação.
  - Quem aplica o pedido é o n8n **rodando**, que confere a fila a cada 15 s.
  - Sem o servidor ligado, a sub-workflow continua "not active".
- Para testar o fluxo **inteiro** pela CLI sem publicar nada no seu n8n, use um n8n **descartável**,
  com o servidor ligado:
  - Um container temporário com banco vazio, sem porta e sem volume.
  - Ele importa os 3 workflows e publica a ferramenta **só lá dentro**.
  - Roda T1–T10 e S0–S9 e depois é apagado.
  - Foi assim que a troca para o nó v1.3 foi validada. O script dos testes aceita
    `N8N_CONTAINER=<nome>` para apontar para outro container.
- **Na integração real, a sub-workflow da ferramenta precisará ser publicada.** Publicá-la é seguro:
  ela não tem webhook nem gatilho externo, só pode ser chamada por outro workflow do mesmo dono
  (`callerPolicy: workflowsFromSameOwner`).

---

## Relatório de migração para o n8n 3.0 (rodado em 28/11/2026, na 2.49.8)

O n8n tem 69 regras que apontam o que vai quebrar ou mudar na 3.0. Resultado:

- **Workflows `TF` (os deste projeto): nenhum achado.**
- **Workflow antigo "Template Bruno Gabarra…":**
  - Usa o AI Agent na versão 1.7, e versões abaixo da 2 deixam de existir na 3.0.
  - Não é nosso. O nosso agente nasce na versão 3.1.
- **Configuração da instância:** são 4 padrões que vão mudar. Hoje dependemos do valor atual sem tê-lo
  escrito no compose.
  - **Pacotes da comunidade não verificados desligados por padrão.** É o que mais importa para nós: o
    nó da Evolution é um pacote da comunidade. Antes da 3.0, fixar
    `N8N_UNVERIFIED_PACKAGES_ENABLED=true` no compose.
  - **Tempo máximo do nó Code cai de 5 min para 1 min.** Nossos nós Code levam milissegundos, então
    não nos afeta. Ainda assim, vale fixar.
  - **Limites do nó de compressão (zip) menores.** Não usamos esse nó.
  - **Importar workflow por URL sai do editor.** Não usamos.
- Nada foi corrigido ainda (decisão sua).

---

## Perguntas de entrevista (respostas curtas)

**Por que o filtro é o primeiro nó?**
Porque o número é de trabalho, com leads reais. Nada que custa dinheiro ou fala com o cliente (IA,
banco, envio) pode rodar antes de sabermos que a mensagem é de um número autorizado.

**O que é "fail closed"?**
Na dúvida, bloqueia. O erro aceitável é o bot ficar em silêncio, nunca responder quem não devia.

**Como você evita o bot responder a si mesmo?**
Descartando `fromMe = true`. As respostas do bot, as mensagens do atendente humano e os avisos
saem do próprio número e voltam como evento com `fromMe = true`.

**Como evita resposta duplicada?**
Com o id da mensagem como chave primária no Postgres. `INSERT … ON CONFLICT DO NOTHING` é atômico, e
só a primeira execução "ganha", mesmo com execuções simultâneas.

**Como garante que o bot não inventa imóveis?**
Os dados vêm de uma ferramenta, não da memória do modelo. A filtragem é feita em código, e o prompt
proíbe citar imóvel que a ferramenta não devolveu.

**Por que um catálogo fake no mesmo formato do site?**
Para construir e testar tudo antes do site estar pronto, trocando depois **um único nó**. É o
princípio de depender de um **contrato** (o formato do JSON), não de uma implementação.

**Como você testou sem arriscar os leads reais?**
Payloads falsos, gerados dentro do próprio workflow e passando pelo **mesmo** filtro da produção. O
workflow está despublicado e o webhook da Evolution não aponta para ele.
