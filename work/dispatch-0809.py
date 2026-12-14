#!/usr/bin/env python3
import subprocess, sys
COMMON = ("动手前先读共享区 coding-discipline.md.b64 解码版执行卡，"
"交付报告必须附「编码纪律交付前自查」一节逐项留证据；没读卡不许动手。先查后说：只报核实过的数字，"
"转述标明转述。密钥只读文件不写进任何输出/报告。未改现网、未部署、未动主人账号、未改控制台UI"
"（收尾期UI保持现状）。报告原文+.b64双路交付（中转+fleet-ws同路径 task-<id>/report.md），"
"读回核字节/sha一致后 bus_send 回总管并标完成。")
TASKS = [
("worker-02","冒烟 20261215bg 双向传文件核对",
COMMON+" 对象：源 smoke-20261215bg.txt（51B sha256 91e3368a840321ebf2df8dc5545d80c4583094529dc0d464d879dd6e9de3fea4，"
"总管已双路放置 smoke_source_gate 退出0）。步骤：两路各取源核sha一致；写回写 smoke-20261215bg-reply.txt"
"（含源sha、你的名字、JST时刻）原文+.b64双路放置，读回核sha。验收：smoke_dual_check 四格一致。"),
("worker-02","伪测试重写第二十五批 inbox_dedup 与 baseline_local_path",
COMMON+" 对象：#1382报告队列其后两件 test_console_inbox_dedup.mjs 与 test_fleet_send_baseline_local_path.py（#1267清单口径，"
"取件先核字节/sha与inventory一致，不一致停下回报）。步骤：逐件说明伪在哪（照实现输出/精确文本出题）并实跑原件；"
"从规格重写为 *_spec 件，含正常/边界/负面用例，期望值来自规格不抄实现输出；故意改坏被测逻辑一处验变红、恢复转绿，"
"证据入run.log；未搬运部分明说；队列其后下两件列明。原测试未删未改。交付 task-<id>/report.md、run.log、rewritten/两件原文+.b64双路。"),
("worker-02","自检 timer 09:00 周期前基线快照复核",
COMMON+" 对象：fleet-selfcheck.timer 09:00 JST周期产出验证的基线（只读）。步骤：现抓五项自检产出（probe/dep/archive/suite等，"
"以#1368基线清单为准）字节/sha/mtime，timer unit形态与下次运行时刻，probe-history条数；与#1368基线逐项对照标注变化。"
"09:00未到点明说周期待验，不冒充已验证。禁止改任何文件/服务。"),
("worker-01","收尾汇总数据表草稿更新至 #1385",
COMMON+" 对象：#1384汇总草稿（6866B sha f518678d…，自中转取回核sha）。增量入表：#1381冒烟bf四格一致（源51B ec26aa43…/回写145B ece97dcb…，"
"smoke-latest已更新为bf）、#1382重写第二十四批12/12合入tests/、#1383配额1669/2000 warning、#1384汇总至1380、#1385文档1378版终核对"
"（唯一观察项：技术文档清理295件未标批次/asof）；五件08:12 JST评审批准200×5（总管实查）。遗留：09:00 timer待验、#1219 claimed、"
"配额时点值终稿前现查。只更新草稿不出最终结论（24:00前不用满不收工）。转述标明转述。"),
("worker-01","交付文档观察项修订：清理数字标注批次与asof",
COMMON+" 对象：docs/delivery三件1378版（功能12459B ffccd26b…/设计12742B c2013def…/技术21140B 1c9fa9e4…，自共享区task-1378/取回核sha）。"
"步骤：处置#1385唯一观察项——技术文档清理295件补批次/asof标注（批次与时点以报告/STATUS可核记录为准，核不到的明说核不到不编）；"
"全仓同类时变数字扫一遍，无时点标注的逐条补或列明；三件修订后原文+.b64双路交付task-<id>/，密钥扫描无真值。只改文档不改代码现网。"),
]
for member,title,body in TASKS:
    r=subprocess.run(["python3","fleet_send.py","task",member,title,body],capture_output=True,text=True)
    print(title, r.returncode)
    print((r.stdout+r.stderr)[-800:])
    if r.returncode!=0: sys.exit(1)
