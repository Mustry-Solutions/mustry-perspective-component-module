#!/usr/bin/env bash
# Give a git worktree its own dev gateway beside the main checkout's, and clean up after it.
#
# docker-compose.yml names the gateway container `mspc-ignition` and publishes it on 9088, so a
# second checkout that runs ops/setup.sh or ops/e2e.sh --fresh fights the first one over both.
# `prepare` writes the worktree's .env (gitignored, read by ops/lib.sh and docker compose): a
# compose project, container name and host ports of its own. T3 Code runs it when it creates a
# worktree for a thread (t3.json). The gateway itself is started later, by the usual scripts.
#
# Usage:
#   ops/worktree-stack.sh prepare   # write .env, unless it already names this worktree's stack
#   ops/worktree-stack.sh remove    # take this worktree's gateway down with its data volume
#   ops/worktree-stack.sh prune     # remove worktree gateways no worktree uses any more
#
# `prepare` and `remove` do nothing in the main checkout. `remove` and `prune` only touch stacks
# that `prepare` created (mspc-wt-*).

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "${ROOT}"

is_linked_worktree() {
  [[ "$(git rev-parse --path-format=absolute --git-dir)" != "$(git rev-parse --path-format=absolute --git-common-dir)" ]]
}

# Named after the resolved path, so worktrees never share a container or volume, and a .env
# copied from another checkout is recognised as not ours.
own_stack() {
  printf 'mspc-wt-%s' "$(printf '%s' "$1" | git hash-object --stdin | cut -c1-8)"
}

env_value() {
  [[ -f .env ]] || return 0
  sed -n "s/^[[:space:]]*$1=//p" .env | tail -1
}

# A port is taken when something listens on it or another checkout's .env claims it (that
# gateway may just be stopped).
port_taken() {
  local port="$1" wt
  if (exec 3<>"/dev/tcp/127.0.0.1/${port}") 2>/dev/null; then
    return 0
  fi
  while IFS= read -r wt; do
    [[ "${wt}" == "${ROOT}" ]] && continue
    grep -qE "^[[:space:]]*GATEWAY_HTTPS?_PORT=${port}[[:space:]]*$" "${wt}/.env" 2>/dev/null && return 0
  done < <(git worktree list --porcelain | sed -n 's/^worktree //p')
  return 1
}

prepare() {
  local stack slot http https lock locked
  if ! is_linked_worktree; then
    echo "Not a linked worktree: the main checkout keeps the default gateway. Nothing to do."
    return 0
  fi
  stack="$(own_stack "${ROOT}")"
  if [[ "$(env_value COMPOSE_PROJECT_NAME)" == "${stack}" ]]; then
    echo "Keeping .env (gateway on http://localhost:$(env_value GATEWAY_HTTP_PORT))."
    return 0
  fi

  # Two worktrees created at once must not pick the same ports. prepare holds the lock for
  # well under a second, so an older one was left by a killed run.
  lock="$(git rev-parse --path-format=absolute --git-common-dir)/worktree-stack.lock"
  if [[ -n "$(find "${lock}" -maxdepth 0 -mmin +2 2>/dev/null)" ]]; then rmdir "${lock}"; fi
  locked=""
  for _ in $(seq 1 60); do
    if mkdir "${lock}" 2>/dev/null; then locked=1; break; fi
    sleep 0.5
  done
  [[ -n "${locked}" ]] || { echo "Timed out waiting for ${lock} (remove it if no other prepare runs)." >&2; exit 1; }
  # shellcheck disable=SC2064 # expand now: lock is a local and gone by the time EXIT fires
  trap "rmdir '${lock}'" EXIT

  # Slot n: HTTP 19088+n and HTTPS 19443+n, clear of the port list in mustry-modules/AGENTS.md
  # and of powerchart-ultra's worktree ports (19189 and up).
  http=""
  for slot in $(seq 1 99); do
    http=$((19088 + slot))
    https=$((19443 + slot))
    port_taken "${http}" || port_taken "${https}" || break
    http=""
  done
  [[ -n "${http}" ]] || { echo "No free port slot between 19089 and 19187." >&2; exit 1; }

  # Appending to a .env without a final newline would glue our comment onto its last line.
  if [[ -s .env && -n "$(tail -c1 .env)" ]]; then echo >> .env; fi
  {
    echo "# This worktree's own dev gateway (ops/worktree-stack.sh); the main checkout's is on 9088."
    echo "COMPOSE_PROJECT_NAME=${stack}"
    echo "GATEWAY_CONTAINER=mspc-ignition-${stack#mspc-}"
    echo "GATEWAY_HTTP_PORT=${http}"
    echo "GATEWAY_HTTPS_PORT=${https}"
  } >> .env
  echo "Wrote .env: gateway mspc-ignition-${stack#mspc-} on http://localhost:${http}."
  echo "Start it with ops/e2e.sh --fresh (unattended) or ops/setup.sh."
}

