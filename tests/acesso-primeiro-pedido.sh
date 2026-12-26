#!/bin/bash
# Teste da migração 49 num Postgres DESCARTÁVEL (nunca na loja). Monta o banco do zero com as migrações 01-46, aplica a 48 e a 49
# e roda tests/acesso-primeiro-pedido.test.sql.
# Uso:  PGHOST=/var/tmp/pgteste PGPORT=5450 bash tests/acesso-primeiro-pedido.sh           (com a 49: tem que passar)
#       SEM49=1 PGHOST=... PGPORT=... bash tests/acesso-primeiro-pedido.sh                  (sem a 49: o teste TEM que falhar)
# Precisa de um servidor Postgres já rodando (initdb + pg_ctl) e de um usuário que seja superusuário.
set -u
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
P="psql -q -v ON_ERROR_STOP=1 -X"
$P -d postgres -c "drop database if exists loja_teste" -c "create database loja_teste" || exit 2
$P -d loja_teste -f "$RAIZ/tests/supabase-stub.sql" || exit 2
for f in $(ls "$RAIZ"/supabase/migrations/*.sql | sort); do
  b=$(basename "$f")
  case "$b" in 20261202_49_*) continue;; esac
  g="$f"; [ "$b" = "20261113_37_licenca.sql" ] && { sed -e '/create extension/d' "$f" > /var/tmp/m37_teste.sql; g=/var/tmp/m37_teste.sql; }
  $P -d loja_teste -f "$g" >/dev/null || { echo "ERRO na migração $b"; exit 2; }
done
if [ -z "${SEM49:-}" ]; then
  $P -d loja_teste -f "$RAIZ/supabase/migrations/20261202_49_acesso_so_primeiro_pedido.sql" || { echo "ERRO ao aplicar a 49"; exit 2; }
  $P -d loja_teste -f "$RAIZ/supabase/migrations/20261202_49_acesso_so_primeiro_pedido.sql" || { echo "ERRO: a 49 não pode falhar ao rodar de novo"; exit 2; }
fi
if [ -n "${SEM49:-}" ]; then
  # sem a 49 não existe a coluna acesso_liberado: criamos só para o teste poder rodar e provar que o comportamento antigo FALHA nele
  $P -d loja_teste -c "alter table public.pedidos add column acesso_liberado boolean not null default false" || exit 2
  psql -q -X -v ON_ERROR_STOP=0 -d loja_teste -f "$RAIZ/tests/acesso-primeiro-pedido.test.sql" 2>&1 | grep -E "ERROR" ; exit 1
fi
$P -d loja_teste -f "$RAIZ/tests/acesso-primeiro-pedido.test.sql"
