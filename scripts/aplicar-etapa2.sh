#!/bin/bash
# Fase 7, etapa 2: aplica porteiro + opções da Evolution. Qualquer falha: restaura UMA vez e PARA. Sem segredos na saída.
# Rodar no WSL, na raiz do repo:  bash scripts/aplicar-etapa2.sh
# Roda UMA vez: se WEBHOOK_SENHA ou as opções da Evolution já existem, ele para e restaura sem mudar nada.
# Segredos: nenhum aqui. A senha do webhook é gerada na hora e só vai para o .env e para a credencial do n8n.
# Variáveis opcionais:
#   EVOLUTION_DIR         pasta do compose e do .env da Evolution (padrão: ~/evolution)
#   BACKUP_DIR            onde o backup é criado, pasta 700 (padrão: ~/backups-agente)
#   CONTAGENS_ESPERADAS   ex.: "mensagens=10 contatos=2 conversas=3": confere antes de mexer (vazio = não confere)
#   ENSAIO=1 [FALHAR_EM=fase FALHAR_TIPO=tipo]: roda numa cópia descartável (pasta ~/ensaio-etapa2 já preparada,
#     contêineres agente_n8n_ensaio e evolution_ensaio), forçando um erro para testar a restauração.
set -euo pipefail      # de propósito SEM "-E" e sem trap ERR: ver ao_sair
shopt -s inherit_errexit   # sem isto, o bash ignora erros no meio de um $(...)
umask 077
SCR="$(cd "$(dirname "$0")" && pwd)"; REPO="${1:-$(dirname "$SCR")}"; cd "$REPO"
EVDIR="${EVOLUTION_DIR:-$HOME/evolution}"
ENSAIO="${ENSAIO:-0}"
if [ "$ENSAIO" = 1 ]; then
  BASE="$HOME/ensaio-etapa2"; N8N=agente_n8n_ensaio; EVO=evolution_ensaio
  AG_ENV="$BASE/agente.env"; EV_ENV="$BASE/evolution.env"; DADOS="$BASE/data"; BK="$BASE/backups"
else
  N8N=agente_n8n; EVO=evolution_api
  AG_ENV="$REPO/.env"; EV_ENV="$EVDIR/.env"; BK="${BACKUP_DIR:-$HOME/backups-agente}"
  DADOS=$(grep -E '^N8N_DATA_DIR=' .env | cut -d= -f2- | tr -d '\r"')
  [ -z "${FALHAR_EM:-}" ] || { echo "FALHAR_EM só vale no ensaio"; exit 1; }
fi
SUBS="TFnotificarAdmin TFtoolAtualizarLead TFtoolBuscarImoveis TFtoolPedirHumano TFtoolVerImovel "
IMGN=$(docker inspect agente_n8n --format '{{.Config.Image}}')

