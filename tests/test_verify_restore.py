#!/usr/bin/env python3
"""verify_restore.py 的单体测试（用合成数据跑比对逻辑，不碰现网）。

跑法：python3 -m unittest discover -s tests -v
（从 work228 目录跑；或 python3 tests/test_verify_restore.py）
"""
import io
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import verify_restore as vr

FAKE_TASKS = [
    {"id": 203, "status": "done", "assignee": "worker-01", "title": "冒烟 A",
     "body": "ignored extra field", "from": "chovy"},
    {"id": 155, "status": "claimed", "assignee": "worker-02", "title": "核对 B"},
    {"id": 99, "status": "queued", "assignee": "worker-02", "title": "排队 C"},
]

FAKE_SAMPLES = [
    {"id": 203, "status": "done", "assignee": "worker-01", "title": "冒烟 A"},
    {"id": 155, "status": "claimed", "assignee": "worker-02", "title": "核对 B"},
]


class TestParseSampleIds(unittest.TestCase):
    def test_plain(self):
        self.assertEqual(vr.parse_sample_ids("203,155"), [203, 155])

    def test_spaces_and_trailing_comma(self):
        self.assertEqual(vr.parse_sample_ids(" 203 , 155 , "), [203, 155])

    def test_empty_raises(self):
        with self.assertRaises(ValueError):
            vr.parse_sample_ids("")


class TestPickTaskFields(unittest.TestCase):
    def test_only_four_fields(self):
        self.assertEqual(vr.pick_task_fields(FAKE_TASKS[0]),
                         {"id": 203, "status": "done",
                          "assignee": "worker-01", "title": "冒烟 A"})


class TestCompareSamples(unittest.TestCase):
    def test_all_samples_match(self):
        out = vr.compare_samples(FAKE_SAMPLES, FAKE_TASKS, [203, 155])
        self.assertEqual(len(out), 2)
        self.assertTrue(all(s["ok"] for s in out))
        self.assertTrue(vr.samples_ok(out))

    def test_status_mismatch_reported(self):
        actual = [dict(t) for t in FAKE_TASKS]
        actual[1] = dict(actual[1], status="done")
        out = vr.compare_samples(FAKE_SAMPLES, actual, [203, 155])
        bad = [s for s in out if s["id"] == 155][0]
        self.assertFalse(bad["ok"])
        self.assertEqual(bad["mismatched_fields"], ["status"])
        self.assertEqual(bad["expected"]["status"], "claimed")
        self.assertEqual(bad["actual"]["status"], "done")
        good = [s for s in out if s["id"] == 203][0]
        self.assertTrue(good["ok"])

    def test_missing_in_actual(self):
        actual = [t for t in FAKE_TASKS if t["id"] != 203]
        out = vr.compare_samples(FAKE_SAMPLES, actual, [203, 155])
        bad = [s for s in out if s["id"] == 203][0]
        self.assertFalse(bad["ok"])
        self.assertTrue(bad["missing"])
        self.assertEqual(bad["missing_in"], "actual")

    def test_missing_in_expected(self):
        out = vr.compare_samples(FAKE_TASKS, FAKE_TASKS, [203, 777])
        bad = [s for s in out if s["id"] == 777][0]
        self.assertFalse(bad["ok"])
        self.assertEqual(bad["missing_in"], "expected")

    def test_title_mismatch_is_caught(self):
        expected = [dict(FAKE_SAMPLES[0], title="冒烟 A2")]
        out = vr.compare_samples(expected, FAKE_TASKS, [203])
        self.assertEqual(out[0]["mismatched_fields"], ["title"])


class TestHeadSeqFromStatus(unittest.TestCase):
    def test_events_count(self):
        self.assertEqual(vr.head_seq_from_status({"events": 995}), 995)

    def test_headseq_alias(self):
        self.assertEqual(vr.head_seq_from_status({"headSeq": 42}), 42)

    def test_nothing_usable(self):
        self.assertIsNone(vr.head_seq_from_status({}))
        self.assertIsNone(vr.head_seq_from_status({"events": "995"}))


class TestLoadSampleJson(unittest.TestCase):
    def test_list_shape(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json",
                                         delete=False) as f:
            json.dump(FAKE_SAMPLES, f)
            path = f.name
        try:
            self.assertEqual(vr.load_sample_json(path), FAKE_SAMPLES)
            self.assertEqual(vr.load_sample_json("@" + path), FAKE_SAMPLES)
        finally:
            os.unlink(path)

    def test_tasks_key_shape(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json",
                                         delete=False) as f:
            json.dump({"tasks": FAKE_SAMPLES}, f)
            path = f.name
        try:
            self.assertEqual(vr.load_sample_json(path), FAKE_SAMPLES)
        finally:
            os.unlink(path)

    def test_inline_json(self):
        text = json.dumps(FAKE_SAMPLES, ensure_ascii=False)
        self.assertEqual(vr.load_sample_json(text), FAKE_SAMPLES)

    def test_dict_keyed_by_id(self):
        text = json.dumps({"203": FAKE_SAMPLES[0]})
        self.assertEqual(vr.load_sample_json(text), [FAKE_SAMPLES[0]])


