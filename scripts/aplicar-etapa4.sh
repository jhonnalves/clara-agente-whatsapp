#!/bin/bash
# Fase 7, etapa 4: aplica a etapa 3 (envio pela fila) no sistema real e liga a ENTRADA (webhook da Evolution →
# porteiro), com ENVIO_LIGADO=false e SEM QR Code. Qualquer falha: restaura o backup UMA vez e PARA.
# Rodar no WSL, na raiz do repo:  bash scripts/aplicar-etapa4.sh
# Ensaio (cópia sem internet, montada por scripts/ensaio-etapa4.sh preparar):
#   ENSAIO=1 [FALHAR_EM=fase FALHAR_TIPO=tipo] bash scripts/aplicar-etapa4.sh
#   fases: backup env banco credencial workflows publicar webhook verificacao
#   tipos: subshell variavel comando sinal confere
# Ordem: backup → ENVIO_LIGADO=false (e o n8n recriado com ele) → sql/003 → credencial "Evolution API (envio)" →
# importar → publicar (enviar da fila + sub-workflows, depois o principal, por último o porteiro) → webhook da
# instância apontando para o porteiro, com a senha no cabeçalho → verificação.
# Segredos: nenhum aqui e nenhum na saída. Senha e chaves vão de um contêiner a outro por stdin ou já estão no
# ambiente do contêiner; o que é comparado aparece só como verdadeiro/falso.
# Roda UMA vez: se a tabela fila_envio já existe, para sem mexer em nada.
set -euo pipefail      # de propósito SEM "-E" e sem trap ERR: ver ao_sair
shopt -s inherit_errexit   # sem isto, o bash ignora erros no meio de um $(...)
umask 077
SCR="$(cd "$(dirname "$0")" && pwd)"; REPO="$(dirname "$SCR")"; cd "$REPO"
ENSAIO="${ENSAIO:-0}"
val() { grep -E "^$1=" "$2" | head -1 | cut -d= -f2- | tr -d '\r"' || true; }
if [ "$ENSAIO" = 1 ]; then
  BASE="$HOME/ensaio-etapa4"; NET=tf_ensaio4
  N8N=agente_n8n_ensaio; AGPG=agente_postgres_ensaio; EVO=evolution_ensaio; EVOPG=evolution_postgres_ensaio
  AG_ENV="$BASE/agente.env"; EV_ENV="$BASE/evolution.env"; DADOS="$BASE/data"; BK="$BASE/backups"
  HOOK_URL="http://agente_n8n_ensaio:5678/webhook/terra-firme-whatsapp"
  [ -d "$BASE" ] || { echo "rode antes: bash scripts/ensaio-etapa4.sh preparar"; exit 1; }
else
  N8N=agente_n8n; AGPG=agente_postgres; EVO=evolution_api; EVOPG=evolution_postgres
  EVDIR="${EVOLUTION_DIR:-$HOME/evolution}"
  AG_ENV="$REPO/.env"; EV_ENV="$EVDIR/.env"; BK="${BACKUP_DIR:-$HOME/backups-agente}"
  DADOS=$(val N8N_DATA_DIR .env)
  HOOK_URL="http://host.docker.internal:5678/webhook/terra-firme-whatsapp"
  [ -z "${FALHAR_EM:-}" ] || { echo "FALHAR_EM só vale no ensaio"; exit 1; }
fi
INST=$(val EVOLUTION_INSTANCE "$AG_ENV")
SUBS="TFnotificarAdmin TFtoolAtualizarLead TFtoolBuscarImoveis TFtoolPedirHumano TFtoolVerImovel "
TODAS="TFagenteV1Principal TFenviarDaFila TFnotificarAdmin TFporteiroWhatsapp TFtoolAtualizarLead TFtoolBuscarImoveis TFtoolPedirHumano TFtoolVerImovel "
IMGN=$(docker inspect agente_n8n --format '{{.Config.Image}}')
IMGPG=$(docker inspect agente_postgres --format '{{.Config.Image}}')
FORA=5511900000001   # número inventado, fora da lista

