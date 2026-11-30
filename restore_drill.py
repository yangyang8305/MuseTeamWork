#!/usr/bin/env python3
"""Restore drill for GhostBus (coordinator side, runs on A7A).

Reads the newest snapshot under the backups dir, verifies its manifest
sha256 against the snapshot's ghostbus-data.json, copies the data file to
an isolated directory, starts an isolated http-server instance on port
18377 against the isolated copy only, probes it, runs verify_restore.py
to compare task count / headSeq / sampled task records, then stops the
instance and removes the isolated directory.

The live ghostbus-data.json is NEVER written, moved or deleted: it is
only ever read (via the snapshot copy). All secrets come from the
environment (GHOSTBUS_KEY / GHOSTBUS_TOKEN) and are never printed.

Pure standard library only. Testable pure functions are kept separate
from the subprocess / network code in main().
"""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

DATA_FILENAME = "ghostbus-data.json"
MANIFEST_FILENAME = "manifest.json"
DEFAULT_BACKUPS_DIR = "/home/radxa/ghostbus-backups"
DEFAULT_SERVER_DIR = "/home/radxa/ghostbus"
DEFAULT_PORT = 18377
DEFAULT_SAMPLE_IDS = "203,155"
ISOLATED_PREFIX = "restore-drill-"


class ManifestError(ValueError):
    """Manifest is missing, unreadable or fails validation."""


class ManifestMismatchError(ManifestError):
    """Recomputed sha256 does not match the manifest."""


def _pick(mapping, *names):
    """Return the first present key among names, or None."""
    for name in names:
        if name in mapping and mapping[name] is not None:
            return mapping[name]
    return None


def _find_files_entry(raw, data_file):
    """Find the entry named data_file in a manifest's files array.

    The real ghostbus_backup.sh format puts the sha256 (and its own
    tasks/headSeq) on the files entry for ghostbus-data.json, not at
    the top level. Returns the entry dict, or None when there is no
    files array or no matching entry.
    """
    files = raw.get("files")
    if not isinstance(files, list):
        return None
    for entry in files:
        if isinstance(entry, dict) and entry.get("name") == data_file:
            return entry
    return None


def parse_manifest(raw, data_filename=None):
    """Parse and validate a manifest dict.

    Accepts the canonical field names plus common aliases. Returns a
    normalized dict: {"sha256": str, "tasks": int, "head_seq": int,
    "data_file": str, "sha256_source": str, "notes": [str]}. Raises
    ManifestError on missing/invalid fields.

    When the top level has no sha256, the sha256 is taken from the
    files entry whose name matches the data file (default
    ghostbus-data.json, overridable via data_filename); the entry's
    tasks/headSeq then win over the top level's when they differ, and
    the difference is recorded in "notes". When no such entry exists
    the error still reads "manifest is missing sha256".
    """
    if not isinstance(raw, dict):
        raise ManifestError("manifest must be a JSON object")
    sha256 = _pick(raw, "sha256", "data_sha256", "ghostbus_data_sha256")
    tasks = _pick(raw, "tasks", "task_count", "num_tasks")
    head_seq = _pick(raw, "headSeq", "head_seq", "headseq")
    data_file = (
        _pick(raw, "file", "data_file", "data_filename")
        or data_filename
        or DATA_FILENAME
    )
    sha256_source = "top-level"
    notes = []
    if not isinstance(sha256, str) or not sha256.strip():
        entry = _find_files_entry(raw, data_file)
        if entry is None:
            raise ManifestError(
                "manifest is missing sha256: no top-level sha256 and no "
                "entry named %r in manifest files" % data_file
            )
        entry_sha256 = _pick(entry, "sha256", "data_sha256")
        if not isinstance(entry_sha256, str) or not entry_sha256.strip():
            raise ManifestError(
                "manifest is missing sha256: files entry %r has no sha256"
                % data_file
            )
        sha256 = entry_sha256
        sha256_source = "files-entry"
        entry_tasks = _pick(entry, "tasks", "task_count", "num_tasks")
        entry_head_seq = _pick(entry, "headSeq", "head_seq", "headseq")
        if entry_tasks is not None and entry_tasks != tasks:
            notes.append(
                "tasks taken from files entry %r (%r) instead of "
                "top-level (%r)" % (data_file, entry_tasks, tasks)
            )
            tasks = entry_tasks
        if entry_head_seq is not None and entry_head_seq != head_seq:
            notes.append(
                "headSeq taken from files entry %r (%r) instead of "
                "top-level (%r)" % (data_file, entry_head_seq, head_seq)
            )
            head_seq = entry_head_seq
    if not isinstance(sha256, str) or not sha256.strip():
        raise ManifestError("manifest is missing sha256")
    if not isinstance(tasks, int) or isinstance(tasks, bool):
        raise ManifestError("manifest tasks must be an integer")
    if not isinstance(head_seq, int) or isinstance(head_seq, bool):
        raise ManifestError("manifest headSeq must be an integer")
    if not isinstance(data_file, str) or not data_file.strip():
        raise ManifestError("manifest data file name is invalid")
    if os.path.basename(data_file) != data_file:
        raise ManifestError("manifest data file must be a plain file name")
    return {
        "sha256": sha256.strip().lower(),
        "tasks": tasks,
        "head_seq": head_seq,
        "data_file": data_file,
        "sha256_source": sha256_source,
        "notes": notes,
    }


