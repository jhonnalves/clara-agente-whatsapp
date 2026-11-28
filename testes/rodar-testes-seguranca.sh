#!/bin/bash
# Testes de segurança S0–S9 do workflow "Agente Terra Firme - v1", via CLI do n8n.
# Rodar DENTRO DO WSL, na raiz do repo:  bash testes/rodar-testes-seguranca.sh
#
# Não envia nada para o WhatsApp e não chama IA: os payloads são falsos e gerados
# pelo nó "Payloads de teste". Nenhum workflow é publicado.
#
# Obs.: a execução PARA no nó "Ferramenta fake" com "Workflow is not active".
# É esperado: no n8n 2.x, sub-workflows só rodam em modo rascunho em execuções
# MANUAIS (botão na interface). Via CLI elas exigem publicação. Os nós testados
# aqui (filtro e deduplicação) rodam antes disso.
set -u
cd "$(dirname "$0")/.."
C=${N8N_CONTAINER:-agente_n8n}   # outro container: N8N_CONTAINER=nome bash ...
docker cp testes/relatorio-seguranca.js $C:/tmp/relatorio.js >/dev/null
# A CLI sobe o próprio task runner: outra porta de broker evita colidir com o n8n principal.
EXE="docker exec -e N8N_RUNNERS_BROKER_PORT=5699"
q() { docker exec agente_postgres sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -tAc \"$1\""; }

A=$(q "select count(*) from mensagens_processadas")
echo "######## RODADA 1: S0–S7 e S9 (ALLOWED_NUMBERS do .env)"
$EXE $C n8n execute --id TFagenteV1Principal --rawOutput 2>/dev/null | docker exec -i $C node /tmp/relatorio.js
B=$(q "select count(*) from mensagens_processadas")
echo "linhas novas em mensagens_processadas: $((B-A)) (esperado 4)"

echo; echo "######## RODADA 2: S8 (ALLOWED_NUMBERS vazio só neste processo)"
$EXE -e ALLOWED_NUMBERS= $C n8n execute --id TFagenteV1Principal --rawOutput 2>/dev/null | docker exec -i $C node /tmp/relatorio.js S8
C2=$(q "select count(*) from mensagens_processadas")
echo "linhas novas em mensagens_processadas: $((C2-B)) (esperado 0)"
docker exec $C rm -f /tmp/relatorio.js
