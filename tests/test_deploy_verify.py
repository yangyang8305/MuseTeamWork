import hashlib, importlib.util, io, json, os, tempfile, unittest
from contextlib import redirect_stderr, redirect_stdout

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "deploy_verify.py")
dv = None
if os.path.exists(SCRIPT):
    spec = importlib.util.spec_from_file_location("deploy_verify", SCRIPT)
    dv = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(dv)

HTML = b"<html>console v170</html>\n"

class DeployVerifyTest(unittest.TestCase):
    def setUp(self):
        if dv is None:
            self.fail("deploy_verify.py missing (baseline)")
        fd, self.local = tempfile.mkstemp(suffix=".html")
        with os.fdopen(fd, "wb") as f:
            f.write(HTML)

    def tearDown(self):
        if os.path.exists(self.local):
            os.unlink(self.local)

    def run_main(self, argv=None, home=HTML, seq=10564, head=10564,
                 ports_ok=True, fetch_home=None):
        out, err = io.StringIO(), io.StringIO()
        kw = dict(
            fetch_home=fetch_home or (lambda: home),
            fetch_state=lambda: {"seq": seq},
            fetch_head=lambda: head,
            probe_port=lambda p: (ports_ok, "HTTP 200" if ports_ok
                                  else "unreachable (refused)"))
        with redirect_stdout(out), redirect_stderr(err):
            try:
                code = dv.main([self.local] if argv is None else argv, **kw)
            except SystemExit as ex:
                code = ex.code
        return code, out.getvalue(), err.getvalue()

    def test_all_consistent_exit0(self):
        code, out, _ = self.run_main()
        self.assertEqual(code, 0); self.assertIn("RESULT: OK", out)
        self.assertIn(hashlib.sha256(HTML).hexdigest(), out)
        self.assertIn("diff=+0", out)

    def test_sha_mismatch_exit1_names_item(self):
        code, out, _ = self.run_main(home=b"<html>old</html>\n")
        self.assertEqual(code, 1)
        self.assertIn("home sha256 MISMATCH", out)
        self.assertIn(hashlib.sha256(b"<html>old</html>\n").hexdigest(), out)

    def test_seq_diff_exit1_reports_diff(self):
        code, out, _ = self.run_main(seq=10560, head=10564)
        self.assertEqual(code, 1)
        self.assertIn("seq DIFF", out); self.assertIn("diff -4", out)

    def test_port_unreachable_exit1_names_port(self):
        code, out, _ = self.run_main(ports_ok=False)
        self.assertEqual(code, 1)
        self.assertIn("port 8377 UNREACHABLE", out)
        self.assertIn("port 8380 UNREACHABLE", out)

    def test_network_error_exit2(self):
        def boom():
            raise dv.NetworkError("cannot reach console")
        code, _, err = self.run_main(fetch_home=boom)
        self.assertEqual(code, 2); self.assertIn("network error", err)

    def test_missing_local_file_exit2(self):
        code, _, err = self.run_main(argv=["/nonexistent/console.html"])
        self.assertEqual(code, 2); self.assertIn("cannot read", err)

    def test_bad_url_exit2(self):
        code, _, err = self.run_main(
            argv=[self.local, "--console-url", "not-a-url"])
        self.assertEqual(code, 2); self.assertIn("bad --console-url", err)

    def test_missing_arg_exit2(self):
        code, _, _ = self.run_main(argv=[])
        self.assertEqual(code, 2)

    def test_json_output(self):
        code, out, _ = self.run_main(argv=[self.local, "--json"])
        self.assertEqual(code, 0)
        rep = json.loads(out)
        self.assertTrue(rep["ok"]); self.assertEqual(rep["problems"], [])
        self.assertTrue(rep["live_home"]["match"])
        self.assertEqual(rep["seq"]["diff"], 0)
        self.assertEqual(sorted(rep["ports"]), ["8377", "8378", "8380"])
        self.assertTrue(all(p["reachable"] for p in rep["ports"].values()))

    def test_seq_race_retry_recovers(self):
        # 首对取数间隙有新事件（head 先 10、state 已 11），重取后一致
        heads = iter([10, 11])
        rep = dv.check_deploy(HTML, lambda: HTML, lambda: {"seq": 11},
                              lambda: next(heads),
                              lambda p: (True, "HTTP 200"))
        self.assertTrue(rep["ok"]); self.assertEqual(rep["seq"]["diff"], 0)

if __name__ == "__main__":
    unittest.main()
