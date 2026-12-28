# Retomada: comece por aqui

> Ao iniciar uma sessão nova, leia **este arquivo** e o **`docs/ROADMAP.md`** antes de qualquer coisa.
> Última atualização: 28/12/2026. **Fase 6 fechada** (reteste curto 5/5 em 13 e 14/12). **Rotação de segredos concluída:** `AGENTE_DB_PASSWORD` (16/12), `N8N_ENCRYPTION_KEY` (19/12) e `EVOLUTION_API_KEY` (19/12). **Fase 7 em andamento:** etapas 1 a 4 feitas: a 2 (porteiro) aplicada em 20/12; a 3 (envio pela fila) construída em 28/12 e **aplicada no real na etapa 4 (28/12)**, junto com a entrada ligada: principal e porteiro **publicados**, webhook da instância `principal` apontando para o porteiro, **`ENVIO_LIGADO=false`** e instância **desconectada** (sem QR Code). Prompt v9.1. **Repositório publicado** no GitHub (seção abaixo). Progresso: 75%.

## Próximo passo

1. **Fase 7: ligar no WhatsApp** (seção abaixo). Etapas 3 e 4 aplicadas no real em 28/12 ("Etapa 4: como ficou").
   Próximo: **etapa 5, QR Code com o envio desligado**, com OK. A partir de agora, ao conectar a instância, as
   mensagens recebidas pelo número **chegam ao porteiro**: só o número da lista passa; as respostas ficam na fila como
   "bloqueado: envio_desligado" até a etapa 6.
2. **Prompt congelado no v9.1** (v9 de 07/12 + os 3 exemplos com códigos reais, 09/12; nenhuma regra
   mudou): os achados que sobraram estão no `ROADMAP.md`, para avaliar na troca de modelo da fase 7 ou
   em baixa prioridade.

## Fase 7: andamento

| Etapa | O quê | Situação |
|---|---|---|
| 1 | `EVOLUTION_API_KEY` nova e URL da credencial da Evolution | ✅ 19/12 |
| 2 | Proteções: porteiro, senha no webhook, instância, idade, gravação na Evolution | ✅ 20/12 |
| 3 | Envio pela fila, com 2ª conferência da lista e a chave `ENVIO_LIGADO` | ✅ 28/12 (aplicada no real junto com a etapa 4) |
| 4 | Publicar o principal e depois o porteiro; apontar o webhook para a 5678 com a senha | ✅ 28/12 |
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
- **Script `scripts/aplicar-etapa2.sh`** (no repo desde 20/12, sem segredos: lê tudo do `.env`): qualquer falha (comando, `$(...)`, variável vazia, conferência, sinal) restaura o backup
  **uma vez** e para. Ensaiado em cópias sem rede: 6 falhas forçadas, cada uma parou no ponto exato; a aplicação
  sem erro foi até o fim. Testes depois: offline, integrado (porteiro 15/15, S0–S12) e 0 chamadas ao modelo.

## Etapa 4: como ficou (28/12, aplicada no real)

**O que foi aplicado**, pelo `scripts/aplicar-etapa4.sh` (sem segredos: lê tudo do `.env` e dos contêineres), nesta ordem:
1. backup em `~/backups-agente/etapa4-20261228-174127` (pasta 700, conferido com sha256): pasta de dados do n8n,
   `pg_dump` do banco do agente e do banco da Evolution, pasta de instâncias da Evolution, os dois `.env`, o compose
   da Evolution e a linha do webhook da instância como estava;
2. `ENVIO_LIGADO=false` no `.env` e o n8n **recriado** (conferido dentro do contêiner **antes** de qualquer publicação);
3. `sql/003_fila_envio.sql` no `agente_postgres` (as outras tabelas conferidas iguais, avisos antigos intactos);
4. credencial "Evolution API (envio)" (`TFevolutionEnv01`, cabeçalho `apikey` = `EVOLUTION_API_KEY`; antes, o script
   conferiu por hash que ela é igual à chave global da Evolution);
