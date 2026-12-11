#!/usr/bin/env python3
"""#896 核对：member-protocol 与 guide 的 workspace_put_file 409 口径。
用法: check_member_protocol_409_896.py [protocol.md guide.md]
缺省核对脚本同目录两文档。全部通过退出 0，任一失败退出 1。"""
import pathlib, re, sys
here = pathlib.Path(__file__).resolve().parent
paths = [pathlib.Path(a) for a in sys.argv[1:3]] or [here/"member-protocol.md", here/"member-protocol-guide.md"]
OLD = ["写已存在路径会覆盖", "写入被覆盖", "覆盖了别人的文件", "覆盖前先"]
REQUIRED = ["409", "CONFLICT", "幂等", "先删后写", "workspace_delete_file",
            "删除归属限制尚未验证", "删他人文件前先与总管确认", "原文保留"]
fails = []
for p in paths:
    try: text = p.read_text(encoding="utf-8")
    except OSError as e:
        fails.append(f"{p}: 读不到 ({e})"); continue
    for old in OLD:
        if old in text: fails.append(f"{p.name}: 仍含旧表述 {old!r}")
    # 类表述: 写已存在路径...覆盖 (同句)
    if re.search(r"写已存在路径[^。\n]{0,12}覆盖", text):
        fails.append(f"{p.name}: 仍含「写已存在路径…覆盖」类表述")
    for req in REQUIRED:
        if req not in text: fails.append(f"{p.name}: 缺要素 {req!r}")
if fails:
    print("FAIL"); [print("-", f) for f in fails]; sys.exit(1)
print("OK: 两文档无旧覆盖表述，且含 409/CONFLICT/幂等/先删后写四要素")