def load_manifest(snapshot_dir):
    """Load and parse manifest.json from a snapshot directory."""
    path = os.path.join(snapshot_dir, MANIFEST_FILENAME)
    try:
        with open(path, "r", encoding="utf-8") as f:
            raw = json.load(f)
    except FileNotFoundError:
        raise ManifestError("manifest.json not found in %s" % snapshot_dir)
    except json.JSONDecodeError as exc:
        raise ManifestError("manifest.json is not valid JSON: %s" % exc)
    return parse_manifest(raw)


def select_latest_snapshot(backups_dir):
    """Return the path of the newest snapshot dir under backups_dir.

    A snapshot is a subdirectory containing a manifest.json. Newest is
    decided by directory mtime, ties broken by directory name, so a
    lexicographically later (timestamped) name wins on equal mtime.
    Raises FileNotFoundError when no snapshot exists.
    """
    if not os.path.isdir(backups_dir):
        raise FileNotFoundError("backups dir not found: %s" % backups_dir)
    candidates = []
    for name in os.listdir(backups_dir):
        path = os.path.join(backups_dir, name)
        if os.path.isdir(path) and os.path.isfile(
            os.path.join(path, MANIFEST_FILENAME)
        ):
            candidates.append(path)
    if not candidates:
        raise FileNotFoundError(
            "no snapshot with manifest.json under %s" % backups_dir
        )
    return max(candidates, key=lambda p: (os.path.getmtime(p), os.path.basename(p)))


def compute_sha256(path):
    """Return the hex sha256 of a file."""
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_manifest(manifest, data_path):
    """Check the data file's sha256 against the manifest.

    Returns True on match; raises ManifestMismatchError on mismatch and
    FileNotFoundError when the data file is absent. Never modifies any
    file.
    """
    actual = compute_sha256(data_path)
    if actual.lower() != manifest["sha256"]:
        raise ManifestMismatchError(
            "sha256 mismatch for %s: manifest=%s actual=%s"
            % (os.path.basename(data_path), manifest["sha256"], actual)
        )
    return True


def parse_sample_ids(text):
    """Parse a comma-separated id list such as '203,155' -> [203, 155]."""
    ids = []
    for part in str(text).split(","):
        part = part.strip()
        if part:
            ids.append(int(part))
    if not ids:
        raise ValueError("no sample ids given")
    return ids


def _index_records(records):
    """Index task records (list of dicts with 'id', or dict id->record)."""
    if isinstance(records, dict):
        return {str(k): v for k, v in records.items()}
    indexed = {}
    for rec in records or []:
        if isinstance(rec, dict) and "id" in rec:
            indexed[str(rec["id"])] = rec
    return indexed


def compare_samples(expected_records, actual_records, sample_ids):
    """Compare sampled task records between expected and actual data.

    expected_records / actual_records are lists of task dicts (each with
    an 'id') or dicts keyed by id. sample_ids is a list of ids to check.
    Returns {"checked": int, "matched": [ids], "mismatched": [...],
    "missing": [ids], "ok": bool}. A record matches only when its full
    JSON content is equal.
    """
    expected = _index_records(expected_records)
    actual = _index_records(actual_records)
    matched, mismatched, missing = [], [], []
    for sample_id in sample_ids:
        key = str(sample_id)
        if key not in expected:
            missing.append(sample_id)
        elif key not in actual:
            missing.append(sample_id)
        elif json.dumps(expected[key], sort_keys=True, ensure_ascii=False) == json.dumps(
            actual[key], sort_keys=True, ensure_ascii=False
        ):
            matched.append(sample_id)
        else:
            mismatched.append(sample_id)
    checked = len(matched) + len(mismatched) + len(missing)
    return {
        "checked": checked,
        "matched": matched,
        "mismatched": mismatched,
        "missing": missing,
        "ok": not mismatched and not missing,
    }


