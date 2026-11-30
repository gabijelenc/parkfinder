set -eu
pfbase=$(cd "$(dirname "$0")" && pwd)
cd "$pfbase/../.."
export PF_LOCAL_JWT_SECRET=$(openssl rand -hex 32)
export PF_V3_PORT=${PF_V3_PORT:-3207}
export PF_LOCAL_PREFIX=${PF_LOCAL_PREFIX:-pf-v3-uat}
case "$PF_LOCAL_PREFIX" in pf-*[!a-z0-9-]*|*[!a-z0-9-]*|"") echo "Invalid local prefix" >&2; exit 1;; esac
net=$PF_LOCAL_PREFIX
pg=$net-pg
rest=$net-rest
http=$net-http
docker network create --internal "$net" >/dev/null
test "$(docker network inspect "$net" -f '{{.Internal}}')" = true
docker run -d --name "$pg" --network "$net" -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=parkfinder postgres:17.12-bookworm >/dev/null
until docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres -d parkfinder >/dev/null; do sleep 1; done
sql(){ docker exec -i "$pg" psql -XqAt -U postgres -d parkfinder -v ON_ERROR_STOP=1 "$@"; }
sql < "$pfbase/platform.sql"
for file in supabase/migrations/*.sql supabase/sprint_02c/{01_,02_,04_,05_,06_,08_,09_}*.sql; do sql < "$file" > /dev/null; echo "OK $file"; done
docker run -d --name "$rest" --network "$net" -e "PGRST_DB_URI=postgres://authenticator@$pg:5432/parkfinder" -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$PF_LOCAL_JWT_SECRET" postgrest/postgrest:v14.1 >/dev/null
docker run -d --name "$http" --network "$net" --entrypoint sleep curlimages/curl:8.17.0 2147483647 >/dev/null
for c in "$pg" "$rest" "$http"; do test "$(docker inspect "$c" --format '{{len .HostConfig.PortBindings}}')" = 0; echo "$c ports=0"; done
sleep 2
sql < tools/academic/operator.sql
exec python -u tools/academic/server.py
