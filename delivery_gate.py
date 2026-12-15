#!/usr/bin/env python3
"""delivery_gate.py — 交付门校验（任务 #1762 合并候选，未部署）。

以 #1202/#1204 共享区候选（8631B）为底，与仓库正本规格三项门规
对照：截图存在且改前/改后不同、数据 24 小时内（max_data_age_hours
默认 24，上限 72）、测试 failed=0，三项均齐且候选另有小图拒绝、
timed_out=0、严格整数、run_summary 对账等额外校验，故保留候选
逻辑仅更新本说明；合入仓库前请总管再与正本逐行 diff，勿盲覆盖。

清单（JSON 对象）示例：
  {
    "screenshots": {"before": "shots/before.png",
                    "after": "shots/after.png"},
    "data_asof": "2026-12-14 18:00 JST",
    "max_data_age_hours": 24,
    "tests": {"passed": 42, "failed": 0, "timed_out": 0}
  }
相对路径按清单所在目录解析。校验不过打印逐条错误并退出 1；
清单读不到/坏 JSON/顶层非对象退出 2（人类可读错误，无 traceback）。
"""
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone

JST = timezone(timedelta(hours=9))
MIN_SCREENSHOT_BYTES = 1024


def _parse_asof(value):
    """解析 data_asof：ISO 带时区、YYYY-MM-DD HH:MM[:SS] [JST|UTC]
    （无标记按东京）、只到日按东京零时。解析不了返回 None。"""
    if not isinstance(value, str) or not value.strip():
        return None
    v = value.strip()
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})"
                 r"(?::(\d{2}))?\s*(UTC|JST)?", v)
    if m:
        tz = timezone.utc if m.group(7) == "UTC" else JST
        try:
            return datetime(int(m.group(1)), int(m.group(2)),
                            int(m.group(3)), int(m.group(4)),
                            int(m.group(5)), int(m.group(6) or 0),
                            tzinfo=tz)
        except ValueError:
            return None
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", v)
    if m:
        try:
            return datetime(int(m.group(1)), int(m.group(2)),
                            int(m.group(3)), tzinfo=JST)
        except ValueError:
            return None
    try:
        dt = datetime.fromisoformat(v.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=JST)


def _sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _screenshot_pairs(manifest):
    """归一截图声明为 [(before, after)]；形状不对返回 None。
    支持 {"before":..,"after":..} 或 [{"before":..,"after":..}, ...]。"""
    shots = manifest.get("screenshots")
    if isinstance(shots, dict):
        shots = [shots]
    if not isinstance(shots, list) or not shots:
        return None
    pairs = []
    for item in shots:
        if not isinstance(item, dict):
            return None
        before, after = item.get("before"), item.get("after")
        if not isinstance(before, str) or not isinstance(after, str):
            return None
        pairs.append((before, after))
    return pairs


