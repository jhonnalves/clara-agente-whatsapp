-- Fase 7, etapa 3: FILA de envio para o WhatsApp.
-- Idempotente: pode rodar de novo sem estragar nada. Em volume novo, roda depois do 002 (ordem
-- alfabética do docker-entrypoint-initdb.d). No banco que já existe, aplicar à mão (etapa 4, com OK):
--   docker exec -i agente_postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < sql/003_fila_envio.sql
--
-- Como funciona (explicado em docs/RETOMADA.md, "Etapa 3"):
--  - a resposta da Clara entra aqui no MESMO comando que grava a interação (nó "Registrar interação");
--  - o aviso para o admin entra aqui no MESMO comando que grava o aviso (nó "Gravar aviso");
--  - o workflow "TF | enviar da fila" pega UM item 'pendente', confere tudo de novo e só então envia;
--  - todo item termina 'enviado', 'bloqueado' (com o motivo) ou 'erro' (com o motivo). Nada é reenviado.
-- Avisos criados antes desta etapa NÃO são copiados para cá: eles nunca saem.

CREATE TABLE IF NOT EXISTS fila_envio (
  id                  bigserial PRIMARY KEY,
  origem              text NOT NULL CHECK (origem IN ('resposta', 'aviso')),
  destino             text NOT NULL,             -- só dígitos, forma canônica (com o 9)
  texto               text NOT NULL,
  interacao_id        bigint REFERENCES interacoes (id) ON DELETE SET NULL,
  aviso_id            bigint REFERENCES avisos (id) ON DELETE SET NULL,
  status              text NOT NULL DEFAULT 'pendente' CHECK (status IN
                        ('pendente', 'conferindo', 'enviado', 'bloqueado', 'erro')),
  motivo              text,                      -- por que foi bloqueado ou deu erro (ex.: envio_desligado)
  resposta_evolution  text,                      -- id da mensagem devolvido pela Evolution
  criado_em           timestamptz NOT NULL DEFAULT now(),
  conferido_em        timestamptz,
  enviado_em          timestamptz
);

-- Uma resposta e um aviso entram na fila no máximo UMA vez.
CREATE UNIQUE INDEX IF NOT EXISTS fila_envio_interacao_uq ON fila_envio (interacao_id) WHERE interacao_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS fila_envio_aviso_uq ON fila_envio (aviso_id) WHERE aviso_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS fila_envio_status_idx ON fila_envio (status, criado_em);

-- avisos: o resultado do envio volta para o aviso. 'bloqueado' é novo (ex.: envio desligado).
-- 'simulado' continua sendo o aviso só registrado (chat de teste e todos os de antes da etapa 3).
ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_status_check;
ALTER TABLE avisos ADD CONSTRAINT avisos_status_check CHECK (status IN
  ('simulado', 'pendente', 'enviado', 'bloqueado', 'erro'));
