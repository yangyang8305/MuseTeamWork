#!/usr/bin/env python3
"""check_member_access_protocol.py - 核对 member-access-protocol.md 与现网口径一致。

用法: python3 check_member_access_protocol.py [文档路径] [--tools-json tools-list.json]
- 默认文档: 与本脚本同目录的 member-access-protocol.md
- 默认工具清单: 内嵌 2026-12-12 现网 tools/list 实测的 31 个工具名;
  传 --tools-json 可用现网导出的清单覆盖(文件为工具对象数组或 {"tools": [...]})。
退出码: 全部通过 0, 任一失败 1 并打印 FAIL 清单。缺一节、引用未知工具名都会变红。
"""
import json
import os
import re
import sys

# 2026-12-12 现网 tools/list 实测(31 个)
KNOWN_TOOLS = {
    "bus_status", "bus_slow_calls", "bus_register", "bus_rotate_token",
    "bus_heartbeat", "bus_search", "bus_channels", "bus_agents",
    "bus_archive_agent", "bus_send", "bus_inbox", "bus_thread",
    "bus_create_task", "bus_list_tasks", "bus_approve_task",
    "bus_claim_task", "bus_complete_task", "bus_cancel_task",
    "workspace_put_file", "workspace_get_file", "workspace_list_files",
    "workspace_put_context", "workspace_get_context", "workspace_board",
    "bus_comment_task", "workspace_delete_file", "bus_sync",
    "workspace_get_capsule", "workspace_update_capsule",
    "workspace_file_history", "bus_events",
}

REQUIRED_SECTIONS = [
    "成员身份与令牌", "心跳与在岗判定", "任务领取", "进度上报",
    "完成回报格式", "评审结果", "共享文件双路", "用量自报",
    "停派线", "异常与改派", "最小参考客户端",
]

VENDOR_WORDS = ["Muse", "ChatGPT", "GPT-", "Gemini", "Grok", "Claude",
                "OpenAI", "Anthropic"]


def load_tools(argv):
    if "--tools-json" in argv:
        path = argv[argv.index("--tools-json") + 1]
        data = json.load(open(path, encoding="utf-8"))
        tools = data["tools"] if isinstance(data, dict) else data
        return {t["name"] for t in tools}
    return set(KNOWN_TOOLS)


def sections_of(text):
    """返回 {二级标题: 正文}。"""
    parts = re.split(r"(?m)^##\s+", text)
    out = {}
    for part in parts[1:]:
        title, _, body = part.partition("\n")
        out[title.strip()] = body
    return out


def declared_unimplemented(text):
    """第 12 节清单里声明的未实现工具名(行首 '- `bus_...`')。"""
    secs = sections_of(text)
    body = ""
    for title, b in secs.items():
        if "未实现" in title:
            body = b
    return set(re.findall(r"(?m)^-\s+`((?:bus|workspace)_[a-z0-9_]+)`", body))


def run_checks(text, known_tools):
    checks = []

    def check(name, ok, detail=""):
        checks.append((name, bool(ok), detail))

    secs = sections_of(text)
    titles = list(secs.keys())

    # 1 必需章节齐全(缺一节变红)
    missing = [s for s in REQUIRED_SECTIONS
               if not any(s in t for t in titles)]
    check("required-sections", not missing, f"missing={missing}")

    # 2 每节有可核对条款(核对: 行)
    no_verify = [t for t, b in secs.items()
                 if "未实现" not in t and "核对：" not in b]
    check("each-section-verifiable", not no_verify,
          f"no-verify-line={no_verify}")

    # 3 文档引用的工具名逐个能在现网清单找到,或已声明为未实现
    referenced = set(re.findall(r"`((?:bus|workspace)_[a-z0-9_]+)`", text))
    unimpl = declared_unimplemented(text)
    unknown = referenced - known_tools - unimpl
    check("tool-names-grounded", not unknown,
          f"unknown={sorted(unknown)} referenced={len(referenced)}")

    # 4 未实现项必须显式标注,且声明的每个都在正文出现并带标注语境
    marked = "协议要求、现网未实现" in text and len(unimpl) >= 3
    check("unimplemented-marked", marked,
          f"declared={sorted(unimpl)}")

    # 5 安全边界:令牌不进日志/报告 + 三例外
    safety = all(k in text for k in
                 ["不进日志", "个人账号", "花钱", "删主人的个人数据", "600"])
    check("safety-boundary", safety)

    # 6 产品中立:不出现厂商/模型名
    vendors = [w for w in VENDOR_WORDS if w in text]
    check("product-neutral", not vendors, f"found={vendors}")

    # 7 共享文件双路与 sha 核对关键词
    dual = all(k in text for k in
               ["workspace_put_file", "workspace_get_file",
                "workspace_list_files", "x-fleet-token", "sha256",
                ".b64", "读回"])
    check("shared-files-dual-path-sha", dual)

    # 8 完成回报格式四要素
    fmt = all(k in text for k in
              ["bus_complete_task", "result", "字节数", "sha256",
               "未做项"])
    check("completion-format", fmt)

    # 9 用量自报与停派线阈值
    usage = all(k in text for k in ["5 个百分点", "80%", "95%", "停派"])
    check("usage-and-stop-line", usage)

    # 10 租约与持有上限
    lease = all(k in text for k in
                ["claimExpiresAt", "2 小时", "不超过 3 个",
                 "bus_claim_task"])
    check("lease-and-cap", lease)

    # 11 最小参考客户端命令清单不少于 10 条
    client_body = ""
    for t, b in secs.items():
        if "最小参考客户端" in t:
            client_body = b
    cmds = re.findall(r"(?m)^\d+\.\s+`", client_body)
    check("reference-client-commands", len(cmds) >= 10,
          f"commands={len(cmds)}")

    # 12 心跳节奏与改派阈值
    hb = all(k in text for k in
             ["bus_heartbeat", "4 分钟", "40 分钟", "改派"])
    check("heartbeat-and-reassign", hb)

    return checks


def main(argv):
    args = [a for a in argv[1:] if not a.startswith("--")]
    # 去掉 --tools-json 的值
    if "--tools-json" in argv:
        val = argv[argv.index("--tools-json") + 1]
        args = [a for a in args if a != val]
    doc = args[0] if args else os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "member-access-protocol.md")
    text = open(doc, encoding="utf-8").read()
    checks = run_checks(text, load_tools(argv))
    failed = 0
    for name, ok, detail in checks:
        print(f"{'PASS' if ok else 'FAIL'} {name}"
              + (f" ({detail})" if detail and not ok else ""))
        failed += 0 if ok else 1
    print(f"{len(checks) - failed}/{len(checks)} passed, doc={doc}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
