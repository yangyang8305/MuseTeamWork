#!/usr/bin/env python3
"""Tests for history_retention_check.py (task 911). Stdlib unittest only."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), "history_retention_check.py")
NOW = "2026-12-11T00:00:00Z"
CATEGORIES = ("events", "alerts", "audit", "usage", "probe")


def write(path, text):
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)
    return path


class RetentionCheckTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def run_cli(self, extra_args, env_extra=None):
        env = dict(os.environ)
        for key in list(env):
            if key.startswith("HISTORY_RETENTION_"):
                del env[key]
        if env_extra:
            env.update(env_extra)
        proc = subprocess.run(
            [sys.executable, SCRIPT, "--now", NOW] + extra_args,
            capture_output=True, text=True, env=env)
        return proc

    def args_for(self, paths):
        args = []
        for cat, path in paths.items():
            args += ["--%s" % cat, path]
        return args

    def recent_files(self):
        """All five categories, one recent record each, distinct fields."""
        samples = {
            "events": '{"ts": "2026-12-10T00:00:00Z"}\n',
            "alerts": '{"at": "2026-12-09T00:00:00Z"}\n',
            "audit": '{"createdAt": "2026-12-08T00:00:00Z"}\n',
            "usage": '{"ts": "2026-12-07T00:00:00Z"}\n',
            "probe": '{"ts": "2026-12-06T00:00:00Z"}\n',
        }
        return {cat: write(os.path.join(self.dir, cat + ".jsonl"), text)
                for cat, text in samples.items()}

    def test_five_categories_size_and_oldest(self):
        paths = self.recent_files()
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        data = json.loads(proc.stdout)
        by_cat = {c["category"]: c for c in data["categories"]}
        self.assertEqual(set(by_cat), set(CATEGORIES))
        expected_oldest = {
            "events": "2026-12-10T00:00:00Z",
            "alerts": "2026-12-09T00:00:00Z",
            "audit": "2026-12-08T00:00:00Z",
            "usage": "2026-12-07T00:00:00Z",
            "probe": "2026-12-06T00:00:00Z",
        }
        for cat in CATEGORIES:
            self.assertEqual(by_cat[cat]["oldest_time"], expected_oldest[cat])
            self.assertEqual(by_cat[cat]["size_bytes"],
                             os.path.getsize(paths[cat]))
            self.assertEqual(by_cat[cat]["status"], "ok")

    def test_over_retention_exit_10(self):
        paths = self.recent_files()
        # probe retention is 30 days; oldest 2026-10-01 is 71 days old.
        write(paths["probe"], '{"ts": "2026-10-01T00:00:00Z"}\n')
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 10)
        data = json.loads(proc.stdout)
        probe = [c for c in data["categories"] if c["category"] == "probe"][0]
        self.assertEqual(probe["status"], "over")
        self.assertEqual(data["summary"]["over"], 1)

    def test_within_retention_exit_0(self):
        paths = self.recent_files()
        proc = self.run_cli(self.args_for(paths))
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("summary ok=5", proc.stdout)

    def test_missing_marked_exit_1_not_10(self):
        paths = self.recent_files()
        paths["audit"] = os.path.join(self.dir, "nope.jsonl")
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 1)
        data = json.loads(proc.stdout)
        audit = [c for c in data["categories"] if c["category"] == "audit"][0]
        self.assertEqual(audit["status"], "missing")
        self.assertIsNone(audit["size_bytes"])

    def test_bad_line_unknown_no_crash(self):
        paths = self.recent_files()
        write(paths["events"], "not json at all\n{\"no_time\": 1}\n")
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 1)
        data = json.loads(proc.stdout)
        events = [c for c in data["categories"] if c["category"] == "events"][0]
        self.assertEqual(events["status"], "unknown")
        self.assertIsNone(events["oldest_time"])
        self.assertEqual(events["unknown_records"], 2)

    def test_bad_json_array_unknown_no_crash(self):
        paths = self.recent_files()
        write(paths["usage"], '[{"ts": "2026-12-01T00:00:00Z"}, broken')
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 1)
        data = json.loads(proc.stdout)
        usage = [c for c in data["categories"] if c["category"] == "usage"][0]
        self.assertEqual(usage["status"], "unknown")

    def test_json_structure(self):
        paths = self.recent_files()
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        data = json.loads(proc.stdout)
        self.assertEqual(data["exit_code"], 0)
        self.assertEqual(data["generated_at"], NOW)
        self.assertEqual(set(data["summary"]),
                         {"ok", "over", "missing", "unknown"})
        for entry in data["categories"]:
            for key in ("category", "path", "status", "size_bytes",
                        "record_count", "oldest_time", "age_days",
                        "retention_days", "unknown_records", "note"):
                self.assertIn(key, entry)

    def test_retention_env_override(self):
        paths = self.recent_files()
        # probe oldest is 5 days old; shrink retention to 3 -> over.
        proc = self.run_cli(self.args_for(paths) + ["--json"],
                            env_extra={"HISTORY_RETENTION_PROBE_DAYS": "3"})
        self.assertEqual(proc.returncode, 10)
        data = json.loads(proc.stdout)
        probe = [c for c in data["categories"] if c["category"] == "probe"][0]
        self.assertEqual(probe["retention_days"], 3)
        self.assertEqual(probe["status"], "over")

    def test_record_counts_jsonl_and_array(self):
        paths = self.recent_files()
        write(paths["events"],
              '{"ts": "2026-12-10T00:00:00Z"}\n\n'
              '{"ts": "2026-12-05T00:00:00Z"}\n'
              '{"ts": "2026-12-09T00:00:00Z"}\n')
        write(paths["usage"], json.dumps([
            {"createdAt": "2026-12-01T00:00:00Z"},
            {"createdAt": "2026-11-20T00:00:00Z"},
        ]))
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        by_cat = {c["category"]: c
                  for c in json.loads(proc.stdout)["categories"]}
        self.assertEqual(by_cat["events"]["record_count"], 3)
        self.assertEqual(by_cat["events"]["oldest_time"],
                         "2026-12-05T00:00:00Z")
        self.assertEqual(by_cat["usage"]["record_count"], 2)
        self.assertEqual(by_cat["usage"]["oldest_time"],
                         "2026-11-20T00:00:00Z")

    def test_epoch_seconds_and_millis(self):
        paths = self.recent_files()
        # 2026-12-10T00:00:00Z = 1796860800 s; millis form for alerts.
        write(paths["events"], '{"ts": 1796860800}\n')
        write(paths["alerts"], '{"at": 1796860800000}\n')
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        by_cat = {c["category"]: c
                  for c in json.loads(proc.stdout)["categories"]}
        self.assertEqual(by_cat["events"]["oldest_time"],
                         "2026-12-10T00:00:00Z")
        self.assertEqual(by_cat["alerts"]["oldest_time"],
                         "2026-12-10T00:00:00Z")

    def test_config_file_paths_and_retention(self):
        paths = self.recent_files()
        config = write(os.path.join(self.dir, "config.json"), json.dumps({
            "paths": paths,
            "retention_days": {"probe": 3},
        }))
        proc = self.run_cli(["--config", config, "--json"])
        self.assertEqual(proc.returncode, 10)
        by_cat = {c["category"]: c
                  for c in json.loads(proc.stdout)["categories"]}
        self.assertEqual(by_cat["probe"]["retention_days"], 3)

    def test_param_errors_exit_2(self):
        paths = self.recent_files()
        proc = self.run_cli(self.args_for(paths),
                            env_extra={"HISTORY_RETENTION_EVENTS_DAYS": "abc"})
        self.assertEqual(proc.returncode, 2)
        bad_config = write(os.path.join(self.dir, "bad.json"),
                           json.dumps({"paths": {"nope": "x"}}))
        proc = self.run_cli(["--config", bad_config])
        self.assertEqual(proc.returncode, 2)
        proc = self.run_cli(["--now", "not-a-time"])
        self.assertEqual(proc.returncode, 2)

    def test_empty_file_ok_and_default_names(self):
        for cat in CATEGORIES:
            write(os.path.join(self.dir, cat + ".jsonl"),
                  "" if cat == "probe"
                  else '{"ts": "2026-12-10T00:00:00Z"}\n')
        proc = self.run_cli(["--base-dir", self.dir, "--json"])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        by_cat = {c["category"]: c
                  for c in json.loads(proc.stdout)["categories"]}
        self.assertEqual(by_cat["probe"]["record_count"], 0)
        self.assertEqual(by_cat["probe"]["status"], "ok")


class RetentionSpecBoundaryTest(unittest.TestCase):
    """Task 1591 spec additions: boundaries the original suite missed.

    Expectations hand-derived from the module docstring/spec (exit codes
    0/1/2/10, over takes precedence over missing/unknown, retention is
    'older than' so exactly-at-retention is still ok), not from output.
    """

    # Reuse the original class's fixtures by composition (not inheritance,
    # so the original 13 methods are not collected twice).
    def setUp(self):
        self._h = RetentionCheckTest()
        self._h.setUp()
        self.dir = self._h.dir

    def tearDown(self):
        self._h.tearDown()

    def run_cli(self, *a, **kw):
        return self._h.run_cli(*a, **kw)

    def args_for(self, paths):
        return self._h.args_for(paths)

    def recent_files(self):
        return self._h.recent_files()

    def _by_cat(self, proc):
        return {c["category"]: c
                for c in json.loads(proc.stdout)["categories"]}

    def test_exactly_at_retention_ok_one_second_older_over(self):
        # probe retention 30d, now 2026-12-11T00:00:00Z: oldest exactly
        # 2026-11-11T00:00:00Z is 30.0 days old -> not older -> ok.
        paths = self.recent_files()
        write(paths["probe"], '{"ts": "2026-11-11T00:00:00Z"}\n')
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertEqual(self._by_cat(proc)["probe"]["status"], "ok")
        self.assertEqual(self._by_cat(proc)["probe"]["age_days"], 30.0)
        # One second older crosses the line -> over, exit 10.
        write(paths["probe"], '{"ts": "2026-11-10T23:59:59Z"}\n')
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 10)
        self.assertEqual(self._by_cat(proc)["probe"]["status"], "over")

    def test_over_takes_precedence_over_missing_exit_10(self):
        paths = self.recent_files()
        write(paths["probe"], '{"ts": "2026-10-01T00:00:00Z"}\n')  # over
        paths["audit"] = os.path.join(self.dir, "nope.jsonl")       # missing
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 10)
        data = json.loads(proc.stdout)
        self.assertEqual(data["summary"]["over"], 1)
        self.assertEqual(data["summary"]["missing"], 1)

    def test_bool_timestamp_is_unknown_not_epoch(self):
        # JSON true is not epoch 1: no parseable timestamp -> unknown, exit 1.
        paths = self.recent_files()
        write(paths["events"], '{"ts": true}\n')
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 1)
        events = self._by_cat(proc)["events"]
        self.assertEqual(events["status"], "unknown")
        self.assertEqual(events["unknown_records"], 1)
        self.assertIsNone(events["oldest_time"])

    def test_future_timestamp_ok_negative_age(self):
        paths = self.recent_files()
        write(paths["events"], '{"ts": "2026-12-12T00:00:00Z"}\n')
        proc = self.run_cli(self.args_for(paths) + ["--json"])
        self.assertEqual(proc.returncode, 0, proc.stderr)
        events = self._by_cat(proc)["events"]
        self.assertEqual(events["status"], "ok")
        self.assertEqual(events["age_days"], -1.0)

    def test_env_beats_config_and_bad_retention_exit_2(self):
        # Env override wins over config retention (documented priority
        # env > config > default): config says 100d, env says 3d, probe
        # oldest is 5d old -> over with retention_days=3.
        paths = self.recent_files()
        config = write(os.path.join(self.dir, "config.json"), json.dumps({
            "paths": paths, "retention_days": {"probe": 100}}))
        proc = self.run_cli(["--config", config, "--json"],
                            env_extra={"HISTORY_RETENTION_PROBE_DAYS": "3"})
        self.assertEqual(proc.returncode, 10)
        self.assertEqual(self._by_cat(proc)["probe"]["retention_days"], 3)
        # Negative env retention and bool config retention are param errors.
        proc = self.run_cli(self.args_for(paths),
                            env_extra={"HISTORY_RETENTION_PROBE_DAYS": "-1"})
        self.assertEqual(proc.returncode, 2)
        bad = write(os.path.join(self.dir, "bad2.json"), json.dumps({
            "paths": paths, "retention_days": {"probe": True}}))
        proc = self.run_cli(["--config", bad])
        self.assertEqual(proc.returncode, 2)


if __name__ == "__main__":
    unittest.main()