# ---------- peças
n8n_pronto() { local i; for i in $(seq 1 60); do docker exec $N8N wget -qO- http://127.0.0.1:5678/healthz >/dev/null 2>&1 && { sleep 5; return 0; }; sleep 2; done; return 1; }
evo_pronta() { local i; for i in $(seq 1 60); do docker exec $EVO node -e 'fetch("http://127.0.0.1:8080/").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' >/dev/null 2>&1 && return 0; sleep 2; done; return 1; }
sobe_n8n() {
  if [ "$ENSAIO" = 1 ]; then   # sem rede: não alcança WhatsApp, banco nem modelo
    docker rm -f $N8N >/dev/null 2>&1 || true
    tr -d '\r' < "$AG_ENV" > "$BASE/run.env"
    docker run -d --name $N8N --network none --env-file "$BASE/run.env" -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false -e EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL=1 -e EXECUTIONS_DATA_MAX_AGE=72 -v "$DADOS":/home/node/.n8n "$IMGN" >/dev/null || return 1
  else
    docker compose --env-file .env -f docker/docker-compose.yml -p agente-imobiliaria up -d --no-deps --pull never n8n >/dev/null 2>&1 || return 1
  fi
  n8n_pronto
}
sobe_evo() {
  if [ "$ENSAIO" = 1 ]; then   # dublê: só um servidor HTTP com o mesmo .env (a Evolution real não é tocada)
    docker rm -f $EVO >/dev/null 2>&1 || true
    docker run -d --name $EVO --network none --env-file "$EV_ENV" --entrypoint node "$IMGN" -e 'require("http").createServer((q,r)=>r.end("ok")).listen(8080)' >/dev/null || return 1
  else
    ( cd "$EVDIR" && docker compose up -d --no-deps --pull never api >/dev/null 2>&1 ) || return 1
    docker network connect n8n_default $EVO 2>/dev/null || true   # já conectada = ok
  fi
  evo_pronta
}
foto_evo() { docker exec -i evolution_postgres sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA -v ON_ERROR_STOP=1' <<'Q'
set default_transaction_read_only=on; set search_path=evolution_api;
select 'instancia='||string_agg(name||':'||"connectionStatus"::text||':'||md5(token),',') from "Instance";
select 'webhook='||md5(string_agg(enabled::text||url||events::text||coalesce(headers::text,''),',')) from "Webhook";
select 'mensagens='||(select count(*) from "Message")||' contatos='||(select count(*) from "Contact")||' conversas='||(select count(*) from "Chat");
Q
}
foto_n8n() { docker exec -i $N8N node - < "$SCR/impressao.js"; }
publicadas() { docker exec $N8N n8n list:workflow --active=true 2>/dev/null | cut -d'|' -f1 | sort | tr '\n' ' '; }
exige() { if [ "$2" = "$3" ]; then echo "  ok: $1"; else echo "  NÃO CONFERE: $1 (esperado: $3 | obtido: $2)"; exit 1; fi; }
fase() { FASE="$1"; echo "== $1"; }
sabota() { # só no ensaio: força um erro de verdade neste ponto
  [ "${FALHAR_EM:-}" = "$1" ] || return 0
  echo "  (ensaio: erro forçado, tipo ${FALHAR_TIPO})"
  case "$FALHAR_TIPO" in
    subshell) local x; x=$(echo a; false; echo b) ;;       # o mesmo tipo de erro do dia 19/12
    variavel) echo "$VARIAVEL_QUE_NAO_EXISTE" ;;
    comando)  docker exec $N8N n8n import:workflow --input=/tmp/nao-existe.json >/dev/null 2>&1 ;;
    sinal)    kill -TERM $$; sleep 1 ;;
    confere)  exige "valor sabotado" a b ;;
  esac
}

