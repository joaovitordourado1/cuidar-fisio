#!/bin/sh
set -eu

echo "[migrate] Aplicando migrações do Prisma..."
./node_modules/.bin/prisma migrate deploy

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "[migrate] Garantindo dados fictícios iniciais (seed)..."
  node prisma/seed.js
fi

echo "[migrate] Concluído."
