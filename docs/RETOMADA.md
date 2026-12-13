# Retomada: comece por aqui

> Ao iniciar uma sessão nova, leia **este arquivo** e o **`docs/ROADMAP.md`** antes de qualquer coisa.
> Última atualização: 13/12/2026. **Fase 6, etapa 3 feita**, reteste de 13/12 com 8/12 e os 4 achados corrigidos; reteste curto: A1 e B1 ok, faltam H1 e D1. **Fase 5 fechada**, **reteste do v9 aprovado** e garantias pós-v9 no código (ferramentas tolerantes e link do imóvel). Prompt v9.1 (só os exemplos de código trocados). **Repositório publicado** no GitHub (seção abaixo). Progresso: 62%.

## Próximo passo

1. **Post da Clara no LinkedIn** (tarefa do usuário). Material para isso em `docs/COMO-FUNCIONA.md`:
   - roteiro de chat da fase 5;
   - reteste do v5;
   - diagnóstico de lentidão.
2. **Fase 6, etapa 3: reteste de 13/12 deu 8/12, sem nenhuma invenção. Os 4 achados foram corrigidos no
   código** (prompt sem mudança). No reteste curto da tarde, **A1 e B1 passaram**, e o aviso oferecido com imóvel
   achado virou a garantia `aviso_fora_de_hora_pelo_codigo`. **Falta rodar H1 e D1** (o modelo bateu o limite
   diário em 13/12). O roteiro está em `docs/COMO-FUNCIONA.md`, "Reteste da etapa 3 (13/12)". Quem roda é você.
   Depois dele, a fase 6 fecha (75%).
   - `atualizar_lead` devolve `proximo_passo` (uma orientação: buscar e mostrar antes, depois UMA pergunta), e não
     mais a lista `falta_saber`.
   - Garantia nova `cartoes_pelo_codigo`: a busca achou e a resposta não cita → os cartões entram pelo código.
   - "casa" busca também casa de praia.
   - Catálogo fora do ar não vira "não temos" nem oferta de aviso.
   - Link do cartão numa linha própria, e condomínio com "/mês".
   - Aviso oferecido com imóvel na tela → trocado por "Quer mais detalhes sobre ele ou que eu chame um corretor
     para combinar uma visita?" (`aviso_fora_de_hora_pelo_codigo`).
3. **Prompt congelado no v9.1** (v9 de 07/12 + os 3 exemplos com códigos reais, 09/12; nenhuma regra
   mudou): os achados que sobraram estão no `ROADMAP.md`, para avaliar na troca de modelo da fase 7 ou
   em baixa prioridade.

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
   - offline: `node testes/*.test.js` (prompt, formatador, ferramentas, catálogo, fase 5, modelos),
     com o catálogo fixo `testes/fixtures/imoveis-v1.json`;
   - tudo integrado, num n8n descartável: `bash testes/rodar-testes-fase5.sh`, no WSL. Ele roda
     T1–T10 (catálogo fixo, via servidor falso dentro do descartável), o catálogo fora do ar, S0–S9, as ferramentas da fase 5 e os cenários pelo webhook, e confere 0 chamadas ao
     modelo.
   - A fumaça `testes/fumaca-fase4.sh` **gasta** requisições: rode só com OK do usuário.
4. **Outras regras:**
   - nada sai para o WhatsApp antes da fase 7;
   - não mexer no webhook da instância `principal`;
   - nada de LLM pago (limite de 50 requisições por dia nos modelos `:free`);
   - não exibir segredos do `.env`;
   - antes da fase 7, a rotação de segredos é **OBRIGATÓRIA**: em 13/12 os valores de `AGENTE_DB_PASSWORD` e
     `N8N_ENCRYPTION_KEY` apareceram num print do chat de teste;
   - ao fechar cada fase, atualizar o `docs/ROADMAP.md` e commitar junto;
   - trabalhar por etapas e **parar** para aprovação ao fim de cada uma.
