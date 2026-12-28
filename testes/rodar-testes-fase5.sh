#!/bin/bash
# Testes da fase 5 SEM IA, num n8n DESCARTÁVEL (servidor ligado, sem portas, sem volume).
# Uso (no WSL, na raiz do repo):  bash testes/rodar-testes-fase5.sh
#
# Roda: T1–T10 (catálogo real, cópia fixa), catálogo fora do ar (fase 6), S0–S12, as ferramentas
# da fase 5 (atualizar_lead, pedir_humano, notificar admin) e cenários pelo WEBHOOK (o mesmo caminho do WhatsApp): pedido direto, silêncio, comandos #bot,
# expiração da trava. Depois conta as chamadas ao modelo (tem que ser 0).
#
# Por que não gasta IA, com certeza:
#  - o descartável NÃO recebe a credencial real do OpenRouter e roda com OPENROUTER_API_KEY vazia.
#    Ele recebe uma credencial FALSA (chave inventada, URL http://127.0.0.1:9, onde nada escuta),
#    só porque o n8n se recusa a publicar um fluxo cuja credencial não existe. Mesmo que algum
#    caminho chamasse o modelo, a requisição nunca sairia do container;
#  - nenhum cenário passa pelo agente (texto vai para comando/silêncio/pedido direto; o resto é áudio).
# Nada vai para o WhatsApp: nenhum workflow tem nó de envio.
# Catálogo SEM internet: o descartável sobe com CATALOGO_URL apontando para um servidor falso
# (testes/servidor-catalogo-falso.js) que roda DENTRO dele e serve testes/fixtures/imoveis-v1.json.
# Banco DESCARTÁVEL (desde a fase 7, etapa 3): um Postgres novo, criado só com sql/*.sql, numa rede Docker
# INTERNA (sem internet) junto com o n8n descartável. O banco real (agente_postgres) não é tocado.
# Envio: ENVIO_LIGADO=false e a Evolution apontada para 127.0.0.1:9 (onde nada escuta), com chave vazia.
# Lead FALSO (5591900000099) e telefones "teste-f5-*". Tudo é removido no fim.
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
S="$REPO/testes"
T=agente_n8n_f5
IMG=$(docker inspect agente_n8n --format '{{.Config.Image}}')
NET=tf_f5_teste; PG=tf_f5_pg; PGPW=$(openssl rand -hex 16)
q() { docker exec $PG psql -U agente -d agente -tAc "$1"; }
docker rm -f $PG >/dev/null 2>&1; docker network rm $NET >/dev/null 2>&1
docker network create --internal $NET >/dev/null
docker run -d --name $PG --network $NET -e POSTGRES_DB=agente -e POSTGRES_USER=agente -e POSTGRES_PASSWORD="$PGPW" \
  -e TZ=America/Belem -v "$REPO/sql":/docker-entrypoint-initdb.d:ro postgres:16-alpine >/dev/null
for i in $(seq 1 60); do docker logs $PG 2>&1 | grep -q "init process complete" && docker exec $PG pg_isready -q -U agente && break; sleep 1; done
# chat_historico é criada pelo nó de memória do n8n (não está no sql/); o teste só conta as linhas.
q "create table if not exists chat_historico (id serial primary key, session_id varchar(255) not null, message jsonb not null)" >/dev/null
echo "banco descartável: $(q "select count(*) from information_schema.tables where table_schema='public'") tabelas (fila_envio: $(q "select to_regclass('fila_envio') is not null"))"
FALHAS=0
ok() { if [ "$2" = "$3" ]; then echo "PASSOU  $1"; else echo "FALHOU  $1  (esperado: $3 | obtido: $2)"; FALHAS=$((FALHAS+1)); fi; }

# Admin na forma canônica (com o 9), sem imprimir o número.
ADM=$(grep -E '^ADMIN_NUMBER=' "$REPO/.env" | cut -d= -f2 | tr -dc '0-9')
if [[ "$ADM" =~ ^55[0-9]{2}[6-9][0-9]{7}$ ]]; then ADM="${ADM:0:4}9${ADM:4}"; fi
ALLOWED=$(grep -E '^ALLOWED_NUMBERS=' "$REPO/.env" | cut -d= -f2-)
L=5591900000099      # lead FALSO: só existe na lista de permitidos DESTE descartável
RUN=$(date +%s)
ADM_EXISTIA=$(q "select count(*) from leads where telefone='$ADM'")
A=$(q "select coalesce(max(id),0) from interacoes")
q "delete from avisos where telefone_lead='$L'" >/dev/null; q "delete from leads where telefone='$L'" >/dev/null

