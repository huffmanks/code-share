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
  requireSudo?: boolean;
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

function getMirrorSourceConfig(backupSrcDir?: string) {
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

  const scopeFunctions = scopes.map(generateScope).join("\n");
  const scopeCalls = scopes.map((_, index) => `  backup_scope_${index} || return 1`).join("\n");

  const mirror = getMirrorSourceConfig(backupSrcDir);

  return formatScript(`#!/usr/bin/env bash

set -o pipefail
shopt -s nullglob

${expandHomeFunction}

BASE_PATH=$(expand_home ${bashQuote(basePath)})
ENV_FILE="\${BASE_PATH}/.env"
COMPOSE_FILE="\${BASE_PATH}/compose.yml"
APP_SERVICES=(${bashArray(appServices)})
BACKUP_DEST_PATH=${bashQuote(backupDestPath)}
SSH_HOST=""
LOG_PATH="\${BASE_PATH}/backup_logs"
LOG_FILE="\${LOG_PATH}/backup_$(date +%Y%m%d_%H%M%S).log"
CONTAINER_STOPPED=false

EXCLUDED_PATHS=(${bashArray(excludedPaths)})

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

run_to_file() {
  local output="$1"
  shift
  "$@" > "$output" 2>> "$LOG_FILE"
}

${appServiceFunctions}

prepare_remote() {
  if [[ -n "$SSH_HOST" ]]; then
    local remote_path="\${BACKUP_DEST_PATH#*:}"
    run_logged ssh "$SSH_HOST" "mkdir -p $(printf '%q' "$remote_path")"
  else
    mkdir -p "$BACKUP_DEST_PATH"
  fi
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
    log "=== $APP_SERVICES backup finished: $(date) (Exit code: $status) ==="
    cleanup_logs
  fi

  exit "$status"
}

${scopeFunctions}

main() {
  mkdir -p "$LOG_PATH"

  log "=== $APP_SERVICES backup started: $(date) ==="

  if ! prepare_remote; then
    log "Failed to prepare remote destination."
    return 1
  fi

  case ${bashQuote(mode)} in
    mirror)
      local source=${bashQuote(mirror.path)}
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

      if ! run_logged rsync -avhP --delete "\${exclude_flags[@]}" "\${source%/}${mirror.sourceSuffix}" "$BACKUP_DEST_PATH"; then
        return 1
      fi
      ;;

    custom)
      FULL_BACKUP_PATH="\${BASE_PATH}/full-backups"
      mkdir -p "$FULL_BACKUP_PATH"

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
`);
}