5. importados `enviar-da-fila`, `notificar-admin` e o principal (o `TFtestesEnvio` **não** foi para o real);
6. publicados nesta ordem: "TF | enviar da fila" + "notificar admin" (as outras 4 sub-workflows já estavam), depois o
   principal, por último o porteiro;
7. webhook da instância `principal` gravado **pela API da Evolution**: `http://host.docker.internal:5678/webhook/terra-firme-whatsapp`,
   ligado, só `MESSAGES_UPSERT`, com o cabeçalho `x-senha-porteiro` (a senha vai de contêiner a contêiner pelo stdin;
   conferida no banco da Evolution por hash). Antes, o script conferiu que a Evolution alcança o porteiro (sem senha: 403).
   O webhook antigo apontava para um n8n antigo na porta 8080 (está no backup).
- A Evolution **não foi reiniciada**, a instância continua `close` (QR Code não lido) e as contagens (mensagens,
  contatos, conversas) não mudaram.

**Verificação no real (tudo passou), sem modelo e sem envio:**
- webhook sem senha e com senha errada: 403;
- senha certa, número fora da lista: barrado no porteiro, sem execução visível, linhas apagadas do banco do n8n, o
  principal não foi chamado, banco do agente igual, nenhum rastro da marca nas tabelas e no log;
- número liberado mandando **`#status`** (comando: caminho sem IA): chegou ao principal, a interação foi registrada
  como comando e a resposta virou **1 envelope na fila, "bloqueado: envio_desligado"** (`fila_envio.id = 1`, deixado
  como registro; o lead do admin criado pelo comando foi apagado, como nos testes);
- execuções desde o início: **0 chamadas ao modelo, 0 chamadas de envio à Evolution**, 0 erros;
- depois de reiniciar o n8n: os 8 publicados, os 8 workflows iguais aos arquivos testados do repo, os outros
  workflows e credenciais iguais, todas as credenciais abrem (senha e chave da Evolution batem com o `.env`);
- logs do n8n e da Evolution sem erro desde o início.

**Ensaio antes do real** (cópia descartável numa rede interna sem internet, `scripts/ensaio-etapa4.sh`: n8n, banco do
agente e banco da Evolution copiados do real **só lendo**, e um dublê da API da Evolution que só grava o webhook na
cópia). 10 rodadas:
- 2 falhas **não planejadas** (erros meus, corrigidos): ajudantes no `/tmp` do n8n somem quando ele é recriado; e
  `true`/`t` numa comparação. Nas duas, o script restaurou uma vez, conferiu e parou;
- 7 falhas **forçadas**, uma por fase (backup, env, banco, credencial, workflows, publicar, webhook), com os 5 tipos
  (erro dentro de `$(...)`, variável inexistente, comando falho, sinal, conferência): todas restauraram **uma vez**,
  conferiram (dois `.env`, n8n, publicados, banco do agente sem `fila_envio`, Evolution com o webhook antigo, pasta de
  instâncias) e **pararam**. Na de backup, nada tinha mudado ainda: só religou o n8n e parou;
- 1 aplicação sem falha: CONCLUIDO, com a mesma verificação do real.
- Observação: no meio da série, o Claude Code encerrou a tarefa em segundo plano por falta de memória no PC (o WSL tem
  3,6 GB). A rodada em curso terminou sozinha (restaurou e parou); as seguintes rodaram uma por vez. A cópia do ensaio
  (que tinha cópias de segredos) foi apagada antes do real.

**Como desfazer, se for preciso** (com OK): o mesmo procedimento da restauração do script, a partir do backup
acima. Volta o `.env`, a pasta do n8n, o banco do agente (sem a `fila_envio`) e a linha do webhook da Evolution.

## Etapa 3: como ficou (28/12; aplicada no real na etapa 4)

**Mensagens marcadas como lidas (pendência do plano): está DESLIGADO.** Lido direto no banco da Evolution em 28/12, sem
mudar nada: na instância `principal`, `readMessages=false`, `readStatus=false`, `alwaysOnline=false`,
`syncFullHistory=false` (fica na tabela `Setting` da Evolution, por instância; o `~/evolution/.env` não tem essas
opções). Nada foi mudado. Também nenhum workflow chama a rota de "marcar como lida" (o teste confere que a Evolution
falsa só recebeu `sendText`). Para observar na etapa 6: se responder pelo aparelho vinculado faz o celular da empresa
mostrar a conversa como lida (comportamento do próprio WhatsApp, não dessa opção).

