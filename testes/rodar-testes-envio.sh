#!/bin/bash
# Fase 7, etapa 3: testes do ENVIO PELA FILA, num ambiente 100% DESCARTÁVEL.
# Uso (no WSL, na raiz do repo):  bash testes/rodar-testes-envio.sh
#
# Duas rodadas, cada uma com tudo novo: ENVIO_LIGADO=false (o padrão) e ENVIO_LIGADO=true.
# Em cada rodada sobem, numa rede Docker INTERNA (sem internet: não alcança WhatsApp, Evolution real,
# OpenRouter, site nem o banco real):
#   - um Postgres descartável, criado só com sql/*.sql (o banco real não é tocado);
#   - um n8n descartável com os workflows do repo, SEM o .env real: números inventados, chave da
#     Evolution inventada, OpenRouter vazio (credencial falsa em 127.0.0.1:9);
#   - a Evolution FALSA (testes/evolution-falsa.js) dentro dele, que só ANOTA para quem teria enviado.
# Prova, camada por camada: fora da lista não envia; com e sem o 9 é o mesmo número; aviso só para o admin;
# mensagem da equipe/da própria Clara (fromMe e eco) não gera resposta; ENVIO_LIGADO=false não envia nada;
# avisos antigos ficam parados; resposta vazia não envia; o mesmo item não sai duas vezes; 0 chamadas ao modelo.
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
S="$REPO/testes"
IMG_N8N=$(docker inspect agente_n8n --format '{{.Config.Image}}')
IMG_PG=postgres:16-alpine
NET=tf_envio_teste; PG=tf_envio_pg; T=tf_envio_n8n
# Números INVENTADOS (só existem neste descartável). No ambiente, admin e lead vão SEM o 9 de propósito.
ADMIN=5591960000001; ADMIN_S9=559160000001
LEAD=5591960000002;  LEAD_S9=559160000002
FORA=5511960000003
INST=principal-teste
FALHAS=0
ok() { if [ "$2" = "$3" ]; then echo "PASSOU  $1"; else echo "FALHOU  $1  (esperado: $3 | obtido: $2)"; FALHAS=$((FALHAS+1)); fi; }
limpa() { docker rm -f $T $PG >/dev/null 2>&1; docker network rm $NET >/dev/null 2>&1; true; }
trap limpa EXIT
q() { docker exec $PG psql -U agente -d agente -tAc "$1"; }
chamadas() { docker exec $T sh -c 'cat /tmp/evolution-chamadas.jsonl 2>/dev/null' ; }
EXE="docker exec -e N8N_RUNNERS_BROKER_PORT=5699"