SENHA=$(openssl rand -hex 16)   # senha de teste: a real não entra no descartável
docker rm -f $T >/dev/null 2>&1
docker run -d --name $T --network "$NET" --env-file "$REPO/.env" \
  -e AGENTE_DB_HOST=$PG -e AGENTE_DB_PORT=5432 -e AGENTE_DB_NAME=agente -e AGENTE_DB_USER=agente -e AGENTE_DB_PASSWORD="$PGPW" \
  -e ENVIO_LIGADO=false -e EVOLUTION_API_URL=http://127.0.0.1:9 -e EVOLUTION_API_KEY= \
  -e OPENROUTER_API_KEY= -e ALLOWED_NUMBERS="$ALLOWED,$L" \
  -e CATALOGO_URL=http://127.0.0.1:8099/api/imoveis.json \
  -e WEBHOOK_SENHA="$SENHA" -e N8N_ENCRYPTION_KEY=x$(head -c 18 /dev/urandom | base64 | tr -d '/+=') -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false \
  -e EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL=1 \
  -e GENERIC_TIMEZONE=America/Belem -e TZ=America/Belem "$IMG" >/dev/null
for i in $(seq 1 60); do docker logs $T 2>&1 | grep -q "Editor is now accessible" && break; sleep 2; done; sleep 3
echo "descartável: $(docker inspect $T --format '{{.State.Status}}') | n8n $(docker exec $T n8n --version 2>/dev/null | tail -1) | OpenRouter FALSO (127.0.0.1:9)"

# Credencial do Postgres montada DENTRO do container a partir do .env (nunca impressa)
# + credencial FALSA do OpenRouter (chave inventada, URL sem ninguém escutando).
docker exec $T node -e '
const e=process.env;
require("fs").writeFileSync("/tmp/cred.json",JSON.stringify([
 {id:"TFpgAgente000001",name:"Postgres Agente",type:"postgres",data:{host:e.AGENTE_DB_HOST,database:e.AGENTE_DB_NAME,user:e.AGENTE_DB_USER,password:e.AGENTE_DB_PASSWORD,port:Number(e.AGENTE_DB_PORT),ssl:"disable",allowUnauthorizedCerts:false,sshTunnel:false}},
 {id:"TFwebhookSenha01",name:"Senha do webhook (porteiro)",type:"httpHeaderAuth",data:{name:"x-senha-porteiro",value:e.WEBHOOK_SENHA}},
 {id:"TFevolutionEnv01",name:"Evolution API (envio)",type:"httpHeaderAuth",data:{name:"apikey",value:"chave-falsa-teste-fase5"}},
 {id:"TFopenRouter0001",name:"OpenRouter Agente",type:"openRouterApi",data:{apiKey:"chave-falsa-teste-fase5",url:"http://127.0.0.1:9/v1"}}]),{mode:0o600});'
for i in 1 2 3; do
  R=$(docker exec $T sh -c 'n8n import:credentials --input=/tmp/cred.json 2>&1 | grep -iE "success|error" | tail -1')
  echo "$R" | grep -q "Successfully" && break; sleep 5; done
docker exec $T rm -f /tmp/cred.json
if ! echo "$R" | grep -q "Successfully"; then echo "ABORTANDO: credencial não importou"; docker rm -f $T >/dev/null; exit 1; fi
# Servidor falso do catálogo, só dentro do descartável (127.0.0.1:8099).
docker cp "$S/servidor-catalogo-falso.js" $T:/tmp/srv-catalogo.js >/dev/null
docker cp "$S/fixtures/imoveis-v1.json" $T:/tmp/imoveis-v1.json >/dev/null
docker exec -d $T node /tmp/srv-catalogo.js /tmp/imoveis-v1.json
modo() { docker exec $T sh -c "echo $1 > /tmp/catalogo-modo; echo 0 > /tmp/catalogo-pedidos"; }
modo ok; sleep 1
ok "servidor falso do catálogo responde (versao 1, 12 imóveis)" \
   "$(docker exec $T node -e 'fetch(process.env.CATALOGO_URL).then(r=>r.json()).then(j=>console.log(j.versao+"|"+j.imoveis.length)).catch(e=>console.log("ERRO "+e.message))')" "1|12"
