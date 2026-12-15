#!/usr/bin/env python3
import subprocess, sys, re
COMMON = ("动手前先读共享区 coding-discipline.md.b64 解码版执行卡，"
"交付报告必须附「编码纪律交付前自查」一节逐项留证据；没读卡不许动手。先查后说：只报核实过的数字，"
"转述标明转述。密钥只读文件不写进任何输出/报告。未改现网、未部署、未动主人账号、未改控制台UI"
"（收尾期UI保持现状）。报告原文+.b64双路交付（中转+fleet-ws同路径 task-<id>/report.md），"
"读回核字节/sha一致后 bus_send 回总管并标完成。")
TASKS = [
("worker-02","冒烟 20261215bk 双向传文件核对",
COMMON+" 对象：源 smoke-20261215bk.txt（51B sha256 c17e9eed500cf77d96299218a218037e0dffbabbd7af89fdaf2c26d37265ef2c，"
"总管已双路放置 smoke_source_gate 退出0）。步骤：两路各取源核sha一致；写回写 smoke-20261215bk-reply.txt"
"（含源sha、你的名字、JST时刻）原文+.b64双路放置，读回核sha。验收：smoke_dual_check 四格一致。"),
("worker-02","伪测试重写第二十八批 scan_alerts 与 scrollbar_870",
COMMON+" 对象：#1397报告队列其后两件 test_console_scan_alerts.mjs（C类6）与 test_console_scrollbar_870.mjs（B类6，#1267清单口径，"
"取件先核字节/sha与inventory一致，不一致停下回报）。步骤：逐件说明伪在哪（照实现输出/精确文本出题）并实跑原件；"
"从规格重写为 *_spec 件，含正常/边界/负面用例，期望值来自规格不抄实现输出；故意改坏被测逻辑一处验变红、恢复转绿，"
"证据入run.log；未搬运部分明说；队列其后下两件列明。原测试未删未改。交付 task-<id>/report.md、run.log、rewritten/两件原文+.b64双路。"),
("worker-02","共享区配额现状只读复核（09:09轮）",
COMMON+" 对象：共享区配额现状只读复核（#1398清理第五轮删后1647/2000、critical=0，09:08 JST三口径；本轮只读不删，"
"避免与后续清理双写）。步骤：三口径现抓（中转清单件数、quota告警fileCount、/api/state relayFiles total）逐口径报时刻与数值，"
"对账是否一致；与1647的增量逐项说明来源（期间新增交付）；critical是否为0明说。验收：三口径数字与时刻齐全，不一致明说不凑。"),
]
for member,title,body in TASKS:
    r=subprocess.run(["python3","fleet_send.py","task",member,title,body],capture_output=True,text=True)
    print(title, r.returncode)
    out=r.stdout+r.stderr
    m=re.findall(r'"id": (\d+)', out)
    print("id", m[-1] if m else "?", out[-300:])
    if r.returncode!=0: sys.exit(1)