def validate_manifest(manifest, base_dir=".", now=None):
    """返回错误列表（空 = 过门）。now 可注入供测试。"""
    # F-17.1：顶层必须是 JSON 对象
    if not isinstance(manifest, dict):
        return ["交付清单顶层必须是 JSON 对象"]
    errors = []
    now_dt = now or datetime.now(timezone.utc)

    # 截图：存在、非空白小图（<1KB 拒）、改前改后 sha 须不同
    pairs = _screenshot_pairs(manifest)
    if pairs is None:
        errors.append("必须声明改前/改后截图 screenshots.before/after")
    else:
        for before, after in pairs:
            digests = []
            for label, rel in (("改前", before), ("改后", after)):
                path = os.path.join(base_dir, rel)
                if not os.path.isfile(path):
                    errors.append(f"{label}截图不存在: {rel}")
                    digests.append(None)
                    continue
                if os.path.getsize(path) < MIN_SCREENSHOT_BYTES:
                    errors.append(
                        f"{label}截图过小（<1KB，疑空白/报错图）: {rel}")
                digests.append(_sha256(path))
            if digests[0] and digests[0] == digests[1]:
                errors.append("改前/改后截图 sha256 相同，界面无可见变化"
                              "或截图未更新")

    # 数据新鲜度：max_data_age_hours 须 (0,72] 数字（非 bool）
    max_age_h = manifest.get("max_data_age_hours", 24)
    if isinstance(max_age_h, bool) \
            or not isinstance(max_age_h, (int, float)) \
            or max_age_h <= 0 or max_age_h > 72:
        errors.append(f"max_data_age_hours 不合法: {max_age_h!r}"
                      "（须为 0 < h <= 72）")
        max_age_h = 24
    asof_raw = manifest.get("data_asof", manifest.get("asof"))
    asof_dt = _parse_asof(asof_raw)
    if asof_dt is None:
        errors.append(f"data_asof 缺失或解析不了: {asof_raw!r}")
    else:
        age_h = (now_dt - asof_dt).total_seconds() / 3600
        if age_h < -1:
            errors.append(f"data_asof 在未来: {asof_raw!r}")
        elif age_h > max_age_h:
            errors.append(f"数据已过期: asof {asof_raw!r} 距今 "
                          f"{age_h:.1f} 小时 > 上限 {max_age_h} 小时")

    # 测试：passed/failed/timed_out 严格真整数（排除 bool）
    tests = manifest.get("tests")
    if not isinstance(tests, dict) or "passed" not in tests \
            or "failed" not in tests:
        errors.append("必须声明测试结果 tests.passed / tests.failed")
    else:
        passed, failed = tests["passed"], tests["failed"]
        timed_out = tests.get("timed_out", 0)
        if isinstance(passed, bool) or not isinstance(passed, int) \
                or isinstance(failed, bool) \
                or not isinstance(failed, int):
            errors.append("tests.passed / tests.failed 必须为整数")
        else:
            if failed != 0:
                errors.append(f"测试有失败: {failed} 项，不许报完成")
            if passed <= 0:
                errors.append("测试通过数为 0，等于没测")
        if isinstance(timed_out, bool) \
                or not isinstance(timed_out, int) or timed_out != 0:
            errors.append(f"测试有超时项: {timed_out}，不许报完成")
        # 可选证据核对：声明 run_summary 时与真实记录对账
        summary_rel = tests.get("run_summary")
        if summary_rel is not None:
            errors.extend(_check_run_summary(
                summary_rel, base_dir, passed, failed, timed_out))
    return errors


def _check_run_summary(rel, base_dir, passed, failed, timed_out):
    path = os.path.join(base_dir, str(rel))
    try:
        with open(path, encoding="utf-8") as f:
            lines = [ln for ln in f.read().splitlines() if ln.strip()]
        record = json.loads(lines[-1]) if lines else None
    except (OSError, ValueError):
        return [f"tests.run_summary 读不到或非法: {rel}"]
    if not isinstance(record, dict):
        return [f"tests.run_summary 末行不是 JSON 对象: {rel}"]
    errors = []
    for key, declared in (("passed", passed), ("failed", failed),
                          ("timed_out", timed_out)):
        if key in record and record[key] != declared:
            errors.append(
                f"tests.{key} 与 run-summary 证据不一致: "
                f"清单 {declared!r} vs 记录 {record[key]!r}")
    return errors


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if len(argv) != 1:
        print("用法: delivery_gate.py <manifest.json>", file=sys.stderr)
        return 2
    path = argv[0]
    # F-17.4：读不到/坏 JSON 给人类可读错误 + 退出码 2，无 traceback
    try:
        with open(path, encoding="utf-8") as f:
            manifest = json.load(f)
    except OSError as e:
        print(f"交付门: 清单读不到: {path} ({e.strerror or e})",
              file=sys.stderr)
        return 2
    except json.JSONDecodeError as e:
        print(f"交付门: 清单不是合法 JSON: {path} ({e})",
              file=sys.stderr)
        return 2
    errors = validate_manifest(
        manifest, base_dir=os.path.dirname(os.path.abspath(path)))
    if errors:
        for err in errors:
            print(f"交付门未过: {err}", file=sys.stderr)
        return 1
    print("交付门通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
