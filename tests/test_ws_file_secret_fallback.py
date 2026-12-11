"""ws-file.py secret filename fallback (2026-12-12 01:49 round).

Member machines store bus-key.txt / worker-token.txt; the coordinator
machine stores relay-key.txt / chovy-agent-token.txt. ws-file.py only
tried the member names, so put on the coordinator failed before any
request and the file never landed (smoke source 404, two rounds).
"""
import importlib.util
import os
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
WS_FILE = os.path.join(HERE, "..", "ws-file.py")


def load_module():
    spec = importlib.util.spec_from_file_location("ws_file", WS_FILE)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TestSecretFallback(unittest.TestCase):
    def setUp(self):
        self.mod = load_module()
        self.tmp = tempfile.TemporaryDirectory()
        self.mod.HERE = self.tmp.name
        self.mod._KEY = None
        self.mod._TOKEN = None

    def tearDown(self):
        self.tmp.cleanup()

    def _write(self, name, text):
        with open(os.path.join(self.tmp.name, name), "w") as f:
            f.write(text + "\n")

    def test_member_names(self):
        self._write("bus-key.txt", "k1")
        self._write("worker-token.txt", "t1")
        self.assertEqual(self.mod._secrets(), ("k1", "t1"))

    def test_coordinator_names(self):
        self._write("relay-key.txt", "k2")
        self._write("chovy-agent-token.txt", "t2")
        self.assertEqual(self.mod._secrets(), ("k2", "t2"))

    def test_member_name_wins_when_both(self):
        self._write("bus-key.txt", "k1")
        self._write("relay-key.txt", "k2")
        self._write("worker-token.txt", "t1")
        self._write("chovy-agent-token.txt", "t2")
        self.assertEqual(self.mod._secrets(), ("k1", "t1"))

    def test_missing_lists_tried_paths(self):
        with self.assertRaises(FileNotFoundError) as ctx:
            self.mod._secrets()
        msg = str(ctx.exception)
        self.assertIn("bus-key.txt", msg)
        self.assertIn("relay-key.txt", msg)

    def test_missing_token_lists_tried_paths(self):
        self._write("bus-key.txt", "k1")
        with self.assertRaises(FileNotFoundError) as ctx:
            self.mod._secrets()
        msg = str(ctx.exception)
        self.assertIn("worker-token.txt", msg)
        self.assertIn("chovy-agent-token.txt", msg)


if __name__ == "__main__":
    unittest.main()