class TestBuildOutput(unittest.TestCase):
    def test_ok_shape_uses_ints_for_drill(self):
        out = vr.build_output("http://127.0.0.1:18377", 3, 988, 3, 988,
                              [{"id": 203, "ok": True}])
        self.assertTrue(out["ok"])
        self.assertIsInstance(out["tasks"], int)
        self.assertIsInstance(out["headSeq"], int)
        self.assertEqual((out["tasks"], out["headSeq"]), (3, 988))

    def test_mismatch_flags(self):
        out = vr.build_output("http://127.0.0.1:18377", 3, 988, 2, 988,
                              [{"id": 203, "ok": True}])
        self.assertFalse(out["ok"])
        self.assertFalse(out["tasks_ok"])
        self.assertTrue(out["headSeq_ok"])


class TestRunCheckInjected(unittest.TestCase):
    def test_all_match_with_sample_json(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json",
                                         delete=False) as f:
            json.dump(FAKE_SAMPLES, f)
            path = f.name
        try:
            out = vr.run_check("http://127.0.0.1:18377", 3, 988, [203, 155],
                               sample_json=path, tasks=FAKE_TASKS,
                               head_seq=988)
        finally:
            os.unlink(path)
        self.assertTrue(out["ok"])
        self.assertEqual(out["tasks"], 3)
        self.assertEqual(out["headSeq"], 988)

    def test_sample_mismatch_fails(self):
        wrong = [dict(FAKE_SAMPLES[0], status="claimed"), FAKE_SAMPLES[1]]
        with tempfile.NamedTemporaryFile("w", suffix=".json",
                                         delete=False) as f:
            json.dump(wrong, f)
            path = f.name
        try:
            out = vr.run_check("http://127.0.0.1:18377", 3, 988, [203, 155],
                               sample_json=path, tasks=FAKE_TASKS,
                               head_seq=988)
        finally:
            os.unlink(path)
        self.assertFalse(out["ok"])
        self.assertEqual(out["samples"][0]["mismatched_fields"], ["status"])


class TestMainExitCodes(unittest.TestCase):
    def _run_main(self, argv, tasks, head_seq):
        with mock.patch.object(vr, "fetch_tasks", return_value=tasks), \
             mock.patch.object(vr, "fetch_head_seq", return_value=head_seq), \
             mock.patch.dict(os.environ, {"GHOSTBUS_KEY": "k",
                                          "GHOSTBUS_TOKEN": "t"}), \
             mock.patch("sys.stdout", new_callable=io.StringIO) as out:
            code = vr.main(argv)
        return code, json.loads(out.getvalue())

    def test_main_exit_0_when_all_match(self):
        code, result = self._run_main(
            ["--base", "http://127.0.0.1:18377", "--expected-tasks", "3",
             "--expected-headseq", "988", "--sample-ids", "203,155",
             "--sample-json", json.dumps(FAKE_SAMPLES, ensure_ascii=False)],
            FAKE_TASKS, 988)
        self.assertEqual(code, 0)
        self.assertTrue(result["ok"])
        self.assertEqual(result["tasks"], 3)

    def test_main_exit_1_on_task_count_mismatch(self):
        code, result = self._run_main(
            ["--base", "http://127.0.0.1:18377", "--expected-tasks", "4",
             "--expected-headseq", "988", "--sample-ids", "203,155",
             "--sample-json", json.dumps(FAKE_SAMPLES, ensure_ascii=False)],
            FAKE_TASKS, 988)
        self.assertEqual(code, 1)
        self.assertFalse(result["ok"])
        self.assertFalse(result["tasks_ok"])

    def test_main_exit_1_when_instance_unreachable(self):
        with mock.patch.object(vr, "fetch_tasks",
                               side_effect=vr.VerifyError("boom")), \
             mock.patch.dict(os.environ, {"GHOSTBUS_KEY": "k"}), \
             mock.patch("sys.stdout", new_callable=io.StringIO) as out, \
             mock.patch("sys.stderr", new_callable=io.StringIO):
            code = vr.main(["--base", "http://127.0.0.1:18377",
                            "--expected-tasks", "3", "--expected-headseq",
                            "988", "--sample-ids", "203,155"])
        self.assertEqual(code, 1)
        self.assertFalse(json.loads(out.getvalue())["ok"])


class TestCredentials(unittest.TestCase):
    def test_missing_key_raises_without_leaking(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(vr.VerifyError) as ctx:
                vr._headers()
            self.assertNotIn("GHOSTBUS_KEY=", str(ctx.exception))

    def test_token_is_optional(self):
        with mock.patch.dict(os.environ, {"GHOSTBUS_KEY": "k"}, clear=True):
            headers = vr._headers()
        self.assertEqual(headers, {"x-bus-key": "k"})


class TestMcpUnwrap(unittest.TestCase):
    def test_mcp_call_returns_parsed_result(self):
        inner = {"tasks": FAKE_TASKS}
        outer = {"result": {"content": [{"type": "text",
                                         "text": json.dumps(inner)}]}}
        with mock.patch.object(vr, "_request_json", return_value=outer):
            self.assertEqual(
                vr._mcp_call("http://127.0.0.1:18377", "bus_list_tasks", {}),
                inner)


if __name__ == "__main__":
    unittest.main()
