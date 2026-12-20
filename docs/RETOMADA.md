# Retomada: comece por aqui

> Ao iniciar uma sessão nova, leia **este arquivo** e o **`docs/ROADMAP.md`** antes de qualquer coisa.
> Última atualização: 20/12/2026. **Fase 6 fechada** (reteste curto 5/5 em 13 e 14/12). **Rotação de segredos concluída:** `AGENTE_DB_PASSWORD` (16/12), `N8N_ENCRYPTION_KEY` (19/12) e `EVOLUTION_API_KEY` (19/12). **Fase 7 em andamento:** etapas 1 e 2 feitas (a 2, porteiro, aplicada no n8n real e na Evolution em 20/12). Prompt v9.1. **Repositório publicado** no GitHub (seção abaixo). Progresso: 75%.

## Próximo passo

1. **Fase 7: ligar no WhatsApp** (seção abaixo). Próxima: **etapa 3** (envio), com OK.
2. **Prompt congelado no v9.1** (v9 de 07/12 + os 3 exemplos com códigos reais, 09/12; nenhuma regra
   mudou): os achados que sobraram estão no `ROADMAP.md`, para avaliar na troca de modelo da fase 7 ou
   em baixa prioridade.

## Fase 7: andamento

| Etapa | O quê | Situação |
|---|---|---|
| 1 | `EVOLUTION_API_KEY` nova e URL da credencial da Evolution | ✅ 19/12 |
| 2 | Proteções: porteiro, senha no webhook, instância, idade, gravação na Evolution | ✅ 20/12 |
| 3 | Envio, com 2ª conferência da lista de números antes de enviar | ⬜ |
| 4 | Publicar o principal e depois o porteiro; apontar o webhook para a 5678 com a senha | ⬜ |
| 5 | QR Code, com o envio desligado | ⬜ |
| 6 | Teste real pelo número pessoal, modelos grátis | ⬜ |
| 7 | Modelo pago | ⬜ |

**Etapa 2, como ficou no código:**
- `TFporteiroWhatsapp` ("TF | porteiro WhatsApp") é a única entrada do WhatsApp: senha (cabeçalho `x-senha-porteiro`,
  valor em `WEBHOOK_SENHA`), filtro e só então o principal. Sem a senha: 403.
- O filtro aceita só a instância de `EVOLUTION_INSTANCE` (vazia = ninguém passa) e descarta mensagem com mais de
  `MENSAGEM_IDADE_MAX_MIN` minutos (padrão 10) ou sem data.
- O porteiro não guarda execuções; o principal guarda por 72 h. No n8n 2.49, "não guardar" só **esconde** a execução
  na hora: a linha sai do banco na faxina seguinte, que passou de 15 para 1 min
  (`EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL=1`). Bytes da linha apagada podem ficar no espaço livre do arquivo
  SQLite até serem reaproveitados.
- **1ª aplicação (19/12) desfeita:** o script de aplicação falhou numa linha de resumo e restaurou o backup, mas não
  parou (o tratador de erro também rodava dentro dos `$(...)`, e o `exit` encerrava só o subshell).
- **Aplicada em 20/12**, com backup novo em `~/backups-agente/etapa2-20261220-200128`:
  - `WEBHOOK_SENHA` e `MENSAGEM_IDADE_MAX_MIN=10` no `.env`; credencial "Senha do webhook (porteiro)" (bate com o `.env`);
  - `TFporteiroWhatsapp` e `TFagenteV1Principal` importados **despublicados**, iguais aos arquivos testados do repo;
    publicadas continuam só as 5 sub-workflows; as 11 credenciais abrem; os outros workflows não mudaram;
  - no `~/evolution/.env`: `DATABASE_SAVE_DATA_CONTACTS=false`, `DATABASE_SAVE_DATA_CHATS=false` e
    `DATABASE_SAVE_DATA_HISTORIC=false` (o histórico do celular não é gravado ao ler o QR Code, etapa 5);
  - `NEW_MESSAGE` continua **ligada**: é dela que sai o reenvio quando o cliente vê "Aguardando mensagem";
  - Evolution igual a antes (instância desconectada, mesmo webhook, mesmas contagens de mensagens, contatos e conversas).
