#!/bin/bash
# ghostbus_backup.sh - back up GhostBus relay + console data files on A7A.
#
# What it backs up (all three, every run):
#   ghostbus-data.json   relay journal (tasks, messages, seq)
#   reviews.json         console reviews data
#   usage.json           console usage data
#
# Each run copies the three files into a date-named snapshot directory
#   $BACKUP_ROOT/YYYY-MM-DD_HHMMSS/
# validates that every snapshot JSON parses, records per-file bytes,
# sha256, task count and seq count into manifest.json inside the
# snapshot, and deletes snapshot directories older than 7 days
# (only directories matching the snapshot name pattern are pruned).
#
# Configuration (environment or flags; flags win):
#   GHOSTBUS_DATA_DIR    directory holding the three files (default: .)
#   GHOSTBUS_DATA_FILE   explicit path to ghostbus-data.json
#   REVIEWS_FILE         explicit path to reviews.json
#   USAGE_FILE           explicit path to usage.json
#   GHOSTBUS_BACKUP_ROOT snapshot parent dir (default: ./ghostbus-backups)
#   GHOSTBUS_KEEP_DAYS   retention in days (default: 7)
#
# Usage:
#   ghostbus_backup.sh [--data-dir DIR] [--backup-root DIR]
#                      [--keep-days N] [--date YYYY-MM-DD_HHMMSS]
#   ghostbus_backup.sh --self-test
#
# --self-test runs the whole flow against temporary fake data only
# (fake ghostbus-data.json / reviews.json / usage.json in a mktemp dir,
# including a corrupt-JSON failure case and a retention case). It never
# reads or writes the real data files or the real backup root.
#
# Exit codes: 0 ok; 1 a source file is missing/unreadable, a snapshot
# JSON does not parse, or the manifest could not be written. A failed
# run removes its incomplete snapshot directory.
#
# Deployment (NOT done by this script): the coordinator schedules it
# on A7A, e.g. a daily cron/systemd timer calling this script with
# GHOSTBUS_DATA_DIR / GHOSTBUS_BACKUP_ROOT set to the real paths.
set -euo pipefail

SCRIPT_NAME="$(basename "$0")"
FILES=("ghostbus-data.json" "reviews.json" "usage.json")

DATA_DIR="${GHOSTBUS_DATA_DIR:-.}"
BACKUP_ROOT="${GHOSTBUS_BACKUP_ROOT:-./ghostbus-backups}"
KEEP_DAYS="${GHOSTBUS_KEEP_DAYS:-7}"
SNAP_DATE="${GHOSTBUS_SNAP_DATE:-}"

log() { printf '%s [%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$SCRIPT_NAME" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

# Resolve the source path of one of the three files. Per-file env
# overrides win; otherwise the file is expected under DATA_DIR.
source_path() {
    case "$1" in
        ghostbus-data.json) printf '%s' "${GHOSTBUS_DATA_FILE:-$DATA_DIR/ghostbus-data.json}" ;;
        reviews.json)       printf '%s' "${REVIEWS_FILE:-$DATA_DIR/reviews.json}" ;;
        usage.json)         printf '%s' "${USAGE_FILE:-$DATA_DIR/usage.json}" ;;
        *) die "unknown file: $1" ;;
    esac
}

