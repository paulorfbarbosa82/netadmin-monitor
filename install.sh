#!/usr/bin/env bash
# Instalador do NetAdmin Monitor.
#
# Uso:
#   ./install.sh                 # instala Docker (se faltar), Portainer, gera .env e sobe a stack
#   ./install.sh --no-start      # instala Docker/Portainer e prepara .env, sem subir a stack
#   ./install.sh --no-portainer  # nao instala o Portainer
#   ./install.sh --admin-password 'senha'   # define a senha do painel (senao e gerada)
#
# Docker e instalado pelo script oficial (get.docker.com). Requer sudo.
# Portainer CE: https://localhost:9443 (porta 8000 nao e publicada: conflita com o NetBox).
# Idempotente: nao sobrescreve .env nem recria o Portainer se ja existir.
set -euo pipefail
cd "$(dirname "$0")"

START=1; PORTAINER=1; ADMIN_PASS=""; ORIG_ARGS=("$@")
while [ $# -gt 0 ]; do
  case "$1" in
    --no-start) START=0; shift ;;
    --no-portainer) PORTAINER=0; shift ;;
    --admin-password) ADMIN_PASS="${2:?falta a senha}"; shift 2 ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) echo "Opcao desconhecida: $1" >&2; exit 2 ;;
  esac
done

log() { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
err() { printf '\033[1;31mErro:\033[0m %s\n' "$*" >&2; exit 1; }
rand() { openssl rand -base64 "${1:-24}" | tr -d '/+=\n' | cut -c1-"${2:-32}"; }

# --- 1. Docker ---------------------------------------------------------
command -v curl >/dev/null || err "curl nao encontrado."
if ! command -v docker >/dev/null 2>&1; then
  log "Instalando Docker via get.docker.com (oficial)"
  curl -fsSL https://get.docker.com | sudo sh
  sudo systemctl enable --now docker 2>/dev/null || true
fi
if ! id -nG "$USER" | grep -qw docker; then
  sudo usermod -aG docker "$USER" || true
  NEWGRP=1
fi
# Grupo recem-adicionado nao vale nesta sessao: reexecuta o script dentro dele.
if ! docker info >/dev/null 2>&1 && [ "${NETADMIN_REEXEC:-0}" != 1 ] && command -v sg >/dev/null; then
  log "Reexecutando com o grupo 'docker' ativo"
  q=$(printf '%q ' "$0" "${ORIG_ARGS[@]}")
  NETADMIN_REEXEC=1 exec sg docker -c "$q"
fi
command -v openssl >/dev/null || err "openssl nao encontrado (instale: sudo apt install openssl)."

# Docker Compose v2 ou v1
if docker compose version >/dev/null 2>&1; then DC="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then DC="docker-compose"
else
  log "Instalando plugin docker-compose-plugin"
  sudo apt-get install -y docker-compose-plugin 2>/dev/null || true
  docker compose version >/dev/null 2>&1 && DC="docker compose" || err "Docker Compose nao encontrado."
fi

docker info >/dev/null 2>&1 || err "Sem acesso ao daemon Docker (faca logout/login ou tente: docker context use default)."

# --- 1b. Portainer CE --------------------------------------------------
if [ "$PORTAINER" = 1 ]; then
  if docker inspect portainer >/dev/null 2>&1; then
    log "Portainer ja existe; mantido."
    docker start portainer >/dev/null 2>&1 || true
  else
    log "Instalando Portainer CE"
    docker volume create portainer_data >/dev/null
    docker run -d --name portainer --restart=always \
      -p 9443:9443 \
      -v /var/run/docker.sock:/var/run/docker.sock \
      -v portainer_data:/data \
      portainer/portainer-ce:lts >/dev/null
  fi
fi

# --- 2. Requisitos -----------------------------------------------------
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
[ "$MEM_MB" -ge 6000 ] || echo "Aviso: ${MEM_MB}MB de RAM; recomendado >= 8GB para a stack completa."
for p in 80 443 3000 3001 5432 6379 8000 8001 8080 8081 10051; do
  if ss -ltn "( sport = :$p )" 2>/dev/null | grep -q LISTEN; then
    # ignora se ja e a nossa stack
    $DC ps -q 2>/dev/null | grep -q . || echo "Aviso: porta $p ja em uso."
  fi
done

# --- 3. .env -----------------------------------------------------------
if [ -f .env ]; then
  log ".env existente mantido."
else
  [ -f .env.example ] || err ".env.example ausente."
  log "Gerando .env com segredos aleatorios"
  [ -n "$ADMIN_PASS" ] || { ADMIN_PASS="$(rand 18 20)"; GENERATED=1; }
  cp .env.example .env
  chmod 600 .env
  setv() { # chave valor
    local v; v=$(printf '%s' "$2" | sed -e 's/[\/&|]/\\&/g')
    if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$v|" .env; else echo "$1=$2" >> .env; fi
  }
  setv POSTGRES_PASSWORD "$(rand 24 24)"
  setv ZABBIX_DB_PASSWORD "$(rand 24 24)"
  setv NETBOX_DB_PASSWORD "$(rand 24 24)"
  setv NETBOX_SUPERUSER_PASSWORD "$(rand 18 20)"
  setv NETBOX_SECRET_KEY "$(rand 60 64)"
  setv APP_SECRET_KEY "$(rand 36 48)"
  setv ADMIN_PASSWORD "$ADMIN_PASS"
  if [ "${GENERATED:-0}" = 1 ]; then
    log "Senha do painel (usuario admin): $ADMIN_PASS  (guardada em .env)"
  fi
fi

# --- 4. Subida ---------------------------------------------------------
log "Validando docker-compose.yml"
$DC config -q

log "Baixando imagens (pode demorar)"
$DC pull --ignore-buildable 2>/dev/null || $DC pull || true

if [ "$START" = 0 ]; then
  log "Preparado. Para subir: $DC up -d --build"
  exit 0
fi

log "Construindo e subindo servicos"
$DC up -d --build

log "Aguardando backend (http://localhost:8001)"
ok=0
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null http://localhost:8001/health 2>/dev/null || curl -fsS -o /dev/null http://localhost:8001/ 2>/dev/null; then ok=1; break; fi
  sleep 5
done
[ "$ok" = 1 ] || echo "Aviso: backend ainda nao respondeu; verifique: $DC logs backend"

$DC ps
cat <<EOF

Instalacao concluida.
  Painel NetAdmin : http://localhost:3000
  API backend     : http://localhost:8001
  Zabbix          : http://localhost:8080  (Admin / zabbix - troque a senha)
  NetBox          : http://localhost:8000
  Grafana         : http://localhost:3001
  Portainer       : https://localhost:9443  (crie o admin nos primeiros 5 min)
Credenciais/segredos: $(pwd)/.env
Reset de senha do painel: scripts/reset-admin-password.sh
EOF
