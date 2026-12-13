#!/usr/bin/env python3
import hashlib, subprocess, sys, os
os.chdir(os.path.expanduser("~/workspace/muse-fleet"))
def run(cmd):
    print("+", cmd[:3], flush=True)
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    print(r.stdout[-2000:]); print(r.stderr[-1000:], file=sys.stderr)
    return r

# smoke source dual place
src = "smoke 20261213t source round 2049\n" + "fleet smoke dual-route sha256 check line\n"*5
reply = "smoke 20261213t reply worker-02\n"
open("smoke-20261213t.txt","w").write(src)
print("src", len(src.encode()), hashlib.sha256(src.encode()).hexdigest())
print("reply", len(reply.encode()), hashlib.sha256(reply.encode()).hexdigest())
run(["python3","fleet_file.py","put","--force","smoke-20261213t.txt"])
run(["python3","fleet_ws.py","put","smoke-20261213t.txt","smoke-20261213t.txt"])
# inputs for round_close fix
run(["python3","fleet_ws.py","put","inputs-20261213-2049/round_close_check.py","round_close_check.py"])
run(["python3","fleet_ws.py","put","inputs-20261213-2049/test_round_close_check.py","tests/test_round_close_check.py"])

common = """
交付方式（四件通用）：产出放共享工作区双路（fleet-ws 与中转共享区同路径），逐件读回核 sha 后在回报里逐件写明路径、字节数、sha256。不要部署现网，不要改 server.mjs/数据接口，不要动别人的文件。回报用中文，写清做了什么、测试结果、基线对照结果。
"""

body_ui = """对象：控制台 v168 候选，基线 console-v167.html.b64（双路已放，解码 480759 字节 sha256 c6b8fe02cda29ce43aa22a735ca33aca051747b0b3fbc9361553b7a608178f87，取回先核对）。
任务（均衡清单 UI 项「390 窄屏导航折叠与表格列收敛」）：390px 窄屏下顶部横向导航条可横滑但无折叠/无当前页可见保证，宽表格在 390 下靠横滚看全。做两件事合为一项：(1) 390 下导航条当前页自动滚入可见区，并加左右渐隐提示可横滑；(2) 主要表格（看板/待审/告警/审计/用量台账）在 390 下列宽收敛：次要列可截断省略、关键列（名称/状态/数字）不折行，页面无横向溢出。只用已有设计令牌，不加新色值；1600/2560/3840 桌面行为不回归；不改数据接口与刷新节律。
验收标准：新测试不少于 6 项对 v168 全过、对 v167 基线有失败；改前 1600x900、改后 1600x900、改后 390x844 三张截图（同页同数据状态，390 须含导航条与一张宽表）逐张自审并在 report.md 写审查结论（导航当前页可见、渐隐提示在、表格关键列看全、无横向溢出、与刷新轻提示/回到顶部芯片不重叠）；JS 无报错。
交付：task-<本任务号>/console-v168.html.b64、tests/test_*.mjs（及 .b64）、diff.patch（及 .b64）、shots/ 三张截图 .b64、report.md（及 .b64）。
""" + common