docker exec $T mkdir -p /tmp/wf
for f in enviar-da-fila tool-buscar-imoveis tool-ver-imovel testes-buscar-imoveis testes-catalogo notificar-admin tool-atualizar-lead \
         tool-pedir-humano testes-fase5 agente-terra-firme-v1 porteiro-whatsapp; do
  docker cp "$REPO/n8n/workflows/$f.json" $T:/tmp/wf/$f.json >/dev/null
  docker exec $T sh -c "n8n import:workflow --input=/tmp/wf/$f.json 2>&1 | grep -iE 'success|error' | sed 's/^/  $f: /'"
done
# Publica na ORDEM das dependências (notificar admin antes de atualizar_lead/pedir_humano, e
# estas antes do fluxo principal). Em 01/12/2026 a publicação do "notificar admin" falhou uma vez
# logo após o servidor subir e derrubou as seguintes em cascata. Por isso: até 3 tentativas cada,
# e o teste PARA se alguma não publicar (em vez de rodar 15 minutos de cenários fadados a falhar).
for id in TFenviarDaFila TFtoolBuscarImoveis TFtoolVerImovel TFnotificarAdmin TFtoolAtualizarLead TFtoolPedirHumano TFagenteV1Principal TFporteiroWhatsapp; do
  for tent in 1 2 3; do
    R=$(docker exec $T sh -c "n8n publish:workflow --id=$id 2>&1 | grep -iE 'error|cannot|failed'")
    [ -z "$R" ] && break
    echo "  publicar $id (tentativa $tent): $R"; sleep 10
  done
  if [ -n "$R" ]; then echo "ABORTANDO: $id não publicou no descartável"; docker rm -f $T >/dev/null; exit 1; fi
done
echo "publicado SÓ no descartável; aguardando o servidor aplicar (fila a cada 15 s)..."; sleep 25
ATIVOS=$(docker exec $T sh -c 'n8n list:workflow --active=true 2>/dev/null' | grep -c '^TF')
echo "workflows ativos no descartável: $ATIVOS (esperado 8)"

echo; echo "######## T1–T10 (buscar_imoveis)"
docker exec -e N8N_RUNNERS_BROKER_PORT=5699 $T n8n execute --id TFtestesBuscaImoveis --rawOutput 2>/dev/null > /tmp/f5t.out
docker exec -i $T node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e0=s.lastIndexOf("Error executing workflow");
 const j=JSON.parse(s.slice(s.indexOf("{"),e0>0?e0:undefined));const rd=j.data.resultData.runData;
 if(j.data.resultData.error) console.log("ERRO:", j.data.resultData.error.message);
 const out=(rd["Conferir"]?.[0]?.data?.main?.[0]??[]).map(x=>x.json);
 out.forEach(r=>console.log(r.caso.padEnd(4), r.resultado.padEnd(7), "esperado", r.esperado, "obtido", r.obtido));
 console.log("TOTAL:", out.filter(r=>r.resultado==="PASSOU").length+"/"+out.length, "passaram");});' < /tmp/f5t.out | tee /tmp/f5tt.out
ok "T1–T10 no catálogo real (pelo nó HTTP Request)" "$(grep -o 'TOTAL: [0-9/]*' /tmp/f5tt.out)" "TOTAL: 10/10"

echo; echo "######## Catálogo fora do ar (fase 6): buscar_imoveis e ver_imovel pelo nó HTTP Request"
cat_teste() {  # $1 = modo do servidor falso → "situacao|sem_imovel" (o detalhe vai para a tela)
  modo "$1"
  docker exec -e N8N_RUNNERS_BROKER_PORT=5699 $T n8n execute --id TFtestesCatalogo --rawOutput 2>/dev/null > /tmp/f5cat.out
  docker exec -i $T node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e0=s.lastIndexOf("Error executing workflow");
 let j; try { j=JSON.parse(s.slice(s.indexOf("{"),e0>0?e0:undefined)); } catch(e) { console.log("SAÍDA NÃO-JSON"); return; }
 if(j.data.resultData.error) { console.log("ERRO NA EXECUÇÃO: "+j.data.resultData.error.message); return; }
 const r=j.data.resultData.runData["Conferir"]?.[0]?.data?.main?.[0]?.[0]?.json;
 console.error("   detalhe:", r?.detalhe); console.log(r ? r.situacao+"|"+r.sem_imovel : "SEM SAÍDA");});' < /tmp/f5cat.out
}
for m in fora 500 html v2 lento; do
  ok "modo $m: as duas ferramentas devolvem catalogo_indisponivel, sem imóvel" "$(cat_teste $m)" "indisponivel|indisponivel|true"
  [ "$m" = "500" ] && ok "modo 500: nova tentativa (2 pedidos por ferramenta = 4)" "$(docker exec $T cat /tmp/catalogo-pedidos)" "4"
