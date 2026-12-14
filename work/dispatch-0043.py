import subprocess, sys
COMMON="""收尾期任务（期限2026-12-15 24:00，用满时间不提前收工）。先读共享区 coding-discipline.md.b64 解码版再动手，交付报告附编码纪律自查一节。只读核查为主：不删文件、不改现网、不动主人账号、密钥不进报告。交付：完整报告原文+.b64 双路（中转 task-<本任务号>/report.md 与 fleet-ws 同路径），回报字节数与 sha256、双路读回一致；数字只报实测并标时刻，查不到明说不编。验收：总管取回核 sha、抽查、评审批准。"""
tasks=[
("worker-02","冒烟 20261215af 双向传文件核对",
"""收尾期真实冒烟。源 smoke-20261215af.txt 40B sha256 6059660079cc71fbb160101b1e09e3eae1608becfea7fe95ecab3bfbae99c84d，已双路放置（fleet-ws 原文+中转 .b64，smoke_source_gate 退出0）。
步骤：1) 双路取源核 sha。2) 回写 smoke-20261215af-reply.txt 含 worker-02、源 sha256、回写时刻 JST，原文+.b64 双路。3) 双路读回核 sha，回报字节与 sha256。验收：总管 smoke_dual_check 20261215af 四格一致退出0。先读共享区 coding-discipline.md.b64 解码版，报告附自查。"""),
("worker-02","1268部署后1265八场景复跑确认",
COMMON+"""
对象：#1268 修复已部署现网（server.mjs 461193B sha256 34288bf8…，/api/tasks 改走 readDataLive，备份 server.mjs.bak-1268）。
步骤：复跑 #1265 结合系统测试八场景（代码 task-1265/test_integration_system_1265.py），逐场景退出码与实测计数写进报告；state/tasks 计数联动项须转绿，若仍红逐字报两边数字与时刻不改期望。只读运行，不改现网不改测试断言。"""),
("worker-02","伪测试重写第二批按1267清单",
COMMON+"""
对象：#1267 审计清单 task-1267/inventory.csv（330件，A类纯源码文本伪测试4件已重写3件）。
步骤：1) 读清单，列出 A 类剩余1件与 B 类（照实现输出出题）前5件，逐件写明伪在哪（断言来源）。2) 选其中3件重写为规格出题：期望来自规格/手算/构造推导，含负面与边界用例；新测试在现网代码上跑绿、故意改坏被测逻辑一处验变红再恢复，逐项退出码留证。3) 重写文件双路交付 task-<本任务号>/rewritten/，不直接覆盖仓库测试（总管验收后合入）。查不到清单条目明说。"""),
]
for member,title,body in tasks:
    r=subprocess.run([sys.executable,"fleet_send.py","task","--force","--override-reason","收尾冒烟/复跑/伪测试重写,主题词通用误拦",member,title,body],capture_output=True,text=True,timeout=180)
    print(member,title,"EXIT",r.returncode); print((r.stdout+r.stderr)[-500:])
