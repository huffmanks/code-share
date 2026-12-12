#!/bin/bash
set -euo pipefail

LOCAL_SRC_PATH="" # change to base source location of local backups
REMOTE_SSH_HOST="" # change to remote host in ssh config e.g. rpi
REMOTE_DEST_PATH="" # change to base destination location of remote backups
BACKUP_DIRS=("echo-link" "immich" "jellyfin") # add/modify backup dirs
TARGETS=()

for entry in "${BACKUP_DIRS[@]}"; do
  TARGETS+=("${LOCAL_SRC_PATH}/${entry}/|${REMOTE_SSH_HOST}:${REMOTE_DEST_PATH}/${entry}/")
done

for target in "${TARGETS[@]}"; do
  src="${target%%|*}"
  dst="${target##*|}"

  echo "=== Checking: $src -> $dst ==="

  if ! dry_out=$(rsync -avhin --delete "$src" "$dst" 2>&1); then
    echo "Dry-run failed for $src -> $dst:" >&2
    printf '%s\n' "$dry_out" >&2
    exit 1
  fi

  deletions=$(printf '%s\n' "$dry_out" | grep -E '(\*?deleting[[:space:]]|:[[:space:]]deleting$)' || true)

  if [[ -z "$deletions" ]]; then
    echo "Nothing to delete. Running sync..."
    rsync -avhP --delete "$src" "$dst"
  else
    echo "The following items will be DELETED on destination:"
    printf '%s\n' "$deletions"
    echo ""
    read -r -p "Proceed with real sync (including deletions) for $dst? [y/N] " reply < /dev/tty || reply=""
    case "$reply" in
      [yY]|[yY][eE][sS])
        rsync -avhP --delete "$src" "$dst"
        ;;
      *)
        echo "Skipped $src -> $dst"
        ;;
    esac
  fi

  echo ""
done
