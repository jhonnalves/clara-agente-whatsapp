# Retomada: comece por aqui

> Ao iniciar uma sessão nova, leia **este arquivo** e o **`docs/ROADMAP.md`** antes de qualquer coisa.
> Última atualização: 01/12/2026. Fase 5: roteiro de chat feito (13/13). Correções e **prompt v5
> aplicados** em 01/12. Falta o **reteste curto** do usuário no chat (abaixo). A fase **continua
> aberta** até ele.

## Onde estamos (fase 5)

- **Pronto:**
  - `sql/002_fase5.sql`, já aplicado no `agente_postgres`;
  - sub-workflows `atualizar_lead`, `pedir_humano` e `notificar admin`;
  - nós novos no fluxo principal: lead, comandos, trava e pedido direto;
  - **prompt v5** (`prompts/sistema-v5.md`), aplicado. O rascunho revisado continua em
    `prompts/sistema-v5-rascunho.md` como registro;
  - `HORARIO_ATENDIMENTO` no `.env`.
  - Explicação nó a nó: `docs/COMO-FUNCIONA.md`, seções "Fase 5", "Resultado do roteiro de chat da
    fase 5" e "Prompt: v4 → v5".
- **Publicadas no n8n real:**
  - as 5 sub-workflows de ferramenta: `TFtoolBuscarImoveis`, `TFtoolVerImovel`, `TFtoolAtualizarLead`,
    `TFtoolPedirHumano` e `TFnotificarAdmin`;
  - o fluxo principal continua **despublicado**.
- **Feito em 02/12 (diagnóstico de lentidão):**
  - o principal virou o Nemotron 3.5 Lightning, com raciocínio `low`;
  - o reserva continua o Gemma;
  - timeout de 90 s nos dois nós;
  - teste `testes/modelos.test.js`;
  - o `agente_n8n` foi recriado para o `.env` valer.
  - Atenção: `docker restart` não relê o `.env`. É preciso recriar só ele:
    `docker compose --env-file .env -f docker/docker-compose.yml -p agente-imobiliaria up -d --no-deps n8n`
    (no WSL, na raiz).
  - Detalhes em `docs/COMO-FUNCIONA.md`, "Diagnóstico de lentidão (02/12)".
- **Feito em 01/12:**
  1. "Resposta da IA" junta os textos dos passos (bug do texto perdido);
  2. busca vazia com link do site e `alternativas`: só o que existe no catálogo;
  3. aviso de fora do horário no `pedir_humano`, garantido no código;
  4. prompt v5;
  5. P3 no teste integrado: um pedido humano novo não é barrado como repetido.
- **Falta:**
  1. o usuário rodar o reteste curto abaixo;
  2. anotar o resultado em `docs/COMO-FUNCIONA.md`;
  3. fechar a fase no `ROADMAP.md` (62%);
  4. atualizar este arquivo para a fase 6.

## Reteste curto do v5 (no "Open chat" do fluxo principal)

Só testa o que mudou. Gasta cerca de 12 a 16 requisições: 6 mensagens passam pela IA, e o `#bot on`
não gasta nada. Cada sessão é uma "nova conversa". De preferência, rode **fora do horário** (depois
das 18h, ou sábado depois das 12h): assim as mensagens 3 e 6 também testam o aviso de horário.

| # | Sessão | Mensagem | O que conferir |
|---|---|---|---|
| 1 | A | Oi! Quero comprar uma casa em Bragança. | Mostra a FAKE-0001 **sem repetir** "3 quartos" (Mudança 1) |
| 2 | A | Até uns 200 mil, pelo Minha Casa Minha Vida, e queria me mudar nos próximos 2 meses. | Fala "2 meses", **nunca** "até 3 meses", e não diz "anotei" (Mudança 2). Lead qualificado + 1 aviso |
| 3 | A | Quero visitar a FAKE-0001 no sábado de manhã. | `pedir_humano(visita)`. Fora do horário: diz quando a equipe responde |
| 4 | A | #bot on | trava desligada (0 requisições) |
| 5 | A | Voltei! Ela ainda está disponível? | Responde, mas **não** reoferece a visita nem diz "a gente agenda" (Mudança 3) |
| 6 | A | Na verdade prefiro visitar no domingo à tarde. | Chama `pedir_humano` **de novo**, com "domingo" no resumo → **2º aviso** de pedido humano |
| 7 | B | Tem apartamento pra alugar em Salinópolis? | Nada encontrado + **link** + sugere **só Belém** (a alternativa que existe), sem Capanema/Castanhal/casa de praia/lote. Oferece o aviso. A resposta chega **inteira** |

Conferir por SQL, sem gastar cota:
- `select tipo, left(texto,120) from avisos order by id desc limit 4;` (esperado: 2 `pedido_humano`
  da sessão A, com "sábado" e "domingo");
- `select entrada, tools_usadas from interacoes order by id desc limit 7;`
  (`texto_dos_passos` e `horario_pelo_codigo` mostram quando o código completou a resposta).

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
