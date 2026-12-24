#!/bin/bash
set -euo pipefail

LOCAL_SRC_PATH="" # change to base source location of local backups
REMOTE_DEST_PATH="" # change to base destination location of remote backups

# Optional: exclude scratch/temp/unrelated folders from the whole-dir sync
EXCLUDES=(
  # "--exclude=tmp/"
  # "--exclude=*.part"
)

rsync_opts=(-avh --delete)
if ((${#EXCLUDES[@]} > 0)); then
  rsync_opts+=("${EXCLUDES[@]}")
fi

echo "=== Checking: $LOCAL_SRC_PATH -> $REMOTE_DEST_PATH ==="

if ! dry_out=$(rsync -in "${rsync_opts[@]}" "$LOCAL_SRC_PATH" "$REMOTE_DEST_PATH" 2>&1); then
  echo "Dry-run failed for $LOCAL_SRC_PATH -> $REMOTE_DEST_PATH:" >&2
  printf '%s\n' "$dry_out" >&2
  exit 1
fi

deletions=$(printf '%s\n' "$dry_out" | grep -E '(\*?deleting[[:space:]]|:[[:space:]]deleting$)' || true)

if [[ -z "$deletions" ]]; then
  echo "Nothing to delete. Running sync..."
  rsync -P "${rsync_opts[@]}" "$LOCAL_SRC_PATH" "$REMOTE_DEST_PATH"
else
  echo "The following items will be DELETED on destination:"
  printf '%s\n' "$deletions"
  echo ""
  read -r -p "Proceed with real sync (including deletions) for $REMOTE_DEST_PATH? [y/N] " reply < /dev/tty || reply=""
  case "$reply" in
    [yY]|[yY][eE][sS])
      rsync -P "${rsync_opts[@]}" "$LOCAL_SRC_PATH" "$REMOTE_DEST_PATH"
      ;;
    *)
      echo "Skipped $LOCAL_SRC_PATH -> $REMOTE_DEST_PATH"
      ;;
  esac
fi
