#!/usr/bin/env python3
import subprocess, sys
COMMON = ("动手前先读共享区 coding-discipline.md.b64 解码版执行卡，"
"交付报告必须附「编码纪律交付前自查」一节逐项留证据；没读卡不许动手。先查后说：只报核实过的数字，"
"转述标明转述。密钥只读文件不写进任何输出/报告。未改现网、未部署、未动主人账号、未改控制台UI"
"（收尾期UI保持现状）。报告原文+.b64双路交付（中转+fleet-ws同路径 task-<id>/report.md），"
"读回核字节/sha一致后 bus_send 回总管并标完成。")
TASKS = [
("worker-01","收尾汇总数据表草稿更新至 #1395",
COMMON+" 对象：#1394汇总草稿（6813B sha c109ae5f…，自中转取回核sha）。增量入表：#1391冒烟bh四格一致（源51B 41662c44…/回写145B 858d488f…，"
"smoke-latest已更新为bh）、#1392重写第二十六批12/12合入tests/（队列其后review_bulk/review_owner_decision_ui）、#1393配额1713/2000 warning critical=0、"
"#1394汇总至1390、#1395文档1390版终核对无矛盾；五件08:52-08:55 JST评审批准200×5（总管实查）。"
"全套08:49轮全绿：Python 2096/2096、node-verify 408/408、tests-stubs 1519/1520（1跳过）、probe 10/10，SUITE_EXIT=0（总管实跑）。"
"遗留：09:00 timer周期验证在途、#1219 claim过期回queued待主人裁定、配额时点值终稿前现查。只更新草稿不出最终结论（24:00前不用满不收工）。转述标明转述。"),
("worker-01","交付文档时变数字更新至 08:49 轮三件修订",
COMMON+" 对象：docs/delivery三件1390版（功能12459B ffccd26b…/设计12902B fb718401…/技术21526B 13d8d85e…，自共享区task-1390/取回核sha）。"
"步骤：只更新时变数字并标时点/来源——全套测试行更新为08:49轮（Python 2096/2096、node-verify 408/408、tests-stubs 1519/1520含1跳过、probe 10/10，"
"标转述总管实跑、终稿前以终轮复跑为准）、冒烟最新更新为bh（08:43 JST四格一致）、配额时点值更新为#1393的1713/2000（85.7% warning，08:46 JST三口径）；"
"其余内容不动。交付修订三件原文+.b64双路（task-<id>/下同名），报告列每处改动前后与字节/sha，密钥扫描无真值。"),
("worker-02","冒烟 20261215bj 双向传文件核对",
COMMON+" 对象：源 smoke-20261215bj.txt（51B sha256 973b2f8c8b7da98d5f618b6f20c3936fd73183e22e14e02f25fce5acc9f0da6d，"
"总管已双路放置 smoke_source_gate 退出0）。步骤：两路各取源核sha一致；写回写 smoke-20261215bj-reply.txt"
"（含源sha、你的名字、JST时刻）原文+.b64双路放置，读回核sha。验收：smoke_dual_check 四格一致。"),
("worker-02","自检 timer 09:00 周期产出验证",
COMMON+" 对象：fleet-selfcheck.timer 2026-12-15 09:00 JST周期产出（只读验证，不改现网）。"
"基线：#1388 timer基线复核（dep/boot/archive/suite与#1368一致、probe-history 370B/4行未变）与#1368的07:00 JST五项快照，自共享区取回核sha。"
"步骤：现抓自检五项（dep/boot/archive/suite/probe）字节/sha/时刻，与基线逐项对照，判定09:00周期是否真实产出（推进了哪几项、时刻是否落在09:00周期窗口）；"
"archive仍insufficient-history与否明说；无法判定处明说不确定，不冒充已验证。"),
]
for member,title,body in TASKS:
    r=subprocess.run(["python3","fleet_send.py","task",member,title,body],capture_output=True,text=True)
    print(title, r.returncode)
    out=r.stdout+r.stderr
    import re
    m=re.findall(r'"id": (\d+)', out)
    print("id", m[-1] if m else "?", out[-300:])
    if r.returncode!=0: sys.exit(1)
