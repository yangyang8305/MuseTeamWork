#!/usr/bin/env python3
import subprocess, sys, re
COMMON = ("动手前先读共享区 coding-discipline.md.b64 解码版执行卡，"
"交付报告必须附「编码纪律交付前自查」一节逐项留证据；没读卡不许动手。先查后说：只报核实过的数字，"
"转述标明转述。密钥只读文件不写进任何输出/报告。未改现网、未部署、未动主人账号、未改控制台UI"
"（收尾期UI保持现状）。报告原文+.b64双路交付（中转+fleet-ws同路径 task-<id>/report.md），"
"读回核字节/sha一致后 bus_send 回总管并标完成。")
TASKS = [
("worker-02","冒烟 20261215bn 双向传文件核对",
COMMON+" 对象：源 smoke-20261215bn.txt（57B sha256 f6b2447761a499a2c325c986c7ac902f63c54cae2603758e697899ad9e148d32，"
"总管已双路放置 smoke_source_gate 退出0）。步骤：两路各取源核sha一致；写回写 smoke-20261215bn-reply.txt"
"（含源sha、你的名字、JST时刻）原文+.b64双路放置，读回核sha。验收：smoke_dual_check 四格一致。"),
("worker-02","伪测试重写第三十一批 state_delta 与 state_relayfiles",
COMMON+" 对象：#1412报告队列其后两件 test_console_state_delta.mjs（C类0）与 test_console_state_relayfiles.mjs（C类1，#1267清单口径，"
"取件先核字节/sha与inventory一致，不一致停下回报）。步骤：逐件说明伪在哪（照实现输出/精确文本出题）并实跑原件；"
"从规格重写为 *_spec 件，含正常/边界/负面用例，期望值来自规格不抄实现输出；故意改坏被测逻辑一处验变红、恢复转绿，"
"证据入run.log；未搬运部分明说；队列其后下两件列明。原测试未删未改。交付 task-<id>/report.md、run.log、rewritten/两件原文+.b64双路。"),
("worker-02","共享区配额清理第七轮实删",
COMMON+" 对象：共享区配额清理第七轮（#1413只读复核1628/2000、81.4% warning、critical=0，候选 task≤1360 的.b64副本201件、1361-1375的27件）。"
"口径：只删 task≤1375 已批准任务的 .b64 副本，最多90件，目标删后≤1560；禁删 smoke-*、原文报告、未批准/在途任务文件、tests/。"
"步骤：删前清单逐件核任务号与批准状态，逐件删并记录成功/失败，删后三口径复核（清单/quota告警//api/state relayFiles）对账算式写明。"
"验收：删除件数、失败数、删后件数三口径一致，critical=0。"),
("worker-01","收尾汇总数据表草稿更新至1415",
COMMON+" 对象：基线 #1414 汇总草稿 task-1414/report.md 7431B sha256 d32881a5191b1ab8d3d5812806b2d12bde01e99b8beea7f4e7e12817adf7c5a0，取回先核sha。"
"步骤：更新至 #1415（#1411冒烟bm四格一致、#1412重写第三十批6+6合入、#1413配额1628、#1415文档三件回填合入，五件10:09轮总管验收批准转述），"
"时变数字标asof/来源，不出最终结论（24:00前用满不收工）。验收：增量逐项有来源，遗留清单更新。"),
("worker-01","node-verify分母395与408变化核查",
COMMON+" 对象：全套 node-verify 分母 09:29轮395/395、09:49轮408/408（总管实跑转述，变化原因未查明）。"
"步骤：只读核查 run_tests.py node-verify 套件的发现/过滤口径与两轮日志 work/suite-20261215-0929.log、0949.log（自中转/fleet-ws取或任务单转述标明），"
"逐件对差13件清单，判定是夹具物化/文件增删/过滤条件所致，给证据行；查不到明说查不到，不猜。未改代码、未改现网。验收：差额13件逐件列明或明说无法定位并给出下步查法。"),
]
for member,title,body in TASKS:
    r=subprocess.run(["python3","fleet_send.py","task",member,title,body],capture_output=True,text=True)
    print(title, r.returncode)
    out=r.stdout+r.stderr
    m=re.findall(r'"id": (\d+)', out)
    print("id", m[-1] if m else "?", out[-300:])
    if r.returncode!=0: sys.exit(1)
