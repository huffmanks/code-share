export type BackupSource =
  | {
      type: "local";
      path: string;
    }
  | {
      type: "volume";
      name: string;
      path?: string;
    };

export type FileBackupScope = {
  type: "files";
  name: string;
  source: BackupSource;
  strategy: "sync" | "archive";
  exclude?: Array<string>;
  retention?: number;
};

export type SqliteBackupScope = {
  type: "sqlite";
  name: string;
  source: BackupSource;
  retention?: number;
};

export type PostgresBackupScope = {
  type: "postgres";
  name: string;
  service: string;
  retention?: number;
};

export type MysqlBackupScope = {
  type: "mysql" | "mariadb";
  name: string;
  service: string;
  retention?: number;
};

export type BackupScope =
  FileBackupScope | SqliteBackupScope | PostgresBackupScope | MysqlBackupScope;

export type BackupConfig = {
  mode: "mirror" | "custom";
  basePath: string;
  appServices: Array<string>;
  backupDestPath: string;
  backupSrcDir?: string;
  excludedPaths?: Array<string>;
  scopes?: Array<BackupScope>;
};

function bashQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function bashArray(values: string[] = []): string {
  return values.map(bashQuote).join(" ");
}

function validateName(name: string): void {
  if (!/^[a-zA-Z0-9._-]+$/.test(name) || name === "." || name === "..") {
    throw new Error(`Invalid backup scope name: ${name}`);
  }
}

function validateRetention(retention: number | undefined): void {
  if (retention !== undefined && (!Number.isInteger(retention) || retention < 1)) {
    throw new Error("Scope retention must be a positive integer.");
  }
}

function sourceConfig(source: BackupSource): { type: string; name: string; path: string } {
  if (source.type === "local") {
    if (!source.path) {
      throw new Error("Local backup sources require a path.");
    }

    return {
      type: "local",
      name: "",
      path: source.path,
    };
  }

  if (!source.name) {
    throw new Error("Volume backup sources require a volume name.");
  }

  return {
    type: "volume",
    name: source.name,
    path: source.path ?? "",
  };
}

function generateFileScope(scope: FileBackupScope, index: number): string {
  const source = sourceConfig(scope.source);
  const keep = scope.retention ?? (scope.strategy === "sync" ? 1 : 3);
  const excludes = bashArray(scope.exclude);

  validateName(scope.name);
  validateRetention(scope.retention);

  return `
backup_scope_${index}() {
  local source_type=${bashQuote(source.type)}
  local source_name=${bashQuote(source.name)}
  local source_path=${bashQuote(source.path)}
  local destination="\${FULL_BACKUP_PATH}/files/${scope.name}"
  local stage
  stage=$(mktemp -d "\${FULL_BACKUP_PATH}/.stage.XXXXXX") || return 1

  if ! copy_scope_source "$source_type" "$source_name" "$source_path" "$stage"; then
    rm -rf "$stage"
    return 1
  fi

  if [[ ${bashQuote(scope.strategy)} == "sync" ]]; then
    local exclude_flags=()
    local excludes=(${excludes})

    for path in "\${excludes[@]}"; do
      exclude_flags+=(--exclude="$path")
    done

    mkdir -p "$destination/current"

    if ! run_logged rsync -avh --delete "\${exclude_flags[@]}" "$stage/" "$destination/current/"; then
      rm -rf "$stage"
      return 1
    fi

    rm -rf "$stage"
    return 0
  fi

  mkdir -p "$destination"

  local archive="\${destination}/${scope.name}_$(date +%Y%m%d_%H%M%S).tar.gz"
  local temporary="\${archive}.tmp.$$"
  local exclude_flags=()
  local excludes=(${excludes})

  for path in "\${excludes[@]}"; do
    exclude_flags+=(--exclude="$path")
  done

  if ! tar -czf "$temporary" -C "$stage" "\${exclude_flags[@]}" . 2>&1 | tee -a "$LOG_FILE"; then
    rm -rf "$stage" "$temporary"
    return 1
  fi

  rm -rf "$stage"

  if ! mv "$temporary" "$archive"; then
    rm -f "$temporary"
    return 1
  fi

  retain_backups "$destination" "${scope.name}_"*.tar.gz ${keep}
}
`;
}

