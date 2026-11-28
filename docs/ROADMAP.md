# Roadmap: Agente Terra Firme

**Progresso geral: 38%** (3 de 8 fases feitas)

| # | Fase | Status | O que é |
|---|---|---|---|
| 1 | Planejamento | ✅ feito | Diagnóstico do ambiente e arquitetura completa, com o porquê de cada decisão (`ARQUITETURA.md`). |
| 2 | Infraestrutura | ✅ feito | n8n em `localhost:5678` + Postgres do agente, com backup e a mesma chave de criptografia (workflows e credenciais antigos preservados). |
| 3 | O portão, sem IA | ✅ feito e revisado por você no n8n | Webhook → filtro de segurança → deduplicação → ferramenta fake (nó Execute Workflow v1.3, modo "once"), com S0–S9 e T1–T10 passando (`docs/COMO-FUNCIONA.md`). |
| 4 | O cérebro | ⬜ falta | Prompt do sistema, modelo grátis (`:free` do OpenRouter ou Gemini), ferramenta de busca de imóveis ligada à IA e memória por telefone. |
| 5 | Qualificação e humano | ⬜ falta | Salvar o lead com a qualificação, aviso no seu número (lead qualificado / pediu humano) e trava `humano_ativo`. |
| 6 | Imóveis reais | ⬜ falta | Rota `/api/imoveis.json` no site (tarefa sua, no repo do site) e troca do catálogo fake pelo HTTP Request. |
| 7 | Ligar no WhatsApp | ⬜ falta | Reconectar o QR Code, apontar o webhook da `principal` para a 5678 (com seu OK) e testar com o seu número. |
| 8 | Portfólio | ⬜ falta | Vídeo de demonstração, README do projeto e publicação na Workana. |

Legenda: ✅ feito · 🔄 em andamento · ⬜ falta

Este arquivo é atualizado e commitado ao fim de cada fase.
