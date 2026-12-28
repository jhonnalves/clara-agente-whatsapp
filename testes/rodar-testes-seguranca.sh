#!/bin/bash
# Testes de segurança S0–S12 do workflow "TF | porteiro WhatsApp", via CLI do n8n.
# Rodar DENTRO DO WSL, na raiz do repo:  bash testes/rodar-testes-seguranca.sh
#
# Não envia nada para o WhatsApp e não chama IA: os payloads são falsos e gerados
# pelo nó "Payloads de teste". Nenhum workflow é publicado por este script.
#
# Obs.: pela CLI, o porteiro só consegue chamar o principal se ele estiver PUBLICADO. Por isso o
# caminho normal é o rodar-testes-fase5.sh, que publica tudo num n8n descartável e chama este script.
set -u
cd "$(dirname "$0")/.."
C=${N8N_CONTAINER:-agente_n8n}   # outro container: N8N_CONTAINER=nome bash ...
docker cp testes/relatorio-seguranca.js $C:/tmp/relatorio.js >/dev/null
# A CLI sobe o próprio task runner: outra porta de broker evita colidir com o n8n principal.
EXE="docker exec -e N8N_RUNNERS_BROKER_PORT=5699"
PG=${PG_CONTAINER:-agente_postgres}   # banco descartável do rodar-testes-fase5.sh: PG_CONTAINER=nome
q() { docker exec $PG sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -tAc \"$1\""; }

A=$(q "select count(*) from mensagens_processadas")
echo "######## RODADA 1: S0–S7 e S9–S12 (ALLOWED_NUMBERS do .env)"
$EXE $C n8n execute --id TFporteiroWhatsapp --rawOutput 2>/dev/null | docker exec -i $C node /tmp/relatorio.js
B=$(q "select count(*) from mensagens_processadas")
echo "linhas novas em mensagens_processadas: $((B-A)) (esperado 4)"

echo; echo "######## RODADA 2: S8 (ALLOWED_NUMBERS vazio só neste processo)"
$EXE -e ALLOWED_NUMBERS= $C n8n execute --id TFporteiroWhatsapp --rawOutput 2>/dev/null | docker exec -i $C node /tmp/relatorio.js S8
C2=$(q "select count(*) from mensagens_processadas")
echo "linhas novas em mensagens_processadas: $((C2-B)) (esperado 0)"
docker exec $C rm -f /tmp/relatorio.js
