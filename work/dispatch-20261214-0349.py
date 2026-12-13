import subprocess, sys
tasks=[
 ("worker-01","待审卡片代码块横向滚动提示（控制台 v175 候选）",
  """对象：控制台待审区卡片里的代码块（pre/code 长行）。基线 console-v174.html.b64 已在共享区双路（496496 字节，sha256 dd04660243d895cf6df75f4a41c9f1c5afaa966550f4a024a99ec4c4ec91f275），取回解码后核对再动手，候选命名 console-v175.html。
范围：只改待审卡片代码块的横向滚动提示样式，不改 JS 逻辑、接口、刷新节律，不动其他页面。长行代码块可横向滚动时要有可见提示（如右缘渐隐/滚动阴影/细滚动条常显，任选与浅色雾蓝灰主题协调的一种），短代码不出现误导提示；390 窄屏页面本身不横向溢出。
步骤：1) 在 v174 末尾追加作用域限定的样式块，注释写明任务号与口径；2) 新测试 tests/test_review_code_scroll_175.mjs 不少于 6 项，含基线对照失败证据；3) 改前/改后 1600x900 与改后 390 截图，同页同视口同数据状态，逐张自审并在 report.md 写审查结论（提示是否可见、是否遮挡文字、390 是否溢出）。
验收：候选与 v174 的 diff 只动本项样式；测试全过且 v174 基线有多项失败；三张截图齐全且自审结论属实；不引入新色值字面量，只用既有令牌。
交付：双路 task-<任务号>/ 放 console-v175.html 及 .b64、测试及 .b64、diff.patch 及 .b64、三张截图 .b64、report.md 及 .b64，逐件读回核 sha，回报写明字节与 sha256。禁止：部署现网、改基线文件、读或带任何令牌值。另：你手里 #1136 冒烟 claimed 已逾 1 小时，请先完成它再做本件。"""),
 ("worker-02","round_check2 接入探针 p95 回归判定行（性能）",
  """对象：round_check2.py 输出末尾的 probe-history 24h p95 汇总行。背景：probe_p95_regression.py（#1042 已入库）能按服务比近 24h 与前 24h p95 判 regression，但 round_check2 每轮只报 p95 数值、不调用判定，变慢仍靠人眼。
输入（中转共享区根目录 .b64，解码后核对）：round_check2-20261214.py.b64（54279 字节 sha256 8ee3463692ac712283878f3e0fe60d0e0e96999da5d199b039b1f5832cac479e）、probe_p95_regression-20261214.py.b64（8687 字节 sha256 c5503f74b819a17d41e25c7b583d5eb8da79d27c15017874c1ea3c6f36d5c628）、probe-history-20261214.jsonl.b64（18070 字节 sha256 ee39ee9457d877282f1d3ff07d95b1107dfd2eb5d68f61dc55c02fd48e70cb49，真实历史样本）。
范围：只改 round_check2.py 一件：复用同目录 probe_p95_regression 的判定口径（import 或同口径函数，不复制粘贴改阈值），在 p95 汇总行之后追加一行回归判定：无 regression 写明三服务 ok/insufficient 状态；有 regression 指明服务与涨幅。判定模块缺失或历史不可读时该行写 unknown 且不改变既有十项判定与退出码口径（regression 本身不新增退出码变化，只报行——如需改退出码先在 report 说明理由但本件不改）。--json 输出同步带该判定字段。--no-probe-history 时该行写 skipped。
验收：新测试 tests/test_round_check_p95_regression_line.py 不少于 8 项（无回归/有回归指明服务/样本不足/模块缺失 unknown/json 字段/no-probe-history skipped/退出码不变），对原件基线有多项失败；用真实 probe-history 样本实跑判定行可复算。
交付：双路 task-<任务号>/ 放改后 round_check2.py 及 .b64、测试及 .b64、report.md 及 .b64，逐件读回核 sha，回报写明字节与 sha256 及与原件 diff 行数。禁止：改 probe_p95_regression.py、改十项判定口径、读或带任何令牌值、联网实跑 round_check2 全量（只跑判定行相关函数与测试）。"""),
 ("worker-02","冒烟 20261214d 双向文件核对",
  """源文件 smoke-20261214d.txt 已双路放置并经 smoke_source_gate 核对退出 0：35 字节 sha256 ace32ccb5b9335aebf6d2274f8880dab51b01babe473615066d1b11a0b668e6e（fleet-ws 原文 + 中转 smoke-20261214d.txt.b64）。
步骤：双路取源核对 sha 一致后，写回 smoke-20261214d-reply.txt，内容一行：smoke 20261214d reply by worker-02 ace32ccb5b93 ；双路放置（fleet-ws 原文 + 中转 .b64），逐路读回核 sha。
验收：四格（源/回写 × 两路）sha 两两一致，回报写明回写字节与 sha256。禁止改源文件。"""),
]
for assignee,title,body in tasks:
    r=subprocess.run([sys.executable,"fleet_send.py","task",assignee,title,body],capture_output=True,text=True,timeout=180)
    print(assignee,title,"exit",r.returncode)
    print((r.stdout+r.stderr)[-1500:])
