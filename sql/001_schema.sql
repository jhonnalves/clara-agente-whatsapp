-- Schema do banco do agente Terra Firme.
-- A memória de conversa (n8n_chat_histories) é criada automaticamente pelo
-- nó Postgres Chat Memory do n8n. Não criamos aqui.

CREATE TABLE IF NOT EXISTS leads (
  telefone              text PRIMARY KEY,           -- só dígitos, ex.: 5591999998888
  nome                  text,
  finalidade            text CHECK (finalidade IN ('compra','aluguel','temporada')),
  tipo_imovel           text,
  valor_min             numeric CHECK (valor_min >= 0),
  valor_max             numeric CHECK (valor_max >= 0),
  regiao                text,
  financiamento         text CHECK (financiamento IN
                          ('a_vista','financiamento','mcmv','consorcio','nao_sabe')),
  prazo                 text CHECK (prazo IN
                          ('imediato','ate_3_meses','3_a_6_meses','mais_6_meses','sem_prazo')),
  imoveis_interesse     text[] NOT NULL DEFAULT '{}',
  quer_alerta           boolean NOT NULL DEFAULT false,
  observacoes           text,
  status                text NOT NULL DEFAULT 'novo' CHECK (status IN
                          ('novo','em_qualificacao','qualificado','em_atendimento_humano',
                           'sem_perfil','encerrado')),
  humano_ativo          boolean NOT NULL DEFAULT false,
  humano_motivo         text CHECK (humano_motivo IN
                          ('pedido_atendente','visita','negociacao','fora_escopo',
                           'insatisfacao','erro_catalogo','manual')),
  humano_desde          timestamptz,
  humano_ate            timestamptz,
  qualificado_em        timestamptz,
  notificado_em         timestamptz,
  criado_em             timestamptz NOT NULL DEFAULT now(),
  atualizado_em         timestamptz NOT NULL DEFAULT now(),
  CHECK (valor_min IS NULL OR valor_max IS NULL OR valor_min <= valor_max)
);

CREATE INDEX IF NOT EXISTS leads_status_idx ON leads (status);

-- Mantém atualizado_em correto em qualquer UPDATE, sem depender de quem atualiza.
CREATE OR REPLACE FUNCTION set_atualizado_em() RETURNS trigger AS $$
BEGIN
  NEW.atualizado_em := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS leads_atualizado_em ON leads;
CREATE TRIGGER leads_atualizado_em
  BEFORE UPDATE ON leads
  FOR EACH ROW EXECUTE FUNCTION set_atualizado_em();

-- Dedupe: a Evolution pode entregar o mesmo evento duas vezes.
CREATE TABLE IF NOT EXISTS mensagens_processadas (
  message_id   text PRIMARY KEY,
  recebida_em  timestamptz NOT NULL DEFAULT now()
);

-- Log para análise e comparação de modelos.
CREATE TABLE IF NOT EXISTS interacoes (
  id            bigserial PRIMARY KEY,
  telefone      text NOT NULL,
  modelo        text,
  entrada       text,
  resposta      text,
  tools_usadas  text[],
  duracao_ms    integer,
  erro          text,
  criado_em     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS interacoes_telefone_idx ON interacoes (telefone, criado_em);
CREATE INDEX IF NOT EXISTS interacoes_modelo_idx   ON interacoes (modelo);
