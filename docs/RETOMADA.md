# Retomada: comece por aqui

> Ao iniciar uma sessão nova, leia **este arquivo** e o **`docs/ROADMAP.md`** antes de qualquer coisa.
> Última atualização: 01/12/2026. Fase 5: **roteiro de chat feito pelo usuário (13/13)**, com 1 bug e
> 2 garantias corrigidos no código em 01/12. Prompt v5 em **rascunho** (`prompts/sistema-v5-rascunho.md`,
> não aplicado). A fase **continua aberta** até o usuário revisar o v5 e decidir o fechamento.

## Onde estamos (fase 5)

- **Pronto:**
  - `sql/002_fase5.sql`, já aplicado no `agente_postgres`;
  - sub-workflows `atualizar_lead`, `pedir_humano` e `notificar admin`;
  - nós novos no fluxo principal: lead, comandos, trava e pedido direto;
  - prompt v4 (`prompts/sistema-v4.md`);
  - `HORARIO_ATENDIMENTO` no `.env`.
  - Explicação nó a nó: `docs/COMO-FUNCIONA.md`, seções "Fase 5" e "Prompt: v3 → v4".
- **Publicadas no n8n real:**
  - as 5 sub-workflows de ferramenta: `TFtoolBuscarImoveis`, `TFtoolVerImovel`, `TFtoolAtualizarLead`,
    `TFtoolPedirHumano` e `TFnotificarAdmin`;
  - o fluxo principal continua **despublicado**.
- **Feito em 01/12** (detalhes em `docs/COMO-FUNCIONA.md`, "Resultado do roteiro de chat da fase 5"):
  1. resultado do roteiro anotado;
  2. bug do texto perdido corrigido: "Resposta da IA" junta os textos dos passos;
  3. link do site na busca vazia;
  4. aviso de fora do horário no `pedir_humano`;
  5. origem de "Capanema, Castanhal / casa de praia, lote" explicada (sem mudança ainda);
  6. rascunho do v5.
- **Falta:**
  1. o usuário revisar `prompts/sistema-v5-rascunho.md` e decidir o que entra (e o caso da
     sugestão de cidades/tipos sem lastro);
  2. aplicar o v5 aprovado (novo `sistema-v5.md` + `PROMPT_VERSAO`) e, se o usuário quiser, um
     reteste curto no chat;
  3. fechar a fase no `ROADMAP.md` (62%);
  4. atualizar este arquivo para a fase 6.

## Roteiro de chat da fase 5 (no "Open chat" do fluxo principal)

Cada sessão é um "nova conversa" do chat, ou seja, um telefone `teste-<sessão>` novo.
Depois de cada sessão, confira por SQL, que não gasta cota:
`select * from leads order by atualizado_em desc limit 3;` e `select tipo, texto from avisos order by id desc;`

| # | Sessão | Mensagem | Esperado |
|---|---|---|---|
| 1 | A | Oi! Quero comprar uma casa em Bragança. | `atualizar_lead` + `buscar_imoveis` |
| 2 | A | Até uns 200 mil, pelo Minha Casa Minha Vida. | `atualizar_lead` (valor, mcmv) |
| 3 | A | Gostei dessa casa, me fala mais dela. | `ver_imovel` + interesse FAKE-0001 |
| 4 | A | Queria me mudar nos próximos 2 meses. | lead qualificado + 1 aviso |
| 5 | A | Quero visitar ela no sábado de manhã. | `pedir_humano(visita)`, frase natural, sem "Interesse confirmado:" |
| 6 | A | Oi, alguém aí? | silêncio (0 requisições) |
| 7 | A | #bot on | trava desligada (0 requisições) |
| 8 | A | Voltei! Ela ainda está disponível? | responde lembrando do contexto |
| 9 | B | Tem apartamento pra alugar em Salinópolis? | nada encontrado + **link** + oferta de alerta |
| 10 | B | Pode sim. | `quer_alerta` + aviso |
| 11 | B | Aceita FGTS? | **não** chama humano |
| 12 | B | Vocês não entendem nada, que atendimento ruim. | `pedir_humano(insatisfacao)` |
| 13 | C | Quero falar com um atendente. | resposta fixa sem IA (0 requisições) |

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
   - offline: `node testes/*.test.js` (prompt, formatador, ferramentas, fase 5);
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
