-- Fase 5: qualificação, avisos e trava humano_ativo.
-- Idempotente: pode rodar de novo sem estragar nada. Em volume novo, roda depois do 001
-- (ordem alfabética do docker-entrypoint-initdb.d). No banco que já existe, aplicar à mão:
--   docker exec -i agente_postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < sql/002_fase5.sql

-- O que ainda falta para o lead ser "qualificado". ÚNICA fonte da regra:
-- a ferramenta atualizar_lead devolve esta lista para a IA e o gatilho abaixo usa para o status.
CREATE OR REPLACE FUNCTION lead_faltam(l leads) RETURNS text[] AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN l.finalidade IS NULL THEN 'finalidade' END,
    CASE WHEN l.regiao     IS NULL THEN 'regiao' END,
    CASE WHEN l.valor_max  IS NULL THEN 'valor' END,
    CASE WHEN l.finalidade = 'compra' AND l.financiamento IS NULL THEN 'pagamento' END,
    CASE WHEN l.prazo      IS NULL THEN 'prazo' END
  ], NULL);
$$ LANGUAGE sql STABLE;

-- Status calculado pelo BANCO em qualquer INSERT/UPDATE, não por quem escreve.
-- Assim ferramenta, comando #bot, expiração e SQL manual nunca deixam o status incoerente.
CREATE OR REPLACE FUNCTION leads_calcula_status() RETURNS trigger AS $$
BEGIN
  -- Qualificou: grava o momento UMA vez (now() = início da transação; a ferramenta
  -- compara qualificado_em = now() para saber se qualificou nesta chamada).
  IF NEW.qualificado_em IS NULL AND cardinality(lead_faltam(NEW)) = 0 THEN
    NEW.qualificado_em := now();
  END IF;

  IF NEW.humano_ativo THEN
    NEW.status := 'em_atendimento_humano';
  ELSIF TG_OP = 'UPDATE' AND NEW.status IN ('sem_perfil', 'encerrado') AND NEW.status = OLD.status THEN
    NULL;  -- status manuais ficam como estão
  ELSIF NEW.qualificado_em IS NOT NULL THEN
    NEW.status := 'qualificado';
  ELSIF COALESCE(NEW.finalidade, NEW.tipo_imovel, NEW.regiao, NEW.financiamento, NEW.prazo) IS NOT NULL
        OR NEW.valor_min IS NOT NULL OR NEW.valor_max IS NOT NULL
        OR cardinality(NEW.imoveis_interesse) > 0 THEN
    NEW.status := 'em_qualificacao';
  ELSE
    NEW.status := 'novo';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS leads_calcula_status ON leads;
CREATE TRIGGER leads_calcula_status
  BEFORE INSERT OR UPDATE ON leads
  FOR EACH ROW EXECUTE FUNCTION leads_calcula_status();

-- Avisos para o admin ("caixa de saída").
-- Fase 5: só registra (status 'simulado'); não existe nó de envio.
-- Fase 7: um nó de envio lê daqui/depois do INSERT e marca 'enviado'.
-- chave_unica impede aviso repetido do mesmo evento (INSERT ... ON CONFLICT DO NOTHING).
-- (A coluna leads.notificado_em fica sem uso: esta tabela a substitui.)
CREATE TABLE IF NOT EXISTS avisos (
  id             bigserial PRIMARY KEY,
  telefone_lead  text NOT NULL,
  tipo           text NOT NULL CHECK (tipo IN
                   ('lead_qualificado', 'pedido_humano', 'quer_alerta', 'handoff_expirou')),
  texto          text NOT NULL,
  destino        text NOT NULL DEFAULT 'admin',
  status         text NOT NULL DEFAULT 'simulado' CHECK (status IN
                   ('simulado', 'pendente', 'enviado', 'erro')),
  chave_unica    text NOT NULL UNIQUE,
  erro           text,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  enviado_em     timestamptz
);

CREATE INDEX IF NOT EXISTS avisos_lead_idx ON avisos (telefone_lead, criado_em);
