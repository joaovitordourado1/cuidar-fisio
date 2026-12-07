#!/usr/bin/env bash
set -euo pipefail

revision=${1:?Informe o commit validado}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]
root=/opt/cuidar
release="$root/releases/$revision"

exec 9>"$root/deploy.lock"
flock -x 9
cd "$release"
test -f "$root/.env.prod"

docker compose --project-name cuidar --env-file "$root/.env.prod" \
  -f compose.yaml -f compose.prod.yaml config --quiet

docker compose --project-name cuidar --env-file "$root/.env.prod" \
  -f compose.yaml -f compose.prod.yaml up --build -d --wait

ln -sfn "$release" "$root/current"
printf 'Implantação concluída: %s\n' "$revision"
