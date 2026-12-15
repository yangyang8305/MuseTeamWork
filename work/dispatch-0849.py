#!/usr/bin/env python3
import subprocess, sys
COMMON = ("动手前先读共享区 coding-discipline.md.b64 解码版执行卡，"
"交付报告必须附「编码纪律交付前自查」一节逐项留证据；没读卡不许动手。先查后说：只报核实过的数字，"
"转述标明转述。密钥只读文件不写进任何输出/报告。未改现网、未部署、未动主人账号、未改控制台UI"
"（收尾期UI保持现状）。报告原文+.b64双路交付（中转+fleet-ws同路径 task-<id>/report.md），"
"读回核字节/sha一致后 bus_send 回总管并标完成。")
TASKS = [
("worker-02","冒烟 20261215bi 双向传文件核对",
COMMON+" 对象：源 smoke-20261215bi.txt（51B sha256 b13e6070ee661e2b6f5aa67ba894e397a7537de61160d6e35aeecd1055b33166，"
"总管已双路放置 smoke_source_gate 退出0）。步骤：两路各取源核sha一致；写回写 smoke-20261215bi-reply.txt"
"（含源sha、你的名字、JST时刻）原文+.b64双路放置，读回核sha。验收：smoke_dual_check 四格一致。"),
("worker-02","伪测试重写第二十七批 review_bulk 与 review_owner_decision_ui",
COMMON+" 对象：#1392报告队列其后两件 test_console_review_bulk.mjs 与 test_console_review_owner_decision_ui.mjs（#1267清单口径，"
"取件先核字节/sha与inventory一致，不一致停下回报）。步骤：逐件说明伪在哪（照实现输出/精确文本出题）并实跑原件；"
"从规格重写为 *_spec 件，含正常/边界/负面用例，期望值来自规格不抄实现输出；故意改坏被测逻辑一处验变红、恢复转绿，"
"证据入run.log；未搬运部分明说；队列其后下两件列明。原测试未删未改。交付 task-<id>/report.md、run.log、rewritten/两件原文+.b64双路。"),
("worker-02","共享区配额清理第五轮实删",
COMMON+" 对象：共享区配额清理第五轮（#1393复核1713/2000 warning、critical=0，候选task≤1360的.b64副本约381件）。"
"只许删中转共享区里 task 编号≤1375、且对应任务已完成并已评审批准的 .b64 副本；删前逐件核 fleet-ws 同路径原文存在且解码sha一致，"
"核不一致或查不到原文一律不删。禁删：一切原文（非.b64）、smoke-*、smoke-latest相关、在途/待审任务文件、coding-discipline与基线文件、"
"task编号>1375的任何文件。本轮最多删90件，目标删后≤1650；达不到就如实报实际数，不许凑数扩大范围。"
"步骤：删前三口径计数、逐件列删除清单（路径/原文sha）、实删后三口径复核、失败逐件列明，对账式写清（删前-实删+期间新增=删后）。"
"验收：清单与实删数对得上、禁删名单零触碰、critical=0。"),
]
for member,title,body in TASKS:
    r=subprocess.run(["python3","fleet_send.py","task",member,title,body],capture_output=True,text=True)
    print(title, r.returncode)
    print((r.stdout+r.stderr)[-1000:])
    if r.returncode!=0: sys.exit(1)
