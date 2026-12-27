#!/bin/bash
# Teste da migração 48 num Postgres DESCARTÁVEL (nunca na loja). Monta o banco do zero com as migrações 01-46,
# aplica a 48 e roda tests/revisao-seguranca.test.sql.
# Uso:  PGHOST=/var/tmp/pgteste PGPORT=5450 bash tests/revisao-seguranca.sh           (com a 48)
#       SEM48=1 PGHOST=... PGPORT=... bash tests/revisao-seguranca.sh                  (sem a 48: o teste TEM que falhar)
# Precisa de um servidor Postgres já rodando (initdb + pg_ctl) e de um usuário que seja superusuário.
set -u
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
P="psql -q -v ON_ERROR_STOP=1 -X"
$P -d postgres -c "drop database if exists loja_teste" -c "create database loja_teste" || exit 2
$P -d loja_teste -f "$RAIZ/tests/supabase-stub.sql" || exit 2
for f in $(ls "$RAIZ"/supabase/migrations/*.sql | sort); do
  b=$(basename "$f")
  case "$b" in 20261201_48_*) continue;; esac
  g="$f"; [ "$b" = "20261113_37_licenca.sql" ] && { sed -e '/create extension/d' "$f" > /var/tmp/m37_teste.sql; g=/var/tmp/m37_teste.sql; }
  $P -d loja_teste -f "$g" >/dev/null || { echo "ERRO na migração $b"; exit 2; }
done
if [ -z "${SEM48:-}" ]; then $P -d loja_teste -f "$RAIZ/supabase/migrations/20261201_48_revisao_seguranca.sql" || { echo "ERRO ao aplicar a 48"; exit 2; }; fi
if [ -n "${SEM48:-}" ]; then psql -q -X -v ON_ERROR_STOP=0 -d loja_teste -f "$RAIZ/tests/revisao-seguranca.test.sql" 2>&1 | grep -E "ERROR" ; exit 1; fi
$P -d loja_teste -f "$RAIZ/tests/revisao-seguranca.test.sql"
