# Retomada: comece por aqui

> Ao iniciar uma sessão nova, leia **este arquivo** e o **`docs/ROADMAP.md`** antes de qualquer coisa.
> Última atualização: 03/12/2026. **Fase 5 fechada** e **prompt v6 aplicado** (falta o reteste no chat). Progresso: 62%.

## Próximo passo

1. **Post da Clara no LinkedIn** (tarefa do usuário). Material para isso em `docs/COMO-FUNCIONA.md`:
   - roteiro de chat da fase 5;
   - reteste do v5;
   - diagnóstico de lentidão.
2. **Reteste do v6 no chat** (tarefa do usuário, gasta requisições): repetir as msgs 5, 7 e 7b do
   reteste do v5 e conferir:
   - a busca vazia oferece o aviso na mesma mensagem (pela IA, ou com `aviso_pelo_codigo` no log);
   - a pergunta do prazo é aberta, sem listar as categorias;
   - o cartão do imóvel não se repete;
   - o preço aparece como "R$ 185.000".
3. **Depois, a fase 6 (imóveis reais):** a rota `/api/imoveis.json` no site (tarefa do usuário) e a
   troca do catálogo fake pelo HTTP Request, com o campo `vagas_cobertas`. O novo catálogo precisa
   manter `preco` e `finalidade`, porque o `preco_formatado` sai deles.

## Onde estamos

- **Fase 5 pronta:**
  - lead, trava humana, comandos `#bot` e avisos na tabela `avisos`;
  - explicação em `docs/COMO-FUNCIONA.md`, seções "Fase 5", "Resultado do roteiro de chat da fase 5",
    "Prompt: v4 → v5", "Diagnóstico de lentidão (02/12)" e "Reteste do v5 (02/12)".
- **Prompt v6** (`prompts/sistema-v6.md`, desde 03/12), com garantias no código: oferta do aviso
  na busca vazia (`aviso_pelo_codigo` no log) e `preco_formatado`. Ver `docs/COMO-FUNCIONA.md`,
  "Prompt: v5 → v6".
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