**Como a fila funciona, em palavras simples:**
- Antes, a resposta da Clara e os avisos só eram **gravados**. Agora, ao gravar, o mesmo comando também põe um
  "envelope" na **fila** (tabela `fila_envio`): para quem vai, o texto, e se é resposta ou aviso.
- Só entram na fila: respostas a números de WhatsApp (o chat de teste do n8n nunca entra), com texto de verdade
  (o silêncio de quando um corretor está atendendo não entra) e avisos **novos** de leads do WhatsApp, sempre
  endereçados ao `ADMIN_NUMBER`. Aviso de lead do chat de teste continua só `simulado`, como antes.
- Logo depois, o workflow **"TF | enviar da fila"** pega aquele envelope (e só ele), marca "conferindo" (assim o
  mesmo envelope nunca sai duas vezes) e faz a **2ª conferência**, lendo as regras do n8n naquela hora, sem confiar
  no porteiro: número na lista (com e sem o 9 é o mesmo número), aviso só para o admin, texto não vazio, envelope
  com menos de 5 min (`ENVIO_IDADE_MAX_MIN`), instância e URL da Evolution preenchidas e a chave
  **`ENVIO_LIGADO=true`**.
- Passou em tudo: **uma** chamada à Evolution (`/message/sendText`), sem nova tentativa automática (uma 2ª tentativa
  poderia mandar a mensagem duas vezes). Não passou: **não sai**, e o envelope fica `bloqueado` com **todos** os
  motivos (ex.: `fora_da_lista,envio_desligado`). Evolution respondeu erro: fica `erro`, com o código.
- O aviso ganha o mesmo resultado na tabela `avisos` (`enviado`, `bloqueado` ou `erro`).
- **Ninguém varre a fila.** Um envelope só é conferido no momento em que é criado. Por isso: os avisos de antes da
  etapa 3 (inclusive os dos leads de teste) **nunca entram na fila** e nunca saem; um envelope bloqueado não sai
  depois, mesmo que a chave seja ligada (ligar a chave não "despeja" nada acumulado); e um envelope que ficar parado
  (n8n caiu no meio) fica parado, visível na tabela.
- Só **um** nó do projeto fala com a Evolution: "Evolution: enviar texto", dentro do "TF | enviar da fila". A chave da
  Evolution fica numa credencial nova, **"Evolution API (envio)"** (cabeçalho `apikey`), nunca no workflow.
- Ordem real no pedido de atendente: o aviso ao admin entra na fila **antes** da resposta ao lead (a ferramenta
  `pedir_humano` roda antes de a resposta ser registrada). Os dois saem em segundos.

**No código:**
- `sql/003_fila_envio.sql`: tabela `fila_envio` e o status `bloqueado` na tabela `avisos`. Não copia nada antigo.
- `n8n/gerar_workflows.py`: "Registrar interação" grava e põe na fila no mesmo comando; principal termina em
  Registrar → Enviar da fila → **Saída** (a Saída devolve o texto, então o chat de teste mostra a resposta como antes);
  "notificar admin": "Gravar aviso" (antes "Gravar aviso (simulado)") → Enviar da fila; workflow novo
  `TFenviarDaFila` ("TF | enviar da fila") e `TFtestesEnvio` (só para o descartável).
- `.env.example`: `ENVIO_LIGADO=false` e `ENVIO_IDADE_MAX_MIN=` (vazio = 5).

**Testes (28/12), 0 chamadas ao modelo e 0 mensagens reais:**
- offline: `node testes/envio.test.js` 37/37 (regras da 2ª conferência, resposta da Evolution e ligação das peças);
  os outros 7 arquivos offline continuam passando (o `fase5.test.js` ganhou o destino do aviso: 192/192).
