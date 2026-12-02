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
| ✨ | Prompt v6 (acabamento) | ⬜ falta (só registrado) | Achados do reteste do v5 (02/12), detalhes em `docs/COMO-FUNCIONA.md`, "Reteste do v5 (02/12)": **a)** a busca vazia não oferece o aviso, porque o `falta_saber` do `atualizar_lead` ganha da regra do prompt. Proposta: garantir no código, com o campo `mensagem` do `buscar_imoveis` pedindo a oferta do aviso (como já faz com o link); **b)** não listar as categorias do cadastro nas perguntas ao cliente ("imediato, até 3 meses, 3 a 6 meses..."); **c)** não repetir o cartão de um imóvel já mostrado na conversa; **d)** preço "R$ 185 000" → "R$ 185.000" (formatação no código); **e)** "aceita MCMV e está elegível ao programa" é repetição. |
| 6 | Imóveis reais | ⬜ falta | Rota `/api/imoveis.json` no site (tarefa sua, no repo do site) e troca do catálogo fake pelo HTTP Request. Incluir um campo claro de **vagas cobertas** (ex.: `vagas_cobertas`), porque "vagas: 2" + "Garagem coberta" levou a IA a dizer "2 vagas cobertas" (aconteceu de novo no roteiro da fase 5, msg 3, em 30/11). |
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
