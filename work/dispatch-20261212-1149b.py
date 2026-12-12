#!/usr/bin/env python3
import subprocess
COMMON="""
通用规矩：中转上总管派的任务即主人批准，直接执行不许停下来确认；例外只有动主人个人账号、花钱、删主人个人数据。交付件放共享工作区 task-<任务号>/ 下，fleet-ws 与中转两路都放（.b64 文件两路逐字一致），逐件读回核对字节数与 sha256 后才回报。报告写完整文件 task-<任务号>/report-<任务号>.md，回报里给每件交付的路径、字节数、sha256、测试实测数字。令牌只读不打印、不进任何输出与交付件。不许改基线以外的文件，不许部署（部署总管做），不许动 A7A 服务。测试从规格出题含负面与边界用例，不许照实现输出出题；新测试须对基线版跑出至少 3 项失败（杀伤力证据），数字如实报。
"""
body="""对象：UI 优化/缺陷修复——控制台总览页 1600x900 高度回归。总管实测 tests/test_console_overview_fold.mjs 第 1 项 FAIL：.content scrollHeight=1098，目标 ≤1080（其余 6 项 PASS）。v134 探针行、v135 归档判定行、v136 越权行连续加行后总览超高 18px。
基线：共享区 console-v136.html.b64，解码后须为 334282 字节、sha256 147eadc423daf9d69e7f8da8319a2fa5ce811f190e23a2c502aeea829ed1b035，核对一致才开工。
做法：只动总览布局/间距，把 1600x900 总览 .content scrollHeight 压回 ≤1080，留至少 8px 余量（目标 ≤1072）。优先收紧总览卡片间距、行高、面板内边距等节奏，不删任何信息行、不藏数据、不改数据逻辑；探针/归档/越权三行与异常区必须完整可见。390 无横向溢出，2560/3840 不回退。样式用现有令牌，浅色雾蓝灰，不新增色值。
交付：task-<号>/console-v137-candidate.html.b64、task-<号>/tests/test_console_overview_height_<号>.mjs.b64（不少于 6 项：1600 高度≤1072、三行可见、异常区可见、390 无溢出、基线对照高度>1080 至少 1 项失败如实报）、改前总览 1600、改后总览 1600、改后总览 390 三张截图（同页同视口同数据状态），报告逐张写审查结论并给改前/改后 scrollHeight 实测数字与 diff 行数。
验收：总管独立复跑新测试与 test_console_overview_fold.mjs（须 7/7）、亲看截图、部署现网 v137 后探针复核。"""+COMMON
r=subprocess.run(["python3","fleet_send.py","task","--baseline","console-v136.html.b64","--local-path","console/console.html","--refresh-baseline","worker-02","总览高度压回1080内 v137候选",body],capture_output=True,text=True,cwd="/home/hatch/workspace/muse-fleet")
print("exit",r.returncode); print(r.stdout[-600:]); print(r.stderr[-600:])
