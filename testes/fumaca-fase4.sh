#!/bin/bash
# ATENÇÃO: GASTA ~4 a 8 requisições do OpenRouter (2 mensagens pela IA). Rode só quando precisar.
# Uso (no WSL, na raiz do repo):  bash testes/fumaca-fase4.sh      (SO_SMOKE=1 pula T1–T10 e S0–S12)
# Teste da fase 4 num n8n DESCARTÁVEL (servidor ligado, sem portas, sem volume).
# Publica ferramentas e o fluxo principal SÓ LÁ DENTRO. Nada vai para o WhatsApp:
# o fluxo não tem nó de envio. Gasta ~4 requisições do OpenRouter (2 mensagens).
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
S="$REPO/testes"
T=agente_n8n_f4
IMG=$(docker inspect agente_n8n --format '{{.Config.Image}}')
NET=$(docker inspect agente_n8n --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')
q() { docker exec agente_postgres sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -tAc \"$1\""; }
SO_SMOKE=${SO_SMOKE:-0}

SENHA=$(openssl rand -hex 16)   # senha de teste: a real não entra no descartável
docker rm -f $T >/dev/null 2>&1
docker run -d --name $T --network "$NET" --env-file $REPO/.env \
  -e WEBHOOK_SENHA="$SENHA" -e N8N_ENCRYPTION_KEY=x$(head -c 18 /dev/urandom | base64 | tr -d '/+=') -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false \
  -e GENERIC_TIMEZONE=America/Belem -e TZ=America/Belem "$IMG" >/dev/null
for i in $(seq 1 60); do docker exec $T node -e 'fetch("http://localhost:5678/healthz").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' 2>/dev/null && break; sleep 2; done
echo "descartável: $(docker inspect $T --format '{{.State.Status}}') | $(docker exec $T n8n --version 2>/dev/null | tail -1)"
# healthz responde antes das migrações terminarem: espera o "Editor is now accessible".
for i in $(seq 1 60); do docker logs $T 2>&1 | grep -q "Editor is now accessible" && break; sleep 2; done; sleep 3

# credenciais montadas DENTRO do container a partir do .env (nunca impressas)
docker exec $T node -e '
const e=process.env;
require("fs").writeFileSync("/tmp/cred.json",JSON.stringify([
 {id:"TFpgAgente000001",name:"Postgres Agente",type:"postgres",data:{host:e.AGENTE_DB_HOST,database:e.AGENTE_DB_NAME,user:e.AGENTE_DB_USER,password:e.AGENTE_DB_PASSWORD,port:Number(e.AGENTE_DB_PORT),ssl:"disable",allowUnauthorizedCerts:false,sshTunnel:false}},
 {id:"TFwebhookSenha01",name:"Senha do webhook (porteiro)",type:"httpHeaderAuth",data:{name:"x-senha-porteiro",value:e.WEBHOOK_SENHA}},
 {id:"TFopenRouter0001",name:"OpenRouter Agente",type:"openRouterApi",data:{apiKey:e.OPENROUTER_API_KEY,url:"https://openrouter.ai/api/v1"}}]),{mode:0o600});'
for i in 1 2 3; do
  R=$(docker exec $T sh -c 'n8n import:credentials --input=/tmp/cred.json 2>&1 | grep -iE "success|error" | tail -1')
  echo "$R"; echo "$R" | grep -q "Successfully" && break; sleep 5; done
docker exec $T rm -f /tmp/cred.json
if ! echo "$R" | grep -q "Successfully"; then echo "ABORTANDO: credenciais não importaram"; docker rm -f $T >/dev/null; exit 1; fi
docker exec $T mkdir -p /tmp/wf
for f in tool-buscar-imoveis tool-ver-imovel testes-buscar-imoveis agente-terra-firme-v1 porteiro-whatsapp; do
  docker cp "$REPO/n8n/workflows/$f.json" $T:/tmp/wf/$f.json >/dev/null
  docker exec $T sh -c "n8n import:workflow --input=/tmp/wf/$f.json 2>&1 | grep -iE 'success|error'"
done
for id in TFtoolBuscarImoveis TFtoolVerImovel TFagenteV1Principal TFporteiroWhatsapp; do
  docker exec $T sh -c "n8n publish:workflow --id=$id 2>&1 | grep -iE 'publishing|error'"
done
echo "aguardando o servidor aplicar as publicações (fila a cada 15 s)..."; sleep 25
docker logs $T 2>&1 | grep -iE "activated|webhook|publish|error" | grep -v -i migration | tail -6

if [ "$SO_SMOKE" != "1" ]; then
echo; echo "######## T1–T10 (gatilho com campos tipados, Execute Workflow 1.4)"
docker exec -e N8N_RUNNERS_BROKER_PORT=5699 $T n8n execute --id TFtestesBuscaImoveis --rawOutput 2>/dev/null > /tmp/t.out
docker exec -i $T node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e0=s.lastIndexOf("Error executing workflow");
 const j=JSON.parse(s.slice(s.indexOf("{"),e0>0?e0:undefined));const rd=j.data.resultData.runData;
 if(j.data.resultData.error) console.log("ERRO:", j.data.resultData.error.message);
 const out=(rd["Conferir"]?.[0]?.data?.main?.[0]??[]).map(x=>x.json);
 out.forEach(r=>console.log(r.caso.padEnd(4), r.resultado.padEnd(7), "esperado", r.esperado, "obtido", r.obtido));
 console.log("TOTAL:", out.filter(r=>r.resultado==="PASSOU").length+"/"+out.length, "passaram");});' < /tmp/t.out

