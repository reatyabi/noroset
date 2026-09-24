#!/usr/bin/env bash
# Development runtime: Postgres in Docker; frontend/backend run natively on
# the host so their dev servers get real hot reload (no bind-mount watching).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
source "$SCRIPT_DIR/lib.sh"

DEV_PROJECT="noroset-dev"
DEV_COMPOSE=( -f "$NOROSET_INFRA/docker-compose.yml" )
PGADMIN_COMPOSE=( -f "$NOROSET_INFRA/docker-compose.yml" -f "$NOROSET_INFRA/docker-compose.pgadmin.yml" )

usage() {
  cat <<'EOF'
Usage: dev.sh <up|resume|down|restart|status|logs|migrate> [service] [--free-ports]

  up [service]       Start dev stack or one service (:3200 frontend, :4100 backend, :5432 postgres, :5050 pgadmin)
  resume [service]   Same as up — start from existing state (Postgres volume / native processes)
  down [service]     Stop dev stack or one service
  restart [service]  Restart dev stack or one service
  status             Show development services (Docker + native)
  logs [-f] [backend|frontend|postgres|pgadmin|all]
  migrate            Run Drizzle migrations against the development database

  service: backend | frontend | postgres | pgadmin  (omit for all four)
  --free-ports  Kill any non-dev-stack process already using the target port(s).

Notes:
  - postgres and pgAdmin run in Docker (containers noroset_dev_postgres / noroset_dev_pgadmin).
  - backend and frontend run natively via `npm run start:dev` / `npm run dev`,
    detached with setsid; PIDs/logs live under infra/run/.
EOF
}

dev_compose() {
  (cd "$NOROSET_INFRA" && docker compose -p "$DEV_PROJECT" "${DEV_COMPOSE[@]}" "$@")
}

pgadmin_compose() {
  (cd "$NOROSET_INFRA" && docker compose -p "$DEV_PROJECT" "${PGADMIN_COMPOSE[@]}" "$@")
}

dev_service_running() {
  local service="$1"
  case "$service" in
    postgres|pgadmin)
      docker ps \
        --filter "label=com.docker.compose.project=$DEV_PROJECT" \
        --filter "label=com.docker.compose.service=$service" \
        --filter status=running \
        --format '{{.ID}}' \
        | grep -q .
      ;;
    backend|frontend)
      native_service_running "$service"
      ;;
  esac
}

assert_dev_port_free_or_owned() {
  local port="$1"
  local service="$2"
  local free_ports="${3:-0}"
  if ! port_is_listening "$port"; then return 0; fi
  if dev_service_running "$service"; then return 0; fi
  if [[ "$free_ports" -eq 1 ]]; then
    free_port "$port"
    return 0
  fi
  die "development port ${port} is already in use.
Stop the conflicting process first, or re-run with --free-ports.

Expected dev ports:
  frontend  http://127.0.0.1:3200
  backend   http://127.0.0.1:4100/health
  postgres  127.0.0.1:5432
  pgadmin   http://127.0.0.1:5050

Listeners on :${port}:
$(port_listeners "$port")"
}

service_port() {
  case "$1" in
    frontend) echo 3200 ;;
    backend) echo 4100 ;;
    postgres) echo 5432 ;;
    pgadmin) echo 5050 ;;
  esac
}

assert_dev_ports_available() {
  local free_ports="${1:-0}"
  local services=("${@:2}")
  local svc
  for svc in "${services[@]}"; do
    assert_dev_port_free_or_owned "$(service_port "$svc")" "$svc" "$free_ports"
  done
}

require_dev_env_files_for() {
  local svc file
  for svc in "$@"; do
    [[ "$svc" == "postgres" || "$svc" == "pgadmin" ]] && continue
    file="dev-${svc}.env"
    [[ -f "$NOROSET_INFRA/env/$file" ]] || die "missing infra/env/$file (copy infra/env/${file}.example and set development-only values)"
  done
}

ensure_pgadmin_config() {
  local env_file="$NOROSET_INFRA/env/pgadmin.env"
  local postgres_env="$NOROSET_INFRA/env/dev-postgres.env"
  [[ -f "$postgres_env" ]] || die "missing infra/env/dev-postgres.env"
  if [[ ! -f "$env_file" ]]; then
    command -v node >/dev/null 2>&1 || die "node is required to create infra/env/pgadmin.env"
    node - "$env_file" <<'NODE'
const fs = require('node:fs');
const crypto = require('node:crypto');
const envPath = process.argv[2];
fs.writeFileSync(envPath,
  `PGADMIN_DEFAULT_EMAIL=db-admin@noroset.local\nPGADMIN_DEFAULT_PASSWORD=${crypto.randomBytes(32).toString('hex')}\n`,
  { flag: 'wx', mode: 0o600 });
NODE
    info "Created infra/env/pgadmin.env (password is not printed)."
  fi
  chmod 600 "$env_file" 2>/dev/null || true
  (
    set -a
    # shellcheck disable=SC1090
    source "$postgres_env"
    set +a
    mkdir -p "$NOROSET_ROOT/storage/run"
    cat > "$NOROSET_ROOT/storage/run/pgadmin-servers.json" <<EOF
{
  "Servers": {
    "1": {
      "Name": "Noroset PostgreSQL (development)",
      "Group": "Noroset",
      "Host": "postgres",
      "Port": 5432,
      "MaintenanceDB": "$POSTGRES_DB",
      "Username": "$POSTGRES_USER",
      "SSLMode": "prefer"
    }
  }
}
EOF
  )
}