body_doc = """对象：round_close_check.py 解析口径修正（本轮新提，文档与接入类）。输入已放 fleet-ws：inputs-20261213-2049/round_close_check.py（9643 字节 sha256 dd6fef1d4c8ffabc0752172bd1370e295b829f337d69993c7b1767443b281051）与同目录 test_round_close_check.py（5977 字节 sha256 3905ed5e81185c218d0f604e2a1441902238142f7f4014b8037840fd5a233946），取回先核 sha。
背景（总管 2026-12-13 20:49 轮真实仓库实跑发现）：脚本把 STATUS 轮次条目第一条 bullet 当 round 标题、round_time 解析出 02:80、类别计数解析出垃圾键（「（=6」「v21=5」）、正文里提及的历史任务号（#700）与控制台自动派用量自报（#1106/#1107）被算进差集。修法：(1) round 标题取「## YYYY-MM-DD HH:MM 轮」标题行，round_time 取该标题时间；(2) 类别计数只认「当日类别计数」行里七类固定名（UI/功能/可靠性与缺陷/测试/性能/安全与权限/文档与接入）；(3) STATUS 任务号集合只收「验收/新派/派」语境行与子条目开头的任务号，纯提及（如「任务#700」在测试说明里）不收；用量自报类任务号允许 --ignore 逗号清单排除。退出码口径不变（差集非空或未勾无交接 1、全对上 0、坏文件 2），--json 字段保持兼容只增不减。
验收标准：既有 12 项测试全过不回归；新增不少于 6 项覆盖上述四类误报样本（标题行、垃圾计数键、纯提及任务号、--ignore 排除），对旧版脚本有失败；构造样本实跑输出可复算。真实 STATUS/deliveries 不在共享区，缺省实跑如实报，不许编造。
交付：task-<本任务号>/round_close_check.py（及 .b64）、tests/test_round_close_check.py（及 .b64）、diff.patch（及 .b64）、report.md（及 .b64）。
""" + common

body_perf = """对象：新只读脚本 ws_quota_growth.py（性能类，本轮推进）。背景：共享区已 2305 件、配额 critical 连续多轮，增长速率与预计触顶靠感觉；已有 ws_large_files.py（大文件 Top）与 ws_stale_baseline_scan.py（过期基线候选），本项只做增长速率与触顶预测，不重复那两项。
规格：读共享区清单 JSON（--from-json，数组或 {files:[...]}，字段 name/path、size/bytes，缺时间字段时按文件名里的日期或 --now 注入处理并标 unknown），另支持 --history 读多份带时间戳的清单快照 JSON（[{at,total_files,total_bytes},...]）算日增件数/字节线性速率；给定 --quota-files/--quota-bytes（缺省只报现状不预测）输出预计触顶天数（速率<=0 或样本不足标 unknown 不报错）；按顶层目录汇总件数/字节 Top5；支持 --json；坏输入退出 2。
验收标准：构造样本（两快照日增可手算、速率零、样本不足、坏输入、目录汇总）判定正确；新测试不少于 8 项且无脚本基线对照有失败；用构造的真实量级样本（2305 件级）实跑输出可复算。只读，不删不写共享区（交付件除外）。
交付：task-<本任务号>/ws_quota_growth.py（及 .b64）、tests/test_ws_quota_growth.py（及 .b64）、report.md（及 .b64）。
""" + common

body_smoke = f"""冒烟 20261213t：共享工作区双向传文件 sha256 核对。源文件 smoke-20261213t.txt 已放双路（fleet-ws 原文、中转共享区 .b64），{len(src.encode())} 字节 sha256 {hashlib.sha256(src.encode()).hexdigest()}。
做法：双路取回源文件核 sha 一致后，把回写 smoke-20261213t-reply.txt 放回双路（fleet-ws 原文、中转 .b64），内容恰为一行：{reply.strip()}（含末尾换行，{len(reply.encode())} 字节，sha256 {hashlib.sha256(reply.encode()).hexdigest()}）。逐路读回核 sha，回报写明源与回写字节数和 sha。不要改源文件，不要做其他事。"""

run(["python3","fleet_send.py","task","--baseline","console-v167.html.b64","worker-01","390窄屏导航折叠与表格列收敛（控制台 v168 候选）",body_ui])
run(["python3","fleet_send.py","task","worker-01","轮次收尾核对解析口径修正 round_close_check（文档项）",body_doc])
run(["python3","fleet_send.py","task","worker-01","共享区配额增长速率与触顶预测脚本 ws_quota_growth（性能项）",body_perf])
run(["python3","fleet_send.py","task","--force","--override-reason","例行冒烟，每轮一件，标题同款属预期","worker-02","冒烟 20261213t 双向文件核对",body_smoke])