done
ok "modo ok de novo: as duas ferramentas acham o imóvel" "$(cat_teste ok)" "ok|ok|false"

echo; echo "######## S0–S12 (segurança: param ANTES da IA)"
cd "$REPO" && N8N_CONTAINER=$T PG_CONTAINER=$PG bash testes/rodar-testes-seguranca.sh | tee /tmp/f5s.out
ok "S0–S12 e S8: todos passaram" "$(grep -o 'TOTAL S: [0-9/]*' /tmp/f5s.out | tr '\n' ' ')" "TOTAL S: 13/13 TOTAL S: 13/13 "
ok "S0–S12: 4 linhas novas na deduplicação; S8: nenhuma" "$(grep -oE 'processadas: [0-9]+' /tmp/f5s.out | tr '\n' ' ')" "processadas: 4 processadas: 0 "

echo; echo "######## A1–A12 e P1–P3: ferramentas da fase 5, chamadas direto (sem IA)"
docker exec -e N8N_RUNNERS_BROKER_PORT=5699 $T n8n execute --id TFtestesFase5 --rawOutput 2>/dev/null > /tmp/f5a.out
TF5=$(docker exec -i $T node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e0=s.lastIndexOf("Error executing workflow");
 let j; try { j=JSON.parse(s.slice(s.indexOf("{"),e0>0?e0:undefined)); } catch(e) { console.error("SAÍDA NÃO-JSON:\n"+s.slice(0,2000)); console.log("ERRO"); return; }
 const rd=j.data.resultData.runData;
 if(j.data.resultData.error) console.error("ERRO NA EXECUÇÃO:", j.data.resultData.error.node?.name, "→", j.data.resultData.error.message);
 const out=(rd["Conferir"]?.[0]?.data?.main?.[0]??[]).map(x=>x.json);
 out.forEach(r=>console.error(r.caso.padEnd(4), r.resultado.padEnd(7), r.descricao, r.resultado==="FALHOU" ? "| esperado "+r.esperado+" obtido "+r.obtido : ""));
 console.error("TOTAL:", out.filter(r=>r.resultado==="PASSOU").length+"/"+out.length, "passaram");
 console.log(out[0]?.telefone ?? "ERRO");});' < /tmp/f5a.out)
echo "telefone de teste: $TF5"
echo "-- estado final no banco (lead de teste depois de A1–A12 e P1–P3):"
ok "dados juntados sem apagar nada (merge)" \
   "$(q "select finalidade||'|'||tipo_imovel||'|'||regiao||'|'||valor_max::int||'|'||financiamento||'|'||prazo||'|'||array_to_string(imoveis_interesse,',')||'|'||quer_alerta from leads where telefone='$TF5'")" \
   "compra|casa|Bragança, Centro|200000|mcmv|ate_3_meses|FAKE-0001|true"
ok "qualificado_em preenchido e status = em_atendimento_humano (trava ligada pelo P2)" \
   "$(q "select (qualificado_em is not null)||'|'||status||'|'||humano_ativo||'|'||humano_motivo from leads where telefone='$TF5'")" \
   "true|em_atendimento_humano|true|visita"
ok "trava expira em ~24h (HANDOFF_EXPIRA_HORAS)" \
   "$(q "select humano_ate between now() + interval '23 hours' and now() + interval '25 hours' from leads where telefone='$TF5'")" "t"
ok "avisos: 1 qualificado, 1 alerta, 2 humano (A10 e A12 não repetiram; P3 mudou o pedido e passou)" \
   "$(q "select string_agg(tipo||':'||status, ',' order by id) from avisos where telefone_lead='$TF5'")" \
   "lead_qualificado:simulado,quer_alerta:simulado,pedido_humano:simulado,pedido_humano:simulado"
