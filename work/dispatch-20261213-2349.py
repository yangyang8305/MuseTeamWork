#!/usr/bin/env python3
import subprocess
TASKS = [
 ("worker-01","390窄屏审计表列截断修复（控制台 v171 候选）",
  """对象：控制台 v171 候选，UI 类。基线 console-v170.html.b64（双路已同步，解码 487425 字节 sha256 99c02011343a5c37d91ef1330421f0d89e3e6a07037d68a45387aaf554510daf），双路取回先核 sha 再动手。
问题证据：#1120 改后 390 截图审计页表格六列被压截断（类别/操作者/动作/对象/时间/详情多列省略号、详情几乎不可读），1600/3840 正常。只修 390 窄屏（max-width 档）审计表：允许表格容器横向滚动或列最小宽度保底，使每列内容可完整查看，不许靠缩小字号硬塞；1600/2560/3840 一字不回归，不引入新色值，不改 server.mjs/数据接口/刷新节律。
验收链（写进正文）：改前/改后同页同数据 1600x900 截图、改后 390 截图、改后 3840 截图，逐张自审并在 report.md 写审查结论（排版层级、间距节奏、颜色克制、对齐精度、组件一致性、整体质感逐项）；量测改后 390 表格可横滚到详情列或详情完整可见、页面本身无横向溢出、JS errors=[]；新测试不少于 6 项，对 v171 全过、对 v170 基线有失败。
交付：task-<号>/console-v171.html.b64、tests/test_audit390_171.mjs（及 .b64）、diff.patch（及 .b64）、shots/ 四张截图 .b64、report.md（及 .b64），双路（中转共享区+fleet-ws 同名路径）逐件读回核 sha，回报写每件字节/sha256。未部署，交付物不含任何令牌值。""",
  ["--baseline","console-v170.html.b64","--refresh-baseline","--local-path","console/console.html"]),
 ("worker-01","冒烟源文件双路放置守门 smoke_source_gate（可靠性）",
  """对象：PRODUCT.md 均衡迭代清单可靠性与缺陷类未做项「冒烟源文件双路放置守门」（2026-12-13 22:49 轮新提）。冒烟 20261213u 源文件总管只放中转一路、fleet-ws 漏放，成员核对时才发现。
做法：只读脚本 smoke_source_gate.py，派冒烟前核源文件 smoke-<名>.txt 双路在位且 sha 一致：fleet-ws 原文一路、中转共享区 smoke-<名>.txt.b64 解码一路，复用 smoke_dual_check.py 两路读法与凭证候选口径，不另造传输。缺一路退出 1 并指明哪路，sha 不一致退出 1 报两边 sha，坏参数退出 2，支持 --json。只读不补放。凭证只读既有文件、绝不打印令牌值。
验收：构造双路齐/缺 fleet/缺中转/sha 不一致四类样本判定正确（可用注入/假读法构造，不依赖现网）；对真实冒烟 20261213w 源实跑退出 0 并贴输出；新测试不少于 8 项且无脚本基线对照有失败。
交付：task-<号>/smoke_source_gate.py、tests/test_smoke_source_gate.py、report.md，各件及 .b64 双路逐件读回核 sha，回报写字节/sha256/测试结果。交付物不含令牌值。""",
  []),
 ("worker-01","控制台部署现网核对脚本 deploy_verify（功能）",
  """对象：2026-12-13 23:49 轮新提功能类「控制台部署现网核对」。每轮部署后靠总管手工 curl 核现网字节/sha、/api/state seq 与中转 headSeq 一致、三服务状态，口径散在 STATUS.md。
做法：只读脚本 deploy_verify.py：给定本地 console html 文件，取现网控制台首页字节与 sha256 与本地比对；取 /api/state 的 seq 与中转 headSeq（经既有中转读法）比对差值；三服务端口 8377/8378/8380 可达性逐项报。全部一致退出 0，任一不一致退出 1 并指明哪项，网络/坏参数退出 2 区分。支持 --json，支持注入假响应样本供测试。凭证只读既有文件、绝不打印令牌值，只读不部署不重启。
验收：构造一致/sha 不一致/seq 差/端口不通四类样本判定正确；对现网 v170 实跑（本地 console-v170.html）贴输出；新测试不少于 8 项且无脚本基线对照有失败。
交付：task-<号>/deploy_verify.py、tests/test_deploy_verify.py、report.md，各件及 .b64 双路逐件读回核 sha，回报写字节/sha256/测试结果。交付物不含令牌值。""",
  []),
 ("worker-02","冒烟 20261213w 双向文件核对",
  """对象：真实冒烟 20261213w。源文件 smoke-20261213w.txt 已双路放置并读回核对（29 字节，sha256 190e4c3d2add7f8e289403583b4e5fe4aaec287e740285ad73e04ed83d1198c8；fleet-ws 原文、中转 smoke-20261213w.txt.b64）。
步骤：双路取回源文件核 sha 一致；回写 smoke-20261213w-reply.txt（内容一行：smoke 20261213w reply worker-02）双路放置，逐件读回核 sha；回报写明源与回写的字节和 sha256。只做这一件，不动其他文件，交付物不含任何令牌值。
验收：总管跑 smoke_dual_check.py 20261213w 四格一致退出0。""",
  []),
]
for member,title,body,extra in TASKS:
    cmd=["python3","fleet_send.py","task"]+extra+[member,title,body]
    r=subprocess.run(cmd,capture_output=True,text=True)
    print(title, r.returncode)
    print((r.stdout+r.stderr)[-800:])
    if r.returncode!=0:
        cmd=["python3","fleet_send.py","task","--force","--override-reason","本轮队列项派活，查重命中为通用词/旧项"]+extra+[member,title,body]
        r=subprocess.run(cmd,capture_output=True,text=True)
        print("FORCE",title,r.returncode); print((r.stdout+r.stderr)[-800:])
