#!/bin/sh
set -eu

echo "[backend] Aplicando migrações do Prisma..."
./node_modules/.bin/prisma migrate deploy

if [ "${RUN_SEED:-true}" = "true" ]; then
  echo "[backend] Garantindo dados fictícios iniciais (seed)..."
  node prisma/seed.js
fi

echo "[backend] Iniciando API NestJS em ${HOST:-0.0.0.0}:${PORT:-3333}..."
exec node dist/main.js
