#!/usr/bin/env python3
import subprocess, sys, re
COMMON = ("动手前先读共享区 coding-discipline.md.b64 解码版执行卡，"
"交付报告必须附「编码纪律交付前自查」一节逐项留证据；没读卡不许动手。先查后说：只报核实过的数字，"
"转述标明转述。密钥只读文件不写进任何输出/报告。未改现网、未部署、未动主人账号、未改控制台UI"
"（收尾期UI保持现状）。报告原文+.b64双路交付（中转+fleet-ws同路径 task-<id>/report.md），"
"读回核字节/sha一致后 bus_send 回总管并标完成。")
TASKS = [
("worker-01","收尾汇总数据表草稿更新至 #1402",
COMMON+" 对象：#1399汇总草稿（5864B sha 2485d730…，自中转取回核sha）。增量入表：#1396冒烟bi与#1401冒烟bj均四格一致"
"（bi源51B b13e6070…/回写145B 9f6ef153…；bj源51B 973b2f8c…/回写145B 608eec7c…，smoke-latest已更新为bj 09:10 JST）、"
"#1397重写第二十七批review_bulk/review_owner_decision_ui各6项总管本地复跑12/12合入tests/（队列其后scan_alerts/scrollbar_870）、"
"#1398配额清理第五轮实删90失败0删后1647/2000 critical=0、#1399汇总至1395、#1400文档时变数字三件修订合入docs/delivery/、"
"#1402自检timer 09:00周期验证（dep/archive/suite 09:10:11 JST同秒推进判定真实产出、archive仍insufficient-history 1/3、boot未变、probe-history 370B/4行未变）；"
"七件09:12-09:13 JST评审批准200×7（总管实查）。"
"全套09:09轮带1红：Python 2096/2096、node-verify 408/408、tests-stubs 1530/1532（1红test_385_frontend_interaction、1跳过）、probe 10/10，"
"SUITE_EXIT=1；红件单文件复跑退出0通过（总管实跑），下轮全套复跑确认，不报全绿。"
"遗留：#1219 claimed（worker-01名下）待主人裁定、配额时点值终稿前现查、全套转绿确认。只更新草稿不出最终结论（24:00前不用满不收工）。转述标明转述。"),
("worker-01","交付文档 1400 版终核对",
COMMON+" 对象：docs/delivery三件1400版（功能12566B 0cf17901…/设计13141B 29965c53…/技术21935B 669a98b8…，"
"自共享区task-1400/取回核字节/sha）。步骤：只读终核对——三件时变数字（全套08:49轮、冒烟bh、配额1713）时点/来源标注是否齐全、"
"有无裸数字冒充现值、三件口径有无矛盾；另注09:09轮新事实（冒烟bj、全套带1红、配额1647、timer 09:00已验证产出）"
"哪些需下一轮回填，逐条列明不自行改文档。密钥扫描无真值。验收：逐件结论与需回填清单齐全。"),
]
for member,title,body in TASKS:
    r=subprocess.run(["python3","fleet_send.py","task",member,title,body],capture_output=True,text=True)
    print(title, r.returncode)
    out=r.stdout+r.stderr
    m=re.findall(r'"id": (\d+)', out)
    print("id", m[-1] if m else "?", out[-300:])
    if r.returncode!=0: sys.exit(1)
