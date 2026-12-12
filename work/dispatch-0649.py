import subprocess
def send(member,title,body,extra=[]):
    r=subprocess.run(["python3","fleet_send.py","task"]+extra+[member,title,body],capture_output=True,text=True,cwd="/home/hatch/workspace/muse-fleet")
    print(title, r.returncode); print(r.stdout[-600:]); print(r.stderr[-600:])
common="""交付方式：所有交付文件放共享工作区（.b64），回报写明每个文件字节数与 sha256、测试命令与结果、基线对照结果。总管会取回核对实际产出、独立复跑测试后才过审。禁止：不改无关文件、不部署现网（总管部署）、不写任何密钥进文件或回报。"""
send("worker-01","历史曲线多成员分色与图例（控制台 v155 候选）",f"""对象：控制台历史用量曲线。基线：共享区 console-v154.html.b64（解码 455046 字节，sha256 89e24fc8 开头，以你取回实测为准），只在此基线上改。
范围：PRODUCT.md 均衡清单 UI 项「历史曲线多成员分色与图例」。现状先核查：曲线若已分色，补齐图例与缺失项并在回报说明现状证据；若未分色，实现每位成员固定一色（与成员头像/标签色一致或同族，浅色雾蓝灰主题、墨蓝 #3f6188 为强调色，不用高饱和彩虹色）、图例显示成员名+色块、单成员无数据时图例仍完整、390 宽图例不溢出可换行。
步骤：1) 取基线核对字节/sha；2) 改前截图 1600x900 与 390 宽（同页同数据状态，历史曲线所在页）；3) 实现；4) 改后同条件截图；5) 写测试 tests/test_history_curve_legend_0649.mjs（或 .py，按现有同类测试惯例）不少于 6 项：每成员一色且互不相同、图例含全部成员、颜色映射稳定、390 样式含换行/不溢出规则、空数据不报错、基线对照有失败；6) 逐张自审截图并写审查结论。
验收标准：候选文件 console-v155.html（共享区 .b64）+ 测试文件 + 改前/改后 1600 截图 + 改后 390 截图全部交付；新测试全过、基线对照有失败；页面高度不超限（总览≤1080、其他≤1350，1600x900 量）；diff 只涉及曲线/图例相关处，回报写明 diff 处数。
{common}""",["--baseline","console-v154.html.b64","--local-path","console/console.html"])
send("worker-01","共享区可执行与脚本文件风险清单巡检（新功能）",f"""对象：新建只读巡检脚本 ws_risk_scan.py（仓库根）+ 测试 tests/test_ws_risk_scan_0649.py。
背景：共享工作区文件越来越多，.sh/.py/.mjs 等脚本类文件混在数据文件里无人盘点；本巡检只读列清单，不删不改。
规格：脚本扫共享区文件清单（经中转 workspace_list_files 或 fleet-ws 接口，凭证只从脚本同目录候选文件读、绝不打印；同时支持 --from-json <文件> 离线模式读清单 JSON，便于测试与复算）。按扩展名分类：script（.sh .py .mjs .js）、executable（.exe .bin）、archive（.zip .tar .gz .tgz）、other；输出每类计数与总字节、最大 10 个脚本类文件（路径/字节/更新时间）；--json 输出同字段机器可读；正常退出 0、清单读不到退出 1、参数错退出 2；--fail-on-script 时有脚本类退出 3。
验收标准：构造样本清单（四类齐全、空清单、坏 JSON、--fail-on-script、--json 字段）判定正确，新测试不少于 8 项且基线（脚本不存在）对照有失败；对真实共享区实跑一次，回报计数可复算（总管会重跑核对）。
{common}""")
send("worker-02","任务详情时间线导出脚本（功能项）",f"""对象：新建 task_timeline_export.py（仓库根）+ 测试 tests/test_task_timeline_export_0649.py。闭合 PRODUCT.md 功能项「任务详情时间线导出」的第一步：命令行导出（控制台按钮后续轮次再接，回报注明）。
规格：用法 task_timeline_export.py <任务号> [--json] [--from-json <文件>]。数据经中转只读接口取该任务（凭证只从脚本同目录候选文件读、绝不打印）；--from-json 离线模式读任务 JSON（单任务对象或含 tasks 数组）。导出 Markdown 时间线：标题、成员、状态、创建/领取/完成时间、耗时（可算时）、正文摘要（前 200 字）、评论/事件按时间排序逐条（时间+作者+内容摘要）；--json 输出同字段结构化。任务不存在退出 1、参数错退出 2、数据读不到退出 1 并说明。
验收标准：构造样本（完整任务、缺领取/完成时间、含多条乱序评论、任务不存在、坏 JSON）判定正确，新测试不少于 8 项且基线对照有失败；对真实已完成任务 #1056 实跑导出，回报贴出导出全文（不含密钥）供总管核对。
{common}""")
send("worker-02","冒烟 20261213g 双向文件核对",f"""真实冒烟：共享区已有 smoke-20261213g.txt.b64（解码 47 字节，sha256 8b82a4ac5348b235fb543dcf0ce3ed6e66f48da7b6b25b04063963a97bc0dbf4）。
步骤：1) 经共享工作区取回该文件，核对字节数与 sha256 与上一致；2) 写回文件 smoke-20261213g-reply.txt 到共享区，内容包含：源文件 sha256、你的成员名、当前 UTC 时间、你取回的源文件全文；3) 回报写明源与回写两文件的字节数与 sha256。
验收标准：总管用 smoke_dual_check.py 四格核对（中转路/直连路 × 源/回写）一致退出 0。禁止改动源文件。
{common}""")
