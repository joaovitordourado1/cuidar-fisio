#!/usr/bin/env bash
set -euo pipefail

revision=${1:?Informe o commit validado}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]
root=/opt/cuidar
release="$root/releases/$revision"
env_file="$root/.env.prod"

exec 9>"$root/deploy.lock"
flock -x 9
cd "$release"
test -f "$env_file"

# Garante fail-fast das variáveis obrigatórias de produção antes de subir a pilha.
for var in POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD FRONTEND_ORIGIN NEXT_PUBLIC_API_URL JWT_SECRET; do
  if ! grep -Eq "^${var}=.+" "$env_file"; then
    printf 'Variável obrigatória ausente ou vazia em %s: %s\n' "$env_file" "$var" >&2
    exit 1
  fi
done

NODE_ENV=production RUN_SEED=false \
  docker compose --project-name cuidar --env-file "$env_file" \
  -f compose.yaml config --quiet

NODE_ENV=production RUN_SEED=false \
  docker compose --project-name cuidar --env-file "$env_file" \
  -f compose.yaml up --build -d --wait --remove-orphans

ln -sfn "$release" "$root/current"
printf 'Implantação concluída: %s\n' "$revision"
