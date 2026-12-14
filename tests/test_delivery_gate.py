"""delivery_gate 测试：从交付规格出题，含负面用例。"""
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from delivery_gate import check  # noqa: E402

NOW = datetime(2026, 12, 14, 11, 10, tzinfo=timezone.utc)
FRESH = (NOW - timedelta(hours=1)).isoformat()
STALE = (NOW - timedelta(hours=72)).isoformat()


def base_ui(tmp):
    b = tmp / "before.png"; b.write_bytes(b"before-image")
    a = tmp / "after.png"; a.write_bytes(b"after-image-different")
    return {"title": "t", "kind": "ui",
            "screenshots_before": [str(b)], "screenshots_after": [str(a)],
            "data_timestamps": [FRESH], "tests": {"passed": 10, "failed": 0}}


def run(tmp_path):
    cases = []

    def case(name, manifest, expect_ok):
        errors = check(manifest, now=NOW)
        ok = not errors
        cases.append((name, ok == expect_ok, errors))

    case("ui 齐全过门", base_ui(tmp_path), True)

    m = base_ui(tmp_path); m["screenshots_after"] = []
    case("缺改后截图拦下", m, False)

    m = base_ui(tmp_path); m["screenshots_after"] = m["screenshots_before"]
    case("改前改后同图拦下", m, False)

    m = base_ui(tmp_path); m["screenshots_after"] = [str(tmp_path / "nope.png")]
    case("截图文件不存在拦下", m, False)

    m = base_ui(tmp_path); m["data_timestamps"] = [STALE]
    case("数据过期72h拦下", m, False)

    m = base_ui(tmp_path); m["data_timestamps"] = []
    case("未声明数据时间拦下", m, False)

    m = base_ui(tmp_path); m["data_timestamps"] = ["2026-12-14 10:56"]
    case("数据时间缺时区拦下", m, False)

    m = base_ui(tmp_path); m["tests"] = {"passed": 10, "failed": 1}
    case("测试有失败拦下", m, False)

    m = base_ui(tmp_path); m["tests"] = {"passed": 0, "failed": 0}
    case("没跑测试拦下", m, False)

    case("code 类无截图可过", {"title": "t", "kind": "code",
         "tests": {"passed": 5, "failed": 0}}, True)

    case("kind 不合法拦下", {"title": "t", "kind": "misc",
         "tests": {"passed": 5, "failed": 0}}, False)

    case("data 类新鲜数据过门", {"title": "t", "kind": "data",
         "data_timestamps": [FRESH], "tests": {"passed": 3, "failed": 0}}, True)

    failed = [c for c in cases if not c[1]]
    for name, ok, errors in cases:
        print(f"{'PASS' if ok else 'FAIL'} {name}" + ("" if ok else f" errors={errors}"))
    print(f"{len(cases) - len(failed)}/{len(cases)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        raise SystemExit(run(Path(d)))
