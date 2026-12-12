#!/usr/bin/env python3
"""deliverable_dual_patrol.py 测试（任务 #1029）。

基线跑法（脚本不存在/旧版对照，应有失败）：
  PATROL_SCRIPT=/nonexistent/deliverable_dual_patrol.py \
      python3 -m unittest tests.test_deliverable_dual_patrol_2349 -v
  # 或把仓库根 deliverable_dual_patrol.py 临时移走后同上运行；
  # 本文件加载不到脚本时各用例直接失败（不 skip），即基线红。
现行跑法（仓库根）：
  python3 -m unittest tests.test_deliverable_dual_patrol_2349 -v
"""
import base64
import importlib.util
import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))


def _find_script():
    env = os.environ.get("PATROL_SCRIPT")
    if env:
        return env
    for cand in (os.path.join(HERE, "..", "deliverable_dual_patrol.py"),
                 os.path.join(os.getcwd(), "deliverable_dual_patrol.py"),
                 os.path.join(HERE, "..", "..",
                              "deliverable_dual_patrol.py")):
        cand = os.path.normpath(cand)
        if os.path.exists(cand):
            return cand
    return os.path.normpath(
        os.path.join(HERE, "..", "deliverable_dual_patrol.py"))


def load_patrol():
    path = _find_script()
    if not os.path.exists(path):
        raise AssertionError("patrol script not found: %s" % path)
    spec = importlib.util.spec_from_file_location(
        "deliverable_dual_patrol", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def fetcher(mapping, missing_exc):
    def fetch(path):
        if path not in mapping:
            raise missing_exc("not found: %s" % path)
        return mapping[path]
    return fetch


class PatrolTest(unittest.TestCase):
    def setUp(self):
        self.p = load_patrol()
        self.items = [{"task": 1029, "path": "a.py"}]

    def test_both_present_ok(self):
        data = b"hello\n"
        rep = self.p.check_items(
            self.items,
            fetcher({"a.py": data}, self.p.RouteMissing),
            fetcher({"a.py": data}, self.p.RouteMissing))
        self.assertTrue(rep["ok"], rep["problems"])
        self.assertEqual(rep["items"][0]["fleet-ws"]["status"], "present")
        self.assertEqual(rep["items"][0]["relay"]["bytes"], 6)

    def test_fleet_missing(self):
        rep = self.p.check_items(
            self.items,
            fetcher({}, self.p.RouteMissing),
            fetcher({"a.py": b"x"}, self.p.RouteMissing))
        self.assertFalse(rep["ok"])
        self.assertTrue(any("fleet-ws" in s and "MISSING" in s
                            and "1029" in s and "a.py" in s
                            for s in rep["problems"]), rep["problems"])

    def test_relay_missing(self):
        rep = self.p.check_items(
            self.items,
            fetcher({"a.py": b"x"}, self.p.RouteMissing),
            fetcher({}, self.p.RouteMissing))
        self.assertFalse(rep["ok"])
        self.assertTrue(any("relay" in s and "MISSING" in s
                            for s in rep["problems"]), rep["problems"])

    def test_sha_mismatch(self):
        rep = self.p.check_items(
            self.items,
            fetcher({"a.py": b"one"}, self.p.RouteMissing),
            fetcher({"a.py": b"two"}, self.p.RouteMissing))
        self.assertFalse(rep["ok"])
        self.assertTrue(any("MISMATCH" in s for s in rep["problems"]))

    def test_b64_whitespace_equivalent(self):
        raw = b"<html>hi</html>\n" * 50
        wrapped = base64.encodebytes(raw)          # 带换行
        plain = base64.b64encode(raw)              # 无换行
        rep = self.p.check_items(
            [{"task": 1029, "path": "console-v147.html.b64"}],
            fetcher({"console-v147.html.b64": wrapped},
                    self.p.RouteMissing),
            fetcher({"console-v147.html.b64": plain},
                    self.p.RouteMissing))
        self.assertTrue(rep["ok"], rep["problems"])
        self.assertEqual(
            rep["items"][0]["fleet-ws"]["canonical_bytes"], len(raw))

    def test_empty_manifest_ok(self):
        rep = self.p.check_items(
            [], fetcher({}, self.p.RouteMissing),
            fetcher({}, self.p.RouteMissing))
        self.assertTrue(rep["ok"])
        self.assertEqual(rep["items"], [])
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False) as f:
            f.write("[]")
            name = f.name
        try:
            self.assertEqual(self.p.load_manifest(name), [])
            rc = self.p.main([name],
                             fleet_fetcher=fetcher(
                                 {}, self.p.RouteMissing),
                             relay_fetcher=fetcher(
                                 {}, self.p.RouteMissing))
            self.assertEqual(rc, 0)
        finally:
            os.unlink(name)

    def test_bad_input(self):
        for bad in ('{"task": 1}', '[{"task": 1}]',
                    '[{"path": "../etc/passwd"}]',
                    '[{"path": "/abs.py"}]', 'not json',
                    '[{"path": ""}]'):
            with tempfile.NamedTemporaryFile(
                    "w", suffix=".json", delete=False) as f:
                f.write(bad)
                name = f.name
            try:
                with self.assertRaises(self.p.BadInput, msg=bad):
                    self.p.load_manifest(name)
                rc = self.p.main(
                    [name],
                    fleet_fetcher=fetcher({}, self.p.RouteMissing),
                    relay_fetcher=fetcher({}, self.p.RouteMissing))
                self.assertEqual(rc, 2, bad)
            finally:
                os.unlink(name)

    def test_tasks_paths_pairing_and_main_exit_codes(self):
        items = self.p.items_from_tasks_paths(
            ["1025"], ["x.py", "y.py"])
        self.assertEqual([i["task"] for i in items], [1025, 1025])
        with self.assertRaises(self.p.BadInput):
            self.p.items_from_tasks_paths(["1", "2"], ["x.py"])
        ok = fetcher({"x.py": b"1"}, self.p.RouteMissing)
        self.assertEqual(
            self.p.main(["--tasks", "1025", "--paths", "x.py"],
                        fleet_fetcher=ok, relay_fetcher=ok), 0)
        self.assertEqual(
            self.p.main(["--tasks", "1025", "--paths", "gone.py"],
                        fleet_fetcher=ok, relay_fetcher=ok), 1)

    def test_proxy_no_userinfo(self):
        old = os.environ.get("HTTPS_PROXY")
        os.environ["HTTPS_PROXY"] = "http://user:secret@proxyhost:9999"
        try:
            proxy = self.p.tunnel_proxy()
        finally:
            if old is None:
                del os.environ["HTTPS_PROXY"]
            else:
                os.environ["HTTPS_PROXY"] = old
        self.assertEqual(proxy, "http://proxyhost:3130")
        self.assertNotIn("secret", proxy)
        self.assertNotIn("@", proxy)

    def test_out_json(self):
        with tempfile.TemporaryDirectory() as td:
            out = os.path.join(td, "result.json")
            data = fetcher({"a.py": b"hi"}, self.p.RouteMissing)
            rc = self.p.main(
                ["--tasks", "1029", "--paths", "a.py", "--out", out],
                fleet_fetcher=data, relay_fetcher=data)
            self.assertEqual(rc, 0)
            rep = json.load(open(out, encoding="utf-8"))
            self.assertTrue(rep["ok"])
            self.assertIn("checked_at", rep)
            self.assertEqual(rep["items"][0]["task"], 1029)
            self.assertEqual(
                rep["items"][0]["relay"]["status"], "present")


if __name__ == "__main__":
    unittest.main()