export function generateRestoreScope(scope: BackupScope, index: number): string {
  validateName(scope.name);

  const directory = scope.type === "files" ? `files/${scope.name}` : `databases/${scope.name}`;

  const kind = scope.type === "files" ? scope.strategy : scope.type;

  if (scope.type === "files" || scope.type === "sqlite") {
    const source = sourceConfig(scope.source);

    return `
restore_scope_${index}() {
  local source_type=${bashQuote(source.type)}
  local source_name=${bashQuote(source.name)}
  local source_path=${bashQuote(source.path)}
  local backup_directory="\${BACKUP_DEST_PATH#*:}/${directory}"
  local kind=${bashQuote(kind)}
  local selected
  local stage

  selected=$(select_backup "$backup_directory" "$kind") || return $?
  stage=$(mktemp -d) || return 1

  if ! fetch_backup "$selected" "$stage"; then
    rm -rf "$stage"
    return 1
  fi

  local backup
  backup="$stage/$(basename "$selected")"

  case ${bashQuote(scope.type)} in
    files)
      if [[ "$kind" == "sync" ]]; then
        if [[ "$source_type" == "local" ]]; then
          local destination="$source_path"

          [[ "$destination" == /* ]] || destination="\${BASE_PATH}/$destination"
          mkdir -p "$destination"

          run_logged rsync -avh "$backup/" "$destination/"
        else
          local volume_path="/volume"
          [[ -z "$source_path" ]] || volume_path="/volume/$source_path"

          tar -C "$backup" -cf - . | run_logged docker run --rm -i \\
            --mount "type=volume,source=$source_name,target=/volume" \\
            alpine:3.21 sh -c "mkdir -p '$volume_path' && tar -C '$volume_path' -xf -"
        fi
      else
        if [[ "$source_type" == "local" ]]; then
          local destination="$source_path"

          [[ "$destination" == /* ]] || destination="\${BASE_PATH}/$destination"
          mkdir -p "$destination"

          run_logged tar -xzf "$backup" -C "$destination"
        else
          local volume_path="/volume"
          [[ -z "$source_path" ]] || volume_path="/volume/$source_path"

          run_logged docker run --rm -i \\
            --mount "type=volume,source=$source_name,target=/volume" \\
            --mount "type=bind,source=$backup,target=/backup/archive.tar.gz,readonly" \\
            alpine:3.21 sh -c "mkdir -p '$volume_path' && tar -xzf /backup/archive.tar.gz -C '$volume_path'"
        fi
      fi
      ;;

    sqlite)
      if [[ "$source_type" == "local" ]]; then
        local destination="$source_path"

        [[ "$destination" == /* ]] || destination="\${BASE_PATH}/$destination"
        mkdir -p "$(dirname "$destination")"

        run_logged cp -f "$backup" "$destination"
      else
        if [[ -z "$source_path" ]]; then
          log "SQLite volume scope requires a database file path."
          rm -rf "$stage"
          return 1
        fi

        run_logged docker run --rm \\
          --mount "type=volume,source=$source_name,target=/volume" \\
          --mount "type=bind,source=$backup,target=/backup/database.sqlite3,readonly" \\
          alpine:3.21 cp /backup/database.sqlite3 "/volume/$source_path"
      fi
      ;;
  esac

  local status=$?
  rm -rf "$stage"
  return "$status"
}
`;
  }

  if (scope.type === "postgres") {
    return `
restore_scope_${index}() {
  local backup_directory="\${BACKUP_DEST_PATH#*:}/${directory}"
  local selected
  local stage

  selected=$(select_backup "$backup_directory" "postgres") || return $?
  stage=$(mktemp -d) || return 1

  if ! fetch_backup "$selected" "$stage"; then
    rm -rf "$stage"
    return 1
  fi

  local backup="$stage/$(basename "$selected")"

  log "Restoring PostgreSQL database: ${scope.name}"

  if ! run_logged docker compose -f "$COMPOSE_FILE" exec -T ${bashQuote(scope.service)} \\
    sh -c 'pg_restore --clean --if-exists --no-owner --no-acl -U "\${POSTGRES_USER:-postgres}" -d "\${POSTGRES_DB:?POSTGRES_DB is not set}"' < "$backup"; then
    rm -rf "$stage"
    return 1
  fi

  rm -rf "$stage"
}
`;
  }

  if (scope.type === "mysql" || scope.type === "mariadb") {
    const command = scope.type === "mariadb" ? "mariadb" : "mysql";

    return `
restore_scope_${index}() {
  local backup_directory="\${BACKUP_DEST_PATH#*:}/${directory}"
  local selected
  local stage

  selected=$(select_backup "$backup_directory" "mysql") || return $?
  stage=$(mktemp -d) || return 1

  if ! fetch_backup "$selected" "$stage"; then
    rm -rf "$stage"
    return 1
  fi

  local backup="$stage/$(basename "$selected")"

  log "Restoring ${scope.type} database: ${scope.name}"

  if ! run_logged docker compose -f "$COMPOSE_FILE" exec -T ${bashQuote(scope.service)} \\
    sh -c 'MYSQL_PWD="\${MYSQL_PASSWORD:-\${MARIADB_PASSWORD:-\${MYSQL_ROOT_PASSWORD:-\${MARIADB_ROOT_PASSWORD:-}}}}" exec ${command} --user="\${MYSQL_USER:-\${MARIADB_USER:-root}}"' < "$backup"; then
    rm -rf "$stage"
    return 1
  fi

  rm -rf "$stage"
}
`;
  }

  return "";
}

