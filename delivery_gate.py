#!/usr/bin/env python3
"""delivery_gate.py — 交付门校验（任务 #1797 非 UI 分支候选，未部署）。

基线为 #1762 合并候选（8722B，sha256 c4ab3ed9 开头）：截图存在且
改前/改后不同、数据新鲜（max_data_age_hours 默认 24、上限 72）、
测试 failed=0，另有小图拒绝、timed_out=0、严格整数、run_summary
对账。本候选按 #1786 报告与清单候选增 delivery_type 分支：

- delivery_type="ui"：仍强制 before/after 截图存在、非小图、sha
  不同，且须声明同页同视口（每侧 {"path","page","viewport"}，
  或 pair 层 page/viewport 两侧共用）；page/viewport 不一致拒绝。
- delivery_type="non_ui"（别名 "non_ui_test_candidate"，#1786
  候选清单口径）：不要求 before/after，改校验 screenshots_current
  非空列表，每项 {"path","bytes","sha256"} 须文件存在、实际
  bytes>=1024 且与声明 bytes 一致、sha256 与清单一致；
  data_asof 须 24 小时内（max_data_age_hours 不得超过 24）；
  tests failed=0 等其余校验不变。
- 缺 delivery_type：按旧清单走 ui 旧口径（before/after 字符串
  路径，不强制 page/viewport 声明；已声明则仍核一致），兼容
  现行清单。
- 其他 delivery_type 值：未知类型直接拒绝，不猜分支。
- 截图路径须为清单目录内相对路径，绝对路径或 ../ 逃逸拒绝。

清单（JSON 对象）示例（ui）：
  {
    "delivery_type": "ui",
    "screenshots": {
      "before": {"path": "shots/before.png", "page": "usage",
                 "viewport": "1600x900"},
      "after": {"path": "shots/after.png", "page": "usage",
                "viewport": "1600x900"}},
    "data_asof": "2026-12-14 18:00 JST",
    "max_data_age_hours": 24,
    "tests": {"passed": 42, "failed": 0, "timed_out": 0}
  }
非 UI 示例见 #1786 delivery-manifest-candidate.json。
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
# 1024B：真实控制台截图为数万至数十万字节（#1786 两图 69360B/
# 220735B），空白/报错图远小于 1KB，沿基线口径拒绝小图凑数。
MIN_SCREENSHOT_BYTES = 1024
UI_DELIVERY_TYPES = {"ui"}
# non_ui_test_candidate 为 #1786 候选清单已用值，作别名接受；
# 其余未列明值一律未知拒绝，避免拼写变体绕过分支。
NON_UI_DELIVERY_TYPES = {"non_ui", "non_ui_test_candidate"}
# 非 UI 证据是「当前状态截图 + 测试结果」，截图证明的是交付时点
# 的现网状态；超过 24 小时即不再代表交付时状态（与基线默认
# max_data_age_hours=24 同口径，#1797 规格定死），故非 UI 不许
# 用 max_data_age_hours 放宽到 72。
NON_UI_MAX_DATA_AGE_HOURS = 24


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


def _resolve_inside(base_dir, rel):
    """清单目录内相对路径解析；绝对路径/逃逸/非字符串返回 None。"""
    if not isinstance(rel, str) or not rel.strip():
        return None
    if os.path.isabs(rel):
        return None
    base = os.path.abspath(base_dir)
    path = os.path.abspath(os.path.join(base, rel))
    if os.path.commonpath([base, path]) != base:
        return None
    return path


def _screenshot_side(value):
    """归一单侧截图为 (path, page, viewport)；形状不对返回 None。
    支持 "shots/x.png" 或 {"path":..,"page":..,"viewport":..}。"""
    if isinstance(value, str):
        return (value, None, None)
    if not isinstance(value, dict):
        return None
    path, page, viewport = (value.get("path"), value.get("page"),
                            value.get("viewport"))
    if not isinstance(path, str):
        return None
    if page is not None and not isinstance(page, str):
        return None
    if viewport is not None and not isinstance(viewport, str):
        return None
    return (path, page, viewport)


def _screenshot_pairs(manifest):
    """归一截图声明为 [{before, after, page, viewport}]；形状不对
    返回 None。支持 {"before":..,"after":..} 或其列表，pair 层
    page/viewport 为两侧共用声明。"""
    shots = manifest.get("screenshots")
    if isinstance(shots, dict):
        shots = [shots]
    if not isinstance(shots, list) or not shots:
        return None
    pairs = []
    for item in shots:
        if not isinstance(item, dict):
            return None
        before = _screenshot_side(item.get("before"))
        after = _screenshot_side(item.get("after"))
        page, viewport = item.get("page"), item.get("viewport")
        if before is None or after is None:
            return None
        if page is not None and not isinstance(page, str):
            return None
        if viewport is not None and not isinstance(viewport, str):
            return None
        pairs.append({"before": before, "after": after,
                      "page": page, "viewport": viewport})
    return pairs


def _check_screenshot_file(errors, base_dir, rel, label):
    """校验单个截图文件存在且非小图，返回 sha256 或 None。"""
    path = _resolve_inside(base_dir, rel)
    if path is None:
        errors.append(f"{label}截图路径不合法（须为清单目录内"
                      f"相对路径）: {rel}")
        return None
    if not os.path.isfile(path):
        errors.append(f"{label}截图不存在: {rel}")
        return None
    if os.path.getsize(path) < MIN_SCREENSHOT_BYTES:
        errors.append(
            f"{label}截图过小（<1KB，疑空白/报错图）: {rel}")
    return _sha256(path)


def _validate_ui_screenshots(manifest, base_dir, explicit):
    errors = []
    pairs = _screenshot_pairs(manifest)
    if pairs is None:
        return ["必须声明改前/改后截图 screenshots.before/after"]
    for pair in pairs:
        digests = []
        for label, side in (("改前", pair["before"]),
                            ("改后", pair["after"])):
            digests.append(_check_screenshot_file(
                errors, base_dir, side[0], label))
        if digests[0] and digests[0] == digests[1]:
            errors.append("改前/改后截图 sha256 相同，界面无可见变化"
                          "或截图未更新")
        # 同页同视口：侧声明优先，缺省用 pair 层共用声明
        for idx, field, zh in ((1, "page", "同页"),
                               (2, "viewport", "同视口")):
            before_v = pair["before"][idx] or pair[field]
            after_v = pair["after"][idx] or pair[field]
            if explicit and (not before_v or not after_v):
                errors.append(
                    f"UI 交付须声明改前/改后{zh} {field}"
                    f"（screenshots.before/after 的 {field}）")
            elif before_v and after_v and before_v != after_v:
                errors.append(
                    f"改前/改后截图 {field} 不一致（须{zh}）: "
                    f"{before_v} vs {after_v}")
    return errors


def _validate_current_screenshots(manifest, base_dir):
    """non_ui 分支：screenshots_current 存在/bytes/sha 与清单一致。"""
    shots = manifest.get("screenshots_current")
    if not isinstance(shots, list) or not shots:
        return ["non_ui 交付必须声明 screenshots_current 非空列表"
                "（每项含 path/bytes/sha256）"]
    errors = []
    for item in shots:
        if not isinstance(item, dict) \
                or not isinstance(item.get("path"), str) \
                or not isinstance(item.get("sha256"), str) \
                or not re.fullmatch(r"[0-9a-fA-F]{64}",
                                    item["sha256"]):
            errors.append("screenshots_current 每项须含 path 与"
                          f" 64 位 sha256: {item!r}")
            continue
        rel = item["path"]
        digest = _check_screenshot_file(errors, base_dir, rel, "当前")
        if digest is None:
            continue
        if digest != item["sha256"].lower():
            errors.append(f"当前截图 sha256 与清单不一致: {rel}")
        declared = item.get("bytes")
        if declared is not None:
            actual = os.path.getsize(
                _resolve_inside(base_dir, rel))
            if isinstance(declared, bool) \
                    or not isinstance(declared, int) \
                    or declared != actual:
                errors.append(
                    f"当前截图 bytes 与清单不一致: {rel} "
                    f"清单 {declared!r} vs 实际 {actual}")
    return errors


def validate_manifest(manifest, base_dir=".", now=None):
    """返回错误列表（空 = 过门）。now 可注入供测试。"""
    # F-17.1：顶层必须是 JSON 对象
    if not isinstance(manifest, dict):
        return ["交付清单顶层必须是 JSON 对象"]
    errors = []
    now_dt = now or datetime.now(timezone.utc)

    # delivery_type 分支：缺省按旧清单走 ui；未知类型拒绝不猜
    if "delivery_type" not in manifest:
        delivery_type, explicit = "ui", False
    elif isinstance(manifest["delivery_type"], str) \
            and manifest["delivery_type"] in UI_DELIVERY_TYPES:
        delivery_type, explicit = "ui", True
    elif isinstance(manifest["delivery_type"], str) \
            and manifest["delivery_type"] in NON_UI_DELIVERY_TYPES:
        delivery_type, explicit = "non_ui", True
    else:
        return [f"未知 delivery_type: "
                f"{manifest['delivery_type']!r}"
                f"（须为 ui / non_ui）"]

    # 截图：ui 强制 before/after 同页同视口 sha 不同；
    # non_ui 校验 screenshots_current 存在/bytes/sha 一致
    if delivery_type == "ui":
        errors.extend(_validate_ui_screenshots(
            manifest, base_dir, explicit))
    else:
        errors.extend(_validate_current_screenshots(
            manifest, base_dir))

    # 数据新鲜度：max_data_age_hours 须 (0,72] 数字（非 bool）
    max_age_h = manifest.get("max_data_age_hours", 24)
    if isinstance(max_age_h, bool) \
            or not isinstance(max_age_h, (int, float)) \
            or max_age_h <= 0 or max_age_h > 72:
        errors.append(f"max_data_age_hours 不合法: {max_age_h!r}"
                      "（须为 0 < h <= 72）")
        max_age_h = 24
    if delivery_type == "non_ui" \
            and max_age_h > NON_UI_MAX_DATA_AGE_HOURS:
        errors.append(
            f"non_ui 交付 data_asof 须 24 小时内，"
            f"max_data_age_hours 不得超过 24: {max_age_h!r}")
        max_age_h = NON_UI_MAX_DATA_AGE_HOURS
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