- `bash testes/rodar-testes-envio.sh` (novo): ambiente **100% descartável**, numa rede Docker **sem internet**:
  Postgres novo (só `sql/*.sql`), n8n sem o `.env` real (números e chaves inventados) e uma **Evolution falsa**
  (`testes/evolution-falsa.js`) que só anota para quem teria enviado e devolve o "eco" da mensagem como a real faz.
  Duas rodadas, todas as checagens passando:
  - `ENVIO_LIGADO=false`: E1–E11 todos bloqueados com `envio_desligado`; pelo webhook, 5 envelopes, todos bloqueados;
    **nenhuma** chamada à Evolution falsa.
  - `ENVIO_LIGADO=true`: 9 chamadas, só `sendText`, só para o lead e o admin da lista, chave e instância certas.
    Fora da lista, aviso para quem não é admin, texto vazio, envelope de 2 h, destino de grupo ou do chat de
    teste: bloqueados com o motivo. Sem o 9 sai com o 9. O mesmo envelope chamado de novo não sai. Erro 500
    da Evolution fica `erro`, tentado uma vez só.
  - nas duas: mensagem da equipe (`fromMe`) e os ecos da própria Clara não geraram nenhuma resposta; silêncio não
    entrou na fila; avisos antigos (`simulado` e um `pendente` esquecido) e um envelope antigo ficaram parados;
    o principal termina na Saída com o texto; nenhuma execução com erro; 0 chamadas ao OpenRouter.
- `bash testes/rodar-testes-fase5.sh`: tudo passando, e agora **também com banco descartável** em rede sem internet
  (antes usava o `agente_postgres` real). Novas checagens: tudo o que veio do WhatsApp ficou bloqueado
  (`envio_desligado`) e nada do chat de teste entrou na fila.

