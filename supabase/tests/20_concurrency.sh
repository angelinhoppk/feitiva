#!/usr/bin/env bash
# Concorrência real (processos psql paralelos). Exige 10_rules.sql aplicado antes (cria o admin de teste).
set -euo pipefail
P="psql -X -q -At -U postgres -d postgres"
ADMIN=00000000-0000-0000-0000-0000000000a1
req() { # $1 nome, $2 telefone, $3 data, $4 chave
  $P -c "set role anon; select public.request_order('{\"idempotencyKey\":\"$4\",\"trackingSecret\":\"${5:-segredo_${4//-/}}\",\"name\":\"$1\",\"phone\":\"$2\",\"date\":\"$3\",\"fulfillment\":\"retirada\",\"items\":[{\"slug\":\"framboesa-real\",\"qty\":1}]}')->>'code'"
}
D=$($P -c "update capacity_days set capacity_units = 1, used_units = 0 where day = (select min(day) from capacity_days where day >= current_date + 5 and capacity_units > 0 and not exists (select 1 from orders where event_date = day)) returning day")

# 1) 8 pedidos públicos simultâneos (telefones diferentes) não consomem a agenda
for i in $(seq 1 8); do ( req "Concorrente $i" "1197777000$i" "$D" "$(cat /proc/sys/kernel/random/uuid)" >/dev/null 2>&1 && echo ok || echo recusado ) & done > /tmp/mr-c1.txt; wait
OK=$(grep -c '^ok' /tmp/mr-c1.txt || true); USED=$($P -c "select used_units from capacity_days where day = '$D'")
[ "$OK" = 8 ] && [ "$USED" = 0 ] && echo "ok - 8 pedidos públicos simultâneos não reservam capacidade (used=0)" || { echo "FALHOU c1 ok=$OK used=$USED"; exit 1; }

# 2) 8 confirmações simultâneas disputando 1 vaga: só 1 confirma
$P -c "set role authenticated; select set_config('request.jwt.claim.sub','$ADMIN',false); select count(public.admin_quote_order(id, 8990)) from orders where event_date = '$D'" >/dev/null
for id in $($P -c "select id from orders where event_date = '$D'"); do
  ( $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$ADMIN',false); select public.admin_set_order_status('$id','confirmado')" >/dev/null 2>&1 && echo ok || echo recusado ) &
done > /tmp/mr-c2.txt; wait
OK=$(grep -c '^ok' /tmp/mr-c2.txt || true); USED=$($P -c "select used_units from capacity_days where day = '$D'")
N=$($P -c "select count(*) from orders where event_date = '$D' and status = 'confirmado' and capacity_reserved")
[ "$OK" = 1 ] && [ "$USED" = 1 ] && [ "$N" = 1 ] && echo "ok - 8 confirmações simultâneas, 1 vaga: só 1 confirmou (used=1)" || { echo "FALHOU c2 ok=$OK used=$USED n=$N"; exit 1; }

# 3) cancelamento repetido em paralelo devolve a vaga uma única vez
ID=$($P -c "select id from orders where event_date = '$D' and status = 'confirmado'")
for i in 1 2 3 4; do ( $P -c "set role authenticated; select set_config('request.jwt.claim.sub','$ADMIN',false); select public.admin_set_order_status('$ID','cancelado')" >/dev/null 2>&1 && echo ok || echo recusado ) & done > /tmp/mr-c3.txt; wait
OK=$(grep -c '^ok' /tmp/mr-c3.txt || true); USED=$($P -c "select used_units from capacity_days where day = '$D'")
[ "$OK" = 1 ] && [ "$USED" = 0 ] && echo "ok - 4 cancelamentos simultâneos: devolução idempotente (used=0)" || { echo "FALHOU c3 ok=$OK used=$USED"; exit 1; }

# 4) mesmo telefone, 8 pedidos simultâneos: limite diário (3) respeitado
D2=$($P -c "select min(day) from capacity_days where day >= current_date + 6 and capacity_units > 0")
for i in $(seq 1 8); do ( req "Mesmo Telefone" "(11) 96666-5555" "$D2" "$(cat /proc/sys/kernel/random/uuid)" >/dev/null 2>&1 && echo ok || echo recusado ) & done > /tmp/mr-c4.txt; wait
OK=$(grep -c '^ok' /tmp/mr-c4.txt || true)
FLAG=$($P -c "select count(*) from orders o join customers c on c.id=o.customer_id where c.phone='11966665555' and o.review_reason is not null")
[ "$OK" = 8 ] && [ "$FLAG" = 5 ] && echo "ok - mesmo telefone em paralelo: 8 aceitos, 5 marcados para revisão (contagem atômica)" || { echo "FALHOU c4 ok=$OK flag=$FLAG"; exit 1; }

# 5) mesma idempotencyKey em paralelo: 1 encomenda
K=$(cat /proc/sys/kernel/random/uuid)
for i in $(seq 1 6); do ( req "Duplo Clique" "11955554444" "$D2" "$K" 2>/dev/null ) & done > /tmp/mr-c5.txt; wait
CODES=$(sort -u /tmp/mr-c5.txt | grep -c . || true); N=$($P -c "select count(*) from orders where idempotency_key = '$K'")
[ "$CODES" = 1 ] && [ "$N" = 1 ] && echo "ok - mesma chave em 6 envios simultâneos: 1 encomenda, mesmo código" || { echo "FALHOU c5 codes=$CODES n=$N"; exit 1; }

# 6) mesma chave em paralelo com conteúdos diferentes: só 1 grava, os outros são recusados
K=$(cat /proc/sys/kernel/random/uuid)
for i in $(seq 1 6); do ( req "Conteudo $i" "1194444000$i" "$D2" "$K" >/dev/null 2>&1 && echo ok || echo recusado ) & done > /tmp/mr-c6.txt; wait
OK=$(grep -c '^ok' /tmp/mr-c6.txt || true); N=$($P -c "select count(*) from orders where idempotency_key = '$K'")
[ "$OK" = 1 ] && [ "$N" = 1 ] && echo "ok - mesma chave com 6 conteúdos diferentes em paralelo: 1 aceito, 5 recusados" || { echo "FALHOU c6 ok=$OK n=$N"; exit 1; }
