#!/usr/bin/env python3
import subprocess, sys
COMMON = ("动手前先读共享区 coding-discipline.md.b64 解码版执行卡，"
"交付报告必须附「编码纪律交付前自查」一节逐项留证据；没读卡不许动手。先查后说：只报核实过的数字，"
"转述标明转述。密钥只读文件不写进任何输出/报告。未改现网、未部署、未动主人账号、未改控制台UI"
"（收尾期UI保持现状）。报告原文+.b64双路交付（中转+fleet-ws同路径 task-<id>/report.md），"
"读回核字节/sha一致后 bus_send 回总管并标完成。")
TASKS = [
("worker-02","冒烟 20261215bh 双向传文件核对",
COMMON+" 对象：源 smoke-20261215bh.txt（51B sha256 41662c44649c1ef919474c47d58d63edef5eb1622e537fe666070812fae4f799，"
"总管已双路放置 smoke_source_gate 退出0）。步骤：两路各取源核sha一致；写回写 smoke-20261215bh-reply.txt"
"（含源sha、你的名字、JST时刻）原文+.b64双路放置，读回核sha。验收：smoke_dual_check 四格一致。"),
("worker-02","伪测试重写第二十六批 cmdk_825 与 forbidden_overview_1049",
COMMON+" 对象：#1387报告队列其后两件 test_console_cmdk_825.mjs 与 test_console_forbidden_overview_1049.mjs（#1267清单口径，"
"取件先核字节/sha与inventory一致，不一致停下回报）。步骤：逐件说明伪在哪（照实现输出/精确文本出题）并实跑原件；"
"从规格重写为 *_spec 件，含正常/边界/负面用例，期望值来自规格不抄实现输出；故意改坏被测逻辑一处验变红、恢复转绿，"
"证据入run.log；未搬运部分明说；队列其后下两件列明。原测试未删未改。交付 task-<id>/report.md、run.log、rewritten/两件原文+.b64双路。"),
("worker-02","共享区配额现状只读复核",
COMMON+" 对象：共享工作区配额现状（只读，禁删）。步骤：三口径现抓已用/上限/百分比与告警级别，"
"与#1383的1669/2000（83.5% warning）对照标注增量来源（本轮报告/冒烟等可核项）；critical为0与否明说。"
"禁止删除任何文件，避免与后续清理双写。"),
("worker-01","收尾汇总数据表草稿更新至 #1390",
COMMON+" 对象：#1389汇总草稿（7212B sha f181bf70…，自中转取回核sha）。增量入表：#1386冒烟bg四格一致（源51B 91e3368a…/回写145B b8d37934…，"
"smoke-latest已更新为bg）、#1387重写第二十五批14/14合入tests/（队列其后cmdk_825/forbidden_overview_1049）、#1388 timer基线复核"
"（dep/boot/archive/suite与#1368一致、probe-history 370B/4行未变、09:00待验）、#1389汇总至1385、#1390文档观察项修订三件合入docs/delivery/"
"（功能12459B ffccd26b…/设计12902B fb718401…/技术21526B 13d8d85e…）；五件08:33 JST评审批准200×5（总管实查）。"
"全套08:29轮全绿：Python 2096/2096、node-verify 408/408、tests-stubs 1507/1508（1跳过）、probe 10/10（总管实跑）。"
"遗留：09:00 timer待验、#1219 claimed、配额时点值终稿前现查。只更新草稿不出最终结论（24:00前不用满不收工）。转述标明转述。"),
("worker-01","交付文档 1390 版三件终核对",
COMMON+" 对象：docs/delivery三件1390版（功能12459B ffccd26b…/设计12902B fb718401…/技术21526B 13d8d85e…，自共享区task-1390/取回核sha，只读）。"
"步骤：核#1385唯一观察项（清理295件批次/asof标注）确已处置且批次加总69+85+141=295、第四轮101件分开标注无混算；"
"全仓时变数字裸值扫一遍；三件口径矛盾逐条列，无则明说无。只核对不改文档。"),
]
for member,title,body in TASKS:
    r=subprocess.run(["python3","fleet_send.py","task",member,title,body],capture_output=True,text=True)
    print(title, r.returncode)
    print((r.stdout+r.stderr)[-800:])
    if r.returncode!=0: sys.exit(1)
