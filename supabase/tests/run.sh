#!/usr/bin/env bash
# Sobe um Postgres 16 descartável em /tmp, aplica shim + migrations + seed + testes.
set -euo pipefail
shopt -s nullglob
cd "$(dirname "$0")/../.."
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
D=$(mktemp -d /tmp/mr-pg.XXXX); PORT=${PORT:-55432}
"$PGBIN/initdb" -D "$D" -U postgres -A trust >/dev/null
"$PGBIN/pg_ctl" -D "$D" -o "-p $PORT -k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
trap '"$PGBIN/pg_ctl" -D "$D" -m immediate stop >/dev/null; rm -rf "$D"' EXIT
P="psql -X -q -v ON_ERROR_STOP=1 -h $D -p $PORT -U postgres -d postgres"
$P -f supabase/tests/00_local_auth_shim.sql
for f in supabase/migrations/*.sql; do $P -f "$f"; done
$P -f supabase/seed.sql
# suítes antigas exercitam regras de pedido, não limites por IP: limites folgados (a 90_* testa os reais)
$P -c "update abuse_private.settings set order_per_hour=10000, order_per_day=100000, status_per_10min=100000, dates_per_10min=100000, catalog_per_10min=100000"
for t in 10_rules 40_p0_regression 50_tracking_secret 60_manual_orders 70_inventory 80_finance 90_r3_public_intake 91_r3_finance 92_r3_inventory 93_r3_costs_sales 94_r3_privacy 95_r3_gateway 96_r3_admin_mfa; do
  $P -o /dev/null -f supabase/tests/$t.sql 2>&1 | sed "s/^psql:[^ ]* NOTICE:  //"
done
PGOPTIONS="-c mr.cases=$(node tests/parity-cases.mjs)" $P -o /dev/null -f supabase/tests/30_parity.sql 2>&1 | sed "s/^psql:[^ ]* NOTICE:  //"
PGHOST=$D PGPORT=$PORT bash supabase/tests/20_concurrency.sh
