#!/usr/bin/env sh
set -eu

: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_ROOT="${BACKUP_ROOT:-./backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DESTINATION="${BACKUP_ROOT%/}/teamhub-${STAMP}.dump"

mkdir -p "$BACKUP_ROOT"
pg_dump --format=custom --compress=9 --file="$DESTINATION" "$DATABASE_URL"

echo "Backup created: $DESTINATION"