function generateSqliteScope(scope: SqliteBackupScope, index: number): string {
  const source = sourceConfig(scope.source);
  const keep = scope.retention ?? 3;

  validateName(scope.name);
  validateRetention(scope.retention);

  return `
backup_scope_${index}() {
  local source_type=${bashQuote(source.type)}
  local source_name=${bashQuote(source.name)}
  local source_path=${bashQuote(source.path)}
  local destination="\${FULL_BACKUP_PATH}/databases/${scope.name}"
  local timestamp
  timestamp=$(date +%Y%m%d_%H%M%S)

  mkdir -p "$destination"

  local stage
  stage=$(mktemp -d "\${destination}/.stage.XXXXXX") || return 1

  local source_file
  local source_directory
  local mount_args=()

  if [[ "$source_type" == "local" ]]; then
    source_file="$source_path"

    if [[ "$source_file" != /* ]]; then
      source_file="\${BASE_PATH}/$source_file"
    fi

    if [[ ! -f "$source_file" ]]; then
      log "SQLite database not found: $source_file"
      rm -rf "$stage"
      return 1
    fi

    source_directory=$(dirname "$source_file")
    source_file=$(basename "$source_file")

    mount_args+=(--mount "type=bind,source=$source_directory,target=/source,readonly")
  else
    source_file="$source_path"

    if [[ -z "$source_file" ]]; then
      log "SQLite volume scope requires a database file path."
      rm -rf "$stage"
      return 1
    fi

    mount_args+=(--mount "type=volume,source=$source_name,target=/source,readonly")
  fi

  mount_args+=(--mount "type=bind,source=$stage,target=/backup")

  local output="\${stage}/${scope.name}.sqlite3"

  log "Backing up SQLite database: ${scope.name}"

  if ! run_logged docker run --rm \\
    --user "$(id -u):$(id -g)" \\
    "\${mount_args[@]}" \\
    python:3.13-alpine \\
    python -c 'import sqlite3,sys; src=sqlite3.connect(sys.argv[1]); dst=sqlite3.connect(sys.argv[2]); src.backup(dst); dst.close(); src.close()' \\
    "/source/$source_file" "/backup/${scope.name}.sqlite3"; then
    rm -rf "$stage"
    return 1
  fi

  local snapshot="\${destination}/\${timestamp}"
  if ! mv "$stage" "$snapshot"; then
    rm -rf "$stage"
    return 1
  fi

  retain_backups "$destination" "20"* ${keep}
}
`;
}

function generatePostgresScope(scope: PostgresBackupScope, index: number): string {
  const keep = scope.retention ?? 3;
  const user = '-U "\${POSTGRES_USER:-postgres}"';
  const database = '-d "${POSTGRES_DB:?POSTGRES_DB is not set}"';

  validateName(scope.name);
  validateRetention(scope.retention);

  const command = `pg_dump --format=custom --no-owner --no-acl ${user} ${database}`;

  return `
backup_scope_${index}() {
  local destination="\${FULL_BACKUP_PATH}/databases/${scope.name}"
  local timestamp
  timestamp=$(date +%Y%m%d_%H%M%S)

  mkdir -p "$destination"

  local temporary="\${destination}/.tmp.$$"
  local output="\${destination}/\${timestamp}.dump"

  log "Backing up PostgreSQL database: ${database}"

  if ! run_logged docker compose -f "$COMPOSE_FILE" exec -T ${bashQuote(scope.service)} \\
    sh -c ${bashQuote(command)} > "$temporary"; then
    rm -f "$temporary"
    return 1
  fi

  if ! mv "$temporary" "$output"; then
    rm -f "$temporary"
    return 1
  fi

  retain_backups "$destination" "*.dump" ${keep}
}
`;
}