ok "P3: os 2 avisos de pedido humano têm chaves diferentes e o 2º traz o resumo novo" \
   "$(q "select (count(distinct chave_unica)=2 and bool_or(texto like '%domingo à tarde%'))::text from avisos where telefone_lead='$TF5' and tipo='pedido_humano'")" "true"
echo "-- texto do aviso de pedido humano (como vai chegar no seu WhatsApp na fase 7):"
q "select texto from avisos where telefone_lead='$TF5' and tipo='pedido_humano' order by id limit 1" | sed 's/^/   /'

echo; echo "######## Cenários pelo WEBHOOK (caminho do WhatsApp, sem envio e sem IA)"
W=$(docker exec $T node -e 'fetch("http://localhost:5678/webhook/terra-firme-whatsapp",{method:"POST",headers:{"content-type":"application/json","x-senha-porteiro":process.env.WEBHOOK_SENHA},body:"{}"}).then(r=>console.log(r.status))')
echo "webhook registrado no descartável: HTTP $W"

echo "-- PORTEIRO: senha, filtro e rastro (fase 7, etapa 2)"
docker cp $S/rastro.js $T:/tmp/rastro.js >/dev/null
execs() { docker exec $T node /tmp/rastro.js execs "$1"; }            # execuções guardadas do workflow
banco() { q "select (select count(*) from leads)||'/'||(select count(*) from interacoes)||'/'||(select count(*) from avisos)||'/'||(select count(*) from mensagens_processadas)||'/'||(select count(*) from chat_historico)"; }
bate() {  # $1 senha (ou SEM), $2 telefone, $3 marca no texto, $4 instância, $5 idade em s → código HTTP
  docker exec -e SN="$1" -e TEL="$2" -e MARCA="$3" -e INST="$4" -e IDADE="$5" $T node -e '
const e=process.env,h={"content-type":"application/json"}; if(e.SN!=="SEM") h["x-senha-porteiro"]=e.SN==="CERTA"?e.WEBHOOK_SENHA:e.SN;
fetch("http://localhost:5678/webhook/terra-firme-whatsapp",{method:"POST",headers:h,body:JSON.stringify({event:"messages.upsert",instance:e.INST,apikey:"TOKENFALSO"+e.MARCA,
 data:{key:{remoteJid:e.TEL+"@s.whatsapp.net",fromMe:false,id:"TESTE-"+e.MARCA},pushName:"Nome"+e.MARCA,message:{conversation:"Quero falar com um atendente "+e.MARCA},messageType:"conversation",messageTimestamp:Math.floor(Date.now()/1000)-Number(e.IDADE)}})}).then(r=>console.log(r.status));'; }
INST=$(grep -E '^EVOLUTION_INSTANCE=' "$REPO/.env" | cut -d= -f2- | tr -d '\r"')
EST=5511900000001; M=ZQX$RUN
BD0=$(banco); echo "banco antes: $BD0"; EP0=$(execs TFagenteV1Principal)
ok "sem senha: recusada" "$(bate SEM $L ${M}A "$INST" 0)" "403"
ok "senha errada: recusada (mesmo de número liberado)" "$(bate errada $L ${M}B "$INST" 0)" "403"
ok "número NÃO liberado, senha certa: recebida e descartada" "$(bate CERTA $EST ${M}C "$INST" 0)" "200"
ok "outra instância: recebida e descartada" "$(bate CERTA $L ${M}D outra 0)" "200"
ok "mensagem de 1 hora atrás: recebida e descartada" "$(bate CERTA $L ${M}E "$INST" 3600)" "200"
sleep 8
ok "porteiro: nenhuma execução visível na tela" "$(docker exec $T node /tmp/rastro.js visiveis TFporteiroWhatsapp)" "0"
for i in $(seq 1 26); do [ "$(execs TFporteiroWhatsapp)" = "0" ] && break; sleep 5; done
ok "porteiro: linhas apagadas do banco do n8n em até 2 min" "$(execs TFporteiroWhatsapp)" "0"
ok "o principal não foi chamado" "$(execs TFagenteV1Principal)" "$EP0"
ok "banco do agente igual (leads/interações/avisos/deduplicação/memória)" "$(banco)" "$BD0"
for x in A:sem_senha B:senha_errada C:nao_liberado D:outra_instancia E:antiga; do
  ok "rastro de ${x#*:} nas tabelas e no log do n8n" "$(docker exec $T node /tmp/rastro.js procura "${M}${x%%:*}")|$(docker logs $T 2>&1 | grep -c "${M}${x%%:*}")" "0|0"
done
ok "número liberado, senha certa: aceita" "$(bate CERTA $L ${M}F "$INST" 0)" "200"
sleep 10
ok "número liberado chegou ao principal (1 execução guardada a mais)" "$(execs TFagenteV1Principal)" "$((EP0+1))"
ok "e continua sem execução visível no porteiro" "$(docker exec $T node /tmp/rastro.js visiveis TFporteiroWhatsapp)" "0"
ok "a execução do principal tem o texto, mas não o token nem a senha" "$(docker exec $T node /tmp/rastro.js conteudo "${M}F")" "texto=true token=false senha=false"
q "delete from avisos where telefone_lead='$L'" >/dev/null
q "delete from leads where telefone='$L'" >/dev/null
N=0
envia() {  # $1 telefone, $2 texto ("" = áudio)
  N=$((N+1))
  docker exec -e TEL="$1" -e TXT="$2" -e MID="TESTE-F5-$RUN-$N" $T node -e '
const e=process.env; const audio=!e.TXT;
const data={key:{remoteJid:e.TEL+"@s.whatsapp.net",fromMe:false,id:e.MID},pushName:"Lead Teste",
 message: audio?{audioMessage:{seconds:3}}:{conversation:e.TXT}, messageType: audio?"audioMessage":"conversation",
 messageTimestamp:Math.floor(Date.now()/1000)};
fetch("http://localhost:5678/webhook/terra-firme-whatsapp",{method:"POST",headers:{"content-type":"application/json","x-senha-porteiro":process.env.WEBHOOK_SENHA},
 body:JSON.stringify({event:"messages.upsert",instance:e.EVOLUTION_INSTANCE,data})}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1));'
}
conta() { q "select count(*) from interacoes where telefone='$1' and id > $A"; }
manda() {  # manda e espera a interação ser registrada
  local antes; antes=$(conta "$1"); envia "$1" "$2"
  for i in $(seq 1 30); do [ "$(conta "$1")" -gt "$antes" ] && return 0; sleep 1; done
  echo "  (sem registro em 30 s)"; return 1; }
