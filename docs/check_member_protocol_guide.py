#!/usr/bin/env python3
"""核对 member-protocol-guide.md 与契约 member-protocol.md 的一致性（任务 #880）。

用法：
  python3 check_member_protocol_guide.py [配套说明路径] [契约路径]
  默认：同目录下 member-protocol-guide.md 与 member-protocol.md。

校验项（任一失败退出码 1，全部通过退出码 0）：
  1. 配套说明里出现的接口名集合（bus_* / workspace_*）是契约接口名集合的子集；
  2. 验收自检清单项数（"- [ ]" 行）>= 8；
  3. 常见错误条数（表格行 "| E<编号>"）>= 6；
  4. 无令牌形态字符串：长十六进制串（32 位及以上连续十六进制字符）。

基线对照：没有配套说明时（文件不存在）直接失败退出 1；把契约本身当
配套说明传入也会失败（无自检清单、无常见错误表）。只用标准库，不连网。
"""
import os
import re
import sys

INTERFACE_RE = re.compile(r"\b(?:bus|workspace)_[a-z_]+\b")
CHECKLIST_RE = re.compile(r"^- \[ \]", re.M)
ERROR_ROW_RE = re.compile(r"^\| E\d+ \|", re.M)
TOKEN_LIKE_RE = re.compile(r"\b[0-9a-fA-F]{32,}\b")


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def main(argv):
    here = os.path.dirname(os.path.abspath(__file__))
    guide_path = argv[1] if len(argv) > 1 else os.path.join(
        here, "member-protocol-guide.md")
    contract_path = argv[2] if len(argv) > 2 else os.path.join(
        here, "member-protocol.md")
    failures = []

    if not os.path.exists(guide_path):
        print(f"FAIL 配套说明不存在：{guide_path}")
        return 1
    if not os.path.exists(contract_path):
        print(f"FAIL 契约不存在：{contract_path}")
        return 1

    guide = read(guide_path)
    contract = read(contract_path)

    guide_ifaces = set(INTERFACE_RE.findall(guide))
    contract_ifaces = set(INTERFACE_RE.findall(contract))
    extra = sorted(guide_ifaces - contract_ifaces)
    if extra:
        failures.append(f"配套说明出现契约没有的接口名：{extra}")
    else:
        print(f"OK 接口名子集：配套说明 {len(guide_ifaces)} 个，"
              f"契约 {len(contract_ifaces)} 个，无编造接口")

    checklist = len(CHECKLIST_RE.findall(guide))
    if checklist < 8:
        failures.append(f"验收自检清单只有 {checklist} 项（要求 >= 8）")
    else:
        print(f"OK 验收自检清单 {checklist} 项（>= 8）")

    errors = len(ERROR_ROW_RE.findall(guide))
    if errors < 6:
        failures.append(f"常见错误只有 {errors} 条（要求 >= 6）")
    else:
        print(f"OK 常见错误 {errors} 条（>= 6）")

    token_like = TOKEN_LIKE_RE.findall(guide)
    if token_like:
        failures.append(f"出现令牌形态长十六进制串 {len(token_like)} 处")
    else:
        print("OK 无令牌形态长十六进制串")

    for msg in failures:
        print(f"FAIL {msg}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
