# Roadmap: Agente Terra Firme

> Sessão nova? Comece lendo `docs/RETOMADA.md` e depois este arquivo.

**Progresso geral: 62%** (5 de 8 fases feitas)

| # | Fase | Status | O que é |
|---|---|---|---|
| 1 | Planejamento | ✅ feito | Diagnóstico do ambiente e arquitetura completa, com o porquê de cada decisão (`ARQUITETURA.md`). |
| 2 | Infraestrutura | ✅ feito | n8n (hoje 2.49.8, versão fixa) em `localhost:5678` + Postgres do agente, com backup e a mesma chave de criptografia. |
| 3 | O portão, sem IA | ✅ feito e revisado por você no n8n | Webhook → filtro de segurança → deduplicação, com S0–S9 e T1–T10 passando (`docs/COMO-FUNCIONA.md`). |
| 4 | O cérebro | ✅ feito e testado por você no chat (v3: 4/4) | AI Agent 3.1 com Nemotron (principal) + Gemma (reserva), prompt v3 em `prompts/sistema-v3.md` (assistente "Clara", nome e link do site configuráveis), formatação do WhatsApp garantida em código, ferramentas `buscar_imoveis` e `ver_imovel` (publicadas) e memória por telefone. Ideias para a v4 anotadas em `docs/COMO-FUNCIONA.md`. |
| 5 | Qualificação e humano | ✅ feito e testado por você no chat (roteiro 13/13 em 30/11, reteste do v5 em 02/12) | Ferramentas `atualizar_lead` e `pedir_humano` (publicadas), avisos registrados na tabela `avisos` (envio real na fase 7), trava `humano_ativo` com expiração de 24h, comandos `#bot on/off` e `#status`, pedido explícito de atendente sem IA e prompt v5 (`prompts/sistema-v5.md`). Modelo principal: Nemotron 3.5 Lightning com raciocínio `low` (diagnóstico de 02/12). |
| ✨ | Prompt v6 (acabamento) | ✅ feito em 03/12, retestado no mesmo dia | Os 5 achados do reteste do v5: oferta do aviso na `mensagem` da busca vazia + garantia `aviso_pelo_codigo`, `preco_formatado` e prompt `sistema-v6.md`. Detalhes em `docs/COMO-FUNCIONA.md`, "Prompt: v5 → v6". |
| ✨ | Prompt v7 | ✅ feito em 03/12, retestado em 06/12 | Achados do reteste do v6: limpeza de restos de markup (`limpeza_pelo_codigo`), mais formas de reconhecer a oferta do aviso, descrição do `prazo` só com códigos internos e prompt `sistema-v7.md`, em que cada regra diz o porquê (consultar `ver_imovel` antes de confirmar disponibilidade, perguntas abertas, oferecer o aviso e esperar). Pendências da varredura (opções entre parênteses na Qualificação, rótulos do resumo do lead, `falta_saber` da finalidade) em `docs/COMO-FUNCIONA.md`, "Prompt: v6 → v7". |
| ✨ | Prompt v8 | ✅ feito em 06/12, retestado em 07/12 | Achados do reteste do v7: garantia do link do site na busca vazia (`link_pelo_codigo`), link em Markdown convertido no "Formatar para WhatsApp", frase da garantia do aviso e descrição do `quer_alerta` reescritas para o cliente, e prompt `sistema-v8.md` (uma pergunta por mensagem, salvar sem comentar, não repetir imóvel já mostrado, oferta do aviso com exemplo em 2ª pessoa, `[[LEAD]]` marcado como dado interno). Para observar no reteste: a apresentação na 1ª mensagem. Detalhes em `docs/COMO-FUNCIONA.md`, "Reteste do v7" e "Prompt: v7 → v8". |
| ✨ | Prompt v9 | ✅ feito em 07/12, retestado no mesmo dia (objetivos atingidos) | Achados do reteste do v8: apresentação garantida no código na primeira resposta da IA (`apresentacao_pelo_codigo`, sinal `ia_ja_respondeu` lido do banco), "(ex.: …)" depois de pergunta removido (`exemplo_removido_pelo_codigo`), descrição do `atualizar_lead` dizendo que o que falta saber é para depois de buscar, e prompt `sistema-v9.md` (com finalidade, tipo e cidade, buscar e mostrar antes de perguntar valor ou prazo). Detalhes em `docs/COMO-FUNCIONA.md`, "Reteste do v8" e "Prompt: v8 → v9". |
| ✨ | Pós-v9: só código | ✅ feito em 07/12, retestado no mesmo dia | Sem v10 de prompt (decisão do usuário: retorno decrescente). Campos não essenciais do `buscar_imoveis` e do `atualizar_lead` opcionais, com padrão no 4º parâmetro do `$fromAI` (o n8n não recusa mais a chamada quando o modelo omite um campo), e garantia do link do imóvel no cartão (`link_imovel_pelo_codigo`). Detalhes em `docs/COMO-FUNCIONA.md`, "Reteste do v9", "Pós-v9" e "Reteste do pós-v9". |
| 🔎 | Para avaliar na troca de modelo (fase 7) | ⬜ só registrado | Achados do reteste do v9 que parecem limite do modelo, não do prompt: palavra quebrada ("Showo que temos", msg 1) e cartão de um imóvel já mostrado repetido inteiro (msg 2, apesar da regra (c) do v8; de novo no reteste do pós-v9). Do reteste do pós-v9: várias perguntas numeradas de uma vez (msg 1, contra a regra "uma pergunta por mensagem"), "imediatinho" e "Responde aí que eu aviso a equipe!" sem a pessoa ter aceitado o aviso (msg 2). Repetir o roteiro do reteste com o modelo novo e comparar. |
| ⬇️ | Baixa prioridade | ⬜ só registrado | MCMV dito duas vezes no cartão ("Aceita financiamento e está elegível ao Minha Casa Minha Vida"). O prazo chutado (`sem_prazo` salvo sem a pessoa ter dito, msg 2 do reteste do v9) não se repetiu no reteste do pós-v9: vinha do campo obrigatório. |
| 💡 | Mais de um interesse por cliente | ⬜ falta (só registrado) | Hoje cada lead guarda **um** perfil (uma linha em `leads`, com merge por `COALESCE`). Um cliente com dois interesses (ex.: comprar em Bragança **e** alugar em Salinópolis) tem o primeiro sobrescrito pelo segundo: finalidade, região e valor viram os do último pedido, e o alerta fica com o perfil errado. Precisa decidir o modelo, por exemplo uma tabela de buscas/interesses por lead. |
| 6 | Imóveis reais | 🟨 etapas 1, 2 e 3 feitas (09/12); falta o seu reteste no chat | Etapa 1 (07/12): investigação do site. Etapa 2 (07/12): rota `/api/imoveis.json` estática no repo do site (`../site-imobiliaria`, commits `9432680` e `9111cb3`), publicada em 07/12 com o seu OK. **Etapa 3 (09/12):** `buscar_imoveis` e `ver_imovel` leem o catálogo do site por HTTP Request (timeout 5 s + 1 nova tentativa; `versao` diferente de 1, fora do ar, HTML ou timeout → `catalogo_indisponivel`, com a garantia `catalogo_pelo_codigo` no fluxo), "terreno"/"lote" buscam os dois tipos, `alugado` explicado no `ver_imovel`, temporada com "/diária", `vagas_resumo` (resolve o "2 vagas cobertas" inventado) e prompt `sistema-v9.1.md` (só os 3 exemplos FAKE-0001 trocados por TF-0142, TF-0131 e TF-0163). Testes sem internet: cópia fixa do JSON e servidor falso dentro do n8n descartável. Detalhes e **roteiro de reteste (A1–H2)** em `docs/COMO-FUNCIONA.md`, "Fase 6, etapa 3". A fase fecha (e o progresso vai a 75%) depois do seu reteste. |
| ⚠️ | Antes da fase 7: rotação de segredos | ⬜ falta | Com backup antes: trocar `N8N_ENCRYPTION_KEY` (recriptografando as credenciais), `AGENTE_DB_PASSWORD` e `EVOLUTION_API_KEY` (hoje fraca). |
| 7 | Ligar no WhatsApp | ⬜ falta | Reconectar o QR Code, apontar o webhook da `principal` para a 5678 (com seu OK), corrigir a URL da credencial da Evolution (`host.docker.internal:8081`) e testar com o seu número. **Decidir o modelo pago** (ver risco abaixo). |
| 8 | Portfólio | ⬜ falta | Vídeo de demonstração, README do projeto e publicação na Workana. |

Legenda: ✅ feito · 🔄 em andamento · ⬜ falta

## Riscos conhecidos

- **Não existe modelo reserva grátis confiável fora do Google e da Nvidia** (diagnóstico de 02/12,
  `docs/COMO-FUNCIONA.md`).
  - Hoje: principal = Nemotron 3.5 Lightning (Nvidia), reserva = Gemma (Google AI Studio). O Gemma
    vive batendo no 429 do provedor grátis.
  - Os outros modelos grátis com ferramentas não servem: o ERNIE deu 429 e é "preview", e os demais
    são pequenos demais ou desconhecidos.
  - Se a Nvidia ficar lenta e o Google no limite ao mesmo tempo, o cliente fica sem resposta.
  - Isso entra na **decisão do modelo pago da fase 7**.

Este arquivo é atualizado e commitado ao fim de cada fase. O percentual conta só fases inteiras
(fases feitas ÷ 8).