# ---------- peças
n8n_pronto() { local i; for i in $(seq 1 60); do docker exec $N8N wget -qO- http://127.0.0.1:5678/healthz >/dev/null 2>&1 && { sleep 5; return 0; }; sleep 2; done; return 1; }
evo_pronta() { local i; for i in $(seq 1 60); do docker exec $EVO node -e 'fetch("http://127.0.0.1:8080/").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' >/dev/null 2>&1 && return 0; sleep 2; done; return 1; }
sobe_n8n() {
  if [ "$ENSAIO" = 1 ]; then   # rede interna: não alcança WhatsApp, modelo, site nem o real
    docker rm -f $N8N >/dev/null 2>&1 || true
    tr -d '\r' < "$AG_ENV" > "$BASE/run.env"
    docker run -d --name $N8N --network $NET --env-file "$BASE/run.env" -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false \
      -e EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL=1 -e EXECUTIONS_DATA_MAX_AGE=72 -e GENERIC_TIMEZONE=America/Belem -e TZ=America/Belem \
      -v "$DADOS":/home/node/.n8n "$IMGN" >/dev/null || return 1
  else
    docker compose --env-file .env -f docker/docker-compose.yml -p agente-imobiliaria up -d --no-deps --pull never n8n >/dev/null 2>&1 || return 1
  fi
  n8n_pronto
}
pq() { docker exec -i "$1" sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA -v ON_ERROR_STOP=1'; }   # SQL pelo stdin
foto_evo() { pq $EVOPG <<'Q'
set default_transaction_read_only=on; set search_path=evolution_api;
select 'instancia='||string_agg(name||':'||"connectionStatus"::text||':'||md5(token),',') from "Instance";
select 'webhook='||md5(string_agg(enabled::text||url||events::text||coalesce(headers::text,'')||"webhookByEvents"::text||"webhookBase64"::text,',')) from "Webhook";
select 'mensagens='||(select count(*) from "Message")||' contatos='||(select count(*) from "Contact")||' conversas='||(select count(*) from "Chat");
Q
}
# Banco do agente: uma linha por tabela, com o md5 de todas as linhas (sem mostrar conteúdo).
foto_banco() { pq $AGPG <<'Q'
select table_name||'='||(xpath('/row/m/text()', query_to_xml(format(
  'select md5(coalesce(string_agg(t::text, %L order by t::text), %L)) as m from %I t', '|', '', table_name), false, true, '')))[1]::text
  from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1;
Q
}
foto_inst() {   # pasta de instâncias da Evolution: hash de todos os arquivos
  if [ "$ENSAIO" = 1 ]; then ( cd "$BASE/instances" && find . -type f -exec sha256sum {} + | sort | sha256sum )
  else docker run --rm --network none -v evolution_evolution_instances:/v:ro --entrypoint sh "$IMGPG" -c 'cd /v && find . -type f -exec sha256sum {} + | sort | sha256sum'; fi
}
foto_n8n() { docker exec -i $N8N node - < "$SCR/impressao.js"; }
publicadas() { docker exec $N8N n8n list:workflow --active=true 2>/dev/null | cut -d'|' -f1 | sort | tr '\n' ' '; }
envio_ligado() { docker exec $N8N sh -c 'printf "%s" "${ENVIO_LIGADO-AUSENTE}"'; }
exige() { if [ "$2" = "$3" ]; then echo "  ok: $1"; else echo "  NÃO CONFERE: $1 (esperado: $3 | obtido: $2)"; exit 1; fi; }
fase() { FASE="$1"; echo "== $1"; }
sabota() { # só no ensaio: força um erro de verdade neste ponto
  [ "${FALHAR_EM:-}" = "$1" ] || return 0
  echo "  (ensaio: erro forçado, tipo ${FALHAR_TIPO})"
  case "$FALHAR_TIPO" in
    subshell) local x; x=$(echo a; false; echo b) ;;
    variavel) echo "$VARIAVEL_QUE_NAO_EXISTE" ;;
    comando)  docker exec $N8N n8n import:workflow --input=/tmp/nao-existe.json >/dev/null 2>&1 ;;
    sinal)    kill -TERM $$; sleep 1 ;;
    confere)  exige "valor sabotado" a b ;;
  esac
}
publica() {
  local R; R=$(docker exec $N8N n8n publish:workflow --id="$1" 2>&1 | grep -iE 'error|cannot|failed' || true)
  exige "publicar $1 (CLI sem erro)" "$R" ""
}