rodada() {
  local LIGADO=$1 RUN; RUN=$(date +%s)
  echo; echo "==================================================================== ENVIO_LIGADO=$LIGADO"
  limpa
  docker network create --internal $NET >/dev/null
  local PGPW; PGPW=$(openssl rand -hex 16)
  docker run -d --name $PG --network $NET -e POSTGRES_DB=agente -e POSTGRES_USER=agente -e POSTGRES_PASSWORD="$PGPW" \
    -e TZ=America/Belem -v "$REPO/sql":/docker-entrypoint-initdb.d:ro $IMG_PG >/dev/null
  for i in $(seq 1 60); do docker logs $PG 2>&1 | grep -q "init process complete" && docker exec $PG pg_isready -q -U agente && break; sleep 1; done
  ok "Postgres descartável com sql/001, 002 e 003 (tabela fila_envio)" "$(q "select to_regclass('fila_envio') is not null")" "t"

  # Avisos e fila de ANTES (simulam os guardados antes da etapa 3): nunca podem sair.
  q "insert into avisos (telefone_lead, tipo, texto, chave_unica, status, criado_em) values
     ('$LEAD','quer_alerta','[ANTIGO-1] aviso de antes da etapa 3','antigo-1','simulado', now()-interval '10 days'),
     ('teste-velho','lead_qualificado','[ANTIGO-2] aviso de lead de teste','antigo-2','simulado', now()-interval '9 days'),
     ('$LEAD','pedido_humano','[ANTIGO-3] aviso pendente esquecido','antigo-3','pendente', now()-interval '2 days')" >/dev/null
  q "insert into fila_envio (origem, destino, texto, criado_em) values ('resposta','$LEAD','[ANTIGO-4] item esquecido na fila', now()-interval '1 day')" >/dev/null

  docker run -d --name $T --network $NET \
    -e AGENTE_DB_HOST=$PG -e AGENTE_DB_PORT=5432 -e AGENTE_DB_NAME=agente -e AGENTE_DB_USER=agente -e AGENTE_DB_PASSWORD="$PGPW" \
    -e ADMIN_NUMBER=$ADMIN_S9 -e ALLOWED_NUMBERS="$ADMIN,$LEAD_S9" \
    -e EVOLUTION_API_URL=http://127.0.0.1:8098 -e EVOLUTION_API_KEY="chave-falsa-$(openssl rand -hex 8)" -e EVOLUTION_INSTANCE=$INST \
    -e WEBHOOK_SENHA="$(openssl rand -hex 16)" -e ENVIO_LIGADO=$LIGADO \
    -e OPENROUTER_API_KEY= -e LLM_MODEL=modelo/falso -e LLM_MODEL_RESERVA=modelo/falso-reserva \
    -e SITE_URL=https://site.invalid -e ASSISTENTE_NOME=Clara -e HANDOFF_EXPIRA_HORAS=24 \
    -e N8N_ENCRYPTION_KEY="x$(openssl rand -hex 16)" -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false \
    -e EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL=1 -e N8N_DIAGNOSTICS_ENABLED=false -e N8N_VERSION_NOTIFICATIONS_ENABLED=false \
    -e GENERIC_TIMEZONE=America/Belem -e TZ=America/Belem "$IMG_N8N" >/dev/null
  for i in $(seq 1 90); do docker logs $T 2>&1 | grep -q "Editor is now accessible" && break; sleep 2; done; sleep 3
  echo "descartável: n8n $(docker exec $T n8n --version 2>/dev/null | tail -1) | rede interna $NET"
  ok "sem internet no descartável" "$(docker exec $T node -e 'fetch("https://example.com",{signal:AbortSignal.timeout(5000)}).then(()=>console.log("TEM"),()=>console.log("sem"))')" "sem"
  ok "o banco real não é alcançável daqui" "$(docker exec $T node -e 'require("net").connect(5432,"agente_postgres").on("connect",()=>{console.log("ALCANÇA");process.exit()}).on("error",()=>{console.log("não");process.exit()})')" "não"

  docker exec $T node -e '
const e=process.env;
require("fs").writeFileSync("/tmp/cred.json",JSON.stringify([
 {id:"TFpgAgente000001",name:"Postgres Agente",type:"postgres",data:{host:e.AGENTE_DB_HOST,database:e.AGENTE_DB_NAME,user:e.AGENTE_DB_USER,password:e.AGENTE_DB_PASSWORD,port:Number(e.AGENTE_DB_PORT),ssl:"disable",allowUnauthorizedCerts:false,sshTunnel:false}},
 {id:"TFwebhookSenha01",name:"Senha do webhook (porteiro)",type:"httpHeaderAuth",data:{name:"x-senha-porteiro",value:e.WEBHOOK_SENHA}},
 {id:"TFevolutionEnv01",name:"Evolution API (envio)",type:"httpHeaderAuth",data:{name:"apikey",value:e.EVOLUTION_API_KEY}},
 {id:"TFopenRouter0001",name:"OpenRouter Agente",type:"openRouterApi",data:{apiKey:"chave-falsa-teste-envio",url:"http://127.0.0.1:9/v1"}}]),{mode:0o600});'
  local R
  for i in 1 2 3; do R=$(docker exec $T sh -c 'n8n import:credentials --input=/tmp/cred.json 2>&1 | grep -iE "success|error" | tail -1')
    echo "$R" | grep -q "Successfully" && break; sleep 5; done
  docker exec $T rm -f /tmp/cred.json
  echo "$R" | grep -q "Successfully" || { echo "ABORTANDO: credenciais não importaram"; FALHAS=$((FALHAS+1)); return; }
  docker cp "$S/evolution-falsa.js" $T:/tmp/evolution-falsa.js >/dev/null
  docker exec -d $T node /tmp/evolution-falsa.js
  docker exec $T mkdir -p /tmp/wf
  for f in enviar-da-fila notificar-admin tool-buscar-imoveis tool-ver-imovel tool-atualizar-lead tool-pedir-humano \
           agente-terra-firme-v1 porteiro-whatsapp testes-envio; do
    docker cp "$REPO/n8n/workflows/$f.json" $T:/tmp/wf/$f.json >/dev/null
    docker exec $T sh -c "n8n import:workflow --input=/tmp/wf/$f.json 2>&1 | grep -iE 'error' | sed 's/^/  $f: /'"
  done
  for id in TFenviarDaFila TFtoolBuscarImoveis TFtoolVerImovel TFnotificarAdmin TFtoolAtualizarLead TFtoolPedirHumano TFagenteV1Principal TFporteiroWhatsapp; do
    for tent in 1 2 3; do R=$(docker exec $T sh -c "n8n publish:workflow --id=$id 2>&1 | grep -iE 'error|cannot|failed'"); [ -z "$R" ] && break; sleep 10; done
    [ -n "$R" ] && { echo "ABORTANDO: $id não publicou no descartável: $R"; FALHAS=$((FALHAS+1)); return; }
  done
  echo "publicado SÓ no descartável; aguardando o servidor aplicar..."; sleep 25
  ok "workflows ativos no descartável" "$(docker exec $T sh -c 'n8n list:workflow --active=true 2>/dev/null' | grep -c '^TF')" "8"

  echo; echo "-------- E1–E11: itens postos direto na fila (2ª conferência sozinha, sem o porteiro)"
  $EXE $T n8n execute --id TFtestesEnvio --rawOutput 2>/dev/null > /tmp/envio-e.out
  docker exec -i $T node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e0=s.lastIndexOf("Error executing workflow");
 let j; try { j=JSON.parse(s.slice(s.indexOf("{"),e0>0?e0:undefined)); } catch(e) { console.log("SAÍDA NÃO-JSON:\n"+s.slice(0,1500)); return; }
 if(j.data.resultData.error) console.log("ERRO:", j.data.resultData.error.node?.name, "→", j.data.resultData.error.message);
 const out=(j.data.resultData.runData["Conferir"]?.[0]?.data?.main?.[0]??[]).map(x=>x.json);
 out.forEach(r=>console.log(r.caso.padEnd(4), r.resultado.padEnd(7), (r.status||"").padEnd(9), (r.motivo||"-").padEnd(40), r.descricao));
 console.log("TOTAL E:", out.filter(r=>r.resultado==="PASSOU").length+"/"+out.length);});' < /tmp/envio-e.out | tee /tmp/envio-et.out
  ok "E1–E11 conforme o esperado para ENVIO_LIGADO=$LIGADO" "$(grep -o 'TOTAL E: [0-9/]*' /tmp/envio-et.out)" "TOTAL E: 11/11"

  echo; echo "-------- W1–W8: mensagens pelo WEBHOOK (porteiro → principal → fila → envio), sem IA"
  hook() {  # $1 número no jid, $2 texto ("" = áudio), $3 fromMe, $4 marca
    docker exec -e NUM="$1" -e TXT="$2" -e FM="$3" -e MID="W-$RUN-$4" $T node -e '
const e=process.env, audio=!e.TXT;
const data={key:{remoteJid:e.NUM+"@s.whatsapp.net",fromMe:e.FM==="true",id:e.MID},pushName:"Pessoa Teste",
 message: audio?{audioMessage:{seconds:3}}:{conversation:e.TXT}, messageType: audio?"audioMessage":"conversation",
 messageTimestamp:Math.floor(Date.now()/1000)};
fetch("http://localhost:5678/webhook/terra-firme-whatsapp",{method:"POST",headers:{"content-type":"application/json","x-senha-porteiro":e.WEBHOOK_SENHA},
 body:JSON.stringify({event:"messages.upsert",instance:e.EVOLUTION_INSTANCE,data})}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1));'; }
  conta() { q "select count(*) from interacoes where telefone='$1'"; }
  espera() { for i in $(seq 1 40); do [ "$(conta "$1")" -ge "$2" ] && return 0; sleep 1; done; echo "  (sem registro em 40 s)"; }
  echo "W1: lead manda áudio pelo jid COM o 9";            hook $LEAD "" false W1; espera $LEAD 1
  echo "W2: o mesmo lead, pelo jid SEM o 9";                 hook $LEAD_S9 "" false W2; espera $LEAD 2
  echo "W3: número FORA da lista manda áudio";               hook $FORA "" false W3
  echo "W4: a EQUIPE escreve pelo celular da empresa (fromMe)"; hook $LEAD "Oi, aqui é o corretor" true W4
  echo "W5: (o eco de cada envio, mandado pela Evolution falsa, também é fromMe)"
  echo "W6: lead pede atendente (resposta fixa + aviso para o admin)"; hook $LEAD "Quero falar com um atendente" false W6; espera $LEAD 3
  echo "W7: lead escreve com a trava ligada (silêncio: resposta vazia)"; hook $LEAD "Oi, alguém aí?" false W7; espera $LEAD 4
  echo "W8: admin pede #status pelo jid SEM o 9";            hook $ADMIN_S9 "#status $LEAD" false W8; espera $ADMIN 1
  sleep 10   # ecos e eventos send.message passam pelo porteiro

  ok "interações: lead 4, admin 1, fora da lista 0 (fromMe e ecos não geraram nenhuma)" \
     "$(conta $LEAD)|$(conta $ADMIN)|$(conta $FORA)|$(q "select count(*) from interacoes")" "4|1|0|5"
  ok "W7 (silêncio) gravou resposta vazia e NÃO entrou na fila" \
     "$(q "select count(*) from interacoes i where resposta is null and not exists (select 1 from fila_envio f where f.interacao_id=i.id)")" "1"
  local ST; [ "$LIGADO" = true ] && ST="enviado:" || ST="bloqueado:envio_desligado"
  # Ordem real: no W6 o aviso (criado pela ferramenta pedir_humano) entra na fila ANTES da resposta,
  # que é registrada no fim do fluxo. O admin recebe o aviso antes de o lead receber "Claro! ...".
  ok "fila (pelo webhook): W1, W2, aviso do W6 para o admin, resposta do W6, W8 para o admin; todos $ST" \
     "$(q "select string_agg(origem||'>'||case destino when '$LEAD' then 'lead' when '$ADMIN' then 'admin' else destino end||'>'||status||':'||coalesce(motivo,''), ' ' order by id) from fila_envio where interacao_id is not null or aviso_id is not null")" \
     "resposta>lead>$ST resposta>lead>$ST aviso>admin>$ST resposta>lead>$ST resposta>admin>$ST"
  ok "aviso do W6 com o mesmo resultado na tabela avisos" "$(q "select status from avisos where tipo='pedido_humano' and chave_unica like 'humano:%'")" "${ST%%:*}"
  ok "avisos antigos parados (simulado, simulado, pendente) e nenhum foi para a fila" \
     "$(q "select string_agg(status, ',' order by chave_unica) from avisos where chave_unica like 'antigo-%'")|$(q "select count(*) from fila_envio f join avisos a on a.id=f.aviso_id where a.chave_unica like 'antigo-%'")" \
     "simulado,simulado,pendente|0"
  ok "item antigo esquecido na fila continua pendente (ninguém varre a fila)" "$(q "select status from fila_envio where texto like '[ANTIGO-4]%'")" "pendente"

  echo; echo "-------- O que chegou à Evolution FALSA"
  chamadas | docker exec -i -e LEAD=$LEAD -e ADMIN=$ADMIN -e INST=$INST $T node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const L=s.trim()?s.trim().split("\n").map(JSON.parse):[], e=process.env;
 const quem=n=>n===e.LEAD?"lead":n===e.ADMIN?"admin":"OUTRO:"+n;
 L.forEach(x=>console.log("  ", x.rota.padEnd(28), quem(x.numero).padEnd(6), "chave_ok="+x.chave_ok, "instância="+x.instancia, "|", String(x.texto).split("\n")[0].slice(0,60)));
 console.log("RESUMO total="+L.length+" sendText="+L.filter(x=>x.rota.startsWith("POST /message/sendText/")).length+
  " outras_rotas="+L.filter(x=>!x.rota.startsWith("POST /message/sendText/")).length+
  " lead="+L.filter(x=>x.numero===e.LEAD).length+" admin="+L.filter(x=>x.numero===e.ADMIN).length+
  " outro_numero="+L.filter(x=>x.numero!==e.LEAD&&x.numero!==e.ADMIN).length+
  " chave_ruim="+L.filter(x=>!x.chave_ok).length+" instancia_ruim="+L.filter(x=>x.instancia!==e.INST).length+
  " antigos="+L.filter(x=>String(x.texto).includes("[ANTIGO")).length+
  " E="+L.map(x=>(String(x.texto).match(/-(E\d+)\]/)||[])[1]).filter(Boolean).join(","));});' | tee /tmp/envio-evo.out
  if [ "$LIGADO" = true ]; then
    # E1, E2, E11 (500) e W1, W2, W6 → lead; E5, aviso do W6 e W8 → admin.
    ok "Evolution falsa: só sendText, 9 chamadas (6 lead, 3 admin), chave e instância certas, nenhum antigo" \
       "$(grep -o 'RESUMO.*' /tmp/envio-evo.out)" \
       "RESUMO total=9 sendText=9 outras_rotas=0 lead=6 admin=3 outro_numero=0 chave_ruim=0 instancia_ruim=0 antigos=0 E=E1,E2,E5,E11"
    ok "E11 (500) ficou 'erro' e não foi tentado de novo" "$(q "select status||'|'||count(*) from fila_envio where texto like '%[FALHA500]%' group by status")|$(chamadas | grep -c 'FALHA500')" "erro|1|1"
  else
    ok "Evolution falsa: NENHUMA chamada" "$(grep -o 'RESUMO.*' /tmp/envio-evo.out)" \
       "RESUMO total=0 sendText=0 outras_rotas=0 lead=0 admin=0 outro_numero=0 chave_ruim=0 instancia_ruim=0 antigos=0 E="
  fi

  echo; echo "-------- Execuções e modelo"
  docker cp $S/rastro.js $T:/tmp/rastro.js >/dev/null
  ok "o principal terminou no nó Saída com o texto (o chat de teste continua mostrando a resposta)" \
     "$(docker exec $T node /tmp/rastro.js saida)" "5/5"
  ok "nenhuma execução terminou com erro" "$(docker exec $T node /tmp/rastro.js erros)" "0"
  docker cp $S/contar-chamadas-llm.js $T:/tmp/cc.js >/dev/null
  ok "0 chamadas ao OpenRouter" "$(docker exec $T node /tmp/cc.js | grep -oE 'neste teste: [0-9]+')" "neste teste: 0"
  rm -f /tmp/envio-e.out /tmp/envio-et.out /tmp/envio-evo.out
}

rodada false
rodada true
limpa
echo; [ $FALHAS -eq 0 ] && echo "RESULTADO: todas as checagens do envio passaram (descartáveis removidos)" || echo "RESULTADO: $FALHAS checagem(ns) FALHARAM"
exit $FALHAS
