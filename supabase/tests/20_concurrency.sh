#!/usr/bin/env bash
# 8 pedidos simultâneos disputando um dia com capacidade para só 1.
set -euo pipefail
P="psql -X -q -At -U postgres -d postgres"
D=$($P -c "update capacity_days set capacity_units = 1, used_units = 0 where day = (select min(day) from capacity_days where day >= current_date + 5 and capacity_units > 0) returning day")
for i in $(seq 1 8); do
  ( $P -c "set role anon; select public.request_order('{\"name\":\"Concorrente $i\",\"phone\":\"1197777000$i\",\"date\":\"$D\",\"fulfillment\":\"retirada\",\"items\":[{\"slug\":\"framboesa-real\",\"qty\":1}]}')" >/dev/null 2>&1 && echo ok || echo recusado ) &
done > /tmp/mr-conc.txt; wait
OK=$(grep -c '^ok' /tmp/mr-conc.txt || true)
USED=$($P -c "select used_units from capacity_days where day = '$D'")
N=$($P -c "select count(*) from orders where event_date = '$D' and status <> 'cancelado'")
echo "concorrência: $OK aceito(s), used_units=$USED, pedidos=$N"
[ "$OK" = 1 ] && [ "$USED" = 1 ] && [ "$N" = 1 ] && echo "ok - só 1 de 8 pedidos simultâneos levou a última vaga"