**Para aplicar (feito em 28/12, na etapa 4: ver acima):**
1. backup (como na etapa 2);
2. `sql/003_fila_envio.sql` no `agente_postgres` **antes** de importar os workflows (sem a tabela, o "notificar
   admin" publicado falharia até no chat de teste);
3. `ENVIO_LIGADO=false` no `.env` (ausente já é desligado, mas fica explícito) e recriar o n8n;
4. credencial "Evolution API (envio)" (`TFevolutionEnv01`, Header Auth `apikey` = `EVOLUTION_API_KEY` do `.env`);
5. importar `enviar-da-fila`, `notificar-admin` e o principal; publicar `TFenviarDaFila` junto com as 5
   sub-workflows (o principal e o porteiro continuam na ordem da etapa 4);
6. testes depois: offline, `rodar-testes-fase5.sh`, `rodar-testes-envio.sh` e 0 chamadas ao modelo.
- O `TFtestesEnvio` **não** vai para o n8n real (só existe no descartável).

**Para observar na etapa 6 (com a chave ligada, só o número pessoal):** se a Evolution entrega certo mandando o número
na forma com o 9 (ela costuma conferir as duas formas no WhatsApp); e o "lida" no celular da empresa (acima).

<details><summary>Plano original da etapa 3 (decidido em 20/12)</summary>

### Plano (20/12)

**O que muda:** hoje a resposta da Clara e os avisos só são gravados no banco; nada sai. Na etapa 3 entra o envio
pela Evolution, das respostas e dos avisos para o admin. Continua tudo parado na prática: a instância está
desconectada (QR Code só na etapa 5) e os workflows despublicados (até a etapa 4). Os testes usam uma **Evolution
falsa** dentro do n8n descartável, que só anota para quem teria enviado e o quê.

**Decisão do usuário (20/12): o envio vai por uma FILA**, não direto na resposta. As respostas e os avisos entram numa
fila no banco, e um passo separado confere cada item e só então envia. Assim toda saída passa pelo mesmo ponto de
conferência, e o que não passa fica registrado com o motivo.

**Riscos (o número conectado será o da empresa, que recebe leads reais):**
1. responder um cliente real (o pior);
2. enviar para o número errado (com ou sem o 9, com ou sem o 55);
3. disparar de uma vez os avisos antigos guardados como "simulado" (os de teste inclusive);
4. loop: a Clara respondendo a si mesma ou às mensagens que a equipe manda pelo celular da empresa;
5. atrapalhar o atendimento humano (ver a pendência das mensagens lidas, abaixo).

**Camadas de proteção (independentes: cada uma sozinha já impede o envio indevido):**
1. **Porteiro** (etapa 2, pronto): senha, instância certa, menos de 10 min, não enviada por nós (`fromMe`) e número
   da lista (hoje só o número pessoal do usuário).
2. **2ª conferência na hora do envio:** o destino é conferido de novo contra `ALLOWED_NUMBERS`, lido do `.env` naquele
   momento, sem confiar no porteiro, com o número na forma canônica (com e sem o 9 tratados igual). Fora da lista:
   **não sai** e fica registrado. Avisos só podem ir para `ADMIN_NUMBER`.
3. **Chave geral `ENVIO_LIGADO`, começando em `false`:** desligada, nada sai, mesmo com tudo publicado. O QR Code
   (etapa 5) é lido com ela desligada; ela só é ligada com OK do usuário, na hora do teste da etapa 6.
4. **Avisos antigos nunca saem:** nada criado antes da etapa 3 (nem os avisos de leads de teste) entra na fila; só o
   que for criado depois dela.
5. **Testes que provam cada camada** (0 chamadas ao modelo, 0 mensagens reais): fora da lista não envia; com e sem o 9
   é o mesmo número; mensagem da equipe ou da própria Clara não gera resposta; chave desligada não envia nada; avisos
   antigos ficam parados.

**Pendência antes do QR Code: mensagens marcadas como lidas.** Conferir se a Evolution está configurada para marcar as
mensagens recebidas como lidas (`readMessages` da instância; ver também `readStatus` e `alwaysOnline`). Ligada, as
conversas dos clientes apareceriam como lidas no celular da empresa, e a equipe poderia deixar de ver alguém.
**Preferência do usuário: deixar desligado.** Conferir na etapa 3 e, se estiver ligado, trazer para o usuário antes de
mudar.

</details>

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
  - desde 28/12 (etapa 4): também `TFenviarDaFila` ("TF | enviar da fila"), o principal (`TFagenteV1Principal`)
    e o porteiro (`TFporteiroWhatsapp`). São **8** publicados.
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
   - Depois de importar, republique o que foi reimportado, na ordem: sub-workflows e "enviar da fila", depois o
     principal, por último o porteiro (lista acima). Confira `ENVIO_LIGADO` dentro do n8n antes.
   - Na 2.49.8, quem aplica a publicação é o n8n rodando: espere cerca de 15 s.
3. **Testes que não gastam IA:**
   - offline: `node testes/*.test.js` (prompt, formatador, ferramentas, catálogo, fase 5, modelos, porteiro),
     com o catálogo fixo `testes/fixtures/imoveis-v1.json`;
   - envio pela fila (fase 7, etapa 3): `node testes/envio.test.js` e, no WSL, `bash testes/rodar-testes-envio.sh`
     (tudo descartável, rede sem internet, Evolution falsa, números inventados, rodadas com a chave desligada e ligada);
   - tudo integrado, num n8n descartável **e banco descartável** (desde 28/12): `bash testes/rodar-testes-fase5.sh`, no WSL. Ele roda
     T1–T10 (catálogo fixo, via servidor falso dentro do descartável), o catálogo fora do ar, S0–S12, o porteiro (senha, filtro e rastro), as ferramentas da fase 5 e os cenários pelo webhook, e confere 0 chamadas ao
     modelo.
   - A fumaça `testes/fumaca-fase4.sh` **gasta** requisições: rode só com OK do usuário.
4. **Outras regras:**
   - nada sai para o WhatsApp antes da etapa 6 da fase 7: `ENVIO_LIGADO` só vira `true` com OK do usuário;
   - não mexer no webhook da instância `principal` sem OK (desde 28/12 ele aponta para o porteiro, com a senha);
   - nada de LLM pago (limite de 50 requisições por dia nos modelos `:free`);
   - não exibir segredos do `.env`;
   - a Clara não responde a ninguém além do número pessoal do usuário;
   - ao fechar cada fase, atualizar o `docs/ROADMAP.md` e commitar junto;
   - trabalhar por etapas e **parar** para aprovação ao fim de cada uma.
