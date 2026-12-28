#!/bin/bash
# Ensaio da etapa 4 da fase 7: monta (ou desmonta) uma CÓPIA descartável do sistema, numa rede Docker
# INTERNA (sem internet: não alcança WhatsApp, modelo, site nem os contêineres reais).
# Rodar no WSL, na raiz do repo:
#   bash scripts/ensaio-etapa4.sh preparar     # cópia nova (apaga a anterior)
#   ENSAIO=1 bash scripts/aplicar-etapa4.sh    # [FALHAR_EM=fase FALHAR_TIPO=tipo] para forçar uma falha
#   bash scripts/ensaio-etapa4.sh limpar       # remove contêineres, rede e a pasta (que tem cópias de segredos)
#
# O sistema real só é LIDO: cópia do SQLite do n8n (VACUUM INTO, sem parar o n8n), pg_dump dos dois bancos,
# cópia dos dois .env e da pasta de instâncias da Evolution. Nada real é parado, reiniciado ou alterado.
# A cópia:
#   agente_n8n_ensaio            n8n com a cópia da pasta de dados e do .env
#   agente_postgres_ensaio       cópia do banco do agente (atende também pelo nome agente_postgres, só nesta rede)
#   evolution_postgres_ensaio    cópia do banco da Evolution
#   evolution_ensaio             dublê da API da Evolution (scripts/ensaio-evolution-duble.js), só grava o webhook na cópia
set -euo pipefail
umask 077
SCR="$(cd "$(dirname "$0")" && pwd)"; REPO="$(dirname "$SCR")"; cd "$REPO"
BASE="$HOME/ensaio-etapa4"; NET=tf_ensaio4
CONT="agente_n8n_ensaio agente_postgres_ensaio evolution_postgres_ensaio evolution_ensaio"
IMGN=$(docker inspect agente_n8n --format '{{.Config.Image}}')
IMGPG_AG=$(docker inspect agente_postgres --format '{{.Config.Image}}')
IMGPG_EV=$(docker inspect evolution_postgres --format '{{.Config.Image}}')

limpar() {
  docker rm -f $CONT >/dev/null 2>&1 || true
  docker network rm $NET >/dev/null 2>&1 || true
  rm -rf "$BASE"
}
[ "${1:-}" = limpar ] && { limpar; echo "ensaio removido"; exit 0; }
[ "${1:-}" = preparar ] || { echo "uso: $0 preparar|limpar"; exit 1; }

limpar
mkdir -p "$BASE/data" "$BASE/backups" "$BASE/instances"; chmod 700 "$BASE"
val() { grep -E "^$1=" "$2" | head -1 | cut -d= -f2- | tr -d '\r"'; }

echo "== copiando (só leitura do real)"
cp .env "$BASE/agente.env"; cp "$HOME/evolution/.env" "$BASE/evolution.env"
DADOS=$(val N8N_DATA_DIR .env)
# SQLite do n8n: cópia consistente com o n8n rodando (VACUUM INTO não altera o arquivo de origem)
docker exec agente_n8n node -e 'const {DatabaseSync}=require("node:sqlite");new DatabaseSync("/home/node/.n8n/database.sqlite",{readOnly:true}).exec("VACUUM INTO \x27/tmp/copia-ensaio.sqlite\x27")'
docker cp agente_n8n:/tmp/copia-ensaio.sqlite "$BASE/data/database.sqlite" >/dev/null
docker exec agente_n8n rm -f /tmp/copia-ensaio.sqlite
( cd "$DADOS" && tar -cf - --exclude='./database.sqlite*' --exclude='./crash.journal' . ) | tar -xf - -C "$BASE/data"
docker exec agente_postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$BASE/agente.dump"
docker exec evolution_postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$BASE/evolution.dump"
docker run --rm --network none -v evolution_evolution_instances:/v:ro --entrypoint tar "$IMGPG_AG" -cf - -C /v . | tar -xf - -C "$BASE/instances"

echo "== subindo a cópia na rede interna $NET"
docker network create --internal $NET >/dev/null
# Banco do agente: mesmo usuário, banco e senha do .env (a credencial copiada do n8n abre sem mudar nada).
printf 'POSTGRES_USER=%s\nPOSTGRES_DB=%s\nPOSTGRES_PASSWORD=%s\nTZ=America/Belem\n' \
  "$(val AGENTE_DB_USER .env)" "$(val AGENTE_DB_NAME .env)" "$(val AGENTE_DB_PASSWORD .env)" > "$BASE/pg-agente.env"
