#!/usr/bin/env python3
import subprocess, sys
TASKS = [
 ("worker-01", "各页首屏加载骨架屏（UI类，均衡清单）",
  """对象：PRODUCT.md 均衡迭代清单 UI 类未做项「各页首屏加载骨架屏」。背景：控制台各页首屏数据未到时是空白/跳版，主人 2026-12-11 立规基础易用性优先、UI 大厂水准、改前改后截图验收。
范围：只改 console.html（基线共享区 console-v147.html.b64，408075 字节 sha f16a75f6b22c30e07f6a43ad579cd6158fe3c367ab741cb9adfe449d3e2ac813，先双路取回核对 sha 再改）＋新测试 tests/test_console_skeleton_0049.mjs。不改 server.mjs、不改数据接口、不动业务逻辑。
步骤：1) 各标签页首屏在数据到达前显示骨架屏（与该页真实布局同构的灰块占位，浅色雾蓝灰主题，克制不闪烁过强）；2) 数据到达后骨架被真实内容替换，不跳版（占位高度与内容区一致或有 min-height）；3) 加载失败时骨架消失并显示既有错误/空状态，不许骨架常驻；4) 390 窄屏骨架不横向溢出。
验收标准：新测试不少于 6 项（骨架存在、数据到后替换、失败时消失、390 无溢出断言、基线 v147 对照至少 3 项失败、页面高度不超限口径）；改前改后截图同页同视口同数据状态：1600x900 为主、390 宽为辅，至少总览与任务看板两页的改前/改后共 6 张，你逐张自审并在报告写审查结论（骨架是否同构、是否跳版、美学是否克制）；总管亲看图验收，没截图或没审查不算完成。
交付：console.html（候选，注明字节/sha）＋测试＋截图＋report.md 双路放共享区（fleet-ws 与中转 workspace 都放，task-本任务号/ 目录），回报写明每件字节数与 sha256、测试通过数、截图清单。禁止：只放一路；改 server；把密钥写进任何交付件；微修凑数——本项只做骨架屏一件事。"""),
 ("worker-02", "suite日志failed_tests自动提取落共享区脚本（可靠性类，新提）",
  """对象：本轮新提队列项「suite 日志 failed_tests 自动提取落共享区」。背景：#1030 卡住根因是 suite 日志只在总管本机、成员取不到 22 条 failed_tests 用例名，靠总管手工提取补放（red-cases-2249.json 已放共享区，你先用它继续 #1030）。本脚本把这步自动化，防再发。
范围：只做只读提取脚本 suite_failed_extract.py（仓库根）＋新测试 tests/test_suite_failed_extract_0049.py。不改 run_tests.py、不改控制台、不自动上传（输出文件由调用方放共享区，脚本可带 --out）。
步骤：1) 输入 suite 日志路径，解析其中 run_tests: JSON 行，按 suite 分组取每组 total 最大的一行（全套行，排除单文件子行）；2) 输出 JSON：每 suite 的 total/passed/failed/skipped/failed_tests/timed_out_files 文件名列表，及日志来源名与提取时间；3) --out 落文件、缺省打印 stdout；4) 日志不存在/无 run_tests 行/JSON 坏行：明确报错退出非 0，坏行跳过并计数报告，不许输出空结果冒充全过。
验收标准：对构造样本（多 suite、单文件子行混入、坏行、超时文件）提取结果可复算；对真实日志样本（你本地构造含 22 条 failed_tests 的样本行）提取条数正确；新测试不少于 6 项，基线对照（脚本不存在）有失败。注：#1030 优先，本件排其后，手里未完成不超 3。
交付：脚本＋测试双路放共享区（fleet-ws 与中转 workspace 都放），回报写明每件字节数与 sha256、实跑输出、测试通过数。禁止：只放一路；脚本内含密钥或令牌路径硬编码；改 run_tests.py。"""),
 ("worker-01", "真实冒烟 20261213a 双向传文件",
  """对象：本轮真实冒烟。步骤：1) 在共享区放 smoke-20261213a.txt，内容一行含任务号与时间，两路都放（fleet-ws 与中转 workspace）；2) 从另一路取回核对 sha256 一致；3) 回写 smoke-20261213a-reply.txt（内容含源文件 sha256 与你的成员名），同样两路都放；4) 回报写明源与回写各自字节数与 sha256、两路核对结果。
验收标准：总管跑 smoke_dual_check.py 对 20261213a 四格一致退出 0。禁止：只放一路；内容含密钥。"""),
]
for member, title, body in TASKS:
    r = subprocess.run([sys.executable, "fleet_send.py", "task", member, title, body],
                       capture_output=True, text=True)
    print(member, title[:30], "rc=", r.returncode)
    print((r.stdout + r.stderr)[-500:])
# 通知 worker-02 数据已补
r = subprocess.run([sys.executable, "fleet_send.py", "msg", "worker-02",
  "#1030 数据已补：22 条 failed_tests 已双路放共享区 red-cases-2249.json（fleet-ws 原名，1635 字节 sha256 31f2690ce91af3e9b4980951f73f31153643b1cf8f29e7aa157577e02944c528；中转 workspace 为 red-cases-2249.json.b64 同 sha 口径）。内容含 tests-stubs 916/893/22/1 与 timed_out_files=[test_console_exception_zone_838.mjs]。请继续 #1030 归属+首批修复，不改派。另派一件可靠性脚本排在 #1030 之后。"],
  capture_output=True, text=True)
print("msg worker-02 rc=", r.returncode, (r.stdout+r.stderr)[-300:])