def build_result(snapshot_name, manifest, restored, samples, ok, error=None):
    """Assemble the restore-drill-results.json payload.

    manifest: normalized manifest dict. restored: dict with
    'tasks'/'head_seq' (None when unknown, e.g. verification never ran).
    samples: compare_samples() output or None. ok: overall pass flag.
    """
    return {
        "snapshot": snapshot_name,
        "manifest_tasks": manifest["tasks"],
        "manifest_head_seq": manifest["head_seq"],
        "restored_tasks": restored.get("tasks") if restored else None,
        "restored_head_seq": restored.get("head_seq") if restored else None,
        "samples": samples,
        "ok": bool(ok),
        "error": error,
        "run_at": datetime.now(timezone.utc).isoformat(),
    }


def make_isolated_dir():
    """Create a fresh isolated directory under /tmp and return its path."""
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = os.path.join("/tmp", ISOLATED_PREFIX + stamp)
    os.makedirs(path, exist_ok=False)
    return path


def cleanup_isolated(path):
    """Remove an isolated directory. Refuses anything that is not a
    /tmp/restore-drill-* directory, so live data can never be deleted
    through this path."""
    if not path:
        return
    abs_path = os.path.abspath(path)
    parent = os.path.dirname(abs_path)
    name = os.path.basename(abs_path)
    if parent != "/tmp" or not name.startswith(ISOLATED_PREFIX):
        raise ValueError("refusing to clean non-isolated path: %s" % path)
    shutil.rmtree(abs_path, ignore_errors=True)


