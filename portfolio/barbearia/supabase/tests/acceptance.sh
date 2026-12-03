#!/usr/bin/env bash
# Acceptance tests (brief §9) against a real PostgreSQL with independent connections.
# Usage: PGHOST=/tmp/pgbb PGPORT=5499 ./acceptance.sh
set -u
cd "$(dirname "$0")/.."
export PGUSER=${PGUSER:-postgres} PGDATABASE=bbtest
P="psql -X -v ON_ERROR_STOP=1 -qtA"
pass=0; fail=0
ok(){ if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1 — expected [$3] got [$2]"; fi; }

psql -X -q -d postgres -c "DROP DATABASE IF EXISTS bbtest" -c "CREATE DATABASE bbtest" >/dev/null
$P -f tests/00_local_supabase_stub.sql >/dev/null && $P -f migrations/*_barbearia.sql >/dev/null && $P -f seed_demo.sql >/dev/null || { echo "setup failed"; exit 1; }

SHOP=00000000-0000-4000-8000-000000000001
OWNER=00000000-0000-4000-8000-0000000000a0; JOAO=00000000-0000-4000-8000-0000000000a1
RAFA=00000000-0000-4000-8000-0000000000a2; DIEGO=00000000-0000-4000-8000-0000000000a3
CORTE=00000000-0000-4000-8000-0000000000c1
U_OWNER=10000000-0000-4000-8000-000000000000; U_JOAO=10000000-0000-4000-8000-000000000001; U_RAFA=10000000-0000-4000-8000-000000000002
$P -c "INSERT INTO auth.users(id) VALUES ('$U_OWNER'),('$U_JOAO'),('$U_RAFA');
 INSERT INTO bb_staff_logins(user_id, staff_id, shop_id) VALUES ('$U_OWNER','$OWNER','$SHOP'),('$U_JOAO','$JOAO','$SHOP'),('$U_RAFA','$RAFA','$SHOP');"
OFF(){ $P -c "SELECT id FROM bb_offerings WHERE barber_id='$1' AND service_id='$CORTE'"; }
O_RAFA=$(OFF $RAFA); O_JOAO=$(OFF $JOAO); O_DIEGO=$(OFF $DIEGO)
# next Tuesday (weekday 2), local date in São Paulo
TUE=$($P -c "SELECT d::date FROM generate_series((now() AT TIME ZONE 'America/Sao_Paulo')::date + 1, (now() AT TIME ZONE 'America/Sao_Paulo')::date + 8, '1 day') d WHERE extract(dow FROM d)=2 LIMIT 1")
TUE2=$($P -c "SELECT '$TUE'::date + 7"); WED=$($P -c "SELECT '$TUE'::date + 1")
T(){ echo "$1 $2:00 America/Sao_Paulo"; }   # local wall time → timestamptz literal

anon(){ $P -c "SET ROLE anon; $1"; }
as(){ $P -c "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$1',false); $2" | tail -n +2; }
req(){ # offering start name phone price dur key token
  anon "SELECT bb_request_booking('navalha','$1','$2','$3','$4',$5,$6,'$7','$8')"; }
tok(){ printf 'tok%040d' "$1"; }
st(){ echo "$1" | grep -o '"status": "[a-z_]*"' | head -1 | cut -d'"' -f4; }
uuid(){ cat /proc/sys/kernel/random/uuid; }

# Run N commands at the same instant on independent connections.
race(){
  psql -X -qtA -c "SELECT pg_advisory_lock(777); SELECT pg_sleep(1.5); SELECT pg_advisory_unlock(777);" >/dev/null &
  local ctl=$!; sleep 0.3; local i=0; rm -f /tmp/bbrace.*
  for cmd in "$@"; do
    ( psql -X -qtA -c "SELECT pg_advisory_lock_shared(777); SELECT pg_advisory_unlock_shared(777); $cmd" 2>&1 | tail -1 > /tmp/bbrace.$i ) & i=$((i+1))
  done
  wait
}
R(){ echo "SET ROLE anon; SELECT bb_request_booking('navalha','$1','$(T $TUE $2)','$3','$4',$5,$6,'$(uuid)','$(tok $7)');"; }

echo "== Availability rules =="
SL=$(anon "SELECT string_agg(to_char(start_at AT TIME ZONE 'America/Sao_Paulo','HH24:MI'),',') FROM bb_available_slots('navalha','$CORTE','$TUE','$RAFA')")
ok "45 min: 11:45 offered" "$(echo ",$SL," | grep -c ',11:45,')" 1
ok "45 min: 12:00 not offered" "$(echo ",$SL," | grep -c ',12:00,')" 0
ok "45 min: nothing in the break" "$(echo ",$SL," | grep -cE ',1(2:[3-5]|3:|4:)')" 0
ok "45 min: 15:00 offered" "$(echo ",$SL," | grep -c ',15:00,')" 1
ok "direct write at 12:00 rejected" "$(st "$(req $O_RAFA "$(T $TUE 12:00)" Ana 11999990001 6000 45 $(uuid) $(tok 1))")" slot_unavailable
ok "direct write off-grid 11:10 rejected" "$(st "$(req $O_RAFA "$(T $TUE 11:10)" Ana 11999990001 6000 45 $(uuid) $(tok 2))")" slot_unavailable

as $U_RAFA "SELECT bb_save_date('$RAFA','$TUE','[{\"start\":\"16:00\",\"end\":\"18:00\"}]')" >/dev/null
ok "one-day edit changes that date" "$(anon "SELECT min(to_char(start_at AT TIME ZONE 'America/Sao_Paulo','HH24:MI')) FROM bb_available_slots('navalha','$CORTE','$TUE','$RAFA')")" 16:00
ok "recurring schedule returns next week" "$(anon "SELECT min(to_char(start_at AT TIME ZONE 'America/Sao_Paulo','HH24:MI')) FROM bb_available_slots('navalha','$CORTE','$TUE2','$RAFA')")" 11:00
as $U_RAFA "SELECT bb_save_date('$RAFA','$TUE',NULL)" >/dev/null
ok "period validation: overlap rejected" "$(st "$(as $U_RAFA "SELECT bb_save_weekly('$RAFA',3,'[{\"start\":\"11:00\",\"end\":\"13:00\"},{\"start\":\"12:00\",\"end\":\"14:00\"}]')")")" invalid
ok "period validation: reversed rejected" "$(st "$(as $U_RAFA "SELECT bb_save_weekly('$RAFA',3,'[{\"start\":\"13:00\",\"end\":\"11:00\"}]')")")" invalid
as $U_RAFA "SELECT bb_save_weekly('$RAFA',3,'[{\"start\":\"15:00\",\"end\":\"19:00\"},{\"start\":\"11:00\",\"end\":\"12:30\"},{\"start\":\"12:30\",\"end\":\"13:00\"}]')" >/dev/null
ok "adjacent periods merged" "$($P -c "SELECT string_agg(bb_hhmm(start_min)||'-'||bb_hhmm(end_min),',' ORDER BY start_min) FROM bb_weekly_periods WHERE barber_id='$RAFA' AND weekday=3")" "11:00-13:00,15:00-19:00"

echo "== Concurrency =="
race "$(R $O_RAFA 11:00 Bia 11999990002 6000 45 10)" "$(R $O_RAFA 11:15 Caio 11999990003 6000 45 11)"
ok "same barber, overlapping, different starts: one wins" "$(cat /tmp/bbrace.* | grep -c '"created"'),$(cat /tmp/bbrace.* | grep -c 'slot_unavailable')" "1,1"
race "$(R $O_JOAO 16:00 Davi 11999990004 4500 30 12)" "$(R $O_DIEGO 16:00 Edu 11999990005 5000 30 13)"
ok "different barbers, same start: both succeed" "$(cat /tmp/bbrace.* | grep -c '"created"')" 2
race "$(R $O_JOAO 17:00 Fabi 11999990006 4500 30 14)" "$(R $O_JOAO 17:30 Gil 11999990007 4500 30 15)"
ok "back-to-back: both succeed" "$(cat /tmp/bbrace.* | grep -c '"created"')" 2
MANUAL="SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$U_JOAO',false); SELECT bb_manual_booking('$O_JOAO','$(T $TUE 18:00)','Hugo','11999990008','$(uuid)');"
race "$(R $O_JOAO 18:00 Iris 11999990009 4500 30 16)" "$MANUAL"
ok "online vs manual: exactly one" "$(cat /tmp/bbrace.* | grep -c '"created"'),$(cat /tmp/bbrace.* | grep -c 'slot_unavailable')" "1,1"
K=$(uuid); SAME="SET ROLE anon; SELECT bb_request_booking('navalha','$O_DIEGO','$(T $TUE 18:00)','Júlia','11999990010',5000,30,'$K','$(tok 17)');"
race "$SAME" "$SAME" "$SAME"
ok "same idempotency key x3 in parallel: one row" "$($P -c "SELECT count(*) FROM bb_bookings WHERE idempotency_key='$K'")" 1
ok "…and all responses point to it" "$(cat /tmp/bbrace.* | grep -o '"id": "[^"]*"' | sort -u | wc -l)" 1
ok "lost response: retry recovers (existing)" "$(st "$($P -c "$SAME" | tail -1)")" existing
ok "same key, different payload: refused" "$(st "$(req $O_DIEGO "$(T $TUE 18:30)" Júlia 11999990010 5000 30 $K $(tok 17))")" idempotency_mismatch

echo "== WhatsApp confirmation =="
Q=$(req $O_DIEGO "$(T $TUE 19:00)" Kauã 11999990011 5000 30 $(uuid) $(tok 20)); QID=$(echo "$Q" | sed -n 's/.*"id": "\([^"]*\)".*/\1/p')
ok "opening wa.me changes nothing: still pending" "$($P -c "SELECT status FROM bb_bookings WHERE id='$QID'")" pending_whatsapp
ok "status page by token" "$(anon "SELECT bb_booking_status('$(tok 20)')->'booking'->>'status'")" pending_whatsapp
QREF=$($P -c "SELECT reference FROM bb_bookings WHERE id='$QID'")
ok "short reference grants nothing" "$(anon "SELECT bb_booking_status('$QREF')->>'status'")" not_found
ok "staff confirms before expiry" "$(st "$(as $U_OWNER "SELECT bb_transition('$QID','confirmed')")")" ok
ok "confirmation survives reload" "$($P -c "SELECT status FROM bb_bookings WHERE id='$QID'")" confirmed
ok "stale tab: confirm again is refused" "$(st "$(as $U_OWNER "SELECT bb_transition('$QID','confirmed')")")" invalid_transition

W=$(req $O_DIEGO "$(T $TUE 20:00)" Léo 11999990012 5000 30 $(uuid) $(tok 21)); WID=$(echo "$W" | sed -n 's/.*"id": "\([^"]*\)".*/\1/p'); WREF=$($P -c "SELECT reference FROM bb_bookings WHERE id='$WID'")
$P -c "UPDATE bb_bookings SET hold_expires_at = now() - interval '1 second' WHERE id='$WID'"   # time passes; no cleanup job runs
ok "status page shows expired after deadline" "$(anon "SELECT bb_booking_status('$(tok 21)')->'booking'->>'status'")" expired
ok "cleanup disabled: new request reclaims the slot" "$(st "$(req $O_DIEGO "$(T $TUE 20:00)" Mia 11999990013 5000 30 $(uuid) $(tok 22))")" created
ok "…old hold is expired" "$($P -c "SELECT status FROM bb_bookings WHERE id='$WID'")" expired
ok "late webhook cannot revive it" "$($P -c "SET ROLE service_role; SELECT bb_whatsapp_inbound('wamid.1','+5511999990012','+5511915367166','Quero confirmar $WREF')->>'status'" | tail -1)" expired
ok "late staff confirm cannot revive it" "$(st "$(as $U_OWNER "SELECT bb_transition('$WID','confirmed')")")" invalid_transition
ok "new reservation stays valid" "$($P -c "SELECT count(*) FROM bb_bookings WHERE barber_id='$DIEGO' AND status='pending_whatsapp' AND lower(during)='$(T $TUE 20:00)'")" 1

V=$(req $O_JOAO "$(T $TUE 10:00)" Nina 11999990014 4500 30 $(uuid) $(tok 23)); VREF=$($P -c "SELECT reference FROM bb_bookings WHERE customer_name='Nina'")
SR="SET ROLE service_role; SELECT bb_whatsapp_inbound"
ok "webhook: wrong sender" "$($P -c "$SR('wamid.2','+5511988887777','+5511915367166','$VREF')->>'status'" | tail -1)" wrong_sender
ok "webhook: wrong destination" "$($P -c "$SR('wamid.3','+5511999990014','+5511900000000','$VREF')->>'status'" | tail -1)" wrong_destination
ok "webhook: unknown reference" "$($P -c "$SR('wamid.4','+5511999990014','+5511915367166','NV-ZZZZ')->>'status'" | tail -1)" unknown_reference
ok "webhook: valid message confirms" "$($P -c "$SR('wamid.5','+5511999990014','+5511915367166','Oi, confirmo $VREF')->>'status'" | tail -1)" confirmed
ok "webhook: repeated delivery is deduplicated" "$($P -c "$SR('wamid.5','+5511999990014','+5511915367166','Oi, confirmo $VREF')->>'status'" | tail -1)" duplicate

echo "== Snapshots, schedule edits, reschedule, permissions =="
as $U_JOAO "SELECT bb_save_offering('$JOAO','$CORTE',5000,30,true)" >/dev/null
ok "stale offer: terms_changed, no hold" "$(st "$(req $O_JOAO "$(T $WED 11:00)" Otto 11999990015 4500 30 $(uuid) $(tok 24))")" terms_changed
ok "existing bookings keep snapshot price" "$($P -c "SELECT price_cents FROM bb_bookings WHERE customer_name='Nina'")" 4500
as $U_JOAO "SELECT bb_save_offering('$JOAO','$CORTE',4500,45,true)" >/dev/null
ok "duration change also requires review" "$(st "$(req $O_JOAO "$(T $WED 11:00)" Otto 11999990015 4500 30 $(uuid) $(tok 25))")" terms_changed

LATE=$(as $U_RAFA "SELECT bb_manual_booking('$O_RAFA','$(T $TUE 17:00)','Pietro','11999990016','$(uuid)')" | sed -n 's/.*"id": "\([^"]*\)".*/\1/p')
PV=$(as $U_RAFA "SELECT bb_save_weekly('$RAFA',2,'[{\"start\":\"11:00\",\"end\":\"12:30\"},{\"start\":\"15:00\",\"end\":\"16:00\"}]')")
ok "shortening a day first shows the impact" "$(st "$PV"),$(echo "$PV" | grep -c "$LATE")" "preview,1"
ok "…and saves nothing yet" "$($P -c "SELECT max(end_min) FROM bb_weekly_periods WHERE barber_id='$RAFA' AND weekday=2")" 1140
ACK="{$(echo "$PV" | grep -o '"id": "[^"]*"' | cut -d'"' -f4 | paste -sd,)}"
ok "saving with acknowledgement" "$(st "$(as $U_RAFA "SELECT bb_save_weekly('$RAFA',2,'[{\"start\":\"11:00\",\"end\":\"12:30\"},{\"start\":\"15:00\",\"end\":\"16:00\"}]','$ACK')")")" saved
ok "affected booking stays confirmed and flagged" "$($P -c "SELECT status||','||needs_attention FROM bb_bookings WHERE id='$LATE'")" "confirmed,true"
ok "new request outside revised hours fails" "$(req $O_RAFA "$(T $TUE 16:15)" Rui 11999990017 6000 45 $(uuid) $(tok 26) | grep -o outside_hours)" outside_hours

# schedule edit racing a booking for the same interval (Diego, next week)
EDIT="SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$U_OWNER',false); SELECT bb_save_weekly('$DIEGO',2,'[{\"start\":\"13:00\",\"end\":\"15:00\"}]', ARRAY(SELECT id FROM bb_bookings WHERE barber_id='$DIEGO'));"
BOOK="SET ROLE anon; SELECT bb_request_booking('navalha','$O_DIEGO','$(T $TUE2 17:00)','Sol','11999990018',5000,30,'$(uuid)','$(tok 27)');"
race "$EDIT" "$BOOK"
B=$(cat /tmp/bbrace.1); E=$(cat /tmp/bbrace.0)
if echo "$B" | grep -q '"created"'; then RESULT="hold_first:$(echo "$E" | grep -c '"preview"\|Sol')"; else RESULT="edit_first:$(echo "$E" | grep -c saved)"; fi
case "$RESULT" in hold_first:1|edit_first:1) C=consistent;; *) C="inconsistent($RESULT|$E|$B)";; esac
ok "schedule edit vs booking: consistent outcome ($RESULT)" "$C" consistent

