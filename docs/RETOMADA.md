# Retomada: comece por aqui

> Ao iniciar uma sessão nova, leia **este arquivo** e o **`docs/ROADMAP.md`** antes de qualquer coisa.
> Última atualização: 06/12/2026. **Fase 5 fechada**, **reteste do v7 feito** e **prompt v8 aplicado** (falta o reteste no chat). Progresso: 62%.

## Próximo passo

1. **Post da Clara no LinkedIn** (tarefa do usuário). Material para isso em `docs/COMO-FUNCIONA.md`:
   - roteiro de chat da fase 5;
   - reteste do v5;
   - diagnóstico de lentidão.
2. **Reteste do v8 no chat** (tarefa do usuário, gasta requisições): repetir as 5 mensagens do reteste
   do v7, em duas sessões (`docs/COMO-FUNCIONA.md`, "Reteste do v7 (06/12)"), e conferir:
   - uma pergunta por mensagem (a msg 1 do v7 fez 3);
   - sem "salvo seu perfil", sem "Anotei que…" e sem "aviso de alerta";
   - o imóvel repetido pela busca não volta com código, preço e link;
   - a busca vazia tem o link do site (ou `link_pelo_codigo` no log) e oferece o aviso em 2ª pessoa,
     sem "chamá-la";
   - nenhum `[texto](url)` na resposta registrada em `interacoes`;
   - **observar:** a 1ª mensagem se apresenta? (no v7 não se apresentou; se repetir, garantir no
     código).
3. **Depois, a fase 6 (imóveis reais):** a rota `/api/imoveis.json` no site (tarefa do usuário) e a
   troca do catálogo fake pelo HTTP Request, com o campo `vagas_cobertas`. O novo catálogo precisa
   manter `preco` e `finalidade`, porque o `preco_formatado` sai deles.

## Onde estamos

- **Fase 5 pronta:**
  - lead, trava humana, comandos `#bot` e avisos na tabela `avisos`;
  - explicação em `docs/COMO-FUNCIONA.md`, seções "Fase 5", "Resultado do roteiro de chat da fase 5",
    "Prompt: v4 → v5", "Diagnóstico de lentidão (02/12)" e "Reteste do v5 (02/12)".
- **Prompt v8** (`prompts/sistema-v8.md`, desde 06/12), com garantias no código:
  - oferta do aviso na busca vazia (`aviso_pelo_codigo`), que também reconhece "anot", "te chamar"
    etc.;
  - link do site na busca vazia (`link_pelo_codigo`);
  - `preco_formatado`;
  - limpeza de restos de markup (`limpeza_pelo_codigo`);
  - link em Markdown `[texto](url)` convertido para "texto: url" no "Formatar para WhatsApp";
  - descrição do `prazo` só com códigos internos.
  Ver `docs/COMO-FUNCIONA.md`, de "Prompt: v5 → v6" até "Prompt: v7 → v8".
- **Modelos** (desde 02/12):
  - principal: Nemotron 3.5 Lightning com raciocínio `low` (de 5 a 22 s por resposta no reteste);
  - reserva: Gemma, sem a opção de raciocínio;
  - timeout de 90 s nos dois nós.
  - Risco conhecido: não há reserva grátis confiável fora do Google e da Nvidia (`ROADMAP.md`).
- **Publicadas no n8n real:**
  - as 5 sub-workflows de ferramenta: `TFtoolBuscarImoveis`, `TFtoolVerImovel`, `TFtoolAtualizarLead`,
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
   - offline: `node testes/*.test.js` (prompt, formatador, ferramentas, fase 5, modelos);
   - tudo integrado, num n8n descartável: `bash testes/rodar-testes-fase5.sh`, no WSL. Ele roda
     T1–T10, S0–S9, as ferramentas da fase 5 e os cenários pelo webhook, e confere 0 chamadas ao
     modelo.
   - A fumaça `testes/fumaca-fase4.sh` **gasta** requisições: rode só com OK do usuário.
4. **Outras regras:**
   - nada sai para o WhatsApp antes da fase 7;
   - não mexer no webhook da instância `principal`;
   - nada de LLM pago (limite de 50 requisições por dia nos modelos `:free`);
   - não exibir segredos do `.env`;
   - antes da fase 7, fazer a rotação de segredos;
   - ao fechar cada fase, atualizar o `docs/ROADMAP.md` e commitar junto;
   - trabalhar por etapas e **parar** para aprovação ao fim de cada uma.
