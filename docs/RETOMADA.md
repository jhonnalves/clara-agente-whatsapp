# Retomada: comece por aqui

> Ao iniciar uma sessão nova, leia **este arquivo** e o **`docs/ROADMAP.md`** antes de qualquer coisa.
> Última atualização: 29/11/2026, com a fase 4 fechada (progresso 50%). Próxima: **fase 5**.

## Para a próxima sessão (fase 5)

1. **Estado e plano:** `docs/ROADMAP.md`. A fase 5 é "salvar lead, aviso no número do usuário e
   trava `humano_ativo`". O desenho dela já está em `ARQUITETURA.md`:
   - seção 5: tabela `leads`;
   - seção 6: ferramentas `atualizar_lead` e `pedir_humano`;
   - seção 7: handoff, com `#bot on`/`#bot off` e expiração em 24h;
   - seção 8: avisos.
2. **Os workflows não se editam no n8n:**
   - edite `n8n/gerar_workflows.py`;
   - rode `python n8n/gerar_workflows.py`;
   - importe no container `agente_n8n`.
   - O prompt atual é `prompts/sistema-v3.md`. O explicativo nó a nó é o `docs/COMO-FUNCIONA.md`.
3. **Reimportar despublica.**
   - Depois de importar, republique **só** as sub-workflows de ferramenta: hoje `TFtoolBuscarImoveis`
     e `TFtoolVerImovel`. As novas ferramentas da fase 5 vão precisar do mesmo, com o OK do usuário.
   - O fluxo principal "Agente Terra Firme - v1" fica **despublicado**.
   - Na 2.49.8, quem aplica a publicação é o n8n rodando: espere cerca de 15 s.
4. **Testes que não gastam IA:**
   - S0–S9: `bash testes/rodar-testes-seguranca.sh` (no WSL);
   - T1–T10: `n8n execute --id TFtestesBuscaImoveis`;
   - offline: `node testes/*.test.js` (prompt, formatador, ferramentas).
   - A fumaça `testes/fumaca-fase4.sh` **gasta** requisições: rode só com OK do usuário.
5. **Regras que continuam valendo:**
   - nada sai para o WhatsApp antes da fase 7;
   - não mexer no webhook da instância `principal`;
   - nada de LLM pago (limite de 50 requisições por dia nos modelos `:free`);
   - não exibir segredos do `.env`;
   - antes da fase 7, fazer a rotação de segredos;
   - ao fechar cada fase, atualizar o `docs/ROADMAP.md` e commitar junto;
   - trabalhar por etapas e **parar** para aprovação ao fim de cada uma.

Ao fechar a fase 5, atualize este arquivo para a fase seguinte.