MOVE=$($P -c "SELECT id FROM bb_bookings WHERE customer_name='Davi'")   # João 16:00 confirmed? make it confirmed first
as $U_JOAO "SELECT bb_transition('$MOVE','confirmed')" >/dev/null
ok "reschedule onto occupied slot fails" "$(st "$(as $U_JOAO "SELECT bb_reschedule('$MOVE','$(T $TUE 17:00)')")")" slot_unavailable
ok "…original still confirmed, no partial copy" "$($P -c "SELECT status FROM bb_bookings WHERE id='$MOVE'"),$($P -c "SELECT count(*) FROM bb_bookings WHERE rescheduled_from='$MOVE'")" "confirmed,0"
ok "reschedule to a free slot" "$(st "$(as $U_JOAO "SELECT bb_reschedule('$MOVE','$(T $TUE 11:00)')")")" ok
ok "…old record kept as rescheduled and linked" "$($P -c "SELECT status||','||(rescheduled_to IS NOT NULL) FROM bb_bookings WHERE id='$MOVE'")" "rescheduled,true"

ok "barber cannot edit another barber (forged id)" "$(as $U_JOAO "SELECT bb_save_weekly('$RAFA',4,'[]')" 2>&1 | grep -c forbidden)" 1
OTHER=$($P -c "SELECT id FROM bb_bookings WHERE barber_id='$DIEGO' AND status='pending_whatsapp' LIMIT 1")
ok "barber cannot cancel another barber's request" "$(as $U_JOAO "SELECT bb_transition('$OTHER','cancelled')" 2>&1 | grep -c forbidden)" 1
ok "barber sees only own bookings" "$(as $U_JOAO "SELECT count(*) FROM bb_bookings WHERE barber_id <> '$JOAO'")" 0
ok "owner sees the whole shop" "$(as $U_OWNER "SELECT count(DISTINCT barber_id) FROM bb_bookings")" 3
ok "anon cannot list bookings" "$(anon "SELECT count(*) FROM bb_bookings" 2>&1 | grep -c 'permission denied')" 1
ok "anon cannot call staff functions" "$(anon "SELECT bb_transition('$QID','cancelled')" 2>&1 | grep -c 'permission denied')" 1
ok "anon cannot call internal helpers" "$(anon "SELECT bb_expire_stale('$RAFA')" 2>&1 | grep -c 'permission denied')" 1

as $U_OWNER "SELECT bb_set_staff_active('$DIEGO', false); SELECT bb_save_service('$SHOP','$CORTE',NULL,false)" >/dev/null
ok "deactivated barber / archived service: history intact" "$($P -c "SELECT count(*) FROM bb_bookings WHERE barber_id='$DIEGO' AND barber_name='Diego' AND service_name='Corte'")" "$($P -c "SELECT count(*) FROM bb_bookings WHERE barber_id='$DIEGO'")"
ok "…and no new requests for them" "$(anon "SELECT count(*) FROM bb_available_slots('navalha','$CORTE','$TUE2')")" 0

echo; echo "passed $pass, failed $fail"; [ $fail -eq 0 ]
