#!/usr/bin/env python3
"""audit_sensitive_scan.py — 扫描审计/日志文本中疑似凭证值，输出脱敏报告。

纯 Python 标准库。用法：
  audit_sensitive_scan.py [--json] <文件...>

识别四类（类别名）：
  key-value    键值对形式的 token/key/password/secret（及 api_key、
               access_token、client_secret、apiKey 等复合键名），
               或 Bearer 后跟非空值
  hex-long     长十六进制串（>=32 位；即使标注为 sha256 上下文也报）
  jwt          JWT 形：三段 base64url（每段 >=8 字符，点号分隔）
  private-key  私钥头标记（-----BEGIN ... PRIVATE KEY-----）

报告只含：文件、行号、类别、命中值长度、命中值 sha256 前 8 位；
绝不打印命中值本身或其任何片段。已脱敏值（***、[redacted]、
<redacted>、空值、null）不报。同一处命中只报一次（更具体的类别
优先：private-key > jwt > key-value > hex-long，重叠命中去重）。

退出码：无命中 0；有命中 10；文件缺失/读不了 1；参数错 2。
文件错误优先于命中（有文件读不了时退出 1，其余文件照常扫描报告）。
--json 输出机器可读汇总：files、findings 数组、counts 按类别计数。
"""
import hashlib
import json
import re
import sys

CATEGORIES = ("key-value", "hex-long", "jwt", "private-key")

# 已脱敏值（小写比较）：不报
REDACTED = {"", "***", "[redacted]", "<redacted>", "null"}

# 敏感键名：token/key/password/secret 本身，或下划线/连字符/驼峰复合键名
_KEY = (
    r"(?:[A-Za-z0-9]+[_-])*(?:token|key|password|secret)(?:[_-][A-Za-z0-9]+)*"
    r"|(?-i:[a-z]+(?:Token|Key|Password|Secret)(?:[A-Z][a-z0-9]*)*)"
)
# 键值对：键 [=:] 值（值可带引号）；JSON 形 "token": "value" 同样命中
_KV_RE = re.compile(
    r"(?i)(?<![A-Za-z0-9_-])[\"']?(?:" + _KEY + r")[\"']?\s*[:=]\s*"
    r"(?:\"([^\"]*)\"|'([^']*)'|([^\s,;}\]]+))"
)
# Bearer <value>
_BEARER_RE = re.compile(r"(?i)\bBearer[ \t]+([A-Za-z0-9._~+/=-]+)")
# JWT 形：三段 base64url，每段 >=8
_JWT_RE = re.compile(
    r"\b[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
# 长十六进制串 >=32
_HEX_RE = re.compile(r"\b[0-9a-fA-F]{32,}\b")
# 私钥头标记
_PRIV_RE = re.compile(r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----")

# 类别优先级（数字小者优先，用于重叠去重）
_PRIORITY = {"private-key": 0, "jwt": 1, "key-value": 2, "hex-long": 3}


def _is_redacted(value):
    v = value.strip().strip("\"'")
    if v.lower() in REDACTED:
        return True
    if v and set(v) == {"*"}:  # **** 等全星号脱敏
        return True
    return False


def _finding(path, lineno, category, value):
    return {
        "file": path,
        "line": lineno,
        "category": category,
        "length": len(value),
        "sha256_prefix": hashlib.sha256(value.encode("utf-8")).hexdigest()[:8],
    }


def scan_line(path, lineno, line):
    """扫描一行，返回 findings 列表（不含命中值本身）。"""
    candidates = []  # (start, end, category, value)

    for m in _PRIV_RE.finditer(line):
        candidates.append((m.start(), m.end(), "private-key", m.group(0)))
    for m in _JWT_RE.finditer(line):
        candidates.append((m.start(), m.end(), "jwt", m.group(0)))
    for m in _KV_RE.finditer(line):
        value = next(g for g in m.groups() if g is not None)
        if _is_redacted(value):
            continue
        start = m.start(m.lastindex)
        candidates.append((start, start + len(value), "key-value", value))
    for m in _BEARER_RE.finditer(line):
        value = m.group(1)
        if _is_redacted(value):
            continue
        candidates.append((m.start(1), m.end(1), "key-value", value))
    for m in _HEX_RE.finditer(line):
        candidates.append((m.start(), m.end(), "hex-long", m.group(0)))

    # 重叠去重：按起点、优先级、长度排序，贪心保留不重叠者
    candidates.sort(key=lambda c: (c[0], _PRIORITY[c[2]], -(c[1] - c[0])))
    # 同起点多候选时优先级已排序；但更靠后起点的高优先级（如 jwt 在
    # token=<jwt> 中起点晚于键名、与 key-value 值重叠）需先占位，
    # 故先按优先级处理一遍再按位置输出。
    by_priority = sorted(
        candidates, key=lambda c: (_PRIORITY[c[2]], c[0], -(c[1] - c[0])))
    taken = []
    for cand in by_priority:
        if any(cand[0] < t[1] and t[0] < cand[1] for t in taken):
            continue
        taken.append(cand)
    accepted = sorted(taken, key=lambda c: c[0])
    return [_finding(path, lineno, cat, val)
            for _s, _e, cat, val in accepted]


def scan_file(path):
    """扫描一个文件，返回 findings；读不了抛 OSError。"""
    findings = []
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        for lineno, line in enumerate(f, 1):
            findings.extend(scan_line(path, lineno, line.rstrip("\n")))
    return findings


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    json_out = False
    files = []
    for arg in argv:
        if arg == "--json":
            json_out = True
        elif arg in ("-h", "--help"):
            print(__doc__.strip())
            return 0
        elif arg.startswith("-") and arg != "-":
            print("audit_sensitive_scan: unknown option %r" % arg,
                  file=sys.stderr)
            print("usage: audit_sensitive_scan.py [--json] <file...>",
                  file=sys.stderr)
            return 2
        else:
            files.append(arg)
    if not files:
        print("usage: audit_sensitive_scan.py [--json] <file...>",
              file=sys.stderr)
        return 2

    findings = []
    errors = []
    for path in files:
        try:
            findings.extend(scan_file(path))
        except OSError as ex:
            errors.append({"file": path, "error": ex.strerror or str(ex)})

    counts = {cat: 0 for cat in CATEGORIES}
    for f in findings:
        counts[f["category"]] += 1

    if json_out:
        print(json.dumps({
            "files": files,
            "findings": findings,
            "counts": counts,
            "total": len(findings),
            "errors": errors,
        }, ensure_ascii=False, indent=2))
    else:
        for f in findings:
            print("%s:%d: %s length=%d sha256=%s" % (
                f["file"], f["line"], f["category"],
                f["length"], f["sha256_prefix"]))
        if not findings and not errors:
            print("no findings (%d file(s) scanned)" % len(files))
    for e in errors:
        print("audit_sensitive_scan: cannot read %s: %s"
              % (e["file"], e["error"]), file=sys.stderr)

    if errors:
        return 1
    return 10 if findings else 0


if __name__ == "__main__":
    sys.exit(main())
