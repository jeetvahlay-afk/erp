#!/usr/bin/env sh
set -eu

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${1:?Usage: ./scripts/restore.sh <backup-dump-file>}"

BACKUP_FILE="$1"
if [ ! -f "$BACKUP_FILE" ]; then
  echo "Backup file not found: $BACKUP_FILE" >&2
  exit 1
fi

if [ "${CONFIRM_RESTORE:-}" != "RESTORE_TEAMHUB" ]; then
  echo "Set CONFIRM_RESTORE=RESTORE_TEAMHUB to acknowledge destructive restore behavior." >&2
  exit 1
fi

pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" "$BACKUP_FILE"
echo "Restore completed from: $BACKUP_FILE"
