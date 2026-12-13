"""#1134: docs/onboard-selfcheck-fields.md 字段口径文档测试。
运行: python3 -m unittest tests.test_onboard_selfcheck_doc (在 task-1134/ 下)
基线对照: ONBOARD_DOC=/nonexistent.md 时应失败。"""
import os, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOC = Path(os.environ.get("ONBOARD_DOC", ROOT / "docs" / "onboard-selfcheck-fields.md"))

class TestOnboardSelfcheckDoc(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = DOC.read_text(encoding="utf-8") if DOC.exists() else ""

    def test_doc_exists_nonempty(self):
        self.assertTrue(DOC.exists(), f"missing {DOC}")
        self.assertGreater(len(self.text), 500)

    def test_three_items_present(self):
        for kw in ("心跳", "共享工作区令牌", "看门狗"):
            self.assertIn(kw, self.text)

    def test_field_names_present(self):
        for f in ("generated_at", "member", "overall", "heartbeat",
                  "fleet_ws_token_present", "watchdog"):
            self.assertIn(f, self.text)

    def test_field_and_judgement_tables(self):
        self.assertIn("字段表", self.text)
        self.assertIn("判定表", self.text)
        self.assertGreaterEqual(self.text.count("| ---"), 3)

    def test_judgement_words_complete(self):
        for kw in ("通过判定", "失败时下一步", "取值口径", "总管核对方法"):
            self.assertGreaterEqual(self.text.count(kw), 3, kw)

    def test_recomputable_checks_named(self):
        for kw in ("bus_heartbeat", "bus_agents", "GET /list", "轻测试任务"):
            self.assertIn(kw, self.text)

    def test_coordinator_check_order(self):
        for kw in ("中转心跳", "共享区报告文件", "轻测试任务"):
            self.assertIn(kw, self.text)

    def test_no_token_like_strings(self):
        # 长十六进制/令牌样式串、常见密钥文件名都不许出现
        self.assertIsNone(re.search(r"\b[0-9a-f]{32,}\b", self.text))
        self.assertIsNone(re.search(r"(worker|chovy|fleet|bus)[-_a-z]*token\.txt", self.text))
        self.assertNotIn("bus-key", self.text)

    def test_pass_criteria_concrete(self):
        for kw in ("HTTP 200", "lastSeenAt", "通过 3/3", "20 分钟"):
            self.assertIn(kw, self.text)

if __name__ == "__main__":
    unittest.main()
