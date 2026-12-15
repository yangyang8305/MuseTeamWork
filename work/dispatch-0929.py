#!/usr/bin/env python3
import subprocess, sys, re
COMMON = ("动手前先读共享区 coding-discipline.md.b64 解码版执行卡，"
"交付报告必须附「编码纪律交付前自查」一节逐项留证据；没读卡不许动手。先查后说：只报核实过的数字，"
"转述标明转述。密钥只读文件不写进任何输出/报告。未改现网、未部署、未动主人账号、未改控制台UI"
"（收尾期UI保持现状）。报告原文+.b64双路交付（中转+fleet-ws同路径 task-<id>/report.md），"
"读回核字节/sha一致后 bus_send 回总管并标完成。")
TASKS = [
("worker-02","冒烟 20261215bl 双向传文件核对",
COMMON+" 对象：源 smoke-20261215bl.txt（51B sha256 dc85f3c16c46168ced19cb9898b1f598b3de34e2fdf299ac2e6c2e3271a22b2b，"
"总管已双路放置 smoke_source_gate 退出0）。步骤：两路各取源核sha一致；写回写 smoke-20261215bl-reply.txt"
"（含源sha、你的名字、JST时刻）原文+.b64双路放置，读回核sha。验收：smoke_dual_check 四格一致。"),
("worker-02","伪测试重写第二十九批 search_highlight_850 与 silence_get_readonly_788",
COMMON+" 对象：#1404报告队列其后两件 test_console_search_highlight_850.mjs（B类6）与 test_console_silence_get_readonly_788.mjs（C类0，#1267清单口径，"
"取件先核字节/sha与inventory一致，不一致停下回报）。步骤：逐件说明伪在哪（照实现输出/精确文本出题）并实跑原件；"
"从规格重写为 *_spec 件，含正常/边界/负面用例，期望值来自规格不抄实现输出；故意改坏被测逻辑一处验变红、恢复转绿，"
"证据入run.log；未搬运部分明说；队列其后下两件列明。原测试未删未改。交付 task-<id>/report.md、run.log、rewritten/两件原文+.b64双路。"),
("worker-02","共享区配额清理第六轮实删",
COMMON+" 对象：共享区配额清理第六轮（#1405只读复核1666/2000、83.3% warning、critical=0，候选 task≤1360 的.b64副本291件、1361-1375的27件）。"
"口径：只删 task≤1375 已批准任务的 .b64 副本，最多90件，目标删后≤1580；禁删 smoke-*、原文报告、未批准/在途任务文件、tests/。"
"步骤：删前清单逐件核任务号与批准状态，逐件删并记录成功/失败，删后三口径复核（清单/quota告警//api/state relayFiles）对账算式写明。"
"验收：删除件数、失败数、删后件数三口径一致，critical=0。"),
]
for member,title,body in TASKS:
    r=subprocess.run(["python3","fleet_send.py","task",member,title,body],capture_output=True,text=True)
    print(title, r.returncode)
    out=r.stdout+r.stderr
    m=re.findall(r'"id": (\d+)', out)
    print("id", m[-1] if m else "?", out[-300:])
    if r.returncode!=0: sys.exit(1)
