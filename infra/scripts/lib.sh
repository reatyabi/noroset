#!/usr/bin/env bash
# Shared helpers for dev-only runtime.
# shellcheck shell=bash

NOROSET_SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NOROSET_ROOT="$(cd "$NOROSET_SCRIPTS_DIR/../.." && pwd)"
NOROSET_INFRA="$NOROSET_ROOT/infra"

die() { echo "ERROR: $*" >&2; exit 1; }
info() { echo "==> $*"; }
warn() { echo "WARNING: $*" >&2; }

require_docker() {
  command -v docker >/dev/null 2>&1 || die "docker not found in PATH"
  docker info >/dev/null 2>&1 || die "cannot talk to Docker daemon"
  docker compose version >/dev/null 2>&1 || die "docker compose plugin not available"
}

compose() {
  (cd "$NOROSET_INFRA" && docker compose "$@")
}

port_is_listening() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -tln 2>/dev/null | grep -qE ":${port}\\b"
  elif command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1
  else
    return 1
  fi
}

port_listeners() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -tlnp "sport = :$port" 2>/dev/null || ss -tlnp 2>/dev/null | grep -E ":${port}\\b" || true
  elif command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null || true
  fi
}

port_listener_pids() {
  local port="$1"
  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true
  elif command -v ss >/dev/null 2>&1; then
    ss -tlnp "sport = :$port" 2>/dev/null | grep -oE 'pid=[0-9]+' | grep -oE '[0-9]+' | sort -u || true
  fi
}

# Kill any non-container process currently listening on $port.
# Intended for dev convenience only; never call this on production ports.
free_port() {
  local port="$1"
  local pids
  pids="$(port_listener_pids "$port")"
  [[ -n "$pids" ]] || return 0
  warn "port ${port} is busy, freeing it (killing: $(echo "$pids" | tr '\n' ' '))"
  local pid
  for pid in $pids; do
    kill "$pid" 2>/dev/null || true
  done
  local waited=0
  while port_is_listening "$port" && [[ $waited -lt 5 ]]; do
    sleep 1
    waited=$((waited + 1))
  done
  if port_is_listening "$port"; then
    for pid in $pids; do
      kill -9 "$pid" 2>/dev/null || true
    done
    sleep 1
  fi
  port_is_listening "$port" && die "failed to free port ${port} (still in use)"
  return 0
}

load_env_file() {
  local file="$1"
  [[ -f "$file" ]] || die "missing $file"
  set -a
  # shellcheck disable=SC1090
  source "$file"
  set +a
}

# --- Native (non-Docker) process management for frontend/backend hot reload ---
NOROSET_RUN_DIR="$NOROSET_ROOT/infra/run"

native_pid_file() { echo "$NOROSET_RUN_DIR/$1.pid"; }
native_log_file() { echo "$NOROSET_RUN_DIR/$1.log"; }

native_service_running() {
  local service="$1"
  local pid_file
  pid_file="$(native_pid_file "$service")"
  [[ -f "$pid_file" ]] || return 1
  local pid
  pid="$(cat "$pid_file" 2>/dev/null)"
  [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null
}

# Starts `npm run <npm_script>` in $workdir with $env_file sourced into its
# environment, detached in its own process group (via setsid) so `down` can
# reliably signal the whole tree (npm + the actual next/nest child it spawns).
start_native_service() {
  local service="$1" workdir="$2" npm_script="$3" env_file="$4"
  mkdir -p "$NOROSET_RUN_DIR"
  if native_service_running "$service"; then
    info "$service already running natively (pid $(cat "$(native_pid_file "$service")"))"
    return 0
  fi
  require_dev_env_files_for "$service"
  info "Starting $service natively (npm run $npm_script)..."
  : > "$(native_log_file "$service")"
  (
    set -a
    # shellcheck disable=SC1090
    source "$env_file"
    set +a
    cd "$workdir"
    exec setsid npm run "$npm_script"
  ) >>"$(native_log_file "$service")" 2>&1 &
  disown
  local pid=$!
  echo "$pid" > "$(native_pid_file "$service")"
  sleep 2
  if ! kill -0 "$pid" 2>/dev/null; then
    die "$service failed to start; see $(native_log_file "$service")"
  fi
  info "$service started (pid $pid) — logs: $(native_log_file "$service")"
}

stop_native_service() {
  local service="$1"
  local pid_file
  pid_file="$(native_pid_file "$service")"
  [[ -f "$pid_file" ]] || { info "$service is not running natively"; return 0; }
  local pid
  pid="$(cat "$pid_file" 2>/dev/null)"
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
    info "Stopping $service (pid $pid)..."
    kill -TERM "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    local waited=0
    while kill -0 "$pid" 2>/dev/null && [[ $waited -lt 10 ]]; do
      sleep 1
      waited=$((waited + 1))
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -KILL "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
    fi
  fi
  rm -f "$pid_file"
}
