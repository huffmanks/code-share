export type BackupConfig = {
  basePath: string;
  appServices: Array<string>;
  backupDestPath: string;
  backupSrcDir?: string;
  excludedPaths?: Array<string>;
  requireSudo?: boolean;
};

function bashQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function bashArray(values: string[] = []): string {
  return values.map(bashQuote).join(" ");
}

function getSourceConfig(backupSrcDir?: string) {
  const path = backupSrcDir?.replace(/^\/+/, "") ?? "";
  const isBasePath = path === "";

  return {
    path,
    sourceSuffix: isBasePath ? "/" : "",
    backupPathSuffix: isBasePath ? "" : '/$(basename "$source")',
  };
}

function formatScript(script: string): string {
  return `${script
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd()}\n`;
}

const expandHomeFunction = `
expand_home() {
  case "$1" in
    '$HOME')
      printf '%s\\n' "$HOME"
      ;;
    '$HOME/'*)
      printf '%s\\n' "$HOME/\${1#'$HOME/'}"
      ;;
    *)
      printf '%s\\n' "$1"
      ;;
  esac
}

resolve_backup_dest() {
  if [[ "$BACKUP_DEST_PATH" =~ ^([^/:]+):(.+)$ ]]; then
    SSH_HOST="\${BASH_REMATCH[1]}"
    local remote_path="\${BASH_REMATCH[2]}"

    case "$remote_path" in
      '$HOME'|'$HOME/'*)
        local remote_home
        remote_home=$(ssh "$SSH_HOST" 'printf "%s" "$HOME"') || {
          printf '%s\\n' "Failed to determine remote home directory." >&2
          return 1
        }

        if [[ "$remote_path" == '$HOME' ]]; then
          remote_path="$remote_home"
        else
          remote_path="$remote_home/\${remote_path#'$HOME/'}"
        fi

        BACKUP_DEST_PATH="$SSH_HOST:$remote_path"
        ;;
    esac
  else
    BACKUP_DEST_PATH=$(expand_home "$BACKUP_DEST_PATH")
  fi
}
`;

const appServiceFunctions = `
RUNNING_SERVICES=()

stop_app() {
  log "Checking app service states..."

  local running_services
  running_services=$(docker compose -f "$COMPOSE_FILE" ps --services --filter status=running) || {
    log "Failed to check app service states."
    return 1
  }

  RUNNING_SERVICES=()

  for service in "\${APP_SERVICES[@]}"; do
    if [[ $'\\n'"\$running_services"$'\\n' == *$'\\n'"\$service"$'\\n'* ]]; then
      RUNNING_SERVICES+=("\$service")
    fi
  done

  if (("\${#RUNNING_SERVICES[@]}" == 0)); then
    log "No app services are running. Nothing to stop."
    return 0
  fi

  log "Stopping running app services..."

  CONTAINER_STOPPED=true

  if ! run_logged docker compose -f "$COMPOSE_FILE" stop "\${RUNNING_SERVICES[@]}"; then
    return 1
  fi
}

start_app() {
  [[ "$CONTAINER_STOPPED" == true ]] || return 0

  log "Restarting previously running app services..."

  if run_logged docker compose -f "$COMPOSE_FILE" start "\${RUNNING_SERVICES[@]}"; then
    CONTAINER_STOPPED=false
    RUNNING_SERVICES=()
    return 0
  fi

  log "Failed to restart services."
  return 1
}
`;