echo; echo "######## S0–S12 (devem parar ANTES da IA)"
cd $REPO && N8N_CONTAINER=$T bash testes/rodar-testes-seguranca.sh
fi

echo; echo "######## FUMAÇA: 2 mensagens pelo webhook (caminho do WhatsApp, sem envio)"
A=$(q "select coalesce(max(id),0) from interacoes")
envia() {  # $1 = id, $2 = texto
  docker exec -e MID="$1" -e TXT="$2" $T node -e '
const eu=String(process.env.ADMIN_NUMBER||"").replace(/\D/g,"");
const body={event:"messages.upsert",instance:process.env.EVOLUTION_INSTANCE,data:{key:{remoteJid:eu+"@s.whatsapp.net",fromMe:false,id:process.env.MID},
 pushName:"Teste",message:{conversation:process.env.TXT},messageType:"conversation",messageTimestamp:Math.floor(Date.now()/1000)}};
fetch("http://localhost:5678/webhook/terra-firme-whatsapp",{method:"POST",headers:{"content-type":"application/json","x-senha-porteiro":process.env.WEBHOOK_SENHA},body:JSON.stringify(body)})
 .then(r=>console.log("  webhook respondeu",r.status));'
}
espera() {  # espera aparecer interação nova com id > $1
  for i in $(seq 1 45); do N=$(q "select count(*) from interacoes where id > $1"); [ "$N" -ge "$2" ] && return 0; sleep 2; done; return 1; }
W=$(docker exec $T node -e 'fetch("http://localhost:5678/webhook/terra-firme-whatsapp",{method:"POST",headers:{"content-type":"application/json","x-senha-porteiro":process.env.WEBHOOK_SENHA},body:"{}"}).then(r=>console.log(r.status))')
echo "checagem do webhook com corpo vazio (o filtro descarta, sem IA): HTTP $W"
if [ "$W" != "200" ]; then echo "ABORTANDO a fumaça: webhook não registrado (nenhuma requisição gasta)"; docker logs $T 2>&1 | grep -iE "error|activat" | tail -8; docker rm -f $T >/dev/null; exit 1; fi
RUN=TESTE-SMOKE-$(date +%s)
echo "msg 1: Oi! Quero comprar uma casa em Bragança, tenho uns 200 mil. Dá pra financiar?"
envia "$RUN-1" "Oi! Quero comprar uma casa em Bragança, tenho uns 200 mil. Dá pra financiar?"
espera $A 1 || echo "  (sem registro em 90 s)"
echo "msg 2: Me conta mais sobre essa casa"
envia "$RUN-2" "Me conta mais sobre essa casa"
espera $A 2 || echo "  (sem registro em 90 s)"
sleep 3
echo; echo "--- registros em interacoes (telefone omitido)"
docker exec agente_postgres sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -c \"select id, modelo, tools_usadas, duracao_ms, erro, left(entrada,60) as entrada from interacoes where id > $A order by id\""
docker exec agente_postgres sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -At -c \"select '=== resposta ' || id || ':' || chr(10) || resposta from interacoes where id > $A order by id\""

echo; echo "--- chamadas ao modelo (contadas nos dados das execuções do descartável)"
docker cp $S/contar-chamadas-llm.js $T:/tmp/cc.js >/dev/null
docker exec $T node /tmp/cc.js

echo; echo "--- memória gravada (chat_historico) para a sessão do teste"
echo "  mensagens: $(q "select count(*) from chat_historico where session_id = (select telefone from interacoes where id > $A order by id limit 1)")"

# limpeza: memória e ids de dedupe do teste. As linhas de interacoes FICAM (registro do gasto de hoje).
q "delete from chat_historico where session_id = (select telefone from interacoes where id > $A order by id limit 1)" >/dev/null
q "delete from mensagens_processadas where message_id like 'TESTE-%'" >/dev/null
echo "limpo: memória do teste e ids TESTE-* (interacoes mantidas)"
docker rm -f $T >/dev/null && echo "descartável removido"
rm -f /tmp/t.out