# ---------- restauração
restaura() {
  local ruim=0 F
  ( cd "$B" && sha256sum -c --quiet SHA256SUMS ) || { echo "  backup NÃO íntegro: nada foi sobrescrito"; return 1; }
  echo "  backup íntegro"
  docker stop $N8N >/dev/null || return 1
  cat "$B/env.bak" > "$AG_ENV" || ruim=1
  cat "$B/evolution-env.bak" > "$EV_ENV" || ruim=1
  F="$B/estado-falho"; mkdir "$F" && find "$DADOS" -mindepth 1 -maxdepth 1 -exec mv {} "$F"/ \; || return 1
  tar -xzf "$B/n8n-data.tgz" -C "$DADOS" || return 1
  sobe_n8n || { echo "  n8n não subiu"; ruim=1; }
  sobe_evo || { echo "  Evolution não subiu"; ruim=1; }
  cmp -s "$AG_ENV" "$B/env.bak" && cmp -s "$EV_ENV" "$B/evolution-env.bak" && echo "  os dois .env iguais ao backup" || { echo "  .env DIFERENTE"; ruim=1; }
  [ "$(foto_n8n)" = "$N0" ] && echo "  workflows e credenciais do n8n iguais a antes" || { echo "  n8n DIFERENTE"; ruim=1; }
  [ "$(publicadas)" = "$SUBS" ] && echo "  só as 5 sub-workflows publicadas" || { echo "  publicadas DIFERENTES"; ruim=1; }
  [ "$(foto_evo)" = "$E0" ] && echo "  Evolution igual a antes (instância, webhook, contagens)" || { echo "  Evolution DIFERENTE"; ruim=1; }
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

fase "1 backup"
n8n_pronto; evo_pronta
N0=$(foto_n8n); E0=$(foto_evo); P0=$(publicadas)
exige "antes: só as 5 sub-workflows publicadas" "$P0" "$SUBS"
[ -z "${CONTAGENS_ESPERADAS:-}" ] || exige "antes: contagens da Evolution" "$(tail -1 <<<"$E0")" "$CONTAGENS_ESPERADAS"
exige "antes: instância desconectada" "$(head -1 <<<"$E0" | cut -d: -f2)" "close"
B="$BK/etapa2-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$B"; chmod 700 "$BK" "$B"
cp "$AG_ENV" "$B/env.bak"; cp "$EV_ENV" "$B/evolution-env.bak"
if [ "$ENSAIO" = 0 ]; then
  cp "$EVDIR/docker-compose.yaml" "$B/evolution-compose.bak"
  docker exec agente_postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$B/agente-db.dump"
  docker exec -i agente_postgres pg_restore -l < "$B/agente-db.dump" >/dev/null
  docker exec evolution_postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$B/evolution-db.dump"
  docker exec -i evolution_postgres pg_restore -l < "$B/evolution-db.dump" >/dev/null
fi
PAROU_N8N=1; docker stop $N8N >/dev/null
sabota backup
tar -czf "$B/n8n-data.tgz" -C "$DADOS" .
docker start $N8N >/dev/null; n8n_pronto; PAROU_N8N=0
ESS=$(tar -tzf "$B/n8n-data.tgz" | grep -cE '^\./(config|database\.sqlite)$')
exige "arquivos essenciais no backup do n8n" "$ESS" 2
chmod 600 "$B"/*; ( cd "$B"; sha256sum * > "$BK/.s"; mv "$BK/.s" SHA256SUMS; sha256sum -c --quiet SHA256SUMS )
echo "  backup: ${B/#$HOME/\~}"
IMGE=$(docker inspect $EVO --format '{{.Image}}')

fase "2 Evolution"
MEXEU=1
python3 - "$EV_ENV" "$AG_ENV" <<'P'
import sys,secrets
def poe(p,pares):
    t=open(p,encoding="utf-8",newline="").read(); nl="\r\n" if "\r\n" in t else "\n"
    if t and not t.endswith("\n"): t+=nl
    for k,v in pares:
        assert not any(l.startswith(k+"=") for l in t.splitlines()), k+" já existe"
        t+=f"{k}={v}{nl}"
    open(p,"w",encoding="utf-8",newline="").write(t)
poe(sys.argv[1],[("DATABASE_SAVE_DATA_CONTACTS","false"),("DATABASE_SAVE_DATA_CHATS","false"),("DATABASE_SAVE_DATA_HISTORIC","false")])
poe(sys.argv[2],[("WEBHOOK_SENHA",secrets.token_hex(32)),("MENSAGEM_IDADE_MAX_MIN","10")])
P
sobe_evo
IMGE2=$(docker inspect $EVO --format '{{.Image}}'); exige "mesma imagem da Evolution" "$IMGE2" "$IMGE"
sabota evolution
if [ "$ENSAIO" = 0 ]; then   # valores como a Evolution lê: ambiente + o .env de dentro da imagem
  V=$(docker exec -w /evolution $EVO node -e 'const l=console.log;console.log=()=>{};require("dotenv").config();console.log=l;const e=process.env;console.log(["NEW_MESSAGE","CONTACTS","CHATS","HISTORIC"].map(k=>k+"="+e["DATABASE_SAVE_DATA_"+k]).join(" "))' | tail -1)
  exige "opções de gravação" "$V" "NEW_MESSAGE=true CONTACTS=false CHATS=false HISTORIC=false"
fi
E1=$(foto_evo); exige "instância, token, webhook e contagens iguais" "$E1" "$E0"

fase "3 n8n: senha e credencial"
sobe_n8n
docker exec $N8N node -e 'const e=process.env;if(!/^[0-9a-f]{64}$/.test(e.WEBHOOK_SENHA||""))process.exit(1);require("fs").writeFileSync("/tmp/c.json",JSON.stringify([{id:"TFwebhookSenha01",name:"Senha do webhook (porteiro)",type:"httpHeaderAuth",data:{name:"x-senha-porteiro",value:e.WEBHOOK_SENHA}}]),{mode:0o600})'
R=$(docker exec $N8N sh -c 'n8n import:credentials --input=/tmp/c.json 2>&1; shred -u /tmp/c.json' | grep -c "Successfully imported 1" || true)
exige "credencial importada" "$R" 1
sabota credencial

fase "4 n8n: workflows"
for f in agente-terra-firme-v1 porteiro-whatsapp; do
  docker exec -i $N8N sh -c 'cat > /tmp/w.json' < "n8n/workflows/$f.json"
  R=$(docker exec $N8N sh -c 'n8n import:workflow --input=/tmp/w.json 2>&1; rm -f /tmp/w.json' | grep -c "Successfully imported 1" || true)
  exige "$f importado" "$R" 1
done
sabota workflows

fase "5 verificação"
docker restart $N8N >/dev/null; n8n_pronto
P1=$(publicadas); exige "só as 5 sub-workflows publicadas" "$P1" "$SUBS"
N1=$(foto_n8n)
NOVOS=$(grep -cE '^wf (TFporteiroWhatsapp|TFagenteV1Principal) pub=0 ' <<<"$N1" || true); exige "porteiro e principal existem e estão despublicados" "$NOVOS" 2
L='TFporteiroWhatsapp|TFagenteV1Principal|TFwebhookSenha01'
R0=$(grep -vE "$L" <<<"$N0"); R1=$(grep -vE "$L" <<<"$N1"); exige "os outros workflows e credenciais não mudaram" "$(md5sum <<<"$R1")" "$(md5sum <<<"$R0")"
docker exec $N8N sh -c 'umask 077; n8n export:credentials --all --decrypted --output=/tmp/v.json >/dev/null 2>&1'
C=$(docker exec $N8N node -e 'const c=JSON.parse(require("fs").readFileSync("/tmp/v.json"));const a=c.filter(x=>x.data&&typeof x.data=="object"&&Object.keys(x.data).length).length;const s=c.find(x=>x.id=="TFwebhookSenha01").data;console.log(a+" de "+c.length+" abrem; senha bate: "+(s.name=="x-senha-porteiro"&&s.value===process.env.WEBHOOK_SENHA))'; docker exec $N8N shred -u /tmp/v.json)
QC=$(grep -c '^cred ' <<<"$N1"); exige "credenciais" "$C" "$QC de $QC abrem; senha bate: true"
IG=$(grep '^WEBHOOK_SENHA=' "$AG_ENV" | cut -d= -f2- | tr -d '\r\n' | docker exec -i $N8N node -e 'console.log(require("fs").readFileSync(0,"utf8")===process.env.WEBHOOK_SENHA)'); exige "senha do .env = senha do n8n" "$IG" true
for f in agente-terra-firme-v1 porteiro-whatsapp; do
  IG=$(docker exec -i $N8N node -e '
const {DatabaseSync}=require("node:sqlite");const a=JSON.parse(require("fs").readFileSync(0,"utf8"));const w=[].concat(a)[0];
const r=new DatabaseSync("/home/node/.n8n/database.sqlite",{readOnly:true}).prepare("select nodes,connections,settings from workflow_entity where id=?").get(w.id);
const o=x=>Array.isArray(x)?x.map(o):x&&typeof x=="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,o(x[k])])):x, s=x=>JSON.stringify(o(x));
console.log(s(JSON.parse(r.nodes))===s(w.nodes)&&s(JSON.parse(r.connections))===s(w.connections)&&Object.keys(w.settings).every(k=>s(JSON.parse(r.settings)[k])===s(w.settings[k])))' < "n8n/workflows/$f.json")
  exige "$f no n8n = arquivo testado do repositório" "$IG" true
done
for s in SEM CERTA; do
  H=$(docker exec -e S=$s $N8N node -e 'const h={"content-type":"application/json"};if(process.env.S=="CERTA")h["x-senha-porteiro"]=process.env.WEBHOOK_SENHA;fetch("http://127.0.0.1:5678/webhook/terra-firme-whatsapp",{method:"POST",headers:h,body:"{}"}).then(r=>console.log(r.status))')
  exige "webhook fechado, senha $s (404 = despublicado)" "$H" 404
done
FX=$(docker exec $N8N printenv EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL EXECUTIONS_DATA_MAX_AGE | tr '\n' ' '); exige "faxina 1 min, guarda 72 h" "$FX" "1 72 "
sabota verificacao
E2=$(foto_evo); exige "Evolution igual a antes (instância, webhook, contagens)" "$E2" "$E0"
tail -1 <<<"$E2" | sed 's/^/  /'
for c in $N8N $EVO; do
  ST=$(docker inspect $c --format '{{.State.Status}} reinícios={{.RestartCount}}'); exige "$c" "$ST" "running reinícios=0"
  RUIDO='^$'; [ "$ENSAIO" = 0 ] || RUIDO='EAI_AGAIN|PostHog|fetch failed'   # só o ensaio não tem rede
  ER=$(docker logs $c 2>&1 | grep -iE '\berror\b|EACCES|mismatch|cannot be read' | grep -vE "$RUIDO" | cut -c1-200 || true)
  exige "$c: log sem erro" "$ER" ""
done
CONCLUIU=1; echo CONCLUIDO
