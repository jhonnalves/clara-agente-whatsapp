#!/bin/bash
# Rodar DENTRO DO WSL, na raiz do repo:  bash testes/rodar-testes-isolados.sh
# Sobe um n8n temporário (mesma imagem do agente_n8n), importa os 3 workflows, publica a
# ferramenta SÓ LÁ DENTRO, roda T1–T10 e S0–S9 com a ferramenta e apaga o container.
# Grava linhas TESTE-* em mensagens_processadas (apague depois, se quiser).
# n8n DESCARTÁVEL: banco vazio próprio (sem volume), chave aleatória, sem porta publicada.
# Só a ferramenta fake é publicada AQUI DENTRO, para a CLI conseguir chamá-la.
echo "Script antigo (fase 4), substituído: use  bash testes/rodar-testes-fase5.sh"; exit 1   # fase 7: a entrada mudou para o porteiro
set -u
echo "imagem do descartável: $(docker inspect agente_n8n --format "{{.Config.Image}}" | cut -d@ -f1)"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
T=agente_n8n_teste
NET=$(docker inspect agente_n8n --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')
docker rm -f $T >/dev/null 2>&1
docker run -d --name $T --network "$NET" --env-file $REPO/.env \
  -e N8N_ENCRYPTION_KEY=$(head -c 24 /dev/urandom | base64) -e N8N_BLOCK_ENV_ACCESS_IN_NODE=false \
  -e GENERIC_TIMEZONE=America/Belem -e TZ=America/Belem \
  "$(docker inspect agente_n8n --format "{{.Config.Image}}")" >/dev/null && echo "container $T no ar (rede $NET, sem portas, sem volume)"
# Na 2.49.x a publicação é aplicada pelo n8n RODANDO (fila/outbox), então o descartável sobe o servidor.
for i in $(seq 1 60); do docker exec $T node -e 'fetch("http://localhost:5678/healthz").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' 2>/dev/null && break; sleep 2; done
echo "servidor do descartável: $(docker exec $T node -e 'fetch("http://localhost:5678/healthz").then(r=>r.text()).then(console.log)')"
sleep 3; docker inspect $T --format "após healthz: {{.State.Status}} exit={{.State.ExitCode}}"
if [ "$(docker inspect $T --format {{.State.Running}})" != "true" ]; then echo "--- log do descartável"; docker logs $T 2>&1 | grep -v -i migration | tail -30; docker rm -f $T >/dev/null; exit 1; fi
docker exec $T node -e '
const e=process.env;
require("fs").writeFileSync("/tmp/cred.json",JSON.stringify([{id:"TFpgAgente000001",name:"Postgres Agente",type:"postgres",
 data:{host:e.AGENTE_DB_HOST,database:e.AGENTE_DB_NAME,user:e.AGENTE_DB_USER,password:e.AGENTE_DB_PASSWORD,
 port:Number(e.AGENTE_DB_PORT),ssl:"disable",allowUnauthorizedCerts:false,sshTunnel:false}}]),{mode:0o600});'
docker exec $T sh -c 'n8n import:credentials --input=/tmp/cred.json 2>&1 | grep -iE "success|error"; rm -f /tmp/cred.json'
docker exec $T mkdir -p /tmp/wf
for f in tool-buscar-imoveis testes-buscar-imoveis agente-terra-firme-v1; do
  docker cp "$REPO/n8n/workflows/$f.json" $T:/tmp/wf/$f.json >/dev/null
  docker exec $T sh -c "n8n import:workflow --input=/tmp/wf/$f.json 2>&1 | grep -iE 'success|error'"
done
docker exec $T sh -c 'n8n publish:workflow --id=TFtoolBuscarImoveis 2>&1 | grep -i publishing'
for i in $(seq 1 12); do
  if docker logs $T 2>&1 | grep -qiE "TFtoolBuscarImoveis|publication|published|Activated workflow"; then break; fi; sleep 5; done
sleep 5
echo "log do servidor sobre a publicação:"; docker logs $T 2>&1 | grep -iE "publish|activat" | tail -5

echo; echo "######## T1–T10 (ferramenta chamada pelo nó v1.3, modo 'once')"
docker exec -e N8N_RUNNERS_BROKER_PORT=5699 $T n8n execute --id TFtestesBuscaImoveis --rawOutput 2>/dev/null > /tmp/t.out
docker exec -i $T node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
 const e0=s.lastIndexOf("Error executing workflow");const j=JSON.parse(s.slice(s.indexOf("{"),e0>0?e0:undefined));
 const rd=j.data.resultData.runData;
 const sub=rd["Chamar buscar_imoveis"][0];
 console.log("execuções do sub-workflow:", JSON.stringify(sub.metadata ?? {}));
 const out=rd["Conferir"][0].data.main[0].map(x=>x.json);
 out.forEach(r=>console.log(r.caso.padEnd(4), r.resultado.padEnd(7), "esperado", r.esperado, "obtido", r.obtido));
 console.log("TOTAL:", out.filter(r=>r.resultado==="PASSOU").length+"/"+out.length, "passaram");
});' < /tmp/t.out

echo; echo "######## S0–S9 (mesmo script de antes, apontado para o container descartável)"
cd $REPO && N8N_CONTAINER=$T bash testes/rodar-testes-seguranca.sh
echo; echo "######## saída da ferramenta no fluxo principal (rodada 1)"
docker exec -e N8N_RUNNERS_BROKER_PORT=5699 $T n8n execute --id TFagenteV1Principal --rawOutput 2>/dev/null > /tmp/m.out
docker exec -i $T node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
 const e0=s.lastIndexOf("Error executing workflow");const j=JSON.parse(s.slice(s.indexOf("{"),e0>0?e0:undefined));
 const rd=j.data.resultData.runData; const n=rd["Ferramenta fake: buscar_imoveis"];
 if(!n){console.log("ferramenta não rodou (todas duplicadas?)", j.data.resultData.error?.message??"");return;}
 console.log("metadata:", JSON.stringify(n[0].metadata??{}), "| erro:", n[0].error?.message??"nenhum");
 (n[0].data?.main?.[0]??[]).forEach((x,i)=>console.log(" item",i,"→",x.json.total_encontrado,"imóveis:",(x.json.resultados??[]).map(r=>r.codigo).join(",")));
});' < /tmp/m.out
docker rm -f $T >/dev/null && echo; echo "container descartável removido"; rm -f /tmp/t.out /tmp/m.out