function generateMysqlScope(scope: MysqlBackupScope, index: number): string {
  const keep = scope.retention ?? 3;

  const user = '--user="${MYSQL_USER:-${MARIADB_USER:-root}}"';
  const database =
    '--databases "${MYSQL_DATABASE:-${MARIADB_DATABASE:?MYSQL_DATABASE or MARIADB_DATABASE is not set}}"';

  const command = scope.type === "mariadb" ? "mariadb-dump" : "mysqldump";
  const shellCommand = `MYSQL_PWD="\${MYSQL_PASSWORD:-\${MARIADB_PASSWORD:-\${MYSQL_ROOT_PASSWORD:-\${MARIADB_ROOT_PASSWORD:-}}}}" exec ${command} ${user} --single-transaction --routines --triggers --events ${database}`;

  validateName(scope.name);
  validateRetention(scope.retention);

  return `
backup_scope_${index}() {
  local destination="\${FULL_BACKUP_PATH}/databases/${scope.name}"
  local timestamp
  timestamp=$(date +%Y%m%d_%H%M%S)

  mkdir -p "$destination"

  local temporary="\${destination}/.tmp.$$"
  local output="\${destination}/\${timestamp}.sql"

  log "Backing up ${scope.type} database: ${database}"

  if ! run_logged docker compose -f "$COMPOSE_FILE" exec -T ${bashQuote(scope.service)} \\
    sh -c ${bashQuote(shellCommand)} > "$temporary"; then
    rm -f "$temporary"
    return 1
  fi

  if ! mv "$temporary" "$output"; then
    rm -f "$temporary"
    return 1
  fi

  retain_backups "$destination" "*.sql" ${keep}
}
`;
}

function generateScope(scope: BackupScope, index: number): string {
  switch (scope.type) {
    case "files":
      return generateFileScope(scope, index);
    case "sqlite":
      return generateSqliteScope(scope, index);
    case "postgres":
      return generatePostgresScope(scope, index);
    case "mysql":
    case "mariadb":
      return generateMysqlScope(scope, index);
  }
}

