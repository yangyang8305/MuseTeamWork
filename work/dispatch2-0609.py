import subprocess, sys
COMMON="""收尾期任务（期限2026-12-15 24:00，用满时间不提前收工）。先读共享区 coding-discipline.md.b64 解码版再动手，交付报告附编码纪律自查一节。先查后说：涉及过去的事先查记录，数字只报实测并标时刻，查不到明说不编。不改现网、不动主人账号、密钥不进报告。交付：完整报告原文+.b64 双路（中转 task-<本任务号>/report.md 与 fleet-ws 同路径），回报字节数与 sha256、双路读回一致。验收：总管取回核 sha、抽查/复跑、评审批准。"""
tasks=[
("worker-02","冒烟 20261215ax 双向传文件核对",
"""收尾期真实冒烟。源 smoke-20261215ax.txt 47B sha256 dc2bc94c6dec56ab638a77ef5a4d41f7c95a2eaae91920d75fef1cb432dfa4df，已双路放置（fleet-ws 原文+中转 .b64，smoke_source_gate 退出0）。
步骤：1) 双路取源核 sha。2) 回写 smoke-20261215ax-reply.txt 含 worker-02、源 sha256、回写时刻 JST，原文+.b64 双路。3) 双路读回核 sha，回报字节与 sha256。验收：总管 smoke_dual_check 20261215ax 四格一致退出0。先读共享区 coding-discipline.md.b64 解码版，报告附自查。"""),
("worker-02","伪测试重写第十八批",
COMMON+"""
对象：#1346 报告指明队列其后 position_ui（17）等。逐项核对已重写跳过名单（至 #1346 cleanup_preview_873/liveness_live），取下两件，队列空则明说并改做伪测试清单复核。
标准：从规格/真实行为出题，不照实现输出抄断言；每件不少于4项，含正常/边界/负面；缺省路径用 ../console/ 相对 tests/ 写法，不用裸名；变异一处验红、恢复转绿，run.log 留证据。不改原测试、不改现网、不删文件。交付 task-<号>/report.md、run.log、rewritten/ 两件，原文+.b64 双路读回 sha 一致。"""),
("worker-02","配额清理第三轮实删（按1347候选）",
COMMON+"""
背景：#1347 实测三口径 1800/2000 warning，增速约2件/分钟、约50分钟触1900 critical 线；候选约186件（task<=1280 的 .b64 副本181+旧smoke 6），可降至约1614。本件授权按 #1347 候选清单实删，禁删名单优先。
可删：仅 #1347 报告列明的候选类（task-1280及以前 .b64 副本中原文同路径在位者、旧 dated smoke 源/回写）。
禁删：coding-discipline.md.b64、standing 相关、smoke-latest.json、20261215aw/ax 源与回写、在途任务文件、任何无原文的 .b64、回滚/备份件、拿不准的件（列清单不删）。
步骤：删前逐类计数抽样核保留件；实删逐件记录成功/失败；删后复数三口径与保留件复核，对账 删前-实删=删后（计入报告放置件）。"""),
("worker-01","收尾汇总数据表更新至1349",
COMMON+"""
背景：收尾汇总 2026-12-15 24:00 前交主人，用满时间不提前出最终结论。只更新数据表草稿，不写最终结论。
步骤：以 #1348 草稿为基线（注明路径与 sha），更新至 #1349 验收后：#1345 冒烟 aw 四格一致、#1346 重写第十七批合入 10/10、#1347 配额 1800 warning 候选186件、#1349 用量三人 55/8/12% age 约10.7/10.8/9.3h、总管 06:09 轮全套全绿（Python 2078/2078、node-verify 408/408、tests-stubs 1420/1421 1跳过、probe 10/10）。每条标来源与时刻；遗留保留 #1219、09:00 timer 待验、伪测试队列未空。只读不删不改现网。"""),
("worker-01","交付文档配额用量口径时变标注复核（只读）",
COMMON+"""
背景：#1341 终核对确认文档配额 asof 标注保留（技术文档 1845/2000 示例）、用量口径未回填标注保留；其后配额实测已变 1774→1800→1802。
步骤（只读）：核三件（docs/delivery/ 功能说明书/设计手册/技术文档，以共享区 task-1338 版为基线注明 sha）中所有时变数字标注：配额、用量百分比、age、文件数、版本号，逐处判定是否带 asof/时刻/来源、会不会被误读为固定值；给出可直接回填的修订文本片段（标落哪件哪节），不直接改三件、不改现网。"""),
]
for member,title,body in tasks:
    r=subprocess.run([sys.executable,"fleet_send.py","task","--force","--override-reason","收尾验收派活,主题词通用误拦",member,title,body],capture_output=True,text=True,timeout=180)
    print(member,title,"EXIT",r.returncode); print((r.stdout+r.stderr)[-300:])
