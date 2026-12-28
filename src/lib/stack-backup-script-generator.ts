export type DatabaseConfig =
  | {
      type: "sqlite";
      name: string;
      path: string;
    }
  | {
      type: "postgres";
      name: string;
      service: string;
      database?: string;
    };

export type BackupConfig = {
  basePath: string;
  appServices: Array<string>;
  backupDestPath: string;
  backupSrcDir?: string;
  excludedPaths?: Array<string>;
  requireSudo?: boolean;
  databases?: Array<DatabaseConfig>;
  maxDatabaseBackups?: number;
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

function validateDatabaseConfig(config: BackupConfig): void {
  if (
    config.maxDatabaseBackups !== undefined &&
    (!Number.isInteger(config.maxDatabaseBackups) || config.maxDatabaseBackups < 1)
  ) {
    throw new Error("maxDatabaseBackups must be a positive integer.");
  }

  for (const database of config.databases ?? []) {
    if (!/^[a-zA-Z0-9._-]+$/.test(database.name)) {
      throw new Error(`Invalid database backup name: ${database.name}`);
    }
  }
}

function generateDatabaseConfig(databases: DatabaseConfig[] = []): string {
  const sqliteDatabases = databases.filter((database) => database.type === "sqlite");

  const postgresDatabases = databases.filter((database) => database.type === "postgres");

  return `
SQLITE_DATABASES=(${bashArray(
    sqliteDatabases.flatMap((database) => [database.name, database.path])
  )})

POSTGRES_DATABASES=(${bashArray(
    postgresDatabases.flatMap((database) => [
      database.name,
      database.service,
      database.database ?? "",
    ])
  )})

POSTGRES_SERVICES=(${bashArray([
    ...new Set(postgresDatabases.map((database) => database.service)),
  ])})

MAX_DATABASE_BACKUPS=${databases.length ? 7 : 7}
`;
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
STOPPED_SERVICES=()

stop_services() {
  local exclude_postgres="\${1:-false}"

  log "Checking app service states..."

  local running_services
  running_services=$(docker compose -f "$COMPOSE_FILE" ps --services --filter status=running) || {
    log "Failed to check app service states."
    return 1
  }

  local services_to_stop=()

  for service in "\${APP_SERVICES[@]}"; do
    [[ -n "$service" ]] || continue

    if [[ "$exclude_postgres" == true ]]; then
      local skip=false

      for postgres_service in "\${POSTGRES_SERVICES[@]}"; do
        if [[ "$service" == "$postgres_service" ]]; then
          skip=true
          break
        fi
      done

      [[ "$skip" == true ]] && continue
    fi

    if [[ $'\\n'"\$running_services"$'\\n' == *$'\\n'"\$service"$'\\n'* ]]; then
      services_to_stop+=("$service")
    fi
  done

  if (("\${#services_to_stop[@]}" == 0)); then
    log "No app services need stopping."
    return 0
  fi

  STOPPED_SERVICES+=("\${services_to_stop[@]}")

  log "Stopping app services..."

  run_logged docker compose -f "$COMPOSE_FILE" stop "\${services_to_stop[@]}"
}

stop_postgres() {
  local services_to_stop=()

  local running_services
  running_services=$(docker compose -f "$COMPOSE_FILE" ps --services --filter status=running) || {
    log "Failed to check PostgreSQL service states."
    return 1
  }

  for service in "\${POSTGRES_SERVICES[@]}"; do
    [[ -n "$service" ]] || continue

    if [[ $'\\n'"\$running_services"$'\\n' == *$'\\n'"\$service"$'\\n'* ]]; then
      services_to_stop+=("$service")
    fi
  done

  if (("\${#services_to_stop[@]}" == 0)); then
    return 0
  fi

  STOPPED_SERVICES+=("\${services_to_stop[@]}")

  log "Stopping PostgreSQL services..."

  run_logged docker compose -f "$COMPOSE_FILE" stop "\${services_to_stop[@]}"
}

start_app() {
  if (("\${#STOPPED_SERVICES[@]}" == 0)); then
    return 0
  fi

  log "Restarting previously running services..."

  if run_logged docker compose -f "$COMPOSE_FILE" start "\${STOPPED_SERVICES[@]}"; then
    STOPPED_SERVICES=()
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

${generateDatabaseConfig(operation === "backup" ? config.databases : []).replace(
  "MAX_DATABASE_BACKUPS=7",
  `MAX_DATABASE_BACKUPS=${config.maxDatabaseBackups ?? 7}`
)}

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

REQUIRE_SUDO=${config.requireSudo ?? false}

run_privileged() {
  if [[ "$REQUIRE_SUDO" == true ]]; then
    sudo "$@"
  else
    "$@"
  fi
}

${appServiceFunctions}

cleanup_logs() {
  local i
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

const databaseBackupFunctions = `
cleanup_database_backups() {
  local backup_dir="$1"
  local name="$2"
  local i
  local files=("$backup_dir/\${name}_"*.sql.gz)
  local excess=$(("\${#files[@]}" - MAX_DATABASE_BACKUPS))

  for ((i = 0; i < excess; i++)); do
    log "Removing old database backup: \${files[$i]}"
    run_privileged rm -f "\${files[$i]}"
  done
}

dump_databases() {
  local backup_dir="$1"
  local timestamp
  timestamp=$(date +%Y%m%d_%H%M%S)

  run_privileged mkdir -p "$backup_dir" || return 1

  for ((i = 0; i < \${#SQLITE_DATABASES[@]}; i += 2)); do
    local name="\${SQLITE_DATABASES[$i]}"
    local database_path="\${SQLITE_DATABASES[$((i + 1))]}"
    local dump_file="$backup_dir/\${name}_$timestamp.sql.gz"

    [[ "$database_path" == /* ]] || database_path="$BASE_PATH/$database_path"

    if [[ ! -f "$database_path" ]]; then
      log "SQLite database not found: $database_path"
      return 1
    fi

    log "Dumping SQLite database: $name"

    sqlite3 "$database_path" .dump 2>>"$LOG_FILE" | run_privileged sh -c 'gzip -c > "$1"' _ "$dump_file"
    local statuses=("\${PIPESTATUS[@]}")

    if (( statuses[0] != 0 || statuses[1] != 0 )); then
      run_privileged rm -f "$dump_file"
      log "Failed to dump SQLite database: $name"
      return 1
    fi

    cleanup_database_backups "$backup_dir" "$name"
  done

  for ((i = 0; i < \${#POSTGRES_DATABASES[@]}; i += 3)); do
    local name="\${POSTGRES_DATABASES[$i]}"
    local service="\${POSTGRES_DATABASES[$((i + 1))]}"
    local database="\${POSTGRES_DATABASES[$((i + 2))]}"
    local dump_file="$backup_dir/\${name}_$timestamp.sql.gz"

    local pg_dump_command='export PGPASSWORD="\${POSTGRES_PASSWORD:-\${DB_PASSWORD:-}}"; pg_dump -U "\${POSTGRES_USER:-\${DB_USERNAME:-postgres}}"'

    if [[ -n "$database" ]]; then
      pg_dump_command+=" -d $(printf '%q' "$database")"
    else
      pg_dump_command+=' -d "\${POSTGRES_DB:-\${DB_DATABASE_NAME:-\${POSTGRES_USER:-\${DB_USERNAME:-postgres}}}}"'
    fi

    log "Dumping PostgreSQL database: $name"

    docker compose -f "$COMPOSE_FILE" exec -T "$service" sh -c "$pg_dump_command" 2>>"$LOG_FILE" | gzip -c > "$dump_file"
    local statuses=("\${PIPESTATUS[@]}")

    if (( statuses[0] != 0 || statuses[1] != 0 )); then
      rm -f "$dump_file"
      log "Failed to dump PostgreSQL database: $name"
      return 1
    fi

    cleanup_database_backups "$backup_dir" "$name"
  done
}
`;

export function stackBackupScriptGenerator(config: BackupConfig): string {
  validateDatabaseConfig(config);

  const { backupSrcDir } = config;
  const srcConfig = getSourceConfig(backupSrcDir);

  return formatScript(`${generateCommonConfig(config, "backup")}

EXCLUDED_PATHS=(${bashArray(config.excludedPaths)})

${databaseBackupFunctions}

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

  stop_services true || return 1

  if ! dump_databases "\${source%/}/backups"; then
    return 1
  fi

  stop_postgres || return 1

  if ! run_logged run_privileged rsync -avhP --delete "\${exclude_flags[@]}" "\${source%/}${srcConfig.sourceSuffix}" "$BACKUP_DEST_PATH"; then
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

  stop_services false || return 1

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

function generatePostgresRestoreConfig(databases: DatabaseConfig[]): string {
  const postgresDatabases = databases.filter(
    (database): database is Extract<DatabaseConfig, { type: "postgres" }> =>
      database.type === "postgres"
  );

  return `
POSTGRES_DATABASES=(${bashArray(
    postgresDatabases.flatMap((database) => [
      database.name,
      database.service,
      database.database ?? "",
    ])
  )})

POSTGRES_SERVICES=(${bashArray([
    ...new Set(postgresDatabases.map((database) => database.service)),
  ])})
`;
}

const postgresRestoreFunctions = `
RESTORE_STARTED_DATABASE_SERVICES=()

restore_postgres_databases() {
  local backup_dir="$1"
  local i

  for ((i = 0; i < \${#POSTGRES_DATABASES[@]}; i += 3)); do
    local name="\${POSTGRES_DATABASES[$i]}"
    local service="\${POSTGRES_DATABASES[$((i + 1))]}"
    local configured_database="\${POSTGRES_DATABASES[$((i + 2))]}"

    local username="\${POSTGRES_USER:-\${DB_USERNAME:-postgres}}"
    local password="\${POSTGRES_PASSWORD:-\${DB_PASSWORD:-}}"
    local database="\${configured_database:-\${POSTGRES_DB:-\${DB_DATABASE_NAME:-$username}}}"

    if [[ -z "$password" ]]; then
      log "PostgreSQL password is not set for database: $name"
      return 1
    fi

    if [[ "$database" == "postgres" || "$database" == "template0" || "$database" == "template1" ]]; then
      log "Refusing to restore a system database: $database"
      return 1
    fi

    local candidates
    mapfile -t candidates < <(
      find "$backup_dir" -maxdepth 1 -type f -name "\${name}_*.sql.gz" | sort -r
    )

    if (("\${#candidates[@]}" == 0)); then
      log "No database backups found for: $name"
      return 1
    fi

    local backup_file="\${candidates[0]}"

    if [[ ! -f "$backup_file" ]]; then
      log "Database backup file not found: $backup_file"
      return 1
    fi

    log "Restoring PostgreSQL database: $database"
    log "Database service: $service"
    log "Backup file: $backup_file"

    local running_services
    running_services=$(docker compose -f "$COMPOSE_FILE" ps --services --filter status=running) || {
      log "Failed to check database service state."
      return 1
    }

    if [[ $'\\n'"\$running_services"$'\\n' != *$'\\n'"\$service"$'\\n'* ]]; then
      if [[ "$DRY_RUN" == true ]]; then
        log "[dry-run] docker compose -f $COMPOSE_FILE up -d $service"
      else
        run_logged docker compose -f "$COMPOSE_FILE" up -d "$service" || return 1
        RESTORE_STARTED_DATABASE_SERVICES+=("$service")
      fi
    fi

    if [[ "$DRY_RUN" == true ]]; then
      log "[dry-run] Wait for PostgreSQL readiness: $service"
      log "[dry-run] Recreate database: $database"
      log "[dry-run] gunzip -c $backup_file | docker compose exec -T -e PGPASSWORD=*** $service psql -U $username -d $database -v ON_ERROR_STOP=1"
      continue
    fi

    local ready=false

    for ((attempt = 1; attempt <= 30; attempt++)); do
      if docker compose -f "$COMPOSE_FILE" exec -T \\
        -e "PGPASSWORD=$password" "$service" \\
        pg_isready -U "$username" -d postgres >/dev/null 2>&1; then
        ready=true
        break
      fi

      sleep 2
    done

    if [[ "$ready" != true ]]; then
      log "PostgreSQL did not become ready: $service"
      return 1
    fi

    if ! run_logged docker compose -f "$COMPOSE_FILE" exec -T \\
      -e "PGPASSWORD=$password" "$service" \\
      psql -U "$username" -d postgres -v ON_ERROR_STOP=1 \\
      -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '\${database}' AND pid <> pg_backend_pid();" \\
      -c "DROP DATABASE IF EXISTS \\"\${database}\\";" \\
      -c "CREATE DATABASE \\"\${database}\\" OWNER \\"\${username}\\";"; then
      log "Failed to recreate database: $database"
      return 1
    fi

    gunzip -c "$backup_file" 2>>"$LOG_FILE" | \\
      docker compose -f "$COMPOSE_FILE" exec -T \\
        -e "PGPASSWORD=$password" "$service" \\
        psql -U "$username" -d "$database" -v ON_ERROR_STOP=1 2>&1 | tee -a "$LOG_FILE"

    local statuses=("\${PIPESTATUS[@]}")

    if (( statuses[0] != 0 || statuses[1] != 0 || statuses[2] != 0 )); then
      log "Failed to import database: $database"
      return 1
    fi

    log "Database restored successfully: $database"
  done
}
`;

export function stackPostgresRestoreScriptGenerator(config: BackupConfig): string {
  validateDatabaseConfig(config);

  const postgresDatabases = (config.databases ?? []).filter(
    (database) => database.type === "postgres"
  );

  if (postgresDatabases.length === 0) {
    throw new Error("PostgreSQL restore requires at least one PostgreSQL database.");
  }

  const srcConfig = getSourceConfig(config.backupSrcDir);

  return formatScript(`${generateCommonConfig(config, "restore")}

${generatePostgresRestoreConfig(postgresDatabases)}

DRY_RUN="\${DRY_RUN:-false}"

${postgresRestoreFunctions}

cleanup() {
  local status=$?
  trap - EXIT

  if [[ "$DRY_RUN" != true && "\${#RESTORE_STARTED_DATABASE_SERVICES[@]}" -gt 0 ]]; then
    log "Stopping database services started by this script..."
    run_logged docker compose -f "$COMPOSE_FILE" stop "\${RESTORE_STARTED_DATABASE_SERVICES[@]}" || {
      [[ "$status" -ne 0 ]] || status=1
    }
  fi

  if ! start_app; then
    [[ "$status" -ne 0 ]] || status=1
  fi

  if [[ -n "$LOG_FILE" ]]; then
    log "=== PostgreSQL restore finished: $(date) (Exit code: $status) ==="
    cleanup_logs
  fi

  exit "$status"
}

main() {
  mkdir -p "$LOG_PATH"

  log "=== PostgreSQL restore started: $(date) ==="

  local source=${bashQuote(srcConfig.path)}
  [[ "$source" == /* ]] || source="\${BASE_PATH}/$source"

  local backup_dir="\${source%/}/backups"

  if [[ ! -d "$backup_dir" ]]; then
    log "Database backup directory not found: $backup_dir"
    return 1
  fi

  if [[ "$DRY_RUN" == true ]]; then
    log "[dry-run] Would stop running app services (excluding PostgreSQL)."
  else
    stop_services true || return 1
  fi

  restore_postgres_databases "$backup_dir" || return 1

  log "PostgreSQL restore completed."
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

main "$@"
`);
}