function generateCommonConfig(config: BackupConfig, operation: "backup" | "restore"): string {
  return `
#!/usr/bin/env bash

set -o pipefail
shopt -s nullglob

${expandHomeFunction}

BASE_PATH=$(expand_home ${bashQuote(config.basePath)})
ENV_FILE="\${BASE_PATH}/.env"
COMPOSE_FILE="\${BASE_PATH}/compose.yml"
APP_SERVICES=(${bashArray(config.appServices)})
SSH_HOST=""
BACKUP_DEST_PATH=${bashQuote(config.backupDestPath)}
LOG_PATH="\${BASE_PATH}/backup_logs"
LOG_FILE="\${LOG_PATH}/${operation}_$(date +%Y%m%d_%H%M%S).log"
CONTAINER_STOPPED=false

if [[ -f "$ENV_FILE" ]]; then
  set -a
  source "$ENV_FILE"
  set +a
fi

resolve_backup_dest || exit 1

log() {
  printf '%s\\n' "$*" | tee -a "$LOG_FILE"
}

run_logged() {
  "$@" 2>&1 | tee -a "$LOG_FILE"
  local status=\${PIPESTATUS[0]}
  return "$status"
}

${appServiceFunctions}

cleanup_logs() {
  local logs=("$LOG_PATH"/${operation}_*.log)
  local excess=$(("\${#logs[@]}" - 7))

  for ((i = 0; i < excess; i++)); do
    rm -f "\${logs[$i]}"
  done
}

cleanup() {
  local status=$?
  trap - EXIT

  if ! start_app; then
    [[ "$status" -ne 0 ]] || status=1
  fi

  if [[ -n "$LOG_FILE" ]]; then
    log "=== ${operation === "backup" ? "${APP_SERVICES[*]} backup" : "Restore"} finished: $(date) (Exit code: $status) ==="
    cleanup_logs
  fi

  exit "$status"
}
`;
}

export function stackBackupScriptGenerator(config: BackupConfig): string {
  const { backupSrcDir } = config;

  const srcConfig = getSourceConfig(backupSrcDir);

  return formatScript(`${generateCommonConfig(config, "backup")}

EXCLUDED_PATHS=(${bashArray(config.excludedPaths)})

prepare_remote() {
  if [[ -n "$SSH_HOST" ]]; then
    local remote_path="\${BACKUP_DEST_PATH#*:}"
    run_logged ssh "$SSH_HOST" "mkdir -p $(printf '%q' "$remote_path")"
  else
    mkdir -p "$BACKUP_DEST_PATH"
  fi
}

main() {
  mkdir -p "$LOG_PATH"

  log "=== \${APP_SERVICES[*]} backup started: $(date) ==="

  if ! prepare_remote; then
    log "Failed to prepare remote destination."
    return 1
  fi

  local source=${bashQuote(srcConfig.path)}
  local exclude_flags=()

  if [[ "$source" != /* ]]; then
    source="\${BASE_PATH}/$source"
  fi

  if [[ ! -d "$source" ]]; then
    log "Backup source directory not found: $source"
    return 1
  fi

  for path in "\${EXCLUDED_PATHS[@]}"; do
    exclude_flags+=(--exclude="$path")
  done

  stop_app || return 1

  if ! run_logged rsync -avhP --delete "\${exclude_flags[@]}" "\${source%/}${srcConfig.sourceSuffix}" "$BACKUP_DEST_PATH"; then
    return 1
  fi
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

main "$@"
`);
}

export function stackRestoreScriptGenerator(config: BackupConfig): string {
  const srcConfig = getSourceConfig(config.backupSrcDir);

  return formatScript(`${generateCommonConfig(config, "restore")}

REQUIRE_SUDO=${config.requireSudo ?? false}

run_privileged() {
  if [[ "$REQUIRE_SUDO" == true ]]; then
    sudo "$@"
  else
    "$@"
  fi
}

main() {
  mkdir -p "$LOG_PATH"

  log "=== Restore started: $(date) ==="

  local source=${bashQuote(srcConfig.path)}
  [[ "$source" == /* ]] || source="\${BASE_PATH}/$source"

  local backup_source
  local backup_path="\${BACKUP_DEST_PATH#*:}"
  local remote_backup_path="\${backup_path%/}${srcConfig.backupPathSuffix}"

  if [[ -n "$SSH_HOST" ]]; then
    backup_source="$SSH_HOST:$remote_backup_path"
  else
    backup_source="$remote_backup_path"
  fi

  log "Restoring mirror backup to: $source"

  stop_app || return 1

  if [[ -n "$SSH_HOST" ]]; then
    if [[ "$REQUIRE_SUDO" == true ]]; then
      run_logged run_privileged rsync -avhP \\
        -e "ssh -F $HOME/.ssh/config" \\
        --rsync-path="sudo rsync" \\
        "$backup_source/" "$source/"
    else
      run_logged rsync -avhP \\
        "$backup_source/" "$source/"
    fi
  else
    run_logged run_privileged rsync -avhP \\
      "$backup_source/" "$source/"
  fi
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

main "$@"
`);
}
