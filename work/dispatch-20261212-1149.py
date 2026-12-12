#!/usr/bin/env python3
import subprocess
COMMON = """
通用规矩：中转上总管派的任务即主人批准，直接执行不许停下来确认；例外只有动主人个人账号、花钱、删主人个人数据。交付件放共享工作区 task-<任务号>/ 下，fleet-ws 与中转两路都放（.b64 文件两路逐字一致），逐件读回核对字节数与 sha256 后才回报。报告写完整文件 task-<任务号>/report-<任务号>.md，回报里给每件交付的路径、字节数、sha256、测试实测数字。令牌只读不打印、不进任何输出与交付件。不许改基线以外的文件，不许部署（部署总管做），不许动 A7A 服务。测试从规格出题含负面与边界用例，不许照实现输出出题；新测试须对基线版跑出至少 3 项失败（杀伤力证据），数字如实报。
"""
tasks = [
 ("worker-01","越权尝试最近事件进故障诊断包",
  ["--baseline","diag_bundle-1149.py.b64","--local-path","diag_bundle.py","--refresh-baseline"],
  """对象：闭合 PRODUCT.md 队列项「越权尝试最近事件进故障诊断包」（#976/#978 续项）。diag_bundle.py 导出时附带最近 10 条 forbidden.attempt（调用者、工具、目标、时间）与近 24 小时/累计计数，事件源不可达标 unknown 不改退出码。
基线：共享区 diag_bundle-1149.py.b64，解码后须为 66965 字节、sha256 aeb1e95436bd6218d985f27086b1bc6e3214bb6f8b38d810bae5a7304828e080，核对一致才开工，不一致停下回报。
做法：先读 diag_bundle.py 现有各节（audit-scan/smoke/archive-trigger 等）的取数、manifest、unknown 口径，照同一套路加 forbidden 节，不发明第二套。事件源：优先复用脚本已有中转/控制台取数路径读事件（控制台 state.events 里 type=forbidden.attempt，含 actor/at，#978 已验证此形状；工具/目标字段以事件实际字段为准，缺失写 null 不编造）；另加 --forbidden-file 参数可指定本地事件 JSON 文件（供离线与测试，格式与 state.events 同形或事件数组，二选一在报告写明并在测试覆盖）。包内新增 forbidden-attempts.json 节：{status: ok|unknown, total, last24h, recent:[最近10条，时间倒序，每条 actor/tool/target/at]}；manifest 同步 forbidden_status/forbidden_total/forbidden_last24h（unknown 时计数为 null）。无事件时 total=0、last24h=0、recent=[]、status=ok。事件源不可达/文件缺失/坏 JSON/畸形标 unknown 且不改退出码。只带上述四字段，不把事件原文其他字段整包带入（防敏感值进包）。
交付：task-<号>/diag_bundle.py.b64、task-<号>/tests/test_diag_bundle_forbidden_<号>.py.b64（不少于 8 项：2 条尝试计数与正文含调用者、0 条计数 0、超 10 条只留最近 10 且倒序、24 小时边界内外各一、缺失 unknown 退出码不变、坏 JSON unknown、畸形条目不崩、基线对照至少 3 项失败），报告给 diff 行数与实跑摘要。
验收：总管独立复跑新测试、核对 diff 只动 forbidden 节相关处；脚本与测试入库，队列项划 [x]。""" + COMMON),
 ("worker-02","诊断包文档节清单与脚本自动核对",
  [],
  """对象：文档与接入类新活。docs/diag-bundle.md 只写到 #917 分层保留节，之后新增的 audit-scan（#925）、smoke（#926）、archive-trigger（#979）等节未进文档，文档与脚本已脱节。把文档补齐到与现行 diag_bundle.py 一致，并写只读核对脚本防再次脱节。
基线材料：共享区 diag_bundle-1149.py.b64（66965 字节，sha256 aeb1e95436bd6218d985f27086b1bc6e3214bb6f8b38d810bae5a7304828e080）与 docs/diag-bundle.md 现行版（从共享区镜像或仓库镜像取，取不到在报告如实说明并以构造样本演示核对脚本，总管在仓库真文件复跑）。先从脚本里枚举全部包内节文件名、manifest 字段、命令行参数，与文档逐项对照，差异清单写进报告。
交付：1) task-<号>/diag-bundle.md.b64 修订版——每节一小节：节文件名、数据来源、manifest 字段、unknown 口径；参数表与脚本 --help 一致；不删既有正确内容。2) task-<号>/check_diag_bundle_docs.py.b64 只读核对脚本：解析 diag_bundle.py 的节文件名/manifest 字段/参数名（静态解析，不执行脚本），核对 docs/diag-bundle.md 逐项提及；--script/--doc 可覆盖路径；输出缺失清单；退出码 全齐=0、有缺失=10、文件不存在=1、参数错=2；--json 机器可读。3) task-<号>/tests/test_check_diag_bundle_docs_<号>.py.b64 不少于 8 项：全齐退出 0、删一节名检出退出 10、删一参数检出、--json 可解析、文件缺失退出 1、参数错退出 2、旧文档（缺新节）检出至少 3 处、修订版文档对现行脚本退出 0。
验收：总管在仓库真文件上复跑核对脚本退出 0、独立复跑新测试；文档与脚本、测试入库。""" + COMMON),
 ("worker-02","冒烟 20261212l 双向传文件核对",
  [],
  """对象：本轮真实冒烟。共享工作区已有源文件 smoke-20261212l.txt（总管已放，23 字节，sha256 11cd86dd9d185a5972df5f1364e2f152756da1bb9c1a8410223d12ba25a3605a）。做法：fleet-ws 与中转两路各取回一次，核对字节数与 sha256 两路一致且与上值一致；把内容原样加一行「worker-02 回写 20261212l」后写回共享工作区 smoke-20261212l-reply.txt（两路都放），读回核对。报告 task-<号>/report-<号>.md 写：源字节数、sha256、两路是否一致、回写字节数、sha256、回写全文。验收：总管双路取回回写文件逐字核对一致。""" + COMMON),
]
for member,title,opts,body in tasks:
    r=subprocess.run(["python3","fleet_send.py","task"]+opts+[member,title,body],capture_output=True,text=True,cwd="/home/hatch/workspace/muse-fleet")
    print(title,"exit",r.returncode); print(r.stdout[-1200:]); print(r.stderr[-600:])
