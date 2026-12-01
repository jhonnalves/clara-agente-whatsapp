# Roadmap: Agente Terra Firme

> Sessão nova? Comece lendo `docs/RETOMADA.md` e depois este arquivo.

**Progresso geral: 50%** (4 de 8 fases feitas)

| # | Fase | Status | O que é |
|---|---|---|---|
| 1 | Planejamento | ✅ feito | Diagnóstico do ambiente e arquitetura completa, com o porquê de cada decisão (`ARQUITETURA.md`). |
| 2 | Infraestrutura | ✅ feito | n8n (hoje 2.49.8, versão fixa) em `localhost:5678` + Postgres do agente, com backup e a mesma chave de criptografia. |
| 3 | O portão, sem IA | ✅ feito e revisado por você no n8n | Webhook → filtro de segurança → deduplicação, com S0–S9 e T1–T10 passando (`docs/COMO-FUNCIONA.md`). |
| 4 | O cérebro | ✅ feito e testado por você no chat (v3: 4/4) | AI Agent 3.1 com Nemotron (principal) + Gemma (reserva), prompt v3 em `prompts/sistema-v3.md` (assistente "Clara", nome e link do site configuráveis), formatação do WhatsApp garantida em código, ferramentas `buscar_imoveis` e `ver_imovel` (publicadas) e memória por telefone. Ideias para a v4 anotadas em `docs/COMO-FUNCIONA.md`. |
| 5 | Qualificação e humano | 🔄 roteiro de chat feito (13/13); correções de 01/12 aplicadas e prompt v5 em rascunho, aguardando sua revisão | Ferramentas `atualizar_lead` e `pedir_humano` (publicadas), avisos registrados na tabela `avisos` (envio real na fase 7), trava `humano_ativo` com expiração de 24h, comandos `#bot on/off` e `#status`, pedido explícito de atendente sem IA e prompt v4 (`prompts/sistema-v4.md`). Fecha depois do roteiro de chat (`docs/RETOMADA.md`). |
| 6 | Imóveis reais | ⬜ falta | Rota `/api/imoveis.json` no site (tarefa sua, no repo do site) e troca do catálogo fake pelo HTTP Request. Incluir um campo claro de **vagas cobertas** (ex.: `vagas_cobertas`), porque "vagas: 2" + "Garagem coberta" levou a IA a dizer "2 vagas cobertas" (aconteceu de novo no roteiro da fase 5, msg 3, em 30/11). |
| ⚠️ | Antes da fase 7: rotação de segredos | ⬜ falta | Com backup antes: trocar `N8N_ENCRYPTION_KEY` (recriptografando as credenciais), `AGENTE_DB_PASSWORD` e `EVOLUTION_API_KEY` (hoje fraca). |
| 7 | Ligar no WhatsApp | ⬜ falta | Reconectar o QR Code, apontar o webhook da `principal` para a 5678 (com seu OK), corrigir a URL da credencial da Evolution (`host.docker.internal:8081`) e testar com o seu número. |
| 8 | Portfólio | ⬜ falta | Vídeo de demonstração, README do projeto e publicação na Workana. |

Legenda: ✅ feito · 🔄 em andamento · ⬜ falta

Este arquivo é atualizado e commitado ao fim de cada fase. O percentual conta só fases inteiras
(fases feitas ÷ 8).
