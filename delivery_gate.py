#!/usr/bin/env python3
"""交付门：内部迭代不汇报，交到主人面前的成品必须过此门。

主人 2026-12-14 11:10 定：内部改多少次是助手的事；交付必须带
主人能核对的证据。任何一项不过，退出码非 0，不许报完成。

用法: delivery_gate.py <交付清单.json>
清单字段:
{
  "title": "交付标题",
  "kind": "ui" | "data" | "code",
  "screenshots_before": ["path", ...],   # ui 必填
  "screenshots_after": ["path", ...],    # ui 必填，与 before 同数
  "data_timestamps": ["2026-12-14T10:56:00+09:00", ...],  # data/ui 必填
  "tests": {"passed": 24, "failed": 0},  # 必填，failed 必须为 0
  "max_data_age_hours": 24               # 可选，默认 24
}
"""
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path


def sha256_of(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def check(manifest: dict, now: datetime | None = None) -> list[str]:
    errors: list[str] = []
    now = now or datetime.now(timezone.utc)
    kind = manifest.get("kind")
    if kind not in ("ui", "data", "code"):
        errors.append(f"kind 不合法: {kind!r}（须为 ui/data/code）")

    if kind == "ui":
        before = manifest.get("screenshots_before") or []
        after = manifest.get("screenshots_after") or []
        if not before or not after:
            errors.append("ui 交付必须有改前和改后截图")
        if len(before) != len(after):
            errors.append(f"改前改后截图数量不一致: {len(before)} vs {len(after)}")
        for label, paths in (("改前", before), ("改后", after)):
            for p in paths:
                if not Path(p).is_file() or Path(p).stat().st_size == 0:
                    errors.append(f"{label}截图不存在或为空: {p}")
        for b, a in zip(before, after):
            if Path(b).is_file() and Path(a).is_file():
                if sha256_of(Path(b)) == sha256_of(Path(a)):
                    errors.append(f"改前改后截图完全相同，看不出变化: {b} / {a}")

    if kind in ("ui", "data"):
        stamps = manifest.get("data_timestamps") or []
        if not stamps:
            errors.append("必须声明页面数据的更新时间 data_timestamps")
        max_age_h = manifest.get("max_data_age_hours", 24)
        for s in stamps:
            try:
                ts = datetime.fromisoformat(s)
            except ValueError:
                errors.append(f"数据时间格式不合法: {s}")
                continue
            if ts.tzinfo is None:
                errors.append(f"数据时间缺时区: {s}")
                continue
            age_h = (now - ts).total_seconds() / 3600
            if age_h > max_age_h:
                errors.append(f"数据已过期 {age_h:.1f} 小时（上限 {max_age_h}）: {s}")
            if age_h < -1:
                errors.append(f"数据时间在未来: {s}")

    tests = manifest.get("tests")
    if not isinstance(tests, dict) or "passed" not in tests or "failed" not in tests:
        errors.append("必须声明测试结果 tests.passed / tests.failed")
    else:
        if tests["failed"] != 0:
            errors.append(f"测试有失败: {tests['failed']} 项，不许报完成")
        if tests["passed"] <= 0:
            errors.append("测试通过数为 0，等于没测")

    return errors


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("用法: delivery_gate.py <交付清单.json>", file=sys.stderr)
        return 2
    manifest = json.loads(Path(argv[1]).read_text(encoding="utf-8"))
    errors = check(manifest)
    if errors:
        print(f"交付门未过（{manifest.get('title', '无标题')}）:")
        for e in errors:
            print(f"  - {e}")
        return 1
    print(f"交付门通过: {manifest.get('title', '无标题')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