export function stackRestoreScriptGenerator(config: BackupConfig): string {
  const {
    mode,
    basePath,
    appServices,
    backupDestPath,
    backupSrcDir,
    requireSudo,
    scopes = [],
  } = config;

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

  const scopeFunctions = scopes.map(generateRestoreScope).join("\n");
  const scopeChoices = scopes
    .map((scope, index) => `${index}\t${scope.name} (${scope.type})`)
    .join("\n");

  const scopeCases = scopes.map((_, index) => `    ${index}) restore_scope_${index} ;;`).join("\n");

  const mirror = getMirrorSourceConfig(backupSrcDir);

  const restoreCase =
    mode === "mirror"
      ? `
    mirror)
      local source=${bashQuote(mirror.path)}
      [[ "$source" == /* ]] || source="\${BASE_PATH}/$source"

      local backup_source
      local backup_path="\${BACKUP_DEST_PATH#*:}"
      local remote_backup_path="\${backup_path%/}${mirror.backupPathSuffix}"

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
      ;;
`
      : `
    custom)
      local selected_scope

      selected_scope=$(
        fzf --with-nth=2 --height=~50% --reverse --border \\
          --prompt="Select restore scope: " <<'RESTORE_SCOPES'
${scopeChoices}
RESTORE_SCOPES
      ) || return $?

      local scope_index="\${selected_scope%%$'\\t'*}"

      stop_app || return 1

      case "$scope_index" in
${scopeCases}
        *)
          log "Invalid restore scope."
          return 1
          ;;
      esac
      ;;
`;

  return formatScript(`#!/usr/bin/env bash

set -o pipefail
shopt -s nullglob

${expandHomeFunction}

BASE_PATH=$(expand_home ${bashQuote(basePath)})
ENV_FILE="\${BASE_PATH}/.env"
COMPOSE_FILE="\${BASE_PATH}/compose.yml"
APP_SERVICES=(${bashArray(appServices)})
BACKUP_DEST_PATH=${bashQuote(backupDestPath)}
SSH_HOST=""
REQUIRE_SUDO=${requireSudo ?? false}
LOG_PATH="\${BASE_PATH}/backup_logs"
LOG_FILE="\${LOG_PATH}/restore_$(date +%Y%m%d_%H%M%S).log"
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

run_privileged() {
  if [[ "$REQUIRE_SUDO" == true ]]; then
    sudo "$@"
  else
    "$@"
  fi
}

${appServiceFunctions}

cleanup_logs() {
  local logs=("$LOG_PATH"/restore_*.log)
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
    log "=== Restore finished: $(date) (Exit code: $status) ==="
    cleanup_logs
  fi

  exit "$status"
}

list_backups() {
  local directory="$1"
  local kind="$2"
  local command

  case "$kind" in
    sync)
      command="find \$(printf '%q' "$directory") -mindepth 1 -maxdepth 1 -type d -name current -print"
      ;;
    archive)
      command="find \$(printf '%q' "$directory") -mindepth 1 -maxdepth 1 -type f -name '*.tar.gz' -print"
      ;;
    sqlite)
      command="find \$(printf '%q' "$directory") -mindepth 2 -maxdepth 2 -type f -name '*.sqlite3' -print"
      ;;
    postgres)
      command="find \$(printf '%q' "$directory") -mindepth 1 -maxdepth 1 -type f -name '*.dump' -print"
      ;;
    mysql)
      command="find \$(printf '%q' "$directory") -mindepth 1 -maxdepth 1 -type f -name '*.sql' -print"
      ;;
    *)
      return 1
      ;;
  esac

  if [[ -n "$SSH_HOST" ]]; then
    ssh "$SSH_HOST" "$command"
  else
    eval "$command"
  fi
}

select_backup() {
  local directory="$1"
  local kind="$2"
  local backups

  backups=$(list_backups "$directory" "$kind") || return 1

  if [[ -z "$backups" ]]; then
    log "No backups found in: $directory"
    return 1
  fi

  printf '%s\\n' "$backups" | sort -r | fzf \\
    --height=~50% \\
    --reverse \\
    --border \\
    --prompt="Select backup version: "
}

fetch_backup() {
  local selected="$1"
  local destination="$2"

  if [[ -n "$SSH_HOST" ]]; then
    if [[ "$selected" == */current ]]; then
      mkdir -p "$destination/backup"
      run_logged rsync -avhP "$SSH_HOST:$selected/" "$destination/backup/"
    else
      run_logged rsync -avhP "$SSH_HOST:$selected" "$destination/"
    fi
  else
    if [[ -d "$selected" ]]; then
      mkdir -p "$destination/backup"
      run_logged rsync -avhP "$selected/" "$destination/backup/"
    else
      run_logged cp "$selected" "$destination/"
    fi
  fi
}

${scopeFunctions}

main() {
  mkdir -p "$LOG_PATH"

  log "=== Restore started: $(date) ==="

  case ${bashQuote(mode)} in
  ${restoreCase}
      *)
        log "Invalid restore mode."
        return 1
        ;;
  esac
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

main "$@"
`);
}