- **Script novo (fora do repo):** qualquer falha (comando, `$(...)`, variável vazia, conferência, sinal) restaura o backup
  **uma vez** e para. Ensaiado em cópias sem rede: 6 falhas forçadas, cada uma parou no ponto exato; a aplicação
  sem erro foi até o fim. Testes depois: offline, integrado (porteiro 15/15, S0–S12) e 0 chamadas ao modelo.

## Rotação de segredos (concluída em 19/12)

- Motivo: em 13/12 os valores de `AGENTE_DB_PASSWORD` e `N8N_ENCRYPTION_KEY` apareceram num print do chat de teste.
- **`AGENTE_DB_PASSWORD`, 16/12:** `ALTER ROLE`, `.env` e credencial "Postgres Agente" reimportada. A antiga é recusada.
- **`N8N_ENCRYPTION_KEY`, 19/12:** trocada no `.env` e no `config` da pasta de dados do n8n (os dois têm de ser iguais).
  - Só trocar a chave e reimportar as credenciais **não basta** no n8n 2.49: ela também embrulha as chaves internas da
    tabela `deployment_key`, e sem elas o n8n não sobe (foi a falha da 1ª tentativa, restaurada pelo backup).
  - Caminho que funcionou: backup, exportar as credenciais, parar o n8n, reembrulhar a `deployment_key` com a chave
    nova (`UPDATE`; um trigger proíbe apagar), trocar no `config` e no `.env`, recriar o n8n e reimportar.
- **`EVOLUTION_API_KEY`, 19/12:** trocada na Evolution, no `.env` e na credencial do n8n. A antiga é recusada (401).
- Backups em `~/backups-agente/` no WSL (pasta 700, fora do repo). Eles guardam os segredos **antigos**: servem para
  restaurar o estado daquela data.

## Fase 6 fechada (14/12)

- Catálogo real do site nas ferramentas (`/api/imoveis.json`, contrato v1), com `catalogo_indisponivel` e a
  garantia `catalogo_pelo_codigo` quando o site falha.
- Reteste de 13/12: 8/12, os 4 achados corrigidos no código (`proximo_passo` no `atualizar_lead`,
  `cartoes_pelo_codigo`, "casa" com casa de praia, cartão e condomínio).
- Garantia `aviso_fora_de_hora_pelo_codigo` (aviso oferecido com imóvel na tela).
- Reteste curto 5/5: A1 (1265, 1268), B1 (1271), D1 (1277) e H1 (1279). Ver `docs/COMO-FUNCIONA.md`,
  "Reteste da etapa 3 (13/12)".

## Repositório público (desde 09/12)

- O agente está publicado como portfólio em `github.com/jhonnalves/clara-agente-whatsapp`
  (remote `origin`). A publicação é o commit `3c81041`: README para portfólio, número de exemplo
  fictício e caminhos relativos.
- O repositório antigo, `lab-automacao-ia`, foi **arquivado**.
- **Regra:** tudo o que for commitado aqui fica público depois do push. Por isso, **nada pessoal nem
  do `.env`** nos commits: números reais, e-mail pessoal, caminhos `C:\Users\...`, chaves e senhas.
  Os commits usam o e-mail noreply do GitHub. Push só com OK do usuário.

## Onde estamos

- **Fase 5 pronta:**
  - lead, trava humana, comandos `#bot` e avisos na tabela `avisos`;
  - explicação em `docs/COMO-FUNCIONA.md`, seções "Fase 5", "Resultado do roteiro de chat da fase 5",
    "Prompt: v4 → v5", "Diagnóstico de lentidão (02/12)" e "Reteste do v5 (02/12)".
