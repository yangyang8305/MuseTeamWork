import subprocess, sys
COMMON="""收尾期任务（期限2026-12-15 24:00，用满时间不提前收工）。先读共享区 coding-discipline.md.b64 解码版再动手，交付报告附编码纪律自查一节。先查后说：涉及过去的事先查记录，数字只报实测并标时刻，查不到明说不编。不改现网、不动主人账号、密钥不进报告。交付：完整报告原文+.b64 双路（中转 task-<本任务号>/report.md 与 fleet-ws 同路径），回报字节数与 sha256、双路读回一致。验收：总管取回核 sha、抽查/复跑、评审批准。"""
tasks=[
("worker-02","冒烟 20261215aw 双向传文件核对",
"""收尾期真实冒烟。源 smoke-20261215aw.txt 47B sha256 388afdfb183749a947ef08c6445892854bd5cb5d8d9d91724564b2f7cf7fc4b8，已双路放置（fleet-ws 原文+中转 .b64，smoke_source_gate 退出0）。
步骤：1) 双路取源核 sha。2) 回写 smoke-20261215aw-reply.txt 含 worker-02、源 sha256、回写时刻 JST，原文+.b64 双路。3) 双路读回核 sha，回报字节与 sha256。验收：总管 smoke_dual_check 20261215aw 四格一致退出0。先读共享区 coding-discipline.md.b64 解码版，报告附自查。"""),
("worker-02","伪测试重写第十七批",
COMMON+"""
对象：#1343 报告指明队列其后 cleanup_preview_873（17）、liveness_live（17）。逐项核对已重写跳过名单（至 #1343 danger_confirm_995/archive_trigger_0949），取下两件，队列空则明说并改做伪测试清单复核。
标准：从规格/真实行为出题，不照实现输出抄断言；每件不少于4项，含正常/边界/负面（畸形、空、注入或未知值）；缺省路径用 ../console/ 相对 tests/ 的写法，不用裸名；变异一处验红、恢复转绿，run.log 留证据。不改原测试、不改现网、不删文件。交付 task-<号>/report.md、run.log、rewritten/ 两件，原文+.b64 双路读回 sha 一致。"""),
("worker-02","配额 warning 增长与下一轮清理候选清单（只读）",
COMMON+"""
背景：#1344 实测 2026-12-15 06:06 JST 三口径 1774/1774/1775，workspace-quota 已降 warning（critical=0），距 2000 上限约225件；每轮任务文件持续新增。
步骤（只读，禁删）：1) 现查三口径文件数与时刻。2) 按大类构成统计（task-*/原文、.b64 副本、smoke、其他），给出各类件数。3) 估算按近几轮增速到 1900 critical 线的轮数（标明算法与样本）。4) 列下一轮可安全清理候选清单与禁删名单，候选须逐类说明保留件如何核。只出清单不实删。"""),
("worker-01","收尾汇总数据表更新至1344",
COMMON+"""
背景：收尾汇总 2026-12-15 24:00 前交主人，用满时间不提前出最终结论。本件只更新数据表草稿，不写最终结论。
步骤：以 #1342 汇总草稿为基线（注明取件路径与 sha），更新至任务 #1344 验收后状态：#1340 冒烟 av 四格一致、#1341 文档终核对三处矛盾已消除、#1343 重写第十六批合入 10/10、#1344 配额 critical 解除降 warning 1774/2000、总管 06:09 轮 round_check2 9/10（唯一 FAIL #1219 alert-only）。每条数字标来源任务号与时刻，查不到标未核实；遗留清单保留 #1219、09:00 timer 周期待验、伪测试队列未空、文档未回填标注项。只读不删不改现网。"""),
("worker-01","用量新鲜度与停派守门现状复核（只读）",
COMMON+"""
背景：总管 06:09 轮 round_check2 用量 age chovy 10.53/worker-01 10.6/worker-02 9.1 小时，stale=[]，低于 95% 停派线；过期口径现网 24 小时（半天口径未落地，主人未定，不许报成已改）。
步骤（只读）：1) 现查 /api/state 与 /api/usage/history 三人用量百分比、更新时刻、age，标 JST 时刻。2) 核守门读现网台账的证据（接口值与台账文件值对照）。3) 按当前 age 算距 24 小时过期线还剩多少、谁先过期。4) 明说 12 小时口径未落地现状，不改代码不改现网。"""),
]
for member,title,body in tasks:
    r=subprocess.run([sys.executable,"fleet_send.py","task","--force","--override-reason","收尾验收派活,主题词通用误拦",member,title,body],capture_output=True,text=True,timeout=180)
    print(member,title,"EXIT",r.returncode); print((r.stdout+r.stderr)[-500:])
