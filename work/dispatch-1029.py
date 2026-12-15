#!/usr/bin/env python3
import subprocess, sys, re
COMMON = ("动手前先读共享区 coding-discipline.md.b64 解码版执行卡，"
"交付报告必须附「编码纪律交付前自查」一节逐项留证据；没读卡不许动手。先查后说：只报核实过的数字，"
"转述标明转述。密钥只读文件不写进任何输出/报告。未改现网、未部署、未动主人账号、未改控制台UI"
"（收尾期UI保持现状）。报告原文+.b64双路交付（中转+fleet-ws同路径 task-<id>/report.md），"
"读回核字节/sha一致后 bus_send 回总管并标完成。")
TASKS = [
("worker-02","冒烟 20261215bo 双向传文件核对",
COMMON+" 对象：源 smoke-20261215bo.txt（58B sha256 0ca06cf0c8faffbcddbb769543d495b6d7f780fe3df4a367ce4c82dbe9b41e7b，"
"总管已双路放置 smoke_source_gate 退出0）。步骤：两路各取源核sha一致；写回写 smoke-20261215bo-reply.txt"
"（含源sha、你的名字、JST时刻）原文+.b64双路放置，读回核sha。验收：smoke_dual_check 四格一致。"),
("worker-02","伪测试重写第三十二批 state_slim 与 table_rows_864",
COMMON+" 对象：#1417报告队列其后两件 test_console_state_slim.mjs（C类1）与 test_console_table_rows_864.mjs（B类11，#1267清单口径，"
"取件先核字节/sha与inventory一致，不一致停下回报）。步骤：逐件说明伪在哪并实跑原件；"
"从规格重写为 *_spec 件，含正常/边界/负面用例，期望值来自规格不抄实现输出；故意改坏被测逻辑一处验变红、恢复转绿，"
"证据入run.log；未搬运部分明说；队列其后下两件列明。原测试未删未改。重写件缺省路径须指向仓库真实存在路径"
"（如 ../console/server.mjs 或 ../console/console.html，禁 ../server/server.mjs 这类不存在布局）。交付 task-<id>/report.md、run.log、rewritten/两件原文+.b64双路。"),
("worker-01","收尾汇总数据表草稿更新至1420",
COMMON+" 对象：基线 #1419 汇总草稿 task-1419/report.md 6835B sha256 9e26064da956af7d40ef94436ac92f1b327607d9cc488c508a7e4220761daceb，取回先核sha。"
"步骤：更新至 #1420（#1416冒烟bn四格一致、#1417重写第三十一批6+6合入、#1419汇总草稿、#1420分母核查结论：09:29轮395系test_console_task_reassign.mjs单文件180秒超时被排除计数、标题395/396、其13项未计入，总管已实查日志行核实转述；#1418配额清理第七轮在途未完不明写结果），"
"时变数字标asof/来源，不出最终结论（24:00前用满不收工）。验收：增量逐项有来源，遗留清单更新。"),
("worker-01","交付文档回填 node-verify 超时分母口径三件修订",
COMMON+" 对象：docs/delivery/ 三件（功能说明书12911B/设计手册13625B/技术文档22743B，#1415版总管已合入转述，取共享区task-1415三件先核字节）。"
"步骤：回填 node-verify 分母口径：09:29轮395/395为test_console_task_reassign.mjs单文件180秒超时排除计数（标题395/396、13项未计入）、09:49轮起回408/408，总管实查suite日志转述；"
"时变数字标asof，旧口径grep零残留。交付 task-<id>/三件原文+.b64与report.md双路，读回核sha。验收：三件字节/sha与报告一致、回填处可定位。"),
]
for member,title,body in TASKS:
    r=subprocess.run(["python3","fleet_send.py","task",member,title,body],capture_output=True,text=True)
    print(title, r.returncode)
    out=r.stdout+r.stderr
    m=re.findall(r'"id": (\d+)', out)
    print("id", m[-1] if m else "?", out[-300:])
    if r.returncode!=0: sys.exit(1)