def wait_for_probe(base_url, timeout=60, interval=2):
    """Poll <base_url>/probe until HTTP 200 or timeout. Returns True on
    success, False on timeout."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(base_url + "/probe", timeout=5) as resp:
                if resp.status == 200:
                    return True
        except (urllib.error.URLError, OSError):
            pass
        time.sleep(interval)
    return False


def run_verify(verify_script, base_url, expected_tasks, expected_head_seq,
               sample_ids, env):
    """Run verify_restore.py and parse its JSON stdout.

    Returns the parsed JSON dict. Raises RuntimeError on non-zero exit
    or unparsable output. The environment (with secrets) is passed to
    the child only; nothing secret is logged.
    """
    cmd = [
        sys.executable, verify_script,
        "--base", base_url,
        "--expected-tasks", str(expected_tasks),
        "--expected-headseq", str(expected_head_seq),
        "--sample-ids", ",".join(str(i) for i in sample_ids),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True,
                          timeout=120, env=env)
    if proc.returncode != 0:
        raise RuntimeError(
            "verify_restore.py exited %d: %s"
            % (proc.returncode, proc.stderr.strip()[-500:])
        )
    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError("verify_restore.py output is not JSON: %s" % exc)


def _verify_result_to_restored(verify_out):
    """Normalize verify_restore.py JSON output to {'tasks','head_seq'}."""
    tasks = _pick(verify_out, "tasks", "task_count", "restored_tasks")
    head_seq = _pick(verify_out, "headSeq", "head_seq", "restored_head_seq")
    return {"tasks": tasks, "head_seq": head_seq}


def _verify_result_to_samples(verify_out, sample_ids):
    """Normalize verify output's sample section to compare_samples form.

    verify_restore.py may report samples as a list of {id, ok/match} or
    as expected/actual record sets; either way produce a summary with
    an 'ok' flag. Returns None when the output carries no sample info.
    """
    samples = verify_out.get("samples")
    if samples is None:
        return None
    if isinstance(samples, dict) and "ok" in samples:
        return samples
    if isinstance(samples, list):
        matched, mismatched, missing = [], [], []
        for item in samples:
            if not isinstance(item, dict) or "id" not in item:
                continue
            ok = item.get("ok", item.get("match", item.get("matched")))
            if ok is True:
                matched.append(item["id"])
            elif item.get("missing"):
                missing.append(item["id"])
            else:
                mismatched.append(item["id"])
        return {
            "checked": len(matched) + len(mismatched) + len(missing),
            "matched": matched,
            "mismatched": mismatched,
            "missing": missing,
            "ok": not mismatched and not missing,
        }
    return None


def run_drill(backups_dir=DEFAULT_BACKUPS_DIR, server_dir=DEFAULT_SERVER_DIR,
              port=DEFAULT_PORT, sample_ids_text=DEFAULT_SAMPLE_IDS,
              verify_script=None, output_path="restore-drill-results.json",
              probe_timeout=60):
    """Execute one restore drill. Returns (exit_code, result_dict).

    Exit codes: 0 ok; 2 manifest/snapshot/verification failure (sha256
    mismatch included -- no instance is started in that case).
    The isolated instance is always stopped and the isolated directory
    always removed, including on failure.
    """
    if "GHOSTBUS_KEY" not in os.environ or not os.environ["GHOSTBUS_KEY"]:
        print("error: GHOSTBUS_KEY is not set in the environment",
              file=sys.stderr)
        return 2, None
    sample_ids = parse_sample_ids(sample_ids_text)
    verify_script = verify_script or os.path.join(server_dir, "verify_restore.py")
    base_url = "http://127.0.0.1:%d" % port

    snapshot_dir = select_latest_snapshot(backups_dir)
    snapshot_name = os.path.basename(snapshot_dir)
    manifest = load_manifest(snapshot_dir)
    data_path = os.path.join(snapshot_dir, manifest["data_file"])

    # Gate: sha256 must match before anything is started or copied.
    try:
        verify_manifest(manifest, data_path)
    except ManifestMismatchError as exc:
        result = build_result(snapshot_name, manifest, None, None, False,
                              error=str(exc))
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)
        print("error: %s" % exc, file=sys.stderr)
        return 2, result

    isolated_dir = make_isolated_dir()
    isolated_data = os.path.join(isolated_dir, manifest["data_file"])
    proc = None
    result = None
    exit_code = 0
    try:
        shutil.copyfile(data_path, isolated_data)
        env = dict(os.environ)
        cmd = [
            "node", "src/http-server.mjs",
            "--port", str(port),
            "--store", isolated_data,
        ]
        proc = subprocess.Popen(cmd, cwd=server_dir, env=env,
                                stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
        if not wait_for_probe(base_url, timeout=probe_timeout):
            raise RuntimeError("isolated instance did not answer /probe")
        verify_out = run_verify(verify_script, base_url, manifest["tasks"],
                                manifest["head_seq"], sample_ids, env)
        restored = _verify_result_to_restored(verify_out)
        samples = _verify_result_to_samples(verify_out, sample_ids)
        ok = (
            restored.get("tasks") == manifest["tasks"]
            and restored.get("head_seq") == manifest["head_seq"]
            and (samples is None or samples.get("ok"))
        )
        result = build_result(snapshot_name, manifest, restored, samples,
                              ok, error=None if ok else "verification mismatch")
        exit_code = 0 if ok else 2
    except Exception as exc:  # noqa: BLE001 - drill must always clean up
        result = build_result(snapshot_name, manifest, None, None, False,
                              error=str(exc))
        exit_code = 2
    finally:
        if proc is not None:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=10)
        cleanup_isolated(isolated_dir)

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(json.dumps(result, ensure_ascii=False))
    return exit_code, result


def main(argv=None):
    parser = argparse.ArgumentParser(description="GhostBus restore drill")
    parser.add_argument("--backups-dir", default=DEFAULT_BACKUPS_DIR)
    parser.add_argument("--server-dir", default=DEFAULT_SERVER_DIR)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--sample-ids", default=DEFAULT_SAMPLE_IDS)
    parser.add_argument("--verify-script", default=None)
    parser.add_argument("--output", default="restore-drill-results.json")
    parser.add_argument("--probe-timeout", type=int, default=60)
    args = parser.parse_args(argv)
    try:
        code, _result = run_drill(
            backups_dir=args.backups_dir,
            server_dir=args.server_dir,
            port=args.port,
            sample_ids_text=args.sample_ids,
            verify_script=args.verify_script,
            output_path=args.output,
            probe_timeout=args.probe_timeout,
        )
    except (ManifestError, FileNotFoundError, ValueError) as exc:
        print("error: %s" % exc, file=sys.stderr)
        return 2
    return code


if __name__ == "__main__":
    sys.exit(main())
