import subprocess, hashlib, os
os.chdir(os.path.expanduser("~/workspace/muse-fleet"))
def run(args):
    r=subprocess.run(args,capture_output=True,text=True)
    print(r.stdout[-3000:]); print(r.stderr[-1500:]); print("exit",r.returncode)
    return r
body1="""对象：异常共现扫描结果进故障诊断包（PRODUCT.md 新功能队列，2026-12-11 15:49 轮新提，#901 诊断包＋#905 共现扫描续项）。diag_bundle.py 导出时附带最近一次异常共现扫描结果（共现窗数、最高种类数、窗时间），无扫描结果时包内该节标未知不报错。
基线：共享区 diag_bundle.py.b64，解码后应为仓库当前版（24958 字节 sha256 845901bb9bbfd5e4f187b9f4535ff6854c385846baa7ba29858f78d6158ad6e8，含 15:49 轮代理推导修复），先核对再动手，核对不上停下回报。另参考 anomaly_cooccur_scan.py 的 --json 输出形状（共享区 anomaly_cooccur_scan.py.b64 若有则取，无则按任务 #905 交付说明：窗含起止时间、种类清单、每类计数、代表事件）。
范围：只改 diag_bundle.py 一处加共现节；不改 anomaly_cooccur_scan.py、不改 console/server、不部署、不改诊断包现有各节的形状与脱敏口径（新增节同样脱敏：不输出令牌/密钥字样、长文本截断）。
要求：1) diag_bundle.py 新增可选参数 --cooccur <路径>（指向 anomaly_cooccur_scan.py --json 输出文件）与缺省自动探测（仓库根/共享区约定文件名 anomaly-cooccur-latest.json，存在才读；README 写明约定）。2) 包内新增一节（如 cooccur.json 或 manifest 内字段＋正文摘要节，沿用现有包结构先看代码）：含共现窗数、最高种类数、每窗起止时间（JST）与种类清单摘要；manifest 含共现窗数字段。3) 输入缺失/文件不存在/JSON 坏：导出照常成功，该节标未知（unknown）并写明原因类别，不抛栈、不改退出码口径（沿用现有 0/1/2 口径，README 写明）。4) 共现数据进包前脱敏截断，复用现有脱敏函数。
测试：新增 tests/test_diag_bundle_cooccur_<任务号>.py，不少于 6 项：构造含 1 个共现窗的扫描结果导出后 manifest 共现窗数=1 且正文有该窗摘要、缺失时导出成功标未知、坏 JSON 标未知不崩、多窗最高种类数正确、脱敏（构造含 token 字样摘要不原样进包）、自动探测文件名命中中至少 6 项；须能对基线版跑出至少 3 项失败，README 写明两组数字；临时目录走 tempfile，不连现网不读密钥。
交付（双路：中转共享区与 fleet-ws 同路径）：task-<任务号>/diag_bundle.py、task-<任务号>/tests/test_diag_bundle_cooccur_<任务号>.py、task-<任务号>/README-<任务号>.md（改动行段、约定文件名、退出码口径、测试两组数字、每件字节/sha）。回报列三件字节/sha 与测试数字。禁止：改基线文件本身、动密钥、部署、删文件。"""
body2="""对象：三服务探针响应时间历史与抖动统计（PRODUCT.md 均衡迭代清单可靠性与缺陷类，2026-12-11 考察轮新增，来源 Beszel 网络监控）。round_check2 的三端口耗时落 JSONL 历史，脚本给出 24 小时中位/p95 与抖动（p95-中位），超阈值 warning；区别于已有延迟基线（那项测 bus/mcp 段耗时，本项测三服务端口探针本身）。
范围：只新增一个统计脚本＋它的测试＋一份说明文档；不改 round_check2.py（落历史的挂载由总管后续决定，本任务脚本自带 --append 一次探针结果的入口）、不改 console/server、不部署。
要求：1) 脚本 probe_history_stats.py（仓库根，标准库 only，不连网不读密钥）：历史文件 JSONL，每行 {ts（ISO 带时区）, service（ghostbus/fleet-ws/fleet-console）, ms（数字）, ok（布尔）}；子命令或参数：--append <service> <ms> <ok> 追加一行（ts 自动 now UTC）、--stats [--hours 24] [--file 路径] 输出每服务笔数、成功率、中位、p95、抖动 p95-中位（毫秒，1 位小数）；--json 输出结构化。2) 口径写明：中位与 p95 的插值方法（选定一种写进 docs，测试按该口径复算）、窗口按 ts 过滤、坏行跳过并计数、ok=false 不计入耗时分位但计入成功率分母、笔数不足（如 <5）标 insufficient 不给假分位。3) 阈值：抖动或 p95 超阈值（常量＋环境变量可覆盖，缺省 p95>2000ms 或抖动>1500ms）输出 warning 行且退出码 10，无 warning 退出 0，输入缺失/全坏退出非 0 并打印原因（与 10 区分）。4) 附真实演示：用本轮可取的三服务耗时（round_check2 输出 ghostbus_ms/fleet-ws_ms/fleet-console_ms 各一笔或构造 24 笔样本，README 写明来源），演示输出记进 README。
测试：新增 tests/test_probe_history_stats_<任务号>.py，不少于 8 项：24 笔样本中位/p95 与手工复算一致、注入超大耗时 p95 相应变化、抖动超阈退出 10、正常退出 0、坏行跳过计数、ok=false 口径、笔数不足标 insufficient、窗口外旧行不计、--json 结构、--append 落行可再读中至少 8 项；临时文件走 tempfile。README 写明测试数字。
交付（双路：中转共享区与 fleet-ws 同路径）：task-<任务号>/probe_history_stats.py、task-<任务号>/tests/test_probe_history_stats_<任务号>.py、task-<任务号>/docs/probe-history-stats.md（口径、阈值、用法）、task-<任务号>/README-<任务号>.md（演示输出、每件字节/sha、测试数字）。回报列各件字节/sha 与测试数字。禁止：改现有代码文件、部署、动密钥、删文件。"""
src="smoke 20261211p source\n"; reply="smoke 20261211p reply worker-02\n"
open("smoke-20261211p.txt","w").write(src)
print("src",len(src.encode()),hashlib.sha256(src.encode()).hexdigest())
print("reply",len(reply.encode()),hashlib.sha256(reply.encode()).hexdigest())
run(["python3","fleet_file.py","put","smoke-20261211p.txt"])
if os.path.exists("smoke-20261211p.txt.b64"):
    run(["python3","fleet_ws.py","put","smoke-20261211p.txt.b64","smoke-20261211p.txt.b64"])
body3=f"""冒烟：共享工作区双向传文件 sha256 核对。源文件 smoke-20261211p.txt.b64 已放共享区（中转与 fleet-ws 双路），解码后 {len(src.encode())} 字节 sha256 {hashlib.sha256(src.encode()).hexdigest()}。
做法：取回源文件核对 sha 一致后，把回写文件 smoke-20261211p-reply.txt 放回共享区双路，内容恰为一行：{reply.strip()}（含末尾换行，共 {len(reply.encode())} 字节，sha256 {hashlib.sha256(reply.encode()).hexdigest()}）。回报写明源与回写的字节数和 sha。不要改源文件，不要做其他事。"""
run(["python3","fleet_send.py","task","--baseline","diag_bundle.py.b64","--local-path","diag_bundle.py","--refresh-baseline","worker-01","功能：异常共现扫描结果进故障诊断包",body1])
run(["python3","fleet_send.py","task","worker-02","可靠性与缺陷：三服务探针响应时间历史与抖动统计",body2])
run(["python3","fleet_send.py","task","--force","--override-reason","例行冒烟，每轮一件，标题同款属预期","worker-02","冒烟 20261211p：共享工作区双向传文件 sha256 核对",body3])