ultima() { q "select $2 from interacoes where telefone='$1' and id > $A order by id desc limit 1"; }
lead() { q "select $1 from leads where telefone='$L'"; }
avisos() { q "select count(*) from avisos where telefone_lead='$L' and tipo='$1'"; }

echo "-- R1: lead novo manda áudio"
manda $L ""
ok "R1 lead criado (status novo, nome do WhatsApp)" "$(lead "status||'|'||nome")" "novo|Lead Teste"
ok "R1 resposta fixa de 'só texto', sem IA" "$(ultima $L "(resposta like 'Por enquanto%')::text||'|'||coalesce(array_to_string(tools_usadas,','),'')")" "true|"
echo "-- H1: \"Quero falar com um atendente\" (pedido explícito, sem IA)"
manda $L "Quero falar com um atendente"
ok "H1 resposta fixa + ferramenta pedir_humano_direto" "$(ultima $L "(resposta like 'Claro! Um corretor%')::text||'|'||array_to_string(tools_usadas,',')")" "true|pedir_humano_direto"
ok "H1 trava ligada (motivo pedido_atendente)" "$(lead "humano_ativo||'|'||humano_motivo||'|'||status")" "true|pedido_atendente|em_atendimento_humano"
ok "H1 1 aviso de pedido humano" "$(avisos pedido_humano)" "1"
echo "-- H2: mensagem com a trava ligada"
manda $L "Oi, alguém aí?"
ok "H2 silêncio (resposta vazia)" "$(ultima $L "coalesce(resposta,'NULL')||'|'||array_to_string(tools_usadas,',')")" "NULL|silencio_humano"
echo "-- C0: o LEAD manda \"#bot on\" (não é admin)"
manda $L "#bot on"
ok "C0 não vira comando: continua em silêncio e travado" "$(ultima $L "array_to_string(tools_usadas,',')")|$(lead humano_ativo::text)" "silencio_humano|true"
echo "-- C1: admin \"#status <lead>\""
manda $ADM "#status $L"
ok "C1 status mostra a pausa" "$(ultima $ADM "(resposta like '%Situação: pausado%')::text||'|'||array_to_string(tools_usadas,',')")" "true|comando"
echo "-- C2: admin \"#bot on <lead>\""
manda $ADM "#bot on $L"
ok "C2 trava desligada, status recalculado" "$(lead "humano_ativo||'|'||status")" "false|novo"
ok "C2 confirmação" "$(ultima $ADM "(resposta like '%reativado%')::text")" "true"
echo "-- C3: admin \"#bot off (91) 90000-0099\" (número com máscara)"
manda $ADM "#bot off (91) 90000-0099"
ok "C3 trava manual ligada, sem aviso novo" "$(lead "humano_ativo||'|'||humano_motivo")|$(q "select count(*) from avisos where telefone_lead='$L'")" "true|manual|1"
echo "-- C4: admin \"#bot xyz\""
manda $ADM "#bot xyz"
ok "C4 ajuda dos comandos" "$(ultima $ADM "(resposta like 'Comandos:%')::text")" "true"
echo "-- H3: trava vencida (humano_ate no passado) e o lead manda áudio"
q "update leads set humano_ate = now() - interval '1 minute' where telefone='$L'" >/dev/null
manda $L ""
ok "H3 trava solta e mensagem respondida" "$(lead humano_ativo::text)|$(ultima $L "(resposta like 'Por enquanto%')::text")" "false|true"
ok "H3 1 aviso 'bot voltou'" "$(avisos handoff_expirou)" "1"
echo "-- H4: outra mensagem depois (não repete o aviso)"
manda $L ""
ok "H4 continua 1 aviso 'bot voltou'" "$(avisos handoff_expirou)" "1"
echo "-- texto do aviso 'bot voltou':"
q "select texto from avisos where telefone_lead='$L' and tipo='handoff_expirou'" | sed 's/^/   /'