# Validate every JSON in the snapshot and write manifest.json.
# $4 is a file with sha256sum lines "<sha256>  <name>"; exits non-zero
# if any snapshot file does not parse as JSON.
write_manifest() {
    local snap_dir="$1" snap_name="$2" created_at="$3" sums_file="$4"
    python3 - "$snap_dir" "$snap_name" "$created_at" "$KEEP_DAYS" "$sums_file" <<'PYEOF'
import hashlib, json, os, sys

snap_dir, snap_name, created_at, keep_days, sums_file = sys.argv[1:6]
files = []
with open(sums_file) as f:
    lines = f.read().splitlines()
for line in lines:
    parts = line.split(None, 1)
    if len(parts) != 2:
        continue
    sha, name = parts[0], os.path.basename(parts[1].strip())
    path = os.path.join(snap_dir, name)
    with open(path, "rb") as f:
        raw = f.read()
    if hashlib.sha256(raw).hexdigest() != sha:
        sys.exit(f"sha256 mismatch for {name}")
    try:
        data = json.loads(raw.decode("utf-8"))
    except Exception as e:
        sys.exit(f"{name} is not valid JSON: {e}")
    info = {"name": name, "bytes": len(raw), "sha256": sha}
    if isinstance(data, dict):
        tasks = data.get("tasks")
        if isinstance(tasks, list):
            info["tasks"] = len(tasks)
        head = data.get("headSeq", data.get("seq"))
        if isinstance(head, int):
            info["headSeq"] = head
        info["top_level_keys"] = sorted(data.keys())
    elif isinstance(data, list):
        info["records"] = len(data)
    files.append(info)

ghostbus = next((f for f in files if f["name"] == "ghostbus-data.json"), {})
manifest = {
    "snapshot": snap_name,
    "created_at": created_at,
    "source": "ghostbus-data.json + reviews.json + usage.json",
    "keep_days": int(keep_days),
    "tasks": ghostbus.get("tasks"),
    "headSeq": ghostbus.get("headSeq"),
    "files": files,
}
with open(os.path.join(snap_dir, "manifest.json"), "w") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=1, sort_keys=True)
    f.write("\n")
print(json.dumps(manifest, ensure_ascii=False, sort_keys=True))
PYEOF
}

# Delete snapshot dirs (name pattern YYYY-MM-DD_HHMMSS) older than
# KEEP_DAYS days. Comparison is lexicographic on the date prefix,
# which is chronological for this fixed-width format.
prune_old() {
    local root="$1" keep="$2"
    local cutoff
    cutoff="$(date -d "$keep days ago" +%Y-%m-%d)"
    local pruned=0
    for d in "$root"/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]_[0-9][0-9][0-9][0-9][0-9][0-9]; do
        [ -d "$d" ] || continue
        local base day
        base="$(basename "$d")"
        day="${base%%_*}"
        if [[ "$day" < "$cutoff" ]]; then
            log "pruning snapshot older than $keep days: $base" >&2
            rm -rf -- "$d"
            pruned=$((pruned + 1))
        fi
    done
    printf '%s' "$pruned"
}

# One backup run. Prints the manifest JSON on stdout on success.
run_backup() {
    local snap_name="${SNAP_DATE:-$(date +%Y-%m-%d_%H%M%S)}"
    local created_at
    created_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    local snap_dir="$BACKUP_ROOT/$snap_name"

    for name in "${FILES[@]}"; do
        local src
        src="$(source_path "$name")"
        [ -r "$src" ] || die "source file missing or unreadable: $src"
    done
    mkdir -p -- "$snap_dir"

    # Copy first, validate second; on any failure drop the partial snapshot.
    if ! {
        for name in "${FILES[@]}"; do
            cp -- "$(source_path "$name")" "$snap_dir/$name"
        done
        ( cd -- "$snap_dir" && sha256sum -- "${FILES[@]}" ) > "$snap_dir/.sha256sums"
        write_manifest "$snap_dir" "$snap_name" "$created_at" "$snap_dir/.sha256sums" \
            > "$snap_dir/.manifest.stdout"
    }; then
        rm -rf -- "$snap_dir"
        die "backup failed; incomplete snapshot $snap_name removed"
    fi
    local pruned
    pruned="$(prune_old "$BACKUP_ROOT" "$KEEP_DAYS")"
    log "snapshot $snap_name written: ${FILES[*]} (pruned $pruned old snapshot(s))"
    cat "$snap_dir/.manifest.stdout"
    rm -f -- "$snap_dir/.manifest.stdout" "$snap_dir/.sha256sums"
}

