#!/usr/bin/env bash
# Redefine a senha de um usuario do NetAdmin (grava apenas o hash em auth.users).
#
# Uso:
#   scripts/reset-admin-password.sh                 # usuario "admin", pede a senha (sem eco)
#   scripts/reset-admin-password.sh -u joao         # outro usuario
#   scripts/reset-admin-password.sh --from-env      # usa ADMIN_PASSWORD do .env
#   scripts/reset-admin-password.sh --must-change   # forca troca no proximo login
#
# Tambem limpa bloqueio por tentativas (failed_attempts / locked_until).
set -euo pipefail

cd "$(dirname "$0")/.."
CONTAINER="${NETADMIN_BACKEND_CONTAINER:-netadmin-backend}"
USERNAME="admin"; FROM_ENV=0; MUST_CHANGE=false

while [ $# -gt 0 ]; do
  case "$1" in
    -u|--user) USERNAME="${2:?falta o nome do usuario}"; shift 2 ;;
    --from-env) FROM_ENV=1; shift ;;
    --must-change) MUST_CHANGE=true; shift ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) echo "Opcao desconhecida: $1" >&2; exit 2 ;;
  esac
done

docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null | grep -q true \
  || { echo "Container $CONTAINER nao esta rodando." >&2; exit 1; }

if [ "$FROM_ENV" = 1 ]; then
  [ -f .env ] || { echo ".env nao encontrado." >&2; exit 1; }
  NEWPW="$(grep -m1 '^ADMIN_PASSWORD=' .env | cut -d= -f2-)"
  NEWPW="${NEWPW%\"}"; NEWPW="${NEWPW#\"}"; NEWPW="${NEWPW%\'}"; NEWPW="${NEWPW#\'}"
  [ -n "$NEWPW" ] || { echo "ADMIN_PASSWORD vazio no .env." >&2; exit 1; }
else
  read -rsp "Nova senha para '$USERNAME': " NEWPW; echo
  read -rsp "Repita a senha: " CONFIRM; echo
  [ "$NEWPW" = "$CONFIRM" ] || { echo "As senhas nao conferem." >&2; exit 1; }
  [ -n "$NEWPW" ] || { echo "Senha vazia." >&2; exit 1; }
fi

docker exec -i -e NEWPW="$NEWPW" -e TARGET_USER="$USERNAME" -e MUST_CHANGE="$MUST_CHANGE" \
  "$CONTAINER" python - <<'PY'
import asyncio, os, sys
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from app.core.security import hash_password

async def main():
    engine = create_async_engine(os.environ["DATABASE_URL"])
    async with engine.begin() as c:
        r = await c.execute(text(
            "update auth.users set password_hash=:h, password_changed_at=now(), "
            "must_change_password=:m, failed_attempts=0, locked_until=null, is_active=true "
            "where lower(username)=lower(:u)"),
            {"h": hash_password(os.environ["NEWPW"]),
             "m": os.environ["MUST_CHANGE"] == "true",
             "u": os.environ["TARGET_USER"]})
    if r.rowcount != 1:
        print("Usuario nao encontrado: " + os.environ["TARGET_USER"], file=sys.stderr)
        sys.exit(1)
    print("Senha atualizada para o usuario '%s'." % os.environ["TARGET_USER"])

asyncio.run(main())
PY