echo; echo "######## Fila de envio (ENVIO_LIGADO=false neste teste)"
ok "respostas e avisos do WhatsApp entraram na fila e TODOS ficaram bloqueados (envio_desligado)" \
   "$(q "select (count(*) > 0)::text||'|'||string_agg(distinct status||':'||motivo, ' ')||'|'||count(*) filter (where origem='aviso') from fila_envio")" \
   "true|bloqueado:envio_desligado|3"
ok "nada do chat de teste (teste-f5-*) entrou na fila; os avisos dele ficaram simulados" \
   "$(q "select count(*) from fila_envio where destino like 'teste-%'")|$(q "select string_agg(distinct status, ',') from avisos where telefone_lead='$TF5'")" "0|simulado"

echo; echo "######## Chamadas ao modelo (contadas nas execuções do descartável)"
docker cp $S/contar-chamadas-llm.js $T:/tmp/cc.js >/dev/null
docker exec $T node /tmp/cc.js | tee /tmp/f5c.out | grep -vE "^execução .*principal 0x \| reserva 0x$"
ok "nenhuma execução do fluxo terminou com erro" "$(grep -c '(error)' /tmp/f5c.out)" "0"
ok "0 chamadas ao OpenRouter" "$(grep -oE 'neste teste: [0-9]+' /tmp/f5c.out)" "neste teste: 0"

# ---- limpeza: tudo o que este teste criou
q "delete from avisos where telefone_lead in ('$L','$TF5')" >/dev/null
q "delete from leads where telefone in ('$L','$TF5')" >/dev/null
q "delete from interacoes where id > $A and telefone in ('$L','$ADM')" >/dev/null
[ "$ADM_EXISTIA" = "0" ] && q "delete from leads where telefone='$ADM'" >/dev/null
q "delete from mensagens_processadas where message_id like 'TESTE-%'" >/dev/null
docker rm -f $T $PG >/dev/null && docker network rm $NET >/dev/null && echo; echo "limpo: n8n, banco e rede descartáveis removidos"
rm -f /tmp/f5t.out /tmp/f5tt.out /tmp/f5cat.out /tmp/f5a.out /tmp/f5c.out
echo; [ $FALHAS -eq 0 ] && echo "RESULTADO: todas as checagens de banco/webhook passaram" || echo "RESULTADO: $FALHAS checagem(ns) FALHARAM"
exit $FALHAS