- **Prompt v9.1** (`prompts/sistema-v9.1.md`, desde 09/12: o v9 com os exemplos de código reais), com
  garantias no código:
  - oferta do aviso na busca vazia (`aviso_pelo_codigo`), que também reconhece "anot", "te chamar"
    etc.;
  - link do site na busca vazia (`link_pelo_codigo`);
  - `preco_formatado`;
  - limpeza de restos de markup (`limpeza_pelo_codigo`);
  - link em Markdown `[texto](url)` convertido para "texto: url" no "Formatar para WhatsApp";
  - apresentação na primeira resposta da IA (`apresentacao_pelo_codigo`);
  - link do imóvel no cartão (`link_imovel_pelo_codigo`);
  - campos não essenciais das ferramentas opcionais (padrão no 4º parâmetro do `$fromAI`);
  - "(ex.: …)" depois de pergunta removido (`exemplo_removido_pelo_codigo`);
  - descrição do `prazo` só com códigos internos;
  - catálogo fora do ar: resposta com imóvel, preço, "não temos" ou oferta de aviso trocada por frase fixa com o link
    (`catalogo_pelo_codigo`);
  - cartões dos imóveis achados quando a resposta não cita nenhum (`cartoes_pelo_codigo`, 13/12);
  - oferta do aviso trocada quando a busca achou imóvel (`aviso_fora_de_hora_pelo_codigo`, 13/12).
  Ver `docs/COMO-FUNCIONA.md`, de "Prompt: v5 → v6" até "Pós-v9".
- **Modelos** (desde 02/12):
  - principal: Nemotron 3.5 Lightning com raciocínio `low` (de 5 a 22 s por resposta no reteste);
  - reserva: Gemma, sem a opção de raciocínio;
  - timeout de 90 s nos dois nós.
  - Risco conhecido: não há reserva grátis confiável fora do Google e da Nvidia (`ROADMAP.md`).
- **Publicadas no n8n real:**
  - as 5 sub-workflows de ferramenta (as duas de imóveis sem o "(FAKE)" no nome desde 09/12):
    `TFtoolBuscarImoveis`, `TFtoolVerImovel`, `TFtoolAtualizarLead`,
    `TFtoolPedirHumano` e `TFnotificarAdmin`;
  - o fluxo principal continua **despublicado** (só é publicado na fase 7, com OK).
- **Mudou o `.env`?** `docker restart` não relê o arquivo. É preciso recriar só o n8n (no WSL, na
  raiz):
  `docker compose --env-file .env -f docker/docker-compose.yml -p agente-imobiliaria up -d --no-deps n8n`
- **Dados de teste no banco:** os leads `teste-*` do chat e os avisos deles ficam lá (nada é enviado
  antes da fase 7).

## Regras de trabalho (continuam valendo)

1. **Os workflows não se editam no n8n:**
   - edite `n8n/gerar_workflows.py`;
   - rode `python n8n/gerar_workflows.py`;
   - importe no container `agente_n8n`.
2. **Reimportar despublica.**
   - Depois de importar, republique **só** as sub-workflows de ferramenta (lista acima).
   - O fluxo principal fica **despublicado**.
   - Na 2.49.8, quem aplica a publicação é o n8n rodando: espere cerca de 15 s.
3. **Testes que não gastam IA:**
   - offline: `node testes/*.test.js` (prompt, formatador, ferramentas, catálogo, fase 5, modelos, porteiro),
     com o catálogo fixo `testes/fixtures/imoveis-v1.json`;
   - tudo integrado, num n8n descartável: `bash testes/rodar-testes-fase5.sh`, no WSL. Ele roda
     T1–T10 (catálogo fixo, via servidor falso dentro do descartável), o catálogo fora do ar, S0–S12, o porteiro (senha, filtro e rastro), as ferramentas da fase 5 e os cenários pelo webhook, e confere 0 chamadas ao
     modelo.
   - A fumaça `testes/fumaca-fase4.sh` **gasta** requisições: rode só com OK do usuário.
4. **Outras regras:**
   - nada sai para o WhatsApp antes da fase 7;
   - não mexer no webhook da instância `principal`;
   - nada de LLM pago (limite de 50 requisições por dia nos modelos `:free`);
   - não exibir segredos do `.env`;
   - a Clara não responde a ninguém além do número pessoal do usuário;
   - ao fechar cada fase, atualizar o `docs/ROADMAP.md` e commitar junto;
   - trabalhar por etapas e **parar** para aprovação ao fim de cada uma.