self_test() {
    # tmp is intentionally global: the EXIT trap runs after this
    # function returns, when a local would already be unbound (set -u).
    tmp="$(mktemp -d)"
    trap 'rm -rf -- "$tmp"' EXIT
    local src="$tmp/src" root="$tmp/backups"
    mkdir -p -- "$src" "$root"

    # Fake data: 3 tasks, headSeq 42.
    cat > "$src/ghostbus-data.json" <<'EOF'
{"headSeq": 42, "seq": 42,
 "tasks": [{"id": 1}, {"id": 2}, {"id": 3}],
 "messages": [{"id": 1}, {"id": 2}]}
EOF
    printf '{"reviews": [{"id": "r1"}, {"id": "r2"}]}\n' > "$src/reviews.json"
    printf '{"used": 4, "limit": 100}\n' > "$src/usage.json"

    # Retention fixtures: one 8-day-old snapshot (must be pruned),
    # one 1-day-old snapshot (must be kept).
    mkdir -p -- "$root/$(date -d '8 days ago' +%Y-%m-%d)_000000"
    mkdir -p -- "$root/$(date -d '1 day ago' +%Y-%m-%d)_000000"
    touch -- "$root/$(date -d '8 days ago' +%Y-%m-%d)_000000/manifest.json"
    touch -- "$root/$(date -d '1 day ago' +%Y-%m-%d)_000000/manifest.json"

    local out snap_dir manifest manifest_json
    out="$(DATA_DIR="$src" BACKUP_ROOT="$root" KEEP_DAYS=7 run_backup)"
    # run_backup prints a log line, then the manifest JSON on one line.
    manifest_json="$(printf '%s\n' "$out" | tail -n 1)"
    snap_dir="$(printf '%s' "$manifest_json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["snapshot"])')"
    manifest="$root/$snap_dir/manifest.json"
    [ -f "$manifest" ] || die "self-test: manifest.json missing"
    python3 - "$manifest" "$root/$snap_dir" <<'PYEOF'
import hashlib, json, sys
manifest_path, snap_dir = sys.argv[1:3]
m = json.load(open(manifest_path))
assert m["tasks"] == 3, f'tasks={m["tasks"]}'
assert m["headSeq"] == 42, f'headSeq={m["headSeq"]}'
assert m["keep_days"] == 7
assert len(m["files"]) == 3, m["files"]
for f in m["files"]:
    raw = open(f"{snap_dir}/{f['name']}", "rb").read()
    assert f["bytes"] == len(raw), f["name"]
    assert f["sha256"] == hashlib.sha256(raw).hexdigest(), f["name"]
print("self-test: manifest tasks=3 headSeq=42, 3 files, sha256 all match")
PYEOF
    [ -d "$root/$(date -d '8 days ago' +%Y-%m-%d)_000000" ] \
        && die "self-test: 8-day-old snapshot was not pruned"
    [ -d "$root/$(date -d '1 day ago' +%Y-%m-%d)_000000" ] \
        || die "self-test: 1-day-old snapshot was wrongly pruned"
    log "self-test: retention ok (8-day pruned, 1-day kept)"

    # Corrupt-JSON case: backup must fail and leave no snapshot behind.
    # Sleep so the corrupt run's second-resolution snapshot name cannot
    # collide with (and delete) the good snapshot made just above.
    sleep 1
    printf '{not json\n' > "$src/usage.json"
    local before after
    before="$(find "$root" -mindepth 1 -maxdepth 1 -type d | wc -l)"
    if ( DATA_DIR="$src" BACKUP_ROOT="$root" KEEP_DAYS=7 run_backup \
        > "$tmp/corrupt.out" 2> "$tmp/corrupt.err" ); then
        die "self-test: corrupt JSON backup unexpectedly succeeded"
    fi
    after="$(find "$root" -mindepth 1 -maxdepth 1 -type d | wc -l)"
    [ "$before" = "$after" ] \
        || die "self-test: corrupt run left a snapshot behind"
    grep -q "not valid JSON" "$tmp/corrupt.err" \
        || die "self-test: corrupt run did not report invalid JSON"
    log "self-test: corrupt JSON rejected, no partial snapshot left"

    # Real data untouched: self-test only ever used $tmp paths.
    log "SELF-TEST PASS: snapshot $snap_dir, manifest ok, retention ok, corrupt-JSON rejected"
}

usage() {
    sed -n '2,40p' "$0" | sed 's/^# \?//'
    exit "${1:-0}"
}

MODE="backup"
while [ $# -gt 0 ]; do
    case "$1" in
        --self-test)   MODE="self-test"; shift ;;
        --data-dir)    DATA_DIR="$2"; shift 2 ;;
        --backup-root) BACKUP_ROOT="$2"; shift 2 ;;
        --keep-days)   KEEP_DAYS="$2"; shift 2 ;;
        --date)        SNAP_DATE="$2"; shift 2 ;;
        -h|--help)     usage 0 ;;
        *) die "unknown argument: $1 (try --help)" ;;
    esac
done

case "$MODE" in
    self-test) self_test ;;
    backup)    run_backup ;;
esac