export function stackBackupScriptGenerator(config: BackupConfig): string {
  const {
    mode,
    basePath,
    appServices,
    backupDestPath,
    backupSrcDir,
    excludedPaths = [],
    scopes = [],
  } = config;

  if (mode === "mirror" && !backupSrcDir) {
    throw new Error("backupSrcDir is required for mirror mode.");
  }

  if (mode === "custom" && scopes.length === 0) {
    throw new Error("Custom mode requires at least one backup scope.");
  }

  const names = new Set<string>();

  for (const scope of scopes) {
    validateName(scope.name);

    if (names.has(scope.name)) {
      throw new Error(`Duplicate backup scope name: ${scope.name}`);
    }

    names.add(scope.name);
  }

  const remoteMatch = /^([^:]+):(.+)$/s.exec(backupDestPath);

  if (!remoteMatch?.[1] || !remoteMatch[2]) {
    throw new Error("backupDestPath must use the host:path format.");
  }

  const [, sshHost, remotePath] = remoteMatch;

  const scopeFunctions = scopes.map(generateScope).join("\n");
  const scopeCalls = scopes.map((_, index) => `  backup_scope_${index} || return 1`).join("\n");

  const mirrorSource = backupSrcDir ? `${basePath}/${backupSrcDir.replace(/^\/+/, "")}` : "";

  return `#!/usr/bin/env bash

set -o pipefail
shopt -s nullglob

BASE_PATH=${bashQuote(basePath)}
ENV_FILE="\${BASE_PATH}/.env"
COMPOSE_FILE="\${BASE_PATH}/compose.yml"
APP_SERVICES=(${bashArray(appServices)})
BACKUP_DEST_PATH=${bashQuote(backupDestPath)}
FULL_BACKUP_PATH="\${BASE_PATH}/full-backups"
LOG_PATH="\${BASE_PATH}/backup_logs"
SSH_HOST=${bashQuote(sshHost)}
REMOTE_PATH=${bashQuote(remotePath)}
LOG_FILE=""
CONTAINER_STOPPED=false

EXCLUDED_PATHS=(${bashArray(excludedPaths)})

if [[ -f "$ENV_FILE" ]]; then
  set -a
  source "$ENV_FILE"
  set +a
fi

log() {
  printf '%s\\n' "$*" | tee -a "$LOG_FILE"
}

run_logged() {
  "$@" 2>&1 | tee -a "$LOG_FILE"
  local status=\${PIPESTATUS[0]}
  return "$status"
}

run_to_file() {
  local output="$1"
  shift
  "$@" > "$output" 2>> "$LOG_FILE"
}

stop_app() {
  log "Stopping app services..."

  if ! run_logged docker compose -f "$COMPOSE_FILE" stop "\${APP_SERVICES[@]}"; then
    return 1
  fi

  CONTAINER_STOPPED=true
}

start_app() {
  [[ "$CONTAINER_STOPPED" == true ]] || return 0

  log "Starting app services..."

  if run_logged docker compose -f "$COMPOSE_FILE" start "\${APP_SERVICES[@]}"; then
    CONTAINER_STOPPED=false
    return 0
  fi

  log "Failed to restart app services."
  return 1
}

prepare_remote() {
  run_logged ssh "$SSH_HOST" "mkdir -p $(printf '%q' "$REMOTE_PATH")"
}

sync_remote() {
  log "Syncing backups to remote destination..."
  run_logged rsync -avhP --delete "$FULL_BACKUP_PATH/" "$BACKUP_DEST_PATH"
}

retain_backups() {
  local directory="$1"
  local pattern="$2"
  local keep="$3"
  local entries=("$directory"/$pattern)
  local excess=$(("\${#entries[@]}" - keep))

  for ((i = 0; i < excess; i++)); do
    log "Removing old backup: \${entries[$i]}"
    rm -rf "\${entries[$i]}"
  done
}

copy_scope_source() {
  local source_type="$1"
  local source_name="$2"
  local source_path="$3"
  local destination="$4"

  mkdir -p "$destination"

  if [[ "$source_type" == "local" ]]; then
    local source="$source_path"

    if [[ "$source" != /* ]]; then
      source="\${BASE_PATH}/$source"
    fi

    if [[ ! -d "$source" ]]; then
      log "Backup source directory not found: $source"
      return 1
    fi

    cp -a "$source/." "$destination/"
    return $?
  fi

  local volume_path="/source"
  if [[ -n "$source_path" ]]; then
    volume_path="/source/$source_path"
  fi

  log "Reading Docker volume: $source_name"

  docker run --rm \\
    --mount "type=volume,source=$source_name,target=/source,readonly" \\
    alpine:3.21 \\
    tar -C "$volume_path" -cf - . | tar -C "$destination" -xf -
}

cleanup_logs() {
  local logs=("$LOG_PATH"/backup_*.log)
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
    log "=== $APP_SERVICE backup finished: $(date) (Exit code: $status) ==="
    cleanup_logs
  fi

  exit "$status"
}

${scopeFunctions}

main() {
  mkdir -p "$LOG_PATH" "$FULL_BACKUP_PATH"

  LOG_FILE="$LOG_PATH/backup_$(date +%Y%m%d_%H%M%S).log"
  log "=== $APP_SERVICE backup started: $(date) ==="

  if ! prepare_remote; then
    log "Failed to prepare remote destination."
    return 1
  fi

  case ${bashQuote(mode)} in
    mirror)
      local source=${bashQuote(mirrorSource)}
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

      if ! run_logged rsync -avhP --delete "\${exclude_flags[@]}" "$source/" "$BACKUP_DEST_PATH"; then
        return 1
      fi
      ;;

    custom)
      stop_app || return 1

${scopeCalls}

      sync_remote || return 1
      ;;

    *)
      log "Invalid backup mode."
      return 1
      ;;
  esac
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

main "$@"
`;
}