docker run -d --name agente_postgres_ensaio --network $NET --network-alias agente_postgres --env-file "$BASE/pg-agente.env" "$IMGPG_AG" >/dev/null
EVPW=$(openssl rand -hex 16)
printf 'POSTGRES_USER=%s\nPOSTGRES_DB=%s\nPOSTGRES_PASSWORD=%s\n' \
  "$(val POSTGRES_USERNAME "$BASE/evolution.env")" "$(val POSTGRES_DATABASE "$BASE/evolution.env")" "$EVPW" > "$BASE/pg-evolution.env"
docker run -d --name evolution_postgres_ensaio --network $NET --env-file "$BASE/pg-evolution.env" "$IMGPG_EV" >/dev/null
pronto() { for i in $(seq 1 60); do docker logs "$1" 2>&1 | grep -q "init process complete" && docker exec "$1" sh -c 'pg_isready -q -U "$POSTGRES_USER"' && return 0; sleep 1; done; return 1; }
pronto agente_postgres_ensaio; pronto evolution_postgres_ensaio
docker exec -i agente_postgres_ensaio sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges --exit-on-error' < "$BASE/agente.dump"
docker exec -i evolution_postgres_ensaio sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges' < "$BASE/evolution.dump" 2>"$BASE/restore-evolution.log" || true
# Dublê da Evolution: a mesma chave global do .env da Evolution; conecta na cópia do banco dela.
printf 'AUTHENTICATION_API_KEY=%s\nPGHOST=evolution_postgres_ensaio\nPGUSER=%s\nPGDATABASE=%s\nPGPASSWORD=%s\n' \
  "$(val AUTHENTICATION_API_KEY "$BASE/evolution.env")" "$(val POSTGRES_USERNAME "$BASE/evolution.env")" \
  "$(val POSTGRES_DATABASE "$BASE/evolution.env")" "$EVPW" > "$BASE/duble.env"
docker run -d --name evolution_ensaio --network $NET --env-file "$BASE/duble.env" \
  -v "$SCR/ensaio-evolution-duble.js":/duble.js:ro --entrypoint node "$IMGN" /duble.js >/dev/null
rm -f "$BASE/agente.dump" "$BASE/evolution.dump"
# O n8n do ensaio é criado pelo próprio aplicar-etapa4.sh (sobe_n8n), a partir de $BASE/agente.env.
tr -d '\r' < "$BASE/agente.env" > "$BASE/run.env"
docker run -d --name agente_n8n_ensaio --network $NET --env-file "$BASE/run.env" -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false \
  -e EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL=1 -e EXECUTIONS_DATA_MAX_AGE=72 -e GENERIC_TIMEZONE=America/Belem -e TZ=America/Belem \
  -v "$BASE/data":/home/node/.n8n "$IMGN" >/dev/null
for i in $(seq 1 60); do docker exec agente_n8n_ensaio wget -qO- http://127.0.0.1:5678/healthz >/dev/null 2>&1 && break; sleep 2; done
pq() { docker exec -i "$1" sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA'; }
echo "cópia pronta:"
echo "  n8n: $(docker exec agente_n8n_ensaio n8n list:workflow --active=true 2>/dev/null | cut -d'|' -f1 | sort | tr '\n' ' ')"
echo "  banco do agente (leads|avisos|fila_envio existe): $(echo "select (select count(*) from leads)||'|'||(select count(*) from avisos)||'|'||(to_regclass('fila_envio') is not null);" | pq agente_postgres_ensaio)"
echo "  Evolution (instância|mensagens): $(echo 'select name||chr(58)||"connectionStatus"||chr(124)||(select count(*) from evolution_api."Message") from evolution_api."Instance";' | pq evolution_postgres_ensaio)"
echo "  dublê: $(docker exec evolution_ensaio node -e 'fetch("http://127.0.0.1:8080/").then(r=>console.log(r.status))')"
echo "  internet: $(docker exec agente_n8n_ensaio node -e 'fetch("https://example.com",{signal:AbortSignal.timeout(4000)}).then(()=>console.log("TEM"),()=>console.log("sem"))')"