# ---------- restauração
restaura() {
  local ruim=0 F
  ( cd "$B" && sha256sum -c --quiet SHA256SUMS ) || { echo "  backup NÃO íntegro: nada foi sobrescrito"; return 1; }
  echo "  backup íntegro"
  docker stop $N8N >/dev/null 2>&1 || true
  cat "$B/env.bak" > "$AG_ENV" || ruim=1
  F="$B/estado-falho"; rm -rf "$F"; mkdir "$F" && find "$DADOS" -mindepth 1 -maxdepth 1 -exec mv {} "$F"/ \; || return 1
  tar -xzf "$B/n8n-data.tgz" -C "$DADOS" || return 1
  # banco do agente: tira a tabela nova e volta o resto ao backup, numa transação só
  echo 'DROP TABLE IF EXISTS fila_envio CASCADE;' | pq $AGPG || ruim=1
  docker exec -i $AGPG sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --single-transaction --exit-on-error' \
    < "$B/agente-db.dump" || ruim=1
  # webhook da instância: a linha exatamente como estava (a Evolution lê o webhook do banco a cada evento)
  { printf '%s' 'update evolution_api."Webhook" w set url=r.url, enabled=r.enabled, events=r.events, headers=r.headers, "webhookByEvents"=r."webhookByEvents", "webhookBase64"=r."webhookBase64", "updatedAt"=r."updatedAt" from jsonb_populate_record(null::evolution_api."Webhook", $J$'
    cat "$B/webhook.json"; printf '%s\n' '$J$::jsonb) r where w.id = r.id;'; } | pq $EVOPG || ruim=1
  sobe_n8n || { echo "  n8n não subiu"; ruim=1; }
  cmp -s "$AG_ENV" "$B/env.bak" && cmp -s "$EV_ENV" "$B/evolution-env.bak" && echo "  os dois .env iguais ao backup" || { echo "  .env DIFERENTE"; ruim=1; }
  [ "$(foto_n8n)" = "$N0" ] && echo "  workflows e credenciais do n8n iguais a antes" || { echo "  n8n DIFERENTE"; ruim=1; }
  [ "$(publicadas)" = "$SUBS" ] && echo "  só as 5 sub-workflows publicadas" || { echo "  publicadas DIFERENTES"; ruim=1; }
  [ "$(foto_banco)" = "$DB0" ] && echo "  banco do agente igual a antes (sem fila_envio)" || { echo "  banco do agente DIFERENTE"; ruim=1; }
  [ "$(foto_evo)" = "$E0" ] && echo "  Evolution igual a antes (instância, webhook, contagens)" || { echo "  Evolution DIFERENTE"; ruim=1; }
  [ "$(foto_inst)" = "$I0" ] && echo "  pasta de instâncias igual" || { echo "  pasta de instâncias DIFERENTE"; ruim=1; }
  return $ruim
}

# >>> GARANTIA: falhou, restaura uma vez e para
FASE=início; MEXEU=0; PAROU_N8N=0; CONCLUIU=0
ao_sair() {                       # roda quando o script termina, por QUALQUER motivo
  local rc=$?
  trap - EXIT; trap '' INT TERM HUP   # não roda duas vezes nem é interrompida no meio
  [ "$CONCLUIU" = 1 ] && exit 0
  set +e
  echo "FALHOU na fase \"$FASE\" (código $rc)"
  if [ "$MEXEU" = 1 ]; then
    echo "== RESTAURANDO"
    if restaura; then echo "RESTAURADO E CONFERIDO. PAREI AQUI."; exit 1
    else echo "RESTAURAÇÃO INCOMPLETA: precisa de ação manual. Backup em $B"; exit 2; fi
  fi
  [ "$PAROU_N8N" = 1 ] && docker start $N8N >/dev/null
  echo "Nada tinha sido alterado. PAREI AQUI."; exit 1
}
trap ao_sair EXIT                 # um trap EXIT não é herdado por subshell: só o script principal restaura
trap 'exit 130' INT TERM HUP      # sinal também passa por ao_sair
# <<< GARANTIA

