#!/usr/bin/env bash
# Stack Supabase local descartável (Docker) com a configuração segura do repositório: Auth, PostgREST e RLS reais.
# Usado no CI (GitHub Actions, runner efêmero) e em qualquer Linux com Docker + Supabase CLI. Não cria recursos externos.
set -euo pipefail
src="$(cd "$(dirname "$0")/.." && pwd)"
project="feitiva-r2-$(openssl rand -hex 6)"
work="$(mktemp -d)/$project"; mkdir -p "$work/supabase"
cp -r "$src/migrations" "$src/seed.sql" "$work/supabase/"
sed "s/^project_id = .*/project_id = \"$project\"/" "$src/config.toml" > "$work/supabase/config.toml"
cleanup() { supabase stop --workdir "$work" --no-backup >/dev/null 2>&1 || true; }
trap cleanup EXIT
supabase start --workdir "$work"
supabase db reset --local --workdir "$work"
supabase status --workdir "$work" -o json | node "$src/tests/connected-smoke.mjs" "$project"