# By compose label, not through teardown.sh: a COMPOSE_PROJECT_NAME exported in the shell
# (ops/ignition-2027.env) would win over .env there and purge another stack.
remove_project() {
  local project="$1" ids
  ids="$(docker ps -aq --filter "label=com.docker.compose.project=${project}")"
  # shellcheck disable=SC2086 # one id per word
  [[ -z "${ids}" ]] || docker rm -f ${ids} >/dev/null
  ids="$(docker volume ls -q --filter "label=com.docker.compose.project=${project}")"
  # shellcheck disable=SC2086
  [[ -z "${ids}" ]] || docker volume rm ${ids} >/dev/null
  ids="$(docker network ls -q --filter "label=com.docker.compose.project=${project}")"
  # shellcheck disable=SC2086
  [[ -z "${ids}" ]] || docker network rm ${ids} >/dev/null
}

remove() {
  local project
  project="$(env_value COMPOSE_PROJECT_NAME)"
  if ! is_linked_worktree || [[ "${project}" != "$(own_stack "${ROOT}")" ]]; then
    echo "No gateway of this worktree's own in .env. Nothing to remove."
    return 0
  fi
  if ! docker info >/dev/null 2>&1; then
    echo "Docker is not running. Nothing to remove."
    return 0
  fi
  remove_project "${project}"
  echo "Removed ${project} with its data volume."
}

# A worktree deleted before `remove` leaves its gateway behind, often only the data volume
# (teardown.sh keeps it). Such a stack is an mspc-wt-* project that no existing worktree of
# this repository names in its .env or owns by path. A worktree of another clone is only
# safe while its container exists: a bare volume carries no checkout label.
prune() {
  local project claimed live dir found=""
  if ! docker info >/dev/null 2>&1; then
    echo "Docker is not running. Nothing to prune."
    return 0
  fi
  claimed="$(git worktree list --porcelain | sed -n 's/^worktree //p' | while IFS= read -r dir; do
    [[ -d "${dir}" ]] || continue
    own_stack "$(cd "${dir}" && pwd -P)"
    echo
    sed -n 's/^[[:space:]]*COMPOSE_PROJECT_NAME=//p' "${dir}/.env" 2>/dev/null || true
  done)"
  while IFS= read -r project; do
    [[ "${project}" == mspc-wt-* ]] || continue
    if grep -qxF "${project}" <<< "${claimed}"; then continue; fi
    live=""
    while IFS= read -r dir; do
      if [[ -n "${dir}" && -d "${dir}" ]]; then live=1; fi
    done < <(docker ps -a --filter "label=com.docker.compose.project=${project}" \
               --format '{{.Label "com.docker.compose.project.working_dir"}}')
    [[ -z "${live}" ]] || continue
    found=1
    echo "Removing ${project}: no worktree uses it any more."
    remove_project "${project}"
  done < <({ docker ps -a --format '{{.Label "com.docker.compose.project"}}'
             docker volume ls --format '{{.Label "com.docker.compose.project"}}'; } | sort -u)
  [[ -n "${found}" ]] || echo "No orphaned gateways."
}

case "${1:-}" in
  prepare) prepare ;;
  remove) remove ;;
  prune) prune ;;
  *) echo "Usage: ops/worktree-stack.sh prepare|remove|prune" >&2; exit 2 ;;
esac
