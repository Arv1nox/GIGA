#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
d=$(mktemp -d)
trap 'pg_ctl -D "$d/db" -m fast stop >/dev/null || true; rm -rf "$d"' EXIT
initdb -D "$d/db" -A trust -U postgres --locale=C --encoding=UTF8 >/dev/null
pg_ctl -D "$d/db" -o "-k $d -c listen_addresses=''" -l "$d/log" start
sql=(psql -qX -v ON_ERROR_STOP=1 -h "$d" -U postgres -d postgres)
"${sql[@]}" -f tests/fixture.sql -f supabase/address-books.sql
node supabase/places.cjs | "${sql[@]}"
"${sql[@]}" -f supabase/combined.sql
"${sql[@]}" -f supabase/combined.sql -f tests/combined.sql