start_service() {
  local service="$1"
  case "$service" in
    postgres)
      dev_compose up -d postgres
      ;;
    pgadmin)
      ensure_pgadmin_config
      pgadmin_compose up -d --no-deps pgadmin
      ;;
    backend)
      start_native_service backend "$NOROSET_ROOT/apps/backend" "start:dev" "$NOROSET_INFRA/env/dev-backend.env"
      ;;
    frontend)
      start_native_service frontend "$NOROSET_ROOT/apps/frontend" "dev" "$NOROSET_INFRA/env/dev-frontend.env"
      ;;
  esac
}

stop_service() {
  local service="$1"
  case "$service" in
    postgres) dev_compose stop postgres ;;
    pgadmin) pgadmin_compose stop pgadmin ;;
    backend|frontend) stop_native_service "$service" ;;
  esac
}

cmd="${1:-}"
if [[ $# -gt 0 ]]; then shift; fi

parse_service_and_free_ports() {
  local service="all"
  local free_ports=0
  local arg
  for arg in "$@"; do
    case "$arg" in
      --free-ports) free_ports=1 ;;
      backend|frontend|postgres|pgadmin) service="$arg" ;;
      *) die "unknown argument: $arg" ;;
    esac
  done
  echo "$service $free_ports"
}

case "$cmd" in
  up|resume)
    read -r service free_ports <<< "$(parse_service_and_free_ports "$@")"
    [[ "$service" == "all" ]] && services=(postgres pgadmin backend frontend) || services=("$service")
    require_dev_env_files_for "${services[@]}"
    require_docker
    assert_dev_ports_available "$free_ports" "${services[@]}"
    info "Starting development stack (${services[*]})..."
    for svc in "${services[@]}"; do
      # backend/frontend need Postgres reachable first (DB connection on boot).
      if [[ "$svc" != "postgres" ]] && ! dev_service_running postgres; then
        dev_compose up -d postgres
      fi
      start_service "$svc"
    done
    echo "Frontend: http://127.0.0.1:3200"
    echo "Backend:  http://127.0.0.1:4100/health"
    echo "Postgres: 127.0.0.1:5432"
    echo "pgAdmin:  http://127.0.0.1:5050"
    ;;
  down)
    read -r service _ <<< "$(parse_service_and_free_ports "$@")"
    [[ "$service" == "all" ]] && services=(frontend backend pgadmin postgres) || services=("$service")
    require_docker
    info "Stopping development stack (${services[*]})..."
    for svc in "${services[@]}"; do
      stop_service "$svc"
    done
    ;;
  restart)
    read -r service free_ports <<< "$(parse_service_and_free_ports "$@")"
    [[ "$service" == "all" ]] && services=(postgres pgadmin backend frontend) || services=("$service")
    require_dev_env_files_for "${services[@]}"
    require_docker
    for svc in "${services[@]}"; do
      stop_service "$svc"
    done
    assert_dev_ports_available "$free_ports" "${services[@]}"
    for svc in "${services[@]}"; do
      if [[ "$svc" != "postgres" ]] && ! dev_service_running postgres; then
        dev_compose up -d postgres
      fi
      start_service "$svc"
    done
    ;;
  status)
    require_docker
    echo "-- postgres (Docker) --"
    dev_compose ps postgres
    echo
    echo "-- pgadmin (Docker) --"
    pgadmin_compose ps pgadmin
    echo
    for svc in backend frontend; do
      echo "-- $svc (native) --"
      if native_service_running "$svc"; then
        echo "running (pid $(cat "$(native_pid_file "$svc")")), port $(service_port "$svc")"
      else
        echo "not running"
      fi
    done
    ;;
  logs)
    follow=0
    service=""
    for arg in "$@"; do
      case "$arg" in
        -f|--follow) follow=1 ;;
        all) service="" ;;
        backend|frontend|postgres|pgadmin) service="$arg" ;;
        -h|--help) usage; exit 0 ;;
        *) die "unknown logs argument: $arg" ;;
      esac
    done
    if [[ "$service" == "postgres" ]]; then
      require_docker
      args=(logs --tail=200); [[ "$follow" -eq 1 ]] && args+=(-f)
      dev_compose "${args[@]}" postgres
    elif [[ "$service" == "pgadmin" ]]; then
      require_docker
      args=(logs --tail=200); [[ "$follow" -eq 1 ]] && args+=(-f)
      pgadmin_compose "${args[@]}" pgadmin
    elif [[ "$service" == "backend" || "$service" == "frontend" ]]; then
      [[ "$follow" -eq 1 ]] && exec tail -n 200 -f "$(native_log_file "$service")"
      tail -n 200 "$(native_log_file "$service")"
    else
      require_docker
      echo "-- postgres --"; dev_compose logs --tail=100 postgres
      echo "-- pgadmin --"; pgadmin_compose logs --tail=100 pgadmin 2>/dev/null || echo "(no logs yet)"
      for svc in backend frontend; do
        echo "-- $svc --"; tail -n 100 "$(native_log_file "$svc")" 2>/dev/null || echo "(no logs yet)"
      done
    fi
    ;;
  migrate)
    require_dev_env_files_for backend
    info "Running Drizzle migrations against the development database..."
    (
      set -a
      # shellcheck disable=SC1090
      source "$NOROSET_INFRA/env/dev-backend.env"
      set +a
      cd "$NOROSET_ROOT/apps/backend"
      npm run db:migrate
    )
    ;;
  -h|--help|help)
    usage
    ;;
  *)
    usage >&2
    exit 1
    ;;
esac