fase "backup"
n8n_pronto; evo_pronta
T0=$(date +%s)
docker cp "$SCR/conferir-execucoes.js" $N8N:/tmp/conferir-execucoes.js >/dev/null
X0=$(docker exec $N8N node /tmp/conferir-execucoes.js max)
N0=$(foto_n8n); E0=$(foto_evo); P0=$(publicadas); DB0=$(foto_banco); I0=$(foto_inst)
exige "antes: só as 5 sub-workflows publicadas" "$P0" "$SUBS"
exige "antes: instância $INST desconectada" "$(head -1 <<<"$E0" | grep -c "=$INST:close:\|,$INST:close:" || true)" 1
exige "antes: tabela fila_envio ainda não existe" "$(echo "select to_regclass('fila_envio') is null;" | pq $AGPG)" t
EL=$(val ENVIO_LIGADO "$AG_ENV"); exige "antes: ENVIO_LIGADO ausente ou false no .env" "${EL:-false}" false
HASH='const c=require("crypto");const v=process.env[process.argv[1]]||"";console.log(v.trim()?c.createHash("sha256").update(v).digest("hex"):"VAZIA")'
KA=$(docker exec $N8N node -e "$HASH" EVOLUTION_API_KEY); KE=$(docker exec $EVO node -e "$HASH" AUTHENTICATION_API_KEY)
exige "EVOLUTION_API_KEY do agente = chave global da Evolution (comparadas por hash)" "$([ "$KA" = "$KE" ] && [ "$KA" != VAZIA ] && echo sim || echo não)" sim
B="$BK/etapa4-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$B"; chmod 700 "$BK" "$B"
cp "$AG_ENV" "$B/env.bak"; cp "$EV_ENV" "$B/evolution-env.bak"
[ "$ENSAIO" = 1 ] || cp "$EVDIR/docker-compose.yaml" "$B/evolution-compose.bak"
docker exec $AGPG sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$B/agente-db.dump"
docker exec -i $AGPG pg_restore -l < "$B/agente-db.dump" >/dev/null
docker exec $EVOPG sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$B/evolution-db.dump"
docker exec -i $EVOPG pg_restore -l < "$B/evolution-db.dump" >/dev/null
echo "select row_to_json(w) from evolution_api.\"Webhook\" w join evolution_api.\"Instance\" i on i.id = w.\"instanceId\" where i.name = '$INST';" | pq $EVOPG > "$B/webhook.json"
exige "linha do webhook guardada" "$(grep -c '"instanceId"' "$B/webhook.json")" 1
if [ "$ENSAIO" = 1 ]; then tar -czf "$B/evolution-instances.tgz" -C "$BASE/instances" .
else docker run --rm --network none -v evolution_evolution_instances:/v:ro --entrypoint tar "$IMGPG" -czf - -C /v . > "$B/evolution-instances.tgz"; fi
tar -tzf "$B/evolution-instances.tgz" >/dev/null
PAROU_N8N=1; docker stop $N8N >/dev/null
sabota backup
tar -czf "$B/n8n-data.tgz" -C "$DADOS" .
docker start $N8N >/dev/null; n8n_pronto; PAROU_N8N=0
ESS=$(tar -tzf "$B/n8n-data.tgz" | grep -cE '^\./(config|database\.sqlite)$' || true)
exige "arquivos essenciais no backup do n8n" "$ESS" 2
chmod 600 "$B"/*; ( cd "$B"; sha256sum * > "$BK/.s"; mv "$BK/.s" SHA256SUMS; sha256sum -c --quiet SHA256SUMS )
exige "backup conferido com sha256 ($(ls "$B" | grep -vc SHA256SUMS) arquivos)" "$( cd "$B" && sha256sum -c --quiet SHA256SUMS && echo ok)" ok
echo "  backup: ${B/#$HOME/\~}"

fase "env"
MEXEU=1
if [ -z "$EL" ]; then
  python3 - "$AG_ENV" <<'P'
import sys
p=sys.argv[1]; t=open(p,encoding="utf-8",newline="").read(); nl="\r\n" if "\r\n" in t else "\n"
if t and not t.endswith("\n"): t+=nl
assert not any(l.startswith("ENVIO_LIGADO=") for l in t.splitlines())
t+="ENVIO_LIGADO=false"+nl
open(p,"w",encoding="utf-8",newline="").write(t)
P
fi
exige "ENVIO_LIGADO=false no .env" "$(val ENVIO_LIGADO "$AG_ENV")" false
sobe_n8n
exige "ENVIO_LIGADO=false dentro do n8n (antes de qualquer publicação)" "$(envio_ligado)" false
exige "publicadas continuam só as 5 sub-workflows" "$(publicadas)" "$SUBS"
sabota env

fase "banco"
pq $AGPG < sql/003_fila_envio.sql
exige "fila_envio criada e vazia" "$(echo "select count(*) from fila_envio;" | pq $AGPG)" 0
exige "avisos aceitam 'bloqueado'" "$(echo "select pg_get_constraintdef(oid) like '%bloqueado%' from pg_constraint where conname='avisos_status_check';" | pq $AGPG)" t
exige "nenhuma outra tabela mudou (avisos antigos intactos)" "$(foto_banco | grep -v '^fila_envio=')" "$DB0"
sabota banco

fase "credencial"
docker exec $N8N node -e 'const e=process.env;if(!(e.EVOLUTION_API_KEY||"").trim())process.exit(1);require("fs").writeFileSync("/tmp/c.json",JSON.stringify([{id:"TFevolutionEnv01",name:"Evolution API (envio)",type:"httpHeaderAuth",data:{name:"apikey",value:e.EVOLUTION_API_KEY}}]),{mode:0o600})'
R=$(docker exec $N8N sh -c 'n8n import:credentials --input=/tmp/c.json 2>&1; shred -u /tmp/c.json' | grep -c "Successfully imported 1" || true)
exige "credencial \"Evolution API (envio)\" importada" "$R" 1
sabota credencial

fase "workflows"
for f in enviar-da-fila notificar-admin agente-terra-firme-v1; do
  docker exec -i $N8N sh -c 'cat > /tmp/w.json' < "n8n/workflows/$f.json"
  R=$(docker exec $N8N sh -c 'n8n import:workflow --input=/tmp/w.json 2>&1; rm -f /tmp/w.json' | grep -c "Successfully imported 1" || true)
  exige "$f importado" "$R" 1
done
sabota workflows

fase "publicar"
exige "ENVIO_LIGADO=false dentro do n8n" "$(envio_ligado)" false
publica TFenviarDaFila; publica TFnotificarAdmin; sleep 20
exige "publicadas: enviar da fila + 5 sub-workflows" "$(publicadas)" "TFenviarDaFila $SUBS"
publica TFagenteV1Principal; sleep 20
exige "publicadas: + principal" "$(publicadas)" "TFagenteV1Principal TFenviarDaFila $SUBS"
sabota publicar
publica TFporteiroWhatsapp
hook_sem_senha() { docker exec $N8N node -e 'fetch("http://127.0.0.1:5678/webhook/terra-firme-whatsapp",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).then(r=>console.log(r.status))'; }
for i in $(seq 1 30); do [ "$(hook_sem_senha)" = 403 ] && break; sleep 3; done
exige "porteiro no ar: sem senha = 403" "$(hook_sem_senha)" 403
exige "publicadas: todas as 8" "$(publicadas)" "$TODAS"

fase "webhook"
R=$(docker exec -e U="$HOOK_URL" $EVO node -e 'fetch(process.env.U,{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).then(r=>console.log(r.status),e=>console.log("FALHA "+(e.cause?.code||e.message)))')
exige "a Evolution alcança o porteiro ($HOOK_URL), sem senha = 403" "$R" 403
R=$(val WEBHOOK_SENHA "$AG_ENV" | docker exec -i -e U="$HOOK_URL" -e INST="$INST" $EVO node -e '
const s=require("fs").readFileSync(0,"utf8").trim(); if(!/^[0-9a-f]{64}$/.test(s)){console.log("senha fora do formato");process.exit(0)}
fetch("http://127.0.0.1:8080/webhook/set/"+encodeURIComponent(process.env.INST),{method:"POST",
 headers:{"content-type":"application/json",apikey:process.env.AUTHENTICATION_API_KEY},
 body:JSON.stringify({webhook:{enabled:true,url:process.env.U,headers:{"x-senha-porteiro":s},byEvents:false,base64:false,events:["MESSAGES_UPSERT"]}})})
 .then(r=>console.log(r.ok?"ok":"HTTP "+r.status),e=>console.log("FALHA "+e.message))')
exige "webhook gravado pela API da Evolution" "$R" ok
SM=$(val WEBHOOK_SENHA "$AG_ENV" | tr -d '\n' | md5sum | cut -d' ' -f1)
W=$(echo "select w.url||'|'||w.enabled||'|'||w.events::text||'|'||w.\"webhookByEvents\"||'|'||w.\"webhookBase64\"||'|'||(md5(w.headers->>'x-senha-porteiro')='$SM')||'|'||(select count(*) from jsonb_object_keys(w.headers)) from evolution_api.\"Webhook\" w join evolution_api.\"Instance\" i on i.id=w.\"instanceId\" where i.name='$INST';" | pq $EVOPG)
exige "webhook: URL do porteiro, ligado, só MESSAGES_UPSERT, cabeçalho com a senha (só ele)" "$W" "$HOOK_URL|true|[\"MESSAGES_UPSERT\"]|false|false|true|1"
E1=$(foto_evo)
exige "instância continua desconectada (mesmo token)" "$(head -1 <<<"$E1")" "$(head -1 <<<"$E0")"
exige "contagens da Evolution iguais" "$(tail -1 <<<"$E1")" "$(tail -1 <<<"$E0")"
sabota webhook

fase "verificacao"
docker restart $N8N >/dev/null; n8n_pronto; sleep 15
# o n8n foi RECRIADO na fase env (o /tmp de antes sumiu): copia os ajudantes de novo
docker cp "$SCR/conferir-execucoes.js" $N8N:/tmp/conferir-execucoes.js >/dev/null
docker cp "$REPO/testes/rastro.js" $N8N:/tmp/rastro.js >/dev/null
exige "depois de reiniciar: as 8 publicadas" "$(publicadas)" "$TODAS"
exige "ENVIO_LIGADO=false dentro do n8n" "$(envio_ligado)" false
for f in porteiro-whatsapp agente-terra-firme-v1 enviar-da-fila notificar-admin tool-atualizar-lead tool-buscar-imoveis tool-pedir-humano tool-ver-imovel; do
  IG=$(docker exec -i $N8N node -e '
const {DatabaseSync}=require("node:sqlite");const a=JSON.parse(require("fs").readFileSync(0,"utf8"));const w=[].concat(a)[0];
const r=new DatabaseSync("/home/node/.n8n/database.sqlite",{readOnly:true}).prepare("select nodes,connections,settings from workflow_entity where id=?").get(w.id);
const o=x=>Array.isArray(x)?x.map(o):x&&typeof x=="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,o(x[k])])):x, s=x=>JSON.stringify(o(x));
console.log(!!r&&s(JSON.parse(r.nodes))===s(w.nodes)&&s(JSON.parse(r.connections))===s(w.connections)&&Object.keys(w.settings).every(k=>s(JSON.parse(r.settings)[k])===s(w.settings[k])))' < "n8n/workflows/$f.json")
  exige "$f no n8n = arquivo testado do repositório" "$IG" true
done
N1=$(foto_n8n); L='TFporteiroWhatsapp|TFagenteV1Principal|TFenviarDaFila|TFnotificarAdmin|TFevolutionEnv01'
exige "os outros workflows e credenciais não mudaram" "$(grep -vE "$L" <<<"$N1" | md5sum)" "$(grep -vE "$L" <<<"$N0" | md5sum)"
docker exec $N8N sh -c 'umask 077; n8n export:credentials --all --decrypted --output=/tmp/v.json >/dev/null 2>&1'
C=$(docker exec $N8N node -e 'const c=JSON.parse(require("fs").readFileSync("/tmp/v.json"));const e=process.env;const a=c.filter(x=>x.data&&typeof x.data=="object"&&Object.keys(x.data).length).length;
const s=c.find(x=>x.id=="TFwebhookSenha01").data, v=c.find(x=>x.id=="TFevolutionEnv01").data;
console.log(a+" de "+c.length+" abrem; senha bate: "+(s.value===e.WEBHOOK_SENHA)+"; chave da Evolution bate: "+(v.name=="apikey"&&v.value===e.EVOLUTION_API_KEY))'; docker exec $N8N shred -u /tmp/v.json)
QC=$(grep -c '^cred ' <<<"$N1"); exige "credenciais" "$C" "$QC de $QC abrem; senha bate: true; chave da Evolution bate: true"
FX=$(docker exec $N8N printenv EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL EXECUTIONS_DATA_MAX_AGE | tr '\n' ' '); exige "faxina 1 min, guarda 72 h" "$FX" "1 72 "

bate() {  # $1 senha (SEM|CERTA|errada) $2 número $3 texto $4 marca → código HTTP
  docker exec -e SN="$1" -e TEL="$2" -e TXT="$3" -e MID="TESTE-ETAPA4-$4" $N8N node -e '
const e=process.env,h={"content-type":"application/json"}; if(e.SN!=="SEM") h["x-senha-porteiro"]=e.SN==="CERTA"?e.WEBHOOK_SENHA:e.SN;
const tel=e.TEL==="ADMIN"?String(e.ADMIN_NUMBER||"").replace(/\D/g,""):e.TEL;
fetch("http://127.0.0.1:5678/webhook/terra-firme-whatsapp",{method:"POST",headers:h,body:JSON.stringify({event:"messages.upsert",instance:e.EVOLUTION_INSTANCE,
 data:{key:{remoteJid:tel+"@s.whatsapp.net",fromMe:false,id:e.MID},pushName:"Teste etapa 4",message:{conversation:e.TXT},messageType:"conversation",
 messageTimestamp:Math.floor(Date.now()/1000)}})}).then(r=>console.log(r.status));'; }
execs() { docker exec $N8N node /tmp/rastro.js execs "$1"; }
M="E4$(date +%s)"
DBA=$(foto_banco); EP0=$(execs TFagenteV1Principal)
exige "sem senha: recusada" "$(bate SEM ADMIN "oi $M" ${M}A)" 403
exige "senha errada: recusada" "$(bate errada ADMIN "oi $M" ${M}B)" 403
exige "senha certa, número FORA da lista: recebida (e barrada no porteiro)" "$(bate CERTA $FORA "oi $M" ${M}C)" 200
sleep 8
exige "porteiro: nenhuma execução visível" "$(docker exec $N8N node /tmp/rastro.js visiveis TFporteiroWhatsapp)" 0
for i in $(seq 1 26); do [ "$(execs TFporteiroWhatsapp)" = 0 ] && break; sleep 5; done
exige "porteiro: linhas apagadas do banco do n8n" "$(execs TFporteiroWhatsapp)" 0
exige "o principal não foi chamado" "$(execs TFagenteV1Principal)" "$EP0"
exige "banco do agente igual" "$(foto_banco)" "$DBA"
for x in A B C; do
  exige "sem rastro da tentativa $x (tabelas e log do n8n)" "$(docker exec $N8N node /tmp/rastro.js procura "${M}$x")|$(docker logs $N8N 2>&1 | grep -c "${M}$x" || true)" "0|0"
done
ADM_EXISTIA=$(docker exec $N8N node -e 'const a=String(process.env.ADMIN_NUMBER||"").replace(/\D/g,"");console.log(/^55\d{2}[6-9]\d{7}$/.test(a)?a.slice(0,4)+"9"+a.slice(4):a)' | { read -r A; echo "select count(*) from leads where telefone='$A';" | pq $AGPG; })
exige "número liberado, \"#status\" (caminho sem IA): aceita" "$(bate CERTA ADMIN "#status" ${M}D)" 200
for i in $(seq 1 40); do [ "$(echo "select count(*) from fila_envio;" | pq $AGPG)" -ge 1 ] && break; sleep 1; done; sleep 3
exige "chegou ao principal (1 execução a mais)" "$(execs TFagenteV1Principal)" "$((EP0+1))"
ADMC=$(docker exec $N8N node -e 'const a=String(process.env.ADMIN_NUMBER||"").replace(/\D/g,"");console.log(/^55\d{2}[6-9]\d{7}$/.test(a)?a.slice(0,4)+"9"+a.slice(4):a)')
exige "fila: 1 envelope, resposta para o admin, \"bloqueado: envio_desligado\"" \
  "$(echo "select count(*)||'|'||string_agg(origem||':'||(destino='$ADMC')||':'||status||':'||coalesce(motivo,''), ',') from fila_envio;" | pq $AGPG)" \
  "1|resposta:true:bloqueado:envio_desligado"
exige "interação registrada como comando (sem modelo)" \
  "$(echo "select count(*)||'|'||bool_and(modelo is null)||'|'||string_agg(array_to_string(tools_usadas,','),',') from interacoes where id in (select interacao_id from fila_envio);" | pq $AGPG)" "1|true|comando"
exige "execuções desde o início: 0 modelo, 0 envio à Evolution, 0 erro, 1 principal, 1 enviar da fila" \
  "$(docker exec $N8N node /tmp/conferir-execucoes.js "$X0")" "modelo=0 envio=0 erros=0 principal=1 enviar=1"
[ "$ADM_EXISTIA" = 0 ] && echo "delete from leads where telefone='$ADMC';" | pq $AGPG   # o lead do admin criado pelo #status
E2=$(foto_evo)
exige "Evolution: instância desconectada e contagens iguais (nada enviado nem recebido)" "$(head -1 <<<"$E2")|$(tail -1 <<<"$E2")" "$(head -1 <<<"$E0")|$(tail -1 <<<"$E0")"
exige "Evolution: webhook igual ao gravado na fase anterior" "$E2" "$E1"
exige "pasta de instâncias da Evolution igual" "$(foto_inst)" "$I0"
sabota verificacao
for c in $N8N $EVO; do
  ST=$(docker inspect $c --format '{{.State.Status}} reinícios={{.RestartCount}}'); exige "$c" "$ST" "running reinícios=0"
  RUIDO='^$'; [ "$ENSAIO" = 0 ] || RUIDO='EAI_AGAIN|PostHog|fetch failed|ENOTFOUND|getaddrinfo|ECONNREFUSED|ETIMEDOUT'   # só o ensaio não tem rede
  ER=$(docker logs --since "$T0" $c 2>&1 | grep -iE '\berror\b|EACCES|mismatch|cannot be read' | grep -vE "$RUIDO" | sed -E 's/[A-Za-z0-9_-]{24,}/<oculto>/g' | cut -c1-200 || true)   # nunca mostra token/senha
  exige "$c: log sem erro desde o início" "$ER" ""
done
docker exec $N8N rm -f /tmp/rastro.js /tmp/conferir-execucoes.js
CONCLUIU=1; echo CONCLUIDO; echo "  backup: ${B/#$HOME/\~}"
